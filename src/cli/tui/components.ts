import React from "react";
import { Box, Text } from "ink";
import type { AgentSession } from "../../core/session.ts";
import type { ControllerModelOption } from "../../superagent/local-protocol.ts";
import { listKeybindings } from "../../commands/registry.ts";
import { buildTaskTree } from "../../agents/orchestrator.ts";
import { summarizeContextWindow } from "../../core/context-window.ts";
import { getAntCodeVersionSync } from "../../version.ts";
import { formatTuiGoalFooter } from "./goal.ts";
import type { TuiCommandPanel, TuiQueuedPrompt } from "./types.ts";
import { DEFAULT_TUI_THEME, themeColor } from "./theme.ts";
import {
  colorForKind,
  DETAIL_RETURN_ACTION,
  detailModeLabel,
  exitConfirmLines,
  interruptConfirmLines,
  line,
  panelTitle,
  permissionModalLines,
  permissionModeDescription,
  permissionModeLabel,
  promptColor,
  promptLines,
  sameSidebarAction,
  SIDE_VIEWS,
  splitLines,
  spinnerFrame,
  streamActivityLine,
  streamingViewport,
  startupBannerLines,
  startupConfirmLines,
  transcriptEntriesWithThinkingVisibility,
  transcriptViewport,
  transcriptBlockLines,
  truncate,
  truncateMiddle,
  wrapDisplayLine,
  type SidebarAction,
  type SidebarTarget,
  type TuiLine,
  type TuiPointerFeedback,
  type TuiStream,
  trustDialogLines
} from "./format.ts";
import { selectionParts, type TextSelection, type TextSelectionSurface } from "./transcript-selection.ts";
import { scrollBarGeometry } from "./scroll-region.ts";
import { richPointerAction } from "./format.ts";
import { displayWidth } from "./input-editor.ts";
import { renderMarkdownBody } from "./markdown-body.ts";

const h = React.createElement;
const WORKFLOW_FILTERS = Object.freeze(["incomplete", "completed", "all"]);
const WORKFLOW_FILTER_LABELS = Object.freeze({
  incomplete: "未完成",
  completed: "已完成",
  all: "全部"
});
const TASK_FILTERS = Object.freeze(["active", "issues", "completed", "all"]);
const TASK_FILTER_LABELS = Object.freeze({
  active: "活跃",
  issues: "暂停/失败",
  completed: "已完成",
  all: "全部"
});
const ACTIVE_TASK_STATUSES = new Set(["queued", "running"]);
const ISSUE_TASK_STATUSES = new Set(["partial", "failed", "blocked", "interrupted"]);
const COMPLETED_TASK_STATUSES = new Set(["completed"]);
const COMPLETED_WORKFLOW_STATUSES = new Set(["completed"]);

type TuiTheme = typeof DEFAULT_TUI_THEME;
type InkWrap = "truncate" | "wrap" | "end" | "middle" | "truncate-end" | "truncate-middle" | "truncate-start";

type TuiComposerSegment = {
  text?: string;
  cursor?: boolean;
  hidden?: boolean;
};

type TuiEntry = {
  kind?: string;
  title?: string;
  body?: string;
  id?: string;
  at?: string;
  taskId?: string;
  excerptBody?: string;
  taskStatus?: string;
  profile?: string;
  thinking?: string;
  thinkingBytes?: number;
  thinkingTruncated?: boolean;
  thinkingVisible?: boolean;
};

type TuiActivity = {
  status: string;
  gateway: string;
  lastGateway: string;
  lastTool: string;
  lastTurn: string;
  toolCount: number;
  blockedTools: number;
  failedTools: number;
  approvalCount: number;
  questionCount: number;
  assistantBytes: number;
  streamBytes: number;
  thinkingBytes: number;
  eventCount: number;
};

type SlashCommandItem = {
  name: string;
  description: string;
  usage?: string;
  argument?: string;
  disabledReason?: string | null;
  aliases?: string[];
  title?: string;
};

type SlashPaletteState = {
  query?: string;
  commands: SlashCommandItem[];
};

type FileMentionState = {
  start?: number;
  fragment?: string;
};

type FileMentionCandidate = {
  path: string;
  type?: string;
  label?: string;
  recent?: boolean;
  match?: string;
};

type TuiPendingApproval = {
  toolName?: string;
  request?: Record<string, unknown>;
};

type TuiPendingQuestion = {
  prompt?: string;
  question?: string;
  header?: string;
  choices?: unknown[];
  allowCustom?: boolean;
  multiple?: boolean;
  selectedIndices?: number[];
  focusedIndex?: number;
};

type TuiTaskToolCall = {
  name?: string;
  ok?: boolean;
  blocked?: boolean;
  errorCode?: string;
};

type TuiTaskBudgetProgress = {
  promptTokens?: number;
  maxTokens?: number;
  promptRound?: number;
  toolCalls?: number;
  outputBytes?: number;
  providerPromptTokens?: number;
  providerCachedPromptTokens?: number;
  providerCompletionTokens?: number;
  providerTotalTokens?: number;
};

type TuiTaskRecord = {
  id?: string | null;
  title?: string | null;
  status?: string | null;
  profile?: string | null;
  purpose?: string | null;
  difficulty?: string | null;
  risk?: string | null;
  model?: string | null;
  modelTier?: string | null;
  prompt?: string | null;
  latestProgress?: string | null;
  budget?: { maxRounds?: number };
  budgetProgress?: TuiTaskBudgetProgress;
  budgetExceeded?: { kind?: string } | boolean;
  toolCalls?: TuiTaskToolCall[];
  children?: TuiTaskRecord[];
  updatedAt?: string | null;
  finishedAt?: string | null;
  startedAt?: string | null;
  createdAt?: string | null;
  groupId?: string | null;
  outputSummary?: string | null;
  parentTaskId?: string | null;
};

type TuiTaskGroupRecord = {
  id?: string;
  status?: string;
  wakePromptQueuedAt?: string | number | boolean | null;
  wakeParent?: unknown;
  latestProgress?: string;
  summary?: string;
  taskIds?: string[];
};

type TuiWorkflowItem = {
  id?: string;
  content?: string;
  status?: string;
  title?: string;
  text?: string;
};

type TuiWorkflowChange = TuiWorkflowItem & {
  created?: boolean;
  edited?: boolean;
  diffTruncated?: boolean;
  path?: string;
};

type TuiWorkflowValidation = TuiWorkflowItem & {
  passed?: boolean;
  command?: string;
  toolName?: string;
};

type TuiWorkflow = {
  todos: TuiWorkflowItem[];
  plan: {
    explanation: string;
    steps: TuiWorkflowItem[];
  };
  changes: TuiWorkflowChange[];
  validations: TuiWorkflowValidation[];
};

type ContextWindowSummary = ReturnType<typeof summarizeContextWindow>;

type FooterHintOptions = {
  sideView?: string;
  wide?: boolean;
  detailMode?: string;
  thinkingVisible?: boolean;
};

type TuiViewProps = {
  pointerFeedback?: TuiPointerFeedback;
  controllerSidebar?: { view: string; tabs: Array<{ value: string; label: string }>; pinned: TuiLine[]; rows: TuiLine[] };
  controllerControls?: Array<SidebarAction & { label: string }>;
  controllerTargetsRef?: React.RefObject<SidebarTarget[]>;
  promptTargetsRef?: React.RefObject<SidebarTarget[]>;
  promptTop?: number;
  controllerFooter?: string;
  footerRight?: string;
  footerStatus?: "running" | "success" | "dim" | "warning" | "danger";
  contextFraction?: number;
  session?: AgentSession;
  theme?: TuiTheme;
  cwd?: string;
  activity?: TuiActivity;
  width?: number;
  height?: number;
  pulse?: number;
  detailMode?: string;
  antState?: unknown;
  entries?: TuiEntry[];
  stream?: TuiStream;
  thinkingVisible?: boolean;
  scrollOffset?: number;
  transcriptAnchorId?: string | null;
  streamScrollOffset?: number | null;
  scrollbackMode?: boolean;
  selectedEntryId?: string | null;
  transcriptSelection?: TextSelection | null;
  selectionSurfacesRef?: React.RefObject<TextSelectionSurface[]>;
  selectedSideTaskId?: string | null;
  sidebarTargetsRef?: React.RefObject<SidebarTarget[]>;
  sidebarPageRef?: React.RefObject<{ rows: number; maxOffset: number }>;
  sidebarLeft?: number;
  view?: string;
  sidePanelOffset?: number;
  taskRecords?: TuiTaskRecord[];
  taskGroupRecords?: TuiTaskGroupRecord[];
  workflowFilter?: string;
  taskFilter?: string;
  visibleRows?: number;
  entry?: TuiEntry;
  palette?: SlashPaletteState | null;
  index?: number;
  state?: FileMentionState | null;
  candidates?: FileMentionCandidate[];
  queuedPrompts?: Array<TuiQueuedPrompt | string>;
  highPerformanceMode?: boolean;
  models?: ControllerModelOption[];
  controllerModel?: string;
  superagent?: boolean;
  welcomeBack?: boolean;
  effortPicker?: boolean;
  currentModel?: string;
  currentModelProviderId?: string;
  panel?: TuiCommandPanel | null;
  offset?: number;
  visible?: TuiLine[];
  lines?: TuiLine[];
  firstRow?: number;
  lastRow?: number;
  totalRows?: number;
  mode?: string;
  busy?: boolean;
  inputBuffer?: string;
  inputCursor?: number;
  inputVisibleStart?: number;
  questionBuffer?: string;
  questionCursor?: number;
  questionVisibleStart?: number;
  pendingApproval?: TuiPendingApproval | null;
  pendingQuestion?: TuiPendingQuestion | null;
  focusedIndex?: number;
  active?: boolean;
  sideView?: string;
  wide?: boolean;
  trusted?: boolean;
  workspaceDiagnostic?: { warning?: string } | null;
  status?: string;
  label?: string;
};

const EMPTY_STREAM: TuiStream = {};
const EMPTY_WORKFLOW: TuiWorkflow = {
  todos: [],
  plan: { explanation: "", steps: [] },
  changes: [],
  validations: []
};
const EMPTY_FOOTER_HINT: FooterHintOptions = {};
const EMPTY_ACTIVITY: TuiActivity = {
  status: "idle",
  gateway: "",
  lastGateway: "",
  lastTool: "",
  lastTurn: "",
  toolCount: 0,
  blockedTools: 0,
  failedTools: 0,
  approvalCount: 0,
  questionCount: 0,
  assistantBytes: 0,
  streamBytes: 0,
  thinkingBytes: 0,
  eventCount: 0
};

