import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import http from "node:http";
import { once } from "node:events";
import { createMcpRuntime } from "../../src/mcp/runtime.ts";
import { McpManager } from "../../src/mcp/manager.ts";
import { createToolRuntime } from "../../src/tools/runtime.ts";
import { deliverToolResult } from "../../src/core/tool-delivery.ts";
import { formatToolResultForModel } from "../../src/tools/result-view.ts";
import { webSearchTool, parseBingHtml } from "../../src/tools/web-tools.ts";
import { rankResults } from "../../src/tools/search-ranking.ts";
import { createWebCache } from "../../src/tools/web-cache.ts";

const cwd = process.cwd();
const env = { NO_PROXY: "*" };
const echo = { name: "echo", command: process.execPath, args: [path.resolve("tests/fixtures/mcp-echo-server.ts")], toolRisks: { echo: "read" } };
const config = { mcp: { servers: [echo] } };
async function serve(t, handler) {
  const server = http.createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); server.closeAllConnections(); });
  return "http://127.0.0.1:" + server.address().port;
}

test("MCP model delivery keeps discovery, arguments, prompts, resources and follow-up results", async t => {
  const mcpRuntime = createMcpRuntime({ cwd, config });
  t.after(() => mcpRuntime.close());
  const runtime = createToolRuntime({ cwd, mcpRuntime });
  for (const [kind, expected] of [["tools", "inputSchema"], ["prompts", "review"], ["resources", "memo://hello"], ["resource", "resource:memo://hello"]]) {
    const raw = await runtime.execute("mcp_list", { server: "echo", kind, uri: "memo://hello" });
    const view = await deliverToolResult("mcp_list", raw, { session: {}, maxBytes: 8192 });
    assert.ok(view.content.includes(expected), view.content);
    if (kind === "tools") {
      const tool = JSON.parse(view.content.split("\n").find(line => line.startsWith("{")));
      const outcome = await runtime.execute("mcp_call", { server: "echo", tool: tool.name, arguments: { message: "hello" } });
      assert.match(formatToolResultForModel("mcp_call", outcome).content, /hello/);
    }
  }
  const filtered = await runtime.execute("mcp_list", { server: "echo", tool: "missing" });
  assert.match(formatToolResultForModel("mcp_list", filtered).content, /tools=0/);
  const big = { ok: true, result: { tools: [{ name: "large", inputSchema: { required: ["arg"], description: "a".repeat(3000) } }] } };
  const view = formatToolResultForModel("mcp_list", big, { maxBytes: 512 });
  assert.match(view.content, /large.*arg/);
  assert.equal(view.truncated, true);
});

test("MCP leases reuse the same session across turns, isolate roles and release on idle", async t => {
  const manager = new McpManager(45);
  t.after(() => manager.close());
  const a = manager.acquire("one", { cwd, config });
  assert.equal((await a.listTools("echo")).cached, false);
  a.close();
  const b = manager.acquire("one", { cwd, config });
  assert.equal((await b.listTools("echo")).cached, true);
  assert.equal((await b.listTools("echo", true)).cached, false);
  assert.equal(manager.acquire("two", { cwd, config }).status().servers[0].cachedTools, 0);
  assert.equal(manager.acquire("one", { cwd, config, policy: { readonly: true } }).status().servers[0].cachedTools, 0);
  b.close();
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(manager.acquire("one", { cwd, config }).status().servers[0].cachedTools, 0);
});

