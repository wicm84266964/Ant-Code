import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { fileURLToPath } from "node:url";
import { PassThrough, Writable } from "node:stream";
import test, { type TestContext } from "node:test";
import { stripVTControlCharacters } from "node:util";
import { queryObjects } from "node:v8";
import React from "react";
import { render } from "ink";
import chalk from "chalk";
import { dispatchTimelineLabel } from "../../src/superagent/controller.ts";
import { TuiApp } from "../../src/cli/tui/app.ts";
import { useSuperagentState } from "../../src/cli/tui/superagent.ts";
import { createSession } from "../../src/core/session.ts";
import { displayWidth } from "../../src/cli/tui/input-editor.ts";
import type { CloneSummary, LocalCall, LocalSnapshot } from "../../src/superagent/local-protocol.ts";
import type { ProjectRegistration } from "../../src/superagent/state.ts";

const session = await createSession({
  cwd: fileURLToPath(new URL("../fixtures/", import.meta.url)), env: {},
  mode: "interactive", hooksTrusted: false
});

test("mixed dispatch includes every receipt status", () => {
  const task = { taskId: "1", title: "核对", project: "样本", mode: "quick", reason: "" };
  assert.equal(dispatchTimelineLabel([{ ...task, status: "starting" }, { ...task, status: "queued" },
    { ...task, status: "confirmation_required" }]), "批量派发 · 已启动 1 · 排队 1 · 待确认 1");
});

test("idle polling releases identical snapshots and still accepts changes at the same chat revision", async () => {
  const state: LocalSnapshot = {
    conversationId: "main", chatRevision: 4, historyBefore: 1,
    conversation: [{ id: 2, role: "assistant", content: "近期消息" }],
    pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false
  };
  class PollResult {}
  const sample = () => Object.assign(new PollResult(), structuredClone(state));
  const history = Promise.withResolvers<void>();
  let polls = 0;
  const connection = {
    pid: 1,
    async snapshot() { polls++; return sample(); },
    async call<T>(request: LocalCall) {
      assert.equal(request.action, "history-page");
      await history.promise;
      return { conversationId: "main", messages: [{ id: 1, role: "user", content: "历史消息" }], before: null } as T;
    }
  };
  const options = { connection, initial: sample(), permissions: {} };
  let controller: ReturnType<typeof useSuperagentState>;
  // Mount the controller without a UI heartbeat, just like a terminal in silent mode.
  function IdleController() {
    controller = useSuperagentState(options, process.cwd(), undefined, () => {}, () => {},
      { offset: { current: 0 }, setOffset() {} });
    return null;
  }
  const stdout = Object.assign(new PassThrough(), { columns: 120, rows: 24 });
  const app = render(React.createElement(IdleController), { stdout, stderr: stdout, debug: true, patchConsole: false });
  try {
    await until(() => polls >= 64);
    // V8 collects garbage before counting. Only the initial and an in-flight result may remain.
    const retained = queryObjects(PollResult, { format: "count" });
    assert.ok(retained <= 2, `retained ${retained} snapshots after ${polls} identical polls`);
    state.pendingApprovals = 1;
    await until(() => controller?.snapshot.pendingApprovals === 1);

    const loading = controller!.loadOlder();
    state.chatRevision = 5;
    state.conversation.push({ id: 3, role: "assistant", content: "新消息" });
    await until(() => controller?.snapshot.chatRevision === 5);
    history.resolve();
    await loading;
    await until(() => controller?.transcriptSnapshot?.conversation[0]?.id === 1);
    state.chatRevision = 4;
    state.conversation = [{ id: 99, role: "assistant", content: "过期回复" }];
    const before = polls;
    await until(() => polls >= before + 3);
    assert.equal(controller!.snapshot.chatRevision, 5);
    assert.deepEqual(controller!.transcriptSnapshot!.conversation.map(({ id }) => id), [1, 2, 3]);
  } finally {
    history.resolve();
    app.unmount();
  }
});

test("footer distinguishes dispatch receipts, waiting and errors, including recovery", async (t) => {
  enableTestColor(t, 3);
  const state: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false };
  const terminal = renderController(state, async (call) => {
    if (call.action !== "chat") return;
    if (call.value === "失败") throw new Error("派发请求失败");
    state.conversation.push({ role: "user", content: call.value! },
      { role: "assistant", content: "收到", timelineLabel: call.value });
    return "收到";
  });
  try {
    const green = "38;2;120;216;139";
    const yellow = "38;2;246;200;111";
    await until(() => terminal.frame.includes("主控就绪") && terminal.styled("● ", green));
    for (const [label, color] of [["派发 数据整理", green], ["「核对」已排队", yellow],
      ["「汇总」待确认并发", yellow], ["失败", "38;2;255;133;133"], ["派发 重试", green]]) {
      terminal.stdin.write(label);
      await until(() => terminal.frame.includes(label));
      terminal.stdin.write("\r");
      await until(() => terminal.frame.trimEnd().split("\n").at(-1)!.includes(label) && terminal.styled("● ", color));
    }
    state.pendingApprovals = 1;
    await until(() => terminal.frame.includes("等待审批") && terminal.styled("● ", yellow));
    state.pendingApprovals = 0;
    state.stopping = true;
    await until(() => terminal.frame.includes("后台正在关闭") && terminal.styled("● ", yellow));
    state.stopping = false;
    await until(() => terminal.frame.includes("主控就绪"));
    terminal.setDisconnected(true);
    await until(() => terminal.frame.includes("后台连接已断开") && terminal.styled("● ", "38;2;255;133;133"));
    terminal.setDisconnected(false);
    await until(() => !terminal.frame.includes("后台连接已断开") && terminal.styled("● ", green));
  } finally { terminal.app.unmount(); }
});

test("the footer shows manual and automatic compaction until the service resumes", async () => {
  const state: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 0,
    projectCount: 0, stopping: false, controllerUsage: { contextTokens: 32000 } };
  const done = Promise.withResolvers<void>();
  const terminal = renderController(state, async call => {
    if (call.action !== "compact") return;
    state.controllerUsage = { contextTokens: 32000, compacting: true };
    await done.promise;
    state.controllerUsage = { contextTokens: 32000, compaction: "模型摘要" };
    return "已保留原始历史";
  });
  try {
    terminal.stdin.write("/compact 保留决定\r");
    await until(() => terminal.frame.includes("主控压缩中"));
    assert.doesNotMatch(terminal.frame, /主控就绪/);
    terminal.stdin.write("/status\r");
    await until(() => terminal.frame.includes("主控压缩中 · 项目 0"));
    done.resolve();
    await until(() => terminal.frame.includes("主控就绪 · 模型摘要") && terminal.frame.includes("已保留原始历史"));
    state.pending = { id: "chat", prompt: "继续" };
    state.controllerUsage = { contextTokens: 32000, compacting: true };
    const footer = () => terminal.frame.trimEnd().split("\n").at(-1)!;
    await until(() => footer().includes("主控压缩中"));
    assert.doesNotMatch(footer(), /模型摘要|主控回复中/);
    state.controllerUsage = { contextTokens: 32000, requesting: true };
    await until(() => footer().includes("主控回复中"));
  } finally { done.resolve(); terminal.app.unmount(); }
});

test("refresh opens the updated channel at the first new model without switching on its own", async () => {
  const first = { id: "first", label: "甲渠道" };
  const second = { id: "second", label: "乙渠道" };
  const state: LocalSnapshot = { model: "original", modelProviderId: first.id, conversation: [],
    pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false };
  const done = Promise.withResolvers<void>();
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async call => {
    calls.push(call);
    if (call.action === "refresh-models") {
      await done.promise;
      return { providerId: first.id, addedIds: ["fresh"], message: "已刷新「甲渠道」，新增 1 个模型。" };
    }
    if (call.action === "models") return {
      current: "original", currentProvider: first,
      models: [{ id: "original", provider: first }, ...Array.from({ length: 15 }, (_, i) => ({ id: "old" + i, provider: first })),
        { id: "fresh", provider: first }, { id: "fresh", provider: second }]
    };
    if (call.action === "select-provider-model") return call.value;
  });
  try {
    terminal.resize(60, 18);
    terminal.stdin.write("/model refresh\r");
    await until(() => terminal.frame.includes("正在刷新当前渠道的模型"));
    done.resolve();
    await until(() => terminal.frame.includes("> 甲渠道 · fresh · 新增"));
    assert.match(terminal.frame, /←→ 渠道  ↑↓ 模型/);
    assert.doesNotMatch(terminal.frame, /乙渠道 · fresh · 新增/);
    assert.deepEqual(calls, [{ action: "refresh-models", value: "picker", permissions: {} }, { action: "models" }]);
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("主控模型已切换为 fresh · first"));
    assert.deepEqual(calls.at(-1), { action: "select-provider-model", id: "first", value: "fresh" });
  } finally { done.resolve(); terminal.app.unmount(); }
});

test("refresh leaves a new draft intact while the channel responds", async () => {
  const done = Promise.withResolvers<void>();
  const terminal = renderController(undefined, async call => {
    if (call.action !== "refresh-models") return;
    await done.promise;
    return { providerId: "first", addedIds: [], message: "已刷新「甲渠道」，新增 0 个模型。" };
  });
  try {
    terminal.stdin.write("/model refresh\r");
    await until(() => terminal.frame.includes("正在刷新当前渠道的模型"));
    terminal.stdin.write("新的问题");
    await until(() => terminal.frame.includes("> 新的问题"));
    done.resolve();
    await until(() => terminal.frame.includes("已刷新「甲渠道」"));
    assert.match(terminal.frame, /> 新的问题/);
    assert.doesNotMatch(terminal.frame, /选择模型|正在刷新|读取失败/);
  } finally { done.resolve(); terminal.app.unmount(); }
});

test("the model picker jumps channels and submits the channel of a shared model", async () => {
  const first = { id: "first", label: "第一渠道" };
  const second = { id: "second", label: "第二渠道" };
  const model = { id: "shared/model", label: "shared/model", description: "", thinking: false, contextTokens: null };
  const calls: LocalCall[] = [];
  const state: LocalSnapshot = {
    model: model.id, modelProviderId: first.id, conversation: [],
    pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false
  };
  const terminal = renderController(state, async (call) => {
    calls.push(call);
    if (call.action === "models") return {
      current: model.id, currentProvider: first,
      models: [{ ...model, provider: first }, { ...model, id: "first-only", provider: first }, { ...model, provider: second }]
    };
    if (call.action === "select-provider-model") return model.id;
  });
  try {
    terminal.resize(60, 20);
    terminal.stdin.write("/model");
    await until(() => terminal.frame.includes("/model default 查看后台下次启动时的默认模型"));
    assert.match(terminal.frame, /\/model role 为分身、汇报、对话压缩和克隆体分别选模型/);
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("> 第一渠道 · shared/model"));
    terminal.stdin.write("\x1b[C");
    await until(() => terminal.frame.includes("> 第二渠道 · shared/model"));
    assert.match(terminal.frame, /\* 第一渠道 · shared\/model/u);
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("主控模型已切换为 shared/model · second"));
    assert.deepEqual(calls, [{ action: "models" }, { action: "select-provider-model", id: "second", value: model.id }]);
  } finally {
    terminal.app.unmount();
  }
});