export function StatusBar({ session, cwd = "", activity, detailMode = "compact", highPerformanceMode = false, width = 100, theme = DEFAULT_TUI_THEME, controllerControls, controllerModel, controllerTargetsRef, pointerFeedback }: TuiViewProps & { session: AgentSession }) {
  const gateway = session.config.lab.gatewayUrl
    ? `${session.config.lab.gatewayProtocol ?? "openai-chat"} 已配置`
    : "网关未配置";
  const context = summarizeContextWindow(session);
  const inputBrief = Number.isFinite(context.promptTokens)
    ? ` input ${formatTokenCount(context.promptTokens)}`
    : "";
  const providerBrief = Number.isFinite(context.providerPromptTokens)
    ? ` provider ${formatTokenCount(context.providerPromptTokens)}`
    : "";
  const contextBrief = `ctx≈${formatTokenCount(context.livePromptTokens ?? context.promptTokens ?? context.messageTokens)}/${formatTokenCount(primaryTokenLimit(context))}${inputBrief}${providerBrief} tok c${context.compacted}`;
  const activityStatus = activity?.status ?? "idle";
  const cwdWidth = Math.min(44, Math.max(18, Math.floor(width * 0.35)));
  const executionMode = controllerControls ? "SuperAgent" : session.goal?.enabled ? "高性能 · Goal" : highPerformanceMode ? "高性能" : "快速";
  const controlText = controllerControls?.map((item) => item.label).join(" ") ?? "";
  let controlLeft = width - displayWidth(controlText);
  const targets = controllerControls?.map(({ label, ...action }) => {
    const left = controlLeft;
    const right = left + displayWidth(label) - 1;
    controlLeft = right + 2;
    return { row: 1, left, right, action };
  });
  const mark = controllerControls && width >= 80 ? "◆  " : "";
  const compact = controllerControls && width < 80;
  const brand = compact ? "SuperAgent" : mark + "Ant Code";
  const suffix = compact ? "" : " · " + executionMode;
  const identity = brand + suffix;
  const statusWidth = targets ? Math.max(0, width - displayWidth(controlText) - displayWidth(identity) - 3)
    : Math.max(12, width - cwdWidth - 15 - executionMode.length * 2);
  const model = controllerModel ?? "模型未确认";
  const statusText = controllerControls
    ? statusWidth > 4 ? `  ·  ${fitTerminalText(model, statusWidth - 5)}` : ""
    : truncateMiddle(` v${getAntCodeVersionSync()} - ${activityStatus} - ${session.model} - ${contextBrief} - ${gateway} - ${permissionModeLabel(session)} - ${session.networkMode} - ${detailModeLabel(detailMode)} - 事件=${activity?.eventCount ?? 0}`, statusWidth);
  return h(Box, { paddingX: 1, justifyContent: "space-between" },
    controllerTargetsRef && targets ? h(TrackSidebarTargets, { target: controllerTargetsRef, targets }) : null,
    h(Text, { wrap: controllerControls ? "truncate" : undefined },
      h(Text, { color: themeColor(theme, "identity", "cyan"), bold: true }, brand),
      h(Text, { bold: true }, suffix),
      h(Text, secondaryTextStyle(theme, Boolean(controllerControls)), statusText)
    ),
    controllerControls ? h(Box, { flexShrink: 0 }, h(Text, null,
      controllerControls.map(({ label, ...action }, index) => h(React.Fragment, { key: action.kind },
        index ? " " : null,
        h(Text, { color: themeColor(theme, action.kind === "controller-close" ? "danger" : "accent"),
          bold: action.kind === "controller-question", ...pointerStyle(action, theme, pointerFeedback) }, label)))))
      : h(Text, { dimColor: true }, truncateMiddle(cwd, cwdWidth))
  );
}

function SuperagentWelcome({ width, height, warning, returning, theme }: { width: number; height: number; warning?: string; returning?: boolean; theme: typeof DEFAULT_TUI_THEME }) {
  const [step, setStep] = React.useState(0);
  const expanded = width >= 40 && height >= 10;
  const accent = themeColor(theme, "accent", "yellow");
  const muted = themeColor(theme, "dim");
  React.useEffect(() => {
    if (!expanded) return;
    const timer = setInterval(() => setStep(value => (value + 1) % 20), 160);
    return () => clearInterval(timer);
  }, [expanded]);
  const distance = Math.abs(step - 10);
  const rail = Array.from({ length: 21 }, (_, i) => Math.abs(i - 10) === distance ? "●" : i === 10 ? "◆" : i % 5 ? "─" : "○").join("");
  return h(Box, { height: Math.max(1, height - 3), flexDirection: "column", justifyContent: "center", alignItems: "center" },
    expanded && height >= 14 && h(Box, { flexDirection: "column", marginBottom: 1 },
      h(Text, { color: accent }, "  ▀▄   ▄▀  "),
      h(Text, { color: accent }, " ▄███████▄ "),
      h(Text, { color: accent }, " ██ ▀ ▀ ██ "),
      h(Text, { color: accent }, "  ▀█████▀  ")),
    expanded && h(Text, { color: accent }, rail),
    h(Text, { bold: true, wrap: "truncate" }, width >= 28 ? "Ant Code  /  SuperAgent" : "SuperAgent"),
    expanded && h(Text, { dimColor: true }, " "),
    expanded && h(Text, { color: muted }, returning ? "欢迎回来" : "想让哪个项目先做什么？"),
    warning ? h(Text, { color: themeColor(theme, "warning"), wrap: "truncate" }, warning)
      : expanded && returning && h(Text, { color: muted }, "即将回到上次对话 · 输入即可跳过")
  );
}

export function LogPane({ welcomeBack, entries, width = 100, height, stream, pulse = 0, detailMode = "compact", thinkingVisible = false, scrollOffset = 0, transcriptAnchorId, streamScrollOffset = null, scrollbackMode = false, selectedEntryId = null, transcriptSelection = null, selectionSurfacesRef, pointerFeedback, theme = DEFAULT_TUI_THEME, superagent = false }: TuiViewProps) {
  const initialLayout = resolveLogPaneLayout({
    height,
    streamActive: Boolean(stream?.active),
    scrollbackMode
  });
  const liveRows = initialLayout.liveRows;
  const displayEntries = React.useMemo(() => transcriptEntriesWithThinkingVisibility(entries, thinkingVisible), [entries, thinkingVisible]);
  const viewportProbe = React.useMemo(() => transcriptViewport(displayEntries, initialLayout.viewportRows, width, scrollOffset, detailMode, transcriptAnchorId),
    [displayEntries, initialLayout.viewportRows, width, scrollOffset, detailMode, transcriptAnchorId]);
  const { displayRows, viewportRows } = resolveLogPaneLayout({
    height,
    streamActive: Boolean(stream?.active),
    scrollbackMode,
    transcriptTotalRows: viewportProbe.totalRows
  });
  const viewport = React.useMemo(() => displayRows === initialLayout.viewportRows ? viewportProbe
    : transcriptViewport(displayEntries, displayRows, width, scrollOffset, detailMode, transcriptAnchorId),
  [displayEntries, displayRows, initialLayout.viewportRows, viewportProbe, width, scrollOffset, detailMode, transcriptAnchorId]);
  const readingHistory = !transcriptAnchorId && viewport.offset > 0;
  const counter = viewport.totalRows === 0
    ? "0 行"
    : `${readingHistory ? "查看历史 " : ""}${viewport.firstRow}-${viewport.lastRow}/${viewport.totalRows}`;
  const history: TextSelectionSurface = { key: "history", left: 3, top: 4, width: width - 6, lines: viewport.lines };
  const liveStream = { ...stream ?? EMPTY_STREAM, thinkingVisible };
  const liveViewport = React.useMemo(() => streamingViewport({ ...stream ?? EMPTY_STREAM, thinkingVisible },
    Math.max(1, liveRows - 3), width, streamScrollOffset, detailMode), [stream, thinkingVisible, liveRows, width, streamScrollOffset, detailMode]);
  const historySelection = selectionForSurface(transcriptSelection, history);
  const historyLines = historySelection?.surface.lines ?? history.lines;
  const paddedLines = [
    ...historyLines,
    ...Array.from({ length: scrollbackMode ? 0 : Math.max(0, viewportRows - historyLines.length) }, () => line(""))
  ];
  const historyBar = scrollBarGeometry(viewport, paddedLines.length);
  if (historyBar && !scrollbackMode) history.scrollBar = { ...historyBar, x: width - 2, top: history.top };
  const live: TextSelectionSurface = {
    key: "stream", left: 5, top: history.top + (viewport.totalRows === 0 ? 1 : paddedLines.length) + 2,
    width: width - 8, lines: liveViewport.lines
  };
  const liveBar = scrollBarGeometry(liveViewport, liveViewport.lines.length);
  if (liveBar && !scrollbackMode) live.scrollBar = { ...liveBar, x: width - 2, top: live.top };
  const liveSelection = selectionForSurface(transcriptSelection, live);
  React.useLayoutEffect(() => {
    if (selectionSurfacesRef) {
      selectionSurfacesRef.current = stream?.active ? [history, live] : [history];
    }
  });
  return h(Box, {
    flexDirection: "column",
    width,
    // Keep the text origin at column 3, row 4 for selection and scrolling.
    ...(superagent ? { paddingX: 2, paddingY: 1 }
      : { borderStyle: "round" as const, borderColor: themeColor(theme, "border", "gray"), paddingX: 1 }),
    ...(scrollbackMode ? {} : { height })
  },
    h(Box, { justifyContent: "space-between" },
      h(Text, { color: themeColor(theme, "conversation", "white"), bold: superagent },
        superagent && h(Text, { color: themeColor(theme, "accent") }, "▌"),
        "会话"),
      !superagent || viewport.offset > 0 ? h(Text, secondaryTextStyle(theme, superagent), counter) : null
    ),
    superagent && !stream?.active && (!entries?.length || (entries.length === 1 && entries[0].kind === "gateway"))
      ? h(SuperagentWelcome, { theme, returning: welcomeBack, width, height: height ?? 10, warning: entries?.[0]?.body })
      : viewport.totalRows === 0
        ? superagent ? null : h(Text, secondaryTextStyle(theme, superagent), "暂无会话内容。输入 /help 或直接输入提示开始。")
      : h(Box, { flexDirection: "row", flexShrink: 0 },
        h(Box, { flexDirection: "column", width: Math.max(1, (width ?? 100) - 6), flexShrink: 1 },
          paddedLines.map((item, index) => {
            const selected = selectedEntryId && item.entryId === selectedEntryId && !historySelection;
            const offset = item.columnOffset ?? 0;
            const body = renderTranscriptLine(item, historySelection, index, theme, pointerFeedback);
            const textWidth = item.text ? displayWidth(item.text) : 1;
            const toggleStyle = item.sidebarAction?.kind === "transcript-toggle" ? pointerStyle(item.sidebarAction, theme, pointerFeedback) : {};
            const color = selected ? themeColor(theme, "selection", "cyan") : item.userBand
              ? themeColor(theme, "user", "white") : themedLineColor(theme, item.color);
            return h(Text, {
              key: `${viewport.firstRow}-${index}`,
              wrap: "truncate",
              ...(item.dim && !selected ? secondaryTextStyle(theme, superagent, color) : { color }),
              bold: item.bold,
              inverse: Boolean(selected && !offset),
              ...toggleStyle,
            }, item.userBand
              ? [" ".repeat(offset - 1), h(Text, { key: "user", inverse: Boolean(selected), backgroundColor: themeColor(theme, "userMessage") },
                " ", body, " ".repeat(Math.max(0, width - 6 - offset - textWidth)))]
              : [" ".repeat(offset), body]);
          })
        ),
        h(ScrollBar, { viewport, rows: paddedLines.length, theme })
      ),
    stream?.active ? h(LiveStreamEntry, {
      viewport: liveViewport,
      width,
      activityLine: streamActivityLine(liveStream, pulse),
      pulse,
      transcriptSelection: liveSelection,
      scrollbackMode,
      theme,
      pointerFeedback,
    }) : null
  );
}

function selectionForSurface(selection: TextSelection | null | undefined, surface: TextSelectionSurface) {
  const start = selection?.surface;
  return start && start.key === surface.key && start.width === surface.width && start.top === surface.top ? selection : null;
}

function renderSelectedText(text: string, selection: TextSelection | null | undefined, row: number, theme: TuiTheme) {
  const parts = selectionParts(text, selection, row);
  return parts?.[1] ? [parts[0], h(Text, { key: "selection", color: themeColor(theme, "selection", "cyan"), inverse: true }, parts[1]), parts[2]] : text || " ";
}

function renderTranscriptLine(item: TuiLine, selection: TextSelection | null | undefined, row: number, theme: TuiTheme, pointerFeedback?: TuiPointerFeedback) {
  if (!item.richActions) return renderSelectedText(item.text, selection, row, theme);
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const action of item.richActions) {
    const start = item.text.indexOf(action.label, cursor);
    parts.push(item.text.slice(cursor, start));
    parts.push(h(Text, { key: start, ...pointerStyle(richPointerAction(action, row), theme, pointerFeedback) }, action.label));
    cursor = start + action.label.length;
  }
  parts.push(item.text.slice(cursor));
  return parts;
}

