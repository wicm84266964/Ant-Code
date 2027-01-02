import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { createSuperagent } from "../../src/superagent/controller.ts";
import { allowsDelegation, canResumeTask, escalationRoute, resolveDeliveryRoute } from "../../src/superagent/routing.ts";
import { openSuperagentState } from "../../src/superagent/state.ts";

async function until(condition: () => boolean) {
  for (let i = 0; i < 400 && !condition(); i++) await delay(20);
  assert.ok(condition());
}

const call = (name: string, input: object, id = "job") =>
  ({ id, type: "function", function: { name, arguments: JSON.stringify(input) } });

test("work scope, explicit intent and independent deliverables control delegation", () => {
  for (const delivery of ["code", "public_content", "routine"]) {
    const simple = resolveDeliveryRoute(delivery, "修改三处并验证", { work: "bounded" });
    assert.equal(simple.mode, "quick");
    assert.equal(simple.route.summarize, false);
    assert.equal(allowsDelegation(simple), false);
    for (const work of ["extended", "impact", "investigate"]) {
      const solo = resolveDeliveryRoute(delivery, "修改授权逻辑", { work, delegation: "review" });
      assert.equal(solo.mode, "high");
      assert.equal(allowsDelegation(solo), false);
      assert.equal(allowsDelegation(resolveDeliveryRoute(delivery, "复核", {
        work, delegation: "review", assignment: "独立核对旧数据兼容性"
      })), true);
    }
  }
  assert.equal(resolveDeliveryRoute("routine", "把‘测试子智能体’改为‘核验’").mode, "quick");
  assert.equal(resolveDeliveryRoute("routine", "不要测试子智能体").mode, "quick");
  assert.equal(resolveDeliveryRoute("routine", "测试子智能体").delivery, "subagent_test");
  const restricted = resolveDeliveryRoute("code", "改一个标签", { work: "bounded", delegation: "requested" },
    { userText: "不要启动子智能体，修改标签" });
  assert.equal(restricted.mode, "quick");
  assert.throws(() => escalationRoute(restricted, { evidence: "有独立日志", delegation: "parallel", assignment: "对照日志" }));
  const promoted = escalationRoute(restricted, { evidence: "旧数据使用此键", work: "impact" });
  assert.equal(promoted.mode, "high");
  assert.equal(allowsDelegation(promoted), false);
  assert.throws(() => escalationRoute(promoted, { work: "extended", evidence: "重试" }));
  assert.equal(allowsDelegation(resolveDeliveryRoute("code", "", { work: "bounded" }, { named: true })), false);
});

test("a queued quick project edit survives a service restart and can resume after completion", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ant-route-state-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const state = await openSuperagentState(directory);
  const project = await state.register(directory);
  const route = resolveDeliveryRoute("code", "rename", { work: "bounded" });
  const task = await state.createTask(project.id, "edit", route, undefined, undefined, undefined, "queued-input");
  const reopened = await openSuperagentState(directory);
  assert.equal(reopened.tasks[0].status, "queued");
  assert.equal(reopened.tasks[0].queuedCloneInput, "queued-input");
  await reopened.updateTask(task, "completed", "original");
  assert.ok(canResumeTask(reopened.tasks[0]));
  const resumed = await reopened.reopenTask(task.id, "second", resolveDeliveryRoute("code", "", { work: "impact" }));
  assert.equal(resumed.sessionId, "original");
  assert.equal(resumed.mode, "high");
});