test("Streamable HTTP handles JSON, SSE, pagination, server errors, invalidation and scoped credentials", async t => {
  const calls = [];
  const endpoint = await serve(t, async (req, res) => {
    if (req.method === "DELETE") return res.writeHead(204).end();
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const msg = JSON.parse(Buffer.concat(chunks).toString());
    calls.push({ name: msg.method, auth: req.headers.authorization, id: req.headers["mcp-session-id"] });
    const send = value => JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: value });
    if (msg.method === "initialize") {
      res.setHeader("mcp-session-id", "fixture-session");
      return res.end(send({ protocolVersion: msg.params.protocolVersion, serverInfo: { name: "test" } }));
    }
    if (msg.id === undefined) return res.writeHead(202).end();
    res.setHeader("content-type", "text/event-stream");
    if (msg.method === "tools/list") {
      const result = msg.params.cursor ? { tools: [{ name: "two" }] } : { tools: [{ name: "one" }], nextCursor: "more" };
      return res.end("data: " + send(result) + "\r\n\r\n");
    }
    res.write('data: {"jsonrpc":"2.0","method":"notifications/tools/list_changed"}\n\n');
    res.end("data: " + send({ isError: true, content: [{ type: "text", text: "No such entry" }] }) + "\n\n");
  });
  process.env.ANT_CODE_MCP_FIXTURE_URL = endpoint;
  process.env.ANT_CODE_MCP_FIXTURE_TOKEN = "fixture-credential";
  t.after(() => { delete process.env.ANT_CODE_MCP_FIXTURE_URL; delete process.env.ANT_CODE_MCP_FIXTURE_TOKEN; });
  const remote = { name: "remote", transport: "http", url: endpoint, authRef: "FIXTURE", toolRisks: { one: "read" } };
  const mcpRuntime = createMcpRuntime({ cwd, config: { mcp: { servers: [remote] } } });
  t.after(() => mcpRuntime.close());
  const tools = await mcpRuntime.listTools("remote");
  assert.deepEqual(tools.tools.map(x => x.name), ["one", "two"]);
  const exec = await createToolRuntime({ cwd, mcpRuntime }).execute("mcp_call", { server: "remote", tool: "one" });
  assert.equal(exec.ok, false);
  assert.match(formatToolResultForModel("mcp_call", exec).content, /ok=false[\s\S]*No such entry/);
  assert.equal((await mcpRuntime.listTools("remote")).cached, false);
  assert.equal(calls.filter(x => x.name === "tools/call").length, 1);
  assert.ok(calls.every(x => x.auth === "Bearer fixture-credential"));
  assert.ok(calls.slice(1).every(x => x.id === "fixture-session"));
  assert.doesNotMatch(JSON.stringify(mcpRuntime.listServers()), /fixture-credential/);
  const denied = createMcpRuntime({ cwd, config: { mcp: { servers: [{ ...remote, authRef: undefined, url: "https://mcp.example.org/" }] } }, policy: { networkMode: "offline" } });
  assert.equal((await denied.listTools("remote")).blocked, true);
});

test("configured SearXNG stays private, ranks useful results, deduplicates and respects domains", async t => {
  let requests = 0;
  const site = await serve(t, (req, res) => {
    requests++;
    res.end(JSON.stringify({ results: [
      ...Array.from({ length: 5 }, (_, i) => ({ title: "Other", url: "https://unrelated.test/" + i })),
      { title: "Locator docs", url: "https://docs.test/ref" },
      { title: "Locator docs", url: "https://docs.test/ref?utm_source=feed" }
    ] }));
  });
  const rt = createToolRuntime({ cwd, config: { web: { searxngUrl: site } }, policy: { networkMode: "lab-only" } });
  const search = refresh => rt.execute("web_search", { query: "locator docs", searxngUrl: "https://other.invalid", domains: ["docs.test"], refresh });
  const [a,b] = await Promise.all([search(false), search(false)]);
  assert.deepEqual(a, b);
  assert.equal(a.result.provider, "searxng");
  assert.deepEqual(a.result.results.map(x => x.url), ["https://docs.test/ref"]);
  assert.equal(requests, 1);
  await search(true);
  assert.equal(requests, 2);
});

