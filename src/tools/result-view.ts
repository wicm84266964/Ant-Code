import { capToolResultText, DEFAULT_AGENT_HANDOFF_MAX_BYTES, DEFAULT_TOOL_RESULT_MAX_BYTES, utf8Truncate, type SerializedToolResult, type ToolResultValue } from "./result.ts";

const SEARCH_VIEW_MATCHES = 40;
const SEARCH_LINE_CHARS = 200;

const WEB_SEARCH_RESULTS = 8;
const DIFF_PREVIEW_LINES = 24;

type ViewDraft = {
  text: string;
  truncated: boolean;
};

export function formatToolResultForModel(
  name: string,
  execution: ToolResultValue,
  options: { maxBytes?: number; evidence?: Array<{ id?: string; name?: string; bytes?: number }> } = {}
): SerializedToolResult {
  const toolName = String(name ?? "unknown");
  const maxBytes = options.maxBytes ?? (toolName === "agent_run" ? DEFAULT_AGENT_HANDOFF_MAX_BYTES : DEFAULT_TOOL_RESULT_MAX_BYTES);
  const view = renderToolResultView(toolName, execution, options.evidence, maxBytes);
  if (toolName === "mcp_list" && Buffer.byteLength(view.text) > maxBytes) {
    const tools = asRecord(execution.result).tools;
    if (Array.isArray(tools)) {
      const lines = ["ok=true tool=mcp_list", "tools=" + tools.length + " · 传 server 和 tool 名称查询完整参数，超长定义按证据续读。"];
      for (const item of tools) {
        const tool = asRecord(item);
        const label = String(tool.name) + " " + JSON.stringify(asRecord(tool.inputSchema).required ?? []);
        if (Buffer.byteLength([...lines, label].join("\n")) > maxBytes) break;
        lines.push(label);
      }
      return capToolResultText(lines.join("\n"), { maxBytes, truncated: true });
    }
  }
  if (view.text.length > 0 && Buffer.byteLength(view.text) > maxBytes && maxBytes >= 256) {
    const marker = "\n...[tool result truncated]...\n";
    const room = maxBytes - Buffer.byteLength(marker);
    let headBytes = Math.floor(room / 2);
    const bytes = Buffer.from(view.text);
    // A complete first paragraph can be cited even when a 50/50 split
    // would leave only two partial paragraphs.
    if (toolName === "web_fetch") {
      const end = /\r?\n[ \t]*\r?\n/.exec(view.text)?.index;
      if (end !== undefined && end <= room) {
        const paragraph = Buffer.byteLength(view.text.slice(0, end));
        if (paragraph <= room) headBytes = Math.max(headBytes, paragraph);
      }
    }
    let start = bytes.length - (room - headBytes);
    while ((bytes[start] & 0xc0) === 0x80) start++;
    const head = new TextDecoder().decode(bytes.subarray(0, headBytes), { stream: true });
    return capToolResultText(head + marker + bytes.toString("utf8", start), { maxBytes, truncated: true });
  }
  return capToolResultText(view.text, {
    maxBytes,
    truncated: view.truncated
  });
}

export function renderToolResultView(
  name: string,
  execution: ToolResultValue,
  evidence: Array<{ id?: string; name?: string; bytes?: number }> = [],
  maxBytes?: number
): ViewDraft {
  const toolName = String(name ?? "unknown");
  const budget = Number.isInteger(maxBytes) && Number(maxBytes) > 0
    ? Number(maxBytes)
    : (toolName === "agent_run" ? DEFAULT_AGENT_HANDOFF_MAX_BYTES : DEFAULT_TOOL_RESULT_MAX_BYTES);
  const result = asRecord(execution?.result ?? (toolName === "document_intake" ? execution : undefined));
  const lines = [
    ...statusLines(toolName, execution),
    ...locatorLines(toolName, execution, result),
    ...evidenceLines(evidence)
  ];
  const bodyBudget = Math.max(0, budget - Buffer.byteLength(lines.join("\n"), "utf8") - 512 - Buffer.byteLength(stringField(result.systemReminder), "utf8"));
  const body = bodyForTool(toolName, execution, result, bodyBudget);
  if (body.text) {
    lines.push(body.text);
  }
  if (body.truncated) {
    if (toolName === "agent_run") {
      const taskId = stringField(result.taskId) || stringField(execution.taskId);
      lines.push(taskId
        ? `可用 tool_result_read 分页回查交接报告，evidenceId=task:${taskId}。`
        : "完整交接报告在对应任务记录的 output 字段。");
    } else {
      lines.push("结果未完整显示，请优先使用续读位置或已保存的证据。");
    }
  }
  const reminder = stringField(result.systemReminder);
  if (reminder) {
    lines.push("", reminder);
  }
  return {
    text: lines.filter(Boolean).join("\n"),
    truncated: body.truncated
  };
}

