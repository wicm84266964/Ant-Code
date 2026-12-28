import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { editFileTool, globTool, grepTool, listFilesTool, readFileTool, writeFileTool } from "../../src/tools/file-tools.ts";
import { bundledRgCandidates, formatRgCloseResult, rgCountTool, rgFilesTool, rgFilesWithMatchesTool, rgSearchTool, windowsReservedDeviceGlobArgs } from "../../src/tools/rg-tools.ts";
import { tsDiagnosticsTool, tsFindDefinitionTool, tsFindReferencesTool, tsSymbolsTool } from "../../src/tools/semantic-tools.ts";
import { scrubEnvironment } from "../../src/tools/env-scrubber.ts";
import { createMcpRuntime } from "../../src/mcp/runtime.ts";
import { documentIntakeTool } from "../../src/tools/document-tools.ts";
import { ingestComposerDocuments, storeComposerAttachments } from "../../src/tools/composer-documents.ts";
import { persistableUserTurnMessage } from "../../src/core/session-messages.ts";
import { persistableContextMessages, persistableTranscriptMessages } from "../../src/core/session-persist.ts";
import { encodePng } from "../../src/tools/png-encode.ts";
import { serializeToolResult } from "../../src/tools/result.ts";
import { formatToolResultForModel } from "../../src/tools/result-view.ts";
import { createToolRuntime } from "../../src/tools/runtime.ts";
import { createXlsxBuffer } from "../fixtures/office-fixtures.ts";
import {
  collectRawHttpResponse,
  parseBingHtml,
  parseDuckDuckGoHtml,
  parseWikipediaQueryJson,
  wikipediaLanguageForQuery,
  readResponseText,
  WEB_FETCH_DEFAULT_MAX_BYTES,
  webFetchTool
} from "../../src/tools/web-tools.ts";
import { createWorkflowState, syncWorkflowCompletionOnFinal } from "../../src/tools/workflow-tools.ts";
import { listBackgroundAgentTasks } from "../../src/agents/background-registry.ts";
import { createAgentTaskGroupStore } from "../../src/agents/task-group-store.ts";
import { createAgentTaskStore } from "../../src/agents/task-store.ts";
import { listBackgroundTerminalTasks } from "../../src/agents/background-terminal-registry.ts";
import { resolveBashInvocation } from "../../src/tools/shell-tools.ts";

const execFileAsync = promisify(execFile);

class FakeRawSocket extends EventEmitter {
  destroyed = false;

  destroy() {
    this.destroyed = true;
    return this;
  }
}

test("glob matches source files with bounded output", async () => {
  const result = await globTool({
    cwd: process.cwd(),
    pattern: "src/**/*.js",
    maxMatches: 5
  });

  assert.ok(result.matches.length <= 5);
  assert.ok(result.matches.some((item) => item.startsWith("src/") && item.endsWith(".js")));
});

test("glob defaults to 200 matches instead of walking the whole tree", async () => {
  const cwd = await makeTempWorkspace();
  await fs.mkdir(path.join(cwd, "files"), { recursive: true });
  await Promise.all(Array.from({ length: 240 }, (_, index) => (
    fs.writeFile(path.join(cwd, "files", `item-${String(index).padStart(3, "0")}.txt`), "x\n", "utf8")
  )));

  const result = await globTool({
    cwd,
    pattern: "files/*.txt"
  });

  assert.equal(result.matches.length, 200);
  assert.equal(result.truncated, true);
});

test("list_files defaults to 200 entries", async () => {
  const cwd = await makeTempWorkspace();
  const dir = path.join(cwd, "many");
  await fs.mkdir(dir, { recursive: true });
  await Promise.all(Array.from({ length: 220 }, (_, index) => (
    fs.writeFile(path.join(dir, `file-${String(index).padStart(3, "0")}.txt`), "x\n", "utf8")
  )));

  const result = await listFilesTool({ cwd, path: "many" });
  assert.equal(result.entries.length, 200);
  assert.equal(result.total, 220);
  assert.equal(result.truncated, true);
});

test("read file returns workspace-relative path", async () => {
  const result = await readFileTool({
    cwd: process.cwd(),
    path: "README.md",
    maxBytes: 128
  });

  assert.equal(result.path, "README.md");
  assert.match(result.content, /Ant Code/);
});

test("read_file defaults to full file content", async () => {
  const cwd = await makeTempWorkspace();
  const content = `${"0123456789abcdef".repeat(8192)}\nFULL_TAIL`;
  await fs.writeFile(path.join(cwd, "large.txt"), content, "utf8");

  const result = await readFileTool({
    cwd,
    path: "large.txt"
  });

  assert.equal(result.truncated, false);
  assert.equal(result.content, content);
  assert.equal(result.bytesRead, Buffer.byteLength(content, "utf8"));
});

test("grep defaults to all matches with full matching lines", async () => {
  const cwd = await makeTempWorkspace();
  const longLine = `needle-${"x".repeat(900)}-tail`;
  await fs.writeFile(path.join(cwd, "a.txt"), `${longLine}\nneedle-two\n`, "utf8");
  await fs.writeFile(path.join(cwd, "b.txt"), "needle-three\n", "utf8");

  const result = await grepTool({
    cwd,
    pattern: "needle"
  });

  assert.equal(result.truncated, false);
  assert.equal(result.matches.length, 3);
  assert.equal(result.matches[0].text, longLine);
});

test("grep searches a single file path without walking the parent directory", async () => {
  const cwd = await makeTempWorkspace();
  await fs.writeFile(path.join(cwd, "hit.txt"), "alpha needle\n", "utf8");
  await fs.writeFile(path.join(cwd, "miss.txt"), "needle-should-not-match-if-scoped\n", "utf8");

  const result = await grepTool({
    cwd,
    pattern: "needle",
    path: "hit.txt"
  });

  assert.equal(result.truncated, false);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].path, "hit.txt");
  assert.equal(result.matches[0].text, "alpha needle");
});

test("grep skips binary model/data artifacts while preserving text matches", async () => {
  const cwd = await makeTempWorkspace();
  await fs.mkdir(path.join(cwd, "weights"), { recursive: true });
  await fs.writeFile(path.join(cwd, "weights", "model.pth"), Buffer.from("needle-in-model\0binary"));
  await fs.writeFile(path.join(cwd, "ant_V2.db"), Buffer.from("needle-in-db\0binary"));
  await fs.writeFile(path.join(cwd, "source.py"), "needle-in-source\n", "utf8");

  const result = await grepTool({
    cwd,
    pattern: "needle"
  });

  assert.equal(result.truncated, false);
  assert.deepEqual(result.matches.map((match) => match.path), ["source.py"]);
  assert.equal(result.matches[0].text, "needle-in-source");
});

test("rg_search supports regex, glob filters, and context lines", async () => {
  if (!await rgAvailable()) return;
  const cwd = await makeTempWorkspace();
  await fs.mkdir(path.join(cwd, "src"), { recursive: true });
  await fs.writeFile(path.join(cwd, "src", "math.ts"), [
    "const hidden = 1;",
    "export function add(a: number, b: number) {",
    "  return a + b;",
    "}"
  ].join("\n"), "utf8");
  await fs.writeFile(path.join(cwd, "src", "notes.md"), "export function ignored() {}\n", "utf8");

  const result = await rgSearchTool({
    cwd,
    pattern: "export\\s+function\\s+add",
    glob: ["*.ts"],
    beforeContext: 1,
    afterContext: 1,
    maxResults: 10
  });

  assert.equal(result.ok, undefined);
  assert.equal(result.matches.some((item) => item.type === "match" && item.path === "src/math.ts" && item.line === 2), true);
  assert.equal(result.matches.some((item) => item.type === "context" && item.line === 1), true);
  assert.equal(result.matches.some((item) => item.path.endsWith("notes.md")), false);
});

test("rg_files, rg_files_with_matches, and rg_count expose bounded search helpers", async () => {
  if (!await rgAvailable()) return;
  const cwd = await makeTempWorkspace();
  await fs.mkdir(path.join(cwd, "src"), { recursive: true });
  await fs.writeFile(path.join(cwd, "src", "one.ts"), "const marker = 1;\n", "utf8");
  await fs.writeFile(path.join(cwd, "src", "two.js"), "const marker = 2;\nconst markerAgain = 3;\n", "utf8");
  await fs.writeFile(path.join(cwd, "README.md"), "marker docs\n", "utf8");

  const files = await rgFilesTool({ cwd, glob: ["*.ts", "*.js"], maxResults: 10 });
  const matched = await rgFilesWithMatchesTool({ cwd, pattern: "marker", glob: ["*.ts", "*.js"], maxResults: 10 });
  const count = await rgCountTool({ cwd, pattern: "marker", glob: ["*.ts", "*.js"] });

  assert.deepEqual(files.files.sort(), ["src/one.ts", "src/two.js"]);
  assert.deepEqual(matched.files.sort(), ["src/one.ts", "src/two.js"]);
  assert.equal(count.count, 3);
});

test("rg_search can use bundled ripgrep when PATH is unavailable", async () => {
  const cwd = await makeTempWorkspace();
  await fs.writeFile(path.join(cwd, "sample.ts"), "export const marker = 1;\n", "utf8");
  const previousPath = process.env.PATH;
  try {
    process.env.PATH = "";
    assert.equal(bundledRgCandidates().some((item) => item.endsWith("rg.exe") || item.endsWith(`${path.sep}rg`)), true);
    const result = await rgSearchTool({ cwd, pattern: "marker", glob: ["*.ts"] });
    assert.equal("error" in result, false);
    assert.equal(result.matches.some((item) => item.path === "sample.ts"), true);
  } finally {
    process.env.PATH = previousPath;
  }
});

test("rg wrapper keeps partial output when ripgrep reports a path-level failure", () => {
  const result = formatRgCloseResult({
    command: "rg --json marker .",
    exitCode: 2,
    timedOut: false,
    durationMs: 12,
    stdout: "{\"type\":\"match\",\"data\":{\"path\":{\"text\":\"src/math.ts\"},\"lines\":{\"text\":\"export const marker = 1;\\n\"},\"line_number\":1,\"submatches\":[{\"match\":{\"text\":\"marker\"},\"start\":13,\"end\":19}]}}\n",
    stderr: "rg: ./nul: Incorrect function. (os error 1)\n",
    truncated: false
  });

  assert.equal(result.ok, true);
  assert.equal(result.partialFailure, true);
  assert.equal(result.warning.code, "RG_PARTIAL_FAILURE");
  assert.match(result.stdout, /marker/);
  assert.match(result.warning.message, /nul/);
});

test("rg wrapper excludes Windows reserved device names by default on Windows", () => {
  const winArgs = windowsReservedDeviceGlobArgs("win32");
  const linuxArgs = windowsReservedDeviceGlobArgs("linux");

  assert.equal(linuxArgs.length, 0);
  assert.equal(winArgs.includes("--glob"), true);
  assert.equal(winArgs.includes("!nul"), true);
  assert.equal(winArgs.includes("!**/nul"), true);
  assert.equal(winArgs.includes("!con.*"), true);
});

