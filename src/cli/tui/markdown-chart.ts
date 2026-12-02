import { displayWidth } from "./input-editor.ts";
import { wrapRichText, type RichLine } from "./markdown-table.ts";

type Value = { number: number; text: string };
type Series = { kind: "bar" | "line"; values: Value[] };
type Bar = { label: string; value: string; fraction: number };
type XYChart = {
  title?: string;
  xTitle?: string;
  yTitle?: string;
  labels?: string[];
  range?: [number, number];
  series: Series[];
};

const NUMBER = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i;
const QUOTED = /"(?:[^"\\]|\\.)*"/;
const SCALE = "▁▂▃▄▅▆▇█";
const FRACTIONS = " ▏▎▍▌▋▊▉";

export function renderMermaidChart(source: string, width: number): RichLine[] | null {
  const lines = source.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("%%"));
  const header = lines.shift() ?? "";
  if (/^pie(?:\s|$)/i.test(header)) return renderPie(header, lines, width);
  if (!/^xychart(?:-beta)?(?:\s+(?:horizontal|vertical))?$/i.test(header)) return null;
  const chart = parseXY(lines);
  return chart ? renderXY(chart, width) : null;
}

function renderPie(header: string, lines: string[], width: number): RichLine[] | null {
  const titlePattern = /^(?:showData\s+)?title\s+(.+)$/i;
  const headerOptions = header.slice(3).trim();
  const inlineTitle = headerOptions.match(titlePattern);
  if (headerOptions && !/^showData$/i.test(headerOptions) && !inlineTitle) return null;
  let title = parseLabel(inlineTitle?.[1] ?? "");
  const entries: Array<{ label: string; value: Value }> = [];
  const entryPattern = new RegExp("^(" + QUOTED.source + ")\\s*:\\s*(" + NUMBER.source + ")$", "i");
  for (const line of lines) {
    const titleMatch = line.match(/^title\s+(.+)$/i);
    if (titleMatch && !title) {
      title = parseLabel(titleMatch[1]);
      continue;
    }
    const entry = line.match(entryPattern);
    if (!entry) return null;
    const value = parseValue(entry[2]);
    if (!value || value.number < 0) return null;
    entries.push({ label: parseLabel(entry[1]), value });
  }
  const maximum = entries.reduce((max, { value }) => Math.max(max, value.number), 0);
  if (!maximum) return null;
  const total = entries.reduce((sum, { value }) => sum + value.number / maximum, 0);
  const bars = entries.map(({ label, value }) => {
    const fraction = (value.number / maximum) / total;
    return { label, fraction, value: value.text + " (" + (fraction * 100).toFixed(1) + "%)" };
  });
  return [
    ...heading(title || "占比", width),
    ...renderBars(bars, width, false),
  ];
}

function parseXY(lines: string[]): XYChart | null {
  const chart: XYChart = { series: [] };
  const rangePattern = new RegExp("(" + NUMBER.source + ")\\s*-->\\s*(" + NUMBER.source + ")$", "i");
  for (const line of lines) {
    const directive = line.match(/^(title|x-axis|y-axis|bar|line)\s+(.+)$/i);
    if (!directive) return null;
    const kind = directive[1].toLowerCase();
    const body = directive[2];
    if (kind === "title") {
      chart.title = parseLabel(body);
    } else if (kind === "x-axis") {
      const list = body.match(/^(.*?)\s*\[(.*)\]$/);
      if (!list && (body.includes("[") || body.includes("-->"))) return null;
      chart.xTitle = parseLabel(list?.[1] ?? body);
      if (list) {
        const items = splitList(list[2]);
        if (!items?.length) return null;
        chart.labels = items.map(parseLabel);
      }
    } else if (kind === "y-axis") {
      const range = body.match(rangePattern);
      chart.yTitle = parseLabel(range ? body.slice(0, range.index) : body);
      if (range) {
        const min = Number(range[1]);
        const max = Number(range[2]);
        if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
        chart.range = [min, max];
      } else if (body.includes("-->")) {
        return null;
      }
    } else {
      const list = body.match(/^\[(.*)\]$/);
      const values = list ? splitList(list[1])?.map(parseValue) : null;
      if (!values?.length || !values.every((value) => value !== null)) return null;
      chart.series.push({ kind: kind === "bar" ? "bar" : "line", values });
    }
  }
  return chart.series.length && chart.series.every(({ values }) => values.length === (chart.labels?.length ?? chart.series[0].values.length))
    ? chart : null;
}