function TrackSelectionSurface({ target, surface }: { target: React.RefObject<TextSelectionSurface[]>; surface: TextSelectionSurface }) {
  React.useLayoutEffect(() => {
    target.current = [surface];
  });
  return null;
}

export function resolveLogPaneLayout({ height, streamActive = false, scrollbackMode = false, transcriptTotalRows = 0 }: { height?: number; streamActive?: boolean; scrollbackMode?: boolean; transcriptTotalRows?: number } = {}) {
  const safeHeight = Math.max(1, Number(height) || 1);
  const liveRows = streamActive
    ? scrollbackMode
      ? Math.max(10, Math.min(120, safeHeight * 4))
      : Math.min(Math.max(5, Math.floor(safeHeight * 0.45)), Math.max(5, safeHeight - 5))
    : 0;
  const viewportRows = Math.max(1, safeHeight - 3 - (scrollbackMode ? 0 : liveRows));
  const totalRows = Math.max(0, Number(transcriptTotalRows) || 0);
  const displayRows = scrollbackMode
    ? Math.max(viewportRows, totalRows || viewportRows)
    : viewportRows;

  return {
    liveRows,
    viewportRows,
    displayRows,
    fixedHeight: !scrollbackMode
  };
}

export function transcriptScrollBar(viewport: { totalRows?: number; lastRow?: number; firstRow?: number } = {}, rows: number = 1) {
  const geometry = scrollBarGeometry(viewport, rows);
  return Array.from({ length: rows }, (_value, index) => {
    const active = Boolean(geometry && index >= geometry.thumbStart && index < geometry.thumbStart + geometry.thumbRows);
    return { char: active ? "█" : geometry ? "│" : " ", active };
  });
}

function ScrollBar({ viewport, rows, theme }: { viewport: Parameters<typeof transcriptScrollBar>[0]; rows: number; theme: TuiTheme }) {
  return h(Box, { flexDirection: "column", width: 1, marginLeft: 1, flexShrink: 0 },
    transcriptScrollBar(viewport, rows).map((item, index) => h(Text, {
      key: index,
      color: item.active ? themeColor(theme, "accent", "cyan") : themeColor(theme, "border", "gray"),
      dimColor: !item.active
    }, item.char)));
}

export function SidePanel({ view, session, activity, sidePanelOffset = 0, taskRecords, taskGroupRecords, workflowFilter = "incomplete", taskFilter = "active", visibleRows, width, height, selectedSideTaskId, sidebarTargetsRef, sidebarPageRef, sidebarLeft = 1, controllerSidebar, pointerFeedback, theme = DEFAULT_TUI_THEME }: TuiViewProps & { session: AgentSession }) {
  const body = controllerSidebar?.rows ?? (view === "workflow"
      ? workflowPanelLines(session, workflowFilter)
      : view === "tasks"
        ? taskPanelLines(taskRecords, taskFilter, taskGroupRecords)
        : statusPanelLines(session, activity));
  const filter = view === "workflow" ? normalizeWorkflowFilter(workflowFilter) : normalizeTaskFilter(taskFilter);
  const filters = controllerSidebar ? [] : view === "workflow" ? WORKFLOW_FILTERS : view === "tasks" ? TASK_FILTERS : [];
  const filterLabels = view === "workflow" ? WORKFLOW_FILTER_LABELS : TASK_FILTER_LABELS;
  const headerRows = filters.length ? 2 : 1;
  const pinned = controllerSidebar?.pinned ?? [];
  const viewportRows = Math.max(1, (Number(visibleRows) || 12) - headerRows - (controllerSidebar ? 1 : 0) - pinned.length);
  const viewport = sidePanelViewport(filters.length ? body.slice(1) : body, viewportRows, sidePanelOffset);
  const tabs = controllerSidebar
    ? controllerSidebar.tabs.map(({ value, label }) => ({ value, label: sideTabLabel(label, value === controllerSidebar.view), selected: value === controllerSidebar.view }))
    : SIDE_VIEWS.map((value) => ({ value, label: sideTabLabel(panelTitle(value), value === view), selected: value === view }));
  const subtabs = filters.map((value) => ({
    value, label: sideTabLabel((filterLabels as Record<string, string>)[value], value === filter), selected: value === filter,
  }));
  const tabAction = controllerSidebar ? "controller-tab" : "view";
  const subtabAction = view === "workflow" ? "workflow-filter" : "task-filter";
  const contentWidth = Math.max(1, (width ?? 32) - 4);
  const right = sidebarLeft + contentWidth - 1;
  const targets: SidebarTarget[] = [];
  const addTarget = (row: number, left: number, end: number, action: SidebarAction) => {
    if (left <= right) targets.push({ row, left, right: Math.min(right, end), action });
  };
  const addTabs = (items: Array<{ value: string; label: string }>, row: number, kind: SidebarAction["kind"]) => {
    let left = sidebarLeft;
    for (const { value, label } of items) {
      const cells = displayWidth(label);
      addTarget(row, left, left + cells - 1, { kind, value });
      left += cells + 1;
    }
  };
  addTabs(tabs, 3, tabAction);
  if (subtabs.length) addTabs(subtabs, 4, subtabAction);
  const footerLabels = [
    ...(viewport.offset > 0 ? [{ label: "[上页]", value: "-1" }] : []),
    ...(viewport.hiddenRows > 0 ? [{ label: "[下页]", value: "1" }] : [])
  ];
  const footerRow = 4 + headerRows - 1 + pinned.length + viewport.visible.length;
  addTabs(footerLabels, footerRow, "scroll");
  const bodyRows = [...pinned, ...viewport.visible].map((item, index) => {
    const action = item.taskId ? { kind: "task" as const, value: item.taskId } : item.sidebarAction;
    const selected = item.sidebarSelected === true
      || Boolean(item.taskId && item.taskId === selectedSideTaskId)
      || (action?.kind === "controller-child" && action.value === selectedSideTaskId);
    if (action) addTarget(4 + headerRows - 1 + index, sidebarLeft, right, action);
    if (controllerSidebar) {
      const { label: status, color: statusColor } = item.sidebarStatus ?? {};
      const titleWidth = Math.max(0, contentWidth - (status ? displayWidth(status) + 2 : 0));
      const label = fitTerminalText(item.text, titleWidth);
      const space = status || action ? " ".repeat(titleWidth - displayWidth(label) + (status ? 2 : 0)) : "";
      const color = selected || item.sidebarDivider ? themeColor(theme, "selection", "cyan") : themedLineColor(theme, item.color);
      return h(Text, { key: index, wrap: "truncate", bold: item.bold,
        ...(item.dim && !selected ? secondaryTextStyle(theme, true, color) : { color }),
        ...pointerStyle(action ?? null, theme, pointerFeedback, selected) }, label || " ", space,
      status ? h(Text, { ...secondaryTextStyle(theme, true, statusColor ? controllerStatusColor(theme, statusColor) : undefined),
        bold: statusColor === "warning" || statusColor === "danger" }, status) : null,
      item.sidebarDivider && titleWidth > displayWidth(label) + 1
        ? h(Text, { color: themeColor(theme, "border", "gray"), dimColor: true }, " " + "─".repeat(titleWidth - displayWidth(label) - 1)) : null);
    }
    return h(Text, { key: index, wrap: "truncate", dimColor: !selected && !action && item.dim,
      color: selected ? themeColor(theme, "selection", "cyan") : action ? themeColor(theme, "accent", "cyan") : item.color,
      ...pointerStyle(action ?? null, theme, pointerFeedback, selected) }, item.text || " ");
  });

  return h(Box, {
    flexDirection: "column",
    width,
    height,
    minHeight: Math.min(8, Math.max(1, Number(height) || 8)),
    flexShrink: 0,
    ...(controllerSidebar ? {
      borderStyle: "single" as const, borderLeft: sidebarLeft !== 3, borderRight: false,
      borderTop: false, borderBottom: false, borderColor: themeColor(theme, "pointerPressed", "gray"),
      paddingY: 1, paddingLeft: sidebarLeft === 3 ? 2 : 1, paddingRight: 2
    } : { borderStyle: "round" as const, borderColor: themedSideColor(theme, view), paddingX: 1 }),
    marginLeft: sidebarLeft === 3 && controllerSidebar ? 0 : 1
  },
    sidebarTargetsRef ? h(TrackSidebarTargets, { target: sidebarTargetsRef, targets, pageRef: sidebarPageRef,
      page: { rows: viewport.visible.length, maxOffset: viewport.maxOffset } }) : null,
    h(Text, { color: controllerSidebar ? themeColor(theme, "conversation", "white") : themedSideColor(theme, view), bold: true, wrap: "truncate" },
      ...renderPointerLabels(tabs.map((tab) => ({ ...tab, kind: tabAction })), theme, pointerFeedback, Boolean(controllerSidebar))),
    subtabs.length ? h(Text, { color: themedSideColor(theme, view), wrap: "truncate" },
      ...renderPointerLabels(subtabs.map((tab) => ({ ...tab, kind: subtabAction })), theme, pointerFeedback)) : null,
    ...bodyRows,
    footerLabels.length ? h(Text, { color: themeColor(theme, "accent", "cyan"), wrap: "truncate" },
      ...renderPointerLabels(footerLabels.map((label) => ({ ...label, kind: "scroll" })), theme, pointerFeedback)) : null
  );
}

function fitTerminalText(text: string, cells: number) {
  if (cells <= 0) return "";
  if (displayWidth(text) <= cells) return text;
  if (cells === 1) return "…";
  const firstRow = wrapDisplayLine(line(text), cells - 1)[0].text;
  return displayWidth(firstRow) < cells ? firstRow + "…" : "…";
}

function pointerStyle(action: SidebarAction | null, theme: TuiTheme, feedback?: TuiPointerFeedback, selected = false) {
  const hovered = action !== null && sameSidebarAction(action, feedback?.hovered ?? null);
  const pressed = action !== null && sameSidebarAction(action, feedback?.pressed ?? null);
  if (!hovered && !pressed && !selected) return {};
  const backgroundColor = pressed ? themeColor(theme, "pointerPressed")
    : selected ? themeColor(theme, "pointerSelected")
      : themeColor(theme, "pointerHover");
  return backgroundColor ? { backgroundColor } : { inverse: true };
}

function renderPointerLabels(items: Array<SidebarAction & { label: string; selected?: boolean }>, theme: TuiTheme, feedback?: TuiPointerFeedback, highlight = false) {
  return items.map(({ label, selected, ...action }, index) => h(React.Fragment, { key: index },
    index > 0 ? " " : null,
    h(Text, { ...(highlight ? { color: themeColor(theme, selected ? "accent" : "dim"), bold: selected } : {}),
      ...pointerStyle(action, theme, feedback, selected) }, label)
  ));
}

function TrackSidebarTargets({ target, targets, pageRef, page }: {
  target: React.RefObject<SidebarTarget[]>;
  targets: SidebarTarget[];
  pageRef?: TuiViewProps["sidebarPageRef"];
  page?: { rows: number; maxOffset: number };
}) {
  React.useLayoutEffect(() => {
    target.current = targets;
    if (pageRef && page) pageRef.current = page;
  });
  return null;
}

function sideTabLabel(label: string, active: boolean) {
  return active ? `[${label}]` : label;
}

export function sidePanelTabsText(activeView: string = "") {
  return SIDE_VIEWS.map((view) => view === activeView
    ? `[${panelTitle(view)}]`
    : panelTitle(view)).join(" ");
}

