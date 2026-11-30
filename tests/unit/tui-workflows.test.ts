import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  boundedIndex,
  buildGuidePrompt,
  createCoalescedAsyncRunner,
  isImmediateTuiCommand,
  isStopGuidance,
  prependQueuedPrompt,
  promoteQueuedPrompt,
  rememberRecentFile,
  removeQueuedPrompt,
  resolveTuiExitAction,
  takeQueuedPrompt
} from "../../src/cli/tui/workflows.ts";

test("TUI forwards the active turn signal to shell and slash commands", async () => {
  const appDir = path.resolve("src/cli/tui");
  const files = await fs.readdir(appDir);
  const sources = await Promise.all(
    files
      .filter((name) => name === "app.ts" || name.startsWith("app-"))
      .map((name) => fs.readFile(path.join(appDir, name), "utf8"))
  );
  const source = sources.join("\n");

  assert.match(source, /approvalCallback: askApproval,\s+signal,\s+trusted/);
  assert.match(source, /setModelCallback: switchModel,\s+signal,\s+trusted/);
});

test("queue workflow helpers remove, promote, and take focused prompts", () => {
  const queue = ["first", "second", "third"];

  const removed = removeQueuedPrompt(queue, 1);
  const promoted = promoteQueuedPrompt(queue, 2);
  const taken = takeQueuedPrompt(queue, 0);

  assert.deepEqual(removed, {
    prompts: ["first", "third"],
    removed: "second",
    index: 1
  });
  assert.deepEqual(promoted, {
    prompts: ["third", "first", "second"],
    promoted: "third",
    index: 0
  });
  assert.deepEqual(taken, {
    prompts: ["second", "third"],
    prompt: "first",
    index: 0
  });
  assert.deepEqual(prependQueuedPrompt(queue, "guide now", 3), ["guide now", "first", "second"]);
});

test("reordering or taking a TUI prompt preserves its submitted execution mode", () => {
  const quick = { prompt: "check a file", quickMode: true };
  const high = { prompt: "review the project", quickMode: false };
  const promoted = promoteQueuedPrompt([quick, high], 1);
  assert.deepEqual(promoted.prompts, [high, quick]);
  assert.equal(takeQueuedPrompt(promoted.prompts, 0).prompt, high);
  assert.equal(isImmediateTuiCommand("/mode high"), true);
});

test("recent files are normalized, de-duplicated, and bounded", () => {
  const recent = rememberRecentFile(["src/old.js", "docs/readme.md"], "@src\\old.js");
  const bounded = rememberRecentFile(["a", "b", "c"], "d", 2);

  assert.deepEqual(recent, ["src/old.js", "docs/readme.md"]);
  assert.deepEqual(bounded, ["d", "a"]);
});

test("bounded index is stable for empty and out-of-range lists", () => {
  assert.equal(boundedIndex([], 4), 0);
  assert.equal(boundedIndex(["a", "b"], 8), 1);
  assert.equal(boundedIndex(["a", "b"], -2), 0);
});

test("busy-safe TUI commands can run immediately instead of entering the prompt queue", () => {
  assert.equal(isImmediateTuiCommand("/queue"), true);
  assert.equal(isImmediateTuiCommand("/guide focus on tests"), true);
  assert.equal(isImmediateTuiCommand("/goal pause"), true);
  assert.equal(isImmediateTuiCommand("/status"), true);
  assert.equal(isImmediateTuiCommand("/run npm test"), false);
  assert.equal(isImmediateTuiCommand("please inspect"), false);
});

test("coalesced async runner bounds overlapping polls and performs one trailing refresh", async () => {
  const gates = [deferred(), deferred()];
  let calls = 0;
  let active = 0;
  let maxActive = 0;
  const runner = createCoalescedAsyncRunner(async () => {
    const index = calls;
    calls += 1;
    active += 1;
    maxActive = Math.max(maxActive, active);
    await gates[index].promise;
    active -= 1;
  });

  const first = runner.run();
  const duplicateA = runner.run();
  const duplicateB = runner.run();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(duplicateA, first);
  assert.equal(duplicateB, first);

  gates[0].resolve();
  await first;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 2);
  assert.equal(maxActive, 1);

  gates[1].resolve();
  await new Promise((resolve) => setImmediate(resolve));
  runner.dispose();
  assert.equal(runner.active, false);
});

test("TUI exit action offers a force path after background cancellation stalls", () => {
  assert.equal(resolveTuiExitAction({ confirmed: false, backgroundCount: 2 }), "confirm");
  assert.equal(resolveTuiExitAction({ confirmed: true, backgroundCount: 2 }), "cancel-background");
  assert.equal(resolveTuiExitAction({ confirmed: true, backgroundExitPending: true, backgroundCount: 2 }), "force");
  assert.equal(resolveTuiExitAction({ confirmed: true, backgroundCount: 0 }), "exit");
});

function deferred() {
  let resolve;
  const promise = new Promise((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

test("guide prompts preserve active-turn context without changing the visible queue order", () => {
  const prompt = buildGuidePrompt("Prefer the smallest patch.", "Fix the failing TUI scroll test.");

  assert.match(prompt, /User guidance/);
  assert.match(prompt, /Prefer the smallest patch/);
  assert.match(prompt, /Original active prompt/);
  assert.match(prompt, /Fix the failing TUI scroll test/);
});

test("guide stop phrases cancel instead of creating a continuation prompt", () => {
  assert.equal(isStopGuidance("停止"), true);
  assert.equal(isStopGuidance("stop"), true);
  assert.equal(isStopGuidance("取消当前任务。"), true);
  assert.equal(isStopGuidance("停止重复但继续检查测试"), false);
  assert.equal(isStopGuidance("focus on tests"), false);
});
