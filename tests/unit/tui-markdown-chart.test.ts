import assert from "node:assert/strict";
import test from "node:test";
import { renderToString } from "ink";
import { createElement } from "react";
import { commandPanelViewport, LogPane } from "../../src/cli/tui/components.ts";
import { createAgentTaskLivePanel, createResumeChunkPanel } from "../../src/cli/tui/command-panels.ts";
import { streamingViewport, transcriptBlockLines } from "../../src/cli/tui/format.ts";
import { displayWidth } from "../../src/cli/tui/input-editor.ts";
import { commandPanelVisibleRowsForSize, maxCommandPanelOffset } from "../../src/cli/tui/layout-frame.ts";

const chart = [
  "```mermaid",
  "xychart-beta",
  'title "样本增减"',
  'x-axis "月份" ["一月","二月,修正","三月"]',
  'y-axis "数量" -20 --> 20',
  "bar [-10, 0, 20]",
  "line [-5, 10, 15]",
  "```",
].join("\n");

test("XY charts preserve signed values, zero and labels at narrow and wide widths", () => {
  for (const width of [22, 56, 90]) {
    const rows = transcriptBlockLines({ kind: "assistant", body: chart }, "full", { tableWidth: width });
    const text = rows.map((row) => row.text).join("\n");
    assert.ok(rows.every((row) => displayWidth(row.text) <= width + 2));
    assert.match(text, /样本增减/);
    assert.match(text, /二月,修正/);
    assert.match(text, /-10/);
    assert.match(text, /██│/);
    assert.match(text, /│██/);
    assert.match(text, /[▁-█]{3}/);
    assert.match(text, /三月 +15/);
  }
});

test("pie charts keep raw values and show proportions", () => {
  const body = "```mermaid\npie showData title 样本分布\n\"已核验\" : 3\n\"待处理\" : 1\n```";
  const text = transcriptBlockLines({ kind: "assistant", body }, "full").map((row) => row.text).join("\n");
  assert.match(text, /样本分布/);
  assert.match(text, /已核验 +█.* +3 \(75\.0%\)/);
  assert.match(text, /待处理 +█.* +1 \(25\.0%\)/);
});

test("the live viewport renders closed charts and preserves unfinished or unsupported Mermaid", () => {
  const view = (text) => streamingViewport({ active: true, text }, 50, 64).lines;
  assert.ok(view(chart).some((row) => row.bold && row.text === "样本增减"));
  assert.ok(view(chart + "\n下面").some((row) => row.bold && row.text === "样本增减"));
  assert.ok(view(chart.slice(0, -3)).some((row) => row.text === "bar [-10, 0, 20]"));
  const flow = view("```mermaid\nflowchart TD\nA --> B\n```\n");
  assert.ok(flow.some((row) => row.text === "[A] ─▶ [B]"));
  assert.ok(flow.some((row) => row.richActions?.some((action) => action.kind === "open-diagram")));
  assert.ok(view("```mermaid\nflowchart TD\nA & B --> C\n```\n").some((row) =>
    row.text === "A & B --> C" && row.color === "code"));
});

test("Mermaid previews preserve groups, lifelines, states and class members", () => {
  const cases = [
    ["flowchart LR\nsubgraph checks[核验]\nA[输入] -->|读取| B[内容]\nend\nB --> C[汇报]", /┌ 核验.+\[输入\] ─ 读取 ─▶ \[内容\].+\[内容\] ─▶ \[汇报\]/s],
    ["sequenceDiagram\nparticipant A as 主控\nparticipant B as 分身\nA->>B: 派发\nB-->>A: 结果", /\[主控\] ─▶ \[分身\]  派发.+\[分身\] ┄▶ \[主控\]  结果/s],
    ["stateDiagram-v2\n[*] --> Ready\nReady --> Done: 确认", /● ─▶ \[Ready\].+\[Ready\] ─ 确认 ─▶ \[Done\]/s],
    ["classDiagram\nclass Job {\n+id\n+run()\n}\nJob <|-- Report", /│ Job.+\+run\(\).+\[Job\] ◁── \[Report\]/s],
  ];
  for (const [source, expected] of cases) {
    const rows = transcriptBlockLines({ kind: "assistant", body: "```mermaid\n" + source + "\n```" }, "full");
    assert.match(rows.map((row) => row.text).join("\n"), expected);
    assert.equal(rows.flatMap((row) => row.richActions ?? []).find((action) => action.kind === "copy-diagram")?.source, source);
  }
});

test("inline and display LaTeX render without changing ordinary code and currency", () => {
  const body = [
    "比较 $x^2$ 与 $x_1$，报价 $10 和 $20。",
    "| 公式 | 源码 |",
    "| --- | --- |",
    "| $\\alpha+\\sqrt{2}$ | `$x^2$` |",
    "",
    "$$",
    "\\frac{a}{b} = \\pi",
    "$$",
  ].join("\n");
  const text = transcriptBlockLines({ kind: "assistant", body }, "full").map((row) => row.text).join("\n");
  assert.match(text, /x² 与 x₁，报价 \$10 和 \$20/);
  assert.match(text, /α\+√\(2\)/);
  assert.match(text, /`\$x\^2\$`/);
  assert.match(text, /\(a\)\/\(b\) = π/);
});

test("task detail renders Markdown to the same rows used for selection and scrolling", () => {
  const panel = createAgentTaskLivePanel({ task: { status: "running" }, draft: chart + "\n" });
  const narrow = commandPanelViewport(panel, 0, 50, 28);
  const wide = commandPanelViewport(panel, 0, 50, 90);
  assert.ok(narrow.lines.some((row) => row.bold && row.text === "样本增减"));
  assert.ok(narrow.lines.every((row) => displayWidth(row.text) <= 24));
  assert.ok(narrow.totalRows > wide.totalRows);
});

test("Ink renders a table and chart inside the conversation border", () => {
  const table = "| 数据 | 数量 |\n| --- | ---: |\n| 样本 | 12 |";
  const frame = renderToString(createElement(LogPane, {
    width: 46, height: 30, entries: [{ id: "message", kind: "assistant", body: table + "\n\n" + chart }],
  }), { columns: 46 });
  assert.match(frame, /│ 样本 │ +12 │/);
  assert.match(frame, /样本增减/);
  assert.ok(frame.split("\n").every((row) => displayWidth(row) <= 46));
});

test("a history chunk sizes its panel and scrolls by rendered rows", () => {
  const body = ["| 项目 | 数量 |", "| --- | ---: |",
    ...Array.from({ length: 24 }, (_, index) => "| 样本 " + index + " | " + index + " |")].join("\n");
  const panel = createResumeChunkPanel({ messages: [{ role: "assistant", content: body }] });
  const size = { columns: 60, rows: 50 };
  const visible = commandPanelVisibleRowsForSize(size, { commandPanel: panel });
  assert.ok(visible > 10);
  const offset = maxCommandPanelOffset(panel, size);
  const viewport = commandPanelViewport(panel, offset, visible, size.columns);
  assert.equal(viewport.lastRow, viewport.totalRows);
  assert.ok(viewport.visible.some((row) => row.text.includes("样本 23")));
});