test("model slash menu navigates each action, scrolls on a short screen and leaves the model name editable", async () => {
  const calls: LocalCall[] = [];
  const terminal = renderController(undefined, async (call) => {
    calls.push(call);
    if (call.action === "startup") return call.value ? "已设为默认" : "下次启动使用模型 A";
    if (call.action === "models") return { current: "example", models: [{ id: "example", label: "example" }] };
    if (call.action === "refresh-models") return "已刷新模型目录";
    if (call.action === "select-model") return call.value;
  });
  const select = async (key: string, label: string) => {
    terminal.stdin.write(key);
    await until(() => terminal.frame.includes("> /model " + label));
  };
  const down = "\x1b[B", up = "\x1b[A";
  try {
    terminal.resize(60, 18);
    await select("/model", "- 选择当前主控模型");
    await select(down, "default 查看");
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("下次启动使用模型 A"));
    assert.equal(calls[0].action, "startup");
    assert.equal(calls[0].value, "");

    await select("/model", "- 选择当前主控模型");
    await select(up, "use <模型名>");
    assert.match(terminal.frame, /Enter 填写模型名/);
    await select(up, "refresh 刷新");
    await select(up, "list 列出");
    await select(up, "default current 将当前");
    assert.equal(calls.length, 1);
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("已设为默认"));
    assert.equal(calls[1].action, "startup");
    assert.equal(calls[1].value, "current");

    await select("/model", "- 选择当前主控模型");
    await select(up, "use <模型名>");
    terminal.stdin.write("\r");
    await until(() => !terminal.frame.includes("斜杠命令") && terminal.frame.includes("> /model use "));
    assert.equal(calls.length, 2);
    terminal.stdin.write("example");
    await until(() => terminal.frame.includes("> /model use example"));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("主控模型已切换为 example"));
    assert.deepEqual(calls[2], { action: "select-model", value: "example" });

    await select("/model r", "role 为分身");
    await select(down, "refresh 刷新");
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("> example"));
    assert.equal(calls[3].action, "refresh-models");
    terminal.stdin.write("\x1b");
    await until(() => terminal.frame.includes("已刷新模型目录") && !terminal.frame.includes("选择模型"));
    await select("/model", "- 选择当前主控模型");
    await select(up, "use <模型名>");
    await select(" list", "list 列出");
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("主控模型 example"));
    assert.deepEqual(calls.slice(4), [{ action: "models" }, { action: "models" }]);
  } finally {
    terminal.app.unmount();
  }
});

test("model role form resolves typed names by channel and saves only the chosen purpose and effort", async () => {
  const calls: LocalCall[] = [];
  const terminal = renderController(undefined, async (call) => {
    calls.push(call);
    if (call.action === "models") return {
      current: "main", roleModels: { worker: { model: "shared", provider: "first", effort: "low" } },
      models: [
        { id: "shared", provider: { id: "first", label: "第一渠道" }, effortLevels: ["low"] },
        { id: "shared", provider: { id: "second", label: "第二渠道" }, effortLevels: ["medium", "high"] }
      ]
    };
    return "已保存";
  });
  try {
    terminal.resize(68, 22);
    terminal.stdin.write("/model");
    await until(() => terminal.frame.includes("> /model - "));
    terminal.stdin.write("\x1b[B");
    await until(() => terminal.frame.includes("> /model default 查看"));
    terminal.stdin.write("\x1b[B");
    await until(() => terminal.frame.includes("> /model role "));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("按用途设置模型"));
    assert.match(terminal.frame, /分身执行任务 - 第一渠道 · shared · low/);
    assert.match(terminal.frame, /汇报任务结果 - 继承主控模型/);
    terminal.click("汇报任务结果");
    await until(() => terminal.frame.includes("> (x) 汇报任务结果"));
    terminal.click("[下一步]");
    await until(() => terminal.frame.includes("选择模型，或输入模型名"));
    terminal.stdin.write("shared\r");
    await until(() => terminal.frame.includes("多个渠道提供该模型"));
    terminal.stdin.write("\x1b[B");
    await until(() => terminal.frame.includes("> (x) 第二渠道 · shared"));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("选择模型思考档位"));
    assert.match(terminal.frame, /第二渠道 · shared/);
    assert.doesNotMatch(terminal.frame, /\( \) low/);
    terminal.click("high");
    await until(() => terminal.frame.includes("> (x) high"));
    assert.deepEqual(calls, [{ action: "models", value: "role" }]);
    terminal.click("[保存]");
    await until(() => terminal.frame.includes("已保存 · 汇报任务结果 · 第二渠道 · shared · high"));
    assert.deepEqual(calls.slice(1), [{ action: "role", value: "report --channel second shared --effort high", permissions: {} }]);
  } finally {
    terminal.app.unmount();
  }
});

test("model role form recovers from an unknown model, cancels without saving and restores clone inheritance", async () => {
  const writes: LocalCall[] = [];
  const terminal = renderController({
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false,
    clones: [{ id: "c1", scope: "general", name: "整理资料", duty: "整理", status: "active", running: 0, queued: 0 }]
  }, async (call) => {
    if (call.action === "models") return {
      current: "main", roleModels: { "clone:c1": { model: "small", effort: "low" } },
      models: [{ id: "small", effortLevels: ["low"] }, { id: "large", effortLevels: ["high"] }]
    };
    writes.push(call);
    return "已保存";
  });
  try {
    const open = async () => {
      terminal.stdin.write("/model role\r");
      await until(() => terminal.frame.includes("克隆体 · 整理资料（通用） - small · low"));
      terminal.click("克隆体 · 整理资料");
      await until(() => terminal.frame.includes("> (x) 克隆体"));
      terminal.stdin.write("\r");
      await until(() => terminal.frame.includes("继承分身模型"));
    };
    await open();
    terminal.stdin.write("unknown\r");
    await until(() => terminal.frame.includes("找不到该模型"));
    terminal.click("small - 当前");
    await until(() => !terminal.frame.includes("unknown"));
    terminal.click("[确定]");
    await until(() => terminal.frame.includes("> (x) low"));
    terminal.stdin.write("\x1b");
    await until(() => !terminal.frame.includes("[保存]"));
    assert.deepEqual(writes, []);
    await open();
    terminal.click("继承分身模型");
    await until(() => terminal.frame.includes("> (x) 继承分身模型"));
    terminal.click("[确定]");
    await until(() => terminal.frame.includes("已保存 · 克隆体"));
    assert.deepEqual(writes, [{ action: "role", value: "clone:c1 auto", permissions: {} }]);
    terminal.stdin.write("/model role compact small\r");
    await until(() => writes.length === 2);
    assert.equal(writes[1].value, "compact small");
  } finally {
    terminal.app.unmount();
  }
});

test("effort picker shows the active level and submits the selected effort", async () => {
  const terminal = renderController({
    model: "example", reasoningEffort: "high", conversation: [], pending: null,
    notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false
  }, async (call) => {
    if (call.action === "efforts") return { current: "high", levels: ["low", "medium", "high", "xhigh"] };
    if (call.action === "select-effort") return "思考强度已切换为 " + call.value;
  });
  try {
    await until(() => terminal.frame.includes("example · high"));
    terminal.stdin.write("/effort");
    await until(() => terminal.frame.includes("/effort - 设置模型思考档位"));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("选择模型思考档位") && terminal.frame.includes("> high"));
    terminal.stdin.write("\x1b[B");
    await until(() => terminal.frame.includes("> xhigh"));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("思考强度已切换为 xhigh"));
  } finally {
    terminal.app.unmount();
  }
});

test("scrolling to the top loads the previous main-chat page", async () => {
  const calls: LocalCall[] = [];
  const state: LocalSnapshot = {
    conversationId: "chat-pages", historyBefore: 1, conversation: [{ id: 2, role: "assistant", content: "近期消息" }],
    pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false
  };
  const terminal = renderController(state, async (call) => {
    calls.push(call);
    return { conversationId: state.conversationId, before: null, messages: [{ id: 1, role: "user", content: "前一页的旧决定" }] };
  });
  try {
    await until(() => terminal.frame.includes("近期消息"));
    terminal.stdin.write("\x1b[5~");
    await until(() => calls.length > 0).catch(() => assert.fail("向上滚动未请求历史页面。"));
    terminal.stdin.write("\x1b[6~");
    await until(() => terminal.frame.includes("前一页的旧决定") && terminal.frame.includes("近期消息")).catch(() => assert.fail(terminal.frame));
    assert.deepEqual(calls, [{ action: "history-page", value: "1", historyLimit: 25 }]);
    assert.ok(terminal.point("前一页的旧决定").y < terminal.point("近期消息").y);
  } finally {
    terminal.app.unmount();
  }
});

test("controller uses the original slash palette and displays pending reply text after attaching", async () => {
  const calls: LocalCall[] = [];
  const draft = "正文正在流式生成";
  const state: LocalSnapshot = {
    conversation: [], pending: { id: "pending", prompt: "测试流式回复", text: draft },
    notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false
  };
  const terminal = renderController(state, async (call) => { calls.push(call); });
  try {
    await until(() => terminal.frame.includes(draft));
    assert.ok(terminal.point("测试流式回复").x > terminal.point(draft).x + 20);
    const spinner = /[\u2801-\u28ff]/g;
    assert.equal(terminal.frame.match(spinner)?.length, 1);
    assert.match(terminal.frame, /[\u2801-\u28ff] 生成回答/);
    assert.doesNotMatch(terminal.frame.split("\n")[0], /[\u2801-\u28ff]/);
    state.pending = { ...state.pending!, text: Array.from({ length: 12 }, (_, i) => "正在生成第 " + (i + 1) + " 行").join("\n") };
    await until(() => terminal.frame.includes("正在生成第 1 行"));
    assert.doesNotMatch(terminal.frame, /正在生成第 12 行/);
    const liveThumb = terminal.point("█", "正在生成第 1 行");
    terminal.pointer(0, liveThumb);
    terminal.pointer(32, { x: liveThumb.x - 5, y: liveThumb.y + 6 });
    terminal.pointer(0, { x: liveThumb.x - 5, y: liveThumb.y + 6 }, "m");
    await until(() => terminal.frame.includes("正在生成第 12 行"));
    assert.equal(terminal.frame.match(spinner)?.length, 1);
    state.pending = null;
    state.conversation = [{ role: "user", content: "测试流式回复" }, { role: "assistant", content: "流式回复已完成" }];
    await until(() => terminal.frame.includes("流式回复已完成"));
    assert.doesNotMatch(terminal.frame, /正在生成第 12 行|[\u2801-\u28ff]/);
    assert.ok(terminal.point("测试流式回复").x > terminal.point("流式回复已完成").x + 20);
    terminal.stdin.write("/logs");
    await until(() => terminal.frame.includes("斜杠命令"));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("运行日志"));
    terminal.stdin.write("\x1b");
    await until(() => !terminal.frame.includes("运行日志"));
    terminal.stdin.write("/run echo blocked\r");
    await until(() => terminal.frame.includes("当前主控不支持该命令"));
    assert.deepEqual(calls, []);
    state.projectOpening = { turnId: "opened-by-chat", project: { id: "project-b", name: "数据集", cwd: process.cwd() } };
    await until(() => terminal.frame.includes("授权项目完全访问？"));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("[总览]"));
    assert.deepEqual(calls, []);
  } finally {
    terminal.app.unmount();
  }
});