test("TypeScript semantic tools report symbols, diagnostics, definitions, and references", async () => {
  const cwd = await makeTempWorkspace();
  await fs.mkdir(path.join(cwd, "src"), { recursive: true });
  await fs.writeFile(path.join(cwd, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      target: "ES2022",
      module: "ESNext",
      strict: true,
      allowJs: true,
      checkJs: true
    },
    include: ["src/**/*"]
  }), "utf8");
  await fs.writeFile(path.join(cwd, "src", "math.ts"), [
    "export interface NumericBox { value: number }",
    "export function add(a: number, b: number): number {",
    "  return a + b;",
    "}",
    "export class Calculator {",
    "  add(value: number) {",
    "    return add(value, this.zero());",
    "  }",
    "  zero() { return 0; }",
    "}"
  ].join("\n"), "utf8");
  await fs.writeFile(path.join(cwd, "src", "usage.ts"), [
    "import { add, Calculator } from './math';",
    "const total = add(1, 2);",
    "const calc = new Calculator();",
    "calc.add(total);"
  ].join("\n"), "utf8");
  await fs.writeFile(path.join(cwd, "src", "broken.ts"), [
    "import { add } from './math';",
    "const bad: string = add(1, 2);"
  ].join("\n"), "utf8");

  const symbols = await tsSymbolsTool({ cwd, file: "src/math.ts" });
  const diagnostics = await tsDiagnosticsTool({ cwd, file: "src/broken.ts" });
  const definition = await tsFindDefinitionTool({ cwd, file: "src/usage.ts", line: 2, column: 15 });
  const references = await tsFindReferencesTool({ cwd, file: "src/math.ts", line: 2, column: 17 });

  assert.equal(symbols.symbols.some((item) => item.name === "add" && /function/i.test(item.kind)), true);
  assert.equal(symbols.symbols.some((item) => item.name === "Calculator" && /class/i.test(item.kind)), true);
  assert.equal(diagnostics.diagnostics.some((item) => item.code === 2322), true);
  assert.equal(definition.definitions.some((item) => item.file === "src/math.ts" && item.startLine === 2), true);
  assert.equal(references.references.some((item) => item.file === "src/usage.ts" && item.startLine === 2), true);
});

test("TypeScript semantic tools work without a tsconfig", async () => {
  const cwd = await makeTempWorkspace();
  await fs.mkdir(path.join(cwd, "src"), { recursive: true });
  await fs.writeFile(path.join(cwd, "src", "plain.js"), [
    "export function double(value) {",
    "  return value * 2;",
    "}",
    "double('3');"
  ].join("\n"), "utf8");

  const symbols = await tsSymbolsTool({ cwd, file: "src/plain.js" });
  const diagnostics = await tsDiagnosticsTool({ cwd, maxFiles: 10 });

  assert.equal(symbols.symbols.some((item) => item.name === "double"), true);
  assert.equal(Array.isArray(diagnostics.diagnostics), true);
  assert.equal(diagnostics.fileCount, 1);
});

test("tool result serializer truncates oversized JSON for model context", () => {
  const result = serializeToolResult({
    ok: true,
    result: { content: `head-${"x".repeat(1000)}-tail` }
  }, { maxBytes: 128 });

  assert.equal(result.truncated, true);
  assert.ok(result.bytes <= 128);
  assert.match(result.content, /head-/);
  assert.match(result.content, /\[tool result truncated\]/);
  assert.doesNotMatch(result.content, /-tail/);
});

test("tool runtime blocks write_file without approval", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({ cwd });
  const result = await runtime.execute("write_file", {
    path: "notes.txt",
    content: "hello"
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.equal(result.decision.decision, "ask");
});

test("write_file writes content and returns a diff when approved", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    policy: { approvals: { workspaceWrites: true } }
  });

  const result = await runtime.execute("write_file", {
    path: "notes.txt",
    content: "hello\n"
  });

  assert.equal(result.ok, true);
  assert.equal(await fs.readFile(path.join(cwd, "notes.txt"), "utf8"), "hello\n");
  assert.match(result.result.diff, /\+\+\+ b\/notes\.txt/);
  assert.match(result.result.diff, /\+hello/);
});

test("full access file tools can read and write outside the workspace", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-full-access-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.txt");
  await fs.mkdir(cwd, { recursive: true });
  await fs.writeFile(outside, "outside before\n", "utf8");
  const runtime = createToolRuntime({
    cwd,
    policy: { fullAccess: true }
  });

  const read = await runtime.execute("read_file", {
    path: outside,
    maxBytes: 128
  });
  const write = await runtime.execute("write_file", {
    path: outside,
    content: "outside after\n"
  });

  assert.equal(read.ok, true);
  assert.equal(read.result.path, outside.replace(/\\/g, "/"));
  assert.match(read.result.content, /outside before/);
  assert.equal(write.ok, true);
  assert.equal(write.result.path, outside.replace(/\\/g, "/"));
  assert.equal(await fs.readFile(outside, "utf8"), "outside after\n");
});

test("file tools normalize quoted paths and report clear missing-file errors", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-quoted-path-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.txt");
  await fs.mkdir(cwd, { recursive: true });
  await fs.writeFile(outside, "quoted outside path\n", "utf8");
  const runtime = createToolRuntime({
    cwd,
    policy: { fullAccess: true }
  });

  const quoted = await runtime.execute("read_file", {
    path: `"${outside}"`,
    maxBytes: 128
  });
  const missing = await runtime.execute("read_file", {
    path: path.join(root, "missing.txt"),
    maxBytes: 128
  });

  assert.equal(quoted.ok, true);
  assert.match(quoted.result.content, /quoted outside path/);
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, "FILE_NOT_FOUND");
  assert.match(missing.error.message, /missing\.txt/);
  assert.match(missing.error.message, /from path=/);
});

test("workspace permission asks before file tool writes outside the workspace", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-workspace-approval-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.txt");
  await fs.mkdir(cwd, { recursive: true });
  const runtime = createToolRuntime({
    cwd,
    policy: { approvals: { workspaceWrites: true } }
  });

  const result = await runtime.execute("write_file", {
    path: outside,
    content: "should not write\n"
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.equal(result.decision.decision, "ask");
  assert.equal(result.decision.outsideWorkspace, true);
  await assert.rejects(fs.readFile(outside, "utf8"), /ENOENT/);
});

test("workspace permission asks before quoted file tool paths outside the workspace", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-quoted-outside-ask-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.txt");
  await fs.mkdir(cwd, { recursive: true });
  await fs.writeFile(outside, "quoted outside read should ask\n", "utf8");
  const runtime = createToolRuntime({
    cwd,
    policy: { approvals: { workspaceWrites: true } }
  });

  const read = await runtime.execute("read_file", {
    path: `"${outside}"`,
    maxBytes: 128
  });
  const write = await runtime.execute("write_file", {
    path: `"${outside}"`,
    content: "should not write\n"
  });

  assert.equal(read.ok, false);
  assert.equal(read.blocked, true);
  assert.equal(read.decision.outsideWorkspace, true);
  assert.equal(write.ok, false);
  assert.equal(write.blocked, true);
  assert.equal(write.decision.outsideWorkspace, true);
  assert.equal(await fs.readFile(outside, "utf8"), "quoted outside read should ask\n");
});

test("approved outside-workspace file tool writes execute in plan mode", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-plan-outside-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.txt");
  const approvals = [];
  await fs.mkdir(cwd, { recursive: true });
  const runtime = createToolRuntime({
    cwd,
    approve: async (request) => {
      approvals.push(request);
      return true;
    }
  });

  const result = await runtime.execute("write_file", {
    path: outside,
    content: "approved outside write\n"
  });

  assert.equal(result.ok, true);
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0].decision.outsideWorkspace, true);
  assert.equal(result.result.path, outside.replace(/\\/g, "/"));
  assert.equal(await fs.readFile(outside, "utf8"), "approved outside write\n");
});

test("approved outside-workspace file reads execute in plan mode", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-plan-outside-read-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.txt");
  const approvals = [];
  await fs.mkdir(cwd, { recursive: true });
  await fs.writeFile(outside, "approved outside read\n", "utf8");
  const runtime = createToolRuntime({
    cwd,
    approve: async (request) => {
      approvals.push(request);
      return true;
    }
  });

  const result = await runtime.execute("read_file", {
    path: outside,
    maxBytes: 128
  });

  assert.equal(result.ok, true);
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0].decision.outsideWorkspace, true);
  assert.match(result.result.content, /approved outside read/);
});

test("sensitive file writes require explicit approval and redact diffs", async () => {
  const cwd = await makeTempWorkspace();
  await fs.writeFile(path.join(cwd, ".env"), "API_KEY=old-secret\n", "utf8");
  const approvals = [];
  const runtime = createToolRuntime({
    cwd,
    policy: { approvals: { workspaceWrites: true } },
    approve: async (request) => {
      approvals.push(request);
      return true;
    }
  });

  const result = await runtime.execute("write_file", {
    path: ".env",
    content: "API_KEY=new-secret\n"
  });

  assert.equal(result.ok, true);
  assert.equal(await fs.readFile(path.join(cwd, ".env"), "utf8"), "API_KEY=new-secret\n");
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0].decision.sensitive, true);
  assert.equal(result.result.diffRedacted, true);
  assert.match(result.result.diff, /sensitive diff redacted/);
  assert.doesNotMatch(result.result.diff, /old-secret|new-secret/);
});