function bodyForTool(name: string, execution: ToolResultValue, result: Record<string, unknown>, budget: number): ViewDraft {
  if (name === "tool_result_read" && execution.ok === true) {
    const content = String(result.content ?? "");
    const excerpt = new TextDecoder("utf-8").decode(Buffer.from(content).subarray(0, Math.max(0, budget - 180)), { stream: true });
    const nextOffset = excerpt.length < content.length ? Number(result.offset || 0) + excerpt.length : result.nextOffset;
    return { text: [
      `offset=${result.offset ?? 0}${nextOffset != null && excerpt ? ` nextOffset=${nextOffset}` : ""}`,
      excerpt || (content ? "No content fits; increase maxToolResultBytes before retrying." : "End of tool evidence.")
    ].join("\n"), truncated: nextOffset != null };
  }
  if (name === "read_file") {
    return formatReadFile(result, budget);
  }
  if (name === "grep" || name === "rg_search" || name === "rg_files_with_matches") {
    return formatSearch(result, budget);
  }
  if (name === "rg_count") {
    return formatRgCount(result);
  }
  if (name === "glob" || name === "rg_files") {
    return formatPathList(result, "matches", budget);
  }
  if (name === "list_files") {
    return formatListFiles(result, budget);
  }
  if (name === "powershell" || name === "bash") {
    return formatShell(result);
  }
  if (name === "web_fetch") {
    return formatFetch(result);
  }
  if (name === "web_search") {
    return formatWebSearch(result);
  }
  if (name.startsWith("git_")) {
    return formatGit(result);
  }
  if (name === "write_file" || name === "edit_file") {
    return formatWrite(result);
  }
  if (name === "agent_run") {
    return formatAgent(execution, result, budget);
  }
  if (name === "mcp_call" || name === "mcp_list") {
    return formatMcpList(name, execution, result);
  }
  if (name === "skill_list") {
    return formatSkillList(execution);
  }
  if (name === "todo_read") {
    return formatTodoList(execution);
  }
  if (name === "document_intake" || name === "skill_read" || name === "read_image") {
    return formatDocument(result);
  }
  return formatGeneric(result);
}

function statusLines(name: string, execution: ToolResultValue): string[] {
  const error = asRecord(execution.error);
  const decision = asRecord(execution.decision);
  const parts = [
    `ok=${execution.ok === true}`,
    `tool=${name}`
  ];
  if (execution.blocked === true) {
    parts.push("blocked=true");
  }
  if (execution.interrupted === true) {
    parts.push("interrupted=true");
  }
  if (decision.decision) {
    parts.push(`decision=${cleanInline(decision.decision)}`);
  }
  const lines = [parts.join(" ")];
  if (error.code || error.message) {
    lines.push(`error=${[error.code, error.message].filter(Boolean).join(": ")}`);
  } else if (decision.reason) {
    lines.push(`error=${cleanInline(decision.reason)}`);
  }
  return lines;
}

