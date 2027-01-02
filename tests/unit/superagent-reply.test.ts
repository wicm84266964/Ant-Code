import assert from "node:assert/strict";
import test from "node:test";
import { workerChatReply } from "../../src/context/worker-reply.ts";

test("chat keeps the answer, necessary limitations and links above optional verification details", () => {
  const answer = "修复已通过本机测试，线上尚未部署。\n\n[测试报告](report.md)";
  assert.equal(workerChatReply(answer + "\n\n## 核验明细（供回查）\n\n日志"), answer);
  assert.equal(workerChatReply("Ready.\r\n\r\n## Verification details (for reference)\r\nLogs"), "Ready.");
});

test("unmarked deliverables, quoted examples and incomplete sections stay intact", () => {
  const heading = "## 核验明细（供回查）";
  for (const text of [
    "## 结果\n\n" + "完整交付清单\n".repeat(200) + "## 核验明细\n\n用户要求的说明",
    "用法\n\n```md\n" + heading + "\n保留示例\n```\n\n全文",
    "示例\n~~~~\n" + heading + "\n~~~\n仍在代码块\n~~~~",
    "说明\n> " + heading + "\n> 引用", heading + "\n剩余内容", "一句话\n" + heading
  ]) assert.equal(workerChatReply(text), text);
});
