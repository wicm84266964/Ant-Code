import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { collectSessionFiles, previewFile, readRawFile, resolveSystemOpenFile, resolveWorkspaceFile } from "../../src/dashboard/files.ts";
import { parseDocumentBufferAsync } from "../../src/tools/document-tools.ts";
import { createDocxBuffer, createOfficeZip, createXlsxBuffer } from "../fixtures/office-fixtures.ts";
import { finalAssistantTranscriptText } from "../../src/dashboard/runtime/session-records.ts";

test("dashboard file preview blocks paths outside workspace", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  const outside = path.join(os.tmpdir(), "outside-dashboard-file.txt");

  const resolved = resolveWorkspaceFile(cwd, outside);

  assert.equal(resolved.ok, false);
  assert.equal(resolved.status, 403);
});

test("dashboard file preview blocks symlink and junction escapes", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-link-"));
  const cwd = path.join(root, "workspace");
  const outside = path.join(root, "outside");
  await fs.mkdir(cwd);
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, "secret.txt"), "secret", "utf8");
  try {
    await fs.symlink(outside, path.join(cwd, "escape"), process.platform === "win32" ? "junction" : "dir");
  } catch (error) {
    if (error?.code === "EPERM" || error?.code === "EACCES") {
      t.skip(`directory links are unavailable: ${error.code}`);
      return;
    }
    throw error;
  }

  const preview = await previewFile(cwd, path.join("escape", "secret.txt"));
  const raw = await readRawFile(cwd, path.join("escape", "secret.txt"));

  assert.equal(preview.ok, false);
  assert.equal(preview.status, 403);
  assert.equal(raw.ok, false);
  assert.equal(raw.status, 403);
});

test("dashboard file preview accepts a session cwd that resolves to the workspace", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-session-link-"));
  const cwd = path.join(root, "workspace");
  const sessionCwd = path.join(root, "session-workspace");
  await fs.mkdir(cwd);
  await fs.writeFile(path.join(cwd, "report.md"), "# Session report", "utf8");
  try {
    await fs.symlink(cwd, sessionCwd, process.platform === "win32" ? "junction" : "dir");
  } catch (error) {
    if (error?.code === "EPERM" || error?.code === "EACCES") {
      t.skip(`directory links are unavailable: ${error.code}`);
      return;
    }
    throw error;
  }

  const result = await previewFile(sessionCwd, "report.md");

  assert.equal(result.ok, true);
  assert.equal(result.file.kind, "markdown");
  assert.equal(result.file.relativePath, "report.md");
});

test("dashboard serves SVG only with download metadata and a binary MIME", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-svg-"));
  await fs.writeFile(path.join(cwd, "active.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>", "utf8");

  const preview = await previewFile(cwd, "active.svg");
  const raw = await readRawFile(cwd, "active.svg");

  assert.equal(preview.ok, true);
  assert.equal(preview.file.kind, "download");
  assert.equal(preview.file.downloadOnly, true);
  assert.equal(preview.file.embeddable, false);
  assert.equal(raw.ok, true);
  assert.equal(raw.contentType, "application/octet-stream");
  assert.equal(raw.contentDisposition, "attachment");
  assert.equal(raw.downloadOnly, true);
  assert.equal(raw.downloadName, "active.svg");
});

test("dashboard previews markdown as text content", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  await fs.writeFile(path.join(cwd, "report.md"), "# Report\n\nDone.", "utf8");

  const result = await previewFile(cwd, "report.md");

  assert.equal(result.ok, true);
  assert.equal(result.file.kind, "markdown");
  assert.match(result.file.content, /Report/);
});

test("dashboard previews structured data files and table files with suitable viewers", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  await fs.writeFile(path.join(cwd, "data.json"), "{\"ok\":true}", "utf8");
  await fs.writeFile(path.join(cwd, "table.csv"), "name,value\nsample,12\n", "utf8");

  const json = await previewFile(cwd, "data.json");
  const csv = await previewFile(cwd, "table.csv");

  assert.equal(json.ok, true);
  assert.equal(json.file.kind, "data");
  assert.equal(csv.ok, true);
  assert.equal(csv.file.kind, "table-preview");
  assert.deepEqual(csv.file.table.sheets[0].rows, [["name", "value"], ["sample", "12"]]);
});