test("quick code returns in five calls, reopens and upgrades in place without replaying writes", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-worker-routing-"));
  const cwd = path.join(root, "test-project");
  await fs.mkdir(cwd);
  await fs.writeFile(path.join(cwd, "button.ts"), 'export const label = "Save";');
  const trace: string[] = [];
  const workerRequests: { names: string[]; system: string; session: unknown; raw: string; policy: string }[] = [];
  const answer = "按钮已改好，检查通过。\n\n[修改文件](button.ts)";
  const fullResult = answer + "\n\n## 核验明细（供回查）\n\n逐项比对日志";
  let projectId, resumeTaskId, scripted = [], result = fullResult, reportCount = 0;
  const report = Promise.withResolvers<void>();
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const { messages, tools } = JSON.parse(raw);
    const names = tools?.map(tool => tool.function.name) ?? [];
    const system = messages[0].content;
    const reply: Record<string, unknown> = { role: "assistant", content: result };
    if (names.includes("dispatch_task")) {
      const summary = messages.at(-1).content === "summary";
      trace.push("dispatch");
      reply.tool_calls = [call("dispatch_task", { scope: "project", title: "label", delivery: "code",
        projectId, resumeTaskId, objective: result === fullResult ? "修改按钮文案" : result, work: "bounded", summarize: summary })];
    } else if (system.includes("现在是任务完成回执")) {
      reportCount++;
      await report.promise;
      reply.content = "summary-done";
    } else {
      const policy = messages.findLast(m => m.role === "user" && String(m.content).startsWith("[Ant Code worker]"))?.content;
      workerRequests.push({ names, system, session: req.headers["x-session-affinity"], raw, policy });
      const next = scripted.shift();
      trace.push(next?.function.name ?? "finish");
      if (next) reply.tool_calls = [next];
    }
    if (reply.tool_calls) reply.content = null;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: reply, finish_reason: reply.tool_calls ? "tool_calls" : "stop" }] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const env = { LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline", LAB_AGENT_MODEL: "mock-model",
    LAB_AGENT_TRANSCRIPT_ENABLED: "true", LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat",
    LAB_MODEL_GATEWAY_URL: "http://127.0.0.1:" + server.address().port + "/v1/chat/completions" };
  const agent = await createSuperagent({ directory: path.join(root, "service"), env, notify() {} });
  t.after(async () => {
    report.resolve();
    await agent.close();
    server.close();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 3 });
  });
  projectId = (await agent.register(cwd)).id;
  await agent.authorizeProject(projectId);
  const done = (text: string) => agent.conversation.some(m => m.taskId && m.content.includes(text));
  const file = { path: "button.ts" };
  scripted = [call("read_file", file, "read"), call("edit_file", { ...file, oldText: "Save", newText: "Confirm" }, "edit"),
    call("read_file", file, "check")];
  await agent.chat("change label");
  await until(() => done(answer));
  assert.deepEqual(trace, ["dispatch", "read_file", "edit_file", "read_file", "finish"]);
  assert.equal(reportCount, 0);
  assert.equal(await fs.readFile(path.join(cwd, file.path), "utf8"), 'export const label = "Confirm";');
  assert.ok(workerRequests.at(-1).raw.includes("Confirm"));
  const first = agent.listTasks()[0];
  const firstReply = agent.conversation.find(row => row.taskId === first.id);
  assert.equal(firstReply?.content, answer);
  assert.equal(firstReply?.timelineLabel, "「label」已完成。");
  assert.equal(await agent.getResult(first), fullResult);
  assert.match(workerRequests[0].system, /Lead with the outcome/);
  assert.match(workerRequests[0].system, /## 核验明细（供回查）/);
  assert.equal(first.mode, "quick");
  assert.equal(first.delivery, "code");
  assert.ok(canResumeTask(first));
  resumeTaskId = first.id;
  result = "checked-two";
  scripted = [
    call("edit_file", { ...file, oldText: "Confirm", newText: "OK" }, "again"),
    call("escalate_task", { work: "impact", evidence: "Old records share this key" }, "full"),
    call("agent_run", { profile: "explorer", query: "must be blocked" }, "forged"),
    call("escalate_task", { delegation: "review", evidence: "Migration requires review", assignment: "Compare old records" }, "review"),
    call("ask_user", { question: "保留旧名称吗？" }, "question")
  ];
  await agent.chat("follow up");
  await until(() => agent.questionSummaries().length === 1);
  const question = agent.questionSummaries()[0];
  assert.equal(question.taskId, first.id);
  assert.equal(await agent.answerQuestion(question.id, { answer: "保留" }), true);
  await until(() => done(result));
  const promoted = agent.listTasks()[0];
  assert.equal(promoted.modeLabel, "协作");
  assert.equal(promoted.sessionId, first.sessionId);
  assert.equal(agent.listTasks().length, 1);
  assert.ok(workerRequests.every(r => r.session === first.sessionId));
  assert.match(workerRequests[6].policy, /mode=solo\nUnavailable tools: .*agent_run/);
  assert.doesNotMatch(workerRequests[6].system, /Delegation-first mandate|Available subagent profiles/);
  assert.match(workerRequests[7].raw, /TOOL_NOT_ALLOWED/);
  assert.ok(workerRequests[8].names.includes("agent_run"));
  assert.match(workerRequests[8].policy, /mode=collaborate/);
  assert.match(workerRequests.at(-1).raw, /保留/);
  assert.equal(trace.filter(name => name === "edit_file").length, 2);
  assert.equal(await fs.readFile(path.join(cwd, file.path), "utf8"), 'export const label = "OK";');
  assert.equal(agent.conversation.filter(m => m.taskId === first.id && m.content.includes(result)).length, 1);
  result = "details";
  resumeTaskId = undefined;
  await agent.chat("summary");
  await until(() => reportCount === 1);
  result = "direct-before-report";
  resumeTaskId = first.id;
  scripted = [
    call("agent_run", { profile: "explorer", query: "not allowed after downgrade" }, "blocked-agent"),
    call("background_shell", { command: "echo forbidden" }, "blocked-shell")
  ];
  await agent.chat("small correction");
  await until(() => done(result));
  assert.equal(agent.listTasks().find(task => task.id === first.id).mode, "quick");
  assert.equal(done("summary-done"), false);
  const sameSession = workerRequests.filter(request => request.session === first.sessionId);
  assert.equal(sameSession.length, 13);
  assert.match(sameSession.at(-1).policy, /mode=quick\nUnavailable tools: .*background_shell.*agent_run/);
  const lastMessages = JSON.parse(sameSession.at(-1).raw).messages;
  for (const id of ["blocked-agent", "blocked-shell"]) {
    assert.match(lastMessages.find(m => m.tool_call_id === id).content, /TOOL_NOT_ALLOWED/);
  }
  // Compare the actual serialized gateway inputs, including argument schemas
  // and all prior tool pairs, across both in-turn upgrades and reopened turns.
  const firstBody = JSON.parse(sameSession[0].raw);
  for (const [index, request] of sameSession.entries()) {
    const body = JSON.parse(request.raw);
    assert.deepEqual(body.tools, firstBody.tools);
    assert.equal(body.model, firstBody.model);
    assert.deepEqual(body.messages, lastMessages.slice(0, body.messages.length), "changed prefix at request " + index);
  }
  assert.deepEqual(await agent.listChildTaskParents(), []);
  report.resolve();
  await until(() => done("summary-done"));
  assert.equal(reportCount, 1);
});