test("the controller renders task report drafts and gives the user's active chat priority", async () => {
  const state: LocalSnapshot = {
    conversation: [], pending: null,
    taskReportDraft: { id: "report", text: "「核对任务」已完成。\n\n汇报首段" },
    notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false
  };
  const terminal = renderController(state);
  try {
    await until(() => terminal.frame.includes("汇报首段") && terminal.frame.includes("主控汇报中"));
    state.pending = { id: "chat", prompt: "看一下另一件事", text: "正在回答新消息" };
    await until(() => terminal.frame.includes("正在回答新消息"));
    assert.doesNotMatch(terminal.frame, /汇报首段/);
    state.pending = null;
    state.taskReportDraft = { id: "report", text: "「核对任务」已完成。\n\n汇报后续段" };
    await until(() => terminal.frame.includes("汇报后续段"));
    state.taskReportDraft = undefined;
    state.conversation = [{ id: 1, role: "assistant", content: "「核对任务」已完成。\n\n汇报最终段", timelineLabel: "「核对任务」已完成。" }];
    await until(() => terminal.frame.includes("汇报最终段") && terminal.frame.includes("主控就绪"));
    assert.doesNotMatch(terminal.frame, /汇报后续段/);
  } finally {
    terminal.app.unmount();
  }
});

test("a new long reply opens at its first line and the transcript scrollbar can drag both ways", async () => {
  const oldText = "之前的消息";
  const state: LocalSnapshot = {
    conversation: [{ id: 1, role: "assistant", content: oldText }],
    pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false,
  };
  const terminal = renderController(state);
  try {
    await until(() => terminal.frame.includes(oldText));
    const start = "新回复开头";
    const end = "新回复结尾";
    const body = [start, ...Array.from({ length: 40 }, (_, i) => `正文 ${i + 1}`), end].join("\n");
    state.conversation.push({ id: 2, role: "user", content: "新问题" }, { id: 3, role: "assistant", content: body });
    await until(() => terminal.frame.includes(start));
    assert.doesNotMatch(terminal.frame, /新回复结尾|之前的消息/);
    terminal.resize(98, 24);
    await until(() => terminal.frame.includes(start) && !terminal.frame.includes("[总览]"));

    const thumb = terminal.point("█");
    terminal.pointer(0, thumb);
    terminal.pointer(32, { x: thumb.x - 8, y: thumb.y + 16 });
    terminal.pointer(0, { x: thumb.x - 8, y: thumb.y + 16 }, "m");
    await until(() => terminal.frame.includes(end));
    assert.doesNotMatch(terminal.frame, /新回复开头/);

    const bottomThumb = terminal.point("█");
    terminal.pointer(0, bottomThumb);
    terminal.pointer(32, { x: bottomThumb.x, y: 4 });
    terminal.pointer(0, { x: bottomThumb.x, y: 4 }, "m");
    await until(() => terminal.frame.includes(oldText));
    const historyRow = terminal.point(oldText).y;
    const previousCounter = terminal.frame.match(/查看历史 1-\d+\/\d+/)?.[0];
    assert.ok(previousCounter);
    state.conversation.push({ id: 4, role: "assistant", content: "另一条新回复" });
    await until(() => /查看历史 1-\d+\/\d+/.test(terminal.frame) && !terminal.frame.includes(previousCounter));
    assert.equal(terminal.point(oldText).y, historyRow);
    assert.doesNotMatch(terminal.frame, /新回复结尾|另一条新回复/);
    terminal.click("[最新]");
    await until(() => terminal.frame.includes("另一条新回复") && !terminal.frame.includes("[最新]"));
  } finally {
    terminal.app.unmount();
  }
});

test("reconnecting shows the start of a saved long reply and can scroll back to earlier chat", async () => {
  const start = "已保存的回复开头";
  const end = "已保存的回复结尾";
  const content = [start, ...Array.from({ length: 40 }, (_, i) => `已保存的正文 ${i + 1}`), end].join("\n");
  const terminal = renderController({
    conversation: [{ id: 1, role: "user", content: "之前的问题" }, { id: 2, role: "assistant", content }],
    pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false,
  });
  try {
    await until(() => terminal.frame.includes(start));
    assert.doesNotMatch(terminal.frame, /已保存的回复结尾/);
    terminal.stdin.write("\x1b[5~");
    await until(() => terminal.frame.includes("之前的问题"));
  } finally {
    terminal.app.unmount();
  }
});

test("SuperAgent slash menu runs its commands and keeps replies below existing conversation", async () => {
  const project = { id: "project-a", name: "项目甲", cwd: process.cwd(), fullAccessGranted: true };
  const task = { id: "task-a", projectId: project.id, project: project.name, title: "导出表格", status: "completed",
    mode: "quick", modeLabel: "快速", reason: "日常任务", createdAt: "2026-12-01" } as const;
  const state: LocalSnapshot = {
    conversation: Array.from({ length: 16 }, (_, index) => ({ role: "assistant", content: "先前回复 " + index })),
    pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false,
    model: "model-a", projects: [project], projectCount: 1, tasks: [task],
  };
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async (call) => {
    calls.push(call);
    switch (call.action) {
      case "models": return { current: state.model, models: ["model-a", "model-b"].map((id) =>
        ({ id, label: id, description: "测试模型", thinking: false, contextTokens: null })) };
      case "select-model": return state.model = call.value;
      case "register": return project;
      case "projects": return [project];
      case "tasks": return [task];
      case "task": return { task, output: "任务详情正文" };
      case "memory": return "共同记忆正文";
      case "cancel": return false;
      default: assert.fail("意外命令 " + call.action);
    }
  });
  const type = (input: string) => terminal.stdin.write(input + "\r");
  try {
    terminal.stdin.write("/model");
    await until(() => terminal.frame.includes("斜杠命令: model"));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("选择模型") && terminal.frame.includes("model-b"));
    terminal.stdin.write("\x1b[B");
    await until(() => terminal.frame.includes("> model-b"));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("主控模型已切换为 model-b"));
    assert.match(terminal.frame.split("\n")[0], /model-b/);
    type("/model model-a");
    await until(() => terminal.frame.includes("主控模型已切换为 model-a"));

    type('/project "."');
    await until(() => calls.some((call) => call.action === "register"));
    assert.equal(calls.find((call) => call.action === "register")?.value, process.cwd());
    type("/projects");
    await until(() => calls.some((call) => call.action === "projects") && terminal.frame.includes("command - /projects"));
    type("/status");
    await until(() => terminal.frame.includes("在途任务 0"));
    type("/memory");
    await until(() => terminal.frame.includes("共同记忆正文"));
    type("/tasks");
    await until(() => terminal.frame.includes("导出表格"));
    terminal.stdin.write("/task");
    await until(() => terminal.frame.includes("斜杠命令"));
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("用法 /task <任务 ID>"));
    type("/task task-a");
    await until(() => terminal.frame.includes("command - /task task-a"));
    type("/cancel task-a");
    await until(() => terminal.frame.includes("没有匹配的活动任务"));
    type("/help");
    await until(() => terminal.frame.includes("/status (主控状态)"));
    assert.doesNotMatch(terminal.frame, /\/run \(运行命令\)/);
    terminal.stdin.write("\x1b");
    await until(() => !terminal.frame.includes("/status (主控状态)"));
    type("/queue");
    await until(() => terminal.frame.includes("没有排队提示") || terminal.frame.includes("暂无排队提示"));
    terminal.stdin.write("\x1b");
    await until(() => !terminal.frame.includes("暂无排队提示") && !terminal.frame.includes("没有排队提示"));
    const exit = terminal.app.waitUntilExit();
    type("/exit");
    await exit;
  } finally {
    terminal.app.unmount();
  }
});

for (const general of [false, true]) test("create and retire a persistent clone in the " + (general ? "global" : "project") + " sidebar", async () => {
  const project = { id: "project-a", name: "资料项目", cwd: process.cwd(), fullAccessGranted: true };
  const state: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 0,
    stopping: false, projects: general ? [] : [project], currentProjectId: general ? undefined : project.id, tasks: [], clones: [] };
  const owner = general ? { scope: "general" as const } : { projectId: project.id };
  const clone: CloneSummary = { id: "clone-a", ...owner, name: "知识库维护", duty: "归档新笔记",
    status: "active", running: 0, queued: 0 };
  const mutations: unknown[] = [];
  const terminal = renderController(state, async (call) => {
    if (call.action === "clone-detail") return { clone, progress: "索引已核验", tasks: [] };
    if (call.action === "clone-action") {
      mutations.push(call.clone);
      if (call.clone?.action === "create") state.clones = [clone];
      if (call.clone?.action === "retire") clone.status = "retired";
      return { message: "操作完成" };
    }
    assert.fail("unexpected action " + call.action);
  });
  try {
    await until(() => terminal.frame.includes("[总览]"));
    terminal.resize(76, 24);
    await until(() => terminal.frame.includes("[侧栏]") && !terminal.frame.includes("[总览]"));
    terminal.click("[侧栏]");
    await until(() => terminal.frame.includes("[总览]"));
    if (general) terminal.click("[通用克隆体]");
    else {
      terminal.click("项目");
      await until(() => terminal.frame.includes("[克隆体]"));
      terminal.click("[克隆体]");
    }
    await until(() => terminal.frame.includes("[＋ 新建克隆体]"));
    terminal.click("[＋ 新建克隆体]");
    await until(() => terminal.frame.includes("[下一步]"));
    terminal.stdin.write("知识库维护");
    await until(() => terminal.frame.includes("回答> 知识库维护"));
    terminal.click("[下一步]");
    await until(() => terminal.frame.includes("[创建]"));
    terminal.stdin.write("归档新笔记");
    await until(() => terminal.frame.includes("回答> 归档新笔记"));
    terminal.click("[创建]");
    await until(() => /知识库维护 +待命/.test(terminal.frame));
    terminal.click("知识库维护");
    await until(() => terminal.frame.includes("索引已核验"));
    terminal.click("[管理]");
    await until(() => terminal.frame.includes("[回收]"));
    terminal.click("[回收]");
    await until(() => terminal.frame.includes("[确认回收]"));
    assert.equal(mutations.length, 1);
    terminal.click("[确认回收]");
    await until(() => /知识库维护 +已回收/.test(terminal.frame));
    assert.deepEqual(mutations, [
      { action: "create", ...owner, name: clone.name, duty: clone.duty },
      { action: "retire", cloneId: clone.id }
    ]);
  } finally {
    terminal.app.unmount();
  }
});