function locatorLines(name: string, execution: ToolResultValue, result: Record<string, unknown>): string[] {
  const lines: string[] = [];
  const pathValue = stringField(result.path);
  if (pathValue) {
    lines.push(`path=${pathValue}`);
  }
  const url = stringField(result.finalUrl) || stringField(result.url);
  if (url) {
    lines.push(`url=${url}`);
  }
  if (name === "web_search" && stringField(result.query)) {
    lines.push(`query=${stringField(result.query)}`);
  }
  if (name === "agent_run") {
    const profile = stringField(result.profile) || stringField(execution.profile);
    if (profile) {
      lines.push(`profile=${profile}`);
    }
    const status = stringField(result.status);
    if (status) {
      lines.push(`status=${status}`);
    }
  }
  if (name === "mcp_call") {
    const server = stringField(result.server);
    const tool = stringField(result.tool);
    if (server || tool) {
      lines.push(`mcp=${[server, tool].filter(Boolean).join("/")}`);
    }
  }
  if (Number.isFinite(Number(result.exitCode))) {
    lines.push(`exitCode=${Number(result.exitCode)}`);
  }
  if (result.timedOut === true) {
    lines.push("timedOut=true");
  }
  if (result.truncated === true || result.diffTruncated === true || result.contentTruncated === true) {
    lines.push("sourceTruncated=true");
  }
  if (result.cancelled === true) {
    lines.push("cancelled=true");
  }
  return lines;
}

function evidenceLines(evidence: Array<{ id?: string; name?: string; bytes?: number }> = []): string[] {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    return [];
  }
  return evidence.map((item) => (
    `evidence=${item.id ?? "vis"} name=${item.name ?? "image"} bytes=${item.bytes ?? 0} omitted=true`
  ));
}

function formatReadFile(result: Record<string, unknown>, budget: number): ViewDraft {
  const content = String(result.content ?? "");
  const bytes = Number.isFinite(Number(result.bytesRead))
    ? Number(result.bytesRead)
    : Buffer.byteLength(content, "utf8");
  const startLine = Math.max(1, Number(result.startLine) || 1);
  const startColumn = Math.max(1, Number(result.startColumn) || 1);
  const sourceLines = content ? content.split(/\r\n|\n|\r/) : [];
  const shown: string[] = [];
  let remaining = Math.max(0, budget - 180);
  let nextStartLine: number | null = null;
  let nextStartColumn: number | null = null;
  for (const [index, line] of sourceLines.entries()) {
    const prefix = `${startLine + index}: `;
    const column = index === 0 ? startColumn : 1;
    const lineBudget = Math.max(0, remaining - Buffer.byteLength(prefix) - 1);
    const excerpt = new TextDecoder("utf-8").decode(Buffer.from(line).subarray(0, lineBudget), { stream: true });
    if (remaining < Buffer.byteLength(prefix) + 1 || excerpt.length < line.length) {
      if (excerpt) shown.push(prefix + excerpt);
      nextStartLine = startLine + index;
      nextStartColumn = column + excerpt.length;
      break;
    }
    shown.push(prefix + line);
    remaining -= Buffer.byteLength(prefix + line) + 1;
  }
  if (nextStartLine === null && result.truncated === true) {
    nextStartLine = Number(result.nextStartLine) || startLine + Math.max(0, sourceLines.length - 1);
    nextStartColumn = Number(result.nextStartColumn) || (sourceLines.at(-1)?.length ?? 0) + (sourceLines.length <= 1 ? startColumn : 1);
  }
  const truncated = nextStartLine !== null;
  return {
    text: [
      `bytes=${bytes} startLine=${startLine} startColumn=${startColumn}${truncated ? " truncated=true" : ""}`,
      truncated && shown.length ? `nextStartLine=${nextStartLine} nextStartColumn=${nextStartColumn}` : "",
      truncated && !shown.length ? "No content fits the model output budget; increase maxToolResultBytes. Repeating this range will not advance." : "",
      shown.join("\n")
    ].filter(Boolean).join("\n"),
    truncated
  };
}

function formatRgCount(result: Record<string, unknown>): ViewDraft {
  const count = Number.isFinite(Number(result.count)) ? Number(result.count) : 0;
  const mode = stringField(result.mode) || "matches";
  return {
    text: [
      `count=${count}`,
      `mode=${mode}`
    ].join("\n"),
    truncated: result.truncated === true
  };
}

