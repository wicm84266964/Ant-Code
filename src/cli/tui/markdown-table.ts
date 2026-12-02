import { displayWidth, toChars } from "./input-editor.ts";
import { renderInlineMath } from "./markdown-math.ts";

export { displayWidth };

type MarkdownParagraphBlock = { type: "paragraph"; text: string };
type MarkdownCodeBlock = { type: "code"; text: string; language: string; source?: string };
export type MarkdownTableBlock = {
  type: "table";
  headers: string[];
  alignments: string[];
  rows: string[][];
  raw: string;
};
export type MarkdownBlock = MarkdownParagraphBlock | MarkdownCodeBlock | MarkdownTableBlock;
type WidthFn = (text: string) => number;
export type TableFormat = "tsv" | "csv" | "md";
export type TableCellSpan = { column: number; left: number; right: number };
export type TableLine = { block: MarkdownTableBlock; row: number; cells: TableCellSpan[] };
export type RichAction = { label: string } & (
  { kind: "copy-table"; format: TableFormat; block: MarkdownTableBlock } |
  { kind: "open-diagram" | "copy-diagram" | "copy-diagram-path"; source: string }
);
export type RichLine = {
  text: string; dim?: boolean; color?: string; bold?: boolean; noWrap?: boolean; collapsed?: boolean;
  table?: TableLine;
  richActions?: Array<RichAction & { left: number; right: number }>;
};

const TABLE_PREVIEW_HEIGHT = 16;
const FENCE = /^ {0,3}(\x60{3,}|~{3,})(.*)$/;

export function parseMarkdownBlocks(text: string | null): MarkdownBlock[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let paragraphStart = 0;

  for (let index = 0; index < lines.length;) {
    const fence = lines[index].match(FENCE);
    const table = fence ? null : parseTable(lines, index);
    if (!fence && !table) {
      index += 1;
      continue;
    }
    if (paragraphStart < index) {
      blocks.push({ type: "paragraph", text: lines.slice(paragraphStart, index).join("\n") });
    }
    if (fence) {
      const start = index++;
      const marker = fence[1];
      while (index < lines.length) {
        const close = lines[index].match(FENCE);
        if (close?.[1][0] === marker[0] && close[1].length >= marker.length && !close[2].trim()) break;
        index += 1;
      }
      const source = index < lines.length ? lines.slice(start + 1, index).join("\n") : undefined;
      if (source !== undefined) index += 1;
      blocks.push({ type: "code", text: lines.slice(start, index).join("\n"), language: fence[2].trim(), source });
    } else if (table) {
      blocks.push(table.block);
      index = table.end;
    }
    paragraphStart = index;
  }
  if (paragraphStart < lines.length) {
    blocks.push({ type: "paragraph", text: lines.slice(paragraphStart).join("\n") });
  }
  return blocks;
}

function parseTable(lines: string[], start: number) {
  if (/^(?: {4}|\t)/.test(lines[start]) || !lines[start].includes("|") || !lines[start + 1]?.includes("|")) return null;
  const headers = parseRow(lines[start]);
  const separators = parseRow(lines[start + 1]);
  if (!headers.length || headers.length !== separators.length || !separators.every((cell) => /^:?-+:?$/.test(cell))) {
    return null;
  }
  const rows: string[][] = [];
  let end = start + 2;
  while (lines[end]?.includes("|") && !FENCE.test(lines[end])) {
    const cells = parseRow(lines[end]);
    if (!cells.length || cells.length > headers.length) break;
    rows.push(cells);
    end += 1;
  }
  return {
    block: {
      type: "table" as const,
      headers,
      alignments: separators.map((cell) => !cell.endsWith(":") ? "left" : cell.startsWith(":") ? "center" : "right"),
      rows,
      raw: lines.slice(start, end).join("\n"),
    },
    end,
  };
}