test("first project open asks before persisting full access", async () => {
  const project = { id: "project-a", name: "alpha", cwd: process.cwd() };
  const calls: LocalCall[] = [];
  const terminal = renderController(undefined, async (call) => {
    calls.push(call);
    return call.action === "authorize-project" ? { ...project, fullAccessGranted: true } : project;
  }, project);
  try {
    await until(() => terminal.frame.includes("授权项目完全访问？"));
    const title = terminal.point("授权项目完全访问？");
    const cancel = terminal.point("[取消]");
    assert.ok(title.x > 20 && title.y > 6);
    assert.ok(cancel.y > terminal.point(project.cwd).y);
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("[总览]"));
    assert.equal(calls.length, 0);
    terminal.stdin.write("/project .\r");
    await until(() => terminal.frame.includes("[授权]"));
    terminal.click("[取消]");
    await until(() => terminal.frame.includes("[总览]"));
    assert.deepEqual(calls.map((call) => call.action), ["register"]);
    terminal.stdin.write("/project .\r");
    await until(() => terminal.frame.includes("[授权]"));
    terminal.click("[授权]");
    await until(() => terminal.frame.includes("已授权 alpha 完全访问"));
    assert.deepEqual(calls.map((call) => call.action), ["register", "register", "authorize-project"]);
    assert.equal(calls[2].value, project.id);
  } finally {
    terminal.app.unmount();
  }
});

test("an active reply shows project authorization and continues after one click", async () => {
  const project = { id: "project-a", name: "资料整理", cwd: process.cwd() + "/很长的项目目录".repeat(5) + "/项目路径末尾" };
  const calls: LocalCall[] = [];
  const state: LocalSnapshot = {
    conversation: [], pending: { id: "active", prompt: "打开项目并查看用途" },
    projectOpening: { turnId: "active", project }, notices: [], pendingApprovals: 0,
    activeTasks: 0, stopping: false,
  };
  const terminal = renderController(state, async (call) => {
    calls.push(call);
    if (call.action === "authorize-project") {
      state.projectOpening = undefined;
      state.pending = { ...state.pending!, text: "正在接续原请求" };
      return { ...project, fullAccessGranted: true };
    }
  });
  try {
    await until(() => terminal.frame.includes("[授权]"));
    terminal.resize(60, 18);
    await until(() => terminal.point("授权项目完全访问？").x < 10);
    const title = terminal.point("授权项目完全访问？");
    const approve = terminal.point("[授权]");
    assert.ok(title.y > 2 && approve.y < 17);
    assert.ok(approve.y > terminal.point("项目路径末尾").y);
    terminal.click("[授权]");
    await until(() => terminal.frame.includes("正在接续原请求"));
    assert.deepEqual(calls, [{ action: "authorize-project", value: project.id }]);
    assert.doesNotMatch(terminal.frame, /授权项目完全访问/);
  } finally {
    terminal.app.unmount();
  }
});

test("only a cold launch previews the welcome screen before restoring history", async () => {
  const initial: LocalSnapshot = { conversation: [{ role: "assistant", content: "上次讨论的方案" }], pending: null,
    notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false, tasks: [] };
  for (const mode of ["timeout", "typing", "reconnect"]) {
    const terminal = renderController(initial, undefined, undefined, mode !== "reconnect");
    try {
      if (mode !== "reconnect") {
        await until(() => terminal.frame.includes("欢迎回来"));
        assert.doesNotMatch(terminal.frame, /上次讨论的方案/);
      }
      if (mode === "typing") terminal.stdin.write("继续讨论");
      await until(() => terminal.frame.includes("上次讨论的方案"));
      assert.doesNotMatch(terminal.frame, /欢迎回来/);
      if (mode === "typing") assert.match(terminal.frame, /继续讨论/);
    } finally { terminal.app.unmount(); }
  }
});

test("empty controller keeps the composer at the bottom when the terminal narrows", async () => {
  const terminal = renderController();
  try {
    await until(() => terminal.frame.includes("[总览]"));
    assert.match(terminal.frame, /\[总览\] 子智能体 项目 文件/);
    assert.match(terminal.frame, /暂无在途任务/);
    assert.equal(terminal.point(">").y, 21);
    assert.equal(terminal.frame.match(/╭/g)?.length, 1);
    assert.match(terminal.frame, /Tab 切换侧栏/);
    assert.match(terminal.frame, /Ant Code  \/  SuperAgent/);
    const firstRail = terminal.frame.split("\n").find(row => row.includes("─") && row.includes("●"));
    assert.ok(firstRail);
    await until(() => !terminal.frame.includes(firstRail));

    terminal.resize(64, 20);
    await until(() => terminal.frame.includes("[侧栏]") && !terminal.frame.includes("[总览]"));
    assert.equal(terminal.point(">").y, 17);
    terminal.stdin.write("\t");
    await until(() => terminal.frame.includes("暂无在途任务"));
    assert.match(terminal.frame, /Esc 返回/);
    terminal.stdin.write("\x1b");
    await until(() => terminal.frame.includes("[侧栏]") && terminal.frame.includes("会话"));
    terminal.stdin.write("\t");
    await until(() => terminal.frame.includes("[总览]"));
    terminal.stdin.write("\t");
    await until(() => terminal.frame.includes("[子智能体]") && terminal.frame.includes("暂无子智能体"));
    terminal.click("文件");
    await until(() => terminal.frame.includes("[文件]") && terminal.frame.includes("暂无文件"));
    assert.equal(terminal.point(">").y, 17);
    terminal.rightClick("暂无文件");
    await until(() => terminal.frame.includes("[总览]") && terminal.frame.includes("暂无在途任务"));
    terminal.click("[返回主控]");
    await until(() => terminal.frame.includes("会话") && !terminal.frame.includes("[总览]"));
  } finally {
    terminal.app.unmount();
  }
});

test("a reply table opens and closes inline with the mouse", async () => {
  const body = ["| 项目 | 数量 |", "| --- | ---: |",
    ...Array.from({ length: 35 }, (_, index) => "| 记录 " + (index + 1) + " | " + index + " |")].join("\n");
  const terminal = renderController({
    conversation: [{ role: "assistant", content: body }], pending: null, notices: [],
    pendingApprovals: 0, activeTasks: 0, stopping: false
  });
  try {
    terminal.resize(64, 20);
    await until(() => terminal.frame.includes("记录 1") && !terminal.frame.includes("[总览]"));
    terminal.stdin.write("\x1b[6~");
    await until(() => terminal.frame.includes("[展开]"));
    terminal.click("[展开]");
    await until(() => terminal.frame.includes("[收起]"));
    assert.match(terminal.frame, /记录 16/);
    terminal.click("[收起]");
    await until(() => terminal.frame.includes("[展开]"));
    assert.doesNotMatch(terminal.frame, /记录 16/);
  } finally {
    terminal.app.unmount();
  }
});

test("table drag and explicit copy controls send structured data to the clipboard", async (t) => {
  let copied = "";
  const clipboard = t.mock.method(childProcess, "execFile", (_command, _args, _options, done) => {
    const stdin = new PassThrough();
    stdin.setEncoding("utf8");
    stdin.on("data", (text) => { copied += text; });
    stdin.on("end", () => done(null));
    return { stdin };
  });
  syncBuiltinESMExports();
  const table = "| 项目 | 数量 |\n| --- | --- |\n| 样本甲 | 12 |\n| 样本乙 | 14 |";
  const terminal = renderController({
    conversation: [{ role: "assistant", content: table }], pending: null, notices: [],
    pendingApprovals: 0, activeTasks: 0, stopping: false,
  });
  try {
    await until(() => terminal.frame.includes("[复制 TSV]"));
    const first = terminal.point("样本甲");
    const last = terminal.point("14");
    terminal.stdin.write("\x1b[<0;" + first.x + ";" + first.y + "M");
    terminal.stdin.write("\x1b[<32;" + last.x + ";" + last.y + "M");
    terminal.stdin.write("\x1b[<0;" + last.x + ";" + last.y + "m");
    await until(() => copied === "样本甲\t12\n样本乙\t14");
    copied = "";
    terminal.click("[CSV]");
    await until(() => copied === "项目,数量\r\n样本甲,12\r\n样本乙,14");
    copied = "";
    terminal.click("[Markdown]");
    await until(() => copied === table);
  } finally {
    terminal.app.unmount();
    clipboard.mock.restore();
    syncBuiltinESMExports();
  }
});

test("the timeline jumps to a task result and returns to the latest reply", async () => {
  const terminal = renderController({
    conversation: [
      { role: "user", content: "派发一次历史核查" },
      { role: "assistant", content: "这里是历史核查的正文", timelineLabel: "「历史核查」已完成。" },
      ...Array.from({ length: 12 }, (_, i) => ({ role: "assistant" as const, content: "后续回复 " + (i + 1) })),
    ],
    pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false,
  });
  try {
    terminal.resize(64, 20);
    await until(() => terminal.frame.includes("[时间轴]") && terminal.frame.includes("后续回复 12"));
    terminal.click("[时间轴]");
    await until(() => terminal.frame.includes("「历史核查」已完成。"));
    terminal.rightClick("会话时间轴");
    await until(() => !terminal.frame.includes("会话时间轴") && terminal.frame.includes("后续回复 12"));
    terminal.click("[时间轴]");
    await until(() => terminal.frame.includes("「历史核查」已完成。"));
    terminal.click("「历史核查」已完成。");
    await until(() => terminal.frame.includes("这里是历史核查的正文") && !terminal.frame.includes("会话时间轴"));
    terminal.click("[时间轴]");
    await until(() => terminal.frame.includes("[最新]"));
    terminal.click("[最新]");
    await until(() => terminal.frame.includes("后续回复 12") && !terminal.frame.includes("会话时间轴"));
  } finally {
    terminal.app.unmount();
  }
});

test("the timeline pages through stored history and returns from an older message", async () => {
  const conversationId = "paged-timeline";
  const messages = Array.from({ length: 54 }, (_, index) => ({
    id: index + 1, role: "assistant" as const,
    content: `历史消息 ${index + 1}\n\n正文第 ${index + 1} 条`
  }));
  const calls: LocalCall[] = [];
  const terminal = renderController({
    conversationId, historyBefore: 29, conversation: messages.slice(-25),
    pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false
  }, async (call) => {
    calls.push(call);
    assert.equal(call.action, "history-page");
    const end = Number(call.value);
    const start = Math.max(0, end - (call.historyLimit ?? 0));
    return { conversationId, before: start || null, messages: messages.slice(start, end) };
  });
  try {
    await until(() => terminal.frame.includes("[时间轴]"));
    terminal.click("[时间轴]");
    await until(() => terminal.frame.includes("第 1 页") && terminal.frame.includes("1-19/25"));
    assert.deepEqual(calls, []);
    terminal.click("[更早]");
    await until(() => terminal.frame.includes("第 2 页") && terminal.frame.includes("历史消息 5"));
    terminal.click("[更早]");
    await until(() => terminal.frame.includes("第 3 页") && terminal.frame.includes("历史消息 1"));
    assert.doesNotMatch(terminal.frame, /\[更早\]/u);
    terminal.click("历史消息 1");
    await until(() => !terminal.frame.includes("会话时间轴") && terminal.frame.includes("正文第 1 条"));
    terminal.rightClick("正文第 1 条");
    await until(() => terminal.frame.includes("第 3 页"));
    terminal.rightClick("历史消息 1");
    await until(() => !terminal.frame.includes("会话时间轴") && terminal.frame.includes("正文第 54 条"));
    terminal.click("[时间轴]");
    await until(() => terminal.frame.includes("第 1 页"));
    terminal.click("[更早]");
    await until(() => terminal.frame.includes("第 2 页"));
    terminal.click("[更早]");
    await until(() => terminal.frame.includes("第 3 页"));
    terminal.click("[较新]");
    await until(() => terminal.frame.includes("第 2 页"));
    terminal.click("[较新]");
    await until(() => terminal.frame.includes("第 1 页"));
    assert.doesNotMatch(terminal.frame, /\[较新\]/u);
    terminal.click("[最新]");
    await until(() => !terminal.frame.includes("会话时间轴") && terminal.frame.includes("正文第 54 条"));
    assert.deepEqual(calls, [29, 4, 29, 4, 29, 54].map((before) => ({ action: "history-page", value: String(before), historyLimit: 25 })));
  } finally {
    terminal.app.unmount();
  }
});