function formatSkillList(execution: ToolResultValue): ViewDraft {
  const skills = Array.isArray(execution.result) ? execution.result : asArray(asRecord(execution.result).skills);
  const shown = skills.slice(0, SEARCH_VIEW_MATCHES);
  const truncated = skills.length > shown.length;
  const lines = [
    `skills=${skills.length}${truncated ? " truncated=true" : ""}`,
    ...shown.map((item) => {
      const skill = asRecord(item);
      const name = stringField(skill.name) || "?";
      const description = stringField(skill.description);
      return `- ${name}${description ? `: ${truncateClean(description, SEARCH_LINE_CHARS)}` : ""}`;
    })
  ];
  return { text: lines.join("\n"), truncated };
}

function formatTodoList(execution: ToolResultValue): ViewDraft {
  const todos = Array.isArray(execution.result) ? execution.result : asArray(asRecord(execution.result).todos);
  const shown = todos.slice(0, SEARCH_VIEW_MATCHES);
  const truncated = todos.length > shown.length;
  const lines = [
    `todos=${todos.length}${truncated ? " truncated=true" : ""}`,
    ...shown.map((item) => {
      const todo = asRecord(item);
      const status = stringField(todo.status) || "unknown";
      const content = stringField(todo.content) || stringField(todo.id) || "?";
      return `- [${status}] ${truncateClean(content, SEARCH_LINE_CHARS)}`;
    })
  ];
  return { text: lines.join("\n"), truncated };
}

function formatSearch(result: Record<string, unknown>, budget: number): ViewDraft {
  const matches = asArray(result.matches ?? result.files);
  return formatPage(result, matches.map(formatSearchMatch), "matches", budget);
}

function formatSearchMatch(item: unknown): string {
  if (typeof item === "string") {
    return `- ${item}`;
  }
  const record = asRecord(item);
  const pathValue = stringField(record.path) || stringField(record.file);
  const line = Number.isFinite(Number(record.line)) ? Number(record.line) : null;
  const text = stringField(record.text) || stringField(record.content) || stringField(record.lineText);
  return `- ${pathValue || "?"}${line != null ? `:${line}` : ""}${text ? ` ${text}` : ""}`;
}

function formatPathList(result: Record<string, unknown>, key: string, budget: number): ViewDraft {
  const matches = asArray(result[key] ?? result.files ?? result.matches).map((item) => (
    typeof item === "string" ? item : stringField(asRecord(item).path) || JSON.stringify(item)
  ));
  return formatPage(result, matches.map((item) => `- ${item}`), key, budget);
}

function formatListFiles(result: Record<string, unknown>, budget: number): ViewDraft {
  const entries = asArray(result.entries);
  return formatPage(result, entries.map((item) => {
    const record = asRecord(item);
    return `- ${record.type ?? "file"} ${stringField(record.name) || "?"}`;
  }), "entries", budget);
}

function formatPage(result: Record<string, unknown>, rows: string[], label: string, budget: number): ViewDraft {
  const shown: string[] = [];
  let used = 0;
  for (const row of rows) {
    const bytes = Buffer.byteLength(row) + 1;
    if (used + bytes > Math.max(0, budget - 180)) break;
    shown.push(row);
    used += bytes;
  }
  const offset = Number(result.offset) || 0;
  const truncated = shown.length < rows.length || result.truncated === true;
  const nextOffset = shown.length === 0 && rows.length > 0 ? null : shown.length < rows.length ? offset + shown.length : result.nextOffset;
  return {
    text: [
      `${label}=${rows.length} shown=${shown.length} offset=${offset}${truncated ? " truncated=true" : ""}`,
      result.total !== undefined ? `total=${result.total}` : "",
      nextOffset != null ? `nextOffset=${nextOffset}` : "",
      shown.length === 0 && rows.length > 0 ? "No row fits the output budget; increase maxToolResultBytes or narrow the scope. Repeating this offset will not advance." : "",
      truncated && nextOffset == null ? "Source output incomplete; narrow the search scope." : "",
      ...shown
    ].filter(Boolean).join("\n"),
    truncated
  };
}

