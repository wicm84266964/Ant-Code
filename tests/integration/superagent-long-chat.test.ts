import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadConfig } from "../../src/config/load-config.ts";
import { createSuperagent } from "../../src/superagent/controller.ts";
import { openControllerConversation } from "../../src/superagent/conversation.ts";
import { controllerPromptBudget, prepareControllerHistory } from "../../src/superagent/conversation-context.ts";
import { openSuperagentState } from "../../src/superagent/state.ts";

test("long main chat restores its tail, compacts to a smaller budget and searches early decisions", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ant-main-chat-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const env = { LAB_AGENT_HOME: directory };
  const policy = { enabled: true };
  const saved = await openControllerConversation(directory, policy, env);
  for (let turn = 1; turn <= 31; turn++) {
    await saved.begin({ role: "user", content: turn === 1 ? "已确认：北斗校验项目使用三组数据。" : "第 " + turn + " 轮 " + "x".repeat(750) + "尾部决定" + turn });
    await saved.finish({ role: "assistant", content: "记录完毕 " + turn });
  }
  const restored = await openControllerConversation(directory, policy, env);
  assert.equal(restored.id, saved.id);
  assert.equal(restored.recent.length, 25);
  assert.equal(restored.before, 37);
  const previous = await restored.page(restored.before, 25);
  assert.equal(previous.messages.length, 25);
  assert.equal(previous.before, 12);
  assert.equal((await restored.page(previous.before, 25)).messages[0].id, 1);
  assert.equal(previous.messages.at(-1)?.id, restored.before);
  assert.equal(restored.recent[0].id, 38);
  assert.equal((await restored.page()).messages.length, 40);
  assert.equal(restored.contextMessages.length, 62);
  assert.equal(restored.contextMessages[0].id, 1);
  const messageContents = ({ contextMessages }: typeof saved) => contextMessages.map(({ id, role, content }) => ({ id, role, content }));
  assert.deepEqual(messageContents(restored), messageContents(saved));

  const requests: Record<string, unknown>[] = [];
  const mock = http.createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    requests.push(body);
    const last = body.messages.at(-1);
    let message: Record<string, unknown> = { role: "assistant", content: "北斗校验使用三组数据。" };
    if (body.tools?.some((tool) => tool.function.name === "search_main_chat") && last.role !== "tool") {
      message = { role: "assistant", content: null, tool_calls: [{ id: "early", type: "function", function: {
        name: "search_main_chat", arguments: '{"query":"北斗校验"}'
      } }] };
    }
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ id: "chatcmpl-test", choices: [{ finish_reason: message.tool_calls ? "tool_calls" : "stop", message }] }));
  });
  await new Promise<void>((resolve) => mock.listen(0, "127.0.0.1", resolve));
  t.after(() => { mock.closeAllConnections(); mock.close(); });
  const address = mock.address();
  assert.ok(address && typeof address === "object");
  const configured = {
    ...env, LAB_MODEL_GATEWAY_URL: `http://127.0.0.1:${address.port}/v1/chat/completions`,
    LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat", LAB_AGENT_MODEL: "mock-model"
  };
  const config = await loadConfig({ cwd: directory, env: configured });
  const small = { ...config, context: { ...config.context, maxTokens: 2500, modelMaxTokens: 2500 } };
  const budget = controllerPromptBudget(small, []);
  const { createLabModelGateway } = await import("../../src/model-gateway/client.ts");
  const system = { role: "system", content: "协助用户" };
  const turn = [{ role: "user", content: "继续上次的验证" }];
  const fullContext = await prepareControllerHistory({ history: restored, gateway: createLabModelGateway(config),
    budget: controllerPromptBudget(config, []), system, turn });
  assert.equal(fullContext.length, 62);
  assert.equal(fullContext[0].content, restored.contextMessages[0].content);
  assert.equal(requests.length, 0);
  const context = await prepareControllerHistory({ history: restored, gateway: createLabModelGateway(small), budget, system, turn,
    onCompactionSaveError: () => assert.fail("compaction should be saved") });
  assert.ok(budget.fits([system, ...context, ...turn]));
  assert.ok(context.length < 24);
  assert.match(restored.summary?.text ?? "", /三组数据/);
  const batches = requests.length;
  assert.ok(batches > 1);
  assert.ok(requests.every(body => budget.fits(body.messages as Record<string, unknown>[], [])));
  assert.match(JSON.stringify(requests), /尾部决定2/);
  const through = restored.summary?.through ?? 0;
  assert.ok(through > 0);
  assert.equal(restored.contextMessages[0].id, through + 1);
  const reopened = await openControllerConversation(directory, policy, env);
  assert.deepEqual(reopened.summary, restored.summary);
  assert.equal(reopened.contextMessages[0].id, through + 1);
  assert.equal(reopened.recent.length, 25);
  const afterRestart = await prepareControllerHistory({ history: reopened, gateway: createLabModelGateway(small), budget, system, turn,
    onCompactionSaveError: () => assert.fail("compaction should be saved") });
  assert.deepEqual(afterRestart, context);
  assert.equal(requests.length, batches);

  const controller = await createSuperagent({ directory, env: configured, notify() {} });
  assert.match(await controller.chat("还记得我们怎么决定的吗"), /三组数据/);
  const search = requests.findLast((body) => (body.messages as Array<{ role: string }>).at(-1)?.role === "tool");
  assert.match(JSON.stringify(search), /北斗校验项目使用三组数据/);
  await controller.clearHistory();
  const cleared = await openControllerConversation(directory, policy, env);
  assert.notEqual(cleared.id, restored.id);
  assert.equal(cleared.summary, undefined);
  assert.deepEqual(await cleared.search("北斗校验"), []);
  await controller.close();
});