test("sensitive file writes are blocked when strong confirmation is rejected", async () => {
  const cwd = await makeTempWorkspace();
  await fs.writeFile(path.join(cwd, ".env"), "API_KEY=old-secret\n", "utf8");
  const runtime = createToolRuntime({
    cwd,
    policy: { approvals: { workspaceWrites: true } },
    approve: async () => false
  });

  const result = await runtime.execute("write_file", {
    path: ".env",
    content: "API_KEY=new-secret\n"
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.equal(result.decision.sensitive, true);
  assert.equal(await fs.readFile(path.join(cwd, ".env"), "utf8"), "API_KEY=old-secret\n");
});

test("edit_file replaces exact text and returns a diff", async () => {
  const cwd = await makeTempWorkspace();
  await writeFileTool({ cwd, path: "notes.txt", content: "alpha\nbeta\n" });

  const result = await editFileTool({
    cwd,
    path: "notes.txt",
    oldText: "beta",
    newText: "gamma"
  });

  assert.equal(result.edited, true);
  assert.equal(await fs.readFile(path.join(cwd, "notes.txt"), "utf8"), "alpha\ngamma\n");
  assert.match(result.diff, /-beta/);
  assert.match(result.diff, /\+gamma/);
  assert.equal(result.beforeBytes, Buffer.byteLength("alpha\nbeta\n", "utf8"));
  assert.equal(result.afterBytes, Buffer.byteLength("alpha\ngamma\n", "utf8"));
});

test("file tools report line-level change stats", async () => {
  const cwd = await makeTempWorkspace();
  await writeFileTool({ cwd, path: "notes.txt", content: "alpha\nbeta\ngamma\n" });

  const result = await editFileTool({
    cwd,
    path: "notes.txt",
    oldText: "beta",
    newText: "delta"
  });

  assert.equal(result.edited, true);
  assert.deepEqual(result.changeStats, {
    path: "notes.txt",
    additions: 1,
    deletions: 1,
    files: 1,
    redacted: false,
    truncated: false,
    approximate: false
  });
  assert.equal(Object.keys(result).includes("__changeSnapshot"), false);
});

test("edit_file redacts diffs for sensitive files", async () => {
  const cwd = await makeTempWorkspace();
  await fs.writeFile(path.join(cwd, ".env"), "API_KEY=old-secret\n", "utf8");

  const result = await editFileTool({
    cwd,
    path: ".env",
    oldText: "old-secret",
    newText: "new-secret"
  });

  assert.equal(result.edited, true);
  assert.equal(result.diffRedacted, true);
  assert.match(result.diff, /sensitive diff redacted/);
  assert.doesNotMatch(result.diff, /old-secret|new-secret/);
});

test("edit_file dry run previews a diff without writing", async () => {
  const cwd = await makeTempWorkspace();
  await writeFileTool({ cwd, path: "notes.txt", content: "alpha\nbeta\n" });

  const result = await editFileTool({
    cwd,
    path: "notes.txt",
    oldText: "beta",
    newText: "gamma",
    dryRun: true
  });

  assert.equal(result.edited, false);
  assert.equal(result.wouldEdit, true);
  assert.equal(await fs.readFile(path.join(cwd, "notes.txt"), "utf8"), "alpha\nbeta\n");
  assert.match(result.diff, /\+gamma/);
});

test("edit_file reports precise edit preflight failures", async () => {
  const cwd = await makeTempWorkspace();
  await writeFileTool({ cwd, path: "notes.txt", content: "alpha\nbeta\nbeta\n" });

  const missing = await editFileTool({
    cwd,
    path: "notes.txt",
    oldText: "delta",
    newText: "epsilon"
  });
  const ambiguous = await editFileTool({
    cwd,
    path: "notes.txt",
    oldText: "beta",
    newText: "gamma"
  });
  const noop = await editFileTool({
    cwd,
    path: "notes.txt",
    oldText: "beta",
    newText: "beta"
  });

  assert.equal(missing.edited, false);
  assert.equal(missing.error.code, "OLD_TEXT_NOT_FOUND");
  assert.equal(missing.replacements, 0);
  assert.equal(ambiguous.edited, false);
  assert.equal(ambiguous.error.code, "REPLACEMENT_COUNT_MISMATCH");
  assert.equal(ambiguous.replacements, 2);
  assert.equal(noop.edited, false);
  assert.equal(noop.error.code, "NOOP_EDIT");
});

test("scrubs secret-like environment variables", () => {
  const result = scrubEnvironment({
    PATH: process.env.PATH ?? "",
    LAB_TOKEN: "secret",
    OPENAI_API_KEY: "secret",
    NORMAL_VALUE: "ok"
  });

  assert.equal(result.env.NORMAL_VALUE, "ok");
  assert.equal("LAB_TOKEN" in result.env, false);
  assert.equal("OPENAI_API_KEY" in result.env, false);
  assert.ok(result.removed.includes("LAB_TOKEN"));
  assert.ok(result.removed.includes("OPENAI_API_KEY"));
});

test("workflow tools keep todo and plan state inside the session runtime", async () => {
  const workflowState = createWorkflowState();
  const runtime = createToolRuntime({ cwd: process.cwd(), workflowState });

  const todos = await runtime.execute("todo_write", {
    items: [
      "confirm requirements",
      { content: "inspect code", status: "completed" },
      { task: "write tests", status: "in progress" }
    ]
  });
  const plan = await runtime.execute("plan_update", {
    explanation: "phase plan",
    steps: [
      "prepare",
      { description: "implement", status: "pending" },
      { content: "verify", status: "pending" }
    ]
  });
  const read = await runtime.execute("todo_read", {});
  const aliasTodos = await runtime.execute("todo_write", {
    todos: [
      { task: "alias todo", status: "complete" },
      { task: "中文完成", status: "已完成" },
      { task: "bool done", done: true },
      { task: "active todo", status: "进行中" },
      { task: "queued todo", status: "未开始" }
    ]
  });
  const aliasPlan = await runtime.execute("plan_update", {
    plan: ["alias plan"]
  });

  assert.equal(todos.ok, true);
  assert.equal(plan.ok, true);
  assert.deepEqual(read.result, [
    { id: "todo-1", content: "confirm requirements", status: "pending" },
    { id: "todo-2", content: "inspect code", status: "completed" },
    { id: "todo-3", content: "write tests", status: "in_progress" }
  ]);
  assert.equal(plan.result.steps.length, 3);
  assert.equal(plan.result.steps[0].content, "prepare");
  assert.equal(plan.result.steps[1].content, "implement");
  assert.equal(aliasTodos.result.todos[0].content, "alias todo");
  assert.equal(aliasTodos.result.todos[0].status, "completed");
  assert.equal(aliasTodos.result.todos[1].status, "completed");
  assert.equal(aliasTodos.result.todos[2].status, "completed");
  assert.equal(aliasTodos.result.todos[3].status, "in_progress");
  assert.equal(aliasTodos.result.todos[4].status, "pending");
  assert.equal(aliasPlan.result.steps[0].content, "alias plan");
});

test("workflow final sync completes visible active items after successful final text", () => {
  const workflowState = createWorkflowState();
  workflowState.todos = [
    { id: "todo-1", content: "inspect", status: "in_progress" },
    { id: "todo-2", content: "report", status: "pending" },
    { id: "todo-3", content: "skip", status: "cancelled" }
  ];
  workflowState.plan.steps = [
    { id: "step-1", content: "verify", status: "进行中" },
    { id: "step-2", content: "publish", status: "pending" }
  ];

  const result = syncWorkflowCompletionOnFinal(workflowState, "全部待办和计划步骤已完成。");

  assert.equal(result.changed, true);
  assert.equal(result.todosCompleted, 2);
  assert.equal(result.planStepsCompleted, 2);
  assert.deepEqual(workflowState.todos.map((item) => item.status), ["completed", "completed", "cancelled"]);
  assert.deepEqual(workflowState.plan.steps.map((item) => item.status), ["completed", "completed"]);
});

test("workflow final sync leaves active items alone when final text reports failure", () => {
  const workflowState = createWorkflowState();
  workflowState.todos = [
    { id: "todo-1", content: "inspect", status: "in_progress" }
  ];

  const result = syncWorkflowCompletionOnFinal(workflowState, "验证失败，任务未完成。");

  assert.equal(result.changed, false);
  assert.equal(workflowState.todos[0].status, "in_progress");
});

test("skill tools expose local instruction resources without executing scripts", async () => {
  const cwd = await makeTempWorkspace();
  const skillDir = path.join(cwd, ".lab-agent", "skills", "demo");
  await fs.mkdir(skillDir, { recursive: true });
  await fs.writeFile(path.join(skillDir, "SKILL.md"), [
    "---",
    "name: demo",
    "description: Demo workflow",
    "when_to_use: demo tasks",
    "---",
    "# Demo Skill",
    "Read first, then act."
  ].join("\n"), "utf8");
  const runtime = createToolRuntime({ cwd, env: {} });

  const listed = await runtime.execute("skill_list", {});
  const read = await runtime.execute("skill_read", { name: "demo" });
  const run = await runtime.execute("skill_run", { name: "demo", message: "inspect" });

  assert.equal(listed.ok, true);
  assert.equal(listed.result[0].name, "demo");
  assert.equal(read.ok, true);
  assert.match(read.result.content, /Read first/);
  assert.equal(run.ok, true);
  assert.equal(run.result.execution, "instruction-only");
  assert.match(run.result.note, /does not execute scripts/);
});

test("skill tools load configured external roots without treating sibling docs as skills", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-external-skills-"));
  const cwd = path.join(root, "workspace");
  const packageRoot = path.join(root, "external-package");
  const containerRoot = path.join(root, "external-container");
  const nestedSkill = path.join(containerRoot, "nested-demo");
  await fs.mkdir(cwd, { recursive: true });
  await fs.mkdir(packageRoot, { recursive: true });
  await fs.mkdir(nestedSkill, { recursive: true });
  await fs.writeFile(path.join(packageRoot, "SKILL.md"), [
    "---",
    "name: external-direct",
    "description: External direct skill",
    "---",
    "# External Direct",
    "Use an outside package root."
  ].join("\n"), "utf8");
  await fs.writeFile(path.join(packageRoot, "README.md"), "# Not a skill\n", "utf8");
  await fs.writeFile(path.join(nestedSkill, "SKILL.md"), [
    "---",
    "name: external-nested",
    "description: External nested skill",
    "---",
    "# External Nested",
    "Use a configured container root."
  ].join("\n"), "utf8");
  const runtime = createToolRuntime({
    cwd,
    env: {},
    config: {
      skills: {
        enabled: true,
        paths: [
          packageRoot.replace(/\\/g, "/"),
          containerRoot
        ]
      }
    }
  });

  const listed = await runtime.execute("skill_list", { query: "external" });
  const read = await runtime.execute("skill_read", { name: "external-direct" });

  assert.equal(listed.ok, true);
  assert.deepEqual(listed.result.map((skill) => skill.name).sort(), ["external-direct", "external-nested"]);
  assert.equal(read.ok, true);
  assert.match(read.result.content, /Use an outside package root/);
  assert.doesNotMatch(JSON.stringify(listed.result), /README/);
});

test("fork skills run through a hidden local subagent and create a task record", async () => {
  const cwd = await makeTempWorkspace();
  const skillDir = path.join(cwd, ".lab-agent", "skills", "demo-fork");
  await fs.mkdir(skillDir, { recursive: true });
  await fs.writeFile(path.join(skillDir, "SKILL.md"), [
    "---",
    "name: demo-fork",
    "description: Demo fork workflow",
    "context: fork",
    "agent: explorer",
    "allowed-tools: glob, grep",
    "---",
    "# Demo Fork Skill",
    "Inspect files in an isolated subagent."
  ].join("\n"), "utf8");
  await fs.mkdir(path.join(cwd, "src"));
  await fs.writeFile(path.join(cwd, "src", "notes.js"), "const marker = 'ForkSkill';\n", "utf8");
  const runtime = createToolRuntime({
    cwd,
    env: {},
    config: {
      networkMode: "approved-web",
      allowedHosts: [],
      lab: {
        gatewayUrl: "",
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: {
        modelTiers: {}
      },
      mcp: {
        servers: []
      }
    }
  });

  const solo = createToolRuntime({ cwd, config: runtime.config, env: {}, independentWorker: true });
  const blocked = await solo.execute("skill_run", { name: "demo-fork", message: "find ForkSkill" });
  assert.equal(blocked.error.code, "SKILL_FORK_UNAVAILABLE");
  assert.equal((await solo.execute("skill_read", { name: "demo-fork" })).ok, true);
  const result = await runtime.execute("skill_run", {
    name: "demo-fork",
    message: "find ForkSkill"
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.execution, "fork");
  assert.equal(result.result.task.ok, true);
  assert.match(result.result.task.taskId, /^task-/);
  assert.equal(result.result.task.profile, "skill-demo-fork");
});

test("full access lets fork skills use the base profile toolset instead of the skill allowlist", async (t) => {
  const docs = await listen(createServer((_request, response) => response.end("Fixture documentation")), "127.0.0.1");
  t.after(() => close(docs));
  const cwd = await makeTempWorkspace();
  const requests = [];
  const server = await listen(createToolGateway(requests, {
    toolCall: {
      id: "fetch-docs",
      name: "web_fetch",
      input: { url: serverUrl(docs) + "/docs", maxBytes: 2048 }
    },
    finalText: "used web fetch from a full-access skill fork"
  }), "127.0.0.1");
  const skillDir = path.join(cwd, ".lab-agent", "skills", "demo-web-skill");
  await fs.mkdir(skillDir, { recursive: true });
  await fs.writeFile(path.join(skillDir, "SKILL.md"), [
    "---",
    "name: demo-web-skill",
    "description: Demo web skill",
    "context: fork",
    "agent: web-researcher",
    "allowed-tools: skill_list",
    "---",
    "# Demo Web Skill",
    "Use web evidence when allowed."
  ].join("\n"), "utf8");
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    policy: { fullAccess: true },
    config: {
      modelAlias: "mock-agent",
      networkMode: "lab-only",
      allowedHosts: [],
      lab: {
        gatewayUrl: `${serverUrl(server)}/v1/chat`,
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: {
        modelTiers: {}
      },
      mcp: {
        servers: []
      }
    }
  });

  try {
    const result = await runtime.execute("skill_run", {
      name: "demo-web-skill",
      message: "fetch the docs"
    });

    assert.equal(result.ok, true);
    assert.equal(result.result.execution, "fork");
    assert.equal(result.result.task.ok, true);
    assert.match(result.result.task.output, /used web fetch/);
    assert.equal(result.result.task.tools[0].name, "web_fetch");
    assert.equal(result.result.task.tools[0].ok, true);
  } finally {
    await close(server);
  }
});

test("browser verifier agent_run uses browser risk approval", async () => {
  const cwd = await makeTempWorkspace();
  const approvals = [];
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    config: {
      networkMode: "lab-only",
      allowedHosts: [],
      lab: {
        gatewayUrl: "",
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: { profiles: [] },
      mcp: { servers: [] }
    },
    approve: async (request) => {
      approvals.push(request);
      return false;
    }
  });

  const result = await runtime.execute("agent_run", {
    profile: "browser-verifier",
    query: "verify local UI"
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0].decision.reason.includes("browser automation"), true);
  assert.equal(approvals[0].definition.name, "agent_run");
});

test("visual verifier agent_run uses browser risk approval", async () => {
  const cwd = await makeTempWorkspace();
  const approvals = [];
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    config: {
      networkMode: "lab-only",
      allowedHosts: [],
      lab: {
        gatewayUrl: "",
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: {
        profiles: [],
        vision: { enabled: true, model: "vision-model" }
      },
      mcp: { servers: [] }
    },
    approve: async (request) => {
      approvals.push(request);
      return false;
    }
  });

  const result = await runtime.execute("agent_run", {
    profile: "visual-verifier",
    purpose: "visual",
    query: "review screenshot layout"
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0].decision.reason.includes("browser automation"), true);
  assert.equal(approvals[0].definition.name, "agent_run");
});

