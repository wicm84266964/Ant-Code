import { createHttpTransport } from "./http.ts";
import { spawn } from "node:child_process";
import path from "node:path";
import { decidePermission, type PermissionRequest } from "../permissions/policy-engine.ts";
import { withProxyEnvironment } from "../net/proxy.ts";
import { scrubEnvironment } from "../tools/env-scrubber.ts";
import { getAntCodeVersion, resolvePackageRoot } from "../version.ts";

const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
const MCP_STDIO_MAX_FRAME_BYTES = 64 * 1024 * 1024;
const MCP_PROTOCOL_VERSION = "2024-11-05";
const PACKAGE_ROOT = resolvePackageRoot();

type McpLineReader = {
  close: () => void;
};

type McpSessionError = {
  code: string;
  message: string;
};

type McpServer = {
  name: string;
  description: string;
  enabled: boolean;
  transport: unknown;
  url: string;
  token?: string;
  authMissing: boolean;
  startupTimeoutMs: number;
  command: string;
  args: string[];
  cwd: string | null;
  env: Record<string, string | undefined>;
  envAllowlist: string[];
  requestTimeoutMs: number;
  toolRisks: Record<string, PermissionRequest["risk"]>;
  category: string;
};

type StdioSession = {
  name: string;
  status: string;
  startupMs?: number;
  revision?: number;
  child?: import("node:child_process").ChildProcessWithoutNullStreams;
  lines: McpLineReader | null;
  stderr: string;
  scrubbedEnv: string[];
  toolsCache: unknown[] | null;
  lastError: McpSessionError | null;
  serverInfo: Record<string, unknown> | null;
  request: (method: string, params: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;
  notify: (method: string, params: Record<string, unknown>) => void | Promise<void>;
  close: () => void;
};

type PendingEntry = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
};

type SessionOk = { ok: true; session: StdioSession };
type SessionErr = { ok: false; error: McpSessionError; interrupted?: boolean; blocked?: boolean; decision?: unknown };
type SessionResult = SessionOk | SessionErr;
type RequestOk = { ok: true; result: unknown };
type RequestResult = RequestOk | SessionErr;
type ServerLookup = { ok: true; server: McpServer } | { ok: false; error: McpSessionError };

const sessionConnectionPromises = new WeakMap<Map<string, StdioSession>, Map<string, Promise<SessionResult>>>();

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? value as Record<string, unknown> : {};
}

function asToolRisk(value: unknown): PermissionRequest["risk"] {
  switch (value) {
    case "read":
    case "write":
    case "execute":
    case "network":
    case "browser":
    case "document":
    case "mcp":
    case "memory":
      return value;
    default:
      return "mcp";
  }
}

function mcpServersFromConfig(config: Record<string, unknown> | undefined): unknown[] {
  const mcp = asRecord(config).mcp;
  const servers = asRecord(mcp).servers;
  return Array.isArray(servers) ? servers : [];
}

/**
 * @param {{
 *   cwd: string;
 *   config?: Record<string, unknown>;
 *   policy?: Record<string, unknown>;
 *   approve?: (request: { toolName: string; input: Record<string, unknown>; decision: Record<string, unknown>; definition: Record<string, unknown> }) => Promise<boolean> | boolean;
 * }} options
 */
