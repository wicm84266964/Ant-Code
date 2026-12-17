import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isSea } from "node:sea";
import { withFileMutationLock } from "../storage/durable-file.ts";
import { SERVICE_FLAG, SERVICE_VERSION, superagentDirectory, type LocalCall, type LocalEndpoint, type LocalSnapshot } from "./local-protocol.ts";
import { openServiceLog, SERVICE_LOG } from "./service-diagnostics.ts";

export type SuperagentConnection = Omit<ReturnType<typeof createConnection>, "watchState"> & {
  startedService?: boolean;
  watchState?: ReturnType<typeof createConnection>["watchState"];
};

export async function connectSuperagent(env: NodeJS.ProcessEnv) {
  const directory = superagentDirectory(env);
  const endpointFile = path.join(directory, "endpoint.json");
  return withFileMutationLock(path.join(directory, "launch"), async () => {
    const deadline = Date.now() + 12000;
    let current = await probe(endpointFile);
    while (current?.stopping && Date.now() < deadline) {
      await delay(80);
      current = await probe(endpointFile);
    }
    if (current?.stopping) throw new Error("SuperAgent 后台正在关闭，请稍后重试。");
    if (current) return current.connection;

    const args = isSea() ? [SERVICE_FLAG] : [path.resolve(process.argv[1]), SERVICE_FLAG];
    const log = await openServiceLog(directory);
    let child;
    let failure: Error | undefined;
    try {
      child = spawn(process.execPath, args, { cwd: directory, env, detached: true, windowsHide: true,
        stdio: ["ignore", "ignore", log.fd] });
      child.on("error", (error) => { failure = error; });
      child.unref();
    } finally {
      await log.close().catch(() => {});
    }
    while (Date.now() < deadline) {
      if (failure) throw failure;
      const candidate = await probe(endpointFile);
      if (candidate && !candidate.stopping) return { ...candidate.connection, startedService: true };
      if (child.exitCode !== null) break;
      await delay(80);
    }
    throw new Error(`无法启动 SuperAgent 后台。诊断日志：${path.join(directory, SERVICE_LOG)}`);
  }, { timeoutMs: 16000, staleMs: 500 });
}

function createConnection(endpoint: LocalEndpoint) {
  const url = `http://127.0.0.1:${endpoint.port}`;
  async function request<T>(route: string, call?: LocalCall, signal?: AbortSignal): Promise<T> {
    const response = await fetch(url + route, {
      method: call ? "POST" : "GET",
      headers: { authorization: `Bearer ${endpoint.token}`, ...(call ? { "content-type": "application/json" } : {}) },
      body: call ? JSON.stringify(call) : undefined,
      redirect: "error",
      signal
    });
    const result = await response.json();
    if (!response.ok) {
      if (result?.error === "未知操作。" && call && (call.action.startsWith("clone-") ||
          ["context", "compact", "usage", "startup", "default-effort", "role", "efforts", "select-effort", "detect-efforts", "models", "refresh-models", "select-model", "select-provider-model", "memory", "unregister", "history-page", "history-search", "history-clear", "child-task-parents", "file-task-parents", "task-history-page"].includes(call.action))) {
        throw new Error("当前后台版本不支持此命令。请在 TUI 右上角关闭主控并确认，再重新启动 Ant Code。");
      }
      throw new Error(result?.error ?? "SuperAgent 后台请求失败。");
    }
    return result as T;
  }
  return {
    pid: endpoint.pid,
    watchState(revision: number, signal: AbortSignal) {
      return request<LocalSnapshot | null>(`/state?afterStateRevision=${revision}`, undefined, signal);
    },
    snapshot(signal?: AbortSignal, afterChatRevision?: number) {
      const route = afterChatRevision === undefined ? "/state" : `/state?afterChatRevision=${afterChatRevision}`;
      return request<LocalSnapshot>(route, undefined, signal);
    },
    call<T>(call: LocalCall, signal?: AbortSignal) { return request<T>("/call", call, signal); }
  };
}

async function probe(endpointFile: string) {
  let endpoint: LocalEndpoint;
  try {
    endpoint = JSON.parse(await fs.readFile(endpointFile, "utf8"));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
  if (!endpoint || !Number.isInteger(endpoint.port) || endpoint.port < 1 || endpoint.port > 65535 ||
      typeof endpoint.token !== "string" || !/^[a-f0-9]{64}$/.test(endpoint.token)) {
    throw new Error("SuperAgent 后台连接记录无效。");
  }
  const connection = createConnection(endpoint);
  let snapshot: LocalSnapshot;
  try {
    snapshot = await connection.snapshot(AbortSignal.timeout(800));
  } catch {
    return null;
  }
  if (endpoint.version !== SERVICE_VERSION) throw new Error("SuperAgent 后台版本与当前终端不兼容。");
  return { connection, stopping: snapshot.stopping };
}