test("dashboard previews png images through raw workspace URLs", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  await fs.writeFile(path.join(cwd, "chart.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  const result = await previewFile(cwd, "chart.png");

  assert.equal(result.ok, true);
  assert.equal(result.file.kind, "image");
  assert.equal(result.file.rawUrl, "/api/files/raw?path=chart.png");
});

test("dashboard previews docx as lightweight extracted text", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  await fs.writeFile(path.join(cwd, "report.docx"), createDocxBuffer("报告标题\n正文内容"));

  const result = await previewFile(cwd, "report.docx");

  assert.equal(result.ok, true);
  assert.equal(result.file.kind, "office-preview");
  assert.equal(result.file.officeKind, "docx");
  assert.match(result.file.content, /报告标题/);
  assert.match(result.file.content, /正文内容/);
  assert.equal(result.file.rawUrl, "/api/files/raw?path=report.docx");
});

test("dashboard previews xlsx as compact extracted cells", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  await fs.writeFile(path.join(cwd, "scores.xlsx"), createXlsxBuffer([["姓名", "分数"], ["张三", "98"]]));

  const result = await previewFile(cwd, "scores.xlsx");

  assert.equal(result.ok, true);
  assert.equal(result.file.kind, "office-preview");
  assert.equal(result.file.officeKind, "xlsx");
  assert.deepEqual(result.file.table.sheets[0].rows, [["姓名", "分数"], ["张三", "98"]]);
  assert.match(result.file.content, /Sheet 1/);
  assert.match(result.file.content, /A1: 姓名/);
  assert.match(result.file.content, /B2: 98/);
});

test("dashboard Office preview rejects archives over the entry budget", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-office-entries-"));
  const entries = Object.fromEntries(Array.from({ length: 1001 }, (_, index) => [`unused/${index}.xml`, ""]));
  await fs.writeFile(path.join(cwd, "many.docx"), createOfficeZip(entries));

  const result = await previewFile(cwd, "many.docx");

  assert.equal(result.ok, true);
  assert.equal(result.file.kind, "office");
  assert.equal(result.file.parseErrorCode, "ZIP_ENTRY_LIMIT");
});

test("dashboard Office preview rejects high-ratio and damaged archives", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-office-budget-"));
  await fs.writeFile(path.join(cwd, "ratio.docx"), createOfficeZip({
    "word/document.xml": "A".repeat(1024 * 1024)
  }));
  await fs.writeFile(path.join(cwd, "damaged.docx"), Buffer.from("not a ZIP archive"));

  const ratio = await previewFile(cwd, "ratio.docx");
  const damaged = await previewFile(cwd, "damaged.docx");

  assert.equal(ratio.file.parseErrorCode, "ZIP_COMPRESSION_RATIO_LIMIT");
  assert.equal(damaged.file.parseErrorCode, "ZIP_EOCD_NOT_FOUND");
});

test("dashboard Office parser worker can be terminated on timeout", async () => {
  await assert.rejects(
    parseDocumentBufferAsync(createDocxBuffer("timeout"), ".docx", { timeoutMs: 1 }),
    (error) => error?.code === "OFFICE_PARSE_TIMEOUT"
  );
});

test("dashboard previews csv as lightweight table data", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  await fs.writeFile(path.join(cwd, "scores.csv"), "姓名,分数,备注\n张三,98,\"表现稳定\"\n李四,87,继续观察\n", "utf8");

  const result = await previewFile(cwd, "scores.csv");

  assert.equal(result.ok, true);
  assert.equal(result.file.kind, "table-preview");
  assert.equal(result.file.tableKind, "csv");
  assert.deepEqual(result.file.table.sheets[0].rows, [
    ["姓名", "分数", "备注"],
    ["张三", "98", "表现稳定"],
    ["李四", "87", "继续观察"]
  ]);
});

