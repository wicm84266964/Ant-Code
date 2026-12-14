import assert from "node:assert/strict";
import test from "node:test";
import { cloneInbox } from "../../src/superagent/clone-inbox.ts";

test("clone batches ready members once and ignores detached jobs", async () => {
  const inbox = cloneInbox(new AbortController().signal);
  const start = { type: "subagent_group_started", groupId: "group", wakeParent: true, waitFor: "any" };
  inbox.accept({ ...start, taskId: "skip", waitFor: "none" });
  inbox.accept({ ...start, taskId: "solo", wakeParent: false });
  for (const taskId of ["a", "b"]) inbox.accept({ ...start, taskId });
  const first = { type: "subagent_delivery", taskId: "a", wakePrompt: "FIRST" };
  inbox.accept(first);
  assert.equal(inbox.accept(first), undefined);
  inbox.accept({ type: "subagent_delivery_failed", taskId: "b", message: "failed" });
  assert.match(await inbox.next(), /FIRST[\s\S]+failed[\s\S]+已返回 2\/2/);
  assert.equal(await inbox.next(), undefined);
});

test("aborting a waiting clone releases its queue slot", async () => {
  const controller = new AbortController();
  const inbox = cloneInbox(controller.signal);
  inbox.accept({ type: "subagent_group_started", taskId: "c", wakeParent: true, waitFor: "all" });
  const waiting = inbox.next();
  controller.abort();
  await assert.rejects(waiting, { name: "AbortError" });
});
