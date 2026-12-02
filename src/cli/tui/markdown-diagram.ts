import { displayWidth } from "./input-editor.ts";
import { wrapRichText, type RichLine } from "./markdown-table.ts";

const node = /^([\w-]+)(?:\["?([^"\]]+)"?\]|\("?([^")]+)"?\)|\{"?([^"}]+)"?\})?$/u;
const flowEdge = /^(.+?)\s*(-->|---|==>|-\.->|--\s+.+?\s+-->)\s*(?:\|([^|]+)\|\s*)?(.+)$/u;

export function renderMermaidDiagram(source: string, width: number): RichLine[] | null {
  const lines = source.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("%%"));
  const header = lines.shift() ?? "";
  let diagram: string[] | null = null;
  if (/^(?:flowchart|graph)\s+(?:LR|RL|TD|TB|BT)$/i.test(header)) diagram = flowchart(lines);
  else if (/^stateDiagram(?:-v2)?$/i.test(header)) diagram = states(lines);
  else if (/^sequenceDiagram$/i.test(header)) diagram = sequence(lines);
  else if (/^classDiagram$/i.test(header)) diagram = classes(lines);
  if (!diagram?.length) return null;
  return diagram.flatMap((label) => wrapRichText(label, width).map((text) => ({ text, color: "cyan", noWrap: true })));
}

function cleanLabel(label: string) {
  return label.replace(/<br\s*\/?>|\\n/gi, " / ").replace(/[\u0000-\u001f\u007f]/g, " ");
}

function flowchart(lines: string[]) {
  const labels = new Map<string, string>();
  const declarations = new Set<string>();
  const rows: Array<{ from: string; to: string; connector: string; label?: string; depth: number } | string> = [];
  let depth = 0;
  function parseNode(raw: string) {
    const parsed = node.exec(raw.trim());
    if (!parsed) return null;
    const [, id, box, round, decision] = parsed;
    if (box || round || decision) labels.set(id, cleanLabel(box ?? round ?? decision));
    return id;
  }
  for (const line of lines) {
    if (line.startsWith("subgraph ")) {
      const title = line.slice(9).trim();
      rows.push("  ".repeat(depth++) + "┌ " + cleanLabel(title.match(/\[([^\]]+)\]/)?.[1] ?? title));
    } else if (line === "end" && depth > 0) {
      rows.push("  ".repeat(--depth) + "└");
    } else {
      const edge = line.match(flowEdge);
      if (!edge) {
        const id = parseNode(line);
        if (!id) return null;
        declarations.add(id);
        continue;
      }
      const from = parseNode(edge[1]);
      const to = parseNode(edge[4]);
      if (!from || !to) return null;
      const connector = edge[2] === "---" ? "─" : edge[2] === "==>" ? "═▶" : edge[2] === "-.->" ? "┄▶" : "─▶";
      rows.push({ from, to, connector, label: edge[3] ?? edge[2].match(/^--\s+(.*?)\s+-->$/)?.[1], depth });
    }
  }
  if (depth !== 0) return null;
  const connected = new Set(rows.flatMap((row) => typeof row === "string" ? [] : [row.from, row.to]));
  const box = (id: string) => "[" + (labels.get(id) ?? id) + "]";
  return [
    ...rows.map((row) => typeof row === "string" ? row : "  ".repeat(row.depth) + box(row.from) + " "
      + (row.label ? "─ " + cleanLabel(row.label) + " " : "") + row.connector + " " + box(row.to)),
    ...Array.from(declarations).filter((id) => !connected.has(id)).map(box),
  ];
}

