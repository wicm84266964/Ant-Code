import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { persistTuiPermissionCycle } from "../../src/cli/tui/permission-cycle.ts";
import { enableGoalState } from "../../src/core/goal.ts";
import { createSession } from "../../src/core/session.ts";
import {
  getPopoverStack,
  hasMouseSequence,
  mousePointerEvents,
  mouseWheelDirection,
  mouseWheelDirections,
  mouseWheelEvents,
  pageScrollDirections,
  rawScrollEvents,
  rawBackspacePresses,
  rawDraftEditOperations,
  rawDeletionEvents,
  rawCtrlCPresses,
  rawDeletePresses,
  rawCtrlOPresses,
  rawShiftTabPresses,
  resolveCtrlCExit,
  resolveEscInterrupt,
  shouldUseScrollbackMode,
  topPopover
} from "../../src/cli/tui/interaction.ts";

test("popover stack reports the highest active interaction first for cancellation", () => {
  const state = {
    slashPalette: { commands: [] },
    fileMention: { fragment: "src" },
    modelPickerOpen: true,
    commandPanel: { kind: "help" },
    mode: "approval",
    pendingApproval: { toolName: "edit_file" }
  };

  assert.deepEqual(getPopoverStack(state).map((item) => item.kind), ["slash", "file", "model", "command", "approval"]);
  assert.equal(topPopover(state).kind, "approval");
});

test("Ctrl+C requires a second press inside the confirmation window", () => {
  const first = resolveCtrlCExit({ now: 1000, windowMs: 2000 });
  const second = resolveCtrlCExit({ now: 2500, confirmationUntil: first.nextConfirmationUntil, windowMs: 2000 });
  const expired = resolveCtrlCExit({ now: 4001, confirmationUntil: first.nextConfirmationUntil, windowMs: 2000 });

  assert.equal(first.confirmed, false);
  assert.equal(first.message, "再次按 Ctrl+C 退出");
  assert.equal(second.confirmed, true);
  assert.equal(expired.confirmed, false);
});

test("Esc requires a second press inside the interrupt confirmation window", () => {
  const first = resolveEscInterrupt({ now: 1000, windowMs: 2000 });
  const second = resolveEscInterrupt({ now: 2500, confirmationUntil: first.nextConfirmationUntil, windowMs: 2000 });
  const expired = resolveEscInterrupt({ now: 4001, confirmationUntil: first.nextConfirmationUntil, windowMs: 2000 });

  assert.equal(first.confirmed, false);
  assert.equal(first.message, "再次按 Esc 中断当前轮次");
  assert.equal(second.confirmed, true);
  assert.equal(expired.confirmed, false);
});

test("mouse wheel SGR events resolve to transcript scroll directions", () => {
  assert.equal(mouseWheelDirection("[<64;40;12M"), 1);
  assert.equal(mouseWheelDirection("\u001b[<65;40;12M"), -1);
  assert.equal(mouseWheelDirection("\u001b[<80;40;12M"), 1);
  assert.equal(mouseWheelDirection("\u001b[<81;40;12M"), -1);
  assert.equal(mouseWheelDirection("\u001b[<96;40;12M"), 1);
  assert.equal(mouseWheelDirection("\u001b[<97;40;12M"), -1);
  assert.equal(mouseWheelDirection("\u001b[<66;40;12M"), 0);
  assert.equal(mouseWheelDirection("[<0;40;12M"), 0);
});

test("mouse wheel parser handles raw stdin chunks and legacy X10 encoding", () => {
  assert.deepEqual(mouseWheelDirections("a\u001b[<64;40;12M\u001b[<65;40;12Mb"), [1, -1]);
  assert.deepEqual(mouseWheelDirections("\u001b[M`!!\u001b[Ma!!"), [1, -1]);
  assert.deepEqual(mouseWheelDirections("\u001b[64;40;12M\u001b[65;40;12M"), [1, -1]);
  assert.deepEqual(mouseWheelEvents("\u001b[<64;40;12M")[0], {
    direction: 1,
    x: 40,
    y: 12,
    encoding: "sgr"
  });
});