test("general tasks run without registration, keep their files across restarts and make an independent project", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-general-"));
  const directory = path.join(root, "superagent");
  const external = path.join(root, "external.md");
  const hold = Promise.withResolvers<void>();
  const started = new Set<string>();
  const workers: string[] = [];
  const results: string[] = [];
  let calls: ReturnType<typeof call>[] = [];
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const { messages, tools } = JSON.parse(raw);
    const names = tools?.map(tool => tool.function.name) ?? [];
    const last = messages.at(-1);
    const prompt = messages.findLast(m => m.role === "user")?.content;
    const message: Record<string, unknown> = { role: "assistant", content: "完成" };
    if (names.includes("dispatch_task")) {
      if (calls.length) message.tool_calls = calls.splice(0);
      else message.content = "已处理";
    } else if (messages[0].content.includes("现在是任务完成回执")) {
      message.content = JSON.parse(prompt).output;
    } else if (names.includes("write_file") || names.includes("read_file")) {
      workers.push(raw);
      if (last.role === "tool") {
        results.push(last.content);
        message.content = "交付文件：[报告](outputs/report.md)";
      } else if (["first", "second", "third"].includes(prompt)) {
        started.add(prompt);
        await hold.promise;
        message.tool_calls = [call("write_file", { path: "outputs/report.md", content: prompt })];
      } else if (prompt === "external") {
        message.tool_calls = [call("write_file", { path: external, content: "approved" })];
      } else if (prompt === "locked") {
        message.tool_calls = [call("write_file", { path: "outputs/locked.md", content: "denied" })];
      } else if (prompt === "continue") {
        message.tool_calls = [call("read_file", { path: "outputs/report.md" }, "resume")];
      } else message.content = "上次进度 general-marker";
    }
    if (message.tool_calls) message.content = null;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? "tool_calls" : "stop" }] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const env = { LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline", LAB_AGENT_MODEL: "mock-model",
    LAB_AGENT_TRANSCRIPT_ENABLED: "true", LAB_AGENT_TRANSCRIPT_ENCRYPTION: "required", LAB_AGENT_TRANSCRIPT_KEY: "test-key",
    LAB_MODEL_GATEWAY_URL: "http://127.0.0.1:" + address.port + "/v1/chat/completions", LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat" };
  const notices: string[] = [];
  const start = () => createSuperagent({ directory, env, notify(text) { notices.push(text); } });
  let agent = await start();
  const job = (objective: string, input = {}) => call("dispatch_task", { objective, title: objective, delivery: "routine", ...input }, objective);
  const task = (title: string) => agent.listTasks().find(item => item.title === title)!;
  const cwd = (title: string) => path.join(directory, "workspaces", task(title).id);
  try {
    calls = [job("first"), job("second", { scope: "general" }), job("third", { delivery: "code" })];
    await agent.chat("并行处理三个任务");
    const [request] = agent.approvalSummaries();
    assert.equal(agent.approvalSummaries().length, 1);
    assert.equal(request.kind, "general-access");
    assert.equal(started.size, 0);
    await assert.rejects(agent.setGeneralAccess(true, request.id, { readonly: true }), /只读/);
    assert.equal(await agent.setGeneralAccess(true, "stale"), false);
    assert.equal(await agent.setGeneralAccess(true, request.id), true);
    assert.equal(await agent.setGeneralAccess(false, request.id), false);
    await until(() => started.size === 3);
    assert.equal(agent.projects.length, 0);
    assert.equal(agent.currentProjectId, undefined);
    assert.equal(agent.activeTasks, 3);
    hold.resolve();
    await until(() => agent.activeTasks === 0);
    for (const item of agent.listTasks()) {
      assert.equal(item.status, "completed", notices.join("\n"));
      assert.equal(item.scope, "general");
      assert.equal(item.projectId, undefined);
      assert.equal(item.project, "通用任务");
      assert.equal(await fs.readFile(path.join(cwd(item.title!), "outputs/report.md"), "utf8"), item.title);
    }
    const first = task("first");
    assert.equal(first.mode, "quick");
    assert.equal(task("third").mode, "high");
    await agent.close();
    agent = await start();
    assert.match(await agent.getResult(first) ?? "", /报告/);
    assert.ok((await agent.getFiles(first)).some(file => file.delivered && file.path === path.join(cwd("first"), "outputs/report.md")));
    assert.equal((await agent.listFileTaskParents()).length, 3);

    assert.equal(agent.generalFullAccessGranted, true);
    calls = [job("external")];
    await agent.chat("授权持久生效");
    await until(() => agent.activeTasks === 0);
    assert.equal(agent.approvalSummaries().length, 0);
    assert.equal(await fs.readFile(external, "utf8"), "approved");
    await fs.unlink(external);
    await agent.setGeneralAccess(false);
    const projectDir = path.join(root, "project");
    await fs.mkdir(projectDir);
    const project = await agent.register(projectDir);
    await agent.authorizeProject(project.id);
    await agent.manageMemory("add", "decision PRIVATE_PROJECT_NOTE");
    calls = [job("external", { scope: "general", projectId: project.id }), job("project", { scope: "project" })];
    const index = workers.length;
    await agent.chat("并行处理文件和项目");
    await until(() => agent.approvalSummaries().length === 1);
    const approval = agent.approvalSummaries()[0];
    assert.equal(approval.taskId, task("external").id);
    await assert.rejects(fs.stat(external), { code: "ENOENT" });
    agent.respondToApproval(approval.id, true);
    await until(() => agent.activeTasks === 0);
    assert.equal(await fs.readFile(external, "utf8"), "approved");
    assert.equal(agent.currentProjectId, project.id);
    assert.equal(task("project").projectId, project.id);
    assert.equal(task("external").scope, "general");
    assert.ok(workers.slice(index).some(raw => raw.includes("PRIVATE_PROJECT_NOTE")));
    const independent = workers.slice(index).filter(raw => raw.includes("独立通用任务"));
    assert.ok(independent.length > 0);
    assert.ok(independent.every(raw => !raw.includes("PRIVATE_PROJECT_NOTE")));
    assert.doesNotMatch(await agent.manageMemory("list", ""), /交付文件/);

    await agent.setGeneralAccess(true);
    calls = [job("locked")];
    await agent.chat("只读", undefined, { readonly: true });
    await until(() => agent.activeTasks === 0);
    assert.equal(task("locked").scope, "general");
    await assert.rejects(fs.stat(path.join(cwd("locked"), "outputs/locked.md")), { code: "ENOENT" });
    calls = [job("continue", { resumeTaskId: first.id, projectId: project.id })];
    await agent.chat("继续第一项");
    await until(() => agent.activeTasks === 0);
    assert.equal(task("first").sessionId, first.sessionId);
    assert.equal(task("first").scope, "general");
    assert.match(results.at(-1)!, /first/);
    assert.equal(agent.currentProjectId, project.id);

    await fs.mkdir(path.join(cwd("first"), "outputs/src"));
    await fs.writeFile(path.join(cwd("first"), "outputs/src/main.ts"), "export {}");
    const promote = () => call("open_project", { sourceTaskId: first.id });
    calls = [promote()];
    await agent.chat("把第一项交付物转成项目");
    const created = agent.projects.find(item => item.sourceTaskId === first.id)!;
    assert.ok(created, notices.join("\n"));
    assert.equal(await fs.readFile(path.join(created.cwd, "src/main.ts"), "utf8"), "export {}");
    assert.equal(agent.currentProjectId, created.id);
    assert.ok(!created.fullAccessGranted);
    assert.equal(await fs.readFile(path.join(created.cwd, "report.md"), "utf8"), "first");
    await fs.writeFile(path.join(created.cwd, "report.md"), "edited");
    calls = [promote()];
    await agent.chat("再打开第一项的项目");
    assert.equal(agent.projects.length, 2);
    assert.equal(await fs.readFile(path.join(created.cwd, "report.md"), "utf8"), "edited");
    assert.equal(await fs.readFile(path.join(cwd("first"), "outputs/report.md"), "utf8"), "first");

    const create = { action: "create", name: "助手", duty: "定时检查" };
    await agent.cloneAction({ ...create, scope: "general" }, {});
    await agent.cloneAction({ ...create, projectId: project.id }, {});
    await assert.rejects(agent.cloneAction({ action: "pause", name: create.name }, {}), /同名/);
    const clone = agent.listClones().find(item => item.scope === "general")!;
    await agent.runClone(clone.id, "首次检查", {});
    await until(() => agent.activeTasks === 0);
    assert.match((await agent.cloneDetail(clone.id)).progress, /general-marker/);
    await agent.cloneAction({ action: "schedule", cloneId: clone.id, time: "10:00" }, {});
    await agent.close();
    const statePath = path.join(directory, "state.json");
    const state = JSON.parse(await fs.readFile(statePath, "utf8"));
    state.clones.find(item => item.id === clone.id).nextRunAt = new Date(Date.now() - 1000).toISOString();
    await fs.writeFile(statePath, JSON.stringify(state));
    agent = await start();
    await until(() => agent.listTasks().filter(item => item.cloneId === clone.id && item.status === "completed").length === 2);
    assert.equal(agent.listTasks()[0].scope, "general");
    assert.match(workers.at(-1)!, /general-marker/);
    assert.equal(agent.currentProjectId, created.id);
    assert.ok(Date.parse(agent.listClones().find(item => item.id === clone.id)!.nextRunAt!) > Date.now());
  } finally {
    hold.resolve();
    await agent.close();
    server.closeAllConnections();
    server.close();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 4 });
  }
});