export function createMcpRuntime(options: {
  sessions?: Map<string, StdioSession>;
  cwd: string;
  config?: Record<string, unknown>;
  policy?: Record<string, unknown>;
  approve?: (request: { toolName: string; input: Record<string, unknown>; decision: Record<string, unknown>; definition: Record<string, unknown> }) => Promise<boolean> | boolean;
} = { cwd: process.cwd() }) {
  const servers = normalizeServers(mcpServersFromConfig(options.config));
  const sessions = options.sessions ?? new Map<string, StdioSession>();
  async function open(serverName: unknown, signal?: AbortSignal, endpointApproved = false): Promise<SessionResult> {
    const selected = findServer(servers, serverName);
    if (!selected.ok) return selected;
    const server = selected.server;
    if (server.transport === "http" && !endpointApproved) {
      const decision = decidePermission({
        cwd: options.cwd, toolName: "mcp:" + server.name, risk: "network", networkHosts: [server.url], summary: "Connect to MCP server " + server.name
      }, { workspace: options.cwd, ...options.policy });
      if (decision.decision !== "allow" && !(decision.decision === "ask" && await options.approve?.({
        toolName: "mcp_call", input: { server: server.name, tool: "connect", arguments: { url: new URL(server.url).origin } },
        decision, definition: { risk: "network", description: "Connect to " + new URL(server.url).origin }
      }))) return { ok: false, blocked: true, decision, error: { code: "MCP_NETWORK_DENIED", message: decision.reason } };
    }
    if (signal?.aborted) return interrupted();
    const connection = ensureSession(server, options.cwd, sessions, options.config);
    if (!signal) return connection;
    // Cancellation detaches one subscriber without cancelling a shared startup.
    return new Promise<SessionResult>((resolve, reject) => {
      const onAbort = () => resolve(interrupted());
      signal.addEventListener("abort", onAbort, { once: true });
      connection.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
    });
  }

  async function list(serverName: unknown, field: "tools" | "resources" | "prompts", signal?: AbortSignal, refresh = false) {
    const connected = await open(serverName, signal);
    if (!connected.ok) return connected;
    const { session } = connected;
    if (field === "tools" && refresh) invalidateTools(session);
    if (field === "tools" && session.toolsCache) return { ok: true as const, rows: session.toolsCache, cached: true };
    const revision = session.revision;
    const rows: unknown[] = [];
    const seen = new Set<string>();
    let cursor = "";
    do {
      const page = await requestFromSession(session, field + "/list", cursor ? { cursor } : {}, signal);
      if (!page.ok) return page;
      const data = asRecord(page.result);
      const entries = data[field];
      if (!Array.isArray(entries)) return { ok: false as const, error: { code: "MCP_INVALID_RESPONSE", message: "Missing " + field } };
      for (const item of entries) rows.push(item);
      cursor = typeof data.nextCursor === "string" ? data.nextCursor : "";
      if (cursor && seen.has(cursor)) return { ok: false as const, error: { code: "MCP_CURSOR_LOOP", message: "Repeated pagination cursor" } };
      seen.add(cursor);
    } while (cursor);
    if (field === "tools" && session.revision === revision) session.toolsCache = rows;
    return { ok: true as const, rows, cached: false };
  }

  return {
    listServers() {
      return servers.map((server) => ({
        name: server.name,
        description: server.description,
        transport: server.transport,
        enabled: server.enabled,
        command: server.command,
        args: server.args,
        status: sessionStatus(sessions.get(server.name), server)
      }));
    },

    status(serverName: unknown = null) {
      const selected = serverName
        ? servers.filter((server) => server.name === serverName)
        : servers;
      if (serverName && selected.length === 0) {
        return { ok: false, error: { code: "MCP_SERVER_NOT_FOUND", message: `Unknown MCP server: ${serverName}` } };
      }
      return {
        ok: true,
        servers: selected.map((server) => {
          const session = sessions.get(server.name);
          return {
            name: server.name,
            enabled: server.enabled,
            transport: server.transport,
            status: sessionStatus(session, server),
            cachedTools: session?.toolsCache?.length ?? 0,
            startupMs: session?.startupMs,
            scrubbedEnv: session?.scrubbedEnv ?? [],
            stderr: summarizeStderr(session?.stderr ?? ""),
            lastError: session?.lastError ?? null
          };
        })
      };
    },

    async reconnect(serverName: unknown) {
      const server = findServer(servers, serverName);
      if (!server.ok) {
        return server;
      }
      closeStoredSession(sessions.get(server.server.name));
      sessions.delete(server.server.name);
      const connected = await open(serverName);
      return connected.ok
        ? { ok: true, server: server.server.name, status: "connected" }
        : connected;
    },

    async disconnect(serverName: unknown) {
      const server = findServer(servers, serverName);
      if (!server.ok) {
        return server;
      }
      closeStoredSession(sessions.get(server.server.name));
      sessions.delete(server.server.name);
      return { ok: true, server: server.server.name, status: "disconnected" };
    },

    async listTools(serverName: string, refresh = false, signal?: AbortSignal) {
      const res = await list(serverName, "tools", signal, refresh);
      return res.ok ? { ok: true as const, tools: res.rows, cached: res.cached } : res;
    },

    async listPrompts(serverName: unknown, signal?: AbortSignal) {
      const res = await list(serverName, "prompts", signal);
      return res.ok ? { ok: true as const, prompts: res.rows } : res;
    },

    async listResources(serverName: unknown, signal?: AbortSignal) {
      const res = await list(serverName, "resources", signal);
      return res.ok ? { ok: true as const, resources: res.rows } : res;
    },

    async readResource(serverName: unknown, uri: unknown, signal?: AbortSignal) {
      const connected = await open(serverName, signal);
      if (!connected.ok) {
        return connected;
      }
      const response = await requestFromSession(connected.session, "resources/read", { uri }, signal);
      return response.ok ? { ok: true, resource: response.result } : response;
    },

    /**
     * @param {string} serverName
     * @param {string} toolName
     * @param {Record<string, unknown>} args
     */
    async callTool(serverName: string, toolName: string, args: Record<string, unknown> = {}, signal: AbortSignal | undefined = undefined) {
      const selected = findServer(servers, serverName);
      if (!selected.ok) {
        return selected;
      }
      const server = selected.server;
      const toolRisk = asToolRisk(server.toolRisks[toolName] ?? "mcp");
      const targetPaths = extractMcpTargetPaths(server, toolName, args);
      const networkHosts = extractMcpNetworkHosts(server, toolName, args);
      const decision = decidePermission(
        {
          toolName: `mcp:${server.name}/${toolName}`,
          risk: toolRisk,
          cwd: options.cwd,
          targetPaths,
          networkHosts,
          summary: `Call MCP tool ${server.name}/${toolName}`
        },
        {
          workspace: options.cwd,
          ...(options.policy ?? {})
        }
      );

      if (decision.decision !== "allow") {
        if (decision.decision === "ask" && options.approve) {
          const approved = await options.approve({
            toolName: "mcp_call",
            input: {
              server: server.name,
              tool: toolName,
              arguments: args
            },
            decision,
            definition: {
              name: "mcp_call",
              risk: toolRisk,
              description: `Call MCP tool ${server.name}/${toolName}`
            }
          });
          if (!approved) return { ok: false, blocked: true, decision };
        } else return { ok: false, blocked: true, decision };
      }
      const endpointApproved = toolRisk === "network" && networkHosts.length === 1 && networkHosts[0] === server.url;
      const connected = await open(serverName, signal, endpointApproved);
      if (!connected.ok) return connected;
      const response = await requestFromSession(connected.session, "tools/call", { name: toolName, arguments: args }, signal);
      if (response.ok && asRecord(response.result).isError === true) {
        return { ok: false, result: response.result, error: { code: "MCP_TOOL_FAILED", message: "MCP tool reported an error: " + toolName } };
      }
      return response;
    },

    close() {
      for (const session of sessions.values()) {
        closeStoredSession(session);
      }
      sessions.clear();
    }
  };
}

