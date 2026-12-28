// Streamable HTTP. An RPC can reply with one JSON object or a finite portion
// of an SSE stream. A completed call must never be replayed on transport loss.
type Rpc = Record<string, unknown>;
type Endpoint = {
  url: string;
  token?: string;
  requestTimeoutMs: number;
  startupTimeoutMs: number;
};

const frameLimit = 64 * 1024 * 1024;
function failure(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

async function receive(response: Response, id: number, invalidate: () => void) {
  const reader = response.body?.getReader();
  if (!reader) throw failure("MCP_INVALID_RESPONSE", "MCP did not return a response body");
  const stream = response.headers.get("content-type")?.includes("text/event-stream");
  const decoder = new TextDecoder();
  let bytes = 0;
  let pending = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      bytes += value?.length ?? 0;
      if (bytes > frameLimit) throw failure("MCP_TRANSPORT_FRAME_TOO_LARGE", "MCP response exceeds 64 MiB");
      pending += decoder.decode(value, { stream: !done });
      const frames = stream ? pending.split(/\r?\n\r?\n/) : [pending];
      pending = done ? "" : frames.pop()!;
      for (const frame of frames) {
        const text = stream ? frame.split(/\r?\n/).filter(line => line.startsWith("data:"))
          .map(line => line.slice(5).trimStart()).join("\n") : frame;
        if (!text.trim()) continue;
        let message: Rpc;
        try { message = JSON.parse(text); }
        catch { throw failure("MCP_INVALID_RESPONSE", "Invalid MCP JSON response"); }
        if (message.method === "notifications/tools/list_changed") invalidate();
        if (message.id !== id) continue;
        if (message.error) throw failure("MCP_RPC_ERROR", String((message.error as Rpc).message ?? "MCP server returned an error"));
        if ("result" in message) return message.result;
      }
      if (done) throw failure("MCP_INVALID_RESPONSE", "MCP response missing the requested id");
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export function createHttpTransport(server: Endpoint, invalidate: () => void) {
  const lifetime = new AbortController();
  let version = "";
  let sessionId = "";
  let nextId = 0;
  const headers = () => ({
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...(server.token ? { authorization: "Bearer " + server.token } : {}),
    ...(sessionId ? { "mcp-session-id": sessionId } : {}),
    ...(version ? { "mcp-protocol-version": version } : {})
  });

  async function send(method: string, params: Rpc, id?: number, signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(method === "initialize" ? server.startupTimeoutMs : server.requestTimeoutMs);
    const combined = AbortSignal.any([lifetime.signal, timeout, ...(signal ? [signal] : [])]);
    try {
      const response = await fetch(server.url, {
        method: "POST", redirect: "error", headers: headers(), signal: combined,
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params })
      });
      if (!response.ok || id === undefined) {
        await response.body?.cancel().catch(() => {});
        if (!response.ok) throw failure("MCP_HTTP_ERROR", "MCP HTTP " + response.status + " (" + method + ")");
        return;
      }
      const result = await receive(response, id, invalidate);
      if (method === "initialize") {
        version = String((result as Rpc)?.protocolVersion ?? params.protocolVersion);
        sessionId = response.headers.get("mcp-session-id") ?? "";
      }
      return result;
    } catch (error) {
      if (timeout.aborted) throw failure("MCP_REQUEST_TIMEOUT", "MCP request timed out: " + method);
      if (signal?.aborted || lifetime.signal.aborted) throw new DOMException("MCP request cancelled", "AbortError");
      throw error;
    }
  }

  return {
    request: (method: string, params: Rpc, signal?: AbortSignal) => send(method, params, ++nextId, signal),
    notify: async (method: string, params: Rpc) => { await send(method, params); },
    close() {
      lifetime.abort();
      if (sessionId) void fetch(server.url, {
        method: "DELETE", redirect: "error", headers: headers(), signal: AbortSignal.timeout(2000)
      }).then(response => response.body?.cancel()).catch(() => {});
    }
  };
}