function parseRow(line: string): string[] {
  const text = line.trim();
  const cells: string[] = [];
  const codeEnds = new Map<number, number>();
  const nextRunByLength = new Map<number, number>();
  for (const run of Array.from(text.matchAll(/\x60+/g)).reverse()) {
    const start = run.index;
    const next = nextRunByLength.get(run[0].length);
    if (next !== undefined) codeEnds.set(start, next + run[0].length);
    nextRunByLength.set(run[0].length, start);
  }
  let cell = "";
  let lastPipe = -1;
  for (let index = text.startsWith("|") ? 1 : 0; index < text.length;) {
    const char = text[index];
    const end = codeEnds.get(index);
    if (end !== undefined) {
      cell += text.slice(index, end).replace(/\\\|/g, "|");
      index = end;
      continue;
    }
    if (char === "\\" && /[|\\\x60]/.test(text[index + 1] ?? "")) {
      cell += text.slice(index + (text[index + 1] === "|" ? 1 : 0), index + 2);
      index += 2;
      continue;
    }
    if (char === "|") {
      cells.push(cell.trim());
      cell = "";
      lastPipe = index;
    } else {
      cell += char;
    }
    index += 1;
  }
  if (lastPipe !== text.length - 1 && text !== "|") cells.push(cell.trim());
  return lastPipe >= 0 || text.startsWith("|") ? cells : [];
}

export function renderTable(
  block: MarkdownBlock | null,
  width: number,
  widthFn: WidthFn = displayWidth,
  { preview = true }: { preview?: boolean } = {},
): RichLine[] {
  if (!block || block.type !== "table") return [];
  const columns = block.headers.length;
  const available = width - (columns * 3 + 1);
  const desired = block.headers.map((header) => widthFn(cellText(header)));
  for (const row of block.rows) {
    for (const [column, cell] of row.entries()) {
      desired[column] = Math.max(desired[column], widthFn(cellText(cell)));
    }
  }
  const widths = desired.map((size) => Math.min(6, Math.max(2, size)));
  const minimum = widths.reduce((sum, size) => sum + size, 0);
  const grid = minimum <= available;
  if (grid) {
    for (let remaining = available - minimum; remaining > 0; remaining -= 1) {
      let column = 0;
      for (const [index, size] of desired.entries()) {
        if (size / widths[index] > desired[column] / widths[column]) column = index;
      }
      if (desired[column] <= widths[column]) break;
      widths[column] += 1;
    }
  }
  const rows = grid ? gridLines(block, widths, widthFn) : stackedLines(block, width, widthFn);
  if (!preview) return Array.from(rows);
  const lines: RichLine[] = [];
  for (const row of rows) {
    if (lines.length === TABLE_PREVIEW_HEIGHT) {
      if (grid) lines[lines.length - 1] = borderLine(widths, "└┴┘");
      lines.push(...wrapRichText("… 表格 " + block.rows.length + " 行 × " + columns + " 列", width, widthFn)
        .map((text) => ({ text, dim: true, color: "yellow", noWrap: true, collapsed: true })));
      break;
    }
    lines.push(row);
  }
  return lines;
}

function* gridLines(block: MarkdownTableBlock, widths: number[], widthFn: WidthFn): Generator<RichLine> {
  yield borderLine(widths, "┌┬┐");
  yield* gridRow(block, widths, widthFn, 0);
  let previousWrapped = false;
  for (const [index, row] of block.rows.entries()) {
    const wraps = row.some((cell, column) => widthFn(cellText(cell)) > widths[column]);
    if (index === 0 || wraps || previousWrapped) {
      yield borderLine(widths, "├┼┤");
    }
    yield* gridRow(block, widths, widthFn, index + 1);
    previousWrapped = wraps;
  }
  yield borderLine(widths, "└┴┘");
}

function borderLine(widths: number[], [left, middle, right]: string): RichLine {
  return { text: left + widths.map((width) => "─".repeat(width + 2)).join(middle) + right, dim: true, noWrap: true };
}