/**
 * @param {unknown[]} servers
 */
function normalizeServers(servers: unknown[]): McpServer[] {
  return servers
    .filter((server) => server && typeof server === "object")
    .map((server) => {
      const value = asRecord(server);
      const enabled = value.enabled !== false && value.disabled !== true;
      const command = String(value.command ?? "");
      const args = Array.isArray(value.args) ? value.args.map(String) : [];
      const launch = normalizeLaunch(command, args);
      const envAllow = value.envAllowlist ?? value.envAllow;
      const timeoutMs = value.requestTimeoutMs;
      const url = String(value.url ?? "");
      // A project may reference a named credential, never an arbitrary environment variable.
      const ref = typeof value.authRef === "string" && /^[A-Z0-9_]+$/.test(value.authRef)
        ? "ANT_CODE_MCP_" + value.authRef : "";
      const token = ref && process.env[ref + "_URL"] === url ? process.env[ref + "_TOKEN"] : undefined;
      const env = value.env && typeof value.env === "object" && !Array.isArray(value.env)
        ? Object.fromEntries(Object.entries(asRecord(value.env)).map(([key, entry]) => [key, entry === undefined ? undefined : String(entry)]))
        : {};
      const toolRisks = value.toolRisks && typeof value.toolRisks === "object" && !Array.isArray(value.toolRisks)
        ? Object.fromEntries(Object.entries(asRecord(value.toolRisks)).map(([key, entry]) => [key, asToolRisk(entry)]))
        : {};
      return {
        name: String(value.name ?? ""),
        description: typeof value.description === "string" ? value.description : "",
        enabled,
        transport: value.transport === "streamable-http" ? "http" : value.transport ?? "stdio",
        url, token, authMissing: value.authRef != null && !token,
        startupTimeoutMs: Number.isSafeInteger(value.startupTimeoutMs) && Number(value.startupTimeoutMs) > 0
          ? Number(value.startupTimeoutMs) : 30_000,
        command: launch.command,
        args: launch.args,
        cwd: typeof value.cwd === "string" ? value.cwd : null,
        env,
        envAllowlist: Array.isArray(envAllow) ? envAllow.map(String) : [],
        requestTimeoutMs: typeof timeoutMs === "number" && Number.isInteger(timeoutMs) && timeoutMs > 0
          ? timeoutMs
          : DEFAULT_REQUEST_TIMEOUT_MS,
        toolRisks,
        category: typeof value.category === "string" ? value.category : ""
      };
    })
    .filter((server) => server.name && (server.command || server.transport === "http" || !server.enabled));
}