test("Bing extracts destination from encoded links without guessing breadcrumb homepages", () => {
  const link = "https://docs.test/api?id=3";
  const html = x => '<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?u=' + x + '">Page</a></h2><cite>docs.test › api</cite></li>';
  assert.equal(parseBingHtml(html("a1" + Buffer.from(link).toString("base64url")))[0].url, link);
  assert.equal(parseBingHtml(html("broken")).length, 0);
  assert.equal(rankResults("getByRole documentation", [{ url: link, title: "Unrelated", snippet: "" }], []).length, 0);
});

test("structured providers use their own request contracts and never expose keys in results", async t => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({url, options});
    const rows = [{ title: "Test API", url: "https://docs.test/api", highlights: ["Test text"], content: "Test text", description: "Test text" }];
    return Response.json({ results: rows, web: { results: rows } });
  });
  for (const provider of ["brave", "tavily", "exa"]) {
    const search = await webSearchTool({ query: "Test API", domains: ["docs.test"],
      config: { web: { searchProviders: [provider] } },
      env: { ...env, BRAVE_SEARCH_API_KEY: "test-key", EXA_API_KEY: "test-key", TAVILY_API_KEY: "test-key" } });
    assert.equal(search.provider, provider);
    assert.equal(search.results[0].snippet, "Test text");
    assert.doesNotMatch(JSON.stringify(search), /test-key/);
  }
  assert.equal(requests[0].options.headers["X-Subscription-Token"], "test-key");
  assert.deepEqual(JSON.parse(requests[1].options.body).include_domains, ["docs.test"]);
  assert.deepEqual(JSON.parse(requests[2].options.body).includeDomains, ["docs.test"]);
});

test("search honours one total deadline and retains available results when another source hangs", async t => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("format=rss")) return new Response("<rss><item><title>Locator</title><link>https://test.org/page</link></item></rss>");
    return new Promise((_,reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)));
  });
  const timer = setTimeout(() => {}, 4000);
  t.after(() => clearTimeout(timer));
  const r = await webSearchTool({ query: "locator", env, config: { web: { searchProviders: ["rss", "duckduckgo"] } }, timeoutMs: 1000 });
  assert.equal(r.status, "partial");
  assert.equal(r.results[0].url, "https://test.org/page");
  assert.ok(r.failures.includes("timeout"));
});

test("web_fetch returns genuine errors, detects script shells, locates headings and rejects unapproved redirects", async t => {
  const site = await serve(t, (req,res) => {
    res.setHeader("content-type","text/html");
    if (req.url === "/missing") return res.writeHead(404).end("invalid page");
    if (req.url === "/redirect") return res.writeHead(302, {location: "https://outside.invalid/"}).end();
    if (req.url === "/spa") return res.end('<head><title>Test</title></head><div id="app"></div><script src="app.js"></script>');
    res.end("<title>Test</title><nav>Links</nav><main><h2>Intro</h2><p>First</p><h2>Details</h2><p>Second</p></main>");
  });
  const rt = createToolRuntime({ cwd, config: { web: { fetchProvider: "auto" } }, policy: { networkMode: "offline" } });
  const read = (p, options = {}) => rt.execute("web_fetch", { url: site+p, ...options });
  assert.equal((await read("/missing")).error.code, "WEB_HTTP_ERROR");
  assert.equal((await read("/redirect")).error.code, "WEB_REDIRECT_DENIED");
  assert.equal((await read("/spa")).error.code, "WEB_RENDER_REQUIRED");
  const page = await read("/", { find: "Details" });
  assert.match(page.result.content, /Details[\s\S]+Second/);
  assert.doesNotMatch(page.result.content, /Intro|Links/);
  assert.equal((await read("/", { find: "unknown" })).error.code, "WEB_PASSAGE_NOT_FOUND");
  const only = createToolRuntime({ cwd, config: { web: { fetchProvider: "mcp-only" } } });
  assert.equal((await only.execute("web_fetch", {url: site})).ok, false);
});