function* gridRow(block: MarkdownTableBlock, widths: number[], widthFn: WidthFn, row: number): Generator<RichLine> {
  const header = row === 0;
  const cells = header ? block.headers : block.rows[row - 1];
  let offset = 1;
  const spans = widths.map((width, column) => {
    const left = offset;
    offset += width + 3;
    return { column, left, right: offset - 1 };
  });
  const wrapped = widths.map((width, column) => wrapRichText(cellText(cells[column]), width, widthFn));
  const height = Math.max(...wrapped.map((cell) => cell.length));
  for (let index = 0; index < height; index += 1) {
    const parts = wrapped.map((cell, column) => {
      const value = cell[index] ?? "";
      const space = widths[column] - widthFn(value);
      const alignment = block.alignments[column];
      const left = alignment === "right" ? space : alignment === "center" ? Math.floor(space / 2) : 0;
      return " ".repeat(1 + left) + value + " ".repeat(1 + space - left);
    });
    yield { text: "│" + parts.join("│") + "│", noWrap: true, bold: header, color: header ? "cyan" : undefined,
      table: { block, row, cells: spans } };
  }
}

function* stackedLines(block: MarkdownTableBlock, width: number, widthFn: WidthFn): Generator<RichLine> {
  const rows = block.rows.length ? block.rows : [[]];
  for (const [index, row] of rows.entries()) {
    if (rows.length > 1) {
      for (const text of wrapRichText("── 第 " + (index + 1) + " 行", width, widthFn)) {
        yield { text, noWrap: true, dim: true };
      }
    }
    for (const [column, header] of block.headers.entries()) {
      const label = cellText(header) || "列 " + (column + 1);
      const value = cellText(row[column]);
      const inline = label + "  " + value;
      if (value && widthFn(inline) <= width) {
        yield stackedCell(inline, block, index, column, widthFn);
        continue;
      }
      for (const text of wrapRichText(label, width, widthFn)) {
        yield { ...stackedCell(text, block, index, column, widthFn), bold: true, color: "cyan" };
      }
      if (value) {
        for (const text of wrapRichText(value, width, widthFn)) yield stackedCell(text, block, index, column, widthFn);
      }
    }
  }
}

function stackedCell(text: string, block: MarkdownTableBlock, index: number, column: number, widthFn: WidthFn): RichLine {
  return { text, noWrap: true, table: {
    block, row: block.rows.length ? index + 1 : 0, cells: [{ column, left: 0, right: widthFn(text) }],
  } };
}

export function copyTable(block: MarkdownTableBlock, format: TableFormat, range = {
  firstRow: 0, lastRow: block.rows.length, firstColumn: 0, lastColumn: block.headers.length - 1,
}): string {
  if (format === "md") return block.raw;
  const delimiter = format === "csv" ? "," : "\t";
  return Array.from({ length: range.lastRow - range.firstRow + 1 }, (_, index) => {
    const row = range.firstRow + index;
    const cells = row === 0 ? block.headers : block.rows[row - 1];
    return Array.from({ length: range.lastColumn - range.firstColumn + 1 }, (_, column) => {
      const value = cells[range.firstColumn + column] ?? "";
      return value.includes(delimiter) || /["\r\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
    }).join(delimiter);
  }).join(format === "csv" ? "\r\n" : "\n");
}

function cellText(value = "") {
  return renderInlineMath(value.replace(/\t/g, "    "));
}

export function wrapRichText(text: string, width: number, widthFn: WidthFn = displayWidth): string[] {
  if (widthFn(text) <= width) return [text];
  const rows: string[] = [];
  let row = "";
  let used = 0;
  let breakAt = 0;
  for (const char of toChars(text)) {
    const size = widthFn(char);
    if (row && used + size > width) {
      if (breakAt > 0) {
        rows.push(row.slice(0, breakAt).trimEnd());
        row = row.slice(breakAt);
        used = widthFn(row);
      } else {
        rows.push(row);
        row = "";
        used = 0;
      }
      breakAt = 0;
    }
    row += char;
    used += size;
    if (/\s/.test(char) && row.trim()) breakAt = row.length;
  }
  if (row) rows.push(row);
  return rows;
}