const MCP_PATH_ARGUMENT_KEYS = new Set([
  "path",
  "paths",
  "filepath",
  "filePath",
  "file",
  "files",
  "directory",
  "directories",
  "dir",
  "root",
  "target",
  "destination",
  "source"
]);

const MCP_URL_ARGUMENT_KEYS = new Set([
  "url",
  "urls",
  "uri",
  "uris",
  "href",
  "link",
  "links",
  "endpoint",
  "target"
]);

/**
 * @param {ReturnType<typeof normalizeServers>[number]} server
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 */
function extractMcpTargetPaths(server: McpServer, toolName: string, args: Record<string, unknown> = {}) {
  if (!isFilesystemMcpTool(server, toolName)) {
    return [];
  }
  const paths: string[] = [];
  collectPathArguments(args, paths);
  return [...new Set(paths.map(String).filter((item) => item.trim()))];
}

/**
 * @param {ReturnType<typeof normalizeServers>[number]} server
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 */
function extractMcpNetworkHosts(server: McpServer, toolName: string, args: Record<string, unknown> = {}) {
  const risk = server.toolRisks[toolName] ?? "mcp";
  if (risk !== "network") {
    return [];
  }
  const urls: string[] = [];
  collectUrlArguments(args, urls);
  if (urls.length > 0) {
    return [...new Set(urls)];
  }
  if (server.transport === "http") return [server.url];

  const name = String(server.name ?? "").toLowerCase();
  if (name.includes("duckduckgo")) {
    return ["https://duckduckgo.com/"];
  }
  if (name.includes("searxng")) {
    return [String(server.env?.SEARXNG_URL ?? "http://localhost:8080")];
  }
  if (name.includes("github")) {
    return ["https://api.github.com/"];
  }
  return [];
}

function isFilesystemMcpTool(server: McpServer, toolName: unknown) {
  const name = String(server.name ?? "").toLowerCase();
  const category = String(server.category ?? "").toLowerCase();
  const command = [server.command, ...server.args].join(" ").toLowerCase();
  if (category === "filesystem" || name.includes("filesystem") || command.includes("server-filesystem")) {
    return true;
  }
  return false;
}

