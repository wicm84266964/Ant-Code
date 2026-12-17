import assert from "node:assert/strict";
import test from "node:test";
import {
  limitResumeContextMessages,
  restoreAttachmentContext,
  limitRestoredContextToPromptBudget,
  selectResumeArchiveChunks
} from "../../src/core/session-resume.ts";

test("older attachment placeholders recover matching stored paths in order without guessing", () => {
  const item = { role: "user", content: [{ type: "text", text: "[文档附件：data.csv]" }] };
  const transcript = [1, 2].map(i => ({ ...item, attachments: [
    { type: "document" as const, name: "data.csv", path: "ant-code-uploads/" + i + "-data.csv" }
  ] }));
  const restored = restoreAttachmentContext([item, item, item], transcript);
  assert.doesNotMatch(JSON.stringify(restored[0]), /uploads/);
  assert.match(JSON.stringify(restored[1]), /1-data.csv/);
  assert.match(JSON.stringify(restored[2]), /2-data.csv/);
});

test("over-budget archive restoration carries its compacted handoff forward", () => {
  const messages = [
    { role: "user", content: "Keep the original file" },
    { role: "assistant", content: "a".repeat(900000) },
    { role: "user", content: "next" },
    { role: "assistant", content: "done" },
    { role: "user", content: "continue" }
  ];
  const result = limitRestoredContextToPromptBudget({ messages, fromArchive: true, persistedMessages: [] });
  assert.equal(result.limited, true);
  assert.match(result.compactedWindow?.summary ?? "", /Keep the original file/);
});

test("resume context trim keeps a user-aligned tail under the byte budget", () => {
  const messages = [
    { role: "assistant", content: "old" },
    { role: "user", content: "x".repeat(400) },
    { role: "assistant", content: "y".repeat(400) },
    { role: "user", content: "keep-a" },
    { role: "assistant", content: "keep-b" }
  ];
  const limited = limitResumeContextMessages(messages, {
    resumeMaxMessages: 50,
    resumeMaxTokens: 10_000,
    resumeMaxBytes: 200
  });
  assert.equal(limited[0]?.role, "user");
  assert.ok(limited.length >= 1);
  assert.ok(limited.length < messages.length);
  assert.equal(limited.at(-1)?.role, "assistant");
});

test("resume context trim does not walk one message at a time on a large over-budget history", () => {
  const messages = Array.from({ length: 2500 }, (_, index) => ({
    role: index % 2 === 0 ? "user" : "assistant",
    content: `payload-${index}-${"z".repeat(80)}`
  }));
  const started = Date.now();
  const limited = limitResumeContextMessages(messages, {
    resumeMaxMessages: 100000,
    resumeMaxTokens: 2_000,
    resumeMaxBytes: 8_000
  });
  const elapsed = Date.now() - started;
  assert.ok(limited.length >= 1);
  assert.ok(limited.length < 2500);
  assert.equal(limited[0]?.role, "user");
  assert.ok(elapsed < 250, `resume trim took ${elapsed}ms`);
});

test("resume archive chunk selection reads only the tail needed for the budget", () => {
  const chunks = Array.from({ length: 20 }, (_, index) => ({
    index: index + 1,
    messages: 50,
    bytes: 20_000
  }));
  const selected = selectResumeArchiveChunks(chunks, { maxMessages: 100000, maxBytes: 45_000 });
  assert.deepEqual(selected.map((chunk) => chunk.index), [18, 19, 20]);
});
