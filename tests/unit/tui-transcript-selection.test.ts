import assert from "node:assert/strict";
import test from "node:test";
import { line, transcriptViewport, wrapDisplayLine } from "../../src/cli/tui/format.ts";
import { copyTable } from "../../src/cli/tui/markdown-table.ts";
import {
  formatVisibleTranscriptSelection,
  selectionParts,
  textCellAtPointer,
  transcriptLineIndexForMouseY,
  type TextSelectionSurface
} from "../../src/cli/tui/transcript-selection.ts";

test("transcript mouse y maps onto chat lines after the box chrome, not the border", () => {
  assert.equal(transcriptLineIndexForMouseY(3, 1, 10), 0);
  assert.equal(transcriptLineIndexForMouseY(4, 1, 10), 1);
  assert.equal(transcriptLineIndexForMouseY(2, 1, 10), null);
  assert.equal(transcriptLineIndexForMouseY(4, 1, 10, { historyWarning: true }), 0);
});

test("drag copy and highlight use the same terminal cells, including wide graphemes", () => {
  const surface: TextSelectionSurface = {
    key: "stream", left: 5, top: 12, width: 20, lines: [line("前缀 A👩‍🔬汉B 结尾")]
  };
  const start = textCellAtPointer(surface, { x: 12, y: 12 })!;
  const end = textCellAtPointer(surface, { x: 14, y: 12 })!;
  const selection = { surface, start: end, end: start };
  assert.equal(formatVisibleTranscriptSelection(selection), "👩‍🔬汉");
  assert.deepEqual(selectionParts(surface.lines[0].text, selection, 0), ["前缀 A", "👩‍🔬汉", "B 结尾"]);
  assert.equal(textCellAtPointer(surface, { x: 4, y: 12 }), null);
  assert.equal(textCellAtPointer(surface, { x: 25, y: 12 }), null);
});

test("drag copy joins soft wraps and excludes inline controls", () => {
  const surface: TextSelectionSurface = {
    key: "history", left: 3, top: 4, width: 6,
    lines: [...wrapDisplayLine(line("hello world"), 6), line("[收起]", false, undefined, { entryToggle: true }), line(""), line("next")]
  };
  assert.equal(formatVisibleTranscriptSelection({
    surface,
    start: { row: 0, column: 3 },
    end: { row: 4, column: 1 }
  }), "lo world\n\nne");
});

test("table drags copy a rectangle of original values across wrapped cells", () => {
  const body = "| 名称 | 说明 | 状态 |\n| --- | --- | --- |\n| " + "中文".repeat(11) + " | a,b | 1 |\n| 乙 | `quoted` | 2 |";
  const viewport = transcriptViewport([{ id: "assistant", kind: "assistant", body }], 50, 38, 0, "full");
  const surface: TextSelectionSurface = { key: "history", left: 3, top: 4, width: 32, lines: viewport.lines };
  const row = surface.lines.findIndex((line) => line.table?.row === 1);
  const end = surface.lines.findIndex((line) => line.table?.row === 2);
  const from = surface.lines[row].table!;
  const selection = { surface, start: { row: end, column: from.cells[1].left },
    end: { row: row + 1, column: from.cells[0].left } };
  assert.equal(formatVisibleTranscriptSelection(selection), "中文".repeat(11) + "\ta,b\n乙\t`quoted`");
  assert.ok(selectionParts(surface.lines[row].text, selection, row)?.[1].includes("a,b"));
  assert.equal(copyTable(from.block, "md"), body);
  assert.match(copyTable(from.block, "csv"), /,"a,b",1\r\n/);

  const narrow: TextSelectionSurface = { ...surface, width: 22,
    lines: transcriptViewport([{ id: "assistant", kind: "assistant", body }], 50, 28, 0, "full").lines };
  const field = (dataRow: number, dataColumn: number) => narrow.lines.findIndex((item) =>
    item.table?.row === dataRow && item.table.cells[0].column === dataColumn);
  const stacked = { surface: narrow, start: { row: field(1, 0), column: 2 }, end: { row: field(2, 1), column: 3 } };
  assert.equal(formatVisibleTranscriptSelection(stacked), "中文".repeat(11) + "\ta,b\n乙\t`quoted`");
});

test("right-aligned user messages copy across soft wraps without their visual padding", () => {
  const body = "前缀" + "宽字组合👩‍🔬".repeat(16) + "结尾";
  const viewport = transcriptViewport([{ id: "user", kind: "user", body }], 20, 60);
  const surface: TextSelectionSurface = { key: "history", left: 3, top: 4, width: 54, lines: viewport.lines };
  const first = surface.lines[1];
  const last = surface.lines.at(-1)!;
  assert.ok(first.userBand && first.columnOffset && last.wrapContinue);
  assert.equal(last.columnOffset, first.columnOffset);
  const start = textCellAtPointer(surface, { x: surface.left + first.columnOffset + 4, y: surface.top + 1 })!;
  const end = textCellAtPointer(surface, { x: surface.left + surface.width - 1, y: surface.top + surface.lines.length - 1 })!;
  assert.equal(formatVisibleTranscriptSelection({ surface, start, end }), body.slice(2));
});