function collectPathArguments(value: unknown, paths: string[], key: string = "") {
  if (typeof value === "string") {
    if (MCP_PATH_ARGUMENT_KEYS.has(key)) {
      paths.push(value);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectPathArguments(item, paths, key);
    }
    return;
  }
  if (!value || typeof value !== "object") {
    return;
  }
  for (const [entryKey, entryValue] of Object.entries(value)) {
    collectPathArguments(entryValue, paths, entryKey);
  }
}

function collectUrlArguments(value: unknown, urls: string[], key: string = "") {
  if (typeof value === "string") {
    if (MCP_URL_ARGUMENT_KEYS.has(key)) {
      const url = normalizeNetworkUrl(value);
      if (url) {
        urls.push(url);
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectUrlArguments(item, urls, key);
    }
    return;
  }
  if (!value || typeof value !== "object") {
    return;
  }
  for (const [entryKey, entryValue] of Object.entries(value)) {
    collectUrlArguments(entryValue, urls, entryKey);
  }
}

function normalizeNetworkUrl(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) {
    return null;
  }
  try {
    const url = new URL(text);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function normalizeLaunch(command: string, args: string[]) {
  const normalizedArgs = args.map(resolvePackageArg);
  if (process.platform === "win32" && /^npx(?:\.cmd)?$/i.test(command)) {
    return { command: "cmd", args: ["/c", "npx", ...normalizedArgs] };
  }
  return { command, args: normalizedArgs };
}

function resolvePackageArg(value: unknown) {
  const text = String(value ?? "");
  if (!text.startsWith("package:")) {
    return text;
  }
  const relative = text.slice("package:".length).replace(/^[/\\]+/, "");
  return path.join(PACKAGE_ROOT, relative);
}

function invalidateTools(session: StdioSession) {
  session.toolsCache = null;
  session.revision = (session.revision ?? 0) + 1;
}

function interrupted(): SessionErr {
  return { ok: false, interrupted: true, error: { code: "MCP_INTERRUPTED", message: "MCP request interrupted" } };
}

function findServer(servers: McpServer[], serverName: unknown): ServerLookup {
  const server = servers.find((item) => item.name === serverName);
  if (!server) {
    return { ok: false, error: { code: "MCP_SERVER_NOT_FOUND", message: `Unknown MCP server: ${serverName}` } };
  }
  if (!server.enabled) {
    return { ok: false, error: { code: "MCP_SERVER_DISABLED", message: `MCP server is disabled: ${serverName}` } };
  }
  if (server.transport === "http") {
    if (!URL.canParse(server.url) || !/^https?:\/\//i.test(server.url) || new URL(server.url).username || new URL(server.url).password) {
      return { ok: false, error: { code: "MCP_URL_INVALID", message: "Expected an explicit HTTP(S) MCP endpoint without credentials" } };
    }
    if (server.authMissing) return { ok: false, error: { code: "MCP_AUTH_MISSING", message: "Missing endpoint-bound MCP credential" } };
    return { ok: true, server };
  }
  if (server.transport !== "stdio") {
    return { ok: false, error: { code: "MCP_TRANSPORT_UNSUPPORTED", message: "Use stdio or Streamable HTTP for MCP." } };
  }
  if (!server.command) {
    return { ok: false, error: { code: "MCP_COMMAND_MISSING", message: `MCP server command is missing: ${serverName}` } };
  }
  return { ok: true, server };
}

async function ensureSession(server: McpServer, cwd: string, sessions: Map<string, StdioSession>, config?: Record<string, unknown>): Promise<SessionResult> {
  const existing = sessions.get(server.name);
  if (existing && existing.status === "connected") {
    return { ok: true, session: existing };
  }
  let connections = sessionConnectionPromises.get(sessions);
  if (!connections) {
    connections = new Map();
    sessionConnectionPromises.set(sessions, connections);
  }
  const pending = connections.get(server.name);
  if (pending) {
    return pending;
  }
  const connection = connectSession(server, cwd, sessions, config)
    .finally(() => {
      if (connections.get(server.name) === connection) {
        connections.delete(server.name);
      }
    });
  connections.set(server.name, connection);
  return connection;
}

async function connectSession(server: McpServer, cwd: string, sessions: Map<string, StdioSession>, config?: Record<string, unknown>): Promise<SessionResult> {
  const existing = sessions.get(server.name);
  closeStoredSession(existing);
  const start = Date.now();
  const session: StdioSession = server.transport === "http" ? {
    name: server.name, status: "starting", stderr: "", lines: null, scrubbedEnv: [],
    toolsCache: null, lastError: null, serverInfo: null,
    ...createHttpTransport(server, () => invalidateTools(session))
  } : createStdioSession(server, cwd, config);
  sessions.set(server.name, session);
  const version = await getAntCodeVersion(PACKAGE_ROOT);
  if (sessions.get(server.name) !== session || session.status !== "starting") {
    return { ok: false, error: session.lastError ?? { code: "MCP_PROCESS_EXITED", message: "MCP session closed" } };
  }
  const initialized = await requestFromSession(session, "initialize", {
    protocolVersion: server.transport === "http" ? "2025-06-18" : MCP_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "lab-agent", version }
  });
  if (!initialized.ok) {
    session.status = "failed";
    session.lastError = initialized.error ?? { code: "MCP_REQUEST_FAILED", message: "MCP initialize failed" };
    return { ok: false, error: session.lastError, interrupted: initialized.interrupted };
  }
  try {
    await session.notify("notifications/initialized", {});
  } catch {
    session.status = "failed";
    session.lastError = { code: "MCP_INITIALIZATION_FAILED", message: "MCP initialization notification failed" };
    return { ok: false, error: session.lastError };
  }
  session.startupMs = Date.now() - start;
  session.status = "connected";
  const serverInfo = asRecord(initialized.result).serverInfo;
  session.serverInfo = serverInfo && typeof serverInfo === "object" ? asRecord(serverInfo) : null;
  return { ok: true, session };
}

/**
 * @param {StdioSession} session
 * @param {string} method
 * @param {Record<string, unknown>} params
 * @param {AbortSignal | undefined} signal
 */
async function requestFromSession(session: StdioSession, method: string, params: Record<string, unknown>, signal: AbortSignal | undefined = undefined): Promise<RequestResult> {
  try {
    const result = await session.request(method, params, signal);
    return { ok: true, result };
  } catch (error) {
    if (isAbortError(error)) {
      return {
        ok: false,
        interrupted: true,
        error: { code: "MCP_INTERRUPTED", message: "MCP request was interrupted by the local user." }
      };
    }
    const code = error && typeof error === "object" && "code" in error && String(error.code).startsWith("MCP_")
      ? String(error.code)
      : "MCP_REQUEST_FAILED";
    if (code !== "MCP_RPC_ERROR") session.status = "failed";
    session.lastError = {
      code,
      message: error instanceof Error ? error.message : String(error)
    };
    return { ok: false, error: session.lastError };
  }
}

function abortError() {
  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
}

function mcpTimeoutError(method: string, stderr: string) {
  const error = new Error(`MCP request timed out: ${method}${stderr ? `; stderr: ${summarizeStderr(stderr)}` : ""}`);
  error.name = "TimeoutError";
  Object.defineProperty(error, "code", { value: "MCP_REQUEST_TIMEOUT" });
  return error;
}

function isAbortError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }
  const record = error as { name?: unknown; code?: unknown };
  return record.name === "AbortError" || record.code === "ABORT_ERR";
}

