import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { trustWorkspace } from "../../src/permissions/workspace-trust.ts";
import { createSuperagent } from "../../src/superagent/controller.ts";
import { resolveDeliveryRoute } from "../../src/superagent/routing.ts";

test("SuperAgent automatically routes concurrent project tasks and keeps the main chat available", { timeout: 15000 }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-superagent-test-"));
  const directory = path.join(root, "superagent");
  const projectA = path.join(root, "alpha");
  const projectB = path.join(root, "beta");
  const projectC = path.join(root, "untrusted");
  const missingProject = path.join(root, "missing");
  const declaration = `"${missingProject}"，这里作为项目目录`;
  const openAndDescribe = `打开 ${missingProject} 并查看项目用途`;
  const followUp = "我换个目录";
  const requests = new Map<string, string[]>();
  const modelContexts = new Map<string, string>();
  const projectIds = new Map<string, string>();
  const gate = Promise.withResolvers<void>();
  const probeReport = [
    "## 验证结论",
    "已收到子智能体探针结果。",
    "",
    "## 检查记录",
    ...Array.from({ length: 12 }, (_, index) => `- 第 ${index + 1} 项验证记录，输出已进入项目分身会话。`),
    "",
    "最后一段：复核已完成。"
  ].join("\n");
  const server = http.createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    const toolNames = (body.tools ?? []).map((tool) => tool.function?.name);
    const prompt = [...body.messages].reverse().find((item) => item.role === "user")?.content;
    let message: Record<string, unknown> = { role: "assistant", content: "主控仍可对话" };
    let finish = "stop";
    if (toolNames.includes("dispatch_project_task")) {
      const toolResult = body.messages.at(-1);
      if (prompt === openAndDescribe && toolResult?.role === "tool") {
        const { error } = JSON.parse(toolResult.content);
        assert.equal(error, `找不到项目目录「${missingProject}」。`);
        message.content = "这个目录不存在，请提供正确的项目目录。";
      } else if (toolResult?.role === "tool") {
        message.content = toolResult.content;
      } else if (prompt === openAndDescribe) {
        finish = "tool_calls";
        message = { role: "assistant", content: null, tool_calls: [{
          id: "open-missing", type: "function", function: { name: "open_project", arguments: JSON.stringify({ cwd: missingProject }) }
        }] };
      } else if (prompt === followUp) {
        const declarationIndex = body.messages.findIndex((item) => item.role === "user" && item.content === declaration);
        const reply = body.messages[declarationIndex + 1];
        assert.ok(declarationIndex > 0);
        assert.equal(reply.role, "assistant");
        assert.match(reply.content, /找不到项目目录/);
      } else if (prompt === "执行日常检索和代码修改") {
        finish = "tool_calls";
        message = {
          role: "assistant", content: null,
          tool_calls: [
            dispatchTool("read", projectIds.get("alpha"), "ROUTINE_JOB", "routine"),
            dispatchTool("code", projectIds.get("beta"), "CODE_JOB", "code")
          ]
        };
      } else if (prompt === "执行未信任项目") {
        finish = "tool_calls";
        message = { role: "assistant", content: null, tool_calls: [dispatchTool("blocked", projectIds.get("untrusted"), "BLOCKED_JOB", "routine")] };
      } else if (prompt === "测试子智能体" || prompt === "检查漏跑子智能体") {
        finish = "tool_calls";
        const runChild = prompt === "测试子智能体";
        message = { role: "assistant", content: "这段派发前的文字不应出现在回执里。", tool_calls: [
          dispatchTool("verify", projectIds.get("alpha"), runChild ? "测试子智能体 TEST_WITH_CHILD" : "测试子智能体 TEST_WITHOUT_CHILD",
            "routine", runChild ? "验证子智能体" : "检查漏跑")
        ] };
      }
    } else if (JSON.stringify(prompt).includes("TEST_CHILD_PROBE")) {
      modelContexts.set("child", JSON.stringify(body.messages[0].content));
      if (body.messages.at(-1)?.role === "tool") message.content = "子智能体探针已运行。";
      else {
        finish = "tool_calls";
        message = { role: "assistant", content: null, tool_calls: [
          { id: "read-a", type: "function", function: { name: "read_file", arguments: '{"path":"project-report.md"}' } },
          { id: "list-a", type: "function", function: { name: "list_files", arguments: '{"path":"."}' } }
        ] };
      }
    } else if (JSON.stringify(prompt).includes("TEST_WITH_CHILD")) {
      modelContexts.set("high", JSON.stringify(body.messages[0].content));
      assert.ok(toolNames.includes("agent_run"));
      if (body.messages.at(-1)?.role === "tool") {
        message.content = probeReport;
      } else {
        finish = "tool_calls";
        message = { role: "assistant", content: null, tool_calls: [{
          id: "run-child", type: "function", function: {
            name: "agent_run", arguments: JSON.stringify({ profile: "explorer", title: "探针", query: "TEST_CHILD_PROBE", background: false })
          }
        }] };
      }
    } else if (JSON.stringify(prompt).includes("TEST_WITHOUT_CHILD")) {
      message.content = "未经验证的通过结论";
    } else {
      const job = JSON.stringify(prompt).includes("ROUTINE_JOB") ? "ROUTINE_JOB" : "CODE_JOB";
      requests.set(job, toolNames);
      modelContexts.set(job, JSON.stringify(body.messages[0].content));
      await gate.promise;
      message.content = job === "ROUTINE_JOB"
        ? "ROUTINE_JOB done\n\n" + "报告正文，".repeat(300) + "\n\n交付文件：\n- [项目报告](project-report.md)\n- [其他项目报告](../beta/other-report.md)"
        : job + " done";
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ id: "chatcmpl-test", model: body.model, choices: [{ finish_reason: finish, message }] }));
  });
  let controller: Awaited<ReturnType<typeof createSuperagent>> | undefined;
  try {
    await Promise.all([projectA, projectB, projectC].map((cwd) => fs.mkdir(cwd)));
    await Promise.all([
      fs.writeFile(path.join(projectA, "project-report.md"), "# Project report"),
      fs.writeFile(path.join(projectB, "other-report.md"), "# Other project report")
    ]);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const env = {
      LAB_AGENT_HOME: root,
      LAB_MODEL_GATEWAY_URL: `http://127.0.0.1:${address.port}/v1/chat/completions`,
      LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat",
      LAB_AGENT_MODEL: "mock-model",
      LAB_AGENT_NETWORK_MODE: "offline",
      LAB_AGENT_TRANSCRIPT_ENABLED: "true"
    };
    await trustWorkspace({ cwd: projectA, env });
    await trustWorkspace({ cwd: projectB, env });
    controller = await createSuperagent({ directory, env, notify() {} });
    for (const cwd of [projectA, projectB, projectC]) {
      const project = await controller.register(cwd);
      projectIds.set(project.name, project.id);
    }
    const rejected = await controller.chat("执行未信任项目");
    assert.match(rejected, /先用 \/project <目录> 开启并授权项目/);
    assert.equal(controller.listTasks().length, 0);
    await controller.selectProject(projectIds.get("alpha")!);
    const authorization = { onProject: () => assert.fail("Invalid paths must not trigger project authorization") };
    const directoryReply = await controller.chat(declaration, undefined, {}, authorization);
    assert.equal(directoryReply, `找不到项目目录「${missingProject}」。请核对路径，再把正确的目录发给我。`);
    const file = path.join(projectA, "project-report.md");
    assert.match(await controller.chat(`"${file}"，这里作为项目目录`, undefined, {}, authorization), /不是文件夹/);
    assert.match(await controller.chat(`"${path.join(file, "nested")}"，这里作为项目目录`, undefined, {}, authorization), /找不到项目目录/);
    assert.equal(await controller.chat(openAndDescribe, undefined, {}, authorization), "这个目录不存在，请提供正确的项目目录。");
    assert.equal(await controller.chat(followUp), "主控仍可对话");
    assert.equal(controller.currentProjectId, projectIds.get("alpha"));
    assert.equal(controller.projects.length, 3);
    assert.equal(controller.listTasks().length, 0);
    const added = await controller.manageMemory("add", "constraint 旧核验规则");
    const oldId = added.split(" ").at(-1)!;
    await controller.manageMemory("correct", oldId + " 使用已确认的新核验规则");
    assert.doesNotMatch(await controller.manageMemory("list", ""), /旧核验规则/);
    assert.match(await controller.manageMemory("history", ""), /旧核验规则/);
    await controller.chat("执行日常检索和代码修改");
    await until(() => requests.size === 2);
    assert.equal(requests.get("ROUTINE_JOB")?.includes("agent_run"), false);
    assert.equal(requests.get("CODE_JOB")?.includes("agent_run"), true);
    assert.match(modelContexts.get("ROUTINE_JOB") ?? "", /使用已确认的新核验规则/);
    assert.doesNotMatch(modelContexts.get("ROUTINE_JOB") ?? "", /旧核验规则/);
    assert.doesNotMatch(modelContexts.get("CODE_JOB") ?? "", /使用已确认的新核验规则/);
    assert.deepEqual(controller.listTasks().map(({ mode }) => mode).sort(), ["high", "quick"]);
    assert.equal(await controller.chat("你好"), "主控仍可对话");
    const stateFile = path.join(directory, "state.json");
    const recorded = JSON.parse(await fs.readFile(stateFile, "utf8"));
    assert.ok(recorded.tasks.every((task) => task.status === "running" && task.reason && task.sessionId));
    assert.doesNotMatch(JSON.stringify(recorded), /ROUTINE_JOB|CODE_JOB|gatewayUrl/);
    gate.resolve();
    await until(() => controller!.listTasks().every((task) => ["failed", "completed"].includes(task.status)));
    assert.ok(controller.listTasks().every((task) => task.status === "completed"));
    await controller.close();
    controller = await createSuperagent({ directory, env, readonly: true, notify() {} });
    assert.equal(controller.projects.length, 3);
    const task = controller.listTasks().find((item) => item.mode === "quick")!;
    assert.match(await controller.manageMemory("list", ""), /使用已确认的新核验规则/);
    assert.match(await controller.manageMemory("list", ""), /ROUTINE_JOB done/);
    assert.match(await controller.getResult(task) ?? "", /ROUTINE_JOB done[\s\S]*项目报告/);
    assert.deepEqual((await controller.getFiles(task)).map(({ relativePath, delivered }) => ({ relativePath, delivered })),
      [{ relativePath: "project-report.md", delivered: true }]);
    assert.deepEqual(await controller.listFileTaskParents(), [task.id]);
    assert.equal(resolveDeliveryRoute("public_content").mode, "high");

    assert.equal(await controller.chat("测试子智能体"), "已派发「验证子智能体」，有结果我会告诉你。");
    await until(() => controller!.conversation.some((message) => message.content.startsWith("「验证子智能体」已完成。")));
    const completion = controller.conversation.find((message) => message.content.startsWith("「验证子智能体」已完成。"));
    assert.equal(completion?.content, "「验证子智能体」已完成。\n\n子智能体验证通过，1 个子智能体已完成。\n\n" + probeReport);
    const probe = controller.listTasks().find((item) => item.title === "验证子智能体")!;
    assert.equal(probe.delivery, "subagent_test");
    assert.equal(probe.mode, "high");
    assert.deepEqual((await controller.getActivity(probe)).children?.map((child) => child.status), ["completed"]);
    const execution = await controller.getActivity(probe, true);
    assert.deepEqual(execution.operations?.map((op) => op.label), ["开始执行", "agent_run", "agent_run", "任务结束"]);
    assert.deepEqual(execution.children?.[0].operations?.map((op) => op.label), ["read_file", "list_files"]);
    assert.match(modelContexts.get("high") ?? "", /使用已确认的新核验规则/);
    assert.match(modelContexts.get("child") ?? "", /使用已确认的新核验规则/);

    await controller.chat("检查漏跑子智能体");
    await until(() => controller!.conversation.some((message) => message.content === "「检查漏跑」失败。\n\n分身未启动子智能体，测试未通过。"));
    assert.doesNotMatch(controller.conversation.at(-1)!.content, /未经验证的通过结论/);
    assert.equal(controller.listTasks().find((item) => item.title === "检查漏跑")?.status, "failed");
    await controller.close();
    controller = await createSuperagent({ directory, env, readonly: true, notify() {} });
    assert.deepEqual((await controller.getActivity(probe, true)).operations, execution.operations);
    assert.deepEqual(await controller.listChildTaskParents(), [probe.id]);
    const failedProbe = controller.listTasks().find((item) => item.title === "检查漏跑")!;
    assert.match(await controller.getResult(failedProbe) ?? "", /^分身未启动子智能体，测试未通过。/);

    // Model an older task whose retained operation log predates stored task results.
    const legacyRecord = path.join(directory, "project-records", task.projectId, "execution", task.id + ".json");
    const { operations: legacyOperations } = JSON.parse(await fs.readFile(legacyRecord, "utf8"));
    await fs.writeFile(legacyRecord, JSON.stringify({ operations: legacyOperations }));
    await fs.rename(projectA, path.join(root, "moved-alpha"));

    const archived = await controller.getActivity(probe, true);
    assert.equal(archived.archiveOnly, true);
    assert.deepEqual(archived.operations, execution.operations);
    assert.deepEqual(archived.children?.map(({ id, status, operations }) => ({ id, status, tools: operations?.map(({ label }) => label) })),
      [{ id: execution.children?.[0].id, status: "completed", tools: ["read_file", "list_files"] }]);
    assert.equal(archived.children?.[0].output, execution.children?.[0].output);
    assert.deepEqual(await controller.listChildTaskParents(), [probe.id]);
    assert.match(await controller.getResult(probe) ?? "", /子智能体验证通过/);
    assert.deepEqual((await controller.getActivity(task, true)).operations, legacyOperations);
    assert.match(await controller.getResult(task) ?? "", /ROUTINE_JOB done[\s\S]*项目报告/);
  } finally {
    gate.resolve();
    await controller?.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("three project clones can each run a child while other work queues", { timeout: 15000 }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-superagent-concurrency-"));
  const projects = ["alpha", "beta", "gamma", "delta"];
  const jobs = [
    { project: "alpha", name: "alpha-first" },
    { project: "alpha", name: "alpha-next" },
    { project: "beta", name: "beta" },
    { project: "gamma", name: "gamma" },
    { project: "delta", name: "delta" }
  ];
  const gates = new Map(jobs.map(({ name }) => [name, Promise.withResolvers<void>()]));
  const activeChildren = new Set<string>();
  const projectIds = new Map<string, string>();
  const server = http.createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    const tools = (body.tools ?? []).map((tool) => tool.function?.name);
    const prompt = JSON.stringify(body.messages.findLast((item) => item.role === "user")?.content);
    let message: Record<string, unknown> = { role: "assistant", content: "已完成验证。" };
    if (tools.includes("dispatch_project_task")) {
      message = { role: "assistant", content: null, tool_calls: jobs.map(({ project, name }) =>
        dispatchTool(name, projectIds.get(project), `CLONE_WORK:${name}`, "subagent_test", name)) };
    } else if (tools.includes("agent_run") && body.messages.at(-1)?.role !== "tool") {
      const name = /CLONE_WORK:([\w-]+)/u.exec(prompt)?.[1];
      message = { role: "assistant", content: null, tool_calls: [{ id: "run-child", type: "function", function: {
        name: "agent_run", arguments: JSON.stringify({ profile: "explorer", query: `CLONE_CHILD:${name}`, background: false })
      } }] };
    } else {
      const name = /CLONE_CHILD:([\w-]+)/u.exec(prompt)?.[1];
      const gate = name && gates.get(name);
      if (gate) {
        activeChildren.add(name);
        await gate.promise;
        activeChildren.delete(name);
      }
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ id: "chatcmpl-concurrency", choices: [{ finish_reason: message.tool_calls ? "tool_calls" : "stop", message }] }));
  });
  let controller: Awaited<ReturnType<typeof createSuperagent>> | undefined;
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const env = {
      LAB_AGENT_HOME: root,
      LAB_MODEL_GATEWAY_URL: `http://127.0.0.1:${address.port}/v1/chat/completions`,
      LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat",
      LAB_AGENT_MODEL: "mock-model",
      LAB_AGENT_NETWORK_MODE: "offline",
      LAB_AGENT_TRANSCRIPT_ENABLED: "true"
    };
    const agent = controller = await createSuperagent({ directory: path.join(root, "superagent"), env, notify() {} });
    for (const project of projects) {
      const cwd = path.join(root, project);
      await fs.mkdir(cwd);
      await trustWorkspace({ cwd, env });
      projectIds.set(project, (await agent.register(cwd)).id);
    }
    const status = (name: string) => agent.listTasks().find((task) => task.title === name)?.status;
    await agent.chat("并行验证各项目的子智能体");
    await until(() => activeChildren.size === 3);
    assert.deepEqual([...activeChildren].sort(), ["alpha-first", "beta", "gamma"]);
    assert.deepEqual(new Set(await agent.listChildTaskParents()),
      new Set(agent.listTasks().filter((task) => task.status === "running").map((task) => task.id)));
    assert.equal(status("delta"), "queued");
    assert.equal(status("alpha-next"), "queued");

    gates.get("beta")!.resolve();
    await until(() => activeChildren.has("delta"));
    assert.equal(status("beta"), "completed");
    assert.equal(status("alpha-next"), "queued");
    gates.get("alpha-first")!.resolve();
    await until(() => activeChildren.has("alpha-next"));
    assert.equal(status("alpha-first"), "completed");

    for (const gate of gates.values()) gate.resolve();
    await until(() => agent.activeTasks === 0);
    assert.equal(agent.listTasks().length, jobs.length);
    for (const task of agent.listTasks()) {
      assert.equal(task.status, "completed");
      assert.deepEqual((await agent.getActivity(task)).children?.map((child) => child.status), ["completed"]);
    }
  } finally {
    for (const gate of gates.values()) gate.resolve();
    await controller?.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(root, { recursive: true, force: true });
  }
});

function dispatchTool(id: string, projectId: string | undefined, objective: string, delivery: string, title?: string) {
  return { id, type: "function", function: { name: "dispatch_project_task", arguments: JSON.stringify({ projectId, objective, delivery, title }) } };
}

async function until(check: () => boolean) {
  const deadline = Date.now() + 5000;
  while (!check()) {
    if (Date.now() >= deadline) throw new Error("等待项目任务超时。");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