test("overview task history loads older pages only on click and restores a page after reading a task", async () => {
  const archived = { id: "archived", title: "最早的任务", status: "completed", mode: "quick", modeLabel: "快速",
    reason: "历史任务", projectId: "project", project: "项目甲", createdAt: "2026-12-01" } as const;
  const recent = { ...archived, id: "recent", title: "最近的任务" };
  const active = { ...archived, id: "running", title: "仍在执行", status: "running" as const };
  const calls: LocalCall[] = [];
  const terminal = renderController({
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 1, stopping: false,
    tasks: [recent, active], tasksBefore: recent.id,
  }, async (call) => {
    calls.push(call);
    if (call.action === "task") return { task: archived, output: "旧任务正文" };
    assert.equal(call.action, "task-history-page");
    if (call.value === recent.id) return { tasks: [{ ...archived, id: "middle", title: "较早的任务" }], before: "middle" };
    assert.equal(call.value, "middle");
    return { tasks: [archived], before: null };
  });
  try {
    await until(() => terminal.frame.includes("仍在执行") && terminal.frame.includes("[更早]"));
    assert.deepEqual(calls, []);
    terminal.click("[更早]");
    await until(() => terminal.frame.includes("第 2 页") && terminal.frame.includes("较早的任务"));
    terminal.click("[更早]");
    await until(() => terminal.frame.includes("第 3 页") && terminal.frame.includes("最早的任务"));
    assert.doesNotMatch(terminal.frame, /\[更早\]/u);
    terminal.click("最早的任务");
    await until(() => terminal.frame.includes("旧任务正文"));
    terminal.rightClick("旧任务正文");
    await until(() => terminal.frame.includes("第 3 页"));
    terminal.click("[较新]");
    await until(() => terminal.frame.includes("第 2 页") && terminal.frame.includes("较早的任务"));
    terminal.click("[较新]");
    await until(() => terminal.frame.includes("仍在执行") && !terminal.frame.includes("分身任务历史"));
    assert.deepEqual(calls.filter((call) => call.action === "task-history-page").map(({ value }) => value), ["recent", "middle", "recent"]);
  } finally {
    terminal.app.unmount();
  }
});

test("the controller shows its usage below the input and opens each concurrency confirmation once", async () => {
  const state: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0,
    model: "main-v1", controllerUsage: { contextTokens: 131072 }, activeTasks: 3, stopping: false };
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async (call) => {
    calls.push(call);
    state.questions = [];
    return true;
  });
  try {
    terminal.resize(64, 20);
    await until(() => terminal.frame.includes("上下文 —/131.072k · 缓存命中 —"));
    assert.ok(terminal.point("上下文").y > terminal.point(">").y);
    assert.equal(terminal.point("main-v1 · 默认").y, 1);
    assert.equal(terminal.frame.match(/main-v1/g)?.length, 1);
    assert.ok(terminal.point("主控就绪").y > terminal.point("上下文").y);
    state.controllerUsage = { promptTokens: 12500, contextTokens: 131072, cachePercent: 0,
      cachedPromptTokens: 0, providerInputTokens: 12768 };
    await until(() => terminal.frame.includes("上下文 ≈12.5k/131.072k · 缓存命中 0.0%"));
    terminal.resize(118, 24);
    await until(() => terminal.frame.includes("缓存命中 0.0% (0k/12.768k)"));
    terminal.resize(64, 20);
    state.questions = [{ id: "urgent", taskId: "urgent", title: "紧急任务", project: "alpha", kind: "concurrency",
      request: { header: "并发确认", question: "默认上限为 3 项。临时并行启动此任务？",
        choices: ["取消任务", "立即启动"], allowCustom: false } }];
    await until(() => terminal.frame.includes("[确认]") && terminal.frame.includes("并发确认"));
    terminal.click("立即启动");
    await until(() => terminal.frame.includes("> (x) 立即启动"));
    terminal.click("[确认]");
    await until(() => terminal.frame.includes("已提交并发决定") && !terminal.frame.includes("[确认]"));
    assert.ok(terminal.point("已提交并发决定").y > terminal.point("上下文").y);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].value, "urgent");
    assert.equal(calls[0].answer?.selectedChoice, "立即启动");
  } finally {
    terminal.app.unmount();
  }
});

test("a typed instruction in the takeover prompt goes to controller chat instead of selecting the default choice", async () => {
  const state: LocalSnapshot = {
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 1, stopping: false,
    questions: [{ id: "takeover", taskId: "a", kind: "computer-takeover", title: "核对月报", project: "alpha",
      request: { question: "完成登录后交还控制权", choices: ["交还控制权", "保持暂停"], allowCustom: false } }]
  };
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async call => {
    calls.push(call);
    state.questions = [];
    return "已停止";
  });
  try {
    await until(() => terminal.frame.includes("保持暂停"));
    terminal.stdin.write("停止所有电脑操作");
    await until(() => terminal.frame.includes("停止所有电脑操作"));
    terminal.stdin.write("\r");
    await until(() => calls.length === 1);
    assert.equal(calls[0].action, "chat");
    assert.equal(calls[0].value, "停止所有电脑操作");
  } finally {
    terminal.app.unmount();
  }
});

test("the main chat opens remote questions in order and keeps the draft while other tasks update", async () => {
  const state: LocalSnapshot = {
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 2, stopping: false,
    questions: [
      { id: "first", taskId: "a", title: "迁移数据", project: "alpha", request: { question: "输入字段名" } },
      { id: "second", taskId: "b", title: "核对输出", project: "beta", request: { question: "选择输出格式", choices: ["CSV", "JSON"] } }
    ]
  };
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async call => {
    calls.push(call);
    state.questions = state.questions?.filter(q => q.id !== call.value);
    return true;
  });
  try {
    await until(() => terminal.frame.includes("回答>") && terminal.frame.includes("alpha"));
    terminal.stdin.write("field123");
    await until(() => terminal.frame.includes("field123"));
    state.conversation = [{ role: "assistant", content: "另一个项目已完成" }];
    state.activeTasks = 1;
    await until(() => terminal.frame.includes("另一个项目已完成"));
    assert.match(terminal.frame, /field123/);
    terminal.stdin.write("\r");
    await until(() => terminal.frame.includes("beta") && terminal.frame.includes("选择输出格式"));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].value, "first");
    assert.equal(calls[0].answer?.answer, "field123");
    state.questions = [];
    await until(() => !terminal.frame.includes("[确认]") && !terminal.frame.includes("[需求确认"));
    assert.equal(calls.length, 1);
  } finally {
    terminal.app.unmount();
  }
});

test("pending questions preserve the main composer, and a failed reply restores the answer", async () => {
  const state: LocalSnapshot = {
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 1, stopping: false, questions: []
  };
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async call => {
    calls.push(call);
    if (calls.length === 1) throw new Error("提交失败，请重试");
    state.questions = [];
    return true;
  });
  try {
    await until(() => terminal.frame.includes("主控就绪"));
    terminal.stdin.write("draft123");
    await until(() => terminal.frame.includes("draft123"));
    state.questions = [{ id: "retry", taskId: "a", project: "alpha", title: "迁移", request: { question: "输入列名" } }];
    await until(() => terminal.frame.includes("[需求确认 1]"));
    assert.match(terminal.frame, /draft123/);
    terminal.click("[需求确认 1]");
    await until(() => terminal.frame.includes("回答>"));
    terminal.stdin.write("col456");
    await until(() => terminal.frame.includes("回答> col456"));
    terminal.stdin.write("\r");
    await until(() => calls.length === 1 && terminal.frame.includes("回答> col456"));
    terminal.stdin.write("\r");
    await until(() => calls.length === 2 && terminal.frame.includes("draft123") && !terminal.frame.includes("[需求确认"));
    assert.ok(calls.every(call => call.value === "retry" && call.answer?.answer === "col456"));
  } finally {
    terminal.app.unmount();
  }
});

test("a task question sends a clicked answer and an explicit cancellation back to the right question", async () => {
  const state: LocalSnapshot = {
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 1, stopping: false,
    questions: [{ id: "q1", taskId: "t1", title: "了解项目用途", project: "alpha",
      request: { question: "读取哪些内容？", choices: ["仅读说明", "加上实验记录"], allowCustom: false } }]
  };
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async (call) => {
    calls.push(call);
    state.questions = state.questions?.filter((item) => item.id !== call.value);
    return true;
  });
  try {
    terminal.resize(64, 20);
    await until(() => terminal.frame.includes("[侧栏]") && terminal.frame.includes("[需求确认 1]") && terminal.frame.includes("[确认]"));
    terminal.click("加上实验记录");
    await until(() => terminal.frame.includes("> (x) 加上实验记录"));
    terminal.click("[确认]");
    await until(() => calls.length === 1 && !terminal.frame.includes("[需求确认 1]"));
    assert.equal(calls[0].action, "answer-question");
    assert.equal(calls[0].value, "q1");
    assert.deepEqual(calls[0].answer?.selectedChoices, ["加上实验记录"]);
    state.questions = [{ id: "q2", taskId: "t2", title: "另一任务", project: "alpha", request: { question: "请提供名称" } }];
    await until(() => terminal.frame.includes("回答>"));
    terminal.stdin.write("\x1b");
    await until(() => calls.length === 2 && !terminal.frame.includes("回答>"));
    assert.equal(calls[1].value, "q2");
    assert.equal(calls[1].answer?.cancelled, true);
  } finally {
    terminal.app.unmount();
  }
});