test("dashboard previews nested markdown assets through workspace-relative paths", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  await fs.mkdir(path.join(cwd, "reports", "images"), { recursive: true });
  await fs.writeFile(path.join(cwd, "reports", "report.md"), "![图](images/chart.png)", "utf8");
  await fs.writeFile(path.join(cwd, "reports", "images", "chart.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  const markdown = await previewFile(cwd, "reports/report.md");
  const image = await previewFile(cwd, "reports/images/chart.png");

  assert.equal(markdown.ok, true);
  assert.equal(markdown.file.relativePath, path.join("reports", "report.md"));
  assert.equal(image.ok, true);
  assert.equal(image.file.kind, "image");
});

test("dashboard collects workflow and mentioned files inside workspace", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  await fs.writeFile(path.join(cwd, "chart.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await fs.writeFile(path.join(cwd, "report.md"), "# Report\n", "utf8");
  const session = {
    cwd,
    workflow: {
      changes: [
        { path: "report.md", created: true, toolName: "write_file" }
      ]
    }
  };

  const files = collectSessionFiles(session, "see chart.png and C:\\outside\\secret.txt");

  assert.equal(files.some((file) => file.relativePath === "report.md"), true);
  assert.equal(files.some((file) => file.relativePath === "chart.png"), true);
  assert.equal(files.some((file) => file.path.includes("secret.txt")), false);
});

test("dashboard only opens document-like workspace files with the system app", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-open-"));
  await fs.writeFile(path.join(cwd, "report.docx"), createDocxBuffer("正文"));
  await fs.writeFile(path.join(cwd, "evil.exe"), Buffer.from("MZ"));
  await fs.mkdir(path.join(cwd, "folder"));

  const allowed = await resolveSystemOpenFile(cwd, "report.docx");
  const blocked = await resolveSystemOpenFile(cwd, "evil.exe");
  const missing = await resolveSystemOpenFile(cwd, "gone.docx");
  const directory = await resolveSystemOpenFile(cwd, "folder");

  assert.equal(allowed.ok, true);
  assert.equal(path.basename(allowed.path), "report.docx");
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.code, "FILE_OPEN_NOT_ALLOWED");
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 404);
  assert.equal(directory.ok, false);
  assert.equal(directory.status, 404);
});

test("dashboard skips mentioned image files that do not exist", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  const session = { cwd, workflow: { changes: [] } };

  const files = collectSessionFiles(session, "see missing.png");

  assert.equal(files.some((file) => file.relativePath === "missing.png"), false);
});

test("dashboard collects unicode mentioned reports from assistant text", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-unicode-"));
  await fs.writeFile(path.join(cwd, "图1.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await fs.mkdir(path.join(cwd, "reports"));
  await fs.writeFile(path.join(cwd, "reports", "成绩.xlsx"), Buffer.from("PK"), "utf8");
  const session = { cwd, workflow: { changes: [] } };

  const files = collectSessionFiles(session, "见 `图1.png` 和 [报表](reports/成绩.xlsx)");
  const relativePaths = files.map((file) => String(file.relativePath).replace(/\\/g, "/"));

  assert.equal(relativePaths.includes("图1.png"), true);
  assert.equal(relativePaths.includes("reports/成绩.xlsx"), true);
});

test("dashboard restores persisted exhibit artifacts when workflow changes are summarized", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-artifacts-"));
  await fs.writeFile(path.join(cwd, "chart.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const session = {
    cwd,
    workflow: {
      changes: { total: 1, created: 1, edited: 0, diffTruncated: 0 }
    },
    artifacts: [{ relativePath: "chart.png", name: "chart.png", source: "created" }]
  };

  const files = collectSessionFiles(session, "");

  assert.equal(files.some((file) => file.relativePath === "chart.png" && file.source === "created"), true);
});

test("dashboard collects mentioned files when persisted workflow changes are summarized", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-files-"));
  await fs.writeFile(path.join(cwd, "chart.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const session = {
    cwd,
    workflow: {
      changes: { total: 1, created: 1, edited: 0, diffTruncated: 0 }
    }
  };

  const files = collectSessionFiles(session, "see chart.png");

  assert.equal(files.some((file) => file.relativePath === "chart.png"), true);
});


test("file activity merges repeated edits and only final local links become deliveries", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-activity-"));
  try {
    for (const name of ["draft.md", "final report.md", "reference.txt", "chart.png"]) await fs.writeFile(path.join(cwd, name), "test");
    const session = { cwd, workflow: { changes: [
      { path: "draft.md", created: true, recordedAt: "2026-11-11T01:00:00Z" },
      { path: "draft.md", edited: true, recordedAt: "2026-11-11T02:00:00Z" },
      { path: "final report.md", created: true }
    ] } };
    const files = collectSessionFiles(session, "参考 `reference.txt`；[交付](<final%20report.md>)；![图](chart.png)；[外部](https://example.com/reference.txt)\n```md\n[例子](draft.md)\n```");
    assert.equal(files.filter((file) => file.relativePath === "draft.md").length, 1);
    assert.equal(files.find((file) => file.relativePath === "draft.md")?.source, "edited");
    assert.equal(files.find((file) => file.relativePath === "draft.md")?.delivered, undefined);
    assert.equal(files.find((file) => file.relativePath === "reference.txt")?.inProcess, undefined);
    assert.deepEqual(files.filter((file) => file.delivered).map((file) => file.name).sort(), ["chart.png", "final report.md"]);
    const revision = files.find((file) => file.relativePath === "draft.md")?.revision;
    await fs.writeFile(path.join(cwd, "draft.md"), "updated content");
    assert.notEqual(collectSessionFiles(session).find((file) => file.relativePath === "draft.md")?.revision, revision);
  } finally { await fs.rm(cwd, { recursive: true, force: true }); }
});