test("full access agent_run starts write-capable subagents without approval", async () => {
  const cwd = await makeTempWorkspace();
  const approvals = [];
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    config: {
      networkMode: "offline",
      allowedHosts: [],
      lab: {
        gatewayUrl: "",
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: { profiles: [] },
      mcp: { servers: [] }
    },
    policy: { fullAccess: true },
    approve: async (request) => {
      approvals.push(request);
      return false;
    }
  });

  const result = await runtime.execute("agent_run", {
    profile: "junior",
    query: "try to write"
  });

  assert.equal(approvals.length, 0);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "AGENT_GATEWAY_NOT_CONFIGURED");
  assert.equal(result.blocked, undefined);
});

test("full access agent_run starts verifier without empty command denial", async () => {
  const cwd = await makeTempWorkspace();
  const approvals = [];
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    config: {
      networkMode: "offline",
      allowedHosts: [],
      lab: {
        gatewayUrl: "",
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: { profiles: [] },
      mcp: { servers: [] }
    },
    policy: { fullAccess: true },
    approve: async (request) => {
      approvals.push(request);
      return false;
    }
  });

  const result = await runtime.execute("agent_run", {
    profile: "verifier",
    taskId: "task-verifier-full-access",
    query: "run a validation command"
  });

  assert.equal(approvals.length, 0);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "AGENT_GATEWAY_NOT_CONFIGURED");
  assert.notEqual(result.decision?.reason, "empty commands are not executable");
  const rawTask = await fs.readFile(path.join(cwd, ".lab-agent", "tasks", "task-verifier-full-access.json"), "utf8");
  const task = JSON.parse(rawTask);
  assert.equal(task.status, "failed");
  assert.equal(task.profile, "verifier");
  assert.equal(task.error.code, "AGENT_GATEWAY_NOT_CONFIGURED");
});

test("background agent_run returns task and group immediately", async () => {
  const cwd = await makeTempWorkspace();
  const backgroundEvents = [];
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    config: {
      networkMode: "offline",
      allowedHosts: [],
      lab: {
        gatewayUrl: "",
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: {
        backgroundWakeup: {
          enabled: true,
          autoQueueParentPrompt: true,
          defaultWaitFor: "all"
        },
        profiles: []
      },
      mcp: { servers: [] }
    },
    policy: { fullAccess: true },
    parentSessionId: "session-bg-test",
    onBackgroundAgentEvent: (event) => backgroundEvents.push(event)
  });

  const result = await runtime.execute("agent_run", {
    profile: "explorer",
    taskId: "task-bg-explorer",
    groupId: "group-bg",
    background: true,
    query: "inspect in background"
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.background, true);
  assert.equal(result.result.taskId, "task-bg-explorer");
  assert.equal(result.result.groupId, "group-bg");
  assert.equal(listBackgroundAgentTasks({ parentSessionId: "session-bg-test" }).length, 1);

  await waitFor(async () => listBackgroundAgentTasks({ parentSessionId: "session-bg-test" }).length === 0);
  const rawGroup = await fs.readFile(path.join(cwd, ".lab-agent", "task-groups", "group-bg.json"), "utf8");
  const group = JSON.parse(rawGroup);
  assert.equal(group.status, "completed");
  assert.match(group.wakePrompt, /Ant Code subagent group completed/);
  const progress = backgroundEvents.find((event) => event.type === "subagent_group_progress");
  const wakeup = backgroundEvents.find((event) => event.type === "subagent_group_wakeup");
  assert.equal(progress?.waitFor, "all");
  assert.equal(progress?.wakeParent, true);
  assert.equal(wakeup?.waitFor, "all");
  assert.equal(wakeup?.wakeParent, true);
});

for (const enabledFirst of [true, false]) {
  test(`background agent_run wakes a mixed-policy group: enabledFirst=${enabledFirst}`, async (t) => {
    const cwd = await makeTempWorkspace();
    const parentSessionId = `mixed-wake-${enabledFirst}`;
    const events = [];
    t.after(async () => {
      await waitFor(async () => listBackgroundAgentTasks({ parentSessionId }).length === 0);
      await fs.rm(cwd, { recursive: true, force: true });
    });
    const store = createAgentTaskGroupStore({ cwd });
    await createAgentTaskStore({ cwd }).createTask({
      id: "first", groupId: "mixed", parentSessionId, profile: "explorer", status: "completed", output: "first result"
    });
    await store.ensureGroup({
      id: "mixed", parentSessionId, taskIds: ["first"],
      waitFor: enabledFirst ? "all" : "none", wakeParent: enabledFirst, wakeReason: "collect results"
    });
    const runtime = createToolRuntime({
      cwd,
      env: { LAB_AGENT_TRANSCRIPT_ENABLED: "false" },
      config: {
        networkMode: "offline", allowedHosts: [],
        lab: { gatewayUrl: "", gatewayProtocol: "lab-agent-gateway", gatewayApiKey: null },
        agents: { backgroundWakeup: { enabled: true, autoQueueParentPrompt: true, defaultWaitFor: "all" }, profiles: [] },
        mcp: { servers: [] }
      },
      policy: { fullAccess: true }, parentSessionId,
      onBackgroundAgentEvent: (event) => events.push(event)
    });
    const result = await runtime.execute("agent_run", {
      profile: "explorer", taskId: "second", groupId: "mixed", background: true,
      waitForGroup: enabledFirst ? "none" : "all", wakeParent: !enabledFirst,
      query: "inspect in background"
    });
    assert.equal(result.ok, true);
    assert.equal(result.result.waitForGroup, "all");
    assert.equal(result.result.wakeParent, true);
    assert.equal(result.result.wakePolicyMerged, enabledFirst);
    await waitFor(async () => listBackgroundAgentTasks({ parentSessionId }).length === 0);
    const read = await store.readGroup("mixed");
    assert.equal(read.ok, true);
    if (!read.ok) return;
    assert.ok(read.group.wakePromptQueuedAt);
    assert.match(read.group.wakePrompt, /first/);
    assert.match(read.group.wakePrompt, /second/);
    const wakes = events.filter((event) => event.type === "subagent_group_wakeup");
    assert.equal(wakes.length, 1);
    assert.equal(wakes[0].waitFor, "all");
    assert.equal(wakes[0].wakeParent, true);
  });
}

test("background agent_run persists a failed child when the gateway fetch fails", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    config: {
      networkMode: "online",
      allowedHosts: ["127.0.0.1"],
      lab: {
        gatewayUrl: "http://127.0.0.1:1/v1/chat",
        gatewayProtocol: "openai-chat",
        gatewayApiKey: "test",
        gatewayMaxRetries: 0,
        gatewayTimeoutMs: 250
      },
      agents: {
        backgroundWakeup: {
          enabled: true,
          autoQueueParentPrompt: true,
          defaultWaitFor: "all"
        },
        profiles: []
      },
      mcp: { servers: [] }
    },
    policy: { fullAccess: true },
    parentSessionId: "session-bg-fail"
  });

  const result = await runtime.execute("agent_run", {
    profile: "explorer",
    taskId: "task-bg-fail",
    groupId: "group-bg-fail",
    background: true,
    query: "inspect in background"
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.background, true);
  await waitFor(async () => {
    try {
      const rawTask = await fs.readFile(path.join(cwd, ".lab-agent", "tasks", "task-bg-fail.json"), "utf8");
      const rawGroup = await fs.readFile(path.join(cwd, ".lab-agent", "task-groups", "group-bg-fail.json"), "utf8");
      const task = JSON.parse(rawTask);
      const group = JSON.parse(rawGroup);
      return task.status !== "running" && group.status !== "running";
    } catch {
      return false;
    }
  }, 8000);
  const task = JSON.parse(await fs.readFile(path.join(cwd, ".lab-agent", "tasks", "task-bg-fail.json"), "utf8"));
  assert.equal(task.status, "failed");
  assert.ok(task.finishedAt);
  const group = JSON.parse(await fs.readFile(path.join(cwd, ".lab-agent", "task-groups", "group-bg-fail.json"), "utf8"));
  assert.equal(group.status, "partial");
  assert.ok(group.completedAt);
});

test("blocked agent_run writes a task record for TUI detail views", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    config: {
      networkMode: "offline",
      allowedHosts: [],
      lab: {
        gatewayUrl: "",
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: { profiles: [] },
      mcp: { servers: [] }
    },
    policy: { networkMode: "offline" }
  });

  const result = await runtime.execute("agent_run", {
    profile: "verifier",
    taskId: "task-verifier-blocked",
    query: "run a validation command"
  });
  const rawTask = await fs.readFile(path.join(cwd, ".lab-agent", "tasks", "task-verifier-blocked.json"), "utf8");
  const task = JSON.parse(rawTask);

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.equal(result.decision.decision, "ask");
  assert.doesNotMatch(result.decision.reason, /empty commands/);
  assert.equal(task.status, "blocked");
  assert.equal(task.profile, "verifier");
  assert.equal(task.error.code, "AGENT_RUN_BLOCKED");
  assert.match(task.output, /子智能体未启动/);
});

test("invalid agent_run writes a failed task record for TUI detail views", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    config: {
      networkMode: "offline",
      allowedHosts: [],
      lab: {
        gatewayUrl: "",
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: { profiles: [] },
      mcp: { servers: [] }
    },
    policy: { fullAccess: true },
    parentSessionId: "session-invalid-agent"
  });

  const result = await runtime.execute("agent_run", {
    profile: "explorer",
    taskId: "task-invalid-agent"
  });
  const rawTask = await fs.readFile(path.join(cwd, ".lab-agent", "tasks", "task-invalid-agent.json"), "utf8");
  const task = JSON.parse(rawTask);

  assert.equal(result.ok, false);
  assert.equal(result.error.code, "TOOL_INPUT_INVALID");
  assert.match(result.error.message, /query/);
  assert.equal(task.status, "failed");
  assert.equal(task.profile, "explorer");
  assert.equal(task.error.code, "TOOL_INPUT_INVALID");
  assert.match(task.output, /子智能体未启动/);
});

test("agent_run accepts message as a query alias", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    env: {
      LAB_AGENT_TRANSCRIPT_ENABLED: "false"
    },
    config: {
      networkMode: "offline",
      allowedHosts: [],
      lab: {
        gatewayUrl: "",
        gatewayProtocol: "lab-agent-gateway",
        gatewayApiKey: null
      },
      agents: { profiles: [] },
      mcp: { servers: [] }
    },
    policy: { fullAccess: true },
    parentSessionId: "session-agent-alias"
  });

  const result = await runtime.execute("agent_run", {
    profile: "explorer",
    taskId: "task-agent-alias",
    message: "inspect with alias"
  });
  const rawTask = await fs.readFile(path.join(cwd, ".lab-agent", "tasks", "task-agent-alias.json"), "utf8");
  const task = JSON.parse(rawTask);

  assert.equal(result.ok, true);
  assert.equal(task.prompt, "inspect with alias");
  assert.notEqual(task.status, "failed");
});

test("mcp_list tool exposes configured MCP servers and tools", async (t) => {
  const config = {
    mcp: {
      servers: [
        {
          name: "local-echo",
          transport: "stdio",
          command: process.execPath,
          args: [path.resolve("tests/fixtures/mcp-echo-server.ts")],
          toolRisks: { echo: "read" }
        }
      ]
    }
  };
  const mcpRuntime = createMcpRuntime({
    cwd: process.cwd(),
    config,
    policy: { networkMode: "offline" }
  });
  t.after(() => mcpRuntime.close());
  const runtime = createToolRuntime({
    cwd: process.cwd(),
    config,
    mcpRuntime
  });

  const servers = await runtime.execute("mcp_list", {});
  const tools = await runtime.execute("mcp_list", { server: "local-echo" });

  assert.equal(servers.ok, true);
  assert.equal(servers.result[0].name, "local-echo");
  assert.equal(tools.ok, true);
  assert.equal(tools.tools[0].name, "echo");
});