export function sidePanelViewport(lines: TuiLine[] | unknown = [], visibleRows: number = 12, offset: number = 0) {
  const all = Array.isArray(lines) ? lines : [];
  const rowBudget = Math.max(1, Number(visibleRows) || 12);
  const footerRows = all.length > rowBudget ? 1 : 0;
  const bodyRows = Math.max(1, rowBudget - footerRows);
  const maxOffset = Math.max(0, all.length - bodyRows);
  const safeOffset = Math.min(maxOffset, Math.max(0, Number(offset) || 0));
  const visible = all.slice(safeOffset, safeOffset + bodyRows);
  return {
    visible,
    hiddenRows: Math.max(0, all.length - safeOffset - visible.length),
    totalRows: all.length,
    offset: safeOffset,
    maxOffset,
    rowBudget
  };
}

export function CompactSideSummary({ session, activity }: TuiViewProps & { session: AgentSession }) {
  const context = summarizeContextWindow(session);
  const inputBrief = Number.isFinite(context.promptTokens)
    ? ` | 最近输入=${formatTokenCount(context.promptTokens)}`
    : "";
  const providerBrief = Number.isFinite(context.providerPromptTokens)
    ? ` | Provider=${formatProviderUsageBrief(context)}`
    : "";
  return h(Box, { paddingX: 1 },
    h(Text, { dimColor: true },
      `状态=${activity?.status ?? "idle"} | 模型上下文=${formatTokenCount(context.livePromptTokens ?? context.promptTokens ?? context.messageTokens)}/${formatTokenCount(primaryTokenLimit(context))} tokens（估算）${inputBrief}${providerBrief} 压缩=${context.compacted} | 轮次=${session.turnCount} | 工具=${activity?.toolCount ?? 0} | 审批=${activity?.approvalCount ?? 0}`)
  );
}

export function StartupSplash({ session, theme = DEFAULT_TUI_THEME }: TuiViewProps & { session: AgentSession }) {
  const lines = startupBannerLines(session);
  return h(Box, { flexDirection: "column", paddingX: 1, paddingY: 1, width: "100%" },
    ...lines.map((item: string, index: number) => h(Text, {
      key: index,
      color: index < 5 ? themeColor(theme, "identity", "cyan") : index === 6 ? themeColor(theme, "success", "green") : undefined,
      dimColor: index > 6,
      wrap: "wrap"
    }, item || " "))
  );
}

function LogEntry({ entry, theme = DEFAULT_TUI_THEME }: TuiViewProps & { entry: TuiEntry }) {
  if (entry.kind === "startup") {
    return h(StartupEntry, { entry, theme });
  }
  return h(TranscriptEntry, { entry, theme });
}

function StartupEntry({ entry, theme = DEFAULT_TUI_THEME }: TuiViewProps & { entry: TuiEntry }) {
  const body = visibleBodyLines(entry.body);
  return h(Box, { flexDirection: "column", marginBottom: 1, paddingY: 1 },
    ...body.map((item: string, index: number) => h(Text, {
      key: index,
      color: index < 5 ? themeColor(theme, "identity", "cyan") : index === 6 ? themeColor(theme, "success", "green") : undefined,
      dimColor: index > 6,
      wrap: "wrap"
    }, `  ${item}`))
  );
}

function ConversationEntry({ entry, theme = DEFAULT_TUI_THEME }: TuiViewProps & { entry: TuiEntry }) {
  const label = entry.kind === "user" ? "you" : "ant-code";
  const body = visibleBodyLines(entry.body);
  return h(Box, { flexDirection: "column", marginBottom: 1 },
    h(Text, { color: themedKindColor(theme, entry.kind ?? "") }, `${label}`),
    ...(body.length === 0
      ? [h(Text, { key: "empty", dimColor: true }, "  [empty]")]
      : body.map((item: string, index: number) => h(Text, { key: index, wrap: "wrap" }, `  ${item}`)))
  );
}

function LiveStreamEntry({ viewport, activityLine, pulse = 0, width = 100, scrollbackMode = false, transcriptSelection, pointerFeedback, theme = DEFAULT_TUI_THEME }: TuiViewProps & { viewport: ReturnType<typeof streamingViewport>; activityLine: TuiLine }) {
  const lines = transcriptSelection?.surface.lines ?? viewport.lines;
  const counter = viewport.totalRows === 0
    ? ""
    : `${viewport.firstRow}-${viewport.lastRow}/${viewport.totalRows}${viewport.offset > 0 ? ` +${viewport.offset}` : scrollbackMode ? " 回看" : " 实时"}`;
  return h(Box, { flexDirection: "column", marginBottom: 1 },
    h(Box, { justifyContent: "space-between" },
      h(Text, { color: themeColor(theme, "assistant", "green") }, "Ant Code"),
      h(Text, { dimColor: true }, counter)
    ),
    h(Text, { color: themedLineColor(theme, activityLine.color), wrap: "truncate" }, "  ", activityLine.text),
    h(Box, { flexDirection: "row", flexShrink: 0 },
      h(Box, { flexDirection: "column", width: width - 6 }, lines.map((item, index) => {
        const guide = item.entryKind === "guidance" || item.entryKind === "guidance-start";
        const row = item.entryKind === "guidance-start" && !transcriptSelection
          ? { ...item, text: spinnerFrame(pulse) + item.text.slice(1) }
          : item;
        return h(Text, {
          key: index,
          wrap: "truncate",
          color: guide ? themeColor(theme, "user", "white") : themedLineColor(theme, item.color),
          dimColor: item.dim,
          bold: item.bold
        }, "  ", renderTranscriptLine(row, transcriptSelection, index, theme, pointerFeedback));
      })),
      h(ScrollBar, { viewport, rows: lines.length, theme }))
  );
}

function TranscriptEntry({ entry, theme = DEFAULT_TUI_THEME }: TuiViewProps & { entry: TuiEntry }) {
  const lines = transcriptBlockLines(entry);
  return h(Box, { flexDirection: "column", marginBottom: 1 },
    ...lines.map((item, index) => h(Text, {
      key: index,
      wrap: "wrap",
      color: themedLineColor(theme, item.color),
      dimColor: item.dim,
      bold: item.bold
    }, index === 0 ? item.text : item.text))
  );
}

function OutputEntry({ entry, theme = DEFAULT_TUI_THEME }: TuiViewProps & { entry: TuiEntry }) {
  const body = visibleBodyLines(entry.body);
  return h(Box, { flexDirection: "column", marginBottom: 1 },
    h(Text, { color: themeColor(theme, "command", "cyan") }, entry.title ?? ""),
    ...body.map((item, index) => h(Text, {
      key: index,
      wrap: "wrap",
      dimColor: index > 8
    }, `  ${item}`))
  );
}

function MetaEntry({ entry, theme = DEFAULT_TUI_THEME }: TuiViewProps & { entry: TuiEntry }) {
  const summary = metaSummary(entry);
  const color = themedKindColor(theme, entry.kind ?? "");
  return h(Box, { marginBottom: 0 },
    h(Text, { color, dimColor: entry.kind !== "error" && entry.kind !== "approval" },
      `[${entry.at}] ${entry.kind}: ${summary}`)
  );
}

export function SlashPalette({ palette, index = 0, width, height, visibleRows, theme = DEFAULT_TUI_THEME }: TuiViewProps) {
  if (!palette || !Array.isArray(palette.commands) || palette.commands.length === 0) {
    return null;
  }
  const rowBudget = Math.max(5, Number(visibleRows ?? height) || 11);
  const itemBudget = Math.max(1, rowBudget - (palette.commands.length > rowBudget - 4 ? 5 : 4));
  const start = Math.min(Math.max(0, index - Math.max(0, itemBudget - 2)), Math.max(0, palette.commands.length - itemBudget));
  const visible = palette.commands.slice(start, start + itemBudget);
  return h(Box, { flexDirection: "column", width, height: rowBudget, flexShrink: 0, borderStyle: "round", borderColor: themeColor(theme, "command", "cyan"), paddingX: 1 },
    h(Box, { justifyContent: "space-between" },
      h(Text, { color: themeColor(theme, "command", "cyan"), bold: true, wrap: "truncate" }, `斜杠命令${palette.query ? `: ${palette.query}` : ""}`),
      h(EscapeAction, { theme, label: "Esc 关闭" })
    ),
    h(Text, { color: themeColor(theme, "warning", "yellow"), wrap: "truncate" },
      palette.commands[index]?.argument ? `↑/↓ 选择，Enter 填写${palette.commands[index].argument}` : "↑/↓ 选择，Enter 执行，继续输入可过滤命令。"),
    ...visible.map((command, itemIndex) => {
      const absoluteIndex = start + itemIndex;
      const focused = absoluteIndex === index;
      const marker = focused ? ">" : " ";
      const disabled = Boolean(command.disabledReason);
      return h(Text, {
        key: command.name,
        wrap: "truncate",
        color: focused ? themeColor(theme, "selection", "cyan") : disabled ? themeColor(theme, "warning", "yellow") : undefined,
        dimColor: !focused && disabled
      }, marker + " " + (command.usage ?? `/${command.name} - ${command.description}${disabled ? ` (${command.disabledReason})` : ""}`));
    }),
    palette.commands.length > visible.length && rowBudget > 5
      ? h(Text, { dimColor: true }, `  ${start + 1}-${start + visible.length} / ${palette.commands.length}`)
      : null
  );
}

export function FileMentionPalette({ state, candidates, index = 0, width, height, visibleRows, theme = DEFAULT_TUI_THEME }: TuiViewProps) {
  if (!state) {
    return null;
  }
  const list = candidates ?? [];
  const rowBudget = Math.max(5, Number(visibleRows ?? height) || 11);
  const itemBudget = Math.max(1, rowBudget - 4);
  const start = Math.min(Math.max(0, index - Math.max(0, itemBudget - 2)), Math.max(0, list.length - itemBudget));
  const visible = list.slice(start, start + itemBudget);
  return h(Box, { flexDirection: "column", width, height: rowBudget, flexShrink: 0, borderStyle: "round", borderColor: themeColor(theme, "file", "yellow"), paddingX: 1 },
    h(Text, { color: themeColor(theme, "file", "yellow"), wrap: "truncate" }, `文件${state.fragment ? `: ${state.fragment}` : ""}`),
    visible.length === 0
      ? h(Text, { dimColor: true }, "  暂无匹配的工作区文件。")
      : visible.map((candidate, itemIndex) => {
        const absoluteIndex = start + itemIndex;
        const focused = absoluteIndex === index;
        const marker = focused ? ">" : " ";
        const suffix = candidate.type === "directory" ? "/" : "";
        const label = candidate.label ?? candidate.type ?? "file";
        const match = candidate.recent ? " recent" : candidate.match && candidate.match !== "workspace" ? ` ${candidate.match}` : "";
        return h(Text, {
          key: candidate.path,
          wrap: "truncate",
          color: focused ? themeColor(theme, "selection", "yellow") : undefined,
          dimColor: candidate.type !== "file" && !focused
        }, `${marker} [${label}] ${candidate.path}${suffix}${match}`);
      }),
    h(Text, { dimColor: true }, "  已跳过 .git、node_modules、dist 和 .lab-agent")
  );
}

export function QueuedPromptLine({ queuedPrompts, theme = DEFAULT_TUI_THEME }: TuiViewProps) {
  const queued = queuedPrompts ?? [];
  if (queued.length === 0) {
    return null;
  }
  const first = queued[0];
  const text = typeof first === "string" ? first : first.prompt;
  return h(Box, { paddingX: 1 },
    h(Text, { color: themeColor(theme, "accent", "magenta") },
      `已排队 ${queued.length}：${truncate(text, 90)}${queued.length > 1 ? ` (+${queued.length - 1})` : ""}`)
  );
}