test("long task questions page independently and wrapped descriptions select the original choice", async () => {
  const question = [...Array.from({ length: 8 }, (_, i) => "核对实验数据范围 " + i), "问题末行"].join("\n");
  const state: LocalSnapshot = {
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 1, stopping: false,
    questions: [{ id: "long", taskId: "task", title: "核对", project: "alpha", request: {
      question, choices: ["只看汇总", { label: "核对明细", description: "记录".repeat(48) + "\n说明末行" }]
    } }]
  };
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async (call) => {
    calls.push(call);
    state.questions = [];
    return true;
  });
  try {
    terminal.resize(64, 20);
    await until(() => terminal.frame.includes("[侧栏]") && terminal.frame.includes("[需求确认 1]"));
    terminal.click("[需求确认 1]");
    await until(() => terminal.frame.includes("PgUp/PgDn 1-6/"));
    const submit = terminal.point("[确认]");
    terminal.stdin.write("\x1b[6~");
    await until(() => terminal.frame.includes("PgUp/PgDn 7-12/") && terminal.frame.includes("问题末行"));
    terminal.stdin.write("\x1b[5~");
    await until(() => terminal.frame.includes("PgUp/PgDn 1-6/"));
    terminal.stdin.write("\x1b[B");
    await until(() => terminal.frame.includes("> (x) 核对明细") && terminal.frame.includes("说明末行"));
    terminal.stdin.write("\x1b[A");
    await until(() => terminal.frame.includes("> (x) 只看汇总"));
    terminal.mouse("[确认]", 64);
    await until(() => !terminal.frame.includes("说明末行"));
    terminal.mouse("[确认]", 65);
    await until(() => terminal.frame.includes("说明末行"));
    assert.deepEqual(terminal.point("[确认]"), submit);
    assert.match(terminal.frame, /自定义>/);
    terminal.click("说明末行");
    await until(() => terminal.frame.includes("> (x) 核对明细"));
    terminal.click("[确认]");
    await until(() => calls.length === 1 && !terminal.frame.includes("[确认]"));
    assert.equal(calls[0].value, "long");
    assert.deepEqual(calls[0].answer?.selectedChoices, ["核对明细"]);
  } finally {
    terminal.app.unmount();
  }
});

test("the close control and granted full access use the red danger color", async (t) => {
  enableTestColor(t, 3);
  const terminal = renderController({
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false,
    currentProjectId: "alpha", projects: [
      { id: "alpha", name: "资料整理", cwd: process.cwd(), fullAccessGranted: true },
      { id: "beta", name: "气象记录", cwd: process.cwd() }
    ]
  });
  try {
    const red = "38;2;255;133;133";
    await until(() => terminal.frame.includes("[关闭后台]") && terminal.frame.includes("当前项目"));
    assert.ok(terminal.styled("[关闭后台]", red));
    assert.ok(!terminal.styled("[时间轴]", red));
    terminal.click("项目");
    await until(() => terminal.frame.includes("完全访问") && terminal.frame.includes("待授权"));
    assert.ok(terminal.styled("完全访问", red));
    assert.ok(!terminal.styled("待授权", red));
  } finally {
    terminal.app.unmount();
  }
});

test("project tab and rows show mouse feedback while switching the current project", async (t) => {
  enableTestColor(t);
  const projects = [
    { id: "alpha", name: "资料整理", cwd: process.cwd(), fullAccessGranted: true },
    { id: "beta", name: "气象记录", cwd: process.cwd(), fullAccessGranted: true }
  ];
  const state: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0,
    activeTasks: 0, stopping: false, projects, currentProjectId: "alpha" };
  const calls: LocalCall[] = [];
  const switchProject = Promise.withResolvers<void>();
  const terminal = renderController(state, async (call) => {
    calls.push(call);
    await switchProject.promise;
    state.currentProjectId = call.value;
    return projects.find((item) => item.id === call.value);
  });
  try {
    await until(() => terminal.frame.includes("当前项目  资料整理"));
    terminal.mouse("项目", 35);
    await until(() => terminal.styled("项目", "48;5;236"));
    assert.equal(terminal.styled("项目", "4"), false);
    terminal.mouse("会话", 35);
    await until(() => !terminal.styled("项目", "48;5;236"));
    terminal.mouse("项目", 0);
    await until(() => terminal.styled("项目", "48;5;240"));
    terminal.mouse("项目", 0, "m");
    await until(() => /气象记录 +完全访问/.test(terminal.frame));
    assert.match(terminal.frame, /\[项目\]/);
    assert.ok(terminal.styled("[项目]", "48;5;238"));
    terminal.click("气象记录");
    await until(() => terminal.frame.includes("正在切换项目"));
    switchProject.resolve();
    await until(() => terminal.frame.includes("› 气象记录"));
    assert.ok(terminal.styled("› 气象记录", "48;5;238"));
    assert.deepEqual(calls, [{ action: "select-project", value: "beta" }]);
  } finally {
    switchProject.resolve();
    terminal.app.unmount();
  }
});

test("the project sidebar can unregister an unavailable project without selecting it", async () => {
  const project = { id: "stale-project", name: "旧项目", cwd: "missing-project-directory" };
  const state: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0,
    activeTasks: 0, stopping: false, projects: [project], currentProjectId: project.id };
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async (call) => {
    calls.push(call);
    state.projects = [];
    state.currentProjectId = undefined;
    return project;
  });
  try {
    await until(() => terminal.frame.includes("当前项目  旧项目"));
    terminal.click("项目");
    await until(() => terminal.frame.includes("[取消注册]"));
    terminal.click("[取消注册]");
    await until(() => terminal.frame.includes("[确认取消注册]"));
    assert.match(terminal.frame, /missing-project-directory/);
    terminal.click("[取消]");
    await until(() => !terminal.frame.includes("[确认取消注册]"));
    assert.deepEqual(calls, []);

    terminal.click("[取消注册]");
    await until(() => terminal.frame.includes("[确认取消注册]"));
    terminal.click("[确认取消注册]");
    await until(() => terminal.frame.includes("暂无项目"));
    assert.deepEqual(calls, [{ action: "unregister", value: project.id }]);
  } finally {
    terminal.app.unmount();
  }
});

test("controller edits Chinese and joined emoji with terminal Backspace and Delete sequences", async () => {
  const calls: LocalCall[] = [];
  const terminal = renderController(undefined, async (call) => { calls.push(call); });
  const { stdin } = terminal;
  try {
    await until(() => terminal.frame.includes("Ant Code · SuperAgent"));
    stdin.write("你好👨‍👩‍👧\x7f");
    await until(() => terminal.frame.includes("> 你好"));
    assert.doesNotMatch(terminal.frame, /👨/);

    stdin.write("\x1b[D\x1b[3~");
    await until(() => terminal.frame.includes("> 你 "));
    assert.doesNotMatch(terminal.frame, /> 你好/);

    stdin.write("\x1b[8;1:3u界\x1b[8u\x1b[200~再见\x1b[201~\x08");
    await until(() => terminal.frame.includes("> 你再 "));
    stdin.write("\r");
    await until(() => calls.length === 1);
    assert.equal(calls[0].action, "chat");
    assert.equal(calls[0].value, "你再");
  } finally {
    terminal.app.unmount();
  }
});

test("child-agent tab only offers parents with actual child records", async () => {
  const parent = { id: "parent", title: "已委派的核查", projectId: "a", project: "alpha", sessionId: "session-a",
    mode: "high", modeLabel: "高性能", reason: "校验", status: "completed", createdAt: "2026-12-01" } as const;
  const plain = { ...parent, id: "plain", title: "未委派的高性能任务", sessionId: "session-b" };
  const initial: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0,
    activeTasks: 0, tasks: [plain, parent], stopping: false };
  const terminal = renderController(initial, async (call) => {
    if (call.action === "child-task-parents") return [parent.id];
    assert.equal(call.value, parent.id);
    return { task: parent, children: [{ id: "child", title: "子智能体核查结果", status: "completed" }] };
  });
  try {
    await until(() => terminal.frame.includes("未委派的高性能任务"));
    terminal.click("子智能体");
    await until(() => terminal.frame.includes("[子智能体]") && terminal.frame.includes("已委派的核查"));
    assert.doesNotMatch(terminal.frame, /未委派的高性能任务/);
    terminal.click("已委派的核查");
    await until(() => terminal.frame.includes("子智能体核查结果"));
    terminal.click("[切换任务]");
    await until(() => terminal.frame.includes("已委派的核查") && !terminal.frame.includes("子智能体核查结果"));
    assert.doesNotMatch(terminal.frame, /未委派的高性能任务/);
  } finally {
    terminal.app.unmount();
  }
});

test("files tab offers only tasks with files and omits empty file groups", async () => {
  const withFile = { id: "with-file", title: "报告交付", projectId: "a", project: "alpha", sessionId: "session-a",
    mode: "high", modeLabel: "高性能", reason: "交付", status: "completed", createdAt: "2026-12-01" } as const;
  const withoutFile = { ...withFile, id: "without-file", title: "仅口头汇报", sessionId: "session-b" };
  const initial: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0,
    activeTasks: 0, tasks: [withoutFile, withFile], stopping: false };
  const terminal = renderController(initial, async (call) => {
    if (call.action === "file-task-parents") return [withFile.id];
    if (call.action === "task-files") return call.value === withFile.id
      ? [{ path: "/project/report.pdf", relativePath: "report.pdf", delivered: true, inProcess: false }] : [];
    return { task: call.value === withFile.id ? withFile : withoutFile };
  });
  try {
    await until(() => terminal.frame.includes("仅口头汇报"));
    terminal.click("仅口头汇报");
    await until(() => terminal.frame.includes("分身过程"));
    terminal.click("文件");
    await until(() => terminal.frame.includes("[文件]") && terminal.frame.includes("报告交付"));
    assert.doesNotMatch(terminal.frame, /仅口头汇报/);
    terminal.click("报告交付");
    await until(() => terminal.frame.includes("report.pdf"));
    assert.match(terminal.frame, /交付文件/);
    assert.doesNotMatch(terminal.frame, /过程文件/);
    terminal.click("[切换任务]");
    await until(() => terminal.frame.includes("报告交付") && !terminal.frame.includes("report.pdf"));
    assert.doesNotMatch(terminal.frame, /仅口头汇报/);
  } finally {
    terminal.app.unmount();
  }
});