/**
 * @param {ReturnType<typeof normalizeServers>[number]} server
 * @param {string} cwd
 * @param {Record<string, unknown> | undefined} config
 */
function createStdioSession(server: McpServer, cwd: string, config: Record<string, unknown> | undefined): StdioSession {
  const envWithProxy = withProxyEnvironment({ ...process.env, ...server.env }, { config });
  const scrubbed = scrubEnvironment(envWithProxy, { allow: server.envAllowlist });
  const child = spawn(server.command, server.args, {
    cwd: server.cwd ? path.resolve(cwd, server.cwd) : cwd,
    env: scrubbed.env as NodeJS.ProcessEnv,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"]
  });

  const pending = new Map<number, PendingEntry>();
  let nextId = 1;
  const session: StdioSession = {
    name: server.name,
    status: "starting",
    child,
    lines: null,
    stderr: "",
    scrubbedEnv: scrubbed.removed,
    toolsCache: null,
    lastError: null,
    serverInfo: null,
    request(method: string, params: Record<string, unknown>, signal: AbortSignal | undefined = undefined) {
      const id = nextId;
      nextId += 1;
      const message = { jsonrpc: "2.0", id, method, params };

      return new Promise((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
          clearTimeout(timeout);
          if (signal) {
            signal.removeEventListener("abort", onAbort);
          }
          pending.delete(id);
        };
        const finishResolve = (value: unknown) => {
          if (settled) {
            return;
          }
          settled = true;
          cleanup();
          resolve(value);
        };
        const finishReject = (value: unknown) => {
          if (settled) {
            return;
          }
          settled = true;
          cleanup();
          reject(value);
        };
        const timeout = setTimeout(() => {
          finishReject(mcpTimeoutError(method, session.stderr));
        }, method === "initialize" ? server.startupTimeoutMs : server.requestTimeoutMs);
        const onAbort = () => {
          sendCancellationNotification(session, id, "aborted");
          finishReject(abortError());
        };
        if (signal) {
          if (signal.aborted) {
            finishReject(abortError());
            return;
          }
          signal.addEventListener("abort", onAbort, { once: true });
        }
        pending.set(id, {
          resolve: finishResolve,
          reject: (error: Error) => finishReject(error),
          timeout
        });
        child.stdin.write(`${JSON.stringify(message)}\n`);
      });
    },
    notify(method: string, params: Record<string, unknown>) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
    },
    close() {
      closePending(pending, new Error("MCP session closed"));
      session.lines?.close();
      child.stdin.end();
      child.kill("SIGTERM");
      session.status = "closed";
    }
  };

  child.stdin.on("error", error => closePending(pending, error));
  child.stderr.on("data", (chunk: Buffer | string) => {
    session.stderr += Buffer.from(chunk).toString("utf8");
    if (session.stderr.length > 4000) {
      session.stderr = session.stderr.slice(-4000);
    }
  });

  child.on("error", (error: Error) => {
    session.status = "failed";
    session.lastError = { code: "MCP_PROCESS_ERROR", message: error.message };
    closePending(pending, error);
  });

  child.on("exit", (code, signal) => {
    if (session.status !== "closed" && !session.lastError) {
      session.status = "failed";
      session.lastError = { code: "MCP_PROCESS_EXITED", message: `MCP server exited code=${code} signal=${signal}` };
    }
    closePending(pending, Object.assign(new Error(session.lastError?.message ?? "MCP server exited"), {
      code: session.lastError?.code ?? "MCP_PROCESS_EXITED"
    }));
  });

  const lines = createBoundedJsonLineReader(child.stdout, {
    maxFrameBytes: MCP_STDIO_MAX_FRAME_BYTES,
    onLine(line: string) {
      if (!line.trim()) {
        return;
      }
      handleMessage(line, pending, session);
    },
    onError(error: Error & { code: string }) {
      session.status = "failed";
      session.lastError = { code: error.code, message: error.message };
      closePending(pending, error);
      try {
        child.stdout.destroy();
      } catch {
        // The transport is already failing.
      }
      try {
        child.kill("SIGTERM");
      } catch {
        // The transport error has already settled all pending requests.
      }
    }
  });
  session.lines = lines;

  return session;
}

