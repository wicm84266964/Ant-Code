import { graphemeWidth, toChars } from "./input-editor.ts";
import type { TuiLine } from "./format.ts";
import { copyTable } from "./markdown-table.ts";
import type { ScrollBarTarget } from "./scroll-region.ts";

export type TranscriptPointer = {
  x?: number;
  y?: number;
};

export type TextSelectionSurface = {
  key: string;
  left: number;
  top: number;
  width: number;
  lines: TuiLine[];
  scrollBar?: ScrollBarTarget;
  closeControl?: { row: number; left: number; right: number };
};

type TextCell = { row: number; column: number };

export type TextSelection = {
  surface: TextSelectionSurface;
  start: TextCell;
  end: TextCell;
};

export function textCellAtPointer(surface: TextSelectionSurface, point: TranscriptPointer, clamp = false): TextCell | null {
  const row = Number(point.y) - surface.top;
  const column = Number(point.x) - surface.left;
  if (!Number.isFinite(row) || !Number.isFinite(column) || surface.lines.length === 0) {
    return null;
  }
  if (!clamp && (row < 0 || row >= surface.lines.length || column < 0 || column >= surface.width)) {
    return null;
  }
  return {
    row: Math.max(0, Math.min(surface.lines.length - 1, row)),
    column: row < 0 ? 0 : row >= surface.lines.length ? surface.width - 1 : Math.max(0, Math.min(surface.width - 1, column))
  };
}

export function selectionParts(text: string, selection: TextSelection | null | undefined, row: number) {
  if (!selection) {
    return null;
  }
  const { start, end, surface } = selection;
  const table = tableRange(selection);
  const forward = start.row < end.row || (start.row === end.row && start.column <= end.column);
  const first = forward ? start : end;
  const last = forward ? end : start;
  if (!table && (row < first.row || row > last.row)) {
    return null;
  }
  let left = row === first.row ? first.column : 0;
  let right = row === last.row ? last.column + 1 : surface.width;
  if (table) {
    const layout = surface.lines[row]?.table;
    if (layout?.block !== table.block || layout.row < table.firstRow || layout.row > table.lastRow) return null;
    const spans = layout.cells.filter(({ column }) => column >= table.firstColumn && column <= table.lastColumn);
    if (!spans.length) return null;
    left = spans[0].left;
    right = spans[spans.length - 1].right;
  }
  let from = text.length;
  let to = text.length;
  let column = surface.lines[row]?.columnOffset ?? 0;
  let index = 0;
  for (const char of toChars(text)) {
    const next = column + graphemeWidth(char, column);
    if (column >= right || next > surface.width) {
      to = index;
      break;
    }
    if (next > left) {
      from = Math.min(from, index);
    }
    index += char.length;
    column = next;
  }
  from = Math.min(from, to);
  return [text.slice(0, from), text.slice(from, to), text.slice(to)] as const;
}

export function formatVisibleTranscriptSelection(selection: TextSelection) {
  const table = tableRange(selection);
  if (table) return copyTable(table.block, "tsv", table);
  const first = Math.min(selection.start.row, selection.end.row);
  const last = Math.max(selection.start.row, selection.end.row);
  let text = "";
  let started = false;
  for (let row = first; row <= last; row += 1) {
    const line = selection.surface.lines[row];
    if (line.entryToggle || line.richActions) continue;
    if (started && !line.wrapContinue) text += "\n";
    text += selectionParts(line.text, selection, row)?.[1] ?? "";
    started = true;
  }
  return text;
}

function tableRange({ surface, start, end }: TextSelection) {
  const first = surface.lines[start.row].table;
  const last = surface.lines[end.row].table;
  if (!first || first.block !== last?.block) return null;
  if (start.column < first.cells[0].left || start.column >= first.cells[first.cells.length - 1].right) return null;
  const columnAt = (cells: typeof first.cells, x: number) =>
    (cells.find((cell) => x < cell.right) ?? cells[cells.length - 1]).column;
  const a = columnAt(first.cells, start.column);
  const b = columnAt(last.cells, end.column);
  return { block: first.block, firstRow: Math.min(first.row, last.row), lastRow: Math.max(first.row, last.row),
    firstColumn: Math.min(a, b), lastColumn: Math.max(a, b) };
}

export function transcriptChromeRows(historyWarning = false) {
  return 2 + (historyWarning ? 1 : 0);
}

export function transcriptLineIndexForMouseY(
  y: number,
  transcriptTop: number,
  lineCount: number,
  options: { historyWarning?: boolean; clamp?: boolean } = {}
) {
  if (!Number.isFinite(y) || !Number.isFinite(transcriptTop) || lineCount <= 0) {
    return null;
  }
  let lineIndex = Number(y) - Number(transcriptTop) - transcriptChromeRows(Boolean(options.historyWarning));
  if (options.clamp) {
    lineIndex = Math.max(0, Math.min(lineCount - 1, lineIndex));
  }
  if (lineIndex < 0 || lineIndex >= lineCount) {
    return null;
  }
  return lineIndex;
}
