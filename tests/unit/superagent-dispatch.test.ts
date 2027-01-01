import assert from "node:assert/strict";
import test from "node:test";
import { dispatchHistoryRow, dispatchReceiptText, unverifiedDispatch } from "../../src/superagent/dispatch-receipt.ts";
import type { DispatchReceipt } from "../../src/superagent/local-protocol.ts";

const started: DispatchReceipt = {
  taskId: "231dc427-725a-4212-9623-2f885001b593", title: "核对 v1.2 依赖", status: "starting",
  cloneName: "依赖维护", project: "测试", mode: "quick", reason: "只读"
};
const queued: DispatchReceipt = {
  ...started, taskId: "27a922fd-b868-47ef-ac61-7951c1ea41c9", title: "整理变更",
  status: "queued", queueReason: "等待通用任务授权"
};

test("dispatch claims require a current receipt across formats, clone names and languages", () => {
  for (const claim of [
    dispatchReceiptText(started), dispatchReceiptText(queued),
    "「复核」已交给分身处理。", "先检查结果。\n\n**「复核」已交给通用克隆体处理。**",
    "好的，我已将任务交给项目默认克隆体。", "我让分身专门再查一遍。", "「复核」待确认并发",
    "检查已经在进行了。 · 任务 " + started.taskId, "我已经安排了一个分身。", "影分身已排队。",
    "1. I've dispatched the task.", "The task was queued."
  ]) assert.equal(unverifiedDispatch(claim, []), true, claim);
});

test("each reported task must match its own ID, title and dispatch state", () => {
  const both = [started, queued];
  const batch = both.map(dispatchReceiptText).join("\n");
  assert.equal(unverifiedDispatch(batch, both), false);
  assert.equal(unverifiedDispatch(batch, [started]), true);
  assert.equal(unverifiedDispatch(batch.replace(queued.taskId, started.taskId), both), true);
  assert.equal(unverifiedDispatch("「整理变更」已交给分身处理。", both), true);
  assert.equal(unverifiedDispatch("已派发「整理变更」。", both), true);
  assert.equal(unverifiedDispatch("任务已启动。", [queued]), true);
  assert.equal(unverifiedDispatch("已派发核查。编号 " + queued.taskId, [started]), true);
  assert.equal(unverifiedDispatch("已派发核查。编号 " + started.taskId, [started]), false);
  assert.equal(unverifiedDispatch("「整理变更」已排队。", [queued]), false);
  assert.equal(unverifiedDispatch("已派发。", [{ ...queued, status: "confirmation_required" }]), true);
});

test("references to earlier work, explanations and plans do not trigger dispatch", () => {
  for (const reply of [
    "「已派发」是任务创建成功的回执。", "你上次的「复核」已交给分身处理，当前已完成。",
    "还没有派发。", "我可以把任务交给分身，你要先看方案吗？", "已启动服务。",
    "查询结果显示任务 ID " + started.taskId + " 已完成。", "I can dispatch this when you are ready."
  ]) assert.equal(unverifiedDispatch(reply, []), false, reply);
});

test("model context distinguishes real and unconfirmed earlier receipts without editing the archive", () => {
  const content = dispatchReceiptText(started);
  const row = { role: "assistant" as const, content, timelineLabel: "派发 「核对 v1.2 依赖」" };
  const known = dispatchHistoryRow(row).content;
  assert.ok(known.includes(started.title) && known.includes(started.taskId));
  assert.doesNotMatch(known, /已交给/);
  const unverified = dispatchHistoryRow({ role: "assistant", content: content + "\n补充说明" }).content;
  assert.match(unverified, /未经确认.*\n补充说明/);
  assert.ok(!unverified.includes(started.taskId));
  assert.equal(row.content, content);
  assert.equal(dispatchHistoryRow({ role: "user", content }).content, content);
  assert.equal(dispatchHistoryRow({ ...row, taskId: started.taskId }).content, content);
});
