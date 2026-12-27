import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { createSuperagent } from "../../src/superagent/controller.ts";
import { trustWorkspace } from "../../src/permissions/workspace-trust.ts";

async function until(condition) {
  for (let i = 0; i < 300 && !condition(); i++) await wait(25);
  assert.ok(condition());
}

for (const scenario of ["any", "all", "stop-child", "guide-running", "general"]) test("clone task control · " + scenario, async () => {
  const policy = scenario === "any" ? "any" : "all";
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-handoff-"));
  const cwd = path.join(root, "project"), directory = path.join(root, "controller");
  await fs.mkdir(cwd);
  const early = Promise.withResolvers(), late = Promise.withResolvers();
  let controller, projectId, cloneId, resumeTaskId;
  const requests = [];
  const tool = (id, name, input) => ({ id, type: "function", function: { name, arguments: JSON.stringify(input) } });
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const { messages, tools } = JSON.parse(raw);
    const names = tools?.map(t => t.function.name) ?? [];
    const user = JSON.stringify(messages.findLast(m => m.role === "user")?.content);
    const message = { role: "assistant", content: "waiting" };
    if (names.includes("dispatch_task") && user.includes("correct-now")) {
      message.tool_calls = [tool("guide", "control_project_task", { taskId: controller.listTasks()[0].id, action: "guide", guidance: "CHANGE-DIRECTION" })];
    } else if (names.includes("dispatch_task")) {
      message.tool_calls = [tool("start", "dispatch_task", { title: "pair", projectId, cloneId, resumeTaskId,
        objective: resumeTaskId ? "fix-review" : "run both", delivery: "code", work: "investigate",
        delegation: "parallel", assignment: "Check A and B independently for this integration." })];
    } else if (names.includes("agent_run")) {
      requests.push({ raw, affinity: req.headers["x-session-affinity"] });
      if (scenario === "guide-running") {
        if (requests.length === 1) await late.promise;
        message.content = "corrected";
      } else if (requests.length === 1) message.tool_calls = ["A", "B"].map(x => tool("run" + x, "agent_run", {
        profile: "explorer", title: "job" + x, query: "child_" + x, background: true, wakeParent: true,
        groupId: "pair", waitForGroup: policy
      }));
      else if (requests.length === 2) early.resolve();
      else message.content = resumeTaskId ? "review-fixed" : raw.includes("EVIDENCE_B") ? "pair-delivered" : "first-only";
    } else {
      const x = user.includes("child_A") ? "A" : "B";
      await (x === "A" ? early : late).promise;
      message.content = "EVIDENCE_" + x;
    }
    if (message.tool_calls) message.content = null;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? "tool_calls" : "stop" }] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const env = { LAB_AGENT_HOME: root, LAB_MODEL_GATEWAY_URL: "http://127.0.0.1:" + server.address().port + "/v1/chat/completions",
    LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat", LAB_AGENT_MODEL: "mock-model", LAB_AGENT_NETWORK_MODE: "offline",
    LAB_AGENT_TRANSCRIPT_ENABLED: "true" };
  const start = () => createSuperagent({ directory, env, notify() {} });
  try {
    await trustWorkspace({ cwd, env });
    controller = await start();
    if (scenario !== "general") {
      projectId = (await controller.register(cwd)).id;
      await controller.authorizeProject(projectId);
    }
    await controller.cloneAction({ action: "create", name: "维护", projectId, duty: "维护目录" }, {});
    cloneId = controller.listClones()[0].id;
    await controller.chat("run two");
    if (scenario === "general") {
      const request = controller.approvalSummaries()[0];
      assert.equal(request.kind, "general-access");
      assert.ok(await controller.setGeneralAccess(false, request.id));
    }
    const current = () => controller.listTasks()[0];
    if (scenario === "guide-running") {
      await until(() => requests.length === 1);
      const taskId = current().id;
      const info = await controller.inspectTask({ taskId, section: "operations" });
      assert.equal(info.items[0].label, "开始执行");
      assert.equal(requests.length, 1);
      await controller.chat("correct-now");
      await until(() => current().status === "completed");
      assert.equal(requests.length, 2);
      assert.equal(requests[0].affinity, requests[1].affinity);
      assert.match(requests[1].raw, /CHANGE-DIRECTION/);
      assert.equal(current().id, taskId);
      return;
    }
    await until(() => current().activity?.includes("已返回 1/2") || requests.length === 3);
    assert.ok(!controller.conversation.some(m => m.content.includes("已返回 1/2")));
    const tree = await controller.inspectTask({ taskId: current().id });
    assert.equal(tree.children.length, 2);
    assert.ok(tree.children.some(item => item.status === "running"));
    if (policy === "any") await until(() => requests.length === 3);
    await wait(100);
    assert.equal(current().status, "running");
    assert.equal(requests.length, policy === "any" ? 3 : 2);
    if (scenario === "stop-child") {
      const childId = tree.children.find(item => item.status === "running").id;
      await assert.rejects(controller.controlTask({ taskId: "wrong-parent", childId, action: "stop" }));
      await controller.controlTask({ taskId: current().id, childId, action: "stop" });
      await until(() => current().status === "completed");
      assert.match(requests.at(-1).raw, /不要重新派发/);
      assert.match(requests.at(-1).raw, /EVIDENCE_A/);
      return;
    }
    if (policy === "all") {
      const taskId = current().id;
      await controller.controlTask({ taskId, action: "pause" });
      await until(() => current().control === "paused");
      await controller.controlTask({ taskId, action: "guide", guidance: "REVIEW-GUIDANCE" });
      await controller.controlTask({ taskId, action: "resume" });
      await until(() => requests.length === 3);
      assert.match(requests.at(-1).raw, /REVIEW-GUIDANCE/);
    }
    late.resolve();
    await until(() => current().status === "completed");
    const original = current();
    assert.equal(original.worker.model, "mock-model");
    if (scenario === "general") {
      assert.equal(original.scope, "general");
      assert.equal(controller.projects.length, 0);
      assert.deepEqual(await controller.listChildTaskParents(), [original.id]);
    }
    assert.match(requests.at(-1).raw, /EVIDENCE_A/);
    assert.match(requests.at(-1).raw, /EVIDENCE_B/);
    assert.equal(requests.length, 4);
    assert.ok(!(await controller.cloneDetail(cloneId)).progress);
    await controller.close();
    controller = await start();
    resumeTaskId = original.id;
    await controller.chat("fix it");
    await until(() => controller.conversation.some(m => m.content.includes("review-fixed")));
    assert.equal(controller.listTasks().length, 1);
    assert.equal(current().sessionId, original.sessionId);
    assert.equal(requests.at(-1).affinity, original.sessionId);
    const initial = JSON.parse(requests[0].raw);
    for (const request of requests) {
      const body = JSON.parse(request.raw);
      assert.equal(request.affinity, original.sessionId);
      assert.deepEqual(body.tools, initial.tools);
      assert.deepEqual(body.messages[0], initial.messages[0]);
    }
    assert.match(requests.at(-1).raw, /pair-delivered/);
    assert.ok((await controller.getActivity(current(), true)).operations.some(item => item.label === "上次交付"));
  } finally {
    early.resolve();
    late.resolve();
    await controller?.close();
    server.closeAllConnections();
    server.close();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 4 });
  }
});
