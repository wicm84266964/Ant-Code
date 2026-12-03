import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { trustWorkspace } from "../../src/permissions/workspace-trust.ts";
import { createSuperagent } from "../../src/superagent/controller.ts";

test("project clones keep their progress and queue, run a due schedule, and retire after the current task", { timeout: 15000 }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-long-lived-clone-"));
  const directory = path.join(root, "superagent");
  const cwd = path.join(root, "knowledge");
  const gate = Promise.withResolvers<void>();
  const turns: Array<{ prompt: string; context: string }> = [];
  let maintenanceTools: string[] = [];
  let maintenanceResults = "";
  let cloneId = "";
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { messages, tools } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const prompt = messages.filter(({ role }) => role === "user").at(-1)?.content;
    const main = tools?.some(({ function: tool }) => tool.name === "manage_project_clone");
    let message: Record<string, unknown> = { role: "assistant", content: "已核验条目，接续位置是 catalog-7。" };
    let reason = "stop";
    if (main && messages.at(-1)?.role !== "tool") {
      const retire = prompt === "回收知识库维护克隆体";
      reason = "tool_calls";
      message = { role: "assistant", content: null, tool_calls: [{ id: "manage", type: "function", function: {
        name: "manage_project_clone", arguments: JSON.stringify(retire ? { action: "retire", cloneId } :
          { action: "create", name: "知识库维护", duty: "核对知识库目录" })
      } }] };
    } else if (!main) {
      const text = String(prompt);
      turns.push({ prompt: text, context: JSON.stringify(messages[0]?.content) });
      if (text === "第一轮维护") {
        maintenanceTools = tools.map(({ function: tool }) => tool.name);
        const results = messages.filter(({ role }) => role === "tool");
        if (results.length) {
          maintenanceResults = results.map(({ content }) => content).join("\n");
        } else {
          const calls = [
            ["read_file", { path: "catalog.md" }],
            ["write_file", { path: "maintained.md", content: "catalog verified" }],
            ["skill_read", { name: "maintenance-fork" }],
            ["skill_run", { name: "maintenance-fork", message: "Check the catalog" }],
            ["agent_run", { profile: "explorer", query: "Inspect the catalog" }]
          ];
          reason = "tool_calls";
          message = { role: "assistant", content: null, tool_calls: calls.map(([name, input], index) => ({
            id: "maintenance-" + index, type: "function", function: { name, arguments: JSON.stringify(input) }
          })) };
        }
      }
      if (text.includes("等待收尾")) await gate.promise;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ id: "completion", choices: [{ finish_reason: reason, message }] }));
  });
  let controller: Awaited<ReturnType<typeof createSuperagent>> | undefined;
  try {
    await fs.mkdir(cwd);
    const skillDir = path.join(cwd, ".lab-agent", "skills", "maintenance-fork");
    await fs.mkdir(skillDir, { recursive: true });
    await fs.writeFile(path.join(skillDir, "SKILL.md"),
      "---\nname: maintenance-fork\ndescription: Catalog maintenance\ncontext: fork\nagent: explorer\n---\nCheck existing catalog entries.");
    await fs.writeFile(path.join(cwd, "catalog.md"), "original catalog entry");
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const env = { LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline", LAB_AGENT_MODEL: "mock-model",
      LAB_AGENT_TRANSCRIPT_ENABLED: "true", LAB_AGENT_TRANSCRIPT_ENCRYPTION: "required", LAB_AGENT_TRANSCRIPT_KEY: "test-key",
      LAB_MODEL_GATEWAY_URL: `http://127.0.0.1:${address.port}/v1/chat/completions`, LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat" };
    await trustWorkspace({ cwd, env });
    const start = () => createSuperagent({ directory, env, notify() {} });
    controller = await start();
    const project = await controller.register(cwd);
    await controller.authorizeProject(project.id);
    await assert.rejects(controller.cloneAction({ action: "create", name: "只读", duty: "测试" }, { readonly: true }), /只读模式/);
    assert.match(await controller.chat("创建知识库维护克隆体"), /已创建克隆体/);
    const clone = controller.listClones()[0];
    cloneId = clone.id;
    assert.equal(clone.projectId, project.id);
    assert.equal(clone.running, 0);
    const first = await controller.runClone(cloneId, "第一轮维护", {});
    await until(() => controller!.getTask(first.taskId)?.status === "completed");
    assert.equal(first.mode, "快速");
    for (const name of ["read_file", "write_file", "rg_search", "powershell", "skill_read"]) {
      assert.ok(maintenanceTools.includes(name), name);
    }
    assert.ok(!maintenanceTools.includes("agent_run"));
    assert.ok(!maintenanceTools.includes("skill_run"));
    assert.match(turns[0].context, /Solve the current request directly and briefly/);
    assert.doesNotMatch(turns[0].context, /Delegation-first mandate|Available subagent profiles|agent_run/);
    assert.match(maintenanceResults, /original catalog entry/);
    assert.match(maintenanceResults, /Check existing catalog entries/);
    assert.match(maintenanceResults, /Tool is unavailable in this mode: skill_run/);
    assert.match(maintenanceResults, /Tool is unavailable in this mode: agent_run/);
    assert.equal(await fs.readFile(path.join(cwd, "maintained.md"), "utf8"), "catalog verified");
    assert.deepEqual((await controller.getActivity(controller.getTask(first.taskId)!, true)).children, []);
    assert.match((await controller.cloneDetail(cloneId)).progress, /catalog-7/);

    const retained = await controller.runClone(cloneId, "等待收尾", {});
    await until(() => turns.some(({ prompt }) => prompt === "等待收尾"));
    const pending = await controller.runClone(cloneId, "重启后待执行", {});
    await controller.cloneAction({ action: "pause", cloneId }, {});
    assert.equal(controller.listClones()[0].queued, 1);
    assert.doesNotMatch(await fs.readFile(path.join(directory, "state.json"), "utf8"), /重启后待执行/);
    gate.resolve();
    await until(() => controller!.getTask(retained.taskId)?.status === "completed");
    assert.equal(controller.getTask(pending.taskId)?.status, "queued");
    assert.doesNotMatch(JSON.stringify(controller.listTasks()), /queuedCloneInput/);
    await controller.close();
    const stateFile = path.join(directory, "state.json");
    const legacyState = JSON.parse(await fs.readFile(stateFile, "utf8"));
    Object.assign(legacyState.tasks.find(({ id }) => id === pending.taskId), { mode: "high", delivery: "subagent_test" });
    await fs.writeFile(stateFile, JSON.stringify(legacyState));
    controller = await start();
    assert.equal(controller.getTask(pending.taskId)?.status, "queued");
    assert.equal(controller.getTask(pending.taskId)?.mode, "quick");
    assert.equal(controller.getTask(pending.taskId)?.delivery, "routine");
    await controller.cloneAction({ action: "resume", cloneId }, {});
    await until(() => controller!.getTask(pending.taskId)?.status === "completed");
    assert.match(turns.find(({ prompt }) => prompt === "重启后待执行")?.context ?? "", /上次保存的进度[\s\S]*catalog-7/);

    await controller.cloneAction({ action: "schedule", cloneId, time: "09:00", weekday: 1 }, {});
    await controller.close();
    const state = JSON.parse(await fs.readFile(stateFile, "utf8"));
    state.clones[0].nextRunAt = new Date(Date.now() - 60_000).toISOString();
    await fs.writeFile(stateFile, JSON.stringify(state));
    controller = await start();
    await until(() => turns.some(({ prompt }) => prompt === clone.duty));
    await until(() => controller!.listClones()[0].running === 0);
    assert.ok(Date.parse(controller.listClones()[0].nextRunAt!) > Date.now());

    const active = await controller.runClone(cloneId, "准备回收", {});
    const cancelled = await controller.runClone(cloneId, "不再运行", {});
    assert.match(await controller.chat("回收知识库维护克隆体"), /已回收/);
    assert.equal(controller.getTask(cancelled.taskId)?.status, "interrupted");
    assert.equal(controller.listClones()[0].schedule, undefined);
    await until(() => controller!.getTask(active.taskId)?.status === "completed");
    assert.equal(controller.listClones()[0].status, "retired");
    assert.match((await controller.cloneDetail(cloneId)).progress, /catalog-7/);
    assert.equal(turns.some(({ prompt }) => prompt === "不再运行"), false);
    await assert.rejects(controller.runClone(cloneId, "", {}), /不接收任务/);
  } finally {
    gate.resolve();
    await controller?.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(root, { recursive: true, force: true });
  }
});

async function until(check: () => boolean) {
  for (const started = Date.now(); Date.now() - started < 4000;) {
    if (check()) return;
    await delay(20);
  }
  assert.fail("等待克隆体状态超时");
}