export function ModelPicker({ effortPicker, models, currentModel, currentModelProviderId, index = 0, width, height, visibleRows, theme = DEFAULT_TUI_THEME, superagent = false }: TuiViewProps) {
  const list = models ?? [];
  if (list.length === 0) {
    return null;
  }
  const rowBudget = Math.max(6, Number(visibleRows ?? height) || 12);
  const itemBudget = Math.max(1, rowBudget - 4);
  const start = Math.min(Math.max(0, index - Math.max(0, itemBudget - 2)), Math.max(0, list.length - itemBudget));
  const visible = list.slice(start, start + itemBudget);
  const channels = superagent && list.some(model => model.provider?.id !== list[0].provider?.id);
  const hint = channels ? "←→ 渠道  ↑↓ 模型  Enter 切换  Esc 关闭" : "Enter 切换 | Esc 关闭";
  return h(Box, { flexDirection: "column", width, height: rowBudget, flexShrink: 0, borderStyle: "round", borderColor: themeColor(theme, "model", "green"), paddingX: 1 },
    h(Box, { justifyContent: "space-between" },
      h(Text, { color: themeColor(theme, "model", "green"), wrap: "truncate" }, effortPicker ? "选择模型思考档位" : "选择模型"),
      h(Text, { ...secondaryTextStyle(theme, superagent), wrap: "truncate" }, hint)
    ),
    ...visible.map((model, itemIndex) => {
      const absoluteIndex = start + itemIndex;
      const focused = absoluteIndex === index;
      const active = model.id === currentModel && model.provider?.id === currentModelProviderId;
      const marker = focused ? ">" : active ? "*" : " ";
      const thinking = model.thinking ? " thinking" : "";
      const context = Number.isFinite(model.contextTokens) ? ` context=${formatTokenCount(model.contextTokens)}` : "";
      return h(Text, {
        key: JSON.stringify([model.provider?.id, model.id]),
        wrap: "truncate",
        ...(focused || active ? { color: themeColor(theme, focused ? "selection" : "identity", focused ? "green" : "cyan") }
          : secondaryTextStyle(theme, superagent))
      }, effortPicker ? marker + " " + model.id : `${marker} ${model.provider ? model.provider.label + " · " : ""}${model.id}${model.newlyAdded ? " · 新增" : ""}${thinking}${context} - ${model.description}`);
    }),
    !superagent && h(Text, { dimColor: true }, "  模型是本地网关别名；原始 thinking 默认隐藏，可用 /thinking 展开，随本地 transcript 保存。")
  );
}

export function CommandPanel({ panel, footerStatus, offset = 0, visibleRows = 12, width, height, theme = DEFAULT_TUI_THEME, selectionSurfacesRef, transcriptSelection, pointerFeedback, superagent = false }: TuiViewProps) {
  const { lines, visible, boundedOffset, firstRow, lastRow, totalRows, bodyWidth } = commandPanelViewport(panel, offset, visibleRows, width);
  if (!panel) {
    return null;
  }
  if (selectionSurfacesRef && isSelectableDetail(panel)) {
    const centered = Boolean(panel.dialog);
    const dialogWidth = compactDialogWidth(width);
    const dialogHeight = visible.length + 5;
    const panelWidth = centered ? dialogWidth : width;
    const panelHeight = centered ? dialogHeight : height;
    const marginLeft = centered ? Math.floor(((width ?? 100) - dialogWidth) / 2) : 0;
    const marginTop = centered ? Math.max(0, Math.floor(((height ?? 30) - dialogHeight) / 2)) : 0;
    const left = marginLeft + 3;
    const bodyTop = marginTop + (centered ? 3 : 4);
    const toolbarRow = centered ? bodyTop + visible.length : 3;
    const close = panel.controllerReader?.kind === "approval" ? "[稍后]"
      : panel.dialog === "confirm" && panel.actions?.length ? "[取消]" : "[返回]";
    const color = panel.dialog === "confirm" ? themeColor(theme, "warning", "yellow")
      : superagent ? themeColor(theme, "conversation", "white") : themedPanelKindColor(theme, panel.kind ?? "");
    const scrollBar = scrollBarGeometry({ firstRow, totalRows }, visible.length);
    const surface: TextSelectionSurface = {
      key: `detail:${panel.kind}:${panel.taskId ?? ""}`, left, top: bodyTop,
      width: bodyWidth, lines: visible,
      scrollBar: scrollBar ? { ...scrollBar, x: left + bodyWidth + 1, top: bodyTop } : undefined,
      closeControl: { row: toolbarRow, left, right: left + displayWidth(close) - 1 }
    };
    const selection = selectionForSurface(transcriptSelection, surface);
    const toolbar = h(Text, { color: themeColor(theme, "accent", "cyan"), wrap: "truncate" },
      ...renderPointerLabels([{ ...DETAIL_RETURN_ACTION, label: close }, ...(panel.actions ?? [])], theme, pointerFeedback));
    return h(Box, { flexDirection: "column", width: panelWidth, height: panelHeight, marginLeft, marginTop, flexShrink: 0,
      borderStyle: "round", borderColor: superagent ? themeColor(theme, "border", "gray") : color, paddingX: 1
    },
    h(TrackSelectionSurface, { target: selectionSurfacesRef, surface }),
    h(Text, { color, bold: true, wrap: "truncate" },
      panel.subtitle ? `${panel.title} · ${panel.subtitle}` : panel.title),
    centered ? null : toolbar,
    h(Box, { flexShrink: 0 },
      h(Box, { flexDirection: "column", width: bodyWidth, flexShrink: 0 },
        (selection?.surface.lines ?? visible).map((item, index) => {
          const color = themedLineColor(theme, item.color);
          return h(Text, { key: index, ...(item.dim ? secondaryTextStyle(theme, superagent, color) : { color }), bold: item.bold, wrap: "truncate" },
            item.sidebarAction
              ? h(Text, pointerStyle(item.sidebarAction, theme, pointerFeedback), item.text)
              : renderTranscriptLine(item, selection, index, theme, pointerFeedback));
        })),
      scrollBar ? h(ScrollBar, { viewport: { firstRow, totalRows }, rows: visible.length, theme }) : null),
    centered ? toolbar : null,
    h(Text, { ...secondaryTextStyle(theme, superagent, footerStatus && themeColor(theme, footerStatus)), wrap: "truncate" }, centered && lines.length === visible.length
      ? panel.footer || " "
      : `${firstRow}-${lastRow}/${totalRows}  ${panel.footer ?? ""}`));
  }
  const tabs = panel.tabs ?? [];
  const rowBudget = Number(height) || undefined;
  const escLabel = commandPanelEscLabel(panel.footer);
  const footerText = commandPanelFooterText(panel.footer);
  const titleText = panel.subtitle ? `${panel.title ?? "命令"} - ${panel.subtitle}` : panel.title ?? "命令";
  const bodyWrap: InkWrap = panel.wrap === "wrap" ? "wrap" : "truncate";
  return h(Box, {
    flexDirection: "column",
    width,
    height: rowBudget,
    flexShrink: 0,
    borderStyle: "round",
    borderColor: themedPanelKindColor(theme, panel.kind ?? ""),
    paddingX: 1
  },
    h(Box, { justifyContent: "space-between" },
      h(Text, { color: themedPanelKindColor(theme, panel.kind ?? ""), bold: true, wrap: "truncate" }, truncate(titleText, 92)),
      h(EscapeAction, { theme, label: escLabel })
    ),
    tabs.length > 0 ? h(Text, { ...secondaryTextStyle(theme, superagent), wrap: "truncate" },
      tabs.map((tab: unknown, index: number) => index === panel.tabIndex ? `[${tab}]` : ` ${tab} `).join("  ")
    ) : null,
    ...visible.map((item, index) => {
      const color = themedLineColor(theme, item.color);
      return h(Text, { key: `${boundedOffset}-${index}`, wrap: bodyWrap,
        ...(item.dim ? secondaryTextStyle(theme, superagent, color) : { color }), bold: item.bold }, item.text || " ");
    }),
    lines.length > visible.length ? h(Text, { ...secondaryTextStyle(theme, superagent), wrap: "truncate" },
      `  显示第 ${firstRow}-${lastRow} 行，共 ${totalRows} 行`
    ) : null,
    h(Box, { justifyContent: "space-between" },
      h(Text, { ...secondaryTextStyle(theme, superagent), wrap: "truncate" }, footerText || " "),
      h(EscapeAction, { theme, label: escLabel })
    )
  );
}

export function commandPanelViewport(panel: TuiCommandPanel | null | undefined, offset: number = 0, visibleRows: number = 12, width?: number) {
  const sourceLines = panel?.lines ?? [];
  const panelWidth = panel?.dialog ? compactDialogWidth(width) : width ?? 100;
  const bodyWidth = Math.max(2, panelWidth - (isSelectableDetail(panel) ? 6 : 4));
  const lines = sourceLines.flatMap((item) => {
    if (item.markdown) {
      return renderMarkdownBody(item.text, { ...item.markdown, width: bodyWidth, interactive: isSelectableDetail(panel) })
        .flatMap((row) => wrapDisplayLine(row, bodyWidth));
    }
    if (panel?.kind === "resume-chunk" || (isSelectableDetail(panel) && width)) {
      return wrapDisplayLine(item.noWrap ? { ...item, noWrap: false } : item, bodyWidth);
    }
    return [item];
  });
  const rowBudget = Math.max(4, Number(visibleRows) || 12);
  const maxOffset = Math.max(0, lines.length - rowBudget);
  const boundedOffset = Math.min(Math.max(0, Number(offset) || 0), maxOffset);
  const visible = lines.slice(boundedOffset, boundedOffset + rowBudget);
  return {
    lines,
    visible,
    bodyWidth,
    boundedOffset,
    maxOffset,
    totalRows: lines.length,
    firstRow: lines.length === 0 ? 0 : boundedOffset + 1,
    lastRow: boundedOffset + visible.length
  };
}

export function isSelectableDetail(panel: { kind?: string } | null | undefined) {
  return panel?.kind === "agent-live" || panel?.kind === "side-detail";
}

function compactDialogWidth(width = 100) {
  return Math.min(64, width - 4);
}

export function PromptBox({ mode = "input", busy, inputBuffer, inputCursor, inputVisibleStart, questionBuffer, questionCursor, questionVisibleStart, queuedPrompts, pendingApproval, pendingQuestion, pulse = 0, width, height, theme = DEFAULT_TUI_THEME, promptTargetsRef, promptTop = 1, pointerFeedback, superagent = false }: TuiViewProps) {
  const colorToken = promptColor(mode, busy);
  const color = superagent && mode === "input" && !busy ? themeColor(theme, "conversation", "white") : themedPromptColor(theme, colorToken);
  const borderColor = superagent && mode === "input" ? themeColor(theme, "accent", "cyan") : color;
  const showCursor = Math.floor(pulse / 2) % 2 === 0;
  const draftColumns = Math.max(8, Number(width) - 4);
  const maxPromptLines = Math.max(1, Number(height) - 2);
  const lines = promptLines(mode, busy, inputBuffer, questionBuffer, {
    queuedPrompts,
    pendingApproval,
    pendingQuestion,
    inputCursor,
    inputVisibleStart,
    questionCursor,
    questionVisibleStart,
    showCursor,
    draftColumns,
    maxPromptLines
  });
  const targets = lines.flatMap((item, index) => item.sidebarAction ? [{
    row: promptTop + 1 + index, left: 3,
    right: 2 + Math.min(draftColumns, item.sidebarAction.kind === "question-submit"
      ? displayWidth(item.sidebarAction.value) + 2 : displayWidth(item.text)),
    action: item.sidebarAction,
  }] : []);
  return h(Box, { flexDirection: "column", width, height, flexShrink: 0, borderStyle: "round", borderColor, paddingX: 1 },
    promptTargetsRef ? h(TrackSidebarTargets, { target: promptTargetsRef, targets }) : null,
    ...lines.map((item, index) => {
      const foreground = item.color ? themedLineColor(theme, item.color) : index === 0 ? color : undefined;
      return h(Text, { key: index, wrap: "truncate",
        ...(index > 0 && item.dim ? secondaryTextStyle(theme, superagent, foreground) : { color: foreground }),
        ...pointerStyle(item.sidebarAction ?? null, theme, pointerFeedback),
      }, item.segments ? renderSegments(item.segments, theme, color) : item.text,
      superagent && mode === "input" && !busy && !inputBuffer && index === 0 && (width ?? 0) >= 60
        ? h(Text, { color: themeColor(theme, "dim"), dimColor: true }, " 描述任务，或输入 / 查看命令") : null);
    })
  );
}