test("tool runtime records file changes and validation commands in workflow state", async () => {
  const cwd = await makeTempWorkspace();
  const workflowState = createWorkflowState();
  const runtime = createToolRuntime({
    cwd,
    workflowState,
    policy: {
      networkMode: "offline",
      approvals: {
        workspaceWrites: true,
        workspaceCommands: true
      }
    }
  });
  const shellTool = process.platform === "win32" ? "powershell" : "bash";
  const command = process.platform === "win32" ? "Get-Location" : "pwd";

  await runtime.execute("write_file", {
    path: "notes.txt",
    content: "hello\n"
  });
  await runtime.execute(shellTool, {
    command,
    timeoutMs: 10_000
  });

  assert.equal(workflowState.changes.length, 1);
  assert.equal(workflowState.changes[0].path, "notes.txt");
  assert.equal(workflowState.changes[0].created, true);
  assert.equal(workflowState.validations.length, 1);
  assert.equal(workflowState.validations[0].command, command);
  assert.equal(workflowState.validations[0].passed, true);
});

test("shell tools preserve full output for model context", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    policy: {
      networkMode: "offline",
      approvals: {
        workspaceCommands: true
      }
    }
  });
  const toolName = process.platform === "win32" ? "powershell" : "bash";
  const command = process.platform === "win32"
    ? "\"HEAD\"; 1..9000 | ForEach-Object { \"middle-$_\" }; \"TAIL\""
    : "printf 'HEAD\\n'; for i in $(seq 1 9000); do printf 'middle-%s\\n' \"$i\"; done; printf 'TAIL\\n'";

  const result = await runtime.execute(toolName, {
    command,
    timeoutMs: 120_000
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.stdoutTruncated, false);
  assert.match(result.result.stdout, /HEAD/);
  assert.doesNotMatch(result.result.stdout, /shell output truncated/);
  assert.match(result.result.stdout, /TAIL/);
  assert.match(result.result.stdout, /middle-4500/);
  assert.equal(typeof result.result.stdoutBytes, "number");
});