function formatShell(result: Record<string, unknown>): ViewDraft {
  const stdout = String(result.stdout ?? "");
  const stderr = String(result.stderr ?? "");
  const truncated = result.stdoutTruncated === true || result.stderrTruncated === true;
  const lines = [];
  if (stdout) {
    lines.push("stdout:", stdout);
  }
  if (stderr) {
    lines.push("stderr:", stderr);
  }
  return { text: lines.join("\n"), truncated };
}

function formatFetch(result: Record<string, unknown>): ViewDraft {
  const excerpt = String(result.content ?? "");
  const bytes = Number.isFinite(Number(result.bytes)) ? Number(result.bytes) : Buffer.byteLength(String(result.content ?? ""), "utf8");
  return {
    text: [
      result.title ? "title=" + result.title : "",
      result.pageStart ? "pages=" + result.pageStart + "-" + result.pageEnd + "/" + result.totalPages : "",
      result.offset ? "offset=" + result.offset : "",
      result.nextOffset ? "nextOffset=" + result.nextOffset : "",
      `status=${result.status ?? "unknown"} bytes=${bytes}${result.truncated === true ? " truncated=true" : ""}`,
      excerpt
    ].filter((item) => item.trim()).join("\n"),
    truncated: result.truncated === true
  };
}

function formatWebSearch(result: Record<string, unknown>): ViewDraft {
  const results = asArray(result.results);
  const shown = results.slice(0, WEB_SEARCH_RESULTS);
  const truncated = result.truncated === true || results.length > shown.length;
  return {
    text: [
      result.status ? "status=" + result.status + " sources=" + result.provider : "",
      Array.isArray(result.failures) && result.failures.length ? "unavailable=" + result.failures.join(", ") : "",
      `results=${results.length}${truncated ? " truncated=true" : ""}`,
      ...shown.map((item) => {
        const record = asRecord(item);
        return `- ${record.published ? String(record.published) + " " : ""}${truncateClean(record.title, 120)}${record.url ? ` <${record.url}>` : ""}${record.snippet ? ` — ${record.snippet}` : ""}`;
      })
    ].join("\n"),
    truncated
  };
}

function formatGit(result: Record<string, unknown>): ViewDraft {
  const stdout = String(result.stdout ?? "");
  const truncated = result.stdoutTruncated === true;
  const extra = [];
  if (Array.isArray(result.status)) {
    extra.push(`files=${result.status.length}`);
  }
  if (Array.isArray(result.commits)) {
    extra.push(`commits=${result.commits.length}`);
  }
  return {
    text: [...extra, stdout].filter(Boolean).join("\n"),
    truncated
  };
}

function formatWrite(result: Record<string, unknown>): ViewDraft {
  const stats = asRecord(result.changeStats);
  const lines = [
    writeOutcomeLine(result),
    Number.isFinite(Number(result.bytesWritten)) ? `bytesWritten=${Number(result.bytesWritten)}` : "",
    Number.isFinite(Number(stats.additions)) ? `additions=${Number(stats.additions)} deletions=${Number(stats.deletions ?? 0)}` : ""
  ].filter(Boolean);
  const diff = String(result.diff ?? "").trim();
  if (diff) {
    const preview = diff.split(/\r?\n/).slice(0, DIFF_PREVIEW_LINES).join("\n");
    const truncated = diff.split(/\r?\n/).length > DIFF_PREVIEW_LINES || result.diffTruncated === true;
    lines.push(preview);
    return { text: lines.join("\n"), truncated };
  }
  return { text: lines.join("\n"), truncated: result.diffTruncated === true };
}

function writeOutcomeLine(result: Record<string, unknown>): string {
  if (result.created === true) {
    return "created=true";
  }
  if (result.edited === false) {
    return "edited=false";
  }
  if (result.edited === true || result.created === false) {
    return "edited=true";
  }
  return "";
}

function formatAgent(execution: ToolResultValue, result: Record<string, unknown>, budget: number): ViewDraft {
  const full = result.outputFull || execution.outputFull;
  const output = String(full || (result.output ?? execution.output ?? result.outputSummary ?? execution.outputSummary ?? "")).trim();
  const limit = Math.max(0, Number.isInteger(budget) ? budget : DEFAULT_AGENT_HANDOFF_MAX_BYTES);
  const text = utf8Truncate(output, limit);
  const truncated = text !== output || (!full && result.outputTruncated === true);
  return {
    text: text || "no output",
    truncated
  };
}

