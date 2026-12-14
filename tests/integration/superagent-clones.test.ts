import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { trustWorkspace } from "../../src/permissions/workspace-trust.ts";
import { createSuperagent } from "../../src/superagent/controller.ts";
import { START_CONCURRENT_TASK } from "../../src/superagent/local-protocol.ts";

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
    if (messages.at(-1)?.content?.startsWith?.("【项目状态资料】")) messages.pop();
    const prompt = messages.filter(({ role }) => role === "user").at(-1)?.content;
    const main = tools?.some(({ function: tool }) => tool.name === "manage_project_clone");
    let message: Record<string, unknown> = { role: "assistant", content: "已核验条目，接续位置是 catalog-7。" };
    let reason = "stop";
    if (messages[0].content.includes("现在是任务完成回执")) {
      message.content = JSON.parse(prompt).output;
    } else if (main && messages.at(-1)?.role !== "tool") {
      const retire = prompt === "回收知识库维护克隆体";
      reason = "tool_calls";
      message = { role: "assistant", content: null, tool_calls: [{ id: "manage", type: "function", function: {
        name: "manage_project_clone", arguments: JSON.stringify(retire ? { action: "retire", cloneId } :
          { action: "create", name: "知识库维护", duty: "核对知识库目录" })
      } }] };
    } else if (main) {
      const result = JSON.parse(messages.at(-1).content);
      assert.equal(result.status, "applied");
      assert.equal(result.message, undefined);
      message.content = result.action === "retire" ? `以后可以把维护交给别的任务了，${result.clone.name}已回收。`
        : `以后可以直接让${result.clone.name}核对目录。`;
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
    assert.equal(await controller.chat("创建知识库维护克隆体"), "以后可以直接让知识库维护核对目录。");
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
    assert.equal(await controller.chat("回收知识库维护克隆体"), "以后可以把维护交给别的任务了，知识库维护已回收。");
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

test("immediate requests use free slots and each confirmed excess start is bound to its task", { timeout: 20000 }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-concurrent-"));
  const gate = Promise.withResolvers<void>();
  let queuedTaskId = "";
  let projectId = "";
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { messages, tools } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const main = tools?.some(({ function: tool }) => tool.name === "start_queued_task");
    const receiptRound = messages.at(-1).content?.startsWith?.("本轮操作已告一段落");
    if (receiptRound) messages.pop();
    const prompt = messages.filter(({ role }) => role === "user").at(-1)?.content;
    const previous = messages.at(-1);
    const task = (title: string, startImmediately = false) => ["dispatch_project_task", { projectId, title,
      objective: title, delivery: "routine", startImmediately }] as const;
    const namedCancellation = !receiptRound && prompt === "取消排队的紧急五"
      ? previous.role === "tool"
        ? [["cancel_queued_task", { taskId: JSON.parse(previous.content).find((item) => item.title === "紧急五").id }]]
        : [["list_project_tasks", {}]]
      : [];
    const calls = prompt === "普通检查" ? [task("普通检查")]
      : prompt === "立即运行已经排队的检查" ? [["start_queued_task", { taskId: queuedTaskId }]]
        : prompt === "两项紧急检查都立即并行" ? [task("紧急四", true), task("紧急五", true)]
          : prompt === "取消排队的普通检查" ? [["cancel_queued_task", { taskId: queuedTaskId }]] : namedCancellation;
    if (!main && !receiptRound && !messages[0].content.includes("现在是任务完成回执")) await gate.promise;
    const dispatch = main && !receiptRound && calls.length > 0;
    const message = dispatch ? { role: "assistant", content: null, tool_calls: calls.map(([name, input], index) => ({
      id: "dispatch-" + index, type: "function", function: { name, arguments: JSON.stringify(input) }
    })) } : { role: "assistant", content: "检查完成。" };
    if (receiptRound) {
      assert.ok(main);
      const receipt = JSON.parse(previous.content);
      if (receipt.status === "confirmation_required") {
        const results = messages.slice(-2).map(({ content }) => JSON.parse(content));
        assert.deepEqual(results.map(({ status }) => status), ["confirmation_required", "confirmation_required"]);
        message.content = `${results[0].title}和${results[1].title}都需要你在终端确认。`;
      } else if (receipt.status === "starting") message.content = `检查开始了，编号 ${receipt.taskId}。`;
      else if (receipt.status === "queued") message.content = `${receipt.title}先等一个空位。`;
      else if (receipt.status === "cancelled") message.content = `${receipt.title}已经从队列移除了。`;
      else message.content = receipt.error;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ choices: [{ finish_reason: dispatch ? "tool_calls" : "stop", message }],
      usage: main || receiptRound ? { prompt_tokens: 200, prompt_tokens_details: { cached_tokens: 0 },
        cached_tokens: 0, cache_read_input_tokens: 0, prompt_cache_hit_tokens: 50 } : undefined }));
  });
  let controller: Awaited<ReturnType<typeof createSuperagent>> | undefined;
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const env = { LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline", LAB_AGENT_MODEL: "mock-model",
      LAB_AGENT_CONTEXT_MAX_TOKENS: "160000",
      LAB_MODEL_GATEWAY_URL: `http://127.0.0.1:${address.port}/v1/chat/completions`, LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat" };
    const cwd = path.join(root, "project");
    const otherCwd = path.join(root, "other");
    await fs.mkdir(cwd);
    await fs.mkdir(otherCwd);
    await trustWorkspace({ cwd, env });
    await trustWorkspace({ cwd: otherCwd, env });
    controller = await createSuperagent({ directory: path.join(root, "superagent"), env, notify() {} });
    const firstProject = await controller.register(cwd);
    projectId = firstProject.id;
    const secondProject = await controller.register(otherCwd);
    await controller.authorizeProject(projectId);
    await controller.authorizeProject(secondProject.id);
    for (const [name, id] of [["长期维护", projectId], ["独立核对", projectId], ["其他项目", secondProject.id]]) {
      await controller.cloneAction({ action: "create", projectId: id, name, duty: "核对资料" }, {});
    }
    const cloneId = (name: string) => controller!.listClones().find((clone) => clone.name === name)!.id;
    const status = (taskId: string) => controller!.getTask(taskId)?.status;
    const first = await controller.runClone(cloneId("长期维护"), "", {});
    const second = await controller.runClone(cloneId("独立核对"), "", {}, true);
    assert.equal(first.status, "starting");
    assert.equal(second.status, "starting");
    await until(() => status(first.taskId) === "running" && status(second.taskId) === "running");
    assert.deepEqual(controller.usage, { contextTokens: 160000 });

    assert.match(await controller.chat("普通检查"), /「普通检查」已排队.*任务/);
    queuedTaskId = controller.listTasks().find((task) => task.title === "普通检查")!.id;
    assert.equal(status(queuedTaskId), "queued");
    assert.equal(controller.usage.cachePercent, 25);
    assert.equal(controller.usage.cachedPromptTokens, 50);
    assert.equal(controller.usage.providerInputTokens, 200);
    assert.equal(controller.usage.contextTokens, 160000);
    assert.ok((controller.usage.promptTokens ?? 0) > 0);
    assert.match(await controller.chat("立即运行已经排队的检查"), new RegExp(queuedTaskId));
    await until(() => status(queuedTaskId) === "running");
    assert.equal(controller.listTasks().filter((task) => task.title === "普通检查").length, 1);
    assert.equal(await controller.chat("取消排队的普通检查"), "该任务当前不在队列中。");
    assert.equal(status(queuedTaskId), "running");

    assert.match(await controller.chat("两项紧急检查都立即并行"), /紧急四」待确认并发.*任务.*\n.*紧急五」待确认并发.*任务/);
    const [fourth, fifth] = controller.questionSummaries();
    assert.equal(fourth.title, "紧急四");
    assert.equal(fifth.title, "紧急五");
    assert.match(String(fourth.request.question), /上限为 3 项/);
    assert.equal(status(fourth.taskId), "queued");
    assert.equal(status(fifth.taskId), "queued");
    const other = await controller.runClone(cloneId("其他项目"), "", {});
    assert.equal(other.status, "queued");
    const yes = { answer: START_CONCURRENT_TASK, selectedChoice: START_CONCURRENT_TASK };
    assert.equal(await controller.answerQuestion(fourth.id, yes), true);
    assert.equal(await controller.answerQuestion(fourth.id, yes), false);
    await until(() => status(fourth.taskId) === "running");
    await controller.cancel(first.taskId);
    await until(() => status(first.taskId) === "interrupted");
    assert.equal(status(other.taskId), "queued");
    await controller.cancel(second.taskId);
    await until(() => status(other.taskId) === "running");
    await controller.cancel(queuedTaskId);
    await until(() => status(queuedTaskId) === "interrupted");
    assert.equal(status(fifth.taskId), "queued");
    assert.equal(await controller.chat("取消排队的紧急五"), "紧急五已经从队列移除了。");
    assert.equal(status(fifth.taskId), "interrupted");
    assert.equal(await controller.answerQuestion(fifth.id, yes), false);
    assert.equal(await controller.chat("取消排队的紧急五"), "该任务当前不在队列中。");
    await controller.clearHistory();
    assert.deepEqual(controller.usage, { contextTokens: 160000 });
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
