import { displayWidth } from "./input-editor.ts";
import { renderMermaidChart } from "./markdown-chart.ts";
import { renderMermaidDiagram } from "./markdown-diagram.ts";
import { renderMathRows } from "./markdown-math.ts";
import { parseMarkdownBlocks, renderTable, wrapRichText, type RichAction, type RichLine } from "./markdown-table.ts";

type MarkdownBodyOptions = {
  width: number;
  prefix?: string;
  color?: string;
  streaming?: boolean;
  preview?: boolean;
  interactive?: boolean;
  plainRows?: (text: string) => string[];
};

export function renderMarkdownBody(text: string, {
  width, prefix = "", color, streaming = false, preview = false, interactive = false, plainRows = splitLines,
}: MarkdownBodyOptions): RichLine[] {
  if (!text) return [];
  const usableWidth = Math.max(2, width - displayWidth(prefix));
  const rows: RichLine[] = [];
  const partialStart = text.lastIndexOf("\n") + 1;
  const endsWithFence = /^ {0,3}(?:\x60{3,}|~{3,})\s*$/.test(text.slice(partialStart));
  const completeEnd = streaming && !endsWithFence ? partialStart : text.length;
  for (const block of parseMarkdownBlocks(text.slice(0, completeEnd))) {
    if (block.type === "table") {
      rows.push(...renderTable(block, usableWidth, displayWidth, { preview }));
      if (interactive) rows.push(...actionRows([
        { kind: "copy-table", label: "[复制 TSV]", block, format: "tsv" },
        { kind: "copy-table", label: "[CSV]", block, format: "csv" },
        { kind: "copy-table", label: "[Markdown]", block, format: "md" },
      ], usableWidth));
      continue;
    }
    const source = block.type === "code" && block.language.toLowerCase() === "mermaid" ? block.source : undefined;
    const chart = source === undefined ? null : renderMermaidChart(source, usableWidth) ?? renderMermaidDiagram(source, usableWidth);
    if (chart) {
      rows.push(...(preview ? chart.slice(0, 20) : chart));
      if (preview && chart.length > 20) {
        rows.push(...wrapRichText("… 图表共 " + chart.length + " 行", usableWidth)
          .map((part) => ({ text: part, dim: true, collapsed: true, noWrap: true })));
      }
    } else {
      const blockColor = block.type === "code" ? "code" : color;
      const parts = block.type === "code" ? plainRows(block.text) : plainRows(renderMathRows(block.text).join("\n"));
      rows.push(...parts.map((part) => ({ text: part, color: blockColor })));
    }
    if (source !== undefined && interactive) rows.push(...actionRows([
      { kind: "open-diagram", label: "[打开大图]", source },
      { kind: "copy-diagram", label: "[源码]", source },
      { kind: "copy-diagram-path", label: "[预览路径]", source },
    ], usableWidth));
  }
  const pending = text.slice(completeEnd);
  if (pending) {
    // The split already emits an empty row for the pending line.
    if (rows.at(-1)?.text === "" && !rows.at(-1)?.noWrap) rows.pop();
    rows.push({ text: pending, color });
  }
  if (!prefix) return rows;
  const offset = displayWidth(prefix);
  const move = <T extends { left: number; right: number }>(item: T): T =>
    ({ ...item, left: item.left + offset, right: item.right + offset });
  return rows.map((row) => ({ ...row, text: prefix + row.text,
    ...(row.table ? { table: { ...row.table, cells: row.table.cells.map(move) } } : {}),
    ...(row.richActions ? { richActions: row.richActions.map(move) } : {}),
  }));
}

function actionRows(actions: RichAction[], width: number): RichLine[] {
  const rows: RichLine[] = [];
  let row: (RichLine & Required<Pick<RichLine, "richActions">>) | undefined;
  for (const action of actions) {
    const size = displayWidth(action.label);
    if (size > width) continue;
    if (!row || displayWidth(row.text) + 1 + size > width) {
      row = { text: "", color: "cyan", noWrap: true, richActions: [] };
      rows.push(row);
    }
    const separator = row.text ? " " : "";
    const left = displayWidth(row.text) + separator.length;
    row.text += separator + action.label;
    row.richActions.push({ ...action, left, right: left + size });
  }
  return rows;
}

function splitLines(text: string) {
  return text.split(/\r?\n/);
}