function states(lines: string[]) {
  const labels = new Map<string, string>();
  const edges: string[][] = [];
  for (const line of lines) {
    const alias = /^state\s+"([^"]+)"\s+as\s+([\w-]+)$/.exec(line);
    if (alias) {
      labels.set(alias[2], cleanLabel(alias[1]));
      continue;
    }
    const edge = /^(\[\*\]|[\w-]+)\s*-->\s*(\[\*\]|[\w-]+)(?:\s*:\s*(.+))?$/.exec(line);
    if (!edge) return null;
    edges.push(edge.slice(1));
  }
  const state = (id: string) => id === "[*]" ? "●" : "[" + (labels.get(id) ?? id) + "]";
  const used = new Set(edges.flatMap(([from, to]) => [from, to]));
  return [...edges.map(([from, to, label]) => state(from) + (label ? " ─ " + cleanLabel(label) : "") + " ─▶ " + state(to)),
    ...Array.from(labels.keys()).filter((id) => !used.has(id)).map(state)];
}

function sequence(lines: string[]) {
  const participants = new Map<string, string>();
  const messages: Array<{ from: string; to: string; arrow: string; text: string }> = [];
  for (const line of lines) {
    const person = /^(?:participant|actor)\s+([\w-]+)(?:\s+as\s+(.+))?$/.exec(line);
    if (person) {
      participants.set(person[1], cleanLabel(person[2] ?? person[1]));
      continue;
    }
    const message = /^([\w-]+?)\s*(-->>|->>|-->|->)\s*([\w-]+)\s*:\s*(.*)$/.exec(line);
    if (!message) return null;
    const [, from, arrow, to, text] = message;
    if (!participants.has(from)) participants.set(from, from);
    if (!participants.has(to)) participants.set(to, to);
    messages.push({ from, to, arrow, text });
  }
  const name = (id: string) => "[" + (participants.get(id) ?? id) + "]";
  return [
    Array.from(participants.keys(), name).join("  ·  "),
    ...messages.map(({ from, to, arrow, text }) =>
      name(from) + (arrow.startsWith("--") ? " ┄▶ " : " ─▶ ") + name(to) + (text ? "  " + cleanLabel(text) : "")),
  ].filter(Boolean);
}

function classes(lines: string[]) {
  const boxes = new Map<string, string[]>();
  const edges: string[] = [];
  let active: string[] | undefined;
  for (const line of lines) {
    if (active) {
      if (line === "}") active = undefined;
      else active.push(cleanLabel(line));
      continue;
    }
    const declaration = /^class\s+([\w-]+)(?:\s*(\{))?$/.exec(line);
    if (declaration) {
      if (!boxes.has(declaration[1])) boxes.set(declaration[1], []);
      if (declaration[2]) active = boxes.get(declaration[1]);
      continue;
    }
    const member = /^([\w-]+)\s*:\s*(.+)$/.exec(line);
    if (member) {
      if (!boxes.has(member[1])) boxes.set(member[1], []);
      boxes.get(member[1])?.push(cleanLabel(member[2]));
      continue;
    }
    const relation = /^([\w-]+)\s*(<\|--|--\|>|\*--|--\*|o--|--o|-->|<--|\.\.>|<\.\.|--)\s*([\w-]+)(?:\s*:\s*(.+))?$/.exec(line);
    if (!relation) return null;
    const [, from, arrow, to, label] = relation;
    const connectors: Record<string, string> = { "<|--": "◁──", "--|>": "──▷", "*--": "◆──", "--*": "──◆",
      "o--": "◇──", "--o": "──◇", "-->": "──▶", "<--": "◀──", "..>": "┄▶", "<..": "◀┄", "--": "───" };
    edges.push("[" + from + "] " + connectors[arrow] + " [" + to + "]" + (label ? "  " + cleanLabel(label) : ""));
  }
  if (active) return null;
  const blocks = Array.from(boxes, ([name, members]) => {
    const width = Math.max(...[name, ...members].map(displayWidth)) + 2;
    const row = (value: string) => "│ " + value + " ".repeat(width - displayWidth(value) - 1) + "│";
    return ["┌" + "─".repeat(width) + "┐", row(name), ...(members.length ? ["├" + "─".repeat(width) + "┤", ...members.map(row)] : []), "└" + "─".repeat(width) + "┘"];
  });
  return [...blocks.flat(), ...edges];
}
