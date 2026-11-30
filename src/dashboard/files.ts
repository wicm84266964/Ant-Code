import fs from "node:fs/promises";
import { readdirSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { parseDocumentBufferAsync } from "../tools/document-tools.ts";
import { COMPOSER_UPLOAD_DIR } from "../tools/composer-documents.ts";
import { extractCandidatePaths } from "../tools/artifacts.ts";

const DATA_EXTENSIONS = new Set([".json", ".csv", ".tsv", ".yaml", ".yml"]);
const TEXT_EXTENSIONS = new Set([".txt", ".log", ".json", ".csv", ".tsv", ".md", ".markdown", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".css", ".html", ".xml", ".yaml", ".yml", ".py", ".ps1", ".cmd", ".sh", ".java", ".c", ".cpp", ".h", ".hpp", ".cs", ".go", ".rs", ".php", ".rb", ".sql", ".toml", ".ini"]);
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);
const PREVIEWABLE_IMAGE_EXTENSIONS = IMAGE_EXTENSIONS;
const OFFICE_EXTENSIONS = new Set([".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx"]);
const PREVIEWABLE_OFFICE_EXTENSIONS = new Set([".docx", ".xlsx", ".pptx"]);
const SYSTEM_OPEN_EXTENSIONS = new Set([
  ".pdf", ".docx", ".xlsx", ".pptx", ".doc", ".xls", ".ppt",
  ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".html",
  ".png", ".jpg", ".jpeg", ".gif", ".webp"
]);
const MAX_TEXT_BYTES = 512 * 1024;
const MAX_RAW_BYTES = 20 * 1024 * 1024;
const MAX_OFFICE_BYTES = 10 * 1024 * 1024;
const MAX_OFFICE_PREVIEW_CHARS = 24 * 1024;
const MAX_TABLE_ROWS = 500;
const MAX_TABLE_COLUMNS = 80;
const MAX_TABLE_TEXT_BYTES = 1024 * 1024;