function formatMcpList(name: string, execution: ToolResultValue, result: Record<string, unknown>): ViewDraft {
  if (name === "mcp_list" && Array.isArray(execution.result)) {
    const servers = execution.result;
    const shown = servers.slice(0, SEARCH_VIEW_MATCHES);
    return {
      text: [
        `servers=${servers.length}`,
        ...shown.map((item) => `- ${typeof item === "string" ? item : stringifyCompact(item)}`)
      ].join("\n"),
      truncated: servers.length > shown.length
    };
  }
  if (name === "mcp_list") {
    for (const key of ["tools", "resources", "prompts"]) {
      const rows = result[key];
      if (!Array.isArray(rows)) continue;
      return { text: [key + "=" + rows.length, ...rows.map(row => JSON.stringify(row))].join("\n"), truncated: false };
    }
    if (result.resource) return formatMcp(asRecord(result.resource));
  }
  return formatMcp(result);
}

function formatMcp(result: Record<string, unknown>): ViewDraft {
  const payload = result.structuredContent != null
    ? { structuredContent: result.structuredContent, content: result.content }
    : result.content ?? result.contents ?? result.result ?? result;
  const omitted = omitImagePayloads(payload);
  if (omitted.images > 0 && !omitted.text) {
    return {
      text: `images=${omitted.images} omitted=true; 像素未写入工具结果，需要视觉复核时使用视觉证据通道。`,
      truncated: true
    };
  }
  const excerpt = omitted.text || stringifyCompact(payload);
  const lines = [];
  if (omitted.images > 0) {
    lines.push(`images=${omitted.images} omitted=true`);
  }
  lines.push(excerpt);
  return { text: lines.join("\n"), truncated: omitted.images > 0 };
}

function formatDocument(result: Record<string, unknown>): ViewDraft {
  const content = String(result.content ?? result.body ?? result.text ?? result.instructions ?? "");
  const name = stringField(result.name);
  return {
    text: [name ? `name=${name}` : "", content].filter(Boolean).join("\n"),
    truncated: result.contentTruncated === true
  };
}

function formatGeneric(result: Record<string, unknown>): ViewDraft {
  const omitted = omitImagePayloads(result);
  const excerpt = omitted.text || stringifyCompact(result);
  const lines = [];
  if (omitted.images > 0) {
    lines.push(`images=${omitted.images} omitted=true`);
  }
  lines.push(excerpt);
  return { text: lines.filter(Boolean).join("\n"), truncated: omitted.images > 0 };
}

function omitImagePayloads(value: unknown): { text: string; images: number } {
  let images = 0;
  const cleaned = rewrite(value);
  return {
    text: typeof cleaned === "string" ? cleaned : stringifyCompact(cleaned),
    images
  };

  function rewrite(input: unknown): unknown {
    if (Array.isArray(input)) {
      return input.map((item) => rewrite(item));
    }
    if (!isPlainObject(input)) {
      return input;
    }
    if (input.type === "image" || isImageLike(input)) {
      images += 1;
      const size = Number(input.size ?? input.bytes) || Buffer.byteLength(String(input.data ?? ""), "utf8");
      return {
        type: "image",
        name: input.name ?? "image",
        mimeType: input.mimeType ?? input.mime_type,
        bytes: size,
        omitted: true
      };
    }
    const next: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(input)) {
      next[key] = rewrite(entry);
    }
    return next;
  }
}

function isImageLike(value: Record<string, unknown>): boolean {
  const mime = String(value.mimeType ?? value.mime_type ?? "").toLowerCase();
  if (mime.startsWith("image/")) {
    return Boolean(value.data);
  }
  const data = String(value.data ?? "");
  return data.length > 200 && /^[A-Za-z0-9+/=\s]+$/.test(data) && Boolean(value.width || value.height || value.mimeType);
}

function stringifyCompact(value: unknown): string {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return String(value ?? "");
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function truncateClean(value: unknown, maxChars: number): string {
  const text = cleanInline(value);
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

function cleanInline(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}