test("raw scroll parser keeps incomplete mouse chunks for the next stdin data event", () => {
  const first = rawScrollEvents("\u001b[<64;40");
  assert.deepEqual(first.wheelDirections, []);
  assert.equal(first.remainder, "\u001b[<64;40");

  const second = rawScrollEvents(`${first.remainder};12M`);
  assert.deepEqual(second.wheelDirections, [1]);
  assert.equal(second.remainder, "");
});

test("mouse sequence detector catches non-wheel mouse reports", () => {
  assert.equal(hasMouseSequence("\u001b[<35;40;12M"), true);
  assert.equal(hasMouseSequence("\u001b[0;40;12M"), true);
  assert.equal(hasMouseSequence("plain text"), false);
});

test("mouse click parser distinguishes primary and secondary buttons", () => {
  assert.deepEqual(mousePointerEvents("\u001b[<0;40;12M"), [{
    kind: "press",
    button: 0,
    x: 40,
    y: 12,
    encoding: "sgr"
  }]);
  assert.deepEqual(mousePointerEvents("\u001b[<0;40;12m"), [{
    kind: "release",
    button: 0,
    x: 40,
    y: 12,
    encoding: "sgr"
  }]);
  assert.deepEqual(mousePointerEvents("\u001b[<32;40;14M"), [{
    kind: "drag",
    button: 0,
    x: 40,
    y: 14,
    encoding: "sgr"
  }]);
  assert.deepEqual(mousePointerEvents("\u001b[<35;40;12M"), [{
    kind: "move", button: 3, x: 40, y: 12, encoding: "sgr"
  }]);
  assert.deepEqual(mousePointerEvents("\u001b[<2;40;12M\u001b[<2;40;12m"), [
    { kind: "press", button: 2, x: 40, y: 12, encoding: "sgr" },
    { kind: "release", button: 2, x: 40, y: 12, encoding: "sgr" }
  ]);
  assert.deepEqual(mousePointerEvents("\u001b[<64;40;12M"), []);
});

test("raw terminal fallback recognizes page scroll and Ctrl+C sequences", () => {
  assert.deepEqual(pageScrollDirections("\u001b[5~\u001b[6~"), [1, -1]);
  assert.deepEqual(pageScrollDirections("[5;1:1~\u001b[6;5~"), [1, -1]);
  assert.deepEqual(pageScrollDirections("\u001b[5;1:3~\u001b[6;1:2~"), [-1]);
  assert.equal(rawCtrlCPresses("\x03"), 1);
  assert.equal(rawCtrlCPresses("a\x03b\x03"), 2);
  assert.equal(rawCtrlOPresses("\x0f"), 1);
  assert.equal(rawCtrlOPresses("a\x0fb\x0f"), 2);
  assert.equal(rawShiftTabPresses("\u001b[Z"), 1);
  assert.equal(rawShiftTabPresses("a\u001b[Zb\u001b[1;2Z"), 2);
  assert.equal(rawShiftTabPresses("\u001b[1;2\t"), 1);
  assert.equal(rawShiftTabPresses("\u001b[9;2u\u001b[9;2~\u001b[\t"), 3);
  assert.equal(rawBackspacePresses("\x7f"), 1);
  assert.equal(rawBackspacePresses("a\x08b\x7f"), 2);
  assert.equal(rawBackspacePresses("\u001b[127;1u"), 1);
  assert.equal(rawBackspacePresses("\u001b[8;1u"), 1);
  assert.equal(rawDeletePresses("\u001b[3~"), 1);
  assert.equal(rawDeletePresses("\u001b[3;1:1~"), 1);
  assert.equal(rawDeletePresses("a\u001b[3;5~b\u001b[3~"), 2);
  assert.deepEqual(rawDeletionEvents("\x08"), ["backward"]);
  assert.deepEqual(rawDeletionEvents("\x7f"), ["backward"]);
  assert.deepEqual(rawDeletionEvents("\u001b[127;1u"), ["backward"]);
  assert.deepEqual(rawDeletionEvents("\u001b[3~"), ["forward"]);
  assert.deepEqual(rawDeletionEvents("\x7f\u001b[3;1:1~"), ["backward", "forward"]);
  assert.deepEqual(rawDeletionEvents("a\x7f"), ["backward"]);
  assert.deepEqual(rawDeletionEvents("\u001b\x7f"), ["backward-word"]);
  assert.deepEqual(rawDeletionEvents("\u001b[127;5u"), ["backward-word"]);
  assert.deepEqual(rawDeletionEvents("\u001b[3;3~"), ["forward-word"]);
  assert.deepEqual(rawDeletionEvents("\u001b[127;1:3u"), ["ignore"]);
  assert.deepEqual(rawDeletionEvents("\u001b[3;1:3~"), ["ignore"]);
  assert.deepEqual(rawDraftEditOperations("ab\x7fc"), [
    { type: "insert", text: "ab" },
    { type: "backward" },
    { type: "insert", text: "c" }
  ]);
  assert.equal(rawDraftEditOperations("\u001b[A\x7f"), null);
});

