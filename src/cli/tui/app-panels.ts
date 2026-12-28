import { execFile, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { appendFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process, { stdin as input, stdout as output } from "node:process";
import { stripVTControlCharacters } from "node:util";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, render, useApp, useInput, useStdin, useStdout } from "ink";
import { parseSlashCommand } from "../../commands/parser.ts";
import { cancelBackgroundAgentTasks, listBackgroundAgentTasks } from "../../agents/background-registry.ts";
import { createAgentTaskGroupStore } from "../../agents/task-group-store.ts";
import { createAgentTaskStore } from "../../agents/task-store.ts";
import { readLiveAgentOutput, subscribeLiveAgentOutput } from "../../agents/live-output.ts";
import { runSubagent } from "../../agents/runner.ts";
import { runSlashCommand } from "../../commands/runtime.ts";
import { clearSessionContext, compactSessionContextWithModel, summarizeContextWindow } from "../../core/context-window.ts";
import { createInitialEventState, reduceAntEvent } from "../../core/event-reducer.ts";
import { redactText } from "../../core/events.ts";
import { createSession, runSessionTurn, type AgentSession, type SessionMessage } from "../../core/session.ts";
import type { SubagentResult } from "../../agents/runner.ts";
import type { TuiLine } from "./format.ts";
import type { SidebarAction } from "./format.ts";
import { persistTuiPermissionCycle } from "./permission-cycle.ts";
import { createLabModelGateway } from "../../model-gateway/client.ts";
import { listConfiguredModels, type LabModel } from "../../model-gateway/models.ts";
import { appendThinkingPreview, limitThinkingPreview } from "../../model-gateway/thinking-budget.ts";
import { resolveWorkspaceTrust, trustWorkspace } from "../../permissions/workspace-trust.ts";
import { createSessionStore } from "../../storage/session-store.ts";
import { getAntCodeVersion } from "../../version.ts";
import {
  clampDraftCursor,
  createDraft,
  type InputDraft,
  cursorToEnd,
  deleteBackward,
  deleteForward,
  deleteToEnd,
  deleteToStart,
  deleteWordBackward,
  deleteWordForward,
  displayWidth,
  insertText,
  moveCursor,
  moveCursorLineBoundary,
  moveCursorVertical,
  stabilizeDraftViewport
} from "./input-editor.ts";
import {
  CompactSideSummary,
  CommandPanel,
  ExitConfirmNotice,
  FileMentionPalette,
  FooterBar,
  InterruptConfirmNotice,
  LogPane,
  ModelPicker,
  PermissionFooter,
  PermissionModal,
  PromptBox,
  QueuedPromptLine,
  resolveLogPaneLayout,
  SidePanel,
  SlashPalette,
  StartupConfirmDialog,
  StartupSplash,
  StatusBar,
  TrustDialog,
  commandPanelViewport,
  startupEntry
} from "./components.ts";
import {
  APPROVAL_CHOICES,
  applyPermissionMode,
  approvalKeyFor,
  detailModeLabel,
  initialPermissionMode,
  nextDetailMode,
  nextPermissionMode,
  nextSideView,
  normalizeQuestionPrompt,
  permissionModeDescription,
  permissionModeLabel,
  promptLines,
  streamingViewport,
  summarizeInput,
  transcriptEntriesWithThinkingVisibility,
  transcriptViewport
} from "./format.ts";
import {
  INSPECTOR_FILTERS,
  INSPECTOR_OUTPUT_COMMANDS,
  MAX_INSPECTOR_ITEMS,
  initialInspector,
  inspectorCategoryForCommand,
  makeInspector,
  resolveInspectorIndex
} from "./inspector.ts";
import {
  hasMouseSequence,
  rawDraftEditOperations,
  rawScrollEvents,
  rawShiftTabPresses,
  resolveCtrlCExit,
  resolveEscInterrupt,
  shouldUseScrollbackMode,
  topPopover
} from "./interaction.ts";
import { contains, resolveScrollTarget, resolveTuiFrame } from "./layout.ts";
import {
  createCompactPanel,
  createContextPanel,
  createAgentTaskLivePanel,
  createClearConfirmPanel,
  formatAgentTaskExcerptBody,
  formatMessageBodyForDisplayClipboard,
  createHelpPanel,
  createLogsPanel,
  createMessageActionsPanel,
  createPermissionsPanel,
  createQueuePanel,
  createResumeChunkPanel,
  createResumeHelpPanel,
  createResumePanel,
  createSessionsPanel,
  createStatusPanel,
  createTextOutputPanel,
  createUndoRedoPanel,
  createUsagePanel
} from "./command-panels.ts";
import {
  fileMentionState,
  insertFileMention,
  listFileMentionCandidates,
  movePaletteIndex,
  slashPaletteState
} from "./palettes.ts";
import { resolveTheme } from "./theme.ts";
import { createScrollableRegion } from "./scroll-region.ts";
import {
  boundedIndex,
  buildGuidePrompt,
  createCoalescedAsyncRunner,
  isImmediateTuiCommand,
  isStopGuidance,
  prependQueuedPrompt,
  promoteQueuedPrompt,
  rememberRecentFile,
  removeQueuedPrompt,
  resolveTuiExitAction,
  takeQueuedPrompt
} from "./workflows.ts";
import {
  HIGH_FREQUENCY_ANT_EVENTS,
  MAX_ENTRIES,
  MESSAGE_ACTIONS,
  STREAM_FLUSH_INTERVAL_MS,
  TASK_FILTERS,
  TASK_FILTER_LABELS,
  WORKFLOW_FILTERS,
  WORKFLOW_FILTER_LABELS,
  type AntEventState,
  type FileMentionCandidate,
  type TuiAppProps,
  type TuiCommandPanel,
  type TuiEntry,
  type TuiInspectorItem,
  type TuiQuestionAnswer,
  type TuiRuntimeEvent,
  type TuiSessionRecord,
  type TuiStreamState,
  type TuiTaskGroupRecord,
  type TuiTaskRecord,
  type TuiTerminalSize,
  type TuiUiState
} from "./types.ts";
import { updateDraftRef } from "./draft.ts";
import { limitTranscriptEntries } from "./transcript.ts";
import { resolveIdleSilentAfterMs, shouldEnterIdleSilent } from "./idle.ts";
import {
  agentTaskStatusLabel,
  agentTaskTitle,
  formatGatewayUsageBrief,
  initialActivity,
  truncatePlainText,
  updateActivity
} from "./activity.ts";
import {
  appendStreamDelta,
  appendToolCallDraft,
  applyStreamDeltaBuffer,
  createStreamDeltaBuffer,
  initialStream,
  isModelResponseInFlight,
  resolveStreamDeltaActivityStatus,
  updateRuntimeTool
} from "./stream.ts";
import { hydrateTaskOutput, initialEntries, summarizeSessionInfo, withEntryIdentity } from "./entries.ts";
import { composerContentColumns, handleApprovalInput, handleQuestionInput, nextFilter, recallHistory } from "./input-handlers.ts";
import {
  activeOverlayKind,
  commandPanelVisibleRowsForSize,
  entryAtTranscriptMouseEvent,
  frameForState,
  transcriptHitAtMouseEvent,
  isNativeScrollbackMode,
  maxCommandPanelOffset,
  readTerminalSize,
  resolveTuiLayoutRows,
  streamRegionForState,
  transcriptRegionForState,
  transcriptSubtargetForMouse
} from "./layout-frame.ts";
import { entriesFromSelected, formatEntriesForClipboard, formatEntryForClipboard, messageActionsForEntry, writeClipboardText, writeSelectionToClipboard } from "./clipboard.ts";
import { isSelectableDetail } from "./components.ts";
import { DETAIL_RETURN_ACTION, line, richPointerAction, sameSidebarAction, transcriptEntryOffset, truncate } from "./format.ts";
import { formatVisibleTranscriptSelection, textCellAtPointer } from "./transcript-selection.ts";
import { copyTable } from "./markdown-table.ts";
import { openDiagramPreview, saveDiagramPreview } from "./diagram-preview.ts";
import { readGitStatusSummary } from "./git-status.ts";
import {
  clearTerminalForFullRedraw,
  debugRawInput,
  debugTuiInput,
  disableTerminalMouse,
  enableTerminalMouse,
  enterTerminalSelectionMode,
  isCtrlKey,
  isInkKeyRelease,
  looksLikePastedText,
  readBracketedPaste,
  countLogicalLines,
  sanitizeComposerText,
  splitTrailingSubmitInput,
  trailingRawShiftTabInput
} from "./terminal-mode.ts";
import { useTuiAppCore } from "./app-core.ts";
import { taskStatusLabel } from "../../superagent/controller.ts";
import { TUI_CHAT_PAGE_SIZE, type TaskHistoryPage } from "../../superagent/local-protocol.ts";
import { superagentChatEntries } from "./superagent.ts";
import type { TuiQueuedPrompt } from "./types.ts";

export function useTuiAppPanels(s: ReturnType<typeof useTuiAppCore>) {
  const {
    props,
    exit,
    inputEvents,
    stdout,
    theme,
    terminalSize,
    setTerminalSize,
    entries,
    setEntries,
    activeModel,
    setActiveModel,
    inputBuffer,
    setInputBuffer,
    inputCursor,
    setInputCursor,
    questionBuffer,
    setQuestionBuffer,
    questionCursor,
    setQuestionCursor,
    busy,
    setBusy,
    mode,
    setMode,
    startupConfirmed,
    setStartupConfirmed,
    trusted,
    setTrusted,
    trustStatus,
    setTrustStatus,
    detailMode,
    setDetailMode,
    thinkingVisible,
    setThinkingVisible,
    pendingApproval,
    setPendingApproval,
    pendingQuestion,
    setPendingQuestion,
    history,
    setHistory,
    historyIndex,
    setHistoryIndex,
    sideView,
    setSideView,
    workflowFilter,
    setWorkflowFilter,
    taskFilter,
    setTaskFilter,
    activity,
    setActivity,
    stream,
    setStream,
    antState,
    setAntState,
    pulse,
    setPulse,
    idleSilent,
    setIdleSilent,
    inspectorItems,
    setInspectorItems,
    inspectorIndex,
    setInspectorIndex,
    inspectorOffset,
    setInspectorOffset,
    inspectorFilter,
    setInspectorFilter,
    inspectorPatchFileIndex,
    setInspectorPatchFileIndex,
    sidePanelOffset,
    setSidePanelOffset,
    permissionMode,
    setPermissionMode,
    slashPaletteDismissed,
    setSlashPaletteDismissed,
    slashPaletteIndex,
    setSlashPaletteIndex,
    fileMentionDismissed,
    setFileMentionDismissed,
    fileMentionCandidates,
    setFileMentionCandidates,
    fileMentionIndex,
    setFileMentionIndex,
    recentFiles,
    setRecentFiles,
    queuedPrompts,
    setQueuedPrompts,
    queuePanelIndex,
    setQueuePanelIndex,
    sessionRecords,
    setSessionRecords,
    sessionPickerIndex,
    setSessionPickerIndex,
    taskRecords,
    setTaskRecords,
    taskGroupRecords,
    setTaskGroupRecords,
    modelPickerOpen,
    setModelPickerOpen,
    modelPickerIndex,
    setModelPickerIndex,
    commandPanel,
    setCommandPanel,
    commandPanelOffset,
    setCommandPanelOffset,
    approvalChoiceIndex,
    setApprovalChoiceIndex,
    exitConfirmUntil,
    setExitConfirmUntil,
    interruptConfirmUntil,
    setInterruptConfirmUntil,
    backgroundExitPending,
    setBackgroundExitPending,
    transcriptScrollOffset,
    setTranscriptScrollOffset,
    streamScrollOffset,
    setStreamScrollOffset,
    selectedEntryId,
    setSelectedEntryId,
    selectedEntryHighlightUntil,
    setSelectedEntryHighlightUntil,
    messageActionIndex,
    setMessageActionIndex,
    commandPanelKindRef,
    entryIdCounterRef,
    sessionApprovals,
    queuedPromptsRef,
    runPromptDirectRef,
    currentTurnAbortRef,
    currentTurnPromptRef,
    pendingGuideInterruptRef,
    pendingGoalContinueRef,
    lastTurnStatusRef,
    agentTaskEntriesRef,
    sessionRef,
    stateRef,
    inputDraftRef,
    questionDraftRef,
    rawScrollInputTailRef,
    claimedInkInputRef,
    rawShiftTabInputTailRef,
    bracketedPasteRef,
    lastActivityAtRef,
    idleSilentRef,
    exitConfirmUntilRef,
    interruptConfirmUntilRef,
    lastCtrlCHandledAtRef,
    transcriptScrollOffsetRef,
    streamScrollOffsetRef,
    sidePanelOffsetRef,
    backgroundControllersRef,
    backgroundExitPendingRef,
    taskRecordsLoaderRef,
    streamDeltaBufferRef,
    streamFlushTimerRef,
    activityEventCountRef,
    markUserActivity,
    replaceInputDraft,
    replaceQuestionDraft,
    updateInputDraft,
    updateQuestionDraft,
    setExitConfirmUntilValue,
    setInterruptConfirmUntilValue,
    flushStreamDeltas,
    scheduleStreamFlush,
    flushStreamDeltasNow,
    setTranscriptOffset,
    setStreamOffset,
    setSideOffset,
    scrollTranscriptBy,
    scrollStreamBy,
    scrollSidePanelBy,
    scrollOverlayBy,
    applyTargetScroll,
    applyVisibleScroll,
    applyMouseWheelScroll,
    insertPastedText,
    slashPalette,
    fileMention,
    modelOptions
  } = s;
  const addEntry = useCallback((kind: string, title: string, body?: string | number | null, metadata?: Partial<TuiEntry> | null) => {
    setEntries((current) => {
      const id = metadata?.id ?? `entry-${Date.now().toString(36)}-${entryIdCounterRef.current++}`;
      const existingIndex = metadata?.id
        ? current.findIndex((entry) => entry.id === metadata.id)
        : -1;
      if (existingIndex >= 0) {
        const next = current.slice();
        next[existingIndex] = {
          ...next[existingIndex],
          kind,
          title,
          body: String(body ?? ""),
          at: new Date().toLocaleTimeString(),
          ...(metadata && typeof metadata === "object" ? metadata : {})
        };
        return next;
      }
      const next = [
        ...current,
        {
          id,
          kind,
          title,
          body: String(body ?? ""),
          at: new Date().toLocaleTimeString(),
          ...(metadata && typeof metadata === "object" ? metadata : {})
        }
      ];
      return limitTranscriptEntries(next, MAX_ENTRIES);
    });
  }, []);

  const updateEntryById = useCallback((id: string, patch: Partial<TuiEntry> | ((entry: TuiEntry) => Partial<TuiEntry>)) => {
    if (!id) {
      return;
    }
    setEntries((current) => current.map((entry) => (
      entry.id === id
        ? {
          ...entry,
          ...(typeof patch === "function" ? patch(entry) : patch),
          at: new Date().toLocaleTimeString()
        }
        : entry
    )));
  }, []);

  const openCommandPanel = useCallback((panel: TuiCommandPanel) => {
    setModelPickerOpen(false);
    setSlashPaletteDismissed(true);
    setFileMentionDismissed(true);
    setCommandPanel(panel);
    setCommandPanelOffset(0);
  }, []);

  const closeCommandPanel = useCallback((current: TuiUiState) => {
    const waitingTurn = current.commandPanel?.projectAuthorizationTurnId;
    if (waitingTurn) s.controller?.cancelProjectAuthorization(waitingTurn);
    const parent = current.commandPanel?.returnTo;
    setCommandPanel(parent?.panel ?? null);
    setCommandPanelOffset(parent?.offset ?? 0);
    s.transcriptDragRef.current = null;
    s.setTranscriptSelection(null);
    setSelectedEntryId(null);
    setSelectedEntryHighlightUntil(0);
    setMessageActionIndex(0);
    s.setClipboardFeedback(undefined);
  }, [s]);

  const clearTransientEntrySelection = useCallback(() => {
    setSelectedEntryId((value) => {
      if (!value) {
        return value;
      }
      if (commandPanelKindRef.current === "message-actions" || commandPanelKindRef.current === "agent-live") {
        return value;
      }
      return null;
    });
    setSelectedEntryHighlightUntil(0);
    setMessageActionIndex(0);
  }, []);

  useEffect(() => {
    if (selectedEntryHighlightUntil <= 0) {
      return undefined;
    }
    const delay = Math.max(0, selectedEntryHighlightUntil - Date.now());
    const timer = setTimeout(() => {
      clearTransientEntrySelection();
    }, delay);
    return () => clearTimeout(timer);
  }, [clearTransientEntrySelection, selectedEntryHighlightUntil]);

  useEffect(() => {
    if (selectedEntryHighlightUntil > 0) {
      clearTransientEntrySelection();
    }
  }, [clearTransientEntrySelection, inputBuffer, questionBuffer]);

  const openLogsPanel = useCallback((options: {
    items?: TuiInspectorItem[];
    filter?: string;
    index?: number;
    inspector?: TuiInspectorItem;
    offset?: number;
    patchFileIndex?: number;
  } = {}) => {
    const items = options.items ?? stateRef.current.inspectorItems ?? inspectorItems;
    const filter = String(options.filter ?? stateRef.current.inspectorFilter ?? inspectorFilter);
    const index = resolveInspectorIndex(items, options.index ?? stateRef.current.inspectorIndex ?? inspectorIndex, filter);
    const inspector = options.inspector ?? items[index] ?? items[items.length - 1] ?? initialInspector(sessionRef.current);
    const panel = createLogsPanel({
      inspector,
      items,
      index,
      offset: options.offset ?? stateRef.current.inspectorOffset ?? inspectorOffset,
      filter,
      patchFileIndex: options.patchFileIndex ?? stateRef.current.inspectorPatchFileIndex ?? inspectorPatchFileIndex
    });
    openCommandPanel(panel);
  }, [inspectorFilter, inspectorIndex, inspectorItems, inspectorOffset, inspectorPatchFileIndex, openCommandPanel]);

  const cyclePermissionMode = useCallback(async (current: TuiUiState = stateRef.current, source: string = "key") => {
    if (props.superagent) return false;
    if (!current.startupConfirmed || !current.trusted) {
      return false;
    }
    const session = sessionRef.current;
    if (session.goal?.enabled) {
      addEntry("permission", "Goal 锁定权限", "Goal 开启时不能切换权限。请先 /goal exit。");
      setActivity((value) => ({ ...value, status: "Goal 锁定权限" }));
      return false;
    }
    const nextMode = nextPermissionMode(session, current.permissionMode);
    try {
      await persistTuiPermissionCycle(session, nextMode, { env: props.env });
    } catch (error) {
      addEntry("permission", "权限切换未保存", error instanceof Error ? error.message : String(error));
      return false;
    }
    sessionApprovals.current = new Set();
    setPermissionMode(nextMode);
    const effectNote = current.busy
      ? "当前运行中的轮次保留启动时权限；新模式从后续提示/命令生效；本会话同类批准已清空。"
      : "新模式从后续提示/命令生效；本会话同类批准已清空。";
    addEntry("permission", "模式已切换", [
      `${permissionModeLabel(session)}: ${permissionModeDescription(nextMode)}`,
      effectNote
    ].filter(Boolean).join("\n"));
    setActivity((value) => ({ ...value, status: `权限：${permissionModeLabel(session)}（后续生效）` }));
    debugTuiInput(props.env, `permission_switch source=${source} mode=${nextMode}`);
    return true;
  }, [addEntry, props.env]);

  const switchLogsPanelFilter = useCallback((filter: string) => {
    const current = stateRef.current;
    const items = current.inspectorItems ?? [];
    const nextIndex = resolveInspectorIndex(items, current.inspectorIndex ?? 0, filter);
    setInspectorFilter(String(filter));
    setInspectorIndex(nextIndex);
    setInspectorOffset(0);
    setInspectorPatchFileIndex(0);
    openLogsPanel({
      items,
      index: nextIndex,
      filter,
      offset: 0,
      patchFileIndex: 0
    });
  }, [openLogsPanel]);

  const pushInspector = useCallback((item: Record<string, unknown>, _options: { focus?: boolean } = {}) => {
    setInspectorItems((current) => {
      const next = [...current, item].slice(-MAX_INSPECTOR_ITEMS);
      setInspectorIndex(next.length - 1);
      return next;
    });
    setInspectorOffset(0);
    setInspectorPatchFileIndex(0);
  }, []);

  const summarizeInfo = useCallback(() => summarizeSessionInfo(sessionRef.current), []);

  const setQueueState = useCallback((prompts: TuiQueuedPrompt[], nextIndex: number = 0) => {
    const nextPrompts = Array.isArray(prompts) ? prompts.slice(0, 20) : [];
    queuedPromptsRef.current = nextPrompts;
    setQueuedPrompts(nextPrompts);
    setQueuePanelIndex(boundedIndex(nextPrompts, Number(nextIndex) || 0));
  }, []);

  const openQueuePanel = useCallback((selectedIndex: number = 0) => {
    const index = boundedIndex(queuedPromptsRef.current, Number(selectedIndex) || 0);
    setQueuePanelIndex(index);
    openCommandPanel(createQueuePanel({
      queuedPrompts: queuedPromptsRef.current,
      selectedIndex: index,
      busy: stateRef.current.busy
    }));
  }, [openCommandPanel]);

  const loadSessionRecords = useCallback(async () => {
    const store = createSessionStore({
      cwd: props.cwd,
      transcript: sessionRef.current.config.transcript,
      env: props.env
    });
    const records = await store.listSessionRecords();
    setSessionRecords(records);
    setSessionPickerIndex((value) => boundedIndex(records, value));
    return records;
  }, [props.cwd, props.env]);

  const readTaskRecords = useCallback(async () => {
    const store = createAgentTaskStore({ cwd: props.cwd });
    const groupStore = createAgentTaskGroupStore({ cwd: props.cwd });
    const records = await store.listTasks({ parentSessionId: sessionRef.current.id });
    const groups = await groupStore.listGroups({ parentSessionId: sessionRef.current.id });
    setTaskRecords(records);
    setTaskGroupRecords(groups as TuiTaskGroupRecord[]);
    return records;
  }, [props.cwd]);

  useEffect(() => {
    const runner = createCoalescedAsyncRunner(readTaskRecords);
    taskRecordsLoaderRef.current = runner;
    return () => {
      runner.dispose();
      if (taskRecordsLoaderRef.current === runner) {
        taskRecordsLoaderRef.current = null;
      }
    };
  }, [readTaskRecords]);

  const loadTaskRecords = useCallback(async () => {
    try {
      return await (taskRecordsLoaderRef.current?.run() ?? readTaskRecords());
    } catch (error) {
      debugTuiInput(props.env, `task_records_refresh_failed error=${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  }, [props.env, readTaskRecords]);

  useEffect(() => {
    if (props.superagent || !startupConfirmed || !trusted) {
      return;
    }
    void loadTaskRecords();
  }, [loadTaskRecords, startupConfirmed, trusted, props.superagent]);

  useEffect(() => {
    if (props.superagent || !startupConfirmed || !trusted) {
      return undefined;
    }
    const hasRunningTask = taskRecords.some((task) => task.status === "running" || task.status === "queued");
    const hasLocalBackground = backgroundControllersRef.current.size > 0;
    const showingAgentLive = commandPanel?.kind === "agent-live";
    if (idleSilent && !hasRunningTask && !hasLocalBackground) {
      return undefined;
    }
    if (!hasRunningTask && !hasLocalBackground && sideView !== "tasks" && !showingAgentLive) {
      return undefined;
    }
    const timer = setInterval(() => {
      void loadTaskRecords();
    }, hasRunningTask || hasLocalBackground || showingAgentLive ? 1000 : busy ? 300 : 2500);
    return () => clearInterval(timer);
  }, [busy, commandPanel?.kind, idleSilent, loadTaskRecords, sideView, startupConfirmed, taskRecords, trusted, props.superagent]);

  const openSessionsPanel = useCallback(async () => {
    try {
      const records = await loadSessionRecords();
      const selectedIndex = boundedIndex(records, stateRef.current.sessionPickerIndex);
      setSessionPickerIndex(selectedIndex);
      openCommandPanel(createSessionsPanel({
        records,
        selectedIndex,
        currentSessionId: sessionRef.current.id
      }));
      pushInspector(makeInspector("会话", "/sessions", `${records.length} 条本地 metadata 记录。`, "context"), { focus: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      addEntry("error", "会话加载失败", message);
      openCommandPanel(createTextOutputPanel({
        title: "会话",
        command: "/sessions",
        output: message,
        kind: "sessions-output"
      }));
    }
  }, [addEntry, loadSessionRecords, openCommandPanel, pushInspector]);

  const openResumePanel = useCallback((selectedIndex?: number) => {
    const panel = createResumePanel({
      session: sessionRef.current,
      selectedIndex
    });
    openCommandPanel(panel);
    const chunks = sessionRef.current.transcriptArchive?.chunks?.length ?? 0;
    pushInspector(makeInspector("Resume", "/resume", `当前会话 ${chunks} 个 transcript 分片；/sessions 负责恢复会话。`, "context"), { focus: false });
  }, [openCommandPanel, pushInspector]);

  const openResumeChunkPanel = useCallback(async (chunkIndex: number | string) => {
    const index = Number.parseInt(String(chunkIndex ?? ""), 10);
    if (!Number.isInteger(index) || index <= 0) {
      openCommandPanel(createResumeHelpPanel());
      pushInspector(makeInspector("Resume", "/resume", "分片序号无效；使用 /resume 查看当前会话分片列表。", "context"), { focus: false });
      return;
    }
    const store = createSessionStore({
      cwd: props.cwd,
      transcript: sessionRef.current.config.transcript,
      env: props.env
    });
    const result = await store.readTranscriptChunk(sessionRef.current.transcriptArchive, index);
    if (!result.ok) {
      const message = result.error?.message ?? `无法读取分片 ${index}`;
      openCommandPanel(createTextOutputPanel({
        title: "Resume",
        command: `/resume ${index}`,
        output: `${message}\n\n当前 /resume 只查看当前会话的历史分片；恢复/切换会话请使用 /sessions。`,
        kind: "resume-output"
      }));
      pushInspector(makeInspector("Resume", `/resume ${index}`, message, "context"), { focus: false });
      return;
    }
    openCommandPanel(createResumeChunkPanel({
      session: sessionRef.current,
      chunk: result.chunk,
      messages: Array.isArray(result.messages)
        ? result.messages.flatMap((item) => {
            if (!item || typeof item !== "object") {
              return [];
            }
            const rec = item as { role?: string; content?: unknown };
            return [{ role: rec.role, content: rec.content }];
          })
        : []
    }));
    pushInspector(makeInspector("Resume", `/resume ${index}`, `已打开当前会话分片 ${index}，${result.messages?.length ?? 0} 条消息。`, "context"), { focus: false });
  }, [openCommandPanel, props.cwd, props.env, pushInspector]);

  const clearContextNow = useCallback(() => {
    clearSessionContext(sessionRef.current);
    addEntry("context", "已清除", "对话上下文已清除。");
    openCommandPanel(createContextPanel({ session: sessionRef.current }));
    pushInspector(makeInspector("上下文", "/clear", "对话上下文已清除。", "context"), { focus: true });
  }, [addEntry, openCommandPanel, pushInspector]);

  const replaceSession = useCallback(async (options: Record<string, unknown> = {}) => {
    if (stateRef.current.busy) {
      addEntry("session", "切换被阻止", "切换会话前，请先等待当前轮次结束或中断当前轮次。");
      return;
    }
    try {
      const previousSession = sessionRef.current;
      const carriedPermissionMode = initialPermissionMode(previousSession);
      const nextSession = await createSession({
        cwd: props.cwd,
        mode: "interactive",
        env: props.env,
        readonly: carriedPermissionMode === "plan" && Boolean(previousSession.permissionReadonlyLocked ?? previousSession.readonly),
        allowWrite: carriedPermissionMode === "workspace",
        allowCommand: carriedPermissionMode === "workspace",
        fullAccess: carriedPermissionMode === "fullAccess",
        resume: options.resume == null || options.resume === "" ? null : String(options.resume),
        resumeFullContext: Boolean(options.resume)
      });
      nextSession.permissionReadonlyLocked = Boolean(nextSession.permissionReadonlyLocked);
      const nextPermissionMode = initialPermissionMode(nextSession);
      applyPermissionMode(nextSession, nextPermissionMode);
      sessionRef.current = nextSession;
      s.setHighPerformanceMode(s.highPerformanceSessions.current.has(nextSession.id));
      sessionApprovals.current = new Set();
      queuedPromptsRef.current = [];
      setQueuedPrompts([]);
      setQueuePanelIndex(0);
      setTaskRecords([]);
      setTaskGroupRecords([]);
      setActiveModel(nextSession.model);
      setPermissionMode(nextPermissionMode);
      const sessionSwitchEntry = withEntryIdentity({
        kind: "session",
        title: options.resume ? "会话已恢复" : "新会话",
        body: options.resume
          ? `已恢复本地会话 '${options.resume}'，恢复 ${nextSession.messages.length} 条消息。`
          : "已启动新的本地会话。之前的排队提示已清空。",
        at: new Date().toLocaleTimeString()
      });
      setEntries([
        ...initialEntries(nextSession),
        sessionSwitchEntry
      ]);
      entryIdCounterRef.current += 1;
      setActivity(initialActivity(nextSession));
      setStream(initialStream());
      setThinkingVisible(false);
      setAntState(createInitialEventState() as AntEventState);
      setInspectorItems([initialInspector(nextSession)]);
      setInspectorIndex(0);
      setInspectorOffset(0);
      setInspectorFilter("all");
      setInspectorPatchFileIndex(0);
      replaceInputDraft("");
      replaceQuestionDraft("");
      setMode("input");
      setPendingApproval(null);
      setPendingQuestion(null);
      setModelPickerOpen(false);
      setCommandPanel(null);
      setCommandPanelOffset(0);
      setTranscriptOffset(0);
      setStreamOffset(null);
      setSideOffset(0);
      setSideView("status");
      setHistoryIndex(null);
      setRecentFiles([]);
      setSelectedEntryId(null);
      setMessageActionIndex(0);
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      const raw = error instanceof Error ? error.message : String(error);
      const missing = code === "SESSION_NOT_FOUND" || /No session metadata matched/i.test(raw);
      const message = missing
        ? "没有找到该会话的落盘记录。新会话或 Goal 若在第一轮写盘前异常退出，就不会留下可恢复文件。请在同一工作目录用 /sessions 打开已保存的记录。"
        : raw;
      addEntry("error", options.resume ? "恢复失败" : "新会话失败", message);
      openCommandPanel(createTextOutputPanel({
        title: options.resume ? "恢复失败" : "新会话失败",
        command: options.resume ? `/sessions (${options.resume})` : "/new",
        output: message,
        kind: "sessions-output"
      }));
    }
  }, [addEntry, openCommandPanel, props.cwd, props.env, replaceInputDraft, replaceQuestionDraft, setSideOffset, setStreamOffset, setTranscriptOffset]);

  const switchModel = useCallback((model: Pick<LabModel, "id" | "label" | "thinking">) => {
    sessionRef.current.model = model.id;
    sessionRef.current.config.modelAlias = model.id;
    setActiveModel(model.id);
    setActivity((current) => ({ ...current, status: `模型 ${model.id}` }));
    addEntry("model", "模型已切换", `${model.id}${model.thinking ? "\nthinking：provider 暴露的 thinking 默认隐藏，可用 /thinking 展开当前可见内容" : ""}`);
    pushInspector(makeInspector("模型", "/model", [
      `当前：${model.id}`,
      `标签：${model.label}`,
      `thinking：${model.thinking ? "网关流式返回时此别名支持；默认隐藏" : "无专用 thinking 流"}`,
      `网关：${sessionRef.current.config.lab?.gatewayProtocol ?? "openai-chat"}`
    ].join("\n"), "context"), { focus: false });
  }, [addEntry, pushInspector]);

  const selectedEntry = useMemo(() => (
    entries.find((entry) => entry.id === selectedEntryId) ?? null
  ), [entries, selectedEntryId]);

  const openMessageActions = useCallback((entry: TuiEntry | null | undefined, actionIndex: number = 0) => {
    if (!entry) {
      return false;
    }
    setSelectedEntryId(entry.id ?? null);
    setSelectedEntryHighlightUntil(0);
    setMessageActionIndex(Number(actionIndex) || 0);
    openCommandPanel(createMessageActionsPanel({ entry, actionIndex: Number(actionIndex) || 0 }));
    return true;
  }, [openCommandPanel]);

  useEffect(() => {
    if (commandPanel?.kind !== "message-actions") {
      return;
    }
    if (!selectedEntry) {
      setCommandPanel(null);
      setCommandPanelOffset(0);
      return;
    }
    setCommandPanel(createMessageActionsPanel({ entry: selectedEntry, actionIndex: messageActionIndex }));
  }, [commandPanel?.kind, messageActionIndex, selectedEntry]);

  const liveTaskId = commandPanel?.kind === "agent-live" && !commandPanel.controllerReader ? commandPanel.taskId : undefined;
  const liveTaskRecord = liveTaskId ? taskRecords.find((item) => item.id === liveTaskId) : undefined;
  useEffect(() => {
    if (!liveTaskId) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    let draft = readLiveAgentOutput(props.cwd, liveTaskId);
    const update = (task?: TuiTaskRecord) => {
      setCommandPanel((panel) => panel?.kind === "agent-live" && !panel.controllerReader && panel.taskId === liveTaskId
        ? createAgentTaskLivePanel({ task: task ?? panel.task, entry: panel.entry, draft })
        : panel);
    };
    const unsubscribe = subscribeLiveAgentOutput(props.cwd, liveTaskId, () => {
      draft = readLiveAgentOutput(props.cwd, liveTaskId);
      timer ??= setTimeout(() => {
        timer = undefined;
        update();
      }, 70);
    });
    if (liveTaskRecord) {
      update(liveTaskRecord);
      if (liveTaskRecord.status !== "running" && liveTaskRecord.status !== "queued") {
        void hydrateTaskOutput(liveTaskRecord, props.cwd).then((full) => {
          if (!closed && full !== liveTaskRecord) {
            update(full);
          }
        });
      }
    } else {
      update();
    }
    return () => {
      closed = true;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [liveTaskId, liveTaskRecord, props.cwd]);

  const openAgentTaskLivePanel = useCallback((entry: TuiEntry) => {
    if (!entry?.taskId) {
      return false;
    }
    setSelectedEntryId(entry.id ?? null);
    setSelectedEntryHighlightUntil(0);
    setMessageActionIndex(0);
    const taskId = String(entry.taskId ?? "").trim();
    const task = stateRef.current.taskRecords?.find((item) => item.id === taskId);
    const panelTask = task ?? {
      id: taskId,
      profile: entry.profile ?? "unknown",
      status: entry.taskStatus ?? "unknown",
      title: entry.title ?? "子任务",
      latestProgress: "任务记录暂不可读；稍后会随任务列表刷新。"
    };
    s.transcriptDragRef.current = null;
    s.setTranscriptSelection(null);
    openCommandPanel(createAgentTaskLivePanel({ task: panelTask, entry, draft: readLiveAgentOutput(props.cwd, taskId) }));
    void loadTaskRecords();
    return true;
  }, [loadTaskRecords, openCommandPanel, props.cwd]);

  const copyMessageText = useCallback((text: string, label: string) => {
    const result = writeClipboardText(text, props.env);
    if (result.ok) {
      addEntry("clipboard", "已复制", `${label} 已复制到系统剪贴板。`);
      setActivity((value) => ({ ...value, status: "就绪" }));
      return true;
    }
    addEntry("error", "复制失败", result.error ?? "系统剪贴板不可用。");
    pushInspector(makeInspector("复制失败", "clipboard", result.error ?? "系统剪贴板不可用。", "error"), { focus: true });
    return false;
  }, [addEntry, props.env, pushInspector]);

  const truncateConversationToEntry = useCallback((entry: TuiEntry, options: Record<string, unknown> = {}) => {
    if (!entry || entry.kind !== "user" || !Number.isInteger(entry.checkpointMessagesLength)) {
      addEntry("session", "不能回退", "这条用户消息缺少 checkpoint，只能复制，不能回退或重生成。");
      return false;
    }
    if (stateRef.current.busy) {
      addEntry("session", "回退被阻止", "请先等待当前轮次结束或中断后再回退。");
      return false;
    }
    const checkpoint = Math.max(0, entry.checkpointMessagesLength ?? 0);
    sessionRef.current.messages = sessionRef.current.messages.slice(0, checkpoint);
    const entryIndex = stateRef.current.entries.findIndex((item) => item.id === entry.id);
    if (entryIndex >= 0) {
      setEntries((current) => current.slice(0, entryIndex));
    }
    setTranscriptOffset(0);
    setStreamOffset(null);
    setStream(initialStream());
    setThinkingVisible(false);
    setPendingApproval(null);
    setPendingQuestion(null);
    setMode("input");
    setSelectedEntryId(null);
    setMessageActionIndex(0);
    setCommandPanel(null);
    setCommandPanelOffset(0);
    setActivity((value) => ({ ...value, status: options.regenerate ? "从消息重生成" : "已回退到输入栏" }));
    return true;
  }, [addEntry, setStreamOffset, setTranscriptOffset]);

  const editFromMessage = useCallback((entry: TuiEntry) => {
    if (!truncateConversationToEntry(entry, { regenerate: false })) {
      return false;
    }
    const text = String(entry.body ?? "");
    replaceInputDraft(text);
    setSlashPaletteDismissed(false);
    setFileMentionDismissed(false);
    setHistoryIndex(null);
    addEntry("session", "已回退", "已将选中的用户消息放回输入栏。注意：不会撤销此前工具对文件系统造成的改动。");
    return true;
  }, [addEntry, replaceInputDraft, truncateConversationToEntry]);

  const regenerateFromMessage = useCallback((entry: TuiEntry) => {
    if (!truncateConversationToEntry(entry, { regenerate: true })) {
      return false;
    }
    addEntry("session", "重新生成", "已回退对话上下文，并从选中用户消息重新生成。文件系统改动不会自动回滚。");
    void runPromptDirectRef.current?.(String(entry.body ?? ""));
    return true;
  }, [addEntry, truncateConversationToEntry]);

  const hydrateEntryFromState = useCallback((entry: TuiEntry) => {
    if (!entry || entry.kind !== "agent" || entry.excerptBody) {
      return entry;
    }
    const task = stateRef.current.taskRecords?.find((item) => item.id === entry.taskId);
    return task
      ? { ...entry, excerptBody: formatAgentTaskExcerptBody(task, entry), task }
      : entry;
  }, []);

  const runMessageAction = useCallback((entry: TuiEntry | null | undefined, actionIndex: number = 0) => {
    const actions = messageActionsForEntry(entry);
    const index = Number(actionIndex);
    const validIndex = Number.isInteger(index) && index >= 0 && index < actions.length;
    const action = validIndex ? actions[index] : null;
    if (!entry || !action || action === "rewind-disabled") {
      addEntry("message", "操作不可用", "当前消息不支持这个操作。");
      return false;
    }
    if (action === "copy") {
      return copyMessageText(formatEntryForClipboard(hydrateEntryFromState(entry)), "当前消息块");
    }
    if (action === "copy-forward") {
      const text = formatEntriesForClipboard(entriesFromSelected(entries, entry.id).map(hydrateEntryFromState));
      return copyMessageText(text, "从这里到最新的消息");
    }
    if (action === "rewind-edit") {
      return editFromMessage(entry);
    }
    if (action === "regenerate") {
      return regenerateFromMessage(entry);
    }
    return false;
  }, [addEntry, copyMessageText, editFromMessage, entries, hydrateEntryFromState, regenerateFromMessage]);

  const pendingRemoteQuestionId = pendingQuestion?.remoteQuestionId;
  const remoteQuestions = s.controller?.snapshot.questions;
  const answerRemoteQuestion = s.controller?.answerQuestion;
  const submittedQuestions = useRef(new Set<string>());
  const [retryQuestion, setRetryQuestion] = useState<{ id: string; draft: string }>();
  const shownApprovals = useRef(new Set<string>());
  const remoteApprovals = s.controller?.snapshot.approvals;
  const reader = commandPanel?.controllerReader;
  const approvalId = reader?.kind === "approval" ? reader.id : undefined;
  const nextApproval = remoteApprovals?.find(item => !shownApprovals.current.has(item.id)
    && !(item.kind === "general-access" && props.superagent?.permissions.readonly));

  useEffect(() => {
    const shown = shownApprovals.current;
    for (const id of shown) {
      if (!remoteApprovals?.some(item => item.id === id)) shown.delete(id);
    }
    if (approvalId) {
      if (!remoteApprovals?.some(item => item.id === approvalId)) {
        setCommandPanel(commandPanel?.returnTo?.panel ?? null);
        setCommandPanelOffset(commandPanel?.returnTo?.offset ?? 0);
      } else shown.add(approvalId);
      return;
    }
    if (!nextApproval || !startupConfirmed || !trusted || mode !== "input" || pendingQuestion || pendingApproval ||
        modelPickerOpen || s.controller?.snapshot.projectOpening || (commandPanel && (!reader || commandPanel.dialog))) return;
    shown.add(nextApproval.id);
    const returnTo = commandPanel ? { panel: commandPanel, offset: commandPanelOffset } : undefined;
    setCommandPanelOffset(0);
    void s.controller?.select("controller-approval", nextApproval.id, returnTo);
  }, [approvalId, remoteApprovals, commandPanel, commandPanelOffset, nextApproval, startupConfirmed, trusted, mode,
    pendingQuestion, pendingApproval, modelPickerOpen, reader, s.controller, setCommandPanel, setCommandPanelOffset]);

  const openRemoteQuestion = useCallback((question: NonNullable<typeof remoteQuestions>[number]) => {
    if (!answerRemoteQuestion) return;
    const prompt = normalizeQuestionPrompt(question.request);
    const takeover = question.kind === "computer-takeover";
    const header = [question.project, question.title, prompt.header].filter(Boolean).join(" · ");
    addEntry("question", header, prompt.question);
    setCommandPanel(null);
    replaceQuestionDraft("");
    setMode("question");
    setPendingQuestion({
      ...prompt, header, remoteQuestionId: question.id,
      allowCustom: takeover || prompt.allowCustom,
      resolve: async (answer) => {
        submittedQuestions.current.add(question.id);
        if (takeover && answer.customAnswer) {
          // Free text goes to the controller. Only an explicit choice goes to the worker.
          await runPromptDirectRef.current?.(answer.customAnswer);
          return;
        }
        if (!await answerRemoteQuestion(question.id, answer)) {
          submittedQuestions.current.delete(question.id);
          setRetryQuestion({ id: question.id, draft: answer.answer });
        }
      },
    });
  }, [addEntry, answerRemoteQuestion, replaceQuestionDraft, runPromptDirectRef, setCommandPanel, setMode, setPendingQuestion]);

  useEffect(() => {
    if (pendingRemoteQuestionId && !remoteQuestions?.some((question) => question.id === pendingRemoteQuestionId)) {
      setPendingQuestion(null);
      replaceQuestionDraft("");
      setMode("input");
    }
  }, [pendingRemoteQuestionId, remoteQuestions, replaceQuestionDraft, setMode, setPendingQuestion]);

  useEffect(() => {
    const submitted = submittedQuestions.current;
    for (const id of submitted) {
      if (!remoteQuestions?.some((question) => question.id === id)) submitted.delete(id);
    }
    if (!startupConfirmed || !trusted || mode !== "input" || pendingQuestion || pendingApproval || commandPanel ||
        nextApproval || modelPickerOpen || s.controller?.snapshot.projectOpening) return;
    const retry = remoteQuestions?.find(item => item.id === retryQuestion?.id);
    if (inputBuffer && !retry) return;
    const question = retry ?? remoteQuestions?.find((item) => !submitted.has(item.id));
    if (question) {
      openRemoteQuestion(question);
      if (retryQuestion?.id === question.id) {
        replaceQuestionDraft(retryQuestion.draft);
        setRetryQuestion(undefined);
      }
    }
  }, [startupConfirmed, trusted, mode, pendingQuestion, pendingApproval, commandPanel, remoteQuestions, openRemoteQuestion,
    nextApproval, modelPickerOpen, s.controller?.snapshot.projectOpening, inputBuffer, retryQuestion, replaceQuestionDraft]);

  function openCloneInput(id: string, action: string) {
    const controller = s.controller;
    if (!controller || stateRef.current.pendingQuestion || stateRef.current.pendingApproval) return;
    const ask = (header: string, question: string, confirmLabel: string, accept: (value: string) => void, text = "") => {
      setCommandPanel(null);
      replaceQuestionDraft(text);
      setMode("question");
      setPendingQuestion({ localForm: true, header, question, confirmLabel, resolve(result) {
        if (!result.cancelled) accept(result.answer);
      } });
    };
    if (action === "controller-guide" || action === "controller-reopen") {
      const reopen = action === "controller-reopen";
      ask(reopen ? "接续原任务" : "引导会话", reopen ? "需要补充或修正什么？" : "接下来要怎样调整？", "发送",
        guidance => void controller.control({ action: reopen ? "reopen" : "guide", taskId: id, guidance }));
    } else if (action === "controller-clone-new") {
      const project = controller.snapshot.projects?.find((project) => project.id === id);
      if (!project && id !== "general") return;
      const nameStep = (error = "") => ask("新建克隆体 · " + (project?.name ?? "通用"), error || "名称", "下一步", (name) => {
        if (!name || [...name].length > 40 || /[\r\n\t]/u.test(name)) return nameStep("名称须为 1 至 40 个字");
        const dutyStep = (error = "", text = "") => ask("新建克隆体 · " + name, error || "职责", "创建", (duty) => {
          if (!duty || duty.length > 2000) return dutyStep("职责须为 1 至 2000 个字符", duty);
          void controller.mutateClone({ action: "create", ...(project ? { projectId: id } : { scope: "general" }), name, duty });
        }, text);
        dutyStep();
      });
      nameStep();
    } else if (action === "controller-clone-run") {
      ask("立即运行克隆体", "本次目标（留空使用固定职责）", "运行", (value) => { void controller.runClone(id, value); });
    } else {
      const scheduleStep = (error = "", text = "") => ask("定时运行", error || "每天 09:00 或每周一 09:00（本机时间）",
        "保存", (value) => {
          const match = /^(?:每天\s*|每周([日天一二三四五六])\s*)?((?:[01]\d|2[0-3]):[0-5]\d)$/u.exec(value.trim());
          if (!match) return scheduleStep("请输入每天 09:00 或每周一 09:00", value);
          const weekday = match[1] === "天" ? 0 : match[1] ? "日一二三四五六".indexOf(match[1]) : undefined;
          void controller.mutateClone({ action: "schedule", cloneId: id, time: match[2], weekday });
        }, text);
      scheduleStep();
    }
  }

  const handleTranscriptPointerEvent = useCallback((event: TuiRuntimeEvent, current: TuiUiState = stateRef.current) => {
    const kind = String(event?.kind ?? "");
    if (kind !== "press" && kind !== "drag" && kind !== "release" && kind !== "move") {
      return false;
    }
    if (!current.startupConfirmed || !current.trusted) {
      return false;
    }
    if (event.button === 2) {
      if (kind !== "press" || !s.controller || current.pendingApproval || current.pendingQuestion || current.modelPickerOpen) return false;
      if (current.commandPanel) {
        const { controllerReader: reader, timeline, returnTo, taskHistory, dialog } = current.commandPanel;
        if (reader?.kind === "approval" || dialog === "confirm") return false;
        if (!reader && !timeline && !returnTo?.panel.timeline && !taskHistory) return false;
        closeCommandPanel(current);
      } else {
        const frame = frameForState(current);
        const sidebar = frame.wide ? frame.regions.side : current.controllerSidebarOpen ? frame.regions.body : null;
        if (!contains(sidebar, event) || !s.controller.backSidebar()) return false;
        s.setSelectedSideTaskId(null);
      }
      s.scrollBarDragRef.current = null;
      s.sideTaskPressRef.current = null;
      s.detailPressRef.current = false;
      s.lastSideTaskClickRef.current = null;
      s.setHoveredAction(null);
      s.setPressedAction(null);
      return true;
    }
    const detail = isSelectableDetail(current.commandPanel);
    const close = detail ? s.selectionSurfacesRef.current[0]?.closeControl : undefined;
    const x = Number(event.x);
    const y = Number(event.y);
    const scrollSurfaces = detail ? s.selectionSurfacesRef.current.filter(({ key }) => key.startsWith("detail:"))
      : !current.pendingApproval && !current.controllerSidebarOpen
        ? s.selectionSurfacesRef.current.filter(({ key }) => key === "history" || key === "stream") : [];
    if (kind === "press") s.scrollBarDragRef.current = null;
    const dragging = s.scrollBarDragRef.current;
    const updateScrollBar = (drag: NonNullable<typeof dragging>, bar = drag.bar) => {
      const { grabRow } = drag;
      const position = Math.max(0, Math.min(bar.travel, y - bar.top - grabRow));
      if (detail) {
        const offset = Math.round(position / bar.travel * bar.maxOffset);
        setCommandPanelOffset(current.commandPanel?.kind === "agent-live" && offset === bar.maxOffset ? Infinity : offset);
        return offset;
      }
      const offset = bar.travel ? Math.round((1 - position / bar.travel) * bar.maxOffset) : y < bar.top ? bar.maxOffset : 0;
      if (drag.key === "stream") setStreamOffset(offset);
      else setTranscriptOffset(offset);
      return offset;
    };
    if (dragging && (kind === "drag" || kind === "release")) {
      const bar = scrollSurfaces.find(({ key }) => key === dragging.key)?.scrollBar;
      if (bar && (y !== dragging.lastY || dragging.moved)) {
        const offset = updateScrollBar(dragging, detail ? bar : dragging.bar);
        dragging.moved = true;
        dragging.lastY = y;
        if (kind === "release" && dragging.key === "history" && offset === dragging.bar.maxOffset) void s.controller?.loadOlder();
      }
      if (kind === "release") s.scrollBarDragRef.current = null;
      return true;
    }
    if (kind === "press") {
      for (const { key, scrollBar: bar } of scrollSurfaces) {
        if (!bar || x !== bar.x || y < bar.top || y >= bar.top + bar.height) continue;
        const thumbRow = y - bar.top - bar.thumbStart;
        const onThumb = thumbRow >= 0 && thumbRow < bar.thumbRows;
        const drag = { key, bar, grabRow: onThumb ? thumbRow : Math.floor(bar.thumbRows / 2), lastY: y, moved: !onThumb };
        s.scrollBarDragRef.current = drag;
        s.transcriptDragRef.current = null;
        s.sideTaskPressRef.current = null;
        s.detailPressRef.current = false;
        s.setTranscriptSelection(null);
        s.setHoveredAction(null);
        s.setPressedAction(null);
        if (!onThumb) updateScrollBar(drag);
        return true;
      }
    }
    const control = Boolean(close && y === close.row && x >= close.left && x <= close.right);
    let sideAction: SidebarAction | null = null;
    if (detail && close && y === close.row) {
      let left = close.right + 2;
      for (const action of current.commandPanel?.actions ?? []) {
        const width = displayWidth(action.label);
        if (x >= left && x < left + width) {
          sideAction = action;
          break;
        }
        left += width + 1;
      }
    } else if (!detail && !current.pendingApproval) {
      const hit = (target: { row: number; left: number; right: number }) => target.row === y && x >= target.left && x <= target.right;
      sideAction = (current.pendingQuestion ? s.promptTargetsRef : s.headerTargetsRef).current.find(hit)?.action ?? null;
      if (!current.pendingQuestion && !sideAction && (current.terminalSize.columns >= 108 || current.controllerSidebarOpen)) {
        sideAction = s.sidebarTargetsRef.current.find(hit)?.action ?? null;
      }
      if (!sideAction && (!current.controllerSidebarOpen || current.terminalSize.columns >= 108)) {
        const surface = s.selectionSurfacesRef.current.find((item) => item.key === "history");
        const cell = surface && textCellAtPointer(surface, event);
        const row = cell && surface?.lines[cell.row];
        const left = row ? row.columnOffset ?? 0 : 0;
        if (row && cell && row.sidebarAction?.kind === "transcript-toggle" &&
          cell.column >= left && cell.column < left + displayWidth(row.text)) sideAction = row.sidebarAction;
      }
    }
    if (!control && !sideAction && !current.pendingApproval &&
      (detail || !current.controllerSidebarOpen || current.terminalSize.columns >= 108)) {
      for (const surface of s.selectionSurfacesRef.current) {
        const cell = textCellAtPointer(surface, event);
        if (!cell) continue;
        const row = surface.lines[cell.row];
        const rich = row.richActions?.find((item) => cell.column >= item.left && cell.column < item.right);
        if (rich) sideAction = richPointerAction(rich, cell.row);
        else if ((row.sidebarAction?.kind === "transcript-jump" || row.sidebarAction?.kind === "controller-clone-task") &&
          cell.column < displayWidth(row.text)) sideAction = row.sidebarAction;
        if (sideAction) break;
      }
    }
    const pointerAction = control ? DETAIL_RETURN_ACTION : sideAction;
    const hovered = kind === "drag" ? null : pointerAction;
    s.setHoveredAction((previous) => sameSidebarAction(previous, hovered) ? previous : hovered);
    if (kind === "move") return Boolean(pointerAction);
    s.setPressedAction(kind === "press" ? pointerAction : null);
    const copyText = (text: string) => {
      if (!text) return;
      s.clipboardWriteRef.current = s.clipboardWriteRef.current.then(async () => {
        const ok = await writeSelectionToClipboard(text, props.env).catch(() => false);
        s.setClipboardFeedback(ok ? { text: "已复制", tone: "dim" } : { text: "复制失败：系统剪贴板不可用", tone: "danger" });
      });
    };
    if (kind === "press") {
      s.transcriptDragRef.current = null;
      s.setTranscriptSelection(null);
      s.sideTaskPressRef.current = sideAction;
      s.detailPressRef.current = control;
      if (sideAction || control) {
        return true;
      }
      for (const surface of current.controllerSidebarOpen && current.terminalSize.columns < 108 && !detail ? [] : s.selectionSurfacesRef.current) {
        const cell = textCellAtPointer(surface, event);
        if (cell) {
          s.transcriptDragRef.current = { surface, start: cell, end: cell };
          return true;
        }
      }
      return false;
    }
    const detailPress = s.detailPressRef.current;
    if (detailPress) {
      s.detailPressRef.current = false;
      if (kind === "release" && control) {
        closeCommandPanel(current);
      }
      return true;
    }
    const sidePress = s.sideTaskPressRef.current;
    if (sidePress) {
      s.sideTaskPressRef.current = null;
      if (kind !== "release" || !sideAction || !sameSidebarAction(sidePress, sideAction)) {
        s.lastSideTaskClickRef.current = null;
        return true;
      }
      const { kind: action, value, text, title } = sideAction;
      if (action === "rich-action" && sideAction.rich) {
        const rich = sideAction.rich;
        if (rich.kind === "copy-table") {
          copyText(copyTable(rich.block, rich.format));
        } else if (rich.kind === "copy-diagram") {
          copyText(rich.source);
        } else {
          void saveDiagramPreview(rich.source).then(async (filename) => {
            if (rich.kind === "copy-diagram-path") copyText(filename);
            else {
              await openDiagramPreview(filename);
              s.setClipboardFeedback({ text: "已打开图表预览", tone: "dim" });
            }
          }).catch((error: unknown) => s.setClipboardFeedback({ tone: "danger", text: "图表预览失败：" + (error instanceof Error ? error.message : String(error)) }));
        }
        return true;
      }
      if (action === "timeline" && s.controller) {
        const { conversationId, conversation, historyBefore } = s.controller.snapshot;
        const entries = superagentChatEntries(conversation, conversationId).slice(-TUI_CHAT_PAGE_SIZE);
        const end = (historyBefore ?? 0) + conversation.length;
        openCommandPanel(timelinePanel({ conversationId, end, latestEnd: end, before: end - entries.length || null, entries }));
        return true;
      }
      if (action === "timeline-page" && s.controller) {
        const timeline = current.commandPanel?.timeline;
        if (!timeline || timeline.loading) return true;
        const end = value === "older" ? timeline.before : Math.min(timeline.latestEnd, timeline.end + TUI_CHAT_PAGE_SIZE);
        if (end === null || end === timeline.end) return true;
        const loading = { ...timeline, loading: true };
        setCommandPanel((panel) => panel?.timeline === timeline ? { ...panel, timeline: loading, footer: "正在读取…" } : panel);
        void (async () => {
          try {
            const page = await s.controller?.readHistoryPage(end);
            if (!page) throw new Error("无法读取聊天历史。");
            if (page.conversationId !== timeline.conversationId) throw new Error("主控历史已切换，请重新打开时间轴。");
            const entries = superagentChatEntries(page.messages, page.conversationId);
            const visibleTimeline = stateRef.current.commandPanel?.timeline;
            if (visibleTimeline === loading || visibleTimeline === timeline) setCommandPanelOffset(0);
            setCommandPanel((panel) => panel?.timeline === loading
              ? timelinePanel({ ...timeline, end, before: page.before, entries }) : panel);
          } catch (error) {
            const footer = error instanceof Error ? stripVTControlCharacters(redactText(error.message)).replace(/\s+/gu, " ") : "无法读取聊天历史。";
            setCommandPanel((panel) => panel?.timeline === loading ? { ...panel, timeline, footer } : panel);
          }
        })();
        return true;
      }
      if ((action === "controller-task-history" || action === "controller-task-page") && s.controller) {
        const panel = current.commandPanel;
        const history = panel?.taskHistory;
        if (history?.loading) return true;
        const opening = action === "controller-task-history";
        const newer = value === "newer";
        if (!opening && !history) return true;
        if (!opening && newer && history?.cursors.length === 1) {
          closeCommandPanel(current);
          return true;
        }
        const previous = history?.cursors ?? [];
        const cursor = opening ? value : newer ? previous.at(-2) : value === "retry" ? previous.at(-1) : history?.before;
        if (!cursor) return true;
        const cursors = opening ? [cursor] : newer ? previous.slice(0, -1) : value === "retry" ? previous : [...previous, cursor];
        const cloneId = opening && panel?.controllerReader?.kind === "clone" ? panel.controllerReader.id : history?.cloneId;
        const returnTo = opening && cloneId && panel ? { panel, offset: current.commandPanelOffset } : panel?.returnTo;
        const loading = { cloneId, cursors, before: null, loading: true };
        const title = opening ? cloneId ? panel?.title + " · 任务历史" : "分身任务历史" : panel?.title;
        if (opening) openCommandPanel({ kind: "side-detail", title, returnTo, taskHistory: loading, lines: [line("正在读取…", true)] });
        else setCommandPanel((visible) => visible?.taskHistory === history ? { ...visible, taskHistory: loading, footer: "正在读取…" } : visible);
        const controller = s.controller;
        void (async () => {
          try {
            const page = await controller.readTaskHistoryPage(cursor, cloneId);
            if (stateRef.current.commandPanel?.taskHistory === loading) setCommandPanelOffset(0);
            setCommandPanel((visible) => visible?.taskHistory === loading
              ? taskHistoryPanel(visible, { ...loading, before: page.before, loading: false }, page) : visible);
          } catch (error) {
            const message = error instanceof Error ? stripVTControlCharacters(redactText(error.message)).replace(/\s+/gu, " ") : "无法读取任务历史。";
            setCommandPanel((visible) => visible?.taskHistory === loading ? (opening
              ? { ...visible, taskHistory: { ...loading, loading: false }, lines: [line(message)],
                actions: [{ label: "[重试]", kind: "controller-task-page", value: "retry" },
                  { label: "[较新]", kind: "controller-task-page", value: "newer" }] }
              : { ...visible, taskHistory: history, footer: message }) : visible);
          }
        })();
        return true;
      }
      if (action === "transcript-jump") {
        const panel = current.commandPanel;
        const timeline = panel?.timeline;
        if (timeline?.loading) return true;
        if (panel && timeline && value && timeline.conversationId !== s.controller?.snapshot.conversationId) {
          setCommandPanel({ ...panel, footer: "主控历史已切换，请重新打开时间轴。" });
          return true;
        }
        const next = { ...current, commandPanel: null };
        const width = frameForState(next).mainWidth;
        const offset = value ? transcriptEntryOffset(transcriptEntriesWithThinkingVisibility(current.entries, current.thinkingVisible),
          width, current.detailMode, value) : 0;
        if (offset === null && timeline && panel) {
          const entry = timeline.entries.find(({ id }) => id === value);
          if (entry) openCommandPanel({ kind: "side-detail", title: entry.timelineLabel ?? entry.title,
            returnTo: { panel, offset: current.commandPanelOffset },
            lines: [line(entry.body ?? "", false, undefined, { markdown: {} })] });
          return true;
        }
        setCommandPanel(null);
        setCommandPanelOffset(0);
        if (offset !== null) setTranscriptOffset(offset);
        if (current.controllerSidebarOpen && current.terminalSize.columns < 108) void s.controller?.select("controller-sidebar", "");
        return true;
      }
      if (action === "controller-question") {
        const question = remoteQuestions?.find((item) => item.id === value);
        if (question && !submittedQuestions.current.has(question.id) && !current.pendingQuestion && !current.pendingApproval) {
          openRemoteQuestion(question);
        }
        return true;
      }
      if (action === "question-choice") {
        const prompt = normalizeQuestionPrompt(current.pendingQuestion);
        const index = Number(value);
        if (current.pendingQuestion?.localForm) {
          replaceQuestionDraft("");
          setPendingQuestion((pending) => pending && { ...pending, focusedIndex: index });
          return true;
        }
        const selected = new Set(prompt.multiple ? prompt.selectedIndices : []);
        if (selected.has(index)) selected.delete(index);
        else selected.add(index);
        setPendingQuestion((pending) => pending && { ...pending, focusedIndex: index, selectedIndices: [...selected] });
        return true;
      }
      if (action === "question-submit") {
        handleQuestionInput("", { return: true }, current, {
          addEntry, setActivity, setMode, setPendingQuestion, replaceQuestionDraft, updateQuestionDraft,
        });
        return true;
      }
      if (action === "transcript-toggle") {
        const entry = current.entries.find((item) => item.id === value);
        if (!entry) return true;
        const entries = current.entries.map((item) => item.id === value ? { ...item, expanded: !entry.expanded } : item);
        const before = transcriptRegionForState(current);
        const after = transcriptRegionForState({ ...current, entries });
        const surface = s.selectionSurfacesRef.current.find((item) => item.key === "history");
        const clickedRow = surface ? y - surface.top : 0;
        const rowsBelow = surface ? surface.lines.length - clickedRow - 1 : 0;
        const reveal = entry.expanded ? 0 : Math.max(0, 5 - rowsBelow);
        const offset = before.offset + after.totalRows - before.totalRows - reveal;
        setTranscriptOffset(Math.min(after.maxOffset, Math.max(0, offset)));
        setEntries((list) => list.map((item) => item.id === value ? { ...item, expanded: !entry.expanded } : item));
        return true;
      }
      if (s.controller && action.startsWith("controller-")) {
        if (action === "controller-guide" || action === "controller-reopen" || action === "controller-clone-new" || action === "controller-clone-run" || action === "controller-clone-schedule") {
          openCloneInput(value, action);
          return true;
        }
        if (action === "controller-child" || action === "controller-activity") {
          const last = s.lastSideTaskClickRef.current;
          const now = Date.now();
          s.setSelectedSideTaskId(value);
          s.lastSideTaskClickRef.current = { id: value, at: now };
          if (last?.id !== value || now - last.at > 420) return true;
        }
        s.lastSideTaskClickRef.current = null;
        if (action === "controller-task") s.setSelectedSideTaskId(null);
        if (action === "controller-project") setSideOffset(0);
        const returnTo = action === "controller-clone-task" && current.commandPanel &&
          (current.commandPanel.controllerReader?.kind === "clone" || current.commandPanel.taskHistory)
          ? { panel: current.commandPanel, offset: current.commandPanelOffset } : undefined;
        if (!detail || returnTo) setCommandPanelOffset(0);
        void s.controller.select(action === "controller-activity" ? "controller-reader" : action, value, returnTo);
        return true;
      }
      if (action !== "task") {
        s.lastSideTaskClickRef.current = null;
        if (action === "view") {
          setSideView(value);
          setSideOffset(0);
          if (value === "tasks") void loadTaskRecords();
        } else if (action === "workflow-filter" || action === "task-filter") {
          if (action === "workflow-filter") setWorkflowFilter(value);
          else setTaskFilter(value);
          setSideOffset(0);
        } else if (action === "scroll") {
          scrollSidePanelBy(Number(value) * s.sidebarPageRef.current.rows, current);
        } else if (action === "group") {
          const group = current.taskGroupRecords.find((item) => item.id === value);
          if (group) openCommandPanel({ kind: "side-detail", title: "子智能体任务组", subtitle: value,
            lines: JSON.stringify(group, null, 2).split("\n").map((row) => line(row)) });
        } else if (text) {
          openCommandPanel({ kind: "side-detail", title, lines: text.split("\n").map((row) => line(row)) });
        }
        return true;
      }
      const last = s.lastSideTaskClickRef.current;
      const now = Date.now();
      s.setSelectedSideTaskId(value);
      if (last?.id === value && now - last.at <= 420) {
        s.lastSideTaskClickRef.current = null;
        const task = current.taskRecords.find((item) => item.id === value);
        const entry = current.entries.find((item) => item.kind === "agent" && item.taskId === value);
        openAgentTaskLivePanel(entry ?? {
          kind: "agent", taskId: value, title: task?.title ?? "子智能体任务",
          profile: task?.profile ?? undefined, taskStatus: task?.status ?? undefined
        });
      } else {
        s.lastSideTaskClickRef.current = { id: value, at: now };
      }
      return true;
    }
    const selection = s.transcriptDragRef.current;
    if (!selection) {
      return false;
    }
    const { surface, start } = selection;
    const stillVisible = s.selectionSurfacesRef.current.some((item) => item.key === surface.key && item.width === surface.width && item.top === surface.top);
    const end = stillVisible ? textCellAtPointer(surface, event, true) : null;
    if (!end) {
      s.transcriptDragRef.current = null;
      s.setTranscriptSelection(null);
      return true;
    }
    const range = { surface, start, end };
    const moved = start.row !== end.row || start.column !== end.column;
    if (kind === "drag") {
      if (moved || selection.start !== selection.end) {
        s.transcriptDragRef.current = range;
        s.setTranscriptSelection(range);
      }
      return true;
    }
    s.transcriptDragRef.current = null;
    if (moved || selection.start !== selection.end) {
      s.lastSideTaskClickRef.current = null;
      s.setTranscriptSelection(range);
      const text = formatVisibleTranscriptSelection(range);
      copyText(text);
      setTimeout(() => s.setTranscriptSelection((value) => value === range ? null : value), 180);
      return true;
    }
    s.setTranscriptSelection(null);
    return true;
  }, [closeCommandPanel, openAgentTaskLivePanel, openCommandPanel, props.env, s]);

  const applyRawDraftOperations = useCallback((operations: Array<{ type?: string; text?: string }> = [], current: TuiUiState = stateRef.current) => {
    const actionable = operations.filter((operation) => operation.type !== "ignore");
    if (actionable.length === 0) {
      return true;
    }
    const updater = (draft: InputDraft) => actionable.reduce((next: InputDraft, operation: { type?: string; text?: string }) => {
      if (operation.type === "insert") {
        const text = sanitizeComposerText(operation.text);
        return text ? insertText(next, text) : next;
      }
      if (operation.type === "backward-word") {
        return deleteWordBackward(next);
      }
      if (operation.type === "forward-word") {
        return deleteWordForward(next);
      }
      return operation.type === "forward" ? deleteForward(next) : deleteBackward(next);
    }, draft);
    if (current.mode === "question" && current.pendingQuestion) {
      updateQuestionDraft(updater);
      return true;
    }
    if (
      current.mode !== "input"
      || !current.startupConfirmed
      || !current.trusted
      || current.pendingApproval
      || current.modelPickerOpen
      || current.commandPanel
    ) {
      return false;
    }
    updateInputDraft(updater);
    setSlashPaletteDismissed(false);
    setFileMentionDismissed(false);
    setHistoryIndex(null);
    return true;
  }, [updateInputDraft, updateQuestionDraft]);

  return {
    ...s,
    addEntry,
    updateEntryById,
    openCommandPanel,
    closeCommandPanel,
    clearTransientEntrySelection,
    openLogsPanel,
    cyclePermissionMode,
    switchLogsPanelFilter,
    pushInspector,
    summarizeInfo,
    setQueueState,
    openQueuePanel,
    loadSessionRecords,
    readTaskRecords,
    loadTaskRecords,
    openSessionsPanel,
    openResumePanel,
    openResumeChunkPanel,
    clearContextNow,
    replaceSession,
    switchModel,
    selectedEntry,
    openMessageActions,
    openAgentTaskLivePanel,
    copyMessageText,
    truncateConversationToEntry,
    editFromMessage,
    regenerateFromMessage,
    hydrateEntryFromState,
    runMessageAction,
    handleTranscriptPointerEvent,
    applyRawDraftOperations
  };
}

function timelinePanel(timeline: NonNullable<TuiCommandPanel["timeline"]>): TuiCommandPanel {
  const page = 1 + Math.floor((timeline.latestEnd - timeline.end) / TUI_CHAT_PAGE_SIZE);
  const actions: NonNullable<TuiCommandPanel["actions"]> = [{ label: "[最新]", kind: "transcript-jump", value: "" }];
  if (timeline.end < timeline.latestEnd) actions.push({ label: "[较新]", kind: "timeline-page", value: "newer" });
  if (timeline.before !== null) actions.push({ label: "[更早]", kind: "timeline-page", value: "older" });
  const lines = timeline.entries.map((entry) => {
    const label = entry.timelineLabel ?? entry.title;
    const summary = entry.body?.trim().replace(/\s+/gu, " ");
    return line("● " + label + (summary && !entry.timelineLabel ? " · " + truncate(summary, 100) : ""), false, "cyan", {
      sidebarAction: { kind: "transcript-jump", value: entry.id ?? "" },
    });
  });
  return { kind: "side-detail", title: "会话时间轴", subtitle: `第 ${page} 页`, timeline, actions,
    lines: lines.length ? lines : [line("暂无会话记录", true)] };
}

function taskHistoryPanel(panel: TuiCommandPanel, taskHistory: NonNullable<TuiCommandPanel["taskHistory"]>, page: TaskHistoryPage): TuiCommandPanel {
  const actions: NonNullable<TuiCommandPanel["actions"]> = [{ label: "[较新]", kind: "controller-task-page", value: "newer" }];
  if (page.before) actions.push({ label: "[更早]", kind: "controller-task-page", value: "older" });
  const lines = page.tasks.map((task) => line([
    stripVTControlCharacters(task.title ?? task.project ?? "任务 " + task.id.slice(0, 8)).replace(/\s+/gu, " "),
    ...(!taskHistory.cloneId && task.project ? [stripVTControlCharacters(task.project).replace(/\s+/gu, " ")] : []),
    taskStatusLabel(task.status),
    new Date(task.createdAt).toLocaleString(),
  ].join(" · "), false, "cyan", { sidebarAction: { kind: "controller-clone-task", value: task.id } }));
  return { ...panel, subtitle: `第 ${taskHistory.cursors.length + 1} 页`, footer: undefined, taskHistory, actions,
    lines: lines.length ? lines : [line("暂无任务记录", true)] };
}
