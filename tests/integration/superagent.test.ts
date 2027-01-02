import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { trustWorkspace } from "../../src/permissions/workspace-trust.ts";
import { createSuperagent } from "../../src/superagent/controller.ts";
import { openControllerConversation } from "../../src/superagent/conversation.ts";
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
  const modes = new Map<string, string>();
  const projectIds = new Map<string, string>();
  const gate = Promise.withResolvers<void>();
  const routineConclusion = "ROUTINE_JOB done，发现 2 项待处理记录。";
  const codeAnswer = "已修复。原来的失败用例已通过。";
  const codeReport = codeAnswer + "\n\n## 核验明细（供回查）\n\n保留供查看的命令输出";
  const routineReport = [
    "证据原文，".repeat(300),
    "复核后确认剩余两条记录未处理。",
    "## 交付文件",
    "- [项目报告](project-report.md)",
    "- [其他项目报告](../beta/other-report.md)"
  ].join("\n\n");
  const longReport = "核验细节。".repeat(2500) + "最后确认三项需要复查。";
  const longTitle = "检查目前所有公开仓库的相关性以及仍然需要逐一复查的记录和后续处理方式";
  let chatAffinity: string | undefined;
  let controllerPrompt = "";
  let reportPrompt = "";
  let completionReports = 0;
  let longReportOffset = 0;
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
    if (body.messages[0].content.includes("现在是任务完成回执")) {
      reportPrompt = body.messages[0].content;
      const event = JSON.parse(prompt);
      assert.equal(event.event, "project_task_completed");
      assert.notEqual(request.headers["x-session-affinity"], chatAffinity);
      assert.equal(request.headers["x-session-affinity"], "report-" + event.taskId);
      assert.deepEqual(toolNames, []);
      assert.equal(body.messages.length, 2);
      assert.equal(event.partial, false);
      completionReports += 1;
      if (event.title === longTitle) {
        assert.equal(event.output, longReport);
        message.content = "有三项要再核对一下。";
      } else {
        assert.equal(event.output, routineReport);
        message.content = routineConclusion;
      }
    } else if (body.tool_choice === "none") {
      assert.ok(toolNames.includes("dispatch_task"));
      assert.equal(body.stream, true);
      const result = JSON.parse(body.messages.at(-2).content);
      message.content = result.error ?? `「${result.title}」可以开始了。编号 ${result.taskId}`;
    } else if (toolNames.includes("dispatch_task")) {
      controllerPrompt = body.messages[0].content;
      chatAffinity = String(request.headers["x-session-affinity"]);
      const toolResult = body.messages.at(-1);
      if (prompt === "快速检查的结论是什么" || prompt === "另一份长报告最后说了什么") {
        assert.ok(toolNames.includes("read_project_task_result"));
        const call = (name: string, input: Record<string, unknown>) => {
          finish = "tool_calls";
          message = { role: "assistant", content: null, tool_calls: [
            { id: name + "-" + body.messages.length, type: "function", function: { name, arguments: JSON.stringify(input) } }
          ] };
        };
        if (toolResult.role === "user") {
          assert.doesNotMatch(JSON.stringify(body.messages), /证据原文|核验细节/);
          call("list_project_tasks", {});
        } else if (toolResult.tool_call_id?.startsWith("list_project_tasks-")) {
          const tasks = JSON.parse(toolResult.content);
          const title = prompt === "快速检查的结论是什么" ? "日常检索" : longTitle;
          call("read_project_task_result", { taskId: tasks.find((task) => task.title === title).id });
        } else {
          const page = JSON.parse(toolResult.content);
          assert.equal(page.status, "completed");
          if (prompt === "快速检查的结论是什么") {
            assert.equal(page.nextOffset, null);
            assert.equal(page.output, routineReport);
            message.content = routineConclusion;
          } else {
            const end = longReportOffset + page.output.length;
            assert.ok(end > longReportOffset);
            assert.equal(page.output, longReport.slice(longReportOffset, end));
            assert.equal(page.nextOffset, end < longReport.length ? end : null);
            if (page.nextOffset === null) {
              assert.equal(end, longReport.length);
              assert.match(page.output, /最后确认三项需要复查/);
              message.content = "三项需要复查。";
            } else {
              longReportOffset = end;
              call("read_project_task_result", { taskId: page.taskId, offset: longReportOffset });
            }
          }
        }
      } else if (prompt === openAndDescribe && toolResult?.role === "tool") {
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
      } else if (prompt === "启动另一次快速检查") {
        finish = "tool_calls";
        message = { role: "assistant", content: null, tool_calls: [
          dispatchTool("long-report", projectIds.get("alpha"), "LONG_REPORT", "routine", longTitle)
        ] };
      } else if (prompt === "执行日常检索和代码修改") {
        finish = "tool_calls";
        message = {
          role: "assistant", content: null,
          tool_calls: [
            dispatchTool("read", projectIds.get("alpha"), "ROUTINE_JOB", "routine", "日常检索"),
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
    } else if (prompt === "LONG_REPORT") {
      message.content = longReport;
    } else {
      const job = JSON.stringify(prompt).includes("ROUTINE_JOB") ? "ROUTINE_JOB" : "CODE_JOB";
      requests.set(job, toolNames);
      modes.set(job, body.messages.find(item => String(item.content).startsWith("[Ant Code worker]"))?.content);
      modelContexts.set(job, JSON.stringify(body.messages[0].content));
      await gate.promise;
      message.content = job === "ROUTINE_JOB" ? routineReport : codeReport;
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
    assert.equal(directoryReply, `找不到项目目录「${missingProject}」。`);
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
    assert.deepEqual(requests.get("ROUTINE_JOB"), requests.get("CODE_JOB"));
    assert.match(modes.get("ROUTINE_JOB") ?? "", /mode=quick\nUnavailable tools: .*agent_run/);
    assert.match(modes.get("CODE_JOB") ?? "", /mode=solo\nUnavailable tools: .*agent_run/);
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
    await until(() => controller!.conversation.some((message) => message.content.includes(routineConclusion)));
    assert.equal(completionReports, 1);
    for (const prompt of [controllerPrompt, reportPrompt]) {
      assert.match(prompt, /直接说结论/);
      assert.match(prompt, /详细分析、清单、代码或原文就完整给出/);
    }
    assert.match(controllerPrompt, /只有用户要求、现有接口约定或已复现的问题才能增加限制/);
    assert.match(controllerPrompt, /已有明确回执就直接回答/);
    await controller.close();
    controller = await createSuperagent({ directory, env, readonly: true, notify() {} });
    assert.equal(controller.projects.length, 3);
    const task = controller.listTasks().find((item) => item.mode === "quick")!;
    const codeTask = controller.listTasks().find(item => item.mode === "high")!;
    assert.equal(controller.conversation.find(row => row.taskId === codeTask.id)?.content, codeAnswer);
    assert.equal(await controller.getResult(codeTask), codeReport);
    const routineLabel = `「${task.title}」已完成。`;
    assert.equal(controller.conversation.find((message) => message.timelineLabel === routineLabel)?.content, routineConclusion);
    await controller.selectProject(task.projectId);
    assert.equal(await controller.chat("快速检查的结论是什么"), routineConclusion);
    assert.match(await controller.manageMemory("list", ""), /使用已确认的新核验规则/);
    assert.match(await controller.manageMemory("list", ""), /证据原文/);
    assert.equal(await controller.getResult(task), routineReport);
    assert.deepEqual((await controller.getFiles(task)).map(({ relativePath, delivered }) => ({ relativePath, delivered })),
      [{ relativePath: "project-report.md", delivered: true }]);
    assert.deepEqual(await controller.listFileTaskParents(), [task.id]);
    assert.equal(resolveDeliveryRoute("public_content").mode, "high");

    assert.match(await controller.chat("启动另一次快速检查"), new RegExp(longTitle));
    const secondTask = controller.listTasks().find((item) => item.title === longTitle)!;
    await until(() => controller!.conversation.some((message) =>
      message.timelineLabel === `「${longTitle}」已完成。` && message.content === "有三项要再核对一下。"));
    assert.equal(completionReports, 2);
    assert.equal(await controller.getResult(secondTask), longReport);
    assert.equal(await controller.chat("另一份长报告最后说了什么"), "三项需要复查。");
    assert.ok(controller.conversation.every(({ content }) => !content.includes("核验细节")));

    const probeReply = await controller.chat("测试子智能体");
    assert.match(probeReply, /^「验证子智能体」已交给项目默认克隆体处理。/u);
    await until(() => controller!.conversation.some((message) => message.content.startsWith("「验证子智能体」已完成。")));
    const completion = controller.conversation.find((message) => message.content.startsWith("「验证子智能体」已完成。"));
    assert.equal(completion?.content, "「验证子智能体」已完成。\n\n子智能体验证通过，1 个子智能体已完成。\n\n" + probeReport);
    const probe = controller.listTasks().find((item) => item.title === "验证子智能体")!;
    assert.ok(probeReply.includes(probe.id));
    assert.equal(probe.delivery, "subagent_test");
    assert.equal(probe.mode, "high");
    assert.deepEqual((await controller.getActivity(probe)).children?.map((child) => child.status), ["completed"]);
    const execution = await controller.getActivity(probe, true);
    assert.deepEqual(execution.operations?.map((op) => op.label), ["开始执行", "agent_run", "agent_run", "任务结束"]);
    assert.deepEqual(execution.children?.[0].operations?.map((op) => op.label), ["read_file", "list_files"]);
    assert.match(modelContexts.get("high") ?? "", /使用已确认的新核验规则/);
    assert.match(modelContexts.get("child") ?? "", /使用已确认的新核验规则/);

    await controller.chat("检查漏跑子智能体");
    await until(() => controller!.conversation.some((message) => message.content === "「检查漏跑」失败。\n\n克隆体未启动子智能体，测试未通过。"));
    assert.doesNotMatch(controller.conversation.at(-1)!.content, /未经验证的通过结论/);
    assert.equal(controller.listTasks().find((item) => item.title === "检查漏跑")?.status, "failed");
    await controller.close();
    controller = await createSuperagent({ directory, env, readonly: true, notify() {} });
    assert.deepEqual((await controller.getActivity(probe, true)).operations, execution.operations);
    assert.deepEqual(await controller.listChildTaskParents(), [probe.id]);
    const failedProbe = controller.listTasks().find((item) => item.title === "检查漏跑")!;
    assert.match(await controller.getResult(failedProbe) ?? "", /^克隆体未启动子智能体，测试未通过。/);

    const routineOperations = (await controller.getActivity(task, true)).operations;
    await fs.rename(projectA, path.join(root, "moved-alpha"));

    const archived = await controller.getActivity(probe, true);
    assert.equal(archived.archiveOnly, true);
    assert.deepEqual(archived.operations, execution.operations);
    assert.deepEqual(archived.children?.map(({ id, status, operations }) => ({ id, status, tools: operations?.map(({ label }) => label) })),
      [{ id: execution.children?.[0].id, status: "completed", tools: ["read_file", "list_files"] }]);
    assert.equal(archived.children?.[0].output, execution.children?.[0].output);
    assert.deepEqual(await controller.listChildTaskParents(), [probe.id]);
    assert.match(await controller.getResult(probe) ?? "", /子智能体验证通过/);
    assert.deepEqual((await controller.getActivity(task, true)).operations, routineOperations);
    assert.equal(await controller.getResult(task), routineReport);

    // Simulate a legacy installation that only retained the full report in main chat.
    await controller.close();
    const legacyRecord = path.join(directory, "project-records", task.projectId, "execution", task.id + ".json");
    await fs.writeFile(legacyRecord, JSON.stringify({ operations: routineOperations }));
    const history = await openControllerConversation(directory, { enabled: true }, env);
    await history.append({ role: "assistant", projectId: task.projectId, timelineLabel: routineLabel,
      content: routineLabel + "\n\n" + routineReport });
    controller = await createSuperagent({ directory, env, readonly: true, notify() {} });
    assert.equal(await controller.getResult(task), routineReport);
  } finally {
    gate.resolve();
    await controller?.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("SuperAgent retries a false dispatch claim and shows a receipt only for a created task", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-superagent-receipt-"));
  const attempts = new Map<string, number>();
  const missed = "看看项目线上有什么新的 issue";
  const copied = "检查项目依赖";
  const recovered = "查看最新 issue 的处理进度";
  const wrongId = "整理变更并说明";
  const replyFailure = "核对已关闭的 issue";
  const quote = "「已派发」这句话有什么含义？";
  const fakeReceipt = "已派发「查看线上最新 issue」，有结果我会告诉你。";
  const fakeId = "11111111-2222-4333-8444-555555555555";
  let projectId = "";
  const server = http.createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    assert.ok(!raw.includes(fakeId), "rejected model receipts must not be replayed as history");
    const retry = body.messages.at(-1)?.content?.includes?.("本轮没有创建任务");
    const prompt = body.messages.at(retry || body.tool_choice === "none" ? -2 : -1)?.content;
    if (body.tool_choice === "none") {
      assert.ok(body.tools.length);
      assert.equal(body.stream, true);
      const receipt = JSON.parse(prompt);
      assert.equal(receipt.status, "starting");
      if (receipt.title === replyFailure) {
        response.writeHead(400, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: { message: "fixture receipt reply rejected" } }));
        return;
      }
      response.writeHead(200, { "content-type": "text/event-stream" });
      for (const content of ["已派发这次核对。", `编号 ${receipt.title === wrongId ? fakeId : receipt.taskId}`]) {
        response.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content } }] })}\n\n`);
      }
      response.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
      response.end("data: [DONE]\n\n");
      return;
    }
    if (body.tools?.some((tool) => tool.function?.name === "dispatch_task")) {
      const count = (attempts.get(prompt) ?? 0) + 1;
      attempts.set(prompt, count);
      if (prompt === replyFailure || prompt === wrongId || (prompt === recovered && retry)) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ choices: [{ finish_reason: "tool_calls", message: {
          role: "assistant", content: null, tool_calls: [dispatchTool("retry", projectId, prompt, "routine", prompt === recovered ? "核对 issue" : prompt)]
        } }] }));
        return;
      }
      response.writeHead(200, { "content-type": "text/event-stream" });
      const parts = prompt === quote ? ["「已派发」是任务创建成功的回执。"]
        : prompt === copied || prompt === recovered
          ? ["先检查依赖。\n", "「检查依赖」已", "交给", "通用克隆体处理。", " · 任务 ", fakeId]
        : count === 1 ? ["已", "派发", "「查看线上最新 issue」，有结果我会告诉你。"]
          : ["我的影分身已经", "去做「查看线上最新 issue」了。"];
      for (const content of parts) {
        response.write("data: " + JSON.stringify({ choices: [{ index: 0, delta: { content } }] }) + "\n\n");
      }
      response.write("data: " + JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }) + "\n\n");
      response.end("data: [DONE]\n\n");
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: "核对完成。" } }] }));
  });
  let controller: Awaited<ReturnType<typeof createSuperagent>> | undefined;
  try {
    const cwd = path.join(root, "project");
    await fs.mkdir(cwd);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const env = {
      LAB_AGENT_HOME: root,
      LAB_MODEL_GATEWAY_URL: "http://127.0.0.1:" + address.port + "/v1/chat/completions",
      LAB_MODEL_GATEWAY_PROTOCOL: "openai-chat",
      LAB_AGENT_MODEL: "mock-model",
      LAB_AGENT_NETWORK_MODE: "offline",
      LAB_AGENT_TRANSCRIPT_ENABLED: "true"
    };
    await trustWorkspace({ cwd, env });
    controller = await createSuperagent({ directory: path.join(root, "superagent"), env, notify() {} });
    projectId = (await controller.register(cwd)).id;

    const drafts: string[] = [];
    assert.equal(await controller.chat(missed, undefined, {}, { onText: (text) => drafts.push(text) }), "本轮未创建任务。");
    assert.equal(attempts.get(missed), 2);
    assert.ok(drafts.length > 0);
    assert.ok(drafts.every((text) => !/已派发|已经去做/.test(text)));
    assert.equal(controller.listTasks().length, 0);
    assert.ok(controller.conversation.every(({ content }) => content !== fakeReceipt));

    const copiedDrafts: string[] = [];
    assert.equal(await controller.chat(copied, undefined, {}, { onText: text => copiedDrafts.push(text) }), "本轮未创建任务。");
    assert.equal(attempts.get(copied), 2);
    assert.ok(copiedDrafts.every(text => !text.includes("已交给") && !text.includes(fakeId)));
    assert.equal(controller.listTasks().length, 0);
    assert.equal(controller.conversation.at(-1)?.timelineLabel, undefined);

    const validDrafts: string[] = [];
    const reply = await controller.chat(recovered, undefined, {}, { onText: (text) => validDrafts.push(text) });
    assert.equal(attempts.get(recovered), 2);
    const [task] = controller.listTasks();
    assert.equal(controller.listTasks().length, 1);
    assert.equal(reply, `已派发这次核对。编号 ${task.id}`);
    assert.ok(validDrafts.includes("已派发这次核对。"));
    assert.equal(controller.conversation.find(({ content }) => content === reply)?.timelineLabel, "派发 「核对 issue」");
    assert.equal(await controller.chat(quote), "「已派发」是任务创建成功的回执。");
    assert.equal(attempts.get(quote), 1);
    assert.equal(controller.listTasks().length, 1);

    // Each fixture expects a free slot in the same project. Wait for the preceding task report.
    await until(() => controller!.conversation.some(row => row.taskId === task.id));
    const wrongDrafts: string[] = [];
    const repaired = await controller.chat(wrongId, undefined, {}, { onText: text => wrongDrafts.push(text) });
    const actual = controller.listTasks().filter(item => item.title === wrongId);
    assert.equal(attempts.get(wrongId), 1);
    assert.equal(actual.length, 1);
    assert.ok(repaired.includes(actual[0].id));
    assert.ok(wrongDrafts.every(text => !text.includes(fakeId)));
    assert.ok(controller.conversation.every(row => !row.content.includes(fakeId)));

    await until(() => controller!.conversation.some(row => row.taskId === actual[0].id));
    const fallback = await controller.chat(replyFailure);
    const affected = controller.listTasks().filter(({ title }) => title === replyFailure);
    assert.equal(attempts.get(replyFailure), 1);
    assert.equal(affected.length, 1);
    assert.match(fallback, /主控没能生成本轮回复/);
    assert.ok(fallback.includes(affected[0].id));
  } finally {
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
    if (tools.includes("dispatch_task")) {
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

test("a quick SuperAgent task with a text model inspects a local image through the configured vision model", () =>
  testQuickImageTool("vision-text-proxy"));

test("a quick SuperAgent task with an image-capable model inspects a local image in its own continuation", () =>
  testQuickImageTool("multimodal-model"));

async function testQuickImageTool(currentModel: string) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-superagent-image-"));
  const cwd = path.join(root, "image project");
  const imagePath = path.join(cwd, "screen.png");
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const objective = `查看「${imagePath}」，提取屏幕文字。`;
  const analysis = "截图上显示待核验。";
  const imageUrl = "data:image/png;base64," + png;
  const useCurrentModel = currentModel === "multimodal-model";
  let projectId: string | undefined;
  let controller: Awaited<ReturnType<typeof createSuperagent>> | undefined;
  const requests: Array<{ model: string; tools: string[]; messages: Array<Record<string, unknown>> }> = [];
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const tools = (body.tools ?? []).map((tool) => tool.function.name);
    const last = body.messages.at(-1);
    requests.push({ model: body.model, tools, messages: body.messages });
    let message: Record<string, unknown> = { role: "assistant", content: analysis };
    if (body.messages[0].content.includes("本轮操作已告一段落")) {
      assert.deepEqual(tools, []);
      assert.equal(JSON.parse(String(last?.content)).status, "starting");
      message.content = "我已经安排查看截图。";
    } else if (tools.includes("dispatch_task") && last?.role === "user") {
      message = { role: "assistant", content: null, tool_calls: [dispatchTool("image-task", projectId, objective, "routine", "查看截图")] };
    } else if (tools.includes("read_image") && JSON.stringify(last).includes(imageUrl)) {
      message = { role: "assistant", content: analysis, tool_calls: [{ id: "files", type: "function", function: {
        name: "list_files", arguments: "{}"
      } }] };
    } else if (tools.includes("read_image") && last?.role === "user") {
      message = { role: "assistant", content: null, tool_calls: [{ id: "image-read", type: "function", function: {
        name: "read_image", arguments: JSON.stringify({ path: imagePath, question: "提取屏幕文字" })
      } }] };
    }
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ id: "image-test", choices: [{ finish_reason: message.tool_calls ? "tool_calls" : "stop", message }] }));
  });
  try {
    await fs.mkdir(cwd);
    await fs.writeFile(imagePath, Buffer.from(png, "base64"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    await fs.writeFile(path.join(root, "settings.json"), JSON.stringify({
      settingsVersion: 2,
      namespaces: {
        "model-providers": { providers: { local: {
          displayName: "Local image test",
          transport: { protocol: "openai-chat", baseURL: `http://127.0.0.1:${address.port}/v1/chat/completions` },
          auth: { mode: "none" },
          models: [
            { id: "vision-text-proxy", inputModalities: ["text"] },
            { id: "multimodal-model", inputModalities: ["text", "image"] },
            { id: "vision-model", inputModalities: ["text", "image"] }
          ],
          agents: { vision: { enabled: true, model: "vision-model", autoUseWhenMainModelTextOnly: false } }
        } } },
        "default-model": { selection: { provider: "local", model: currentModel } }
      }
    }));
    const env = {
      LAB_AGENT_HOME: root, LAB_AGENT_NETWORK_MODE: "offline", LAB_AGENT_TRANSCRIPT_ENABLED: "true"
    };
    await trustWorkspace({ cwd, env });
    const agent = controller = await createSuperagent({ directory: path.join(root, "superagent"), env, notify() {} });
    projectId = (await agent.register(cwd)).id;

    assert.match(await agent.chat(objective), /「查看截图」已交给分身处理。 · 任务/);
    await until(() => agent.conversation.some(({ content }) => content.includes(analysis)));
    const task = agent.listTasks()[0];
    assert.equal(task.mode, "quick");
    assert.deepEqual(await agent.listChildTaskParents(), []);
    const visionCalls = requests.filter(({ model }) => model === "vision-model");
    const executor = requests.filter(({ tools }) => tools.includes("read_image"));
    assert.ok(executor.every(({ messages, model }) => model === currentModel &&
      messages.some(m => /mode=quick\nUnavailable tools: .*agent_run/.test(String(m.content)))));
    assert.equal(visionCalls.length, useCurrentModel ? 0 : 1);
    assert.equal(executor.length, useCurrentModel ? 3 : 2);
    if (useCurrentModel) {
      const messages = executor[1].messages;
      assert.equal(messages.at(-2)?.role, "tool");
      assert.equal(messages.at(-2)?.tool_call_id, "image-read");
      assert.equal(messages.at(-1)?.role, "user");
      assert.ok(JSON.stringify(messages.at(-1)).includes("提取屏幕文字"));
      assert.ok(JSON.stringify(messages.at(-1)).includes(imageUrl));
      assert.equal(executor[2].messages.at(-1)?.tool_call_id, "files");
      assert.ok(requests.filter((request) => request !== executor[1]).every(({ messages }) => !JSON.stringify(messages).includes(png)));
    } else {
      assert.deepEqual(visionCalls[0].tools, []);
      assert.ok(JSON.stringify(visionCalls[0].messages).includes(imageUrl));
      assert.ok(JSON.stringify(visionCalls[0].messages).includes("提取屏幕文字"));
      assert.ok(executor[1].messages.some(({ role, content }) => role === "tool" && String(content).includes(analysis)));
      assert.ok(requests.filter((request) => request !== visionCalls[0]).every(({ messages }) => !JSON.stringify(messages).includes(png)));
    }
    const storedSession = await fs.readFile(path.join(cwd, ".lab-agent", "sessions", `${task.sessionId}.json`), "utf8");
    assert.ok(storedSession.includes("read_image"));
    assert.ok(!storedSession.includes(png));
    assert.ok(agent.conversation.every(({ content }) => !content.includes(png)));
  } finally {
    await controller?.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(root, { recursive: true, force: true });
  }
}

function dispatchTool(id: string, projectId: string | undefined, objective: string, delivery: string, title?: string) {
  return { id, type: "function", function: { name: "dispatch_task", arguments: JSON.stringify({ projectId, objective, delivery, title, needsReply: id === "retry" }) } };
}

async function until(check: () => boolean) {
  const deadline = Date.now() + 5000;
  while (!check()) {
    if (Date.now() >= deadline) throw new Error("等待项目任务超时。");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