function splitList(text: string): string[] | null {
  const pattern = new RegExp("\\s*(" + QUOTED.source + "|[^,\"\\[\\]]+?)\\s*(,|$)", "y");
  const items: string[] = [];
  let index = 0;
  while (index < text.length) {
    const match = pattern.exec(text);
    if (!match || !match[1].trim()) return null;
    items.push(match[1].trim());
    index = pattern.lastIndex;
    if (match[2] && index === text.length) return null;
  }
  return items;
}

function parseValue(text: string): Value | null {
  const match = text.match(NUMBER);
  const number = Number(text);
  return match?.[0] === text && Number.isFinite(number) ? { number, text } : null;
}

function parseLabel(text: string): string {
  return text.trim().replace(/^"(.*)"$/, "$1").replace(/\\(["\\])/g, "$1").replace(/\t/g, "    ");
}

function renderXY(chart: XYChart, width: number): RichLine[] | null {
  const labels = chart.labels ?? chart.series[0].values.map((_, index) => String(index + 1));
  const hasBars = chart.series.some(({ kind }) => kind === "bar");
  let min = Infinity;
  let max = -Infinity;
  for (const { values } of chart.series) {
    for (const { number } of values) {
      min = Math.min(min, number);
      max = Math.max(max, number);
    }
  }
  if (chart.range) {
    const [start, end] = chart.range;
    if (min < start || max > end) return null;
    [min, max] = chart.range;
  } else if (hasBars) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  const magnitude = Math.max(Math.abs(min), Math.abs(max)) || 1;
  const low = min / magnitude;
  const high = max / magnitude;
  const baseline = Math.max(low, Math.min(0, high));
  const barRange = Math.max(high - baseline, baseline - low) || 1;
  const rangeLabel = chart.range ? min + " → " + max : "";
  const axis = [chart.xTitle, chart.yTitle, rangeLabel].filter(Boolean).join(" · ");
  const rows = heading(chart.title || axis, width);
  if (axis && chart.title) rows.push(...styledText(axis, width, { dim: true }));
  for (const [index, series] of chart.series.entries()) {
    if (chart.series.length > 1) rows.push(...heading((index + 1) + " " + (series.kind === "bar" ? "条形" : "趋势"), width));
    if (series.kind === "bar") {
      const bars = series.values.map(({ number, text }, idx) => ({
        label: labels[idx], fraction: (number / magnitude - baseline) / barRange, value: text,
      }));
      rows.push(...renderBars(bars, width, low < baseline));
    } else {
      const span = high - low;
      const sparkline = series.values.map(({ number }) =>
        SCALE[span ? Math.round((number / magnitude - low) / span * 7) : 3]).join("");
      rows.push(...styledText(sparkline, width, { color: "green" }));
      for (const [idx, { text }] of series.values.entries()) {
        rows.push(...styledText(labels[idx] + "  " + text, width));
      }
    }
  }
  return rows;
}

function renderBars(bars: Bar[], width: number, signed: boolean): RichLine[] {
  const labelWidth = bars.reduce((max, { label }) => Math.max(max, displayWidth(label)), 0);
  const valueWidth = bars.reduce((max, { value }) => Math.max(max, displayWidth(value)), 0);
  const available = width - labelWidth - valueWidth - 4;
  const inline = available >= (signed ? 9 : 5);
  const plotWidth = Math.min(36, inline ? available : width);
  const side = signed ? Math.floor((plotWidth - 1) / 2) : plotWidth;
  const rows: RichLine[] = [];
  for (const { label, value, fraction } of bars) {
    const steps = Math.round(Math.min(1, Math.abs(fraction)) * side * 8);
    const bar = "█".repeat(Math.floor(steps / 8)) + (steps % 8 ? FRACTIONS[steps % 8] : "");
    const plot = !signed ? bar.padEnd(side)
      : fraction < 0 ? Array.from(bar).reverse().join("").padStart(side) + "│" + " ".repeat(side)
      : " ".repeat(side) + "│" + bar.padEnd(side);
    if (inline) {
      rows.push({ text: label + " ".repeat(labelWidth - displayWidth(label) + 2) + plot + "  " + value.padStart(valueWidth), noWrap: true });
    } else {
      rows.push(...styledText(label + "  " + value, width));
      if (plot.trim()) rows.push({ text: plot.trimEnd(), color: "green", noWrap: true });
    }
  }
  return rows;
}

function heading(text: string | undefined, width: number) {
  return text ? styledText(text, width, { bold: true, color: "cyan" }) : [];
}

function styledText(text: string, width: number, style: Partial<RichLine> = {}): RichLine[] {
  return wrapRichText(text, width).map((part) => ({ text: part, noWrap: true, ...style }));
}
