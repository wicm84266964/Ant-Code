import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { createSuperagent } from "../../src/superagent/controller.ts";
import { control, coordinate } from "../../src/computer/coordinator.ts";

async function until(check) {
  for (let i = 0; i < 300 && !check(); i++) await delay(25);
  assert.ok(check());
}

test("controller chat controls the shared queue without dispatching or stopping a project", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-controller-computer-"));
  const dir = path.join(root, "control");
  const cwd = path.join(root, "project");
  await fs.mkdir(cwd);
  let request, projectId, workerTurns = 0;
  const controllerRequests = [], workerRequests = [], results = [];
  const hold = Promise.withResolvers();
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const { messages, tools } = JSON.parse(raw);
    const names = tools?.map(t => t.function.name) ?? [];
    const message = { role: "assistant", content: "核对完成" };
    const call = (name, input) => {
      message.content = null;
      message.tool_calls = [{ id: "call-" + name, type: "function", function: { name, arguments: JSON.stringify(input) } }];
    };
    const receipt = messages.findLast(m => m.role === "tool");
    if (names.includes("computer")) {
      workerRequests.push({ names, raw });
      if (!workerTurns++) call("computer", { action: "takeover" });
      else await hold.promise;
    } else if (receipt?.tool_call_id === "call-control_computer") {
      results.push(JSON.parse(receipt.content));
    } else if (names.includes("dispatch_task")) {
      controllerRequests.push({ tools, raw, affinity: req.headers["x-session-affinity"] });
      if (request) call("control_computer", request);
      else call("dispatch_task", { title: "核对月报", projectId, scope: "project",
        delivery: "routine", objective: "等待用户完成登录，核对月报" });
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? "tool_calls" : "stop" }] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const env = { LAB_AGENT_HOME: root, LAB_MODEL_GATEWAY_URL: "http://127.0.0.1:" + server.address().port + "/v1/chat/completions",
    LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat", LAB_AGENT_MODEL: "mock-model", LAB_AGENT_NETWORK_MODE: "offline" };
  const agent = await createSuperagent({ directory: path.join(root, "service"), env, controlDirectory: dir, notify() {} });
  t.after(async () => {
    hold.resolve();
    await agent.close();
    server.closeAllConnections();
    server.close();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 4 });
  });

  async function chat(prompt, action, expected) {
    request = typeof action === "string" ? { action } : action;
    const before = results.length;
    await agent.chat(prompt);
    assert.equal(results.length, before + 1);
    assert.equal((await control("status", dir)).mode, expected);
    return results.at(-1);
  }
  assert.equal((await chat("先别动我的电脑", "pause", "pause")).mode, "pause");
  const main = controllerRequests[0];
  const tools = main.tools.map(t => t.function);
  assert.deepEqual(tools.find(t => t.name === "control_computer").parameters.properties.action.enum,
    ["status", "pause", "takeover", "resume", "stop"]);
  assert.ok(!tools.some(t => ["computer", "browser"].includes(t.name)));
  await chat("我来操作电脑", "takeover", "takeover");
  await chat("停止全部电脑操作", "stop", "stop");
  assert.match((await chat("仅恢复单个任务", { action: "resume", taskId: "other" }, "stop")).error, /指定任务/);
  await chat("可以继续操作电脑了", "resume", "ready");
  assert.equal(agent.listTasks().length, 0);

  projectId = (await agent.register(cwd)).id;
  await agent.authorizeProject(projectId);
  request = undefined;
  await agent.chat("请核对月报");
  await until(() => agent.questionSummaries().some(q => q.kind === "computer-takeover"));
  const task = agent.listTasks()[0];
  assert.equal((await control("status", dir)).mode, "takeover");
  assert.equal(workerRequests[0].names.includes("control_computer"), false);
  await chat("我登录好了，继续吧", "resume", "ready");
  assert.match(controllerRequests.at(-1).raw, /有分身在等用户交还控制权/);
  await until(() => workerTurns === 2);
  await coordinate({ dir, owner: task.sessionId, action: "observe", keys: ["desktop"] }, async () => {
    const status = await chat("谁在操作电脑", "status", "ready");
    assert.match(status.running[0].task, /核对月报/);
    assert.equal(status.running[0].action, "observe");
  });
  await chat("先暂停电脑操作，核对任务保留", "pause", "pause");
  assert.equal(agent.listTasks()[0].status, "running");
  assert.equal(agent.listTasks()[0].control, undefined);
  hold.resolve();
  await until(() => agent.listTasks()[0].status === "completed");
  await chat("继续使用电脑", "resume", "ready");
  assert.equal(agent.questionSummaries().length, 0);
  assert.equal(workerTurns, 2);
  assert.match(workerRequests[1].raw, /重新观察后继续/);

  await coordinate({ dir, owner: "other-client", action: "click", keys: ["desktop"] }, async () => {
    const status = await chat("谁在动我的电脑", "status", "ready");
    assert.equal(status.running[0].action, "click");
    assert.match(status.running[0].task, /未识别/);
    assert.ok(!JSON.stringify(status).includes("other-client"));
  });
  assert.equal(agent.listTasks()[0].id, task.id);
  assert.equal(agent.listTasks().length, 1);
  assert.ok(controllerRequests.every(r => r.affinity === main.affinity));
  assert.ok(controllerRequests.every(r => JSON.stringify(r.tools) === JSON.stringify(main.tools)));
});