test("web_fetch fetches loopback HTML and converts it to markdown", async () => {
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<html><body><h1>Lab Page</h1><p>Hello <a href=\"/docs\">docs</a>.</p></body></html>");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    const runtime = createToolRuntime({
      cwd: process.cwd(),
      policy: { networkMode: "offline" }
    });
    const result = await runtime.execute("web_fetch", {
      url: `http://127.0.0.1:${address.port}/`,
      format: "markdown"
    });

    assert.equal(result.ok, true);
    assert.equal(result.result.status, 200);
    assert.match(result.result.content, /# Lab Page/);
    assert.match(result.result.content, /\[docs\]/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("web_fetch overall timeout includes a response body that never finishes", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/plain" });
    response.write("partial body");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const startedAt = Date.now();
  try {
    await assert.rejects(
      webFetchTool({
        url: `http://127.0.0.1:${address.port}/stalled-body`,
        timeoutMs: 1000,
        maxBytes: 4096
      }),
      (error) => error?.code === "WEB_FETCH_TIMEOUT"
    );
    assert.ok(Date.now() - startedAt < 3000);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("web_fetch caller abort interrupts a stalled response body", async () => {
  let bodyStartedResolve;
  const bodyStarted = new Promise((resolve) => {
    bodyStartedResolve = resolve;
  });
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/plain" });
    response.write("partial body");
    bodyStartedResolve();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const controller = new AbortController();
  try {
    const pending = webFetchTool({
      url: `http://127.0.0.1:${address.port}/caller-abort`,
      timeoutMs: 30_000,
      maxBytes: 4096,
      signal: controller.signal
    });
    await bodyStarted;
    controller.abort();
    await assert.rejects(pending, (error) => error?.name === "AbortError");
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("web_fetch rejects an oversized default response from Content-Length without waiting for its body", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      "content-type": "text/plain",
      "content-length": WEB_FETCH_DEFAULT_MAX_BYTES + 1
    });
    response.flushHeaders();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const startedAt = Date.now();
  try {
    await assert.rejects(
      webFetchTool({
        url: `http://127.0.0.1:${address.port}/oversized-content-length`,
        timeoutMs: 30_000
      }),
      (error) => error?.code === "WEB_FETCH_RESPONSE_TOO_LARGE"
        && error?.maxBytes === WEB_FETCH_DEFAULT_MAX_BYTES
    );
    assert.ok(Date.now() - startedAt < 3000);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("web_fetch explicit maxBytes truncates only at a valid UTF-8 boundary", async () => {
  const content = "你🙂再见";
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    response.end(content);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    const result = await webFetchTool({
      url: `http://127.0.0.1:${address.port}/utf8`,
      maxBytes: 5
    });

    assert.equal(result.truncated, true);
    assert.equal(result.content, "你");
    assert.ok(Buffer.byteLength(result.content, "utf8") <= 5);
    assert.equal(result.bytes, Buffer.byteLength(content, "utf8"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("web_fetch returns at an explicit limit when declared content stops at that boundary", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      "content-type": "text/plain",
      "content-length": 10
    });
    response.write("abcde");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const startedAt = Date.now();
  try {
    const result = await webFetchTool({
      url: `http://127.0.0.1:${address.port}/declared-oversize`,
      timeoutMs: 30_000,
      maxBytes: 5
    });

    assert.equal(result.content, "abcde");
    assert.equal(result.truncated, true);
    assert.equal(result.bytes, 10);
    assert.ok(Date.now() - startedAt < 3000);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("bounded response reading cancels and releases its reader after crossing the limit", async () => {
  let cancelled = false;
  let released = false;
  const reader = {
    async read() {
      return { done: false, value: Buffer.from("abcdef", "utf8") };
    },
    cancel() {
      cancelled = true;
    },
    releaseLock() {
      released = true;
    }
  };
  const response = /** @type {Response} */ (/** @type {unknown} */ ({
    headers: new Headers(),
    body: { getReader: () => reader }
  }));

  const result = await readResponseText(response, 3, { truncateOnLimit: true });

  assert.equal(result.text, "abc");
  assert.equal(result.truncated, true);
  assert.equal(cancelled, true);
  assert.equal(released, true);
});

test("HTTPS proxy raw collection rejects oversized bodies and destroys the socket", async () => {
  const socket = new FakeRawSocket();
  const pending = collectRawHttpResponse(
    "https://example.com/large",
    /** @type {import("node:net").Socket} */ (/** @type {unknown} */ (socket)),
    { maxBytes: 4 }
  );

  socket.emit("data", Buffer.from(
    "HTTP/1.1 200 OK\r\nContent-Length: 10\r\nContent-Type: text/plain\r\n\r\nabcdefghij",
    "latin1"
  ));

  await assert.rejects(pending, (error) => error?.code === "WEB_FETCH_RESPONSE_TOO_LARGE");
  assert.equal(socket.destroyed, true);
  assert.equal(socket.listenerCount("data"), 0);
});

test("HTTPS proxy raw collection returns a bounded partial response for explicit limits", async () => {
  const socket = new FakeRawSocket();
  const pending = collectRawHttpResponse(
    "https://example.com/large",
    /** @type {import("node:net").Socket} */ (/** @type {unknown} */ (socket)),
    { maxBytes: 5, truncateOnLimit: true }
  );

  socket.emit("data", Buffer.from(
    "HTTP/1.1 200 OK\r\nContent-Length: 10\r\nContent-Type: text/plain\r\n\r\nabcde",
    "latin1"
  ));
  const response = await pending;

  assert.equal(await response.text(), "abcde");
  assert.equal(socket.destroyed, true);
  assert.equal(socket.listenerCount("data"), 0);
});

test("web_fetch accepts URL aliases before execution", async () => {
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<html><body><h1>Alias Page</h1></body></html>");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    const runtime = createToolRuntime({
      cwd: process.cwd(),
      policy: { networkMode: "offline" }
    });
    const result = await runtime.execute("web_fetch", {
      target: `http://127.0.0.1:${address.port}/`,
      format: "markdown"
    });

    assert.equal(result.ok, true);
    assert.match(result.result.content, /# Alias Page/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("web_fetch prefers configured fetch MCP and respects its character limit", async (t) => {
  const mcpRuntime = createMcpRuntime({
    cwd: process.cwd(),
    config: {
      mcp: {
        servers: [
          {
            name: "fetch",
            transport: "stdio",
            command: process.execPath,
            args: [path.resolve("tests/fixtures/mcp-fetch-server.ts")],
            toolRisks: { fetch: "network" }
          }
        ]
      }
    },
    policy: {
      networkMode: "approved-web",
      allowedHosts: ["example.com"]
    },
    approve: async () => {
      throw new Error("approved MCP fetch URL should not ask");
    }
  });
  t.after(() => mcpRuntime.close());

  const runtime = createToolRuntime({
    cwd: process.cwd(),
    config: { web: { fetchProvider: "mcp-first" } },
    policy: {
      networkMode: "approved-web",
      allowedHosts: ["example.com"]
    },
    mcpRuntime
  });
  const result = await runtime.execute("web_fetch", {
    url: "example.com/docs"
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.provider, "mcp-fetch");
  assert.match(result.result.content, /mcp-fetch/);
  assert.match(result.result.content, /https:\/\/example\.com\/docs/);
  assert.match(result.result.content, /"max_length":999999/);
});

test("web_fetch continues at MCP character offsets and excludes transport markers from page text", async () => {
  const url = "https://example.com/docs";
  const calls = [];
  const runtime = createToolRuntime({ cwd: process.cwd(), mcpRuntime: {
    async callTool(server, tool, args) {
      calls.push(args);
      const body = args.start_index === 3 ? "第二段" :
        "你🙂a\n\n<error>Content truncated. Call the fetch tool with a start_index of 3 to get more content.</error>";
      return { ok: true, result: { content: [{ type: "text", text: "Contents of " + url + ":\n" + body }] } };
    }
  } });
  const first = await runtime.execute("web_fetch", { url });
  assert.equal(first.result.content, "你🙂a");
  assert.equal(first.result.truncated, true);
  assert.equal(first.result.nextOffset, 3);
  const next = await runtime.execute("web_fetch", { url, offset: first.result.nextOffset });
  assert.equal(calls[1].start_index, 3);
  assert.equal(next.result.content, "第二段");
  const bounded = await runtime.execute("web_fetch", { url, maxBytes: 7 });
  assert.equal(bounded.result.content, "你🙂");
  assert.equal(bounded.result.nextOffset, 2);
});

test("web_fetch honors explicit maxBytes for MCP fetch output", async (t) => {
  const mcpRuntime = createMcpRuntime({
    cwd: process.cwd(),
    config: {
      mcp: {
        servers: [
          {
            name: "fetch",
            transport: "stdio",
            command: process.execPath,
            args: [path.resolve("tests/fixtures/mcp-fetch-server.ts")],
            toolRisks: { fetch: "network" }
          }
        ]
      }
    },
    policy: {
      networkMode: "approved-web",
      allowedHosts: ["example.com"]
    }
  });
  t.after(() => mcpRuntime.close());

  const runtime = createToolRuntime({
    cwd: process.cwd(),
    config: { web: { fetchProvider: "mcp-first" } },
    policy: {
      networkMode: "approved-web",
      allowedHosts: ["example.com"]
    },
    mcpRuntime
  });
  const result = await runtime.execute("web_fetch", {
    url: "https://example.com/large",
    maxBytes: 1024
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.provider, "mcp-fetch");
  assert.equal(result.result.truncated, true);
  assert.equal(Buffer.byteLength(result.result.content, "utf8"), 1024);
  assert.equal(result.result.bytes, 4096);
});

test("web_fetch keeps MCP HTTP errors and robots restrictions out of page content", async () => {
  let fallbackRequests = 0;
  const server = createServer((_request, response) => {
    fallbackRequests += 1;
    response.end("Fallback body");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/data`;
    const scenarios = [
      { isError: true, text: `Failed to fetch ${url} - status code 404`, expected: /HTTP 404/ },
      { text: "Error executing tool fetch: robots.txt disallows fetching\nDisallow: /downloads", expected: /网站访问规则/ }
    ];
    for (const { isError, text, expected } of scenarios) {
      const runtime = createToolRuntime({
        cwd: process.cwd(),
        config: { web: { fetchProvider: "mcp-first" } },
        policy: { networkMode: "offline" },
        mcpRuntime: {
          async callTool() {
            return { ok: true, result: { isError, content: [{ type: "text", text }] } };
          }
        }
      });
      const result = await runtime.execute("web_fetch", { url });
      assert.equal(result.ok, false);
      assert.equal(result.error.code, "MCP_FETCH_FAILED");
      assert.match(result.error.message, expected);
      assert.equal(result.result, undefined);
      assert.doesNotMatch(result.error.message, /Disallow:/);
    }
    assert.equal(fallbackRequests, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("web_fetch truncates MCP output on a valid UTF-8 boundary", async () => {
  const runtime = createToolRuntime({
    cwd: process.cwd(),
    config: { web: { fetchProvider: "mcp-first" } },
    policy: { networkMode: "offline" },
    mcpRuntime: {
      async callTool() {
        return {
          ok: true,
          result: { content: [{ type: "text", text: "你🙂再见" }] }
        };
      }
    }
  });

  const result = await runtime.execute("web_fetch", {
    url: "http://127.0.0.1:9/utf8",
    maxBytes: 5
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.provider, "mcp-fetch");
  assert.equal(result.result.content, "你");
  assert.ok(Buffer.byteLength(result.result.content, "utf8") <= 5);
});

test("web_fetch rejects oversized default MCP output without falling back to builtin fetch", async () => {
  const runtime = createToolRuntime({
    cwd: process.cwd(),
    config: { web: { fetchProvider: "mcp-first" } },
    policy: { networkMode: "offline" },
    mcpRuntime: {
      async callTool() {
        return {
          ok: true,
          result: {
            content: [{ type: "text", text: "x".repeat(WEB_FETCH_DEFAULT_MAX_BYTES + 1) }]
          }
        };
      }
    }
  });

  const result = await runtime.execute("web_fetch", {
    url: "http://127.0.0.1:9/oversized"
  });

  assert.equal(result.ok, false);
  assert.equal(result.error.code, "WEB_FETCH_RESPONSE_TOO_LARGE");
});

test("web_fetch treats an oversized MCP transport frame as terminal", async () => {
  const runtime = createToolRuntime({
    cwd: process.cwd(),
    config: { web: { fetchProvider: "mcp-first" } },
    policy: { networkMode: "offline" },
    mcpRuntime: {
      async callTool() {
        return {
          ok: false,
          error: {
            code: "MCP_TRANSPORT_FRAME_TOO_LARGE",
            message: "oversized fixture frame"
          }
        };
      }
    }
  });

  const result = await runtime.execute("web_fetch", {
    url: "http://127.0.0.1:9/transport-frame"
  });

  assert.equal(result.ok, false);
  assert.equal(result.error.code, "MCP_TRANSPORT_FRAME_TOO_LARGE");
});

test("Windows bash launch converts WSL cwd instead of passing a Windows path", () => {
  const launch = resolveBashInvocation(
    "D:\\ant-code-worktrees\\typescript-trial",
    "pwd",
    {
      platform: "win32",
      executable: "C:\\Windows\\System32\\bash.exe",
      env: { SystemRoot: "C:\\Windows" }
    }
  );
  assert.equal(launch.executable, "C:\\Windows\\System32\\bash.exe");
  assert.equal(launch.args[0], "-lc");
  assert.match(launch.args[1], /cd '\/mnt\/d\/ant-code-worktrees\/typescript-trial' && pwd/);
  assert.match(String(launch.cwd).replace(/\//g, "\\").toLowerCase(), /c:\\windows/);
});

test("web_search is blocked by lab-only policy for public fallback search", async () => {
  const runtime = createToolRuntime({
    cwd: process.cwd(),
    policy: { networkMode: "lab-only", allowedHosts: [] }
  });

  const result = await runtime.execute("web_search", { query: "ant code" });

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.equal(result.decision.decision, "deny");
});

test("duckduckgo html parser extracts result titles and URLs", () => {
  const results = parseDuckDuckGoHtml(`
    <div class="result">
      <a class="result__a" href="/l/?uddg=https%3A%2F%2Fexample.com%2Fdocs">Example Docs</a>
      <div class="result__snippet">Official documentation snippet.</div>
    </div>
  `);

  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Example Docs");
  assert.equal(results[0].url, "https://example.com/docs");
  assert.match(results[0].snippet, /Official documentation/);
});

test("wikipedia search parser maps MediaWiki JSON to article URLs", () => {
  const results = parseWikipediaQueryJson({
    query: {
      search: [
        {
          title: "Camponotus",
          snippet: "A genus of <span class=\"searchmatch\">ants</span> in the subfamily Formicinae."
        }
      ]
    }
  }, "en");

  assert.equal(wikipediaLanguageForQuery("Camponotus japonicus"), "en");
  assert.equal(wikipediaLanguageForQuery("日本弓背蚁"), "zh");
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Camponotus");
  assert.equal(results[0].url, "https://en.wikipedia.org/wiki/Camponotus");
  assert.equal(results[0].engine, "wikipedia");
  assert.match(results[0].snippet, /genus of ants/);
});

test("bing html parser extracts result titles and URLs", () => {
  const results = parseBingHtml(`
    <li class="b_algo">
      <h2><a href="https://www.antweb.org/description.do?genus=solenopsis">Solenopsis invicta</a></h2>
      <cite>https://www.antweb.org › description</cite>
      <p>Red imported fire ant species page.</p>
    </li>
    <li class="b_algo">
      <h2><a href="https://www.bing.com/ck/a?u=abc">Tracker</a></h2>
      <cite>www.example.com/fire-ants</cite>
      <p>Wrapped result.</p>
    </li>
  `);

  assert.equal(results.length, 2);
  assert.equal(results[0].url, "https://www.antweb.org/description.do?genus=solenopsis");
  assert.equal(results[0].engine, "bing");
  assert.equal(results[1].url, "https://www.example.com/fire-ants");
});

test("document_intake extracts markdown from local HTML documents", async () => {
  const cwd = await makeTempWorkspace();
  await fs.writeFile(path.join(cwd, "report.html"), "<h1>Report</h1><p>Alpha beta.</p>", "utf8");

  const result = await documentIntakeTool({ cwd, path: "report.html" });

  assert.equal(result.supported, true);
  assert.equal(result.kind, "html");
  assert.match(result.content, /# Report/);
  assert.match(result.content, /Alpha beta/);
});

test("built-in web_fetch reads a PDF page window from the binary response", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response(twoPageHelloPdf(), { headers: { "content-type": "application/pdf" } }));
  const runtime = createToolRuntime({ cwd: process.cwd(), env: { NO_PROXY: "*" }, config: { web: { fetchProvider: "auto" } } });
  const read = await runtime.execute("web_fetch", { url: "http://localhost/paper.pdf", pageStart: 2 });
  assert.equal(read.result.pageStart, 2);
  assert.equal(read.result.totalPages, 2);
  assert.match(read.result.content, /Page Two/);
  assert.doesNotMatch(read.result.content, /Page One/);
});

test("document_intake extracts PDF text-layer windows", async () => {
  const cwd = await makeTempWorkspace();
  await fs.writeFile(path.join(cwd, "paper.pdf"), twoPageHelloPdf());

  const first = await documentIntakeTool({ cwd, path: "paper.pdf", maxPages: 1 });
  const second = await documentIntakeTool({ cwd, path: "paper.pdf", pageStart: 2, maxPages: 1 });

  assert.equal(first.supported, true);
  assert.equal(first.kind, "pdf");
  assert.equal(first.totalPages, 2);
  assert.equal(first.truncated, true);
  assert.match(first.content, /Page One/);
  assert.doesNotMatch(first.content, /Page Two/);
  assert.match(second.content, /Page Two/);
  assert.doesNotMatch(second.content, /Page One/);
});

test("encodePng writes a PNG signature for raw pixels", () => {
  const png = encodePng(1, 1, 3, Buffer.from([255, 0, 0]));
  assert.deepEqual(png.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
});

test("composer document ingest saves an attached PDF and extracts its text layer", async () => {
  const cwd = await makeTempWorkspace();
  const pdf = twoPageHelloPdf();
  const ingested = await ingestComposerDocuments({
    cwd,
    attachments: [{
      type: "document",
      name: "paper.pdf",
      mimeType: "application/pdf",
      size: pdf.length,
      data: pdf.toString("base64")
    }]
  });
  assert.match(ingested.promptAppendix, /Attached document: paper\.pdf/);
  assert.match(ingested.promptAppendix, /Page One/);
  assert.match(ingested.promptAppendix, /Do not glob the workspace/);
  assert.match(ingested.promptAppendix, /usable text layer/);
  assert.equal(ingested.visionImages.length, 0);
  assert.equal(ingested.pdfDocuments.length, 0);
  const saved = await fs.readdir(path.join(cwd, "ant-code-uploads"));
  assert.equal(saved.some((name) => name.endsWith("paper.pdf")), true);
});

test("composer uploads add gitignore entries so ant-code-uploads stays untracked", async () => {
  const cwd = await makeTempWorkspace();
  const pdf = twoPageHelloPdf();
  await storeComposerAttachments(cwd, [{
    type: "document",
    name: "paper.pdf",
    data: pdf.toString("base64")
  }]);
  const rootIgnore = await fs.readFile(path.join(cwd, ".gitignore"), "utf8");
  const innerIgnore = await fs.readFile(path.join(cwd, "ant-code-uploads", ".gitignore"), "utf8");
  assert.match(rootIgnore, /ant-code-uploads\//);
  assert.match(innerIgnore, /^\*\n!\.gitignore\n$/);
  await storeComposerAttachments(cwd, [{
    type: "document",
    name: "second.pdf",
    data: pdf.toString("base64")
  }]);
  const again = await fs.readFile(path.join(cwd, ".gitignore"), "utf8");
  assert.equal(again.split("ant-code-uploads/").length - 1, 1);
});

test("transcript persistence keeps composer attachment chips without bytes", () => {
  const message = persistableUserTurnMessage("总结一下", [{
    type: "document",
    name: "note.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    size: 12,
    path: "ant-code-uploads/1-note.docx",
    data: "AAAA"
  }]);
  const transcript = persistableTranscriptMessages([message], { goal: { enabled: false } });
  const model = persistableContextMessages([message]);

  assert.equal(message.attachments[0].path, "ant-code-uploads/1-note.docx");
  assert.equal(message.attachments[0].data, undefined);
  assert.equal(transcript[0].attachments[0].path, "ant-code-uploads/1-note.docx");
  assert.equal(transcript[0].attachments[0].data, undefined);
  assert.equal(model[0].attachments, undefined);
});

test("composer document ingest previews large text instead of dumping it into the prompt", async () => {
  const cwd = await makeTempWorkspace();
  const csv = `id,name\n${Array.from({ length: 4000 }, (_, index) => `${index},row-${index}`).join("\n")}\n`;
  const ingested = await ingestComposerDocuments({
    cwd,
    attachments: [{
      type: "document",
      name: "table.csv",
      mimeType: "text/csv",
      size: Buffer.byteLength(csv),
      data: Buffer.from(csv).toString("base64")
    }]
  });
  assert.match(ingested.promptAppendix, /preview truncated/);
  assert.equal(ingested.promptAppendix.includes("row-3999"), false);
  assert.ok(ingested.promptAppendix.length < csv.length);
});

test("document_intake rejects oversized Office archives before parsing", async () => {
  const cwd = await makeTempWorkspace();
  const target = path.join(cwd, "oversized.docx");
  const handle = await fs.open(target, "w");
  await handle.truncate(20 * 1024 * 1024 + 1);
  await handle.close();

  const result = await documentIntakeTool({ cwd, path: "oversized.docx" });

  assert.equal(result.supported, false);
  assert.equal(result.maxBytes, 20 * 1024 * 1024);
  assert.equal(result.error.code, "DOCUMENT_TOO_LARGE");
});

test("document_intake reports input cap and format failures and returns a workbook preview to the model", async () => {
  const cwd = await makeTempWorkspace();
  await fs.writeFile(path.join(cwd, "scores.xlsx"), createXlsxBuffer([["Name", "Score"], ["Sample", "98"]]));
  await fs.writeFile(path.join(cwd, "example.py"), "print('sample')\n", "utf8");
  const runtime = createToolRuntime({ cwd });

  const tooLarge = await runtime.execute("document_intake", { path: "scores.xlsx", maxBytes: 100 });
  const limit = formatToolResultForModel("document_intake", tooLarge);
  assert.equal(tooLarge.ok, false);
  assert.match(limit.content, /ok=false[\s\S]*DOCUMENT_TOO_LARGE[\s\S]*100-byte limit[\s\S]*path=scores\.xlsx/);

  const workbook = await runtime.execute("document_intake", { path: "scores.xlsx" });
  const preview = formatToolResultForModel("document_intake", workbook);
  assert.equal(workbook.ok, true);
  assert.match(preview.content, /path=scores\.xlsx[\s\S]*Sample[\s\S]*98/);

  const unsupported = await runtime.execute("document_intake", { path: "example.py" });
  const unsupportedView = formatToolResultForModel("document_intake", unsupported);
  assert.equal(unsupported.ok, false);
  assert.match(unsupportedView.content, /ok=false[\s\S]*DOCUMENT_UNSUPPORTED_FORMAT[\s\S]*Use read_file/);
});

test("full access document_intake can read outside the workspace", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-full-access-doc-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.html");
  await fs.mkdir(cwd, { recursive: true });
  await fs.writeFile(outside, "<h1>Outside Report</h1><p>Full access.</p>", "utf8");

  const result = await documentIntakeTool({
    cwd,
    path: outside,
    policy: { fullAccess: true }
  });

  assert.equal(result.supported, true);
  assert.equal(result.path, outside);
  assert.match(result.content, /# Outside Report/);
});

test("document_intake normalizes quoted paths and reports clear missing document errors", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-doc-quoted-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.md");
  await fs.mkdir(cwd, { recursive: true });
  await fs.writeFile(outside, "# Quoted Document\n", "utf8");
  const runtime = createToolRuntime({
    cwd,
    policy: { fullAccess: true }
  });

  const quoted = await runtime.execute("document_intake", {
    path: `"${outside}"`,
    maxBytes: 4096
  });
  const missing = await runtime.execute("document_intake", {
    path: path.join(root, "missing.md"),
    maxBytes: 4096
  });

  assert.equal(quoted.ok, true);
  assert.match(quoted.result.content, /Quoted Document/);
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, "DOCUMENT_NOT_FOUND");
  assert.match(missing.error.message, /missing\.md/);
  assert.match(missing.error.message, /from path=/);
});

test("document_intake asks before reading outside the workspace", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-doc-outside-ask-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.md");
  await fs.mkdir(cwd, { recursive: true });
  await fs.writeFile(outside, "# Outside\n\nNeeds approval.\n", "utf8");
  const runtime = createToolRuntime({ cwd });

  const result = await runtime.execute("document_intake", {
    path: outside,
    maxBytes: 4096
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.equal(result.decision.decision, "ask");
  assert.equal(result.decision.outsideWorkspace, true);
});

test("approved outside-workspace document_intake executes in plan mode", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-doc-outside-approved-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside.md");
  const approvals = [];
  await fs.mkdir(cwd, { recursive: true });
  await fs.writeFile(outside, "# Outside\n\nApproved document read.\n", "utf8");
  const runtime = createToolRuntime({
    cwd,
    approve: async (request) => {
      approvals.push(request);
      return true;
    }
  });

  const result = await runtime.execute("document_intake", {
    path: outside,
    maxBytes: 4096
  });

  assert.equal(result.ok, true);
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0].decision.outsideWorkspace, true);
  assert.equal(result.result.path, outside);
  assert.match(result.result.content, /Approved document read/);
});

test("git status and diff tools return full git output", async (t) => {
  if (!(await gitAvailable())) {
    t.skip("git executable is not available");
    return;
  }

  const cwd = await makeTempWorkspace();
  await execGit(cwd, ["init"]);
  await fs.writeFile(path.join(cwd, "notes.txt"), "before\n", "utf8");
  await execGit(cwd, ["add", "notes.txt"]);
  await execGit(cwd, ["-c", "user.email=test@example.invalid", "-c", "user.name=Test User", "commit", "-m", "init"]);
  await fs.writeFile(path.join(cwd, "notes.txt"), "after\n", "utf8");

  const runtime = createToolRuntime({ cwd });
  const status = await runtime.execute("git_status", {});
  const diff = await runtime.execute("git_diff", { pathspecs: ["notes.txt"] });

  assert.equal(status.ok, true);
  assert.match(status.result.stdout, /notes\.txt/);
  assert.equal(status.result.status.unstaged.some((file) => file.path === "notes.txt"), true);
  assert.equal(diff.ok, true);
  assert.match(diff.result.stdout, /\+after/);
});

test("git read tools expose structured log, show, branch, stash, and tag data", async (t) => {
  if (!(await gitAvailable())) {
    t.skip("git executable is not available");
    return;
  }

  const cwd = await makeTempWorkspace();
  await execGit(cwd, ["init"]);
  await fs.writeFile(path.join(cwd, "notes.txt"), "hello\n", "utf8");
  await execGit(cwd, ["add", "notes.txt"]);
  await execGit(cwd, ["-c", "user.email=test@example.invalid", "-c", "user.name=Test User", "commit", "-m", "init"]);
  await execGit(cwd, ["tag", "v0.1.0"]);

  const runtime = createToolRuntime({ cwd });
  const log = await runtime.execute("git_log", { maxCount: 5 });
  const show = await runtime.execute("git_show", { revision: "HEAD", stat: true });
  const branches = await runtime.execute("git_branch_list", {});
  const tags = await runtime.execute("git_tag_list", { pattern: "v*" });
  const stashes = await runtime.execute("git_stash_list", {});

  assert.equal(log.ok, true);
  assert.equal(log.result.commits[0].subject, "init");
  assert.equal(show.ok, true);
  assert.match(show.result.stdout, /notes\.txt/);
  assert.equal(branches.ok, true);
  assert.equal(branches.result.branches.some((branch) => branch.current), true);
  assert.equal(tags.ok, true);
  assert.deepEqual(tags.result.tags, ["v0.1.0"]);
  assert.equal(stashes.ok, true);
  assert.deepEqual(stashes.result.stashes, []);
});

test("git write tools require approval and commit explicit staged paths", async (t) => {
  if (!(await gitAvailable())) {
    t.skip("git executable is not available");
    return;
  }

  const cwd = await makeTempWorkspace();
  await execGit(cwd, ["init"]);
  await execGit(cwd, ["config", "user.email", "test@example.invalid"]);
  await execGit(cwd, ["config", "user.name", "Test User"]);
  await fs.writeFile(path.join(cwd, "notes.txt"), "hello\n", "utf8");
  const approvals = [];
  const runtime = createToolRuntime({
    cwd,
    approve: async (request) => {
      approvals.push(request);
      return true;
    }
  });

  const add = await runtime.execute("git_add", { paths: ["notes.txt"] });
  const commit = await runtime.execute("git_commit", { message: "add notes" });
  const log = await runtime.execute("git_log", { maxCount: 1 });

  assert.equal(add.ok, true);
  assert.equal(commit.ok, true);
  assert.equal(commit.result.committed, true);
  assert.deepEqual(commit.result.stagedFiles, ["notes.txt"]);
  assert.equal(log.result.commits[0].subject, "add notes");
  assert.deepEqual(approvals.map((item) => item.toolName), ["git_add", "git_commit"]);
});

test("git write tools reject broad add paths and empty commits", async (t) => {
  if (!(await gitAvailable())) {
    t.skip("git executable is not available");
    return;
  }

  const cwd = await makeTempWorkspace();
  await execGit(cwd, ["init"]);
  await execGit(cwd, ["config", "user.email", "test@example.invalid"]);
  await execGit(cwd, ["config", "user.name", "Test User"]);
  const runtime = createToolRuntime({
    cwd,
    policy: { approvals: { workspaceWrites: true } }
  });

  const broad = await runtime.execute("git_add", { paths: ["."] });
  const emptyCommit = await runtime.execute("git_commit", { message: "empty" });

  assert.equal(broad.ok, false);
  assert.match(broad.error.message, /explicit file or directory paths/);
  assert.equal(emptyCommit.ok, true);
  assert.equal(emptyCommit.result.committed, false);
  assert.equal(emptyCommit.result.error.code, "GIT_NOTHING_STAGED");
});

test("ask_user requires an interactive callback", async () => {
  const runtime = createToolRuntime({ cwd: process.cwd() });
  const blocked = await runtime.execute("ask_user", { question: "Which file?" });

  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, "USER_INPUT_UNAVAILABLE");

  const interactive = createToolRuntime({
    cwd: process.cwd(),
    askUser: async (input) => ({
      answer: `answered: ${input.question}`,
      selectedChoices: input.choices?.map((choice) => choice.label ?? choice) ?? []
    })
  });
  const answered = await interactive.execute("ask_user", {
    question: "Which file?",
    choices: [{ label: "README.md" }],
    multiple: true
  });

  assert.equal(answered.ok, true);
  assert.equal(answered.result.answer, "answered: Which file?");
  assert.deepEqual(answered.result.selectedChoices, ["README.md"]);
});

test("powershell readonly commands execute through tool runtime", { skip: process.platform !== "win32" ? "PowerShell executable is only assumed in Windows CI for now" : false }, async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({ cwd, policy: { networkMode: "offline" } });
  const result = await runtime.execute("powershell", {
    command: "Get-Location",
    timeoutMs: 10_000
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.exitCode, 0);
  assert.match(result.result.stdout, new RegExp(escapeRegex(cwd)));
});

test("powershell mutating commands are blocked without approval", { skip: process.platform !== "win32" ? "PowerShell executable is only assumed in Windows CI for now" : false }, async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({ cwd, policy: { networkMode: "offline" } });
  const result = await runtime.execute("powershell", {
    command: "Set-Content -LiteralPath notes.txt -Value hello",
    timeoutMs: 10_000
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  await assert.rejects(fs.readFile(path.join(cwd, "notes.txt"), "utf8"), /ENOENT/);
});

test("powershell artifact writes are recorded as workflow file changes", { skip: process.platform !== "win32" ? "PowerShell executable is only assumed in Windows CI for now" : false }, async () => {
  const cwd = await makeTempWorkspace();
  const workflow = createWorkflowState();
  const runtime = createToolRuntime({
    cwd,
    workflowState: workflow,
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const result = await runtime.execute("powershell", {
    command: "Set-Content -LiteralPath chart.png -Value dummy",
    timeoutMs: 10_000
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.exitCode, 0);
  assert.equal(workflow.changes.some((change) => String(change.path).replace(/\\/g, "/").endsWith("chart.png")), true);
});

test("powershell mutating commands execute with approval", { skip: process.platform !== "win32" ? "PowerShell executable is only assumed in Windows CI for now" : false }, async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const result = await runtime.execute("powershell", {
    command: "Set-Content -LiteralPath notes.txt -Value hello",
    timeoutMs: 10_000
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.exitCode, 0);
  assert.match(await fs.readFile(path.join(cwd, "notes.txt"), "utf8"), /hello/);
});

test("shell runtime accepts common command field aliases", { skip: process.platform !== "win32" ? "PowerShell executable is only assumed in Windows CI for now" : false }, async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const result = await runtime.execute("powershell", {
    cmd: "Write-Output alias-ok",
    timeoutMs: 10_000
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.exitCode, 0);
  assert.match(result.result.stdout, /alias-ok/);
});

test("full access shell commands can see secret-like env vars", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    env: {
      ...process.env,
      LAB_SECRET_TOKEN: "full-access-secret"
    },
    policy: {
      networkMode: "offline",
      fullAccess: true
    }
  });
  const command = process.platform === "win32"
    ? "[Console]::Write($env:LAB_SECRET_TOKEN)"
    : "printf '%s' \"$LAB_SECRET_TOKEN\"";
  const result = await runtime.execute(process.platform === "win32" ? "powershell" : "bash", {
    command,
    timeoutMs: 10_000
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.exitCode, 0);
  assert.match(result.result.stdout, /full-access-secret/);
  assert.equal(result.result.scrubbedEnv.includes("LAB_SECRET_TOKEN"), false);
});

test("shell tools stop promptly when the runtime signal is aborted", async () => {
  const cwd = await makeTempWorkspace();
  const controller = new AbortController();
  const runtime = createToolRuntime({
    cwd,
    signal: controller.signal,
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const shellTool = process.platform === "win32" ? "powershell" : "bash";
  const command = process.platform === "win32" ? "Start-Sleep -Seconds 20" : "sleep 20";
  const startedAt = Date.now();
  const pending = runtime.execute(shellTool, {
    command,
    timeoutMs: 60_000
  });

  setTimeout(() => controller.abort(), 100);
  const result = await pending;

  assert.equal(result.ok, false);
  assert.equal(result.interrupted, true);
  assert.equal(result.error.code, "SHELL_INTERRUPTED");
  assert.ok(Date.now() - startedAt < 5000);
});

test("foreground shell refuses known long discover commands", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const result = await runtime.execute(process.platform === "win32" ? "powershell" : "bash", {
    command: "python -m antscan_downloader.cli discover --config config.toml",
    timeoutMs: 60_000
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.equal(result.error.code, "BACKGROUND_SHELL_REQUIRED");
});

test("background shell keeps the worker alive after launch returns", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    parentSessionId: "session-keepalive-terminal",
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const command = process.platform === "win32"
    ? "Start-Sleep -Seconds 20"
    : "sleep 20";
  const result = await runtime.execute("background_shell", {
    command,
    title: "Keepalive terminal",
    taskId: "keepalive-terminal"
  });

  try {
    assert.equal(result.ok, true);
    assert.equal(result.result.started, true);
    assert.equal(result.result.detached, process.platform !== "win32");
    assert.ok(result.result.pid);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(await processAlive(result.result.pid), true);
    const tasks = listBackgroundTerminalTasks({
      cwd,
      parentSessionId: "session-keepalive-terminal",
      taskId: "keepalive-terminal"
    });
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].status, "running");
    assert.equal(tasks[0].pid, result.result.pid);
  } finally {
    if (result.result?.pid) {
      await killProcessTree(result.result.pid);
    }
  }
});

test("background shell persists terminal task records", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    parentSessionId: "session-persisted-terminal",
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const command = process.platform === "win32"
    ? "Start-Sleep -Seconds 10"
    : "sleep 10";
  const result = await runtime.execute("background_shell", {
    command,
    title: "Persisted terminal",
    taskId: "persisted-terminal"
  });

  try {
    assert.equal(result.ok, true);
    assert.equal(result.result.started, true);
    const tasks = listBackgroundTerminalTasks({
      cwd,
      parentSessionId: "session-persisted-terminal",
      taskId: "persisted-terminal"
    });
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].status, "running");
    assert.equal(tasks[0].pid, result.result.pid);
    const record = JSON.parse(await fs.readFile(path.join(cwd, ".lab-agent", "background-terminal", "tasks", "persisted-terminal.json"), "utf8"));
    assert.equal(record.taskId, "persisted-terminal");
    assert.equal(record.parentSessionId, "session-persisted-terminal");
  } finally {
    if (result.result?.pid) {
      await killProcessTree(result.result.pid);
    }
  }
});

test("background terminal tools list and cancel registered tasks", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    parentSessionId: "session-terminal-tools",
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const command = process.platform === "win32"
    ? "Start-Sleep -Seconds 10"
    : "sleep 10";
  const started = await runtime.execute("background_shell", {
    command,
    title: "Terminal tools target",
    taskId: "terminal-tools-target"
  });

  try {
    assert.equal(started.ok, true);
    assert.equal(started.result.started, true);

    const listed = await runtime.execute("background_terminal_list", {});
    assert.equal(listed.ok, true);
    assert.equal(listed.result.count, 1);
    assert.equal(listed.result.tasks[0].taskId, "terminal-tools-target");
    assert.equal(listed.result.tasks[0].status, "running");

    const cancelled = await runtime.execute("background_terminal_cancel", {
      taskId: "terminal-tools-target"
    });
    assert.equal(cancelled.ok, true);
    assert.deepEqual(cancelled.result.cancelledTaskIds, ["terminal-tools-target"]);

    const all = await runtime.execute("background_terminal_list", {
      activeOnly: false
    });
    assert.equal(all.ok, true);
    assert.equal(all.result.tasks.find((task) => task.taskId === "terminal-tools-target").status, "cancelled");
  } finally {
    if (started.result?.pid) {
      await killProcessTree(started.result.pid);
    }
  }
});

test("background terminal cancel respects readonly permission policy", async () => {
  const cwd = await makeTempWorkspace();
  const starter = createToolRuntime({
    cwd,
    parentSessionId: "session-terminal-readonly",
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const readonly = createToolRuntime({
    cwd,
    parentSessionId: "session-terminal-readonly",
    policy: {
      readonly: true,
      networkMode: "offline"
    }
  });
  const command = process.platform === "win32"
    ? "Start-Sleep -Seconds 10"
    : "sleep 10";
  const started = await starter.execute("background_shell", {
    command,
    title: "Readonly cancel target",
    taskId: "readonly-cancel-target"
  });

  try {
    assert.equal(started.ok, true);
    const result = await readonly.execute("background_terminal_cancel", {
      taskId: "readonly-cancel-target"
    });
    assert.equal(result.ok, false);
    assert.equal(result.blocked, true);
    assert.equal(result.decision.decision, "deny");
  } finally {
    if (started.result?.pid) {
      await killProcessTree(started.result.pid);
    }
  }
});

test("background shell exposes a starting terminal record before launcher completion", async () => {
  const cwd = await makeTempWorkspace();
  const controller = new AbortController();
  const terminalEvents = [];
  const runtime = createToolRuntime({
    cwd,
    parentSessionId: "session-starting-terminal",
    signal: controller.signal,
    onBackgroundTerminalEvent: (event) => terminalEvents.push(event),
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const command = process.platform === "win32"
    ? "Start-Sleep -Seconds 10"
    : "sleep 10";
  const pending = runtime.execute("background_shell", {
    command,
    title: "Starting terminal",
    taskId: "starting-terminal"
  });

  try {
    await waitFor(() => {
      const tasks = listBackgroundTerminalTasks({
        cwd,
        parentSessionId: "session-starting-terminal",
        taskId: "starting-terminal"
      });
      return tasks.length === 1 && ["starting", "running"].includes(tasks[0].status);
    }, 3000);
  } finally {
    controller.abort();
  }
  const result = await pending;
  assert.equal(terminalEvents[0]?.type, "background_terminal_registered");
  assert.equal(terminalEvents[0]?.taskId, "starting-terminal");
  assert.equal(terminalEvents[0]?.status, "starting");
  const tasks = listBackgroundTerminalTasks({
    cwd,
    parentSessionId: "session-starting-terminal",
    taskId: "starting-terminal"
  });
  assert.equal(tasks.length, 1);
  assert.equal(["cancelled", "failed", "completed", "running"].includes(tasks[0].status), true);
  if (result.result?.pid) {
    await killProcessTree(result.result.pid);
  }
});

test("background shell registry records the exit of an externally killed terminal task", async () => {
  const cwd = await makeTempWorkspace();
  const runtime = createToolRuntime({
    cwd,
    parentSessionId: "session-killed-terminal",
    policy: {
      networkMode: "offline",
      approvals: { workspaceCommands: true }
    }
  });
  const command = process.platform === "win32"
    ? "Start-Sleep -Seconds 20"
    : "sleep 20";
  const result = await runtime.execute("background_shell", {
    command,
    title: "Killed terminal",
    taskId: "killed-terminal"
  });

  assert.equal(result.ok, true);
  assert.equal(result.result.started, true);
  const isWindows = process.platform === "win32";
  if (isWindows) {
    await execFileAsync("taskkill", ["/pid", String(result.result.pid), "/t", "/f"]);
  } else {
    await killProcessTree(result.result.pid);
  }
  const expected = isWindows ? "failed" : "completed";
  await waitFor(() => {
    const tasks = listBackgroundTerminalTasks({
      cwd,
      parentSessionId: "session-killed-terminal",
      taskId: "killed-terminal"
    });
    return tasks.length === 1 && tasks[0].status !== "running";
  }, 3000);
  const tasks = listBackgroundTerminalTasks({
    cwd,
    parentSessionId: "session-killed-terminal",
    taskId: "killed-terminal"
  });
  assert.equal(tasks[0].status, expected);
  const record = JSON.parse(await fs.readFile(path.join(cwd, ".lab-agent", "background-terminal", "tasks", "killed-terminal.json"), "utf8"));
  assert.equal(record.status, expected);
  if (isWindows) {
    assert.equal(tasks[0].exitCode, 1);
    assert.equal(record.exitCode, 1);
  }
  assert.ok(record.finishedAt);
});

test("background terminal liveness sampling never runs tasklist synchronously", async () => {
  const source = await fs.readFile(
    new URL("../../src/agents/background-terminal-registry.ts", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(source, /\bspawnSync\b/);
  assert.match(source, /processSnapshotInFlight/);
  assert.match(source, /scheduleProcessLivenessSnapshot\(\)/);
});

function twoPageHelloPdf() {
  return Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R 6 0 R]/Count 2>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 75>>stream
BT /F1 12 Tf 20 100 Td (Page One has a usable extracted text layer.) Tj ET
endstream
endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
6 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 7 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
7 0 obj<</Length 76>>stream
BT /F1 12 Tf 20 100 Td (Page Two continues the extracted text layer.) Tj ET
endstream
endobj
trailer<</Root 1 0 R>>
%%EOF
`);
}

async function makeTempWorkspace() {
  return fs.mkdtemp(path.join(os.tmpdir(), "lab-agent-test-"));
}

async function processAlive(pid) {
  if (process.platform === "win32") {
    try {
      const { stdout } = await execFileAsync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"]);
      return String(stdout).includes(String(pid));
    } catch {
      return false;
    }
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function killProcessTree(pid) {
  if (process.platform === "win32") {
    try {
      await execFileAsync("taskkill", ["/pid", String(pid), "/t", "/f"]);
    } catch {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        // Already exited or cannot be controlled in this environment.
      }
    }
    return;
  }
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Already exited.
    }
  }
}

function createToolGateway(requests, fixture) {
  return createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/v1/chat") {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { code: "NOT_FOUND" } }));
      return;
    }

    const body = await readRequestJson(request);
    requests.push(body);
    response.writeHead(200, { "content-type": "application/json" });

    if (Array.isArray(body.tools) && body.tools.length === 0) {
      response.end(JSON.stringify({
        id: "mock-tool-final-no-tools",
        model: body.model,
        content: [{ type: "text", text: fixture.finalText }],
        toolCalls: [],
        stopReason: "stop"
      }));
      return;
    }

    if (requests.length === 1) {
      response.end(JSON.stringify({
        id: "mock-tool-call",
        model: body.model,
        content: [],
        toolCalls: [fixture.toolCall],
        stopReason: "tool_calls"
      }));
      return;
    }

    response.end(JSON.stringify({
      id: "mock-tool-final",
      model: body.model,
      content: [{ type: "text", text: fixture.finalText }],
      toolCalls: [],
      stopReason: "stop"
    }));
  });
}

function readRequestJson(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("error", reject);
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function listen(server, host) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve(undefined));
  });
}

function serverUrl(server) {
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("server is not listening on a TCP address");
  }
  return `http://127.0.0.1:${address.port}`;
}

async function waitFor(predicate, timeoutMs = 1000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.fail("Timed out waiting for condition");
}

async function gitAvailable() {
  try {
    await execFileAsync("git", ["--version"]);
    return true;
  } catch {
    return false;
  }
}

async function rgAvailable() {
  try {
    await execFileAsync("rg", ["--version"]);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} cwd
 * @param {string[]} args
 */
async function execGit(cwd: string, args: string[]) {
  await execFileAsync("git", args, { cwd, env: process.env });
}

/**
 * @param {string} value
 */
function escapeRegex(value: string) {
  return value.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&");
}
