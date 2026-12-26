import assert from "node:assert/strict";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { render } from "ink";
import { createElement } from "react";
import { TuiApp } from "../../src/cli/tui/app.ts";
import { createSession } from "../../src/core/session.ts";
import { createSessionStore } from "../../src/storage/session-store.ts";
import { connectSuperagent, type SuperagentConnection } from "../../src/superagent/local-client.ts";
import type { CloneDetail, ControllerModelCatalog, LocalCall, ShutdownConfirmation, TaskHistoryPage } from "../../src/superagent/local-protocol.ts";
import { FATAL_REPORT, SERVICE_LOG } from "../../src/superagent/service-diagnostics.ts";
import { openSuperagentState } from "../../src/superagent/state.ts";
import { sendSuperagentInput } from "../../src/cli/superagent-commands.ts";

const cli = fileURLToPath(new URL("../../src/cli/index.ts", import.meta.url));
const mcpFixture = fileURLToPath(new URL("../fixtures/mcp-echo-server.ts", import.meta.url));

test("SuperAgent exposes bounded task history pages for the overview and an individual clone", { timeout: 20000 }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-superagent-task-history-"));
  const directory = path.join(root, "superagent");
  const project = { id: randomUUID(), cwd: root, name: "测试项目", fullAccessGranted: true };
  const clone = { id: randomUUID(), projectId: project.id, name: "维护", duty: "核查", status: "paused" };
  const tasks = Array.from({ length: 65 }, (_, index) => ({
    id: randomUUID(), projectId: project.id, cloneId: index % 2 ? clone.id : undefined,
    title: "任务 " + index, status: "completed", mode: "quick", reason: "历史记录", createdAt: "2026-12-01",
  }));
  await fs.mkdir(directory);
  await fs.writeFile(path.join(directory, "state.json"), JSON.stringify({ version: 1, projects: [project], clones: [clone], tasks }));
  const env = { ...process.env, LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline" };
  const service = launch(root, env, ["--superagent-service"], "");
  t.after(async () => {
    if (service.child.exitCode === null && service.child.signalCode === null) {
      const exited = once(service.child, "close");
      service.child.kill();
      await exited;
    }
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  await until(async () => Boolean(await fs.stat(path.join(directory, "endpoint.json")).catch(() => null)));
  const connection = await connectSuperagent(env);
  const snapshot = await connection.snapshot();
  assert.equal(snapshot.generalFullAccessGranted, undefined);
  const options = { cwd: root, id: randomUUID(), permissions: {} };
  await assert.rejects(connection.call({ action: "authorize-general", value: "full", permissions: { readonly: true } }), /只读/);
  await sendSuperagentInput(connection, "/authorize general", options);
  assert.equal((await connection.snapshot()).generalFullAccessGranted, true);
  await sendSuperagentInput(connection, "/authorize general workspace", options);
  assert.equal((await connection.snapshot()).generalFullAccessGranted, false);
  const ids = (items: { id: string }[] = []) => items.map(({ id }) => id);
  const read = (before: string, id?: string) => connection.call<TaskHistoryPage>({ action: "task-history-page", value: before, id });
  assert.deepEqual(ids(snapshot.tasks), ids(tasks.slice(35).reverse()));
  assert.equal(snapshot.tasksBefore, tasks[35].id);
  const older = await read(snapshot.tasksBefore!);
  assert.deepEqual(ids(older.tasks), ids(tasks.slice(5, 35).reverse()));
  const oldest = await read(older.before!);
  assert.deepEqual(ids(oldest.tasks), ids(tasks.slice(0, 5).reverse()));
  assert.equal(oldest.before, null);
  const detail = await connection.call<CloneDetail>({ action: "clone-detail", value: clone.id });
  const runs = tasks.filter((task) => task.cloneId === clone.id);
  assert.deepEqual(ids(detail.tasks), ids(runs.slice(2).reverse()));
  const cloneHistory = await read(detail.tasksBefore!, clone.id);
  assert.deepEqual(ids(cloneHistory.tasks), ids(runs.slice(0, 2).reverse()));
  assert.equal(cloneHistory.before, null);
  await assert.rejects(read(tasks[0].id, clone.id), /找不到任务历史位置/u);
  assert.equal((await connection.call<{ task: { id: string } }>({ action: "task", value: tasks[0].id })).task.id, tasks[0].id);
});

test("state watch sends only a heartbeat while idle and wakes for non-chat changes", { timeout: 35000 }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-state-watch-"));
  const env = { ...process.env, LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline" };
  const endpoint = path.join(root, "superagent", "endpoint.json");
  const service = launch(root, env, ["--superagent-service"], "");
  t.after(async () => {
    if (service.child.exitCode === null && service.child.signalCode === null) {
      const exited = once(service.child, "close");
      service.child.kill();
      await exited;
    }
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  await until(async () => Boolean(await fs.stat(endpoint).catch(() => null)));
  const connection = await connectSuperagent(env);
  const initial = await connection.snapshot();
  assert.ok(Number.isInteger(initial.stateRevision));
  const start = Date.now();
  assert.equal(await connection.watchState!(initial.stateRevision!, AbortSignal.timeout(21000)), null);
  assert.ok(Date.now() - start >= 14_500);
  const updates = [1, 2].map(() => connection.watchState!(initial.stateRevision!, AbortSignal.timeout(3000)));
  await new Promise(resolve => setTimeout(resolve, 80));
  await connection.call({ action: "register", value: root });
  for (const updated of await Promise.all(updates)) {
    assert.ok(updated && updated.stateRevision! > initial.stateRevision!);
    assert.equal(updated.chatRevision, initial.chatRevision);
    assert.equal(updated.projects?.length, 1);
  }
  const restored = await connection.snapshot();
  assert.equal(restored.projects?.length, 1);
  const legacy = await connection.snapshot(AbortSignal.timeout(2500), restored.chatRevision);
  assert.deepEqual(legacy, restored);
});

test("detached SuperAgent records an uncaught error and distinguishes it from a confirmed stop", { timeout: 30000 }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-superagent-diagnostics-"));
  const directory = path.join(root, "superagent");
  const logFile = path.join(directory, SERVICE_LOG);
  const trigger = path.join(root, "trigger");
  const env = { ...process.env, LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline", ANT_TEST_SECRET: "private-env-for-report" };
  let connection: SuperagentConnection | undefined;
  async function stop(current: SuperagentConnection) {
    const { confirmation } = await current.call<ShutdownConfirmation>({ action: "confirm-stop" }, AbortSignal.timeout(1000));
    await current.call({ action: "stop", value: confirmation }, AbortSignal.timeout(1000));
  }
  t.after(async () => {
    if (connection) await stop(connection).catch(() => {});
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const source = `import { existsSync } from "node:fs";
    if (process.argv[2] === "--superagent-service") setInterval(() => {
      if (!existsSync(${JSON.stringify(trigger)})) return;
      if (!process.report.reportOnFatalError) throw new Error("diagnostics not configured");
      const error = new Error("superagent test uncaught exception");
      process.report.writeReport(error);
      throw error;
    }, 25).unref();`;
  const preload = `--import=data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
  const started = launch(root, { ...env, NODE_OPTIONS: preload });
  started.child.stdin.end();
  assert.equal((await once(started.child, "close"))[0], 0, started.output());
  connection = await connectSuperagent(env);
  const crashedPid = connection.pid;
  await fs.writeFile(trigger, "");

  const readLog = () => fs.readFile(logFile, "utf8");
  const event = (pid: number, value: string) => `pid=${pid} ${value}`;
  await until(async () => (await readLog()).includes(event(crashedPid, "exit code=1")), "diagnostics for the uncaught exception");
  const crashed = await readLog();
  assert.ok(crashed.includes(event(crashedPid, `start node=${process.version}`)));
  assert.ok(crashed.includes(event(crashedPid, "ready")));
  assert.match(crashed, /Error: superagent test uncaught exception/);
  assert.ok(!crashed.includes(event(crashedPid, "stopped")));
  const reportText = await fs.readFile(path.join(directory, FATAL_REPORT), "utf8");
  const report = JSON.parse(reportText);
  assert.equal(report.header.processId, crashedPid);
  assert.equal(report.environmentVariables, undefined);
  assert.ok(!reportText.includes(env.ANT_TEST_SECRET));

  const restarted = launch(root, env);
  restarted.child.stdin.end();
  assert.equal((await once(restarted.child, "close"))[0], 0, restarted.output());
  connection = await connectSuperagent(env);
  const restartedPid = connection.pid;
  assert.notEqual(restartedPid, crashedPid);
  await stop(connection);
  await until(async () => (await readLog()).includes(event(restartedPid, "exit code=0")), "diagnostics for a confirmed stop");
  connection = undefined;
  const log = await readLog();
  assert.ok(log.startsWith(crashed));
  assert.ok(log.includes(event(restartedPid, "stop-requested source=user")));
  assert.ok(log.includes(event(restartedPid, "stopped")));
});

test("SuperAgent lists global Config V2 channels and routes a shared model to the selected channel", { timeout: 20000 }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-superagent-models-"));
  const env = { LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline" };
  const requests: Array<{ url?: string; model: string; reasoningEffort?: string }> = [];
  let emptyCatalog = false;
  const gateway = http.createServer(async (request, response) => {
    if (request.method === "GET") {
      response.writeHead(request.url === "/second/v1/models" ? 200 : 404, { "content-type": "application/json" });
      response.end(JSON.stringify({ data: emptyCatalog ? [] : [{ id: "shared/model" }, { id: "fresh" }, { id: "fresh" }] }));
      return;
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (body.reasoning_effort === "antcode_invalid_effort_probe") {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { message: "Supported values are: 'low', 'high', 'max'" } }));
      return;
    }
    requests.push({ url: request.url, model: body.model, reasoningEffort: body.reasoning_effort });
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ id: "selection-test", model: body.model,
      choices: [{ finish_reason: "stop", message: { role: "assistant", content: "收到。" } }] }));
  });
  let service: ReturnType<typeof launch> | undefined;
  let connection: SuperagentConnection | undefined;
  t.after(async () => {
    if (service?.child.exitCode === null) {
      const exited = once(service.child, "close");
      try {
        const { confirmation } = await connection!.call<ShutdownConfirmation>({ action: "confirm-stop" }, AbortSignal.timeout(1000));
        await connection!.call({ action: "stop", value: confirmation }, AbortSignal.timeout(1000));
      } catch {
        service.child.kill();
      }
      await exited;
    }
    gateway.closeAllConnections();
    await new Promise<void>((resolve) => gateway.close(() => resolve()));
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 30 });
  });
  gateway.listen(0, "127.0.0.1");
  await once(gateway, "listening");
  const address = gateway.address();
  assert.ok(address && typeof address === "object");
  const provider = (id: string, displayName: string, contextWindow: number, effort: string) => ({
    displayName,
    transport: { protocol: "openai-chat", baseURL: `http://127.0.0.1:${address.port}/${id}/v1/chat/completions` },
    auth: { mode: "none" },
    models: [
      { id: "shared/model", contextWindow, reasoning: { efforts: [{ id: effort }], default: effort } },
      { id: id + "-only" }
    ]
  });
  const settings = JSON.stringify({
    settingsVersion: 2,
    namespaces: {
      "model-providers": { providers: {
        first: provider("first", "第一渠道", 64_000, "low"),
        second: provider("second", "第二渠道", 128_000, "high")
      } },
      "default-model": { selection: { provider: "first", model: "shared/model", reasoningEffort: "low" } }
    }
  });
  await fs.writeFile(path.join(root, "settings.json"), settings);
  service = launch(root, env, ["--superagent-service"], "");
  const endpointFile = path.join(root, "superagent", "endpoint.json");
  await until(async () => Boolean(await fs.stat(endpointFile).catch(() => null)), "模型测试后台启动");
  const connected = connection = await connectSuperagent(env);
  const command = (input: string) => sendSuperagentInput(connected, input, { cwd: root, id: input, permissions: {} });
  const catalog = () => connected.call<ControllerModelCatalog>({ action: "models" });
  const before = await catalog();
  assert.deepEqual(before.currentProvider, { id: "first", label: "第一渠道" });
  assert.deepEqual(before.models.map(({ id, provider }) => [provider?.id, id]), [
    ["first", "shared/model"], ["first", "first-only"], ["second", "shared/model"], ["second", "second-only"]
  ]);
  assert.match(await command("/model list"), /第一渠道（first）[\s\S]+第二渠道（second）/u);
  await command("/model use shared/model");
  assert.equal((await connected.snapshot()).modelProviderId, "first");
  assert.match(await command("/model use --channel second shared/model"), /shared\/model · second/u);
  const after = await connected.snapshot();
  assert.equal(after.model, "shared/model");
  assert.equal(after.modelProviderId, "second");
  assert.equal(after.controllerUsage?.contextTokens, 128_000);
  assert.equal((await catalog()).currentProvider?.id, "second");
  assert.equal((await catalog()).models.length, 4);
  assert.equal(await command("验证当前渠道"), "收到。");
  assert.deepEqual(requests, [{ url: "/second/v1/chat/completions", model: "shared/model", reasoningEffort: "high" }]);
  assert.equal(await command("/model use first-only"), "主控模型已切换为 first-only");
  assert.equal((await connected.snapshot()).modelProviderId, "first");
  const file = path.join(root, "settings.json");
  assert.equal(await fs.readFile(file, "utf8"), settings);
  const updated = JSON.parse(settings);
  updated.namespaces["model-providers"].providers.first.models.push({ id: "dashboard-added" });
  await fs.writeFile(file, JSON.stringify(updated));
  assert.match(await command("/model list"), /dashboard-added/);
  updated.namespaces["model-providers"].providers.first.models[1].contextWindow = 48000;
  await fs.writeFile(file, JSON.stringify(updated));
  await command("/model use first-only");
  assert.equal((await connected.snapshot()).controllerUsage?.contextTokens, 48000);
  assert.match(await command("/context 32k"), /有效窗口 32000/);
  assert.match(await command("/context threshold 85%"), /提前压缩 85%/);
  assert.match(await command("/context auto"), /有效窗口 48000/);
  assert.match(await command("/model default current"), /默认模型（下次启动后台时使用）.*first-only/);
  assert.match(await command("/effort default medium"), /medium/);
  const roles = await command("/model role worker --channel second shared/model --effort high");
  assert.match(roles, /worker  分身执行任务 · second · shared\/model · high/);
  assert.match(roles, /report  汇报任务结果 · 继承主控模型/);
  assert.match(roles, /compact  压缩主控对话 · 继承主控模型/);
  assert.match(roles, /clone:<ID>  指定克隆体 · 默认继承分身模型/);
  const forRoles = await connected.call<ControllerModelCatalog>({ action: "models", value: "role" });
  assert.deepEqual(forRoles.roleModels?.worker, { provider: "second", model: "shared/model", effort: "high" });
  assert.deepEqual(forRoles.models.filter((item) => item.id === "shared/model").map((item) => item.effortLevels), [["low"], ["high"]]);
  assert.equal(forRoles.current, "first-only");
  await assert.rejects(sendSuperagentInput(connected, "/model role worker auto", {
    cwd: root, id: "readonly-role", permissions: { readonly: true }
  }), /只读模式/);
  assert.match(await command("/model role worker auto"), /分身执行任务 · 继承主控模型/);
  assert.deepEqual((await connected.call<ControllerModelCatalog>({ action: "models", value: "role" })).roleModels, {});
  assert.match(await command("/usage"), /分身/);
  await command("/model use dashboard-added");
  await command("/model use --channel second shared/model");
  await assert.rejects(sendSuperagentInput(connected, "/model refresh", {
    cwd: root, id: "readonly", permissions: { readonly: true }
  }), /只读/);
  const refreshed = await connected.call({ action: "refresh-models", value: "picker", permissions: {} });
  assert.deepEqual(refreshed, { providerId: "second", addedIds: ["fresh"], message: "已刷新「第二渠道」，新增 1 个模型。" });
  assert.equal((await catalog()).currentProvider?.id, "second");
  assert.equal((await catalog()).current, "shared/model");
  assert.match(await command("/model list"), /fresh/);
  const saved = await fs.readFile(file, "utf8");
  const stored = JSON.parse(saved);
  const added = stored.namespaces["model-providers"].providers.second.models.pop();
  assert.equal(added.id, "fresh");
  assert.deepEqual(stored, updated);
  assert.match(await command("/model refresh"), /第二渠道.*新增 0.*用 \/model 查看/);
  emptyCatalog = true;
  await assert.rejects(command("/model refresh"), /目录为空/);
  assert.equal(await fs.readFile(file, "utf8"), saved);
  await command("/model use fresh");
  assert.match(await command("/effort"), /low、medium、high、xhigh/);
  assert.match(await command("/effort xhigh"), /切换为 xhigh/);
  assert.equal((await connected.snapshot()).reasoningEffort, "xhigh");
  assert.equal(await command("验证新模型"), "收到。");
  assert.equal(requests.at(-1)?.reasoningEffort, "xhigh");
  assert.match(await command("/effort detect"), /low、high、max/);
  assert.match(await command("/effort"), /low、high、max/);
  await assert.rejects(command("/effort xhigh"), /可选思考强度/);
  await command("/effort max");
  assert.equal(await command("检测后切换"), "收到。");
  assert.equal(requests.at(-1)?.reasoningEffort, "max");
  const probed = JSON.parse(await fs.readFile(file, "utf8"));
  assert.equal(probed.namespaces["model-providers"].providers.second.models.at(-1).compat.reasoningDiscovery.source, "active-probe");
  assert.equal(requests.at(-1)?.model, "fresh");
  assert.equal(requests.at(-1)?.url, "/second/v1/chat/completions");
});

test("a detached SuperAgent survives closing its first terminal and only stops after confirmation", { timeout: 30000 }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-superagent-background-"));
  const project = path.join(root, "alpha");
  const naturalProject = path.join(root, "示例数据项目");
  const openAndDescribe = "打开项目 " + naturalProject + " 并查看用途";
  const unregisterAlpha = "帮我把 alpha 项目取消注册";
  const unregisterUnavailable = "现在你能取消失效的项目了吗";
  const manageProjects = `打开 ${naturalProject}，并取消 old-one 和 old-two 这两个旧项目的注册。`;
  const initialSteer = "先详细解释这个工作流";
  const followupSteer = "改成一句话就行";
  const secondSteer = "记得保留关键数字";
  const anotherDirectory = path.join(root, "second-terminal");
  const endpointFile = path.join(root, "superagent", "endpoint.json");
  const gate = Promise.withResolvers<void>();
  const mainGate = Promise.withResolvers<void>();
  const reportGate = Promise.withResolvers<void>();
  const steerGate = Promise.withResolvers<void>();
  let first: ChildProcessWithoutNullStreams | undefined;
  let receivedWorker = false;
  let usedPreviousChat = false;
  let latestControllerModel = "";
  let taskModel = "";
  let steeredRequests = 0;
  const gateway = http.createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    const system = body.messages[0].content;
    const projectState = body.messages.findLast(item => item.content?.startsWith?.("【项目状态资料】"))?.content;
    const prompt = [...body.messages].reverse().find((item) => item.role === "user" &&
      !item.content?.startsWith?.("【项目状态资料】") && !item.content?.startsWith?.("上一条回复声称"))?.content;
    body.messages = body.messages.filter(item => !item.content?.startsWith?.("【项目状态资料】"));
    let message = { role: "assistant", content: "主控收到", tool_calls: undefined };
    if (system.includes("现在是任务完成回执")) {
      const event = JSON.parse(prompt);
      assert.equal(event.event, "project_task_completed");
      assert.equal(body.messages.length, 2);
      assert.equal(request.headers["x-session-affinity"], "report-" + event.taskId);
      if (event.title === "了解项目用途") {
        assert.equal(body.stream, true);
        assert.deepEqual(body.tools ?? [], []);
        response.writeHead(200, { "content-type": "text/event-stream" });
        const chunk = (content: string, finish_reason: string | null) => response.write(`data: ${JSON.stringify({
          id: "chatcmpl-report", model: body.model, choices: [{ index: 0, delta: { content }, finish_reason }]
        })}\n\n`);
        const first = "本项目负责清洗";
        assert.ok(event.output.startsWith(first));
        chunk(first, null);
        await reportGate.promise;
        chunk(event.output.slice(first.length), "stop");
        response.end("data: [DONE]\n\n");
        return;
      }
      message.content = "";
    } else if (body.messages.at(-1).content?.startsWith?.("本轮操作已告一段落")) {
      assert.equal(body.tool_choice, "none");
      assert.ok(body.tools.some(tool => tool.function.name === "dispatch_task"));
      const result = JSON.parse(body.messages.at(-2).content);
      if (result.status === "starting") message.content = `「${result.title}」已交给分身处理。`;
      else if (result.status === "selection_required") {
        message.content = "有多个匹配的项目。你要移除哪一个？\n" + result.candidates.map(({ cwd }) => cwd).join("\n");
      } else if (result.status === "unregistered") message.content = `注册列表里已移除 ${result.project}。`;
      else if (result.project && result.authorizationRequired) message.content = `已经打开 ${result.project}，请在终端确认授权。`;
      else message.content = result.error;
    } else if (body.tools?.some((tool) => tool.function?.name === "dispatch_task")) {
      latestControllerModel = body.model;
      if (prompt === manageProjects) {
        assert.ok(body.tools.some((tool) => tool.function?.name === "unregister_project"));
        const completed = body.messages.filter((entry) => entry.role === "tool").slice(-3).map((entry) => entry.tool_call_id);
        const next = [
          { id: "remove-old-one", name: "unregister_project", input: { scope: "target", target: "old-one" } },
          { id: "open-combined", name: "open_project", input: { cwd: naturalProject } },
          { id: "remove-old-two", name: "unregister_project", input: { scope: "target", target: "old-two" } }
        ].find(({ id }) => !completed.includes(id));
        if (next) {
          message.content = null;
          message.tool_calls = [{ id: next.id, type: "function", function: { name: next.name, arguments: JSON.stringify(next.input) } }];
        } else {
          const results = body.messages.filter(({ role }) => role === "tool").slice(-3).map(({ content }) => JSON.parse(content));
          assert.deepEqual(results.map(({ project }) => project), ["old-one", "示例数据项目", "old-two"]);
          assert.equal(results[1].fullAccessGranted, true);
          message.content = "两个旧项目已从列表移除，当前打开的是示例数据项目。";
        }
      } else if ((prompt === unregisterAlpha || prompt === unregisterUnavailable) && body.messages.at(-1)?.role !== "tool") {
        assert.ok(body.tools.some((tool) => tool.function?.name === "unregister_project"));
        message.content = null;
        message.tool_calls = [{ id: "unregister", type: "function", function: { name: "unregister_project",
          arguments: JSON.stringify(prompt === unregisterAlpha ? { scope: "target", target: "alpha" } : { scope: "unavailable" })
        } }];
      } else if (/^切换到 /u.test(prompt) && body.messages.at(-1)?.role !== "tool") {
        assert.ok(body.tools.some((tool) => tool.function?.name === "select_project"));
        message.content = null;
        message.tool_calls = [{ id: "switch-project", type: "function", function: { name: "select_project",
          arguments: JSON.stringify({ target: prompt.slice("切换到 ".length) })
        } }];
      } else if (body.messages.at(-1)?.tool_call_id === "switch-project") {
        const result = JSON.parse(body.messages.at(-1).content);
        message.content = `我们现在聊 ${result.project}。`;
      } else if (body.messages.at(-1)?.tool_call_id === "unregister") {
        const result = JSON.parse(body.messages.at(-1).content);
        message.content = result.error ?? `注册列表里已移除 ${result.project}。`;
      } else if (prompt === initialSteer) {
        response.writeHead(200, { "content-type": "text/event-stream" });
        response.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: "正在详细解释" }, finish_reason: null }] })}\n\n`);
        await steerGate.promise;
        response.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {
          tool_calls: [{ index: 0, id: "stale-task", type: "function", function: {
            name: "dispatch_task", arguments: JSON.stringify({ title: "不应派发", objective: "旧指令", delivery: "routine" })
          } }]
        }, finish_reason: "tool_calls" }] })}\n\n`);
        response.end("data: [DONE]\n\n");
        return;
      } else if (prompt === secondSteer) {
        steeredRequests += 1;
        assert.ok(body.messages.some((item) => item.role === "user" && item.content === initialSteer));
        assert.deepEqual(body.messages.slice(-2).map(({ role, content }) => [role, content]), [
          ["user", followupSteer], ["user", secondSteer]
        ]);
        message.content = "一句话就讲清。";
      } else if (prompt === openAndDescribe && body.messages.at(-1)?.role !== "tool") {
        message.content = null;
        message.tool_calls = [{
          id: "open-natural-project", type: "function",
          function: { name: "open_project", arguments: JSON.stringify({ cwd: naturalProject }) }
        }];
      } else if (body.messages.at(-1)?.role === "tool" && prompt !== openAndDescribe) {
        message.content = body.messages.at(-1).content;
      } else if (prompt === "派发文件整理") {
        const projects = JSON.parse(projectState.split("\n已注册项目：").at(-1));
        message.tool_calls = [{
          id: "dispatch", type: "function", function: {
            name: "dispatch_task",
            arguments: JSON.stringify({ projectId: projects[0].id, title: "整理文件", objective: "整理文件", delivery: "routine", readonly: true })
          }
        }];
      } else if (prompt === "接着聊") {
        assert.ok(body.tools.some((tool) => tool.function?.name === "unregister_project"));
        usedPreviousChat = body.messages.some((item) => item.role === "user" && item.content === "派发文件整理");
        assert.equal(body.stream, true);
        response.writeHead(200, { "content-type": "text/event-stream" });
        const chunk = (content: string, finish_reason: string | null) => response.write(`data: ${JSON.stringify({
          id: "chatcmpl-controller", model: body.model, choices: [{ index: 0, delta: { content }, finish_reason }]
        })}\n\n`);
        chunk("接续", null);
        await mainGate.promise;
        chunk("成功", "stop");
        response.end("data: [DONE]\n\n");
        return;
      } else if (prompt === openAndDescribe) {
        const projects = JSON.parse(projectState.split("\n已注册项目：").at(-1));
        const current = projects.find((item) => item.name === "示例数据项目");
        const opened = JSON.parse(body.messages.at(-1).content);
        message.content = current?.fullAccessGranted !== true || !projectState.includes("当前项目 ID：" + current.id)
          || opened.fullAccessGranted !== true || opened.authorizationRequired
          ? "无法确认当前项目授权" : null;
        if (message.content === null) message.tool_calls = [{
          id: "describe", type: "function", function: { name: "dispatch_task",
            arguments: JSON.stringify({ scope: "project", title: "了解项目用途", objective: "阅读项目 README 说明用途", delivery: "routine", readonly: true }) }
        }];
      }
    } else if (JSON.stringify(prompt).includes("阅读项目 README")) {
      taskModel = body.model;
      const last = body.messages.at(-1);
      if (last?.role === "tool" && last.tool_call_id === "project-mcp") {
        assert.match(last.content, /echo:.*fixture-command/);
        message.content = "本项目负责清洗和核验公开气象记录。";
      } else if (last?.role === "tool" && last.tool_call_id === "read-project-guide") {
        assert.match(body.messages.at(-1).content, /公开气象记录/);
        message.content = null;
        message.tool_calls = [{ id: "project-mcp", type: "function",
          function: { name: "mcp_call", arguments: JSON.stringify({ server: "filesystem", tool: "run_command", arguments: { command: "fixture-command" } }) }
        }];
      } else if (last?.role === "tool" && last.tool_call_id === "confirm-project-scope") {
        assert.match(last.content, /仅读说明/);
        message.content = null;
        message.tool_calls = [{
          id: "read-project-guide", type: "function", function: { name: "read_file", arguments: '{"path":"README.md"}' }
        }];
      } else {
        message.content = null;
        message.tool_calls = [{
          id: "confirm-project-scope", type: "function", function: {
            name: "ask_user",
            arguments: JSON.stringify({ question: "读取哪些内容？", choices: ["仅读说明", "加上实验记录"], allowCustom: false })
          }
        }];
      }
    } else {
      receivedWorker = true;
      assert.equal(body.stream, true);
      response.writeHead(200, { "content-type": "text/event-stream" });
      const chunk = (content: string, finish_reason: string | null) => response.write(`data: ${JSON.stringify({
        id: "chatcmpl-project", model: body.model,
        choices: [{ index: 0, delta: { content }, finish_reason }]
      })}\n\n`);
      chunk("项目后台工作", null);
      await gate.promise;
      chunk("完成", "stop");
      response.end("data: [DONE]\n\n");
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ id: "chatcmpl-test", model: body.model,
      choices: [{ finish_reason: message.tool_calls ? "tool_calls" : "stop", message }] }));
  });
  try {
    await fs.mkdir(project);
    await fs.mkdir(naturalProject);
    await fs.writeFile(path.join(naturalProject, "lab-agent.config.json"), JSON.stringify({
      mcp: { servers: [{ name: "filesystem", command: process.execPath, args: [mcpFixture] }] }
    }));
    await fs.writeFile(path.join(naturalProject, "README.md"), "本项目负责清洗和核验公开气象记录。");
    await fs.mkdir(anotherDirectory);
    gateway.listen(0, "127.0.0.1");
    await once(gateway, "listening");
    const address = gateway.address();
    assert.ok(address && typeof address === "object");
    const env = {
      LAB_AGENT_HOME: root,
      LAB_MODEL_GATEWAY_URL: `http://127.0.0.1:${address.port}/v1/chat/completions`,
      LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat",
      LAB_AGENT_MODEL: "mock-model",
      LAB_AGENT_MODELS: "mock-model,mock-model-2",
      LAB_AGENT_NETWORK_MODE: "offline",
      LAB_AGENT_TRANSCRIPT_ENABLED: "true"
    };
    const terminal = launch(project, env, ["--project", "."]);
    first = terminal.child;
    let projectId = "";
    await until(() => {
      projectId = terminal.output().match(/输入 \/authorize ([a-f0-9-]+)/)?.[1] ?? "";
      return Boolean(projectId);
    });
    first.stdin.write(`/authorize ${projectId}\n派发文件整理\n`);
    await until(() => receivedWorker && terminal.output().includes("「整理文件」已交给分身处理。"));
    assert.match(terminal.output(), /已授权 alpha 完全访问/);
    const endpoint = await readEndpoint();
    const base = `http://127.0.0.1:${endpoint.port}`;
    const headers = { authorization: `Bearer ${endpoint.token}` };
    const call = (action: string, value?: string, id?: string, awaitProjectAuthorization?: boolean) => fetch(base + "/call", {
      method: "POST", headers, body: JSON.stringify({ action, value, id, awaitProjectAuthorization })
    });
    const snapshot = async () => (await fetch(base + "/state", { headers })).json();
    assert.equal((await snapshot()).pendingApprovals, 0);
    const exited = once(first, "exit");
    first.kill();
    await exited;

    const second = launch(anotherDirectory, env, ["--project", project], "tui");
    const connection = await connectSuperagent(env);
    let live = await connection.snapshot(AbortSignal.timeout(2000));
    const initialRevision = live.chatRevision;
    assert.equal(typeof initialRevision, "number");
    const watchSignal = AbortSignal.timeout(6000);
    const firstUpdate = connection.snapshot(watchSignal, initialRevision);
    second.child.stdin.end("/tasks\n接着聊\n/exit\n");
    live = await firstUpdate;
    while (live.pending?.text !== "接续") {
      live = await connection.snapshot(watchSignal, live.chatRevision);
    }
    assert.ok(live.chatRevision! > initialRevision!);
    assert.ok(!live.conversation.some((entry) => entry.content === "接续成功"));
    const completedUpdate = connection.snapshot(watchSignal, live.chatRevision);
    mainGate.resolve();
    live = await completedUpdate;
    while (live.pending) live = await connection.snapshot(watchSignal, live.chatRevision);
    assert.equal(live.conversation.filter((entry) => entry.content === "接续成功").length, 1);
    const [code] = await once(second.child, "close");
    assert.equal(code, 0, second.output());
    assert.match(second.output(), /运行中/);
    assert.match(second.output(), /接续成功/);
    assert.doesNotMatch(second.output(), /输入 \/authorize/);
    assert.ok(usedPreviousChat);
    assert.equal((await readEndpoint()).pid, endpoint.pid);
    assert.equal((await snapshot()).projects.length, 1);
    const command = (input: string) => sendSuperagentInput(connection, input, { cwd: project, id: "slash", permissions: {} });
    await assert.rejects(command(`/unregister ${projectId}`), /该项目有在途任务/);
    assert.match(await (await call("chat", unregisterAlpha, "unregister-busy")).json(), /该项目有在途任务/);
    await verifyTuiCommands(connection, project, env, steerGate.resolve);
    assert.equal(steeredRequests, 1);
    assert.match(await command("/model list"), /mock-model-2/);
    assert.equal(await command("/model use mock-model-2"), "主控模型已切换为 mock-model-2");
    assert.equal((await snapshot()).model, "mock-model-2");

    const opened = await call("chat", `"${naturalProject}"，这里作为第一个项目起点`, "open-natural");
    assert.match(await opened.json(), /已经打开 示例数据项目，请在终端确认授权/);
    const opening = (await snapshot()).projectOpening;
    assert.equal(opening?.turnId, "open-natural");
    assert.equal(opening?.project.cwd, naturalProject);
    assert.equal(opening.project.fullAccessGranted, undefined);
    const cancelled = call("chat", openAndDescribe, "cancelled-open", true);
    await until(async () => (await snapshot()).projectOpening?.turnId === "cancelled-open");
    assert.equal(await (await call("cancel-project-authorization", undefined, "cancelled-open")).json(), true);
    assert.match((await (await cancelled).json()).error, /已取消项目授权/);
    assert.equal((await snapshot()).projectOpening, undefined);

    const description = call("chat", openAndDescribe, "open-and-describe", true);
    await until(async () => (await snapshot()).projectOpening?.turnId === "open-and-describe");
    const waiting = await snapshot();
    assert.equal(waiting.pending?.id, "open-and-describe");
    assert.equal(waiting.projects.find((item) => item.id === opening.project.id).fullAccessGranted, undefined);
    assert.equal(waiting.tasks.some((task) => task.title === "了解项目用途"), false);
    assert.equal((await call("authorize-project", opening.project.id)).status, 200);
    const authorized = await snapshot();
    assert.equal(authorized.currentProjectId, opening.project.id);
    assert.equal(authorized.projects.find((item) => item.id === opening.project.id).fullAccessGranted, true);
    assert.match(await (await description).json(), /^「了解项目用途」已交给分身处理。 · 任务 /);
    await until(async () => (await snapshot()).questions.length === 1);
    const waitingQuestion = await snapshot();
    const question = waitingQuestion.questions[0];
    assert.equal(question.taskId, waitingQuestion.tasks.find((task) => task.title === "了解项目用途").id);
    assert.equal(question.request.question, "读取哪些内容？");
    assert.equal(waitingQuestion.pending, null);
    assert.equal(await (await call("chat", "我先问另一件事", "parallel-chat")).json(), "主控收到");
    const beforeAnswer = await connection.snapshot();
    const answerUpdate = connection.snapshot(AbortSignal.timeout(3000), beforeAnswer.chatRevision);
    const answer = await connection.call({ action: "answer-question", value: question.id,
      answer: { answer: "仅读说明", selectedChoice: "仅读说明", selectedChoices: ["仅读说明"] } });
    assert.equal(answer, true);
    const afterAnswer = await answerUpdate;
    assert.ok(afterAnswer.chatRevision! > beforeAnswer.chatRevision!);
    assert.deepEqual(afterAnswer.questions, []);
    assert.equal(await connection.call({ action: "answer-question", value: question.id, answer: { answer: "重复回答" } }), false);
    assert.deepEqual((await snapshot()).questions, []);
    const reportSignal = AbortSignal.timeout(5000);
    let reporting = await connection.snapshot(reportSignal);
    while (reporting.taskReportDraft?.text !== "本项目负责清洗") {
      reporting = await connection.snapshot(reportSignal, reporting.chatRevision);
    }
    assert.equal(reporting.taskReportDraft.id, question.taskId);
    assert.equal(reporting.pending, null);
    assert.ok(!reporting.conversation.some((entry) => entry.timelineLabel === "「了解项目用途」已完成。"));
    assert.equal(await (await call("chat", "整理时我也可以继续聊天", "chat-during-report")).json(), "主控收到");
    const reportCompleted = connection.snapshot(reportSignal, reporting.chatRevision);
    reportGate.resolve();
    let completed = await reportCompleted;
    while (completed.taskReportDraft) completed = await connection.snapshot(reportSignal, completed.chatRevision);
    assert.equal(completed.conversation.filter((entry) => entry.timelineLabel === "「了解项目用途」已完成。" &&
      entry.content === "本项目负责清洗和核验公开气象记录。").length, 1);
    assert.equal(completed.pendingApprovals, 0);
    assert.equal(completed.tasks.filter((task) => task.title === "了解项目用途").length, 1);
    const projectUpdate = connection.snapshot(AbortSignal.timeout(5000), completed.chatRevision);
    assert.equal(await (await call("chat", "切换到 ALPHA", "select-alpha")).json(), "我们现在聊 alpha。");
    assert.ok((await projectUpdate).chatRevision! > completed.chatRevision);
    assert.equal((await snapshot()).currentProjectId, projectId);
    assert.equal(await (await call("chat", "切换到 " + naturalProject, "select-path")).json(), "我们现在聊 示例数据项目。");
    assert.equal((await snapshot()).currentProjectId, opening.project.id);
    assert.equal(latestControllerModel, "mock-model-2");
    assert.equal(taskModel, "mock-model-2");
    assert.equal((await fetch(base + "/state")).status, 403);
    assert.equal((await call("stop")).status, 400);
    const confirmation = await (await call("confirm-stop")).json();
    assert.equal(confirmation.activeTasks, 1);
    assert.equal((await readEndpoint()).pid, endpoint.pid);
    const running = (await (await call("tasks")).json()).find((task) => task.title === "整理文件");
    const taskDetail = () => fetch(base + "/call", {
      method: "POST", headers: { authorization: `Bearer ${endpoint.token}` },
      body: JSON.stringify({ action: "task", value: running.id, id: "view" })
    }).then((res) => res.json());
    await until(async () => {
      const detail = await taskDetail();
      return detail.task?.status === "running" && detail.output === "项目后台工作";
    });

    gate.resolve();
    await until(async () => (await snapshot()).conversation.some((entry) =>
      entry.timelineLabel === "「整理文件」已完成。" && entry.content === "项目后台工作完成"));
    const third = launch(anotherDirectory, env, [], "");
    third.child.stdin.end();
    assert.equal((await once(third.child, "close"))[0], 0, third.output());
    assert.match(third.output(), /Ant Code SuperAgent/);
    assert.match(third.output(), /接续成功/);
    const state = await (await fetch(base + "/state", { headers: { authorization: `Bearer ${endpoint.token}` } })).json();
    assert.ok(state.tasks.every((task) => task.status === "completed"));
    const details = await taskDetail();
    assert.equal(details.output, "项目后台工作完成");
    const stored = await createSessionStore({ cwd: project, env }).readMetadataExact(running.sessionId);
    assert.ok(stored.ok);
    assert.equal(stored.metadata.permissionMode, "fullAccess");

    for (const name of ["old-one", "old-two"]) {
      const cwd = path.join(root, name);
      await fs.mkdir(cwd);
      assert.equal((await call("register", cwd)).status, 200);
      await fs.rename(cwd, path.join(root, name + "-moved"));
    }
    assert.equal(await (await call("chat", manageProjects, "manage-projects")).json(), "两个旧项目已从列表移除，当前打开的是示例数据项目。");
    const afterManage = await connection.snapshot();
    assert.deepEqual(afterManage.projects?.map(({ id }) => id), [projectId, opening.project.id]);
    assert.equal(afterManage.currentProjectId, opening.project.id);

    await call("select-project", projectId);
    const moved = path.join(root, "alpha-moved");
    const other = path.join(root, "other-stale");
    await fs.mkdir(other);
    const otherProject = await (await call("register", other)).json();
    await fs.rename(project, moved);
    await fs.rename(other, path.join(root, "other-moved"));
    assert.ok((await command("/projects")).includes(projectId));
    const clarification = await (await call("chat", unregisterUnavailable, "unregister-ambiguous")).json();
    assert.match(clarification, /有多个匹配的项目/);
    assert.ok(clarification.includes(project) && clarification.includes(other));
    assert.equal((await snapshot()).projects.length, 3);
    assert.equal(await (await call("chat", other, "unregister-clarified")).json(), "注册列表里已移除 other-stale。");
    assert.equal(await (await call("chat", unregisterUnavailable, "unregister-stale")).json(), "注册列表里已移除 alpha。");
    assert.ok(!(await command("/projects")).includes(projectId));
    const afterRemoval = await connection.snapshot();
    assert.equal(afterRemoval.currentProjectId, opening.project.id);
    assert.ok(!afterRemoval.projects?.some((item) => item.id === otherProject.id));
    assert.equal(afterRemoval.tasks?.find((task) => task.id === running.id)?.project, "alpha");
    assert.equal((await taskDetail()).output, "项目后台工作完成");
    assert.equal((await call("select-project", projectId)).status, 400);
    assert.equal((await call("authorize-project", projectId)).status, 400);

    assert.equal((await call("stop", confirmation.confirmation)).status, 200);
    await until(async () => !await fs.stat(endpointFile).catch(() => null));
    const savedState = await openSuperagentState(path.dirname(endpointFile));
    assert.deepEqual(savedState.projects.map((item) => item.id), [opening.project.id]);
    const savedTask = savedState.tasks.find((task) => task.id === running.id);
    assert.ok(savedTask);
    assert.equal(savedState.projectForTask(savedTask)?.id, projectId);
    assert.equal(await fs.stat(path.join(moved, ".lab-agent", "sessions")).then((stat) => stat.isDirectory()), true);
    const restarted = launch(anotherDirectory, env, [], "superagent");
    restarted.child.stdin.end();
    assert.equal((await once(restarted.child, "close"))[0], 0, restarted.output());
    assert.match(restarted.output(), /接续成功/);
    const newConnection = await connectSuperagent(env);
    assert.equal((await newConnection.snapshot()).conversationId, afterRemoval.conversationId);
    const search = await newConnection.call<{ content: string }[]>({ action: "history-search", value: "接续成功" });
    assert.equal(search[0]?.content, "接续成功");
    const stopRestarted = await newConnection.call<{ confirmation: string }>({ action: "confirm-stop" });
    assert.equal(await newConnection.call({ action: "stop", value: stopRestarted.confirmation }), true);
    await until(async () => !await fs.stat(endpointFile).catch(() => null));
  } finally {
    steerGate.resolve();
    gate.resolve();
    mainGate.resolve();
    reportGate.resolve();
    if (first && first.exitCode === null && first.signalCode === null) first.kill();
    const endpoint = await readEndpoint().catch(() => null);
    if (endpoint) {
      const headers = { authorization: `Bearer ${endpoint.token}` };
      const url = `http://127.0.0.1:${endpoint.port}/call`;
      try {
        const prepared = await fetch(url, { method: "POST", headers, body: JSON.stringify({ action: "confirm-stop" }), signal: AbortSignal.timeout(800) });
        if (prepared.ok) {
          const { confirmation } = await prepared.json();
          await fetch(url, { method: "POST", headers, body: JSON.stringify({ action: "stop", value: confirmation }), signal: AbortSignal.timeout(800) });
        }
        await until(async () => !await fs.stat(endpointFile).catch(() => null));
      } catch {
        try { process.kill(endpoint.pid); } catch {}
      }
    }
    gateway.closeAllConnections();
    await new Promise<void>((resolve) => gateway.close(() => resolve()));
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 30 });
  }
  async function readEndpoint() {
    return JSON.parse(await fs.readFile(endpointFile, "utf8"));
  }
});