test("main chat keeps a reusable history prefix beyond 50 messages until it reaches the configured budget", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ant-main-chat-cache-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const env = { LAB_AGENT_HOME: directory };
  const history = await openControllerConversation(directory, { enabled: true }, env);
  for (let turn = 1; turn <= 29; turn++) {
    await history.begin({ role: "user", content: `question ${turn}` });
    await history.finish({ role: "assistant", content: `answer ${turn}` });
  }

  let summaryRequests = 0;
  const requests: Array<{
    messages: Array<{ role: string; content: string }>; affinity?: string; includeUsage?: boolean;
  }> = [];
  const mock = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (body.stream) {
      requests.push({ messages: body.messages, affinity: String(request.headers["x-session-affinity"] ?? ""),
        includeUsage: body.stream_options?.include_usage });
    } else {
      summaryRequests += 1;
    }
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ id: "chatcmpl-cache-test",
      choices: [{ finish_reason: "stop", message: { role: "assistant", content: body.stream ? "OK" : "Earlier fixture summary" } }] }));
  });
  await new Promise<void>((resolve) => mock.listen(0, "127.0.0.1", resolve));
  t.after(() => { mock.closeAllConnections(); mock.close(); });
  const address = mock.address();
  assert.ok(address && typeof address === "object");
  const configured = { ...env, LAB_MODEL_GATEWAY_URL: `http://127.0.0.1:${address.port}/v1/chat/completions`,
    LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat", LAB_AGENT_MODEL: "mock-model" };
  const controller = await createSuperagent({ directory, env: configured, notify() {} });
  t.after(() => controller.close());
  for (let reply = 1; reply <= 4; reply++) await controller.chat(`continuation ${reply}`);

  assert.equal(summaryRequests, 0);
  assert.equal(requests.length, 4);
  for (const [index, next] of requests.entries()) {
    assert.equal(next.messages[1].content, "question 1");
    assert.equal(next.messages.length, 60 + index * 2);
    if (index === 0) continue;
    const previous = requests[index - 1];
    assert.equal(previous.affinity, controller.conversationId);
    assert.equal(next.affinity, previous.affinity);
    assert.equal(next.includeUsage, true);
    assert.deepEqual(next.messages.slice(0, previous.messages.length), previous.messages);
  }
  assert.equal((await controller.searchHistory("#1")).some(({ content }) => content === "question 1"), true);
});

test("a partially completed unregistration recovers from project state without running again", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-main-chat-recovery-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const directory = path.join(root, "superagent");
  const old = path.join(root, "old-project");
  const current = path.join(root, "new-project");
  await fs.mkdir(old);
  await fs.mkdir(current);
  const env = { LAB_AGENT_HOME: root };
  const projects = await openSuperagentState(directory);
  const registered = await projects.register(old);
  const selected = await projects.register(current);
  await projects.grantFullAccess(selected.id);
  const history = await openControllerConversation(directory, { enabled: true }, env);
  await history.begin({ role: "user", content: "移除旧项目" });
  await history.checkpoint({ tool: "unregister_project", projectId: registered.id, target: registered.name });
  await projects.unregister(registered.id);

  const restored = await createSuperagent({ directory, env, notify() {} });
  assert.equal(restored.conversationId, history.id);
  assert.match(restored.conversation.at(-1)?.content ?? "", /已取消注册「old-project」/);
  assert.equal(restored.currentProjectId, selected.id);
  assert.equal(restored.projects[0].fullAccessGranted, true);
  assert.ok((await fs.stat(old)).isDirectory());
  await restored.close();
});

test("main chat storage policy covers history and its summary", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ant-main-chat-policy-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const env = { LAB_AGENT_TRANSCRIPT_KEY: "fixture-main-chat-key" };
  const history = await openControllerConversation(directory, { encryption: "required" }, env);
  await history.begin({ role: "user", content: "private chat body" });
  await history.finish({ role: "assistant", content: "private answer" });
  await history.saveSummary({ through: 2, text: "private summary" });
  const sessions = path.join(directory, ".lab-agent", "sessions");
  const names = await fs.readdir(sessions, { recursive: true });
  const files = names.filter((name) => name.endsWith(".enc"));
  assert.equal(files.length, 2);
  for (const file of files) assert.doesNotMatch(await fs.readFile(path.join(sessions, file), "utf8"), /private (chat body|summary|answer)/);
  const read = await openControllerConversation(directory, { encryption: "required" }, env);
  assert.equal(read.summary?.text, "private summary");
  const disabled = await openControllerConversation(directory, { enabled: false }, env);
  assert.equal(disabled.recent.length, 0);
  await disabled.begin({ role: "user", content: "only in memory" });
  await disabled.finish({ role: "assistant", content: "memory reply" });
  assert.deepEqual(await read.search("only in memory"), []);
});