test("only inspected workspace image evidence enters activity without exposing pixels", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-visual-"));
  try {
    await fs.writeFile(path.join(cwd, "view.png"), "image");
    await fs.writeFile(path.join(cwd, "pending.png"), "image");
    const files = collectSessionFiles({ cwd, visualEvidence: { items: [
      { name: "view.png", status: "inspected", data: "private-pixels" },
      { name: "pending.png", status: "pending" },
      { name: "../outside.png", status: "inspected" }
    ] } });
    assert.equal(files.length, 1);
    assert.equal(files[0].source, "viewed");
    assert.equal(files[0].inProcess, true);
    assert.equal(JSON.stringify(files).includes("private-pixels"), false);
  } finally { await fs.rm(cwd, { recursive: true, force: true }); }
});

test("delivery restoration excludes drafts and fenced examples", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-delivery-"));
  try {
    await fs.writeFile(path.join(cwd, "draft.md"), "draft");
    await fs.writeFile(path.join(cwd, "final.md"), "final");
    const messages = [
      { role: "assistant", content: "[中间](draft.md)", toolCalls: [{ id: "1" }] },
      { role: "tool", content: "ok" },
      { role: "assistant", content: "[交付](final.md)" }
    ];
    const restored = collectSessionFiles({ cwd }, finalAssistantTranscriptText(messages));
    assert.deepEqual(restored.filter((file) => file.delivered).map((file) => file.name), ["final.md"]);
    for (const last of [messages[0], { role: "assistant", interruptedDraft: true, content: "[草稿](draft.md)" }, { role: "user", content: "继续" }]) {
      assert.equal(finalAssistantTranscriptText([...messages, last]), "");
    }
    for (const fence of ["~~~", "````"]) {
      const example = `[交付](final.md)\n${fence}md\n[示例](draft.md)\n\x60\x60\x60\n[仍在示例](draft.md)\n${fence}`;
      assert.deepEqual(collectSessionFiles({ cwd }, example).filter((file) => file.delivered).map((file) => file.name), ["final.md"]);
    }
  } finally { await fs.rm(cwd, { recursive: true, force: true }); }
});

test("delivery accepts explicitly listed paths without promoting process files or examples", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-delivery-list-"));
  try {
    const outputs = ["图一.png", "图二.png", "result bundle.zip", "报告.pdf"];
    const processFiles = ["生成脚本.py", "草稿.png", "参考.csv", "样例.png"];
    for (const name of [...outputs, ...processFiles]) await fs.writeFile(path.join(cwd, name), name);
    const session = { cwd, workflow: { changes: [...outputs, ...processFiles].map((name) => ({ path: name, created: true })) } };
    const reply = [
      "- `图一.png`：交付文件，是最终展示成果。",
      "- `生成脚本.py`：过程文件。",
      "",
      "## 交付文件",
      "- 思维导图图片：`图二.png`",
      "  - 参考：`参考.csv`",
      "- result bundle.zip",
      "- 过程文件：`草稿.png`",
      "- `不存在.png`",
      "",
      "## 验证结果",
      "- `草稿.png`",
      "**交付文件：** 报告.pdf",
      "~~~md",
      "交付文件：样例.png",
      "~~~",
      "普通提及 `参考.csv`"
    ].join("\n");
    const files = collectSessionFiles(session, reply);
    assert.deepEqual(files.filter((file) => file.delivered).map((file) => file.name).sort(), outputs.sort());
    assert.ok(processFiles.every((name) => files.some((file) => file.name === name && file.inProcess && !file.delivered)));
    assert.deepEqual(collectSessionFiles({ cwd }, "Deliverables:\n1. \"result bundle.zip\"")
      .filter((file) => file.delivered).map((file) => file.name), ["result bundle.zip"]);
  } finally { await fs.rm(cwd, { recursive: true, force: true }); }
});