/**
 * @param {import("node:stream").Readable} input
 * @param {{ maxFrameBytes: number; onLine: (line: string) => void; onError: (error: Error & { code: string }) => void }} options
 */
function createBoundedJsonLineReader(input: import("node:stream").Readable, options: { maxFrameBytes: number; onLine: (line: string) => void; onError: (error: Error & { code: string }) => void }): McpLineReader {
  let chunks: Buffer[] = [];
  let frameBytes = 0;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    chunks = [];
    frameBytes = 0;
    input.removeListener("data", onData);
    input.removeListener("end", onEnd);
  }

  function emitLine() {
    let frame = Buffer.concat(chunks, frameBytes);
    chunks = [];
    frameBytes = 0;
    if (frame.length > 0 && frame[frame.length - 1] === 0x0d) {
      frame = frame.subarray(0, frame.length - 1);
    }
    options.onLine(frame.toString("utf8"));
  }

  /** @param {Buffer | Uint8Array | string} chunk */
  function onData(chunk: Buffer | Uint8Array | string) {
    if (closed) return;
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    let offset = 0;
    while (offset < buffer.length && !closed) {
      const newline = buffer.indexOf(0x0a, offset);
      const end = newline >= 0 ? newline : buffer.length;
      const segmentBytes = end - offset;
      const observedBytes = frameBytes + segmentBytes;
      if (observedBytes > options.maxFrameBytes) {
        const error = mcpTransportFrameTooLargeError(options.maxFrameBytes, observedBytes);
        close();
        options.onError(error);
        return;
      }
      if (segmentBytes > 0) {
        chunks.push(buffer.subarray(offset, end));
        frameBytes += segmentBytes;
      }
      if (newline < 0) {
        return;
      }
      emitLine();
      offset = newline + 1;
    }
  }

  function onEnd() {
    if (closed) return;
    if (frameBytes > 0) {
      emitLine();
    }
    close();
  }

  input.on("data", onData);
  input.once("end", onEnd);
  return { close };
}