export function PermissionModal({ pendingApproval, focusedIndex = 0, width, height, theme = DEFAULT_TUI_THEME }: TuiViewProps) {
  if (!pendingApproval) {
    return null;
  }
  const lines = permissionModalLines(pendingApproval, focusedIndex);
  return h(Box, {
    flexDirection: "column",
    width,
    height,
    flexShrink: 0,
    borderStyle: "round",
    borderColor: themeColor(theme, "approval", "yellow"),
    paddingX: 1
  },
    ...lines.map((item, index) => h(Text, {
      key: index,
      wrap: "truncate",
      color: themedLineColor(theme, item.color),
      dimColor: item.dim
    }, item.text || " "))
  );
}

export function ExitConfirmNotice({ active, busy = false, theme = DEFAULT_TUI_THEME }: TuiViewProps) {
  if (!active) {
    return null;
  }
  const lines = exitConfirmLines({ busy });
  return h(Box, {
    flexDirection: "column",
    borderStyle: "round",
    borderColor: themeColor(theme, "danger", "red"),
    paddingX: 1
  },
    ...lines.map((item, index) => h(Text, {
      key: index,
      color: index === 0 ? themeColor(theme, "danger", "red") : undefined,
      dimColor: index > 0
    }, item))
  );
}

export function InterruptConfirmNotice({ active, theme = DEFAULT_TUI_THEME }: TuiViewProps) {
  if (!active) {
    return null;
  }
  const lines = interruptConfirmLines();
  return h(Box, {
    flexDirection: "column",
    borderStyle: "round",
    borderColor: themeColor(theme, "warning", "yellow"),
    paddingX: 1
  },
    ...lines.map((item, index) => h(Text, {
      key: index,
      color: index === 0 ? themeColor(theme, "warning", "yellow") : undefined,
      dimColor: index > 0
    }, item))
  );
}

export function FooterBar({ sideView, wide, detailMode = "compact", thinkingVisible = false, controllerFooter, footerRight, footerStatus, contextFraction, theme = DEFAULT_TUI_THEME }: TuiViewProps) {
  const used = contextFraction === undefined ? null : Math.round(Math.max(0, Math.min(1, contextFraction)) * 10);
  return h(Box, { paddingX: 1, height: 1, flexShrink: 0, justifyContent: "space-between" },
    h(Text, { ...secondaryTextStyle(theme, controllerFooter !== undefined), wrap: "truncate" },
      footerStatus && h(Text, { color: controllerStatusColor(theme, footerStatus) }, "● "),
      used !== null && h(Text, { color: themeColor(theme, "accent") }, "━".repeat(used),
        h(Text, { color: themeColor(theme, "pointerPressed", "gray") }, "─".repeat(10 - used)), "  "),
      controllerFooter ?? footerHintText({ sideView, wide, detailMode, thinkingVisible })),
    footerRight && h(Box, { flexShrink: 0, marginLeft: 1 },
      h(Text, { color: themeColor(theme, "dim") }, footerRight))
  );
}

export function PermissionFooter({ session, width = 100, theme = DEFAULT_TUI_THEME }: TuiViewProps & { session: AgentSession }) {
  const mode = session?.permissionMode ?? (session?.fullAccess ? "fullAccess" : session?.allowWrite || session?.allowCommand ? "workspace" : "plan");
  const color = permissionFooterColor(mode, theme);
  const readonlyLocked = session?.permissionReadonlyLocked || session?.readonly;
  const goalLine = formatTuiGoalFooter(session);
  const switchHint = goalLine ? "/goal exit" : "Shift+Tab 切换";
  const label = goalLine || `权限：${permissionModeLabel(session)}`;
  const detail = goalLine ? "" : readonlyLocked ? " / 只读锁定" : ` / ${permissionModeDescription(mode)}`;
  const safeWidth = Math.max(20, Number(width) || 100);
  const compact = safeWidth < 54;
  const renderedHint = compact ? (goalLine ? "/goal" : "S+Tab") : switchHint;
  const detailWidth = compact ? 0 : Math.max(0, safeWidth - label.length - renderedHint.length - 8);
  return h(Box, { paddingX: 1, height: 1, flexShrink: 0, justifyContent: "space-between" },
    h(Text, null,
      h(Text, { color: goalLine ? themeColor(theme, "danger", "red") : color, bold: true }, truncateSingleLine(label, Math.max(12, safeWidth - renderedHint.length - 6))),
      compact || !detail ? null : h(Text, { dimColor: true }, truncateSingleLine(detail, detailWidth))
    ),
    h(Text, { dimColor: true }, renderedHint)
  );
}

function truncateSingleLine(value: unknown, max: unknown) {
  const text = String(value ?? "");
  const width = Math.max(0, Number(max) || 0);
  if (width <= 0) {
    return "";
  }
  if (text.length <= width) {
    return text;
  }
  if (width <= 3) {
    return ".".repeat(width);
  }
  return `${text.slice(0, width - 3)}...`;
}

function permissionFooterColor(mode: string, theme: TuiTheme) {
  if (mode === "fullAccess") {
    return themeColor(theme, "danger", "red");
  }
  if (mode === "workspace") {
    return themeColor(theme, "warning", "yellow");
  }
  return themeColor(theme, "success", "green");
}

export function footerHintText({ sideView, wide, detailMode = "compact", thinkingVisible = false }: FooterHintOptions = EMPTY_FOOTER_HINT) {
  const sideHint = wide ? sideFooterHint(sideView) : "宽终端会显示侧边栏";
  const byId = keybindingMap();
  return `拖选复制 | ${sideHint} | ${byId.wheel.key}/PageUp/PageDown 滚动 | /logs 运行日志 | /guide 响应后引导，/guide 停止只中断 | /thinking=${thinkingVisible ? "显示" : "隐藏"} | ${byId.close.key} 两次/${byId.interrupt.key} 中断 | ${byId["permission-mode"].key} 权限 | ${byId["transcript-detail"].key}=${detailModeLabel(detailMode)} | ${byId.exit.key} 两次退出`;
}

function sideFooterHint(sideView: string = "") {
  const base = `侧栏：${panelTitle(sideView)}`;
  if (sideView === "status") {
    return `${base}，/context 或 /usage 查看完整用量`;
  }
  return base;
}

function keybindingMap() {
  return Object.fromEntries(listKeybindings().map((item) => [item.id, item]));
}

export function StartupConfirmDialog({ cwd = "", trusted = false, workspaceDiagnostic = null, theme = DEFAULT_TUI_THEME }: TuiViewProps) {
  const lines = startupConfirmLines(cwd, trusted, workspaceDiagnostic);
  return h(Box, {
    flexDirection: "column",
    borderStyle: "round",
    borderColor: themeColor(theme, "identity", "cyan"),
    paddingX: 2,
    paddingY: 1,
    width: "100%"
  },
    ...lines.map((item, index) => h(Text, {
      key: index,
      color: index === 0 ? themeColor(theme, "identity", "cyan") : undefined,
      dimColor: index > 0 && item.length === 0 ? true : undefined,
      wrap: "wrap"
    }, item || " "))
  );
}

export function TrustDialog({ cwd = "", status = "needed", theme = DEFAULT_TUI_THEME }: TuiViewProps) {
  const lines = trustDialogLines(cwd, status);
  return h(Box, {
    flexDirection: "column",
    borderStyle: "round",
    borderColor: status === "error" ? themeColor(theme, "danger", "red") : themeColor(theme, "warning", "yellow"),
    paddingX: 2,
    paddingY: 1,
    width: "100%"
  },
    ...lines.map((item, index) => h(Text, {
      key: index,
      color: index === 0 ? themeColor(theme, "warning", "yellow") : undefined,
      dimColor: index > 0 && item.length === 0 ? true : undefined,
      wrap: "wrap"
    }, item || " "))
  );
}

function statusPanelLines(session: AgentSession, activity: TuiActivity = EMPTY_ACTIVITY) {
  const context = summarizeContextWindow(session);
  const workflow: TuiWorkflow = session.workflow ?? EMPTY_WORKFLOW;
  const rows = [
    line("会话", true),
    line(`id: ${truncate(session.id, 18)}`),
    line(`轮次：${session.turnCount}`),
    line(`模型：${session.model}`),
    line(`网络：${session.networkMode}`),
    line(`敏感级别：${session.sensitivity}`),
    line(`权限：${permissionModeLabel(session)}`),
    line(permissionModeDescription(session.permissionMode ?? "plan"), true),
    line(""),
    line("上下文", true),
    line(`模型上下文：${formatTokenCount(context.livePromptTokens ?? context.promptTokens ?? context.messageTokens)}/${formatTokenCount(primaryTokenLimit(context))} tokens（本地估算）`),
    ...(Number.isFinite(context.promptTokens)
      ? [line(`最近模型输入：${formatTokenCount(context.promptTokens)}/${formatTokenCount(primaryTokenLimit(context))} tokens（本地估算）`, true)]
      : []),
    ...providerStatusLines(context).filter((item) => item !== null),
    line(`模型消息链：${formatTokenCount(context.messageTokens)} tokens`, true),
    ...(context.promptTokens
      ? [
          line(`拆分：消息 ${formatTokenCount(context.promptMessageTokens)} / 工具定义 ${formatTokenCount(context.promptToolSchemaTokens)} / 工具结果 ${formatTokenCount(context.promptToolResultTokens)}`, true)
        ]
      : []),
    line(`模型窗口：${context.modelMaxTokens ? `${formatTokenCount(context.modelMaxTokens)} tokens` : "未配置"}`),
    line(`本地压缩阈值：${formatTokenCount(context.maxTokens)} tokens`),
    line(`压缩：${context.compacted}`),
    line(`摘要：${formatTokenCount(context.summaryTokens)} tokens`),
    line(""),
    line("活动", true),
    line(`网关：${activity.gateway}`),
    line(`最近网关：${activity.lastGateway}`),
    line(`最近工具：${activity.lastTool}`),
    line(`流式字节：${activity.streamBytes ?? 0}`),
    line(`thinking 字节：${activity.thinkingBytes ?? 0}`),
    line(`工具：${activity.toolCount}`),
    line(`阻止：${activity.blockedTools}`),
    line(`失败：${activity.failedTools}`),
    line(`审批：${activity.approvalCount}`),
    line(""),
    line("工作流", true),
    line(`待办：${workflow.todos?.length ?? 0}`),
    line(`计划步骤：${workflow.plan?.steps?.length ?? 0}`),
    line(`改动：${workflow.changes?.length ?? 0}`),
    line(`验证：${workflow.validations?.length ?? 0}`),
    line("")
  ];
  let section = "";
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    if (["会话", "上下文", "活动", "工作流"].includes(row.text)) section = row.text;
    if (!row.text || !section) continue;
    if (!groups.has(section)) groups.set(section, []);
    groups.get(section)?.push(row.text);
    row.sidebarAction = { kind: "detail", value: section, title: section };
  }
  for (const row of rows) {
    if (row.sidebarAction) row.sidebarAction.text = groups.get(row.sidebarAction.value)?.join("\n");
  }
  return rows;
}