test("delivery accepts result headings, indented lists and multiple paths on one line", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-result-list-"));
  try {
    const outputs = ["可视化.png", "结果数据.csv", "result bundle.zip", "汇总报告.pdf", "最终交付.md"];
    const processFiles = ["参考.csv", "草稿.png", "示例.md"];
    for (const name of [...outputs, ...processFiles]) await fs.writeFile(path.join(cwd, name), name);
    const session = { cwd, workflow: { changes: [...outputs, ...processFiles].map((name) => ({ path: name, created: true })) } };
    const reply = [
      "## 结果文件",
      "  - `可视化.png`、`结果数据.csv`",
      "  - 参考：`参考.csv`",
      "",
      "**过程文件：**",
      "- `草稿.png`",
      "",
      "**输出文件：** \"result bundle.zip\" 和 汇总报告.pdf",
      "- `最终交付.md`：最终结果文件。",
      "    `示例.md`",
      "- `不存在.pdf`"
    ].join("\n");
    const files = collectSessionFiles(session, reply);
    assert.deepEqual(files.filter((file) => file.delivered).map((file) => file.name).sort(), outputs.sort());
    assert.ok(processFiles.every((name) => files.some((file) => file.name === name && file.inProcess && !file.delivered)));
  } finally { await fs.rm(cwd, { recursive: true, force: true }); }
});

test("delivery recognizes final reply formats and resolves only unambiguous file names", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-delivery-formats-"));
  try {
    await fs.mkdir(path.join(cwd, "outputs"));
    await fs.mkdir(path.join(cwd, "other"));
    for (const name of ["outputs/report.pdf", "outputs/table.csv", "outputs/report(v2).pdf", "outputs/report (final).pdf",
      "outputs/duplicate.png", "other/duplicate.png", "draft.md", "sample.md"]) {
      await fs.writeFile(path.join(cwd, name), name);
    }
    const session = { cwd, workflow: { changes: [{ path: "draft.md", created: true }] } };
    const cases = [
      ["## 结果文件：`report.pdf`", ["outputs/report.pdf"]],
      ["## 生成的文件\n    - `report.pdf`", ["outputs/report.pdf"]],
      ["## 结果文件\n| 文件 | 用途 |\n| --- | --- |\n| `report.pdf` | 汇总 |\n| table.csv | 数据 |", ["outputs/report.pdf", "outputs/table.csv"]],
      ["已生成report.pdf，可以查看。", ["outputs/report.pdf"]],
      ["已成功导出 `report.pdf` 和 `table.csv`。", ["outputs/report.pdf", "outputs/table.csv"]],
      ["已生成报告文件：`report.pdf`。", ["outputs/report.pdf"]],
      ["报告已保存到 `report.pdf`。", ["outputs/report.pdf"]],
      ["已完成：`report.pdf`。", ["outputs/report.pdf"]],
      ["已完成，文件路径：`report.pdf`。", ["outputs/report.pdf"]],
      ["输出路径：`report.pdf`", ["outputs/report.pdf"]],
      ["交付文件：report.pdf（说明）", ["outputs/report.pdf"]],
      ["已生成 report.pdf.", ["outputs/report.pdf"]],
      ["## 过程文件\n- [草稿](draft.md)\n\n最终交付：`report.pdf`", ["outputs/report.pdf"]],
      ["## 最终交付\n以下文件可直接查看。\n- [x] `report.pdf`", ["outputs/report.pdf"]],
      ["## 最终交付\n- **文件** `report.pdf`", ["outputs/report.pdf"]],
      ["## 交付文件\n### 文档\n- `report.pdf`\n### 过程文件\n- [草稿](draft.md)\n### 数据\n- table.csv\n## 校验\n- `sample.md`",
        ["outputs/report.pdf", "outputs/table.csv"]],
      ["| 交付文件 | 过程文件 |\n| --- | --- |\n| `report.pdf` | [草稿](draft.md) |", ["outputs/report.pdf"]],
      ["## 交付文件\n| `report.pdf` | 汇总 |", ["outputs/report.pdf"]],
      ["[报告](outputs/report(v2).pdf)", ["outputs/report(v2).pdf"]],
      ["[报告](outputs/report\\ \\(final\\).pdf)", ["outputs/report (final).pdf"]],
      ["[报告][FILE]\n\n[file]: outputs/report.pdf\n[unused]: draft.md", ["outputs/report.pdf"]],
      ["## 过程文件\n- [草稿](draft.md)\n\n## 结果文件\n- [报告](outputs/report.pdf)", ["outputs/report.pdf"]],
      ["## 结果文件\n- 过程文件：[草稿](draft.md)\n- [报告](outputs/report.pdf)", ["outputs/report.pdf"]],
      ["## 生成的文件\n- duplicate.png\n- outputs/table.csv", ["outputs/table.csv"]],
      ["## 结果文件\n- `../report.pdf`\n- `other/report.pdf`\n- `outputs`", []],
      ["| 文件 | 用途 |\n| --- | --- |\n| `draft.md` | 参考 |", []],
      ["## 交付文件\n| 过程文件 | 参考资料 |\n| --- | --- |\n| [草稿](draft.md) | [样例](sample.md) |", []],
      ["## 验证\n    - [草稿](draft.md)\n参考 `sample.md`。", []]
    ] as const;
    for (const [reply, expected] of cases) {
      const files = collectSessionFiles(session, reply);
      assert.deepEqual(files.filter((file) => file.delivered).map((file) => file.relativePath.replaceAll("\\", "/")).sort(), expected, reply);
      assert.equal(files.find((file) => file.name === "draft.md")?.inProcess, true);
    }
  } finally { await fs.rm(cwd, { recursive: true, force: true }); }
});

