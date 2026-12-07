import { writeSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

const MAX_LOG_BYTES = 512 * 1024;
export const SERVICE_LOG = "service.stderr.log";
export const FATAL_REPORT = "service.fatal.json";

export async function openServiceLog(directory: string) {
  const log = path.join(directory, SERVICE_LOG);
  const size = (await fs.stat(log).catch(() => null))?.size ?? 0;
  if (size >= MAX_LOG_BYTES) {
    // Rotation must not prevent a restart if another program has the log open.
    await fs.rename(log, `${log}.previous`).catch(() => {});
  }
  return fs.open(log, "a", 0o600);
}

export function startServiceDiagnostics(directory: string) {
  // These report options are available on the supported runtime, but not in the Node 20 types.
  const report = process.report as typeof process.report & { excludeEnv?: boolean; excludeNetwork?: boolean };
  report.directory = directory;
  report.filename = FATAL_REPORT;
  report.excludeEnv = true;
  report.excludeNetwork = true;
  report.reportOnFatalError = true;

  function record(event: string) {
    try {
      writeSync(2, `[${new Date().toISOString()}] superagent pid=${process.pid} ${event}\n`);
    } catch {
      // A diagnostics write must not change how the service exits.
    }
  }

  process.once("exit", (code) => record(`exit code=${code}`));
  record(`start node=${process.version}`);
  return record;
}