test("task and child details support dragging the scrollbar and jumping on its track", async () => {
  const task = { id: "long-task", projectId: "alpha", project: "alpha", title: "长任务", worker: { model: "worker-model" },
    mode: "high", modeLabel: "高性能", status: "running", reason: "任务开头", createdAt: "2026-12-01" } as const;
  const sample = Array.from({ length: 60 }, (_, index) => "记录 " + (index + 1)).join("\n\n");
  let childOutput = sample + "\n\n子智能体结尾";
  const terminal = renderController({
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 1, stopping: false, tasks: [task]
  }, async (call) => {
    assert.equal(call.action, "task");
    return { task, output: sample + "\n\n任务结尾",
      children: [{ id: "child", title: "长输出子智能体", model: "child-model", status: "running", output: childOutput }] };
  });
  try {
    await until(() => terminal.frame.includes(task.title));
    terminal.click(task.title);
    await until(() => terminal.frame.includes("[查看分身详情]"));
    terminal.click(task.title);
    terminal.click(task.title);
    await until(() => terminal.frame.includes("worker-model") && terminal.frame.includes("任务开头") && terminal.frame.includes("█"));
    assert.match(terminal.frame, /引导会话.*暂停.*停止任务/);
    const top = terminal.point("█");
    const bottom = { x: top.x, y: terminal.point("1-19/").y - 1 };
    terminal.pointer(0, bottom);
    terminal.pointer(0, bottom, "m");
    await until(() => terminal.frame.includes("任务结尾"));
    assert.doesNotMatch(terminal.frame, /任务开头/);

    const dragThumb = (target: { x: number; y: number }) => {
      const thumb = terminal.point("█");
      terminal.pointer(0, thumb);
      terminal.pointer(32, target);
      terminal.pointer(0, target, "m");
    };
    dragThumb(top);
    await until(() => terminal.frame.includes("任务开头"));
    terminal.click("[返回]");
    await until(() => terminal.frame.includes("长输出子智能体"));
    terminal.click("长输出子智能体");
    terminal.click("长输出子智能体");
    await until(() => terminal.frame.includes("[返回]") && terminal.frame.includes("█"));
    assert.match(terminal.frame, /child-model/);
    dragThumb({ ...bottom, x: bottom.x - 8 });
    await until(() => terminal.frame.includes("子智能体结尾"));
    childOutput += "\n\n新增输出";
    await until(() => terminal.frame.includes("新增输出"));
    dragThumb(top);
    await until(() => terminal.frame.includes("1-19/"));
    const counter = terminal.frame.match(/1-19\/\d+/)?.[0];
    assert.ok(counter);
    childOutput += "\n\n随后输出";
    await until(() => /1-19\/\d+/.test(terminal.frame) && !terminal.frame.includes(counter));
    assert.doesNotMatch(terminal.frame, /新增输出|随后输出/);
  } finally {
    terminal.app.unmount();
  }
});

test("finishing the viewed task resets the sidebar to the top of the overview with the next task", async () => {
  const task = { id: "follow", projectId: "alpha", project: "alpha", title: "跟进本次核查",
    mode: "quick", modeLabel: "快速", status: "running", reason: "核对", createdAt: "2026-12-01" } as const;
  const others = Array.from({ length: 9 }, (_, i) => ({ ...task, id: "other-" + i, title: "并行任务 " + i }));
  const state: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0,
    activeTasks: 10, stopping: false, tasks: [...others, task] };
  const terminal = renderController(state, async () => ({ task: state.tasks!.find((item) => item.id === task.id) }));
  try {
    await until(() => terminal.frame.includes("[下页]"));
    terminal.click("[下页]");
    await until(() => terminal.frame.includes(task.title));
    terminal.click(task.title);
    await until(() => terminal.frame.includes("[查看分身详情]"));
    terminal.stdin.write("主控草稿");
    state.tasks![0] = { ...others[0], status: "completed" };
    state.activeTasks = 9;
    await until(() => terminal.frame.includes("任务 9 ·") && terminal.frame.includes("主控草稿"));
    assert.match(terminal.frame, /查看分身详情/);
    state.tasks = [{ ...task, id: "next", title: "新启动的任务" }, { ...task, status: "completed" }, ...state.tasks!.slice(0, -1)];
    await until(() => terminal.frame.includes("在途任务 9") && terminal.frame.includes("新启动的任务"));
    assert.doesNotMatch(terminal.frame, /查看分身详情|\[上页\]/);
    assert.match(terminal.frame, /主控草稿/);
    terminal.click("[下页]");
    await until(() => terminal.frame.includes(task.title));
    terminal.click(task.title);
    await until(() => terminal.frame.includes("[查看分身详情]"));
    state.tasks[0] = { ...state.tasks[0], status: "completed" };
    state.activeTasks = 8;
    await until(() => terminal.frame.includes("任务 8 ·"));
    assert.match(terminal.frame, /查看分身详情/);
  } finally {
    terminal.app.unmount();
  }
});

test("a live task leaving the overview keeps its full-screen reader until the user returns", async () => {
  const task = { id: "old", projectId: "alpha", project: "alpha", title: "较早排队的任务",
    mode: "quick", modeLabel: "快速", status: "queued", reason: "核对", createdAt: "2026-12-01" } as const;
  const state: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0,
    activeTasks: 1, stopping: false, tasks: [task], tasksBefore: "earlier" };
  const terminal = renderController(state, async () => ({ task: state.tasks![0] ?? { ...task, status: "completed" },
    output: state.activeTasks ? "等待开始" : "历史任务输出" }));
  try {
    await until(() => terminal.frame.includes(task.title));
    terminal.click(task.title);
    await until(() => terminal.frame.includes("[查看分身详情]"));
    terminal.click("[查看分身详情]");
    await until(() => terminal.frame.includes("等待开始"));
    state.activeTasks = 0;
    state.tasks = [];
    await until(() => terminal.frame.includes("历史任务输出"));
    terminal.click("[返回]");
    await until(() => terminal.frame.includes("暂无在途任务") && terminal.frame.includes("[更早]"));
  } finally {
    terminal.app.unmount();
  }
});

test("right-click returns from task detail to activity and restores the scrolled overview", async () => {
  const task = { id: "task-a", projectId: "alpha", project: "alpha", title: "列表后的分身任务",
    mode: "quick", modeLabel: "快速", status: "completed", reason: "核对任务结果", createdAt: "2026-12-01" } as const;
  const tasks = [...Array.from({ length: 18 }, (_, index) => ({ ...task, id: `other-${index}`, title: `其他任务 ${index}` })), task];
  const terminal = renderController({
    conversation: [{ role: "assistant", content: "左侧主控消息" }], pending: null, notices: [],
    pendingApprovals: 0, activeTasks: 0, stopping: false, tasks
  }, async () => ({ task, output: "分身任务的输出" }));
  try {
    await until(() => terminal.frame.includes("[下页]"));
    terminal.click("[下页]");
    await until(() => terminal.frame.includes(task.title));
    assert.match(terminal.frame, /\[上页\]/);
    const position = terminal.point(task.title);
    terminal.click(task.title);
    await until(() => terminal.frame.includes("[查看分身详情]"));
    terminal.rightClick("左侧主控消息");
    terminal.click("[查看分身详情]");
    await until(() => terminal.frame.includes("分身任务的输出"));
    terminal.rightClick("分身任务的输出");
    await until(() => terminal.frame.includes("[查看分身详情]"));
    terminal.rightClick("[查看分身详情]");
    await until(() => terminal.frame.includes("[上页]") && !terminal.frame.includes("[查看分身详情]"));
    assert.deepEqual(terminal.point(task.title), position);
  } finally {
    terminal.app.unmount();
  }
});

test("right-click from a clone run restores the clone detail and its scroll position", async () => {
  const project = { id: "alpha", name: "克隆体项目", cwd: process.cwd(), fullAccessGranted: true };
  const clone: CloneSummary = { id: "clone-a", projectId: project.id, name: "定期维护", status: "active", running: 0, queued: 0,
    duty: Array.from({ length: 24 }, (_, index) => `维护内容 ${index + 1}`).join("\n") };
  const task = { id: "clone-run", projectId: project.id, project: project.name, cloneId: clone.id, title: "历史任务甲",
    mode: "quick", modeLabel: "快速", status: "completed", reason: "历史任务", createdAt: "2026-12-01" } as const;
  const older = { ...task, id: "older-clone-run", title: "更早的克隆体任务" };
  const pages: LocalCall[] = [];
  const terminal = renderController({
    conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false,
    projects: [project], currentProjectId: project.id, clones: [clone], tasks: [task]
  }, async (call) => {
    if (call.action === "clone-detail") return { clone, tasks: [task], tasksBefore: task.id };
    if (call.action === "task-history-page") {
      pages.push(call);
      return { tasks: [older], before: null };
    }
    return { task, output: "历史运行输出" };
  });
  try {
    await until(() => terminal.frame.includes("[总览]"));
    terminal.click("项目");
    await until(() => terminal.frame.includes("[克隆体]"));
    terminal.click("[克隆体]");
    await until(() => terminal.frame.includes(clone.name));
    terminal.click(clone.name);
    await until(() => terminal.frame.includes("维护内容 1") && terminal.frame.includes("█"));
    const thumb = terminal.point("█");
    const lowerTrack = { x: thumb.x, y: terminal.point("1-19/").y - 1 };
    terminal.pointer(0, lowerTrack);
    terminal.pointer(0, lowerTrack, "m");
    await until(() => terminal.frame.includes("[历史任务甲]"));
    const position = terminal.point("[历史任务甲]");
    terminal.click("[历史任务甲]");
    await until(() => terminal.frame.includes("历史运行输出"));
    terminal.rightClick("历史运行输出");
    await until(() => terminal.frame.includes("[历史任务甲]"));
    assert.deepEqual(terminal.point("[历史任务甲]"), position);
    assert.deepEqual(pages, []);
    terminal.click("[更早]");
    await until(() => terminal.frame.includes("更早的克隆体任务"));
    assert.deepEqual(pages, [{ action: "task-history-page", value: task.id, id: clone.id }]);
    terminal.click("[较新]");
    await until(() => terminal.frame.includes("[历史任务甲]"));
    assert.deepEqual(terminal.point("[历史任务甲]"), position);
    terminal.rightClick("[历史任务甲]");
    await until(() => terminal.frame.includes("[＋ 新建克隆体]"));
    terminal.rightClick("定期维护");
    await until(() => terminal.frame.includes("[克隆体]"));
  } finally {
    terminal.app.unmount();
  }
});

test("general authorization and tool approvals appear automatically, in order, without losing draft text", async () => {
  const state: LocalSnapshot = { conversation: [], pending: null, notices: [], pendingApprovals: 0,
    activeTasks: 0, stopping: false, approvals: [] };
  const calls: LocalCall[] = [];
  const terminal = renderController(state, async request => {
    calls.push(request);
    state.approvals = state.approvals!.filter(item => item.id !== (request.id ?? request.value));
    state.pendingApprovals = state.approvals.length;
    return true;
  });
  try {
    await until(() => terminal.frame.includes("主控就绪"));
    terminal.stdin.write("保留输入");
    await until(() => terminal.frame.includes("保留输入"));
    state.activeTasks = 2;
    state.pendingApprovals = 2;
    state.approvals = [
      { id: "general-t", kind: "general-access", project: "通用任务", taskId: "t", tool: "完全访问", preview: "包含后续定时任务" },
      { id: "2", project: "alpha", taskId: "a", tool: "web_search", preview: "本次联网检索" }
    ];
    await until(() => terminal.frame.includes("授权通用任务完全访问？"));
    assert.ok(terminal.frame.includes("[仅工作区]"));
    assert.ok(terminal.frame.includes("包含后续定时任务"));
    terminal.click("[授权]");
    await until(() => terminal.frame.includes("本次联网检索"));
    assert.deepEqual(calls, [{ action: "authorize-general", value: "full", id: "general-t", permissions: {} }]);
    terminal.click("[允许]");
    await until(() => terminal.frame.includes("保留输入"));
    assert.deepEqual(calls[1], { action: "approve", value: "2" });
    state.pendingApprovals = 1;
    state.approvals = [{ id: "3", project: "通用任务", taskId: "t", tool: "read_file", preview: "从其他终端处理" }];
    await until(() => terminal.frame.includes("从其他终端处理"));
    state.pendingApprovals = 0;
    state.approvals = [];
    await until(() => terminal.frame.includes("保留输入"));
    assert.equal(calls.length, 2);
  } finally { terminal.app.unmount(); }
});