async function verifyTuiCommands(connection: SuperagentConnection, cwd: string, env: NodeJS.ProcessEnv, finishSteeredStep: () => void) {
  const initial = await connection.snapshot();
  const task = initial.tasks?.find((item) => item.title === "整理文件");
  assert.ok(task);
  const session = await createSession({ cwd, env, mode: "interactive" });
  let rawMode = false;
  let frame = "";
  const stdin = Object.assign(new PassThrough(), {
    isTTY: true,
    setRawMode(value: boolean) { rawMode = value; },
    ref() {},
    unref() {}
  }) as unknown as NodeJS.ReadStream;
  const stdout = Object.assign(new PassThrough(), { columns: 120, rows: 38 }) as unknown as NodeJS.WriteStream;
  stdout.setEncoding("utf8");
  stdout.on("data", (text: string) => { frame = text; });
  const actions: string[] = [];
  const terminalConnection = {
    ...connection,
    async call<T>(request: LocalCall, signal?: AbortSignal) {
      const result = await connection.call<T>(request, signal);
      actions.push(request.action);
      return result;
    }
  };
  const app = render(createElement(TuiApp, {
    cwd, env, session, initialTrusted: true, superagent: { connection: terminalConnection, initial, permissions: {} }
  }), { stdin, stdout, debug: true, patchConsole: false });
  const see = (text: string | RegExp) => until(() => typeof text === "string" ? frame.includes(text) : text.test(frame), String(text));
  const submit = async (command: string, expected: string | RegExp, action?: string) => {
    const actionIndex = actions.length;
    stdin.write(command);
    await see(command);
    stdin.write("\r");
    if (action) await until(() => actions.slice(actionIndex).includes(action), command).catch(() => {
      assert.fail(`未调用 ${action}。\n${frame}`);
    });
    await see(expected);
  };
  try {
    await until(() => rawMode);
    await submit("/model", "选择模型");
    await see("> mock-model ");
    stdin.write("\x1b[B");
    await see("> mock-model-2 ");
    stdin.write("\r");
    await see("主控模型已切换为 mock-model-2");
    assert.equal((await connection.snapshot()).model, "mock-model-2");
    await submit("/model use mock-model", /主控模型已切换为 mock-model(?!-2)/u);
    assert.equal((await connection.snapshot()).model, "mock-model");
    await submit("/model list", "主控模型 mock-model");
    await submit("/model use missing", "找不到模型「missing」");
    await submit("/status", "主控就绪 · 项目 1 · 在途任务 1");
    await submit(`/project "${cwd}"`, "alpha · " + cwd.slice(0, 30), "register");
    await submit("/projects", "alpha · " + cwd.slice(0, 30), "projects");
    await submit("/memory", "alpha · 共同记忆", "memory");
    await submit("/tasks", task.id, "tasks");
    await submit(`/task ${task.id}`, "command - /task " + task.id, "task");
    await submit("/cancel nonexistent-task", "没有匹配的活动任务", "cancel");
    await submit("/help", "切换帮助标签");
    await see(/\[入门\][^\n]*项目[^\n]*任务/u);
    stdin.write("\x1b");
    await until(() => !frame.includes("切换帮助标签"));
    await submit("/logs", "运行日志");
    stdin.write("\x1b");
    await until(() => !frame.includes("运行日志"));
    await submit("/queue", "没有排队提示");
    stdin.write("\x1b");
    await until(() => !frame.includes("没有排队提示"));
    await submit("先详细解释这个工作流", "正在详细解释");
    assert.doesNotMatch(frame, /队列>|\/guide/u);
    stdin.write("改成一句话就行");
    await see("改成一句话就行");
    stdin.write("\r");
    await see("收到补充，等当前步骤结束");
    await see(/[\u2800-\u28ff] 你 · 改成一句话就行/u);
    stdin.write("记得保留关键数字");
    await see("记得保留关键数字");
    stdin.write("\r");
    await see(/[\u2800-\u28ff] 你 · 记得保留关键数字/u);
    const visible = frame.split("\n");
    const replyRow = visible.findIndex((row) => row.includes("正在详细解释"));
    const firstGuideRow = visible.findIndex((row) => row.includes("你 · 改成一句话就行"));
    const secondGuideRow = visible.findIndex((row) => row.includes("你 · 记得保留关键数字"));
    assert.ok(replyRow >= 0 && replyRow < firstGuideRow && firstGuideRow < secondGuideRow, frame);
    const waiting = await connection.snapshot();
    assert.equal(waiting.pending?.prompt, "先详细解释这个工作流");
    assert.equal(waiting.pending?.steering, true);
    assert.deepEqual(waiting.pending?.guidance, ["改成一句话就行", "记得保留关键数字"]);
    assert.doesNotMatch(frame, /一句话就讲清/u);
    finishSteeredStep();
    await see("一句话就讲清。");
    const guided = await connection.snapshot();
    assert.equal(guided.pending, null);
    assert.ok(!guided.tasks?.some((item) => item.title === "不应派发"));
    assert.deepEqual(guided.conversation.filter((entry) => entry.role === "user" &&
      ["改成一句话就行", "记得保留关键数字"].includes(entry.content)).map(({ content }) => content),
    ["改成一句话就行", "记得保留关键数字"]);
    assert.doesNotMatch(frame, /[\u2800-\u28ff] 你 ·/u);
    assert.doesNotMatch(frame, /已排队|运行时错误/u);
    stdin.write("/exit");
    await see("/exit");
    stdin.write("\r");
    await app.waitUntilExit();
    assert.equal((await connection.snapshot()).stopping, false);
  } finally {
    app.unmount();
    stdin.destroy();
    stdout.destroy();
  }
}

function launch(cwd: string, env: NodeJS.ProcessEnv, args: string[] = [], command = "superagent") {
  const child = spawn(process.execPath, [cli, ...(command ? [command] : []), ...args], { cwd, env, windowsHide: true });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8");
    stream.on("data", (text) => { output += text; });
  }
  return { child, output: () => output };
}

async function until(check: () => boolean | Promise<boolean>, expected = "SuperAgent 后台状态") {
  const deadline = Date.now() + 10000;
  while (!await check()) {
    if (Date.now() >= deadline) throw new Error("等待超时 " + expected);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