/**
 * @param {number} maxBytes
 * @param {number} observedBytes
 */
function mcpTransportFrameTooLargeError(maxBytes: number, observedBytes: number) {
  return Object.assign(new Error(`MCP stdio response frame exceeds the ${maxBytes}-byte safety limit`), {
    code: "MCP_TRANSPORT_FRAME_TOO_LARGE",
    maxBytes,
    observedBytes
  });
}

function sendCancellationNotification(session: StdioSession, requestId: unknown, reason: string) {
  try {
    session.notify("notifications/cancelled", {
      requestId,
      reason
    });
  } catch {
    // The client-side abort still resolves promptly even if the server cannot
    // accept cancellation notifications.
  }
}

function closeStoredSession(session: StdioSession | undefined) {
  if (session && session.status !== "closed") {
    session.close();
  }
}

function sessionStatus(session: StdioSession | undefined, server: McpServer) {
  if (!server.enabled) {
    return "disabled";
  }
  return session?.status ?? "not_connected";
}

function summarizeStderr(value: unknown) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length <= 500 ? text : `${text.slice(0, 500)}...`;
}

function closePending(pending: Map<number, PendingEntry>, error: Error) {
  for (const entry of pending.values()) {
    entry.reject(error);
  }
  pending.clear();
}

/**
 * @param {string} line
 * @param {Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timeout: NodeJS.Timeout }>} pending
 */
function handleMessage(line: string, pending: Map<number, PendingEntry>, session: StdioSession) {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }

  const record = asRecord(message);
  if (record.method === "notifications/tools/list_changed") invalidateTools(session);
  if (typeof record.id !== "number") {
    return;
  }

  const entry = pending.get(record.id);
  if (!entry) {
    return;
  }

  if (record.error) {
    const error = asRecord(record.error);
    entry.reject(new Error(typeof error.message === "string" ? error.message : "MCP server returned an error"));
  } else {
    entry.resolve(record.result ?? {});
  }
}
