import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import { getHeapStatistics } from "node:v8";

export const TUI_LOG = "tui.memory.log";
export const TUI_FATAL_REPORT = "tui.fatal.json";

export function startTuiDiagnostics(directory: string) {
  const report = process.report as typeof process.report & { excludeEnv?: boolean; excludeNetwork?: boolean };
  const previous = {
    directory: report.directory, filename: report.filename, excludeEnv: report.excludeEnv,
    excludeNetwork: report.excludeNetwork, reportOnFatalError: report.reportOnFatalError
  };
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
  } catch {
    return () => {};
  }
  Object.assign(report, { directory, filename: TUI_FATAL_REPORT, excludeEnv: true, excludeNetwork: true, reportOnFatalError: true });
  const log = path.join(directory, TUI_LOG);
  function record(event: string) {
    try {
      const size = statSync(log, { throwIfNoEntry: false })?.size ?? 0;
      if (size >= 512 * 1024) renameSync(log, log + ".previous");
      const { heapUsed, heapTotal, rss, external } = process.memoryUsage();
      appendFileSync(log, JSON.stringify({
        at: new Date().toISOString(), pid: process.pid, node: process.version, event,
        heapUsed, heapTotal, heapLimit: getHeapStatistics().heap_size_limit, rss, external
      }) + "\n", { mode: 0o600 });
    } catch { /* Logging must not interrupt the terminal. */ }
  }
  const onException = () => record("uncaughtException");
  const onExit = (code: number) => record("exit:" + code);
  process.on("uncaughtExceptionMonitor", onException);
  process.on("exit", onExit);
  record("start");
  const timer = setInterval(() => record("sample"), 60_000);
  timer.unref();
  return () => {
    clearInterval(timer);
    process.off("exit", onExit);
    process.off("uncaughtExceptionMonitor", onException);
    record("closed");
    Object.assign(report, previous);
  };
}