function workflowPanelLines(session: AgentSession, filter: string = "incomplete") {
  const workflow: TuiWorkflow = session.workflow ?? EMPTY_WORKFLOW;
  const todos = Array.isArray(workflow.todos) ? workflow.todos : [];
  const steps = Array.isArray(workflow.plan?.steps) ? workflow.plan.steps : [];
  const changes = Array.isArray(workflow.changes) ? workflow.changes : [];
  const validations = Array.isArray(workflow.validations) ? workflow.validations : [];
  const latestChanges = changes.slice(-5).reverse();
  const latestValidations = validations.slice(-5).reverse();
  const selectedFilter = normalizeWorkflowFilter(filter);
  const visibleTodos = filterWorkflowItems(todos, selectedFilter);
  const visibleSteps = filterWorkflowItems(steps, selectedFilter);
  return [
    line(sideSubtabsText(WORKFLOW_FILTERS, WORKFLOW_FILTER_LABELS, selectedFilter), true, "green"),
    line("待办", true),
    ...(visibleTodos.length === 0
      ? [line(selectedFilter === "all" ? "暂无待办。" : "此分类暂无待办。", true)]
      : visibleTodos.map((todo, index) => sidebarDetailLine(`${index + 1}. ${statusMark(todo.status ?? "")} ${truncate(workflowItemText(todo), 72)}`, "待办", todo))),
    line(""),
    line("计划", true),
    ...(workflow.plan?.explanation ? [sidebarDetailLine(truncate(workflow.plan.explanation, 82), "计划", { content: workflow.plan.explanation })] : []),
    ...(visibleSteps.length === 0
      ? [line(selectedFilter === "all" ? "暂无计划步骤。" : "此分类暂无计划步骤。", true)]
      : visibleSteps.map((step, index) => sidebarDetailLine(`${index + 1}. ${statusMark(step.status ?? "")} ${truncate(workflowItemText(step), 72)}`, "计划步骤", step))),
    line(""),
    line("改动", true),
    ...(latestChanges.length === 0
      ? [line("暂无文件改动记录。", true)]
      : latestChanges.map((change) => {
        const flags = [
          change.created ? "新建" : null,
          change.edited ? "编辑" : null,
          change.diffTruncated ? "diff截断" : null
        ].filter(Boolean).join(",");
        return sidebarDetailLine(`${flags || "改动"} ${truncate(change.path ?? "", 76)}`, "文件改动", change);
      })),
    line(""),
    line("验证", true),
    ...(latestValidations.length === 0
      ? [line("暂无验证记录。", true)]
      : latestValidations.map((validation) => sidebarDetailLine(`${validation.passed ? "[ok]" : "[fail]"} ${truncate(validation.command ?? validation.toolName ?? "", 76)}`, "验证记录", validation)))
  ];
}

function sidebarDetailLine(label: string, title: string, record: TuiWorkflowItem) {
  const text = JSON.stringify(record, null, 2);
  return line(label, false, undefined, { sidebarAction: { kind: "detail", value: record.id ?? text, title, text } });
}

function workflowItemText(item: TuiWorkflowItem) {
  return String(item?.content ?? item?.title ?? item?.text ?? "");
}

function sideSubtabsText(filters: readonly string[], labels: Record<string, string>, active: string) {
  return filters.map((filter) => filter === active
    ? `[${labels[filter] ?? filter}]`
    : labels[filter] ?? filter).join(" ");
}

function normalizeWorkflowFilter(value: string) {
  return (WORKFLOW_FILTERS as readonly string[]).includes(value) ? value : WORKFLOW_FILTERS[0];
}

function filterWorkflowItems(items: TuiWorkflowItem[] | unknown, filter: string): TuiWorkflowItem[] {
  const list: TuiWorkflowItem[] = Array.isArray(items) ? items : [];
  if (filter === "all") {
    return list;
  }
  if (filter === "completed") {
    return list.filter((item) => COMPLETED_WORKFLOW_STATUSES.has(normalizeWorkflowStatus(item?.status ?? "")));
  }
  return list.filter((item) => !COMPLETED_WORKFLOW_STATUSES.has(normalizeWorkflowStatus(item?.status ?? "")));
}

function normalizeWorkflowStatus(status: string) {
  const value = String(status ?? "pending").toLowerCase();
  if (value === "done" || value === "complete") {
    return "completed";
  }
  if (value === "doing" || value === "active") {
    return "in_progress";
  }
  if (value === "cancelled" || value === "canceled") {
    return "cancelled";
  }
  return value || "pending";
}

function statusMark(status: string) {
  if (status === "completed") {
    return "[✓]";
  }
  if (status === "in_progress") {
    return "[>]";
  }
  if (status === "cancelled") {
    return "[-]";
  }
  return "[ ]";
}

export function startupEntry(session: AgentSession) {
  return {
    kind: "startup",
    title: `Ant Code TUI v${getAntCodeVersionSync()}`,
    body: startupBannerLines(session).join("\n"),
    at: new Date().toLocaleTimeString()
  };
}

export function taskPanelLines(taskRecords: TuiTaskRecord[] | unknown = [], filter: string = "active", taskGroupRecords: TuiTaskGroupRecord[] | unknown = []) {
  const tasks = Array.isArray(taskRecords) ? taskRecords : [];
  const groups = Array.isArray(taskGroupRecords) ? taskGroupRecords : [];
  if (tasks.length === 0 && groups.length === 0) {
    return [
      line(sideSubtabsText(TASK_FILTERS, TASK_FILTER_LABELS, normalizeTaskFilter(filter)), true, "cyan"),
      line("本会话暂无子智能体任务。", true),
      line("模型调用 agent_run 或运行 /agents run 后会显示在这里。"),
      line("工作区历史任务可用 /agents tasks 查看。", true)
    ];
  }
  const selectedFilter = normalizeTaskFilter(filter);
  const visibleTasks = sortTasksForPanel(filterTasks(tasks, selectedFilter));
  const tree = buildTaskTree(visibleTasks) as TuiTaskRecord[];
  const rows = [
    line(sideSubtabsText(TASK_FILTERS, TASK_FILTER_LABELS, selectedFilter), true, "cyan"),
    line(`本会话任务：${visibleTasks.length}/${tasks.length}`, true)
  ];
  const visibleGroups = filterGroups(groups, selectedFilter);
  if (visibleGroups.length > 0) {
    rows.push(line(""));
    rows.push(line(`任务组：${visibleGroups.length}/${groups.length}`, true, "cyan"));
    for (const group of visibleGroups) {
      pushTaskGroupPanelNode(rows, group);
    }
    rows.push(line(""));
  }
  if (visibleTasks.length === 0) {
    rows.push(line("此分类暂无子智能体任务。", true));
  }
  for (const root of tree) {
    pushTaskPanelNode(rows, root, 0);
  }
  return rows;
}

function pushTaskGroupPanelNode(rows: TuiLine[], group: TuiTaskGroupRecord) {
  const status = taskStatusMark(group.status ?? "");
  const wake = group.wakePromptQueuedAt ? "已唤醒" : group.wakeParent ? "自动唤醒" : "仅记录";
  const meta = group.id ? { sidebarAction: { kind: "group" as const, value: group.id } } : undefined;
  rows.push(line(`${status} 组 ${truncate(group.id ?? "", 28)} ${wake}`, false, undefined, meta));
  const progress = group.latestProgress || group.summary || `${group.taskIds?.length ?? 0} 个子任务`;
  rows.push(line(`  ${truncate(progress, 64)}`, true, undefined, meta));
}

function pushTaskPanelNode(rows: TuiLine[], task: TuiTaskRecord, depth: number) {
  const start = rows.length;
  const indent = "  ".repeat(depth);
  const title = task.title || task.profile;
  const status = taskStatusMark(task.status ?? "");
  rows.push(line(`${indent}${status} ${truncate(title ?? "", Math.max(32, 72 - depth * 2))}`));
  const route = [task.profile, task.purpose, task.difficulty, task.risk].filter(Boolean).join("/");
  rows.push(line(`${indent}  ${truncate(route || task.profile || "", 34)} ${truncate(task.id ?? "", 24)}`, true));
  if (task.model || task.modelTier || task.budget) {
    const model = task.modelTier ? `${task.modelTier}:${task.model ?? "model"}` : task.model;
    const budget = task.budget
      ? ` r${Number.isFinite(task.budget.maxRounds) ? task.budget.maxRounds : "∞"}`
      : "";
    rows.push(line(`${indent}  ${truncate(`${model ?? ""}${budget}`, Math.max(34, 72 - depth * 2))}`, true));
  }
  if (task.budgetProgress || task.toolCalls?.length) {
    const toolProgress = task.budgetProgress?.toolCalls ?? task.toolCalls?.length ?? 0;
    const bytes = task.budgetProgress?.outputBytes;
    rows.push(line(`${indent}  工具 ${toolProgress}${Number.isFinite(bytes) ? ` 输出 ${bytes}B` : ""}`, true));
    pushTaskTokenPanelRows(rows, task.budgetProgress, indent);
    const latestTool = latestTaskTool(task);
    if (latestTool) {
      rows.push(line(`${indent}  最近工具：${truncate(latestTool, Math.max(28, 64 - depth * 2))}`, true));
    }
  }
  if (task.status === "partial" && task.budgetExceeded && typeof task.budgetExceeded === "object") {
    rows.push(line(`${indent}  阶段暂停：${truncate(task.budgetExceeded.kind ?? "budget", 26)}`, true));
  }
  if (task.latestProgress) {
    rows.push(line(`${indent}  ${truncate(task.latestProgress, Math.max(34, 72 - depth * 2))}`, true));
  } else if (task.prompt) {
    rows.push(line(`${indent}  ${truncate(task.prompt, Math.max(34, 72 - depth * 2))}`, true));
  }
  if (task.id) {
    for (const row of rows.slice(start)) {
      row.taskId = task.id;
    }
  }
  for (const child of task.children ?? []) {
    pushTaskPanelNode(rows, child, depth + 1);
  }
}

function pushTaskTokenPanelRows(rows: TuiLine[], progress: TuiTaskBudgetProgress | undefined = {}, indent: string = "") {
  if (!progress || typeof progress !== "object") {
    return;
  }
  const tokens = progress.promptTokens;
  const maxTokens = progress.maxTokens;
  if (Number.isFinite(tokens)) {
    rows.push(line(`${indent}  模型输入（估算）`, true));
    rows.push(line(`${indent}    输入：${formatTokenCount(tokens)}${Number.isFinite(maxTokens) ? `/${formatTokenCount(maxTokens)}` : ""} tokens`, true));
    if (Number.isFinite(progress.promptRound)) {
      rows.push(line(`${indent}    轮次：${progress.promptRound}`, true));
    }
  }
  for (const item of taskProviderUsageLines(progress, indent)) {
    if (item) {
      rows.push(item);
    }
  }
}

function taskProviderUsageLines(progress: TuiTaskBudgetProgress | undefined = {}, indent: string = "") {
  if (!progress || typeof progress !== "object") {
    return [];
  }
  const hasProviderUsage = Number.isFinite(progress.providerPromptTokens) ||
    Number.isFinite(progress.providerCachedPromptTokens) ||
    Number.isFinite(progress.providerCompletionTokens) ||
    Number.isFinite(progress.providerTotalTokens);
  if (!hasProviderUsage) {
    return [];
  }
  return [
    line(`${indent}  Provider 实报`, true, "green"),
    Number.isFinite(progress.providerPromptTokens)
      ? line(`${indent}    输入：${formatTokenCount(progress.providerPromptTokens)} tokens`, true, "green")
      : null,
    Number.isFinite(progress.providerCachedPromptTokens)
      ? line(`${indent}    缓存命中：${formatCachedPromptUsage(progress.providerCachedPromptTokens, progress.providerPromptTokens)}`, true, "green")
      : null,
    Number.isFinite(progress.providerCompletionTokens)
      ? line(`${indent}    输出：${formatTokenCount(progress.providerCompletionTokens)} tokens`, true, "green")
      : null,
    Number.isFinite(progress.providerTotalTokens)
      ? line(`${indent}    合计：${formatTokenCount(progress.providerTotalTokens)} tokens`, true, "green")
      : null
  ].filter(Boolean);
}