test("one cancelled cache subscriber leaves shared work running for another", async () => {
  const cache = createWebCache();
  const controller = new AbortController();
  let finish;
  const read = signal => new Promise(resolve => { finish = () => resolve(!signal.aborted); });
  const one = cache("same", false, controller.signal, read, () => true);
  const two = cache("same", false, undefined, read, () => true);
  controller.abort();
  finish();
  await assert.rejects(one);
  assert.equal(await two, true);
});

test("default documentation search requests the primary host and ranks its result before fallback pages", async t => {
  const hosts = [];
  t.mock.method(globalThis, "fetch", async url => {
    const host = new URL(url).hostname;
    hosts.push(host);
    if (host === "playwright.dev") {
      return new Response("<urlset><url><loc>https://playwright.dev/docs/locators</loc></url></urlset>");
    }
    return new Response("<rss><item><title>Locator Playwright</title><link>https://unrelated.test/</link></item></rss>");
  });
  const policy = { networkMode: "approved-web", allowedHosts: ["www.bing.com", "html.duckduckgo.com", "lite.duckduckgo.com"] };
  const request = { query: "Playwright locator getByRole documentation" };
  const reject = createToolRuntime({ cwd, policy, env, approve: () => false });
  assert.equal((await reject.execute("web_search", request)).blocked, true);
  assert.deepEqual(hosts, []);
  const rt = createToolRuntime({ cwd, policy, env, approve: ({decision}) => {
    assert.deepEqual(decision.origins, ["https://playwright.dev"]);
    return true;
  } });
  const r = await rt.execute("web_search", request);
  assert.equal(r.result.results[0].url, "https://playwright.dev/docs/locators");
  assert.deepEqual(hosts.sort(), ["playwright.dev", "www.bing.com"]);
});

test("configured search MCP uses its scoped tool and never falls through to the public network", async () => {
  const config = { web: { searchMcp: { server: "catalog", tool: "lookup", queryParam: "q" } } };
  let calls = 0;
  const mcpRuntime = { callTool: async (server, tool, args) => {
    calls++;
    assert.deepEqual([server, tool, args], ["catalog", "lookup", {q: "Locator"}]);
    return {ok: true, result: { structuredContent: { results: [
      {title: "Locator", url: "https://docs.test/ref"}, {title: "Locator", url: "https://other.test/"}
    ] } }};
  } };
  const search = allowedMcpServers => createToolRuntime({ cwd, config, mcpRuntime, allowedMcpServers })
    .execute("web_search", { query: "Locator", domains: ["docs.test"] });
  assert.equal((await search(["other"])).blocked, true);
  const r = await search(["catalog"]);
  assert.equal(r.result.provider, "mcp:catalog");
  assert.deepEqual(r.result.results.map(item => item.url), ["https://docs.test/ref"]);
  assert.equal(calls, 1);
});

test("GitHub release search retains date and prerelease status and a paid source stops after a hit", async t => {
  const hosts = [];
  t.mock.method(globalThis, "fetch", async url => {
    hosts.push(new URL(url).hostname);
    if (url.includes("/repos/test/ant/releases")) return Response.json([{
      tag_name: "v1", prerelease: true, html_url: "https://github.com/test/ant/releases/tag/v1", published_at: "2026-02-02"
    }]);
    return Response.json({results: [{title:"Guide",url:"https://docs.test/guide"}]});
  });
  const r = await webSearchTool({query: "test/ant releases", env, config: {web:{searchProviders:["github"]}}});
  assert.match(r.results[0].title, /prerelease/);
  assert.equal(r.results[0].published, "2026-02-02");
  await webSearchTool({query: "Guide", env: {...env,TAVILY_API_KEY:"fixture",EXA_API_KEY:"fixture"},
    config: {web:{searchProviders:["tavily","exa"]}}});
  assert.deepEqual(hosts, ["api.github.com","api.tavily.com"]);
});