test("native scrollback mode is disabled when the TUI owns scroll layout", () => {
  assert.equal(shouldUseScrollbackMode(18), false);
  assert.equal(shouldUseScrollbackMode(32), false);
  assert.equal(shouldUseScrollbackMode(33), false);
  assert.equal(shouldUseScrollbackMode(48), false);
  assert.equal(shouldUseScrollbackMode(48, { nativeScrollback: true }), true);
  assert.equal(shouldUseScrollbackMode(48, { nativeScrollback: true, pinnedSidePanel: true }), false);
  assert.equal(shouldUseScrollbackMode(24, { nativeScrollback: true, streamActive: true }), false);
  assert.equal(shouldUseScrollbackMode(0), false);
});

test("TUI permission cycle refuses to switch while Goal is enabled", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "goal-tui-cycle-"));
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      id: "tui-goal",
      model: "mock-model",
      content: [{ type: "text", text: "ready" }],
      toolCalls: [],
      stopReason: "stop"
    }));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(undefined);
    });
  });
  const port = server.address().port;
  const env = {
    LAB_MODEL_GATEWAY_URL: `http://127.0.0.1:${port}/v1/chat`,
    LAB_MODEL_GATEWAY_PROTOCOL: "lab-agent-gateway",
    LAB_AGENT_MODEL: "mock-model",
    LAB_AGENT_NETWORK_MODE: "offline",
    LAB_AGENT_TRANSCRIPT_ENABLED: "true"
  };
  try {
    const { runSessionTurn } = await import("../../src/core/session.ts");
    const session = await createSession({ cwd, mode: "interactive", env, fullAccess: true });
    await runSessionTurn(session, { prompt: "seed metadata", env });
    session.goal = enableGoalState({
      text: "ship dashboard goal mode",
      previousPermissionMode: "plan"
    });
    const { persistSessionSnapshot } = await import("../../src/core/session.ts");
    await persistSessionSnapshot(session, { env });
    const armed = await createSession({ cwd, mode: "interactive", env, resume: session.id, resumeFullContext: true });
    assert.equal(armed.goal.enabled, true);
    await assert.rejects(
      () => persistTuiPermissionCycle(armed, "plan", { env }),
      (error: { code?: string }) => error?.code === "GOAL_PERMISSION_LOCKED"
    );
    const resumed = await createSession({ cwd, mode: "interactive", env, resume: session.id, resumeFullContext: true });
    assert.equal(resumed.goal.enabled, true);
    assert.equal(resumed.permissionMode, "fullAccess");
  } finally {
    await new Promise((resolve) => server.close(() => resolve(undefined)));
  }
});
