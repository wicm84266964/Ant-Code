import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { createSuperagent } from "../../src/superagent/controller.ts";

async function until(condition: () => boolean) {
  for (let i = 0; i < 400 && !condition(); i++) await delay(20);
  assert.ok(condition());
}

const call = (name: string, input: object, id = "job") =>
  ({ id, type: "function", function: { name, arguments: JSON.stringify(input) } });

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
