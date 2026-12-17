import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { startTuiDiagnostics, TUI_FATAL_REPORT, TUI_LOG } from "../../src/cli/tui/diagnostics.ts";

test("TUI records memory samples and enables its own fatal report only while mounted", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-tui-log-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const before = process.report.filename;
  const listeners = process.listenerCount("uncaughtExceptionMonitor");
  t.mock.timers.enable({ apis: ["setInterval"] });
  const stop = startTuiDiagnostics(root);
  try {
    assert.equal(process.report.filename, TUI_FATAL_REPORT);
    assert.equal(process.report.directory, root);
    assert.equal(process.report.reportOnFatalError, true);
    assert.equal(process.report.excludeEnv, true);
    assert.equal(process.report.excludeNetwork, true);
    t.mock.timers.tick(60_000);
  } finally { stop(); }
  t.mock.timers.tick(60_000);
  assert.equal(process.report.filename, before);
  assert.equal(process.listenerCount("uncaughtExceptionMonitor"), listeners);
  const rows = (await fs.readFile(path.join(root, TUI_LOG), "utf8")).trim().split("\n").map(row => JSON.parse(row));
  assert.deepEqual(rows.map(row => row.event), ["start", "sample", "closed"]);
  assert.ok(rows.every(row => row.heapUsed > 0 && row.heapLimit > 0 && row.rss > 0));
});