function latestTaskTool(task: TuiTaskRecord) {
  const calls = Array.isArray(task.toolCalls) ? task.toolCalls : [];
  const latest = calls[calls.length - 1];
  if (!latest) {
    return "";
  }
  const state = latest.ok ? "完成" : latest.blocked ? "被阻止" : latest.errorCode ? `失败 ${latest.errorCode}` : "运行过";
  return `${latest.name} ${state}`;
}

function normalizeTaskFilter(value: string) {
  return (TASK_FILTERS as readonly string[]).includes(value) ? value : TASK_FILTERS[0];
}

function filterTasks(tasks: TuiTaskRecord[] | unknown, filter: string): TuiTaskRecord[] {
  const list: TuiTaskRecord[] = Array.isArray(tasks) ? tasks : [];
  if (filter === "all") {
    return list;
  }
  if (filter === "completed") {
    return list.filter((task) => COMPLETED_TASK_STATUSES.has(normalizeTaskStatus(task?.status ?? "")));
  }
  if (filter === "issues") {
    return list.filter((task) => isIssueTask(task));
  }
  return list.filter((task) => ACTIVE_TASK_STATUSES.has(normalizeTaskStatus(task?.status ?? "")));
}

function filterGroups(groups: TuiTaskGroupRecord[] | unknown, filter: string): TuiTaskGroupRecord[] {
  const list: TuiTaskGroupRecord[] = Array.isArray(groups) ? groups : [];
  if (filter === "all") {
    return list;
  }
  if (filter === "completed") {
    return list.filter((group) => COMPLETED_TASK_STATUSES.has(normalizeTaskStatus(group?.status ?? "")));
  }
  if (filter === "issues") {
    return list.filter((group) => ISSUE_TASK_STATUSES.has(normalizeTaskStatus(group?.status ?? "")));
  }
  return list.filter((group) => ACTIVE_TASK_STATUSES.has(normalizeTaskStatus(group?.status ?? "")));
}

function sortTasksForPanel(tasks: TuiTaskRecord[]) {
  return [...tasks].sort((left, right) => {
    const status = taskStatusPriority(left) - taskStatusPriority(right);
    if (status !== 0) {
      return status;
    }
    return String(right.updatedAt ?? right.finishedAt ?? right.startedAt ?? right.createdAt ?? "")
      .localeCompare(String(left.updatedAt ?? left.finishedAt ?? left.startedAt ?? left.createdAt ?? ""));
  });
}

function taskStatusPriority(task: TuiTaskRecord) {
  const status = normalizeTaskStatus(task?.status ?? "");
  if (ACTIVE_TASK_STATUSES.has(status)) {
    return 0;
  }
  if (isIssueTask(task)) {
    return 1;
  }
  if (status === "completed") {
    return 2;
  }
  if (status === "cancelled") {
    return 3;
  }
  return 4;
}

function isIssueTask(task: TuiTaskRecord) {
  const status = normalizeTaskStatus(task?.status ?? "");
  return ISSUE_TASK_STATUSES.has(status) || (status === "partial" && Boolean(task?.budgetExceeded));
}

function normalizeTaskStatus(status: string) {
  return String(status ?? "queued").toLowerCase();
}

function taskStatusMark(status: string) {
  if (status === "completed") {
    return "[✓]";
  }
  if (status === "partial") {
    return "[..]";
  }
  if (status === "running") {
    return "[>]";
  }
  if (status === "failed") {
    return "[!]";
  }
  if (status === "blocked") {
    return "[?]";
  }
  if (status === "cancelled" || status === "interrupted") {
    return "[-]";
  }
  return "[ ]";
}

function visibleBodyLines(value: unknown) {
  return String(value ?? "").split(/\r?\n/).filter((item) => item.length > 0);
}

function metaSummary(entry: TuiEntry) {
  const body = splitLines(entry.body);
  const firstBodyLine = body[0] ? ` - ${body[0]}` : "";
  if (entry.kind === "gateway" || entry.kind === "turn" || entry.kind === "tool" || entry.kind === "tools") {
    return truncate(`${entry.title ?? ""}${firstBodyLine}`, 110);
  }
  if (entry.kind === "system") {
    return truncate(entry.title ?? "", 90);
  }
  return truncate(`${entry.title ?? ""}${firstBodyLine}`, 120);
}

function renderSegments(segments: TuiComposerSegment[], theme: TuiTheme, promptLineColor: string | undefined) {
  return segments.map((segment, index) => {
    if (segment.cursor) {
      return h(Text, {
        key: index,
        color: segment.hidden ? undefined : themeColor(theme, "cursor", promptLineColor),
        inverse: !segment.hidden
      }, segment.text);
    }
    return h(Text, {
      key: index,
      color: promptLineColor
    }, segment.text);
  });
}

function themedSideColor(theme: TuiTheme, view: string | undefined) {
  if (view === "tasks") {
    return themeColor(theme, "tool", "cyan");
  }
  return themeColor(theme, "status", "green");
}

function themedPanelKindColor(theme: TuiTheme, kind: string) {
  if (kind === "logs") {
    return themeColor(theme, "inspector", "magenta");
  }
  if (kind === "permissions" || kind === "compact" || kind === "context") {
    return themeColor(theme, "warning", "yellow");
  }
  if (kind === "usage" || kind === "cost" || kind === "status") {
    return themeColor(theme, "status", "green");
  }
  if (kind === "gateway") {
    return themeColor(theme, "gateway", "magenta");
  }
  if (kind === "model") {
    return themeColor(theme, "model", "green");
  }
  return themeColor(theme, "command", "cyan");
}

function themedPromptColor(theme: TuiTheme, colorToken: string | undefined) {
  if (colorToken === "yellow") {
    return themeColor(theme, "warning", "yellow");
  }
  if (colorToken === "cyan") {
    return themeColor(theme, "identity", "cyan");
  }
  if (colorToken === "magenta") {
    return themeColor(theme, "accent", "magenta");
  }
  if (colorToken === "green") {
    return themeColor(theme, "success", "green");
  }
  return colorToken;
}

function themedKindColor(theme: TuiTheme, kind: string) {
  if (kind === "error") {
    return themeColor(theme, "danger", "red");
  }
  if (kind === "approval") {
    return themeColor(theme, "approval", "yellow");
  }
  if (kind === "assistant") {
    return themeColor(theme, "assistant", "green");
  }
  if (kind === "user") {
    return themeColor(theme, "user", "cyan");
  }
  if (kind === "tool" || kind === "tools") {
    return themeColor(theme, "tool", "cyan");
  }
  if (kind === "gateway") {
    return themeColor(theme, "gateway", "magenta");
  }
  return colorForKind(kind);
}

function controllerStatusColor(theme: TuiTheme, tone: string) {
  if (tone === "running") return themeColor(theme, "running", "#78d88b");
  if (tone === "success" && theme.name === "gold-black") return "#78d88b";
  return themeColor(theme, tone);
}

function themedLineColor(theme: TuiTheme, color: string | undefined) {
  if (color === "cyan") {
    return themeColor(theme, "identity", "cyan");
  }
  if (color === "green") {
    return themeColor(theme, "success", "green");
  }
  if (color === "yellow") {
    return themeColor(theme, "warning", "yellow");
  }
  if (color === "red") {
    return themeColor(theme, "danger", "red");
  }
  if (color === "magenta") {
    return themeColor(theme, "accent", "magenta");
  }
  if (color === "white") {
    return themeColor(theme, "text", "white");
  }
  if (color === "code") {
    return themeColor(theme, "code", "#cbd5e1");
  }
  return color;
}

function secondaryTextStyle(theme: TuiTheme, superagent: boolean, color?: string) {
  return superagent ? { color: color ?? themeColor(theme, "dim") } : { color, dimColor: true };
}

function EscapeAction({ theme = DEFAULT_TUI_THEME, label = "Esc 关闭" }: TuiViewProps) {
  return h(Text, {
    color: themeColor(theme, "warning", "yellow"),
    bold: true,
    inverse: true,
    wrap: "truncate"
  }, ` ${label} `);
}

function commandPanelEscLabel(footer: unknown) {
  return /Esc\s*取消/i.test(String(footer ?? "")) ? "Esc 取消" : "Esc 关闭";
}

function commandPanelFooterText(footer: unknown) {
  return String(footer ?? "")
    .replace(/(^|\s*\|\s*)Esc\s*(?:关闭|取消)(?=\s*\||$)/gi, "$1")
    .replace(/\s*\|\s*\|/g, " | ")
    .replace(/^\s*\|\s*|\s*\|\s*$/g, "")
    .trim();
}

function formatTokenCount(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return "?";
  }
  if (number >= 1000000) {
    return `${Math.round(number / 100000) / 10}M`;
  }
  if (number >= 1000) {
    return `${Math.round(number / 100) / 10}k`;
  }
  return String(number);
}

function providerStatusLines(context: ContextWindowSummary) {
  if (!Number.isFinite(context.providerPromptTokens) &&
      !Number.isFinite(context.providerCompletionTokens) &&
      !Number.isFinite(context.providerTotalTokens)) {
    return [];
  }
  const lines = [
    line("Provider 实报", true, "green"),
    Number.isFinite(context.providerPromptTokens)
      ? line(`输入：${formatTokenCount(context.providerPromptTokens)} tokens`, false, "green")
      : null,
    Number.isFinite(context.providerCachedPromptTokens)
      ? line(`缓存命中：${formatCachedPromptUsage(context.providerCachedPromptTokens, context.providerPromptTokens)}`, false, "green")
      : null,
    Number.isFinite(context.providerCompletionTokens)
      ? line(`输出：${formatTokenCount(context.providerCompletionTokens)} tokens`, false, "green")
      : null,
    Number.isFinite(context.providerTotalTokens)
      ? line(`合计：${formatTokenCount(context.providerTotalTokens)} tokens`, false, "green")
      : null
  ].filter(Boolean);
  if (Number.isFinite(context.providerPromptTokensTotal) &&
      context.providerPromptTokensTotal !== context.providerPromptTokens) {
    lines.push(line(`累计输入：${formatTokenCount(context.providerPromptTokensTotal)} tokens`, true, "green"));
  }
  if (Number.isFinite(context.providerUsageReports) && (context.providerUsageReports ?? 0) > 1) {
    lines.push(line(`报告次数：${context.providerUsageReports}`, true, "green"));
  }
  lines.push(line("完整：/context 或 /usage", true));
  return lines;
}

function formatProviderUsageBrief(context: ContextWindowSummary) {
  const parts = [
    Number.isFinite(context.providerPromptTokens) ? `输入 ${formatTokenCount(context.providerPromptTokens)}` : null,
    Number.isFinite(context.providerCachedPromptTokens) ? `缓存 ${formatTokenCount(context.providerCachedPromptTokens)}` : null,
    Number.isFinite(context.providerCompletionTokens) ? `输出 ${formatTokenCount(context.providerCompletionTokens)}` : null,
    Number.isFinite(context.providerTotalTokens) ? `合计 ${formatTokenCount(context.providerTotalTokens)}` : null
  ].filter(Boolean);
  return parts.length > 0 ? `${parts.join(" / ")} tokens` : "未报告 token 细分";
}

function formatCachedPromptUsage(cachedTokens: number | null | undefined, promptTokens: number | null | undefined) {
  const cached = formatTokenCount(cachedTokens);
  if (!Number.isFinite(promptTokens) || (promptTokens ?? 0) <= 0) {
    return `${cached} tokens`;
  }
  const percent = Math.round((Number(cachedTokens) / Number(promptTokens)) * 100);
  return `${cached}/${formatTokenCount(promptTokens)} tokens (${percent}%)`;
}

function primaryTokenLimit(context: ContextWindowSummary) {
  return context.modelMaxTokens ?? context.maxTokens;
}
