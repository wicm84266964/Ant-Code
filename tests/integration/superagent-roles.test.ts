import assert from "node:assert/strict";
import test from "node:test";
import http from "node:http";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { trustWorkspace } from "../../src/permissions/workspace-trust.ts";
import { createSuperagent } from "../../src/superagent/controller.ts";

test("real dispatch, report and manual compaction use their own configured models and affinities", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-role-"));
  const cwd = path.join(root, "project");
  await fs.mkdir(cwd);
  const env = { LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline" };
  const calls: { model: string; affinity: string; body: string }[] = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    const { model, messages } = JSON.parse(body);
    calls.push({ model, affinity: String(req.headers["x-session-affinity"]), body });
    const dispatch = model === "main" && messages.at(-1).content === "派发";
    const message = dispatch ? { role: "assistant", content: null, tool_calls: [{
      id: "run", type: "function", function: { name: "dispatch_task",
        arguments: JSON.stringify({ scope: "project", objective: "核验", title: "核验", delivery: "routine", readonly: true }) }
    }] } : { role: "assistant", content: model + " 完成" };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ model, choices: [{ message, finish_reason: dispatch ? "tool_calls" : "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 40 } } }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const settings = { settingsVersion: 2, namespaces: {
    "model-providers": { providers: { local: { displayName: "local", transport: {
      protocol: "openai-chat", baseURL: "http://127.0.0.1:" + address.port + "/v1/chat/completions"
    }, auth: { mode: "none" }, models: ["main", "worker", "report", "compact"].map(id => ({ id })) } } },
    "default-model": { selection: { provider: "local", model: "main" } }
  } };
  await fs.writeFile(path.join(root, "settings.json"), JSON.stringify(settings));
  await trustWorkspace({ cwd, env });
  let observe = () => {};
  const agent = await createSuperagent({ directory: path.join(root, "superagent"), env, notify() {}, onUpdate() { observe(); } });
  const changes: boolean[] = [];
  observe = () => {
    const active = Boolean(agent.usage.compacting);
    if (active !== (changes.at(-1) ?? false)) changes.push(active);
    if (active) assert.equal(agent.usage.compaction, undefined);
  };
  t.after(() => agent.close());
  assert.match(await agent.compact("", new AbortController().signal), /暂无可进一步压缩/);
  assert.deepEqual(changes.splice(0), [true, false]);
  await agent.register(cwd);
  for (const role of ["worker", "report", "compact"]) await agent.preference("role", role + " " + role);
  assert.match(await agent.chat("派发"), /已交给分身/);
  const deadline = Date.now() + 5000;
  while (!agent.conversation.some(m => m.content === "report 完成") && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.deepEqual(calls.map(c => c.model), ["main", "worker", "report"]);
  assert.match(agent.usageReport(), /分身 1 次/);
  for (let i = 0; i < 8; i++) await agent.chat("原始记录" + i + "决定".repeat(300));
  const original = agent.conversationId;
  assert.equal(Object.hasOwn(agent.usage, "compaction"), false);
  assert.deepEqual(changes, []);
  await assert.rejects(agent.compact("", AbortSignal.abort()), { name: "AbortError" });
  assert.deepEqual(changes.splice(0), [true, false]);
  assert.match(await agent.compact("保留决定", new AbortController().signal), /模型摘要/);
  assert.deepEqual(changes.splice(0), [true, false]);
  assert.match(agent.usage.compaction ?? "", /模型摘要/);
  assert.equal(calls.at(-1)?.model, "compact");
  assert.match(calls.at(-1)!.body, /保留决定/);
  assert.equal(new Set(calls.map(c => c.affinity)).size, 4);
  assert.equal(agent.conversationId, original);
  assert.ok((await agent.searchHistory("原始记录0")).length);
  assert.match(agent.usageReport(), /压缩 1 次/);
  for (let i = 0; i < 8; i++) await agent.chat("补充记录" + i + "进度".repeat(150));
  await agent.preference("context", "32k");
  await agent.preference("context", "threshold 1%");
  assert.deepEqual(changes, []);
  await agent.chat("接着说");
  assert.deepEqual(changes, [true, false]);
  assert.equal(calls.at(-2)?.model, "compact");
  assert.equal(calls.at(-1)?.model, "main");
});
