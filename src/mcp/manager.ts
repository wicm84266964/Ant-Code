import { createHash } from "node:crypto";
import { createMcpRuntime } from "./runtime.ts";

type Options = NonNullable<Parameters<typeof createMcpRuntime>[0]>;
type Lease = {
  sessions: NonNullable<Options["sessions"]>;
  users: number;
  timer?: NodeJS.Timeout;
};

export class McpManager {
  private readonly pool = new Map<string, Lease>();
  private readonly idleMs: number;
  constructor(idleMs = 120_000) {
    this.idleMs = idleMs;
  }

  acquire(sessionId: string, options: Options) {
    // Only transport state is shared. A new facade takes the current approvals
    // and cancellation signal for every turn.
    const mcp = options.config?.mcp as { servers?: Array<{authRef?: string}> } | undefined;
    const auth = Array.isArray(mcp?.servers) ? mcp.servers.map(server => server?.authRef ? [
      process.env["ANT_CODE_MCP_" + server.authRef + "_URL"], process.env["ANT_CODE_MCP_" + server.authRef + "_TOKEN"]
    ] : null) : [];
    const key = createHash("sha256").update(JSON.stringify([
      sessionId, options.cwd, options.policy, mcp, auth, options.config?.web, options.config?.proxy
    ])).digest("hex");
    let entry = this.pool.get(key);
    if (!entry) {
      entry = { sessions: new Map(), users: 0 };
      this.pool.set(key, entry);
    }
    clearTimeout(entry.timer);
    entry.users++;
    const runtime = createMcpRuntime({ ...options, sessions: entry.sessions });
    let released = false;
    return { ...runtime, close: () => {
      if (released) return;
      released = true;
      if (--entry.users || this.pool.get(key) !== entry) return;
      if (!entry.sessions.size) {
        this.pool.delete(key);
        return;
      }
      entry.timer = setTimeout(() => {
        runtime.close();
        this.pool.delete(key);
      }, this.idleMs);
      entry.timer.unref();
    } };
  }

  close() {
    for (const entry of this.pool.values()) {
      clearTimeout(entry.timer);
      for (const session of entry.sessions.values()) session.close();
      entry.sessions.clear();
    }
    this.pool.clear();
  }
}

const managers = new WeakMap<object, McpManager>();
export function mcpForOwner(owner: object) {
  if (!managers.has(owner)) managers.set(owner, new McpManager());
  return managers.get(owner)!;
}
export function disposeMcp(owner: object) {
  managers.get(owner)?.close();
  managers.delete(owner);
}