test("a completion line identifies the report without promoting other process files", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-delivery-report-"));
  try {
    const report = "智能体技术发布汇总报告.md";
    const names = [report, "项目展示图.png", "生成项目展示图.py"];
    for (const name of names) await fs.writeFile(path.join(cwd, name), name);
    const session = { cwd, workflow: { changes: names.map((name) => ({ path: name, created: true })) } };
    const reply = [
      "已完成，报告文件：`智能体技术发布汇总报告.md`",
      "",
      "**内容结构：**",
      "- 比较近期智能体技术。",
      "",
      "本次仅新增报告文件，未修改任何既有项目文件。"
    ].join("\n");
    const files = collectSessionFiles(session, reply);
    assert.deepEqual(files.filter((file) => file.delivered).map((file) => file.name), [report]);
    assert.equal(files.filter((file) => file.inProcess).length, names.length);
    for (const text of [
      "报告文件：`智能体技术发布汇总报告.md`",
      "任务已完成。**报告文件：** `智能体技术发布汇总报告.md`",
      "已完成，**交付文件：** `智能体技术发布汇总报告.md`"
    ]) {
      assert.deepEqual(collectSessionFiles(session, text).filter((file) => file.delivered).map((file) => file.name), [report]);
    }
    for (const text of [
      "尚未完成，报告文件：`智能体技术发布汇总报告.md`",
      "已完成，过程文件：`生成项目展示图.py`",
      "已完成，报告文件：`不存在.md`"
    ]) {
      assert.deepEqual(collectSessionFiles(session, text).filter((file) => file.delivered), []);
    }
  } finally { await fs.rm(cwd, { recursive: true, force: true }); }
});

test("a completion-only reply lists a unique file created in that turn", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-delivery-completed-"));
  try {
    await fs.writeFile(path.join(cwd, "report.pdf"), "result");
    await fs.writeFile(path.join(cwd, "draft.md"), "draft");
    const changes = [{ path: "draft.md", created: true }, { path: "report.pdf", created: true }];
    const session = { cwd, workflow: { changes }, transcriptMessages: [{ role: "assistant", turnCreatedFiles: ["report.pdf"] }] };
    const delivered = (current: Parameters<typeof collectSessionFiles>[0], reply: string) =>
      collectSessionFiles(current, reply).filter((file) => file.delivered).map((file) => file.name);
    assert.deepEqual(delivered(session, "已完成。"), ["report.pdf"]);
    assert.deepEqual(delivered(session, "**已完成。**"), ["report.pdf"]);
    assert.deepEqual(delivered(session, ""), []);
    assert.deepEqual(delivered(session, "只是帮你检查一下。"), []);
    assert.deepEqual(delivered({ cwd, workflow: { changes } }, "已完成。"), []);
    assert.deepEqual(delivered({
      ...session,
      transcriptMessages: [{ role: "assistant", turnCreatedFiles: ["report.pdf", "draft.md"] }]
    }, "已完成。"), []);
  } finally { await fs.rm(cwd, { recursive: true, force: true }); }
});