type WorkspaceFailure = { ok: false; status: number; error: string; code?: string };
type WorkspaceResolved = { ok: true; path: string; root: string };
type WorkspaceOpened = {
  ok: true;
  path: string;
  root: string;
  stat: import("node:fs").Stats;
  handle: import("node:fs/promises").FileHandle;
};
type FileBase = {
  path: string;
  relativePath: string;
  name: string;
  extension: string;
  size: number;
  modifiedAt: string;
};
type SessionFileItem = {
  path: string;
  relativePath: string;
  name: string;
  kind: string;
  source?: string;
  toolName?: unknown;
  inProcess?: boolean;
  delivered?: boolean;
  activityAt?: string;
  revision?: string;
};
type TableSheet = {
  name: string;
  source?: unknown;
  rows: string[][];
  truncatedRows?: boolean;
  truncatedColumns?: boolean;
  ignoredRows?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function errorCode(error: unknown): unknown {
  return error && typeof error === "object" && "code" in error ? error.code : undefined;
}

/**
 * @param {string} cwd
 * @param {string} requestedPath
 */
export async function previewFile(cwd: string, requestedPath: string) {
  const opened = await openWorkspaceFile(cwd, requestedPath);
  if (!opened.ok) {
    return opened;
  }
  try {
    const ext = path.extname(opened.path).toLowerCase();
    const base = baseFile(opened.path, opened.root, opened.stat);
    if (PREVIEWABLE_IMAGE_EXTENSIONS.has(ext)) {
      return { ok: true, file: { ...base, kind: "image", rawUrl: rawUrl(base.relativePath), embeddable: true } };
    }
    if (ext === ".svg") {
      return {
        ok: true,
        file: {
          ...base,
          kind: "download",
          rawUrl: rawUrl(base.relativePath),
          downloadOnly: true,
          embeddable: false,
          message: "SVG contains active content and is available only as a download."
        }
      };
    }
    if (ext === ".pdf") {
      return { ok: true, file: { ...base, kind: "pdf", rawUrl: rawUrl(base.relativePath), embeddable: true } };
    }
    if (PREVIEWABLE_OFFICE_EXTENSIONS.has(ext)) {
      const buffer = opened.stat.size > MAX_OFFICE_BYTES ? null : await opened.handle.readFile();
      return previewOfficeFile(buffer, base, opened.stat, ext);
    }
    if (OFFICE_EXTENSIONS.has(ext)) {
      return { ok: true, file: { ...base, kind: "office", rawUrl: rawUrl(base.relativePath), message: "第一版提供文件卡片和打开入口，在线预览后续增强。" } };
    }
    if ((ext === ".csv" || ext === ".tsv") && opened.stat.size <= MAX_TABLE_TEXT_BYTES) {
      return previewDelimitedFile(await opened.handle.readFile(), base, ext);
    }
    if (TEXT_EXTENSIONS.has(ext) || opened.stat.size <= MAX_TEXT_BYTES) {
      if (opened.stat.size > MAX_TEXT_BYTES) {
        return { ok: true, file: { ...base, kind: "text", truncated: true, content: await readTextHead(opened.handle) } };
      }
      return { ok: true, file: { ...base, kind: fileKindForTextExtension(ext), content: (await opened.handle.readFile()).toString("utf8") } };
    }
    return { ok: true, file: { ...base, kind: "binary", rawUrl: rawUrl(base.relativePath), downloadOnly: true, embeddable: false, message: "二进制文件不在网页中直接预览。" } };
  } finally {
    await opened.handle.close();
  }
}

function previewDelimitedFile(buffer: Buffer, base: FileBase, ext: string) {
  const content = buffer.toString("utf8");
  const table = parseDelimitedTable(content, ext === ".tsv" ? "\t" : ",");
  return {
    ok: true,
    file: {
      ...base,
      kind: "table-preview",
      tableKind: ext.slice(1),
      content,
      table,
      truncated: Boolean((table as { truncatedRows?: boolean; truncatedColumns?: boolean }).truncatedRows
        || (table as { truncatedRows?: boolean; truncatedColumns?: boolean }).truncatedColumns)
    }
  };
}

async function previewOfficeFile(buffer: Buffer | null, base: FileBase, stat: import("node:fs").Stats, ext: string) {
  const raw = {
    ...base,
    kind: "office",
    rawUrl: rawUrl(base.relativePath)
  };
  if (stat.size > MAX_OFFICE_BYTES) {
    return {
      ok: true,
      file: {
        ...raw,
        message: "文件较大，右侧栏只提供打开入口。"
      }
    };
  }
  try {
    if (!buffer) {
      throw Object.assign(new Error("Office preview buffer is unavailable"), { code: "OFFICE_PARSE_FAILED" });
    }
    const parsed = await parseDocumentBufferAsync(buffer, ext) as Record<string, unknown>;
    if (!parsed.supported || !String(parsed.content ?? "").trim()) {
      return {
        ok: true,
        file: {
          ...raw,
          message: "未能抽取可预览文本，仍可打开文件查看。"
        }
      };
    }
    const content = String(parsed.content ?? "");
    const truncated = content.length > MAX_OFFICE_PREVIEW_CHARS;
    return {
      ok: true,
      file: {
        ...raw,
        kind: "office-preview",
        officeKind: parsed.kind,
        content: truncated ? content.slice(0, MAX_OFFICE_PREVIEW_CHARS) : content,
        table: officeTablePreview(parsed),
        truncated,
        notes: parsed.notes ?? []
      }
    };
  } catch (error) {
    return {
      ok: true,
      file: {
        ...raw,
        parseErrorCode: String(errorCode(error) ?? "OFFICE_PARSE_FAILED"),
        message: "文件解析失败，右侧栏保留打开入口。"
      }
    };
  }
}

function officeTablePreview(parsed: Record<string, unknown>) {
  if (parsed.kind !== "xlsx" || !Array.isArray(parsed.sheets)) {
    return null;
  }
  const sheets = (parsed.sheets as unknown[]).map((sheet: unknown) => {
    const record = isRecord(sheet) ? sheet : {};
    const rows: unknown[] = Array.isArray(record.rows) ? record.rows : [];
    return {
      name: record.name,
      source: record.source,
      rows: trimTableRows(rows, MAX_TABLE_ROWS, MAX_TABLE_COLUMNS),
      truncatedRows: Boolean(record.truncatedRows) || rows.length > MAX_TABLE_ROWS,
      truncatedColumns: Boolean(record.truncatedColumns) || maxColumnCount(rows) > MAX_TABLE_COLUMNS
    };
  }).filter((sheet) => sheet.rows.length > 0);
  return {
    kind: "xlsx",
    sheets,
    totalSheets: parsed.sheets.length
  };
}

function parseDelimitedTable(content: unknown, delimiter: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let truncatedRows = false;
  let truncatedColumns = false;
  let ignoredRows = 0;
  const text = String(content ?? "");
  const pushRow = (nextRow: string[]) => {
    if (rows.length >= MAX_TABLE_ROWS) {
      ignoredRows += 1;
      truncatedRows = true;
      return;
    }
    if (nextRow.length > MAX_TABLE_COLUMNS) {
      truncatedColumns = true;
    }
    rows.push(nextRow);
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === "\"" && text[index + 1] === "\"") {
        cell += "\"";
        index += 1;
      } else if (char === "\"") {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === "\"") {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      pushRow(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell || row.length > 0) {
    row.push(cell);
    pushRow(row);
  }
  truncatedColumns = rows.some((item) => item.length > MAX_TABLE_COLUMNS) || truncatedColumns;
  return {
    kind: delimiter === "\t" ? "tsv" : "csv",
    sheets: [{
      name: delimiter === "\t" ? "TSV" : "CSV",
      rows: trimTableRows(rows, MAX_TABLE_ROWS, MAX_TABLE_COLUMNS),
      truncatedRows,
      truncatedColumns,
      ignoredRows
    }],
    totalSheets: 1
  };
}

function trimTableRows(rows: unknown[], maxRows: number, maxColumns: number) {
  return rows.slice(0, maxRows).map((row) => (Array.isArray(row) ? row : []).slice(0, maxColumns).map((value) => String(value ?? "")));
}

function maxColumnCount(rows: unknown[]) {
  return rows.reduce<number>((max, row) => Math.max(max, Array.isArray(row) ? row.length : 0), 0);
}

/**
 * @param {string} cwd
 * @param {string} requestedPath
 */
export async function readRawFile(cwd: string, requestedPath: string) {
  const opened = await openWorkspaceFile(cwd, requestedPath);
  if (!opened.ok) {
    return opened;
  }
  try {
    if (opened.stat.size > MAX_RAW_BYTES) {
      return { ok: false, status: 413, error: "文件过大，已阻止内嵌预览" };
    }
    const downloadOnly = !isEmbeddableRawPath(opened.path);
    return {
      ok: true,
      path: opened.path,
      contentType: contentTypeForPath(opened.path),
      contentDisposition: downloadOnly ? "attachment" : "inline",
      downloadName: path.basename(opened.path),
      downloadOnly,
      bytes: await opened.handle.readFile()
    };
  } finally {
    await opened.handle.close();
  }
}

/**
 * @param {Record<string, any>} session
 * @param {string} finalOutput
 */
export function collectSessionFiles(session: { cwd?: unknown; workflow?: unknown; artifacts?: unknown; visualEvidence?: unknown; transcriptMessages?: unknown } = {}, finalOutput: string = "") {
  const cwd = typeof session?.cwd === "string" ? session.cwd : process.cwd();
  const items: SessionFileItem[] = [];
  const workflow = session?.workflow && typeof session.workflow === "object" ? session.workflow as { changes?: unknown } : {};
  const changes = Array.isArray(workflow.changes) ? workflow.changes : [];
  for (const change of changes) {
    const record = isRecord(change) ? change : {};
    addFile(items, cwd, record.path, {
      source: record.created ? "created" : record.edited ? "edited" : "changed",
      inProcess: true,
      activityAt: String(record.recordedAt ?? ""),
      toolName: record.toolName ?? null
    });
  }
  // Evidence names are only previewed when they resolve through the existing
  // workspace boundary. In-memory MCP pixels are never persisted just for UI.
  const visual = isRecord(session.visualEvidence) && Array.isArray(session.visualEvidence.items) ? session.visualEvidence.items : [];
  for (const evidence of visual) {
    if (!isRecord(evidence) || evidence.status !== "inspected") continue;
    const before = items.length;
    addFile(items, cwd, evidence.name, { source: "viewed", inProcess: true });
    if (items.length > before && items.at(-1)?.kind !== "image") items.pop();
  }
  const persisted = Array.isArray(session?.artifacts) ? session.artifacts : [];
  for (const artifact of persisted) {
    const record = isRecord(artifact) ? artifact : {};
    const target = String(record.relativePath ?? record.path ?? "");
    if (items.some((item) => path.resolve(cwd, target) === item.path)) continue;
    addFile(items, cwd, target, {
      source: typeof record.source === "string" ? record.source : "created",
      inProcess: true
    });
  }
  for (const candidate of extractPaths(finalOutput)) {
    addFile(items, cwd, candidate, { source: "mentioned" });
  }
  if (finalOutput.trim()) {
    const { paths, processPaths } = deliveryPaths(withoutFencedCode(finalOutput));
    const finalMessage = Array.isArray(session.transcriptMessages) ? session.transcriptMessages.at(-1) : null;
    const created = isRecord(finalMessage) && finalMessage.role === "assistant" && Array.isArray(finalMessage.turnCreatedFiles)
      ? finalMessage.turnCreatedFiles : [];
    const knownPaths = items.filter((item) => item.inProcess).map((item) => item.path);
    const resolved = resolveDeliveryPaths(cwd, [...paths, ...processPaths], knownPaths);
    for (const target of new Set(paths.map((target) => resolved.get(target)))) {
      if (target) addFile(items, cwd, target, { source: "mentioned", delivered: true });
    }
    if (!paths.length && COMPLETION_ACKNOWLEDGEMENT.test(stripLeadingBold(finalOutput.trim()))) {
      const excluded = new Set(processPaths.map((target) => pathKey(resolved.get(target) ?? path.resolve(cwd, target))));
      const candidates = new Map<string, string>();
      for (const target of created) {
        if (typeof target !== "string") continue;
        const result = resolveWorkspaceFile(cwd, target);
        if (result.ok && fileExists(result.path)) candidates.set(pathKey(result.path), result.path);
      }
      const [candidate] = candidates.values();
      if (candidates.size === 1 && !excluded.has(pathKey(candidate))) {
        addFile(items, cwd, candidate, { source: "created", delivered: true });
      }
    }
  }
  addComposerUploads(items, cwd);
  const merged = dedupeFiles(items);
  const recent = new Set(merged.filter((item) => item.inProcess)
    .sort((a, b) => String(b.activityAt ?? "").localeCompare(String(a.activityAt ?? "")))
    .slice(0, 100).map((item) => item.path));
  return merged.filter((item) => !item.inProcess || recent.has(item.path) || item.delivered);
}

const DELIVERY_LABEL = "(?:(?:最终)?交付(?:文件|物|清单)?|最终产物|成果文件|生成的?文件|(?:最终)?(?:结果|输出|产出|报告)文件|(?:交付|输出)路径|deliverables?|(?:delivered|generated|result|output|report) files?)";
const DELIVERY_HEADING = new RegExp("^" + DELIVERY_LABEL + "$", "i");
const DELIVERY_DESIGNATION = new RegExp("^[：:]\\s*(?:\\*\\*)?" + DELIVERY_LABEL + "(?=$|[\\s*。，、；：.,;:（(])", "i");
const PROCESS_LABEL = /^(?:(?:过程|中间|临时|参考|草稿)(?:文件)?|参考资料|过程产物|process files?|intermediate files?|reference files?)$/i;
const FILE_LIST_SEPARATOR = /^\s*(?:[、，,；;]|(?:以及|和|与|及|and)(?=\s|[`"<]))\s*/i;
const GENERATED_FILE = /^(?:(?:报告|文件|结果|产物)?(?:已|现已)(?:成功)?(?:生成|导出|产出|交付|保存)(?:到|至|了)?|(?:generated|exported|delivered|saved)\b)\s*[，,：:]?\s*/i;
const REFERENCE_DEFINITION = /^\s{0,3}\[([^\]]+)\]:\s*(<[^>]+>|\S+)(?:\s+"[^"]*")?\s*$/;
const COMPLETION_ACKNOWLEDGEMENT = /^(?:(?:任务|文件|工作)?(?:已|已经)?(?:成功)?(?:完成|生成|导出|保存)(?:了|完毕)?|(?:all )?(?:done|completed|finished))[。.!！]*$/i;
const COMPLETION_PREFIX = /^(?:(?:任务|工作)?(?:已(?:经)?)?完成(?:了|完毕)?|(?:all )?(?:done|completed|finished))\s*[，,；;：:。.!！]\s*/i;
const FILE_PATH_LABEL = /^(?:文件(?:路径)?|报告|路径|file(?: path)?|path)$/i;

type DeliverySection = "delivery" | "process" | "";

function stripLeadingBold(text: string) {
  return text.replace(/^\*\*(.+?)\*\*/, "$1").trim();
}

function deliverySection(label: string): DeliverySection {
  if (DELIVERY_HEADING.test(label)) return "delivery";
  if (PROCESS_LABEL.test(label)) return "process";
  return "";
}

function deliveryPaths(text: string) {
  const paths: string[] = [];
  const processPaths: string[] = [];
  const lines = text.split("\n");
  const definitions = new Map<string, string>();
  for (const line of lines) {
    const definition = line.match(REFERENCE_DEFINITION);
    if (definition && !definitions.has(referenceLabel(definition[1]))) {
      definitions.set(referenceLabel(definition[1]), definition[2]);
    }
  }
  const headings: Array<{ level: number; section: DeliverySection }> = [];
  let section: DeliverySection = "";
  let tableColumns: number[] | null = null;
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line) tableColumns = null;
    if (!line || REFERENCE_DEFINITION.test(raw)) continue;
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    const bullet = line.match(/^(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.+)$/);
    if (/^(?: {4}|\t)/.test(raw) && !(section && bullet)) continue;
    const paragraph = stripLeadingBold((heading?.[2] ?? bullet?.[1] ?? line)
      .replace(/^\*\*(文件|报告|路径)\*\*\s+(?=[`"<])/u, "$1："));
    const completed = COMPLETION_PREFIX.test(paragraph);
    const item = stripLeadingBold(paragraph.replace(COMPLETION_PREFIX, ""));
    const generated = GENERATED_FILE.test(item);
    const labeledItem = stripLeadingBold(item.replace(GENERATED_FILE, ""));
    const headingText = item.replace(/[：:]$/, "").trim();
    const label = labeledItem.match(/^([^`"<\[./\\：:]+)[：:]\s*(?![\\/])(.+)$/);
    const labelText = label?.[1].trim() ?? "";
    const deliveryLabel = DELIVERY_HEADING.test(labelText);
    const processLabel = PROCESS_LABEL.test(labelText);
    const namedSection = deliverySection(headingText);
    if (heading) {
      const level = heading[1].length;
      while ((headings.at(-1)?.level ?? 0) >= level) headings.pop();
      section = namedSection || deliverySection(labelText) || headings.at(-1)?.section || "";
      headings.push({ level, section });
      if (namedSection) continue;
    } else if (namedSection) {
      section = namedSection;
      continue;
    } else if (deliveryLabel) {
      section = "delivery";
    }
    const content = label?.[2] ?? item;
    const links = localDeliveryLinks(item, definitions);
    const direct = readListedPaths(item);
    const designation = direct.rest.match(/^[：:]\s*(?:\*\*)?([^*。，、；：.,;:（(]+)/)?.[1].trim() ?? "";
    if (processLabel || PROCESS_LABEL.test(designation)) {
      processPaths.push(...links, ...direct.paths, ...readListedPaths(content).paths);
      continue;
    }
    if (direct.paths.length && DELIVERY_DESIGNATION.test(direct.rest.trimStart())) {
      paths.push(...direct.paths);
      continue;
    }
    if (section === "process") {
      processPaths.push(...links, ...direct.paths);
      continue;
    }
    const cells = deliveryTableCells(item);
    if (cells) {
      const separator = deliveryTableCells(lines[index + 1] ?? "");
      if (separator?.length === cells.length && separator.every((cell) => /^:?-+:?$/.test(cell))) {
        const columns = cells.map((cell) => deliverySection(stripLeadingBold(cell)));
        const explicit = columns.includes("delivery");
        if (explicit || section === "delivery") {
          tableColumns = columns.flatMap((role, column) =>
            role === "delivery" || (!explicit && role !== "process") ? [column] : []);
          continue;
        }
        tableColumns = null;
      }
      if (tableColumns || section === "delivery") {
        const columns = tableColumns ?? cells.map((_, column) => column);
        for (const column of columns) {
          const cell = cells[column];
          if (!cell) continue;
          const listed = readListedPaths(stripLeadingBold(cell));
          paths.push(...localDeliveryLinks(cell, definitions));
          if (!listed.rest.trim()) paths.push(...listed.paths);
        }
        continue;
      }
    } else {
      tableColumns = null;
    }
    paths.push(...links);
    if (deliveryLabel) {
      paths.push(...readListedPaths(content).paths);
    } else if (generated || completed) {
      paths.push(...readListedPaths(FILE_PATH_LABEL.test(labelText) ? content : labeledItem).paths);
    } else if (!heading && section === "delivery" && (bullet || direct.paths.length)) {
      paths.push(...(label ? readListedPaths(content).paths : direct.paths));
    } else if (!headings.at(-1)?.section) {
      section = "";
    }
  }
  return { paths, processPaths };
}

function deliveryTableCells(text: string) {
  if (!text.includes("|")) return null;
  const cells = text.trim().replace(/^\||(?<!\\)\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.trim());
  return cells.length > 1 ? cells : null;
}

function referenceLabel(label: string) {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

function localDeliveryLinks(text: string, definitions: Map<string, string>) {
  const targets: string[] = [];
  const linkPattern = /\[([^\]\n]*)\](?:\((<[^>]+>|(?:\\[() ]|\\(?![() ])|[^\\()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\)|\[([^\]\n]*)\])?/g;
  const outsideCode = text.replace(/`+[^`]*`+/g, "");
  for (const match of outsideCode.matchAll(linkPattern)) {
    const raw = match[2] ?? definitions.get(referenceLabel(match[3] || match[1]));
    if (!raw) continue;
    try {
      const target = decodeURIComponent(raw.replace(/^<|>$/g, "").split(/[?#]/)[0].replace(/\\([() ])/g, "$1"));
      if (target && isLocalDeliveryPath(target)) targets.push(target);
    } catch { continue; }
  }
  return targets;
}

function resolveDeliveryPaths(cwd: string, targets: string[], knownPaths: string[]) {
  const resolved = new Map<string, string>();
  const unresolved = new Map<string, string[]>();
  for (const target of new Set(targets)) {
    const direct = resolveWorkspaceFile(cwd, target);
    if (direct.ok && fileExists(direct.path)) {
      resolved.set(target, direct.path);
    } else if (!/[\\/]/.test(target) && !path.isAbsolute(target)) {
      const key = pathKey(target);
      const aliases = unresolved.get(key) ?? [];
      aliases.push(target);
      unresolved.set(key, aliases);
    }
  }
  if (!unresolved.size) return resolved;

  const matches = new Map<string, Set<string>>();
  const record = (name: string, file: string) => {
    const key = pathKey(name);
    if (!unresolved.has(key)) return;
    const real = resolveWorkspaceFile(cwd, file);
    if (!real.ok || !fileExists(real.path)) return;
    const paths = matches.get(key) ?? new Set<string>();
    paths.add(real.path);
    matches.set(key, paths);
  };
  for (const file of knownPaths) record(path.basename(file), file);

  const directories = [path.resolve(cwd)];
  let visited = 0;
  for (const dir of directories) {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    visited += entries.length;
    if (visited > 4000) return resolved;
    for (const entry of entries) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== ".git" && entry.name !== "node_modules") directories.push(file);
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        record(entry.name, file);
      }
    }
  }
  for (const [name, aliases] of unresolved) {
    const paths = matches.get(name);
    if (paths?.size === 1) {
      const [file] = paths;
      for (const alias of aliases) resolved.set(alias, file);
    }
  }
  return resolved;
}

function pathKey(file: string) {
  return process.platform === "win32" ? file.toLowerCase() : file;
}

function readListedPaths(text: string) {
  const paths: string[] = [];
  let rest = text;
  for (let entry = leadingListedPath(rest); entry; entry = leadingListedPath(rest)) {
    paths.push(entry.target);
    rest = rest.slice(entry.length);
    const separator = rest.match(FILE_LIST_SEPARATOR);
    if (!separator) break;
    rest = rest.slice(separator[0].length);
  }
  return { paths, rest };
}

function leadingListedPath(text: string) {
  const match = text.match(/^(?:`([^`]+)`|"([^"]+)"|<([^>]+)>|((?:[a-z]:[\\/])?[^`<>:"|?*：；，。]+?\.[\p{L}\p{N}_-]+)(?=$|\s*[：:；;，,、。！？（(]|[.!?](?:\s|$)|\s+(?:[—–-]|(?:以及|和|与|及|and)\s)))/iu);
  if (!match) return null;
  const target = (match[1] ?? match[2] ?? match[3] ?? match[4]).trim();
  return target && isLocalDeliveryPath(target) ? { target, length: match[0].length } : null;
}

function isLocalDeliveryPath(target: string) {
  return !/^[a-z][a-z0-9+.-]*:/i.test(target) || /^[a-z]:[\\/]/i.test(target);
}

function withoutFencedCode(text: string): string {
  let fence = "";
  return text.split(/\r?\n/).filter((line) => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = "";
      return false;
    }
    if (marker) { fence = marker[1]; return false; }
    return true;
  }).join("\n");
}

function addComposerUploads(items: SessionFileItem[], cwd: string) {
  const dir = path.join(path.resolve(cwd), COMPOSER_UPLOAD_DIR);
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    addFile(items, cwd, path.join(COMPOSER_UPLOAD_DIR, name), { source: "attached" });
  }
}

/**
 * @param {string} cwd
 * @param {string} requestedPath
 */
export async function resolveSystemOpenFile(cwd: string, requestedPath: string): Promise<WorkspaceFailure | WorkspaceResolved> {
  const resolved = resolveWorkspaceFile(cwd, requestedPath);
  if (!resolved.ok) {
    return resolved;
  }
  let stat;
  try {
    stat = await fs.stat(resolved.path);
  } catch {
    return { ok: false, status: 404, error: "文件不存在或无法读取" };
  }
  if (!stat.isFile()) {
    return { ok: false, status: 404, error: "文件不存在或不是普通文件" };
  }
  const ext = path.extname(resolved.path).toLowerCase();
  if (!SYSTEM_OPEN_EXTENSIONS.has(ext)) {
    return { ok: false, status: 403, code: "FILE_OPEN_NOT_ALLOWED", error: "此类型不能用系统应用打开" };
  }
  return resolved;
}

/**
 * @param {string} cwd
 * @param {string} requestedPath
 */
export function resolveWorkspaceFile(cwd: string, requestedPath: string): WorkspaceFailure | WorkspaceResolved {
  const root = path.resolve(cwd);
  const text = String(requestedPath ?? "").trim();
  if (!text) {
    return { ok: false, status: 400, error: "缺少文件路径" };
  }
  const resolved = path.resolve(root, text);
  if (!isInside(root, resolved)) {
    return { ok: false, status: 403, error: "第一版只允许预览当前工作区内文件" };
  }
  let realRoot;
  let realTarget;
  try {
    realRoot = realpathSync(root);
    realTarget = realpathSync(resolved);
  } catch (error) {
    if (errorCode(error) === "ENOENT" || errorCode(error) === "ENOTDIR") {
      return { ok: false, status: 404, error: "文件不存在或不是普通文件" };
    }
    return { ok: false, status: 400, error: "无法解析文件真实路径" };
  }
  if (!isInside(realRoot, realTarget)) {
    return { ok: false, status: 403, error: "文件真实路径位于工作区外" };
  }
  return { ok: true, path: realTarget, root: realRoot };
}

async function openWorkspaceFile(cwd: string, requestedPath: string): Promise<WorkspaceFailure | WorkspaceOpened> {
  const resolved = resolveWorkspaceFile(cwd, requestedPath);
  if (!resolved.ok) {
    return resolved;
  }
  const handle = await fs.open(resolved.path, "r").catch(() => null);
  if (!handle) {
    return { ok: false, status: 404, error: "文件不存在或无法读取" };
  }
  try {
    const [stat, currentRealPath] = await Promise.all([
      handle.stat(),
      fs.realpath(resolved.path)
    ]);
    if (!stat.isFile() || !isInside(resolved.root, currentRealPath)) {
      await handle.close();
      return { ok: false, status: stat.isFile() ? 403 : 404, error: "文件真实路径不在允许范围内" };
    }
    const currentStat = await fs.stat(currentRealPath);
    if (!sameOpenedFile(stat, currentStat)) {
      await handle.close();
      return { ok: false, status: 409, error: "文件在安全检查期间发生变化，请重试" };
    }
    return { ok: true, path: currentRealPath, root: resolved.root, stat, handle };
  } catch {
    await handle.close();
    return { ok: false, status: 404, error: "文件不存在或无法读取" };
  }
}

function sameOpenedFile(opened: import("node:fs").Stats, current: import("node:fs").Stats) {
  const openedDev = Number(opened.dev);
  const currentDev = Number(current.dev);
  const openedIno = Number(opened.ino);
  const currentIno = Number(current.ino);
  const hasComparableDev = openedDev !== 0 && currentDev !== 0;
  const hasComparableIno = openedIno !== 0 && currentIno !== 0;
  if (hasComparableDev && opened.dev !== current.dev) {
    return false;
  }
  if (hasComparableIno && opened.ino !== current.ino) {
    return false;
  }
  if (hasComparableDev || hasComparableIno) {
    return true;
  }
  return opened.size === current.size && opened.mtimeMs === current.mtimeMs;
}

/**
 * @param {string} cwd
 * @param {string} target
 */
export function fileSummary(cwd: string, target: string) {
  const resolved = path.resolve(cwd, target);
  return {
    path: resolved,
    relativePath: path.relative(cwd, resolved) || path.basename(resolved),
    name: path.basename(resolved),
    kind: kindForPath(resolved)
  };
}

function baseFile(filePath: string, cwd: string, stat: import("node:fs").Stats) {
  return {
    path: filePath,
    relativePath: path.relative(cwd, filePath) || path.basename(filePath),
    name: path.basename(filePath),
    extension: path.extname(filePath).toLowerCase(),
    size: stat.size,
    modifiedAt: stat.mtime.toISOString()
  };
}

async function readTextHead(handle: import("node:fs/promises").FileHandle) {
  const buffer = Buffer.alloc(MAX_TEXT_BYTES);
  const read = await handle.read(buffer, 0, MAX_TEXT_BYTES, 0);
  return buffer.subarray(0, read.bytesRead).toString("utf8");
}

function rawUrl(relativePath: string) {
  return `/api/files/raw?path=${encodeURIComponent(relativePath)}`;
}

function contentTypeForPath(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".gif") return "image/gif";
  if (ext === ".webp") return "image/webp";
  if (ext === ".pdf") return "application/pdf";
  return "application/octet-stream";
}

function isEmbeddableRawPath(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  return PREVIEWABLE_IMAGE_EXTENSIONS.has(ext) || ext === ".pdf";
}

function kindForPath(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  if (PREVIEWABLE_IMAGE_EXTENSIONS.has(ext)) return "image";
  if (ext === ".pdf") return "pdf";
  if (ext === ".md" || ext === ".markdown") return "markdown";
  if (DATA_EXTENSIONS.has(ext)) return "data";
  if (TEXT_EXTENSIONS.has(ext)) return "text";
  if (OFFICE_EXTENSIONS.has(ext)) return "office";
  return "file";
}

function fileKindForTextExtension(ext: string) {
  if (ext === ".md" || ext === ".markdown") {
    return "markdown";
  }
  if (DATA_EXTENSIONS.has(ext)) {
    return "data";
  }
  return "text";
}

function extractPaths(text: string) {
  return extractCandidatePaths(text);
}

function addFile(items: SessionFileItem[], cwd: string, target: unknown, meta: Partial<SessionFileItem> = {}) {
  const value = String(target ?? "").trim();
  if (!value) {
    return;
  }
  const resolved = resolveWorkspaceFile(cwd, value);
  if (!resolved.ok) {
    return;
  }
  if (!fileExists(resolved.path)) {
    return;
  }
  let revision: string;
  let modifiedAt: string;
  try {
    const stat = statSync(resolved.path);
    revision = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}:${meta.activityAt ?? ""}`;
    modifiedAt = stat.mtime.toISOString();
  } catch { return; }
  items.push({
    ...fileSummary(resolved.root, resolved.path),
    revision,
    ...meta,
    activityAt: meta.activityAt || (meta.inProcess ? modifiedAt : undefined)
  });
}

function dedupeFiles(items: SessionFileItem[]) {
  const merged = new Map<string, SessionFileItem>();
  for (const item of items) {
    const key = pathKey(item.path);
    const previous = merged.get(key);
    merged.set(key, previous ? {
      ...previous,
      ...item,
      source: item.inProcess ? item.source : previous.source,
      inProcess: previous.inProcess || item.inProcess,
      delivered: previous.delivered || item.delivered,
      activityAt: item.activityAt || previous.activityAt,
      revision: item.inProcess ? item.revision : previous.revision
    } : item);
  }
  return [...merged.values()];
}

function isInside(root: string, target: string) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function fileExists(filePath: string) {
  try {
    const stat = statSync(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}