test("terminal selects a project task, copies only dragged text, and confirms shutdown", { timeout: 10000 }, async (t) => {
  enableTestColor(t, 3);
  let copied = "";
  const clipboard = t.mock.method(childProcess, "execFile", (_command, _args, _options, done) => {
    const stdin = new PassThrough();
    stdin.setEncoding("utf8");
    stdin.on("data", (text) => { copied += text; });
    stdin.on("end", () => done(null));
    return { stdin };
  });
  syncBuiltinESMExports();
  const task = { id: "task-1", projectId: "alpha", project: "alpha", mode: "high", modeLabel: "高性能", status: "running",
    reason: "交付代码改动，需要验证", createdAt: "2026-12-01" } as const;
  const second = { ...task, id: "task-2", projectId: "beta", project: "beta", mode: "quick", modeLabel: "快速", status: "queued" } as const;
  const initial: LocalSnapshot = {
    conversation: [{ role: "assistant", content: "上次的对话" }],
    pending: null, notices: [], pendingApprovals: 1, activeTasks: 2, stopping: false, tasks: [second, task], projectCount: 3,
    approvals: [{ id: "1", project: "alpha", taskId: task.id, tool: "execute", preview: "审批参数详情" }]
  };
  const calls: LocalCall[] = [];
  let output = "选中这段 独立输出";
  const terminal = renderController(initial, async (call) => {
    if (call.action === "task") {
      if (call.value === second.id) return { task: second };
      assert.equal(call.value, task.id);
      return { task, activity: "工具 · reader", operations: [
        { at: "", label: "read_file", status: "开始", detail: "任务资料.md" },
        { at: "", label: "read_file", status: "完成" },
        { at: "", label: "agent_run", status: "开始" },
      ], children: [{ id: "child", title: "资料核查", status: "running", progress: "正在整理", output, operations: [
        { at: "", label: "grep", status: "完成", detail: "查找关键词" },
        { at: "", label: "list_files", status: "完成" },
      ] }] };
    }
    if (call.action === "task-files") return [{ path: `/projects/${call.value}/report.pdf`, relativePath: `${call.value}-report.pdf`, delivered: true, inProcess: false }];
    calls.push(call);
    if (call.action === "deny") {
      initial.approvals = [];
      initial.pendingApprovals = 0;
      return true;
    }
    return { confirmation: "token", activeTasks: 2 };
  });
  const { app, stdin, point, click } = terminal;
  const exited = app.waitUntilExit();
  try {
    await until(() => terminal.frame.includes("审批参数详情"));
    terminal.click("[稍后]");
    await until(() => terminal.frame.includes("[关闭后台]") && terminal.frame.includes("上次的对话"));
    assert.ok(point("待你处理").y < point("在途任务 2").y);
    assert.equal(point("待审批", "alpha").x, point("排队中").x);
    assert.ok(terminal.styled("排队中", "38;2;246;200;111"));
    assert.equal(terminal.styled("排队中", "2"), false);
    assert.ok(terminal.styled("待审批", "38;2;246;200;111"));
    click("待审批 1");
    await until(() => terminal.frame.includes("#1 alpha"));
    click("#1 alpha");
    await until(() => terminal.frame.includes("审批参数详情"));
    const approval = point("审批详情");
    assert.ok(approval.x > 20 && approval.y > 6);
    assert.ok(point("[拒绝]").y > point("审批参数详情").y);
    terminal.rightClick("[拒绝]");
    click("[拒绝]");
    await until(() => terminal.frame.includes("已拒绝，决定已返回任务"));
    assert.deepEqual(calls.shift(), { action: "deny", value: "1" });
    click("总览");
    await until(() => /alpha +运行中/.test(terminal.frame));
    assert.ok(terminal.styled("运行中", "38;2;120;216;139"));
    click("alpha");
    await until(() => terminal.frame.includes("工具 · reader"));
    assert.match(terminal.frame, /\[总览\] 子智能体 项目 文件/);
    click("[查看分身详情]");
    await until(() => terminal.frame.includes("操作记录") && terminal.frame.includes("03 · agent_run"));
    assert.match(terminal.frame, /01 · read_file · 开始[\s\S]*任务资料\.md[\s\S]*02 · read_file · 完成/);
    assert.doesNotMatch(terminal.frame, /工具 · reader/);
    click("[返回]");
    await until(() => terminal.frame.includes("工具 · reader"));
    assert.match(terminal.frame, /上次的对话/);
    click("文件");
    await until(() => terminal.frame.includes("task-1-report.pdf"));
    click("task-1-report.pdf");
    await until(() => terminal.frame.includes("/projects/task-1/report.pdf"));
    const file = point("文件路径");
    assert.ok(file.x > 20 && file.y > 6);
    assert.ok(point("[返回]").y > point("/projects/task-1/report.pdf").y);
    terminal.rightClick("/projects/task-1/report.pdf");
    await until(() => terminal.frame.includes("[关闭后台]") && terminal.frame.includes("task-1-report.pdf"));
    click("总览");
    await until(() => /beta +排队中/.test(terminal.frame));
    click("beta");
    await until(() => terminal.frame.includes("分身过程") && /beta +排队中/.test(terminal.frame));
    click("文件");
    await until(() => terminal.frame.includes("task-2-report.pdf"));
    assert.doesNotMatch(terminal.frame, /task-1-report/);
    click("总览");
    await until(() => /alpha +运行中/.test(terminal.frame));
    click("alpha");
    await until(() => /资料核查 +运行中/.test(terminal.frame));
    click("子智能体");
    await until(() => terminal.frame.includes("[子智能体]") && /资料核查 +运行中/.test(terminal.frame));
    stdin.write("保留草稿");
    await until(() => terminal.frame.includes("保留草稿"));
    click("资料核查");
    await until(() => terminal.styled("资料核查", "48;5;238"));
    assert.match(terminal.frame, /保留草稿/);
    click("资料核查");
    await until(() => terminal.frame.includes("选中这段 独立输出"));
    assert.match(terminal.frame, /01 · grep · 完成[\s\S]*02 · list_files · 完成/);
    assert.doesNotMatch(terminal.frame, /保留草稿/);
    stdin.write("\x7f");
    const { x, y } = point("独立输出");
    const last = x + displayWidth("独立输出") - 1;
    stdin.write(`\x1b[<0;${x};${y}M`);
    stdin.write(`\x1b[<32;${last};${y}M`);
    stdin.write(`\x1b[<0;${last};${y}m`);
    await until(() => copied === "独立输出");
    output += "\n新输出";
    await until(() => terminal.frame.includes("新输出"));
    terminal.rightClick("独立输出");
    await until(() => terminal.frame.includes("上次的对话") && /资料核查 +运行中/.test(terminal.frame));
    assert.match(terminal.frame, /保留草稿/);
    click("[关闭后台]");
    await until(() => terminal.frame.includes("[确认关闭]") && calls[0]?.action === "confirm-stop");
    const shutdown = point("关闭 SuperAgent 后台？");
    assert.ok(shutdown.x > 20 && shutdown.y > 6);
    assert.ok(point("[确认关闭]").y > point("中断 2 个在途任务").y);
    stdin.write("\r");
    await until(() => !terminal.frame.includes("[确认关闭]"));
    assert.deepEqual(calls.map((call) => call.action), ["confirm-stop"]);

    click("[关闭后台]");
    await until(() => terminal.frame.includes("[确认关闭]") && calls.length === 2);
    click("[取消]");
    await until(() => terminal.frame.includes("[关闭后台]") && !terminal.frame.includes("[确认关闭]"));
    assert.deepEqual(calls.map((call) => call.action), ["confirm-stop", "confirm-stop"]);

    click("[关闭后台]");
    await until(() => terminal.frame.includes("[确认关闭]") && calls.length === 3);
    click("[确认关闭]");
    await until(() => calls.length === 4);
    assert.deepEqual(calls[3], { action: "stop", value: "token" });
    await exited;
  } finally {
    app.unmount();
    clipboard.mock.restore();
    syncBuiltinESMExports();
  }
});

function renderController(initial: LocalSnapshot = {
  conversation: [], pending: null, notices: [], pendingApprovals: 0, activeTasks: 0, stopping: false, tasks: []
}, call: (call: LocalCall) => Promise<unknown> = async () => undefined, openingProject?: ProjectRegistration, startedService = false) {
  let disconnected = false;
  const connection = { startedService, pid: 1, async snapshot() {
    if (disconnected) throw new Error("offline");
    return structuredClone(initial);
  }, async call<T>(request: LocalCall) { return await call(request) as T; } };
  const stdin = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {}, ref() {}, unref() {} });
  let frame = "";
  let ansiFrame = "";
  const stdout = Object.assign(new Writable({
    write(chunk, _encoding, callback) {
      const raw = chunk.toString();
      const text = stripVTControlCharacters(raw);
      if (text.trim()) {
        frame = text;
        ansiFrame = raw;
      }
      callback();
    }
  }), { isTTY: true, columns: 120, rows: 24 });
  const app = render(React.createElement(TuiApp, { cwd: process.cwd(), env: {}, session, initialTrusted: true,
    superagent: { permissions: {}, initial: structuredClone(initial), connection, openingProject } }),
    { stdin, stdout, stderr: stdout, debug: true, patchConsole: false, exitOnCtrlC: false });
  function point(label: string, onRow = label) {
    const rows = frame.split("\n");
    const y = rows.findIndex((row) => row.includes(label) && row.includes(onRow));
    assert.ok(y >= 0, frame);
    return { x: displayWidth(rows[y].slice(0, rows[y].indexOf(label))) + 1, y: y + 1 };
  }
  function click(label: string) {
    mouse(label, 0);
    mouse(label, 0, "m");
  }
  function rightClick(label: string) {
    const pointInFrame = point(label);
    pointer(2, pointInFrame);
    pointer(2, pointInFrame, "m");
  }
  function mouse(label: string, code: number, final = "M") {
    pointer(code, point(label), final);
  }
  function pointer(code: number, { x, y }: { x: number; y: number }, final = "M") {
    stdin.write(`\x1b[<${code};${x};${y}${final}`);
  }
  function styled(label: string, code: string) {
    return Array.from(ansiFrame.matchAll(/((?:\x1b\[[0-9;]*m)+)([^\x1b]+)/g)).some(([, styles, text]) =>
      text.startsWith(label) && styles.includes(`\x1b[${code}m`));
  }
  function resize(columns: number, rows: number) {
    Object.assign(stdout, { columns, rows });
    stdout.emit("resize");
  }
  return { app, stdin, setDisconnected(value: boolean) { disconnected = value; }, get frame() { return frame; }, point, click, rightClick, mouse, pointer, styled, resize };
}

function enableTestColor(t: TestContext, level: 2 | 3 = 2) {
  const previous = chalk.level;
  chalk.level = level;
  t.after(() => { chalk.level = previous; });
}

async function until(check: () => boolean) {
  const deadline = Date.now() + 3000;
  while (!check()) {
    if (Date.now() >= deadline) throw new Error("等待终端界面变化超时。");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await new Promise((resolve) => setTimeout(resolve, 35));
}
