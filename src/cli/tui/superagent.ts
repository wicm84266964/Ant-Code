import { randomUUID } from "node:crypto";
import { isDeepStrictEqual, stripVTControlCharacters } from "node:util";
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { redactText } from "../../core/events.ts";
import { dispatchStatusText, taskStatusLabel } from "../../superagent/controller.ts";
import { canResumeTask, executionModeLabel } from "../../superagent/routing.ts";
import type { SuperagentConnection } from "../../superagent/local-client.ts";
import { STATE_HEARTBEAT_MS, TUI_CHAT_PAGE_SIZE, type ChatHistoryPage, type ChatMessage, type CloneDetail, type CloneSummary, type ControllerEfforts, type ControllerModelCatalog, type ControllerModelRefresh, type DispatchReceipt, type LocalSnapshot, type ShutdownConfirmation, type SuperagentPermissions, type TaskCommand, type TaskDetail, type TaskFile, type TaskHistoryPage, type TaskQuestionAnswer } from "../../superagent/local-protocol.ts";
import type { ProjectRegistration } from "../../superagent/state.ts";
import { sendSuperagentInput } from "../superagent-commands.ts";
import { agentTaskStatusLabel } from "./activity.ts";
import { line, type SidebarAction } from "./format.ts";
import type { TuiCommandPanel, TuiEntry } from "./types.ts";

export type TuiSuperagentOptions = { connection: SuperagentConnection; initial: LocalSnapshot; permissions: SuperagentPermissions; openingProject?: ProjectRegistration };
type Reader = NonNullable<TuiCommandPanel["controllerReader"]>;
type Tab = "overview" | "children" | "projects" | "clones" | "files" | "approvals" | "activity";

function taskTone(status: string, control?: string) {
  if (control === "paused" || status === "partial") return "dim";
  if (control || status === "queued" || status === "blocked") return "warning";
  if (status === "running") return "running";
  if (status === "completed") return "success";
  return status === "failed" ? "danger" : "dim";
}

function executionStatus(task: TaskDetail["task"]) {
  return task.control ? { paused: "已暂停", pausing: "暂停中", resuming: "等待继续", guiding: "引导中", stopping: "停止中" }[task.control]
    : taskStatusLabel(task.status);
}

function cloneStatus(clone: CloneSummary) {
  if (clone.status === "retired") return clone.running ? "收尾中" : "已回收";
  if (clone.status === "paused") return clone.running ? "暂停接单" : "已暂停";
  return clone.running ? "运行中" : clone.queued ? "排队中" : "待命";
}

function cloneScheduleText(clone: CloneSummary) {
  if (!clone.schedule) return "";
  const { time, weekday } = clone.schedule;
  return (weekday === undefined ? "每天" : "每周" + "日一二三四五六"[weekday]) + " " + time;
}

export function superagentChatEntries(messages: ChatMessage[], conversationId?: string): TuiEntry[] {
  return messages.map((message, index) => ({
    id: `controller-chat-${conversationId ? conversationId + "-" : ""}${message.id ?? index}`,
    kind: message.role, title: message.role === "user" ? "你" : "主控",
    body: stripVTControlCharacters(message.content),
    ...(message.timelineLabel ? { timelineLabel: stripVTControlCharacters(message.timelineLabel) } : {}),
  }));
}

export function superagentEntries(snapshot: LocalSnapshot): TuiEntry[] {
  const pending = snapshot.pending;
  return [
    ...superagentChatEntries(snapshot.conversation, snapshot.conversationId),
    ...(pending ? [pending.prompt, ...(pending.additionalPrompts ?? [])].map((prompt, index) =>
      ({ id: `controller-chat-pending-${pending.id}-${index}`, kind: "user", title: "你", body: stripVTControlCharacters(prompt) })) : []),
    ...snapshot.notices.slice(-5).map((notice, index) => ({
      id: "controller-notice-" + index, kind: "system", title: stripVTControlCharacters(notice)
    }))
  ];
}

export function mergeSuperagentEntries(previous: TuiEntry[], snapshot: LocalSnapshot): TuiEntry[] {
  const remote = superagentEntries(snapshot);
  const byId = new Map(remote.map((entry) => [entry.id, entry]));
  const previousIds = new Set(previous.map(({ id }) => id));
  const firstExisting = remote.findIndex(({ id }) => id?.startsWith("controller-chat-") &&
    !id.startsWith("controller-chat-pending") && previousIds.has(id));
  const older = firstExisting > 0 ? remote.slice(0, firstExisting) : [];
  for (const entry of older) byId.delete(entry.id);
  const merged: TuiEntry[] = [];
  for (const entry of previous) {
    if (!entry.id?.startsWith("controller-")) {
      merged.push(entry);
      continue;
    }
    if (entry.id.startsWith("controller-chat-pending") || entry.id.startsWith("controller-notice-")) continue;
    const updated = byId.get(entry.id);
    if (updated) {
      if (entry.id === remote[firstExisting]?.id) merged.push(...older);
      merged.push({ ...updated, expanded: entry.expanded });
      byId.delete(entry.id);
    }
  }
  return [...merged, ...byId.values()];
}

export function projectAuthorizationPanel(project: ProjectRegistration, turnId?: string): TuiCommandPanel {
  return {
    kind: "side-detail",
    dialog: "confirm",
    projectAuthorizationTurnId: turnId,
    title: "授权项目完全访问？",
    lines: [
      line(stripVTControlCharacters(project.cwd)),
      line("授权后，后续分身可自动读写文件、执行命令和访问网络，操作可能超出项目目录。")
    ],
    actions: [{ label: "[授权]", kind: "controller-authorize", value: project.id }]
  };
}

function controllerReaderPanel(reader: Reader): Pick<TuiCommandPanel, "controllerReader" | "dialog" | "kind" | "taskId"> {
  return {
    controllerReader: reader,
    dialog: reader.kind === "approval" ? "confirm" : reader.kind === "file" ? "info" : undefined,
    kind: reader.kind === "child" ? "agent-live" : "side-detail",
    taskId: reader.id
  };
}

// In silent mode React can retain even no-op updates until the next render.
// Compare before dispatch so the queue never holds a closure per poll.
function usePolledState<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const latest = useRef(initial);
  const update = useCallback((next: T) => {
    if (isDeepStrictEqual(latest.current, next)) return false;
    latest.current = next;
    setValue(next);
    return true;
  }, []);
  return [value, update, latest] as const;
}

export function useSuperagentState(options: TuiSuperagentOptions | undefined, cwd: string, reader: Reader | undefined,
  updatePanel: Dispatch<SetStateAction<TuiCommandPanel | null>>, exit: () => void,
  sidebarScroll: { offset: { current: number }; setOffset: (offset: number) => void }) {
  const connection = options?.connection;
  const [snapshot, setSnapshot, latestSnapshot] = usePolledState(options?.initial);
  const [browsed, setBrowsed] = useState<ChatHistoryPage>();
  const browsing = useRef(false);
  const [modelCatalog, setModelCatalog] = useState<ControllerModelCatalog>();
  const [tab, setTab] = useState<Tab>("overview");
  const listOffsets = useRef<Partial<Record<Tab, number>>>({});
  const [cloneProjectId, setCloneProjectId] = useState("");
  const [cloneDetail, setCloneDetail] = usePolledState<CloneDetail | undefined>(undefined);
  const [taskId, setTaskId] = useState("");
  const [detail, setDetail] = usePolledState<TaskDetail | undefined>(undefined);
  const [detailError, setDetailError] = usePolledState<{ taskId: string; message: string } | undefined>(undefined);
  const [childParents, setChildParents] = usePolledState<string[] | undefined>(undefined);
  const [childParentsError, setChildParentsError] = usePolledState(false);
  const [fileParents, setFileParents] = usePolledState<string[] | undefined>(undefined);
  const [fileParentsError, setFileParentsError] = usePolledState(false);
  const [files, setFiles] = usePolledState<TaskFile[] | undefined>(undefined);
  const [feedback, setFeedback] = useState<{ text: string; tone: "success" | "warning" | "danger" | "dim" }>();
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(undefined), feedback.tone === "danger" ? 5000 : 2200);
    return () => clearTimeout(timer);
  }, [feedback]);
  const [disconnected, setDisconnected] = usePolledState(false);
  const notify = (text: string, tone: "success" | "warning" | "dim" = "dim") =>
    setFeedback(text ? { text, tone } : undefined);
  const [pendingActionStatus, setPendingActionStatus] = useState("");
  const pendingActions = useRef(new Map<string, string>());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pendingId = useRef("");
  const seenProjectOpening = useRef("");
  const report = (error: unknown) => setFeedback({ text: redactText(error instanceof Error ? error.message : String(error)), tone: "danger" });
  function patchSnapshot(patch: (current: LocalSnapshot) => LocalSnapshot) {
    if (latestSnapshot.current) setSnapshot(patch(latestSnapshot.current));
  }
  const acceptSnapshot = useCallback((next: LocalSnapshot) => {
    const current = latestSnapshot.current;
    if (next.stateRevision !== undefined && current?.stateRevision !== undefined && next.stateRevision < current.stateRevision) return;
    if (next.conversationId === current?.conversationId && (next.chatRevision ?? 0) < (current?.chatRevision ?? 0)) return;
    // Tasks, approvals and connection status can change without a chat revision.
    if (!setSnapshot(next)) return;
    setBrowsed((current) => {
      if (!current || current.conversationId !== next.conversationId) return undefined;
      const existing = new Set(current.messages.map(({ id }) => id));
      const additional = next.conversation.filter(({ id }) => !existing.has(id));
      return additional.length ? { ...current, messages: [...current.messages, ...additional] } : current;
    });
  }, [latestSnapshot, setSnapshot]);

  const loaded = browsed?.conversationId === snapshot?.conversationId ? browsed : undefined;
  const transcriptSnapshot = useMemo(() => loaded && snapshot ? { ...snapshot, conversation: loaded.messages } : snapshot, [loaded, snapshot]);
  const historyBefore = loaded ? loaded.before : snapshot?.historyBefore;
  const readHistoryPage = useCallback((before: number) => connection?.call<ChatHistoryPage>({
    action: "history-page", value: String(before), historyLimit: TUI_CHAT_PAGE_SIZE
  }, AbortSignal.timeout(5000)), [connection]);
  const loadOlder = useCallback(async () => {
    if (!connection || !snapshot?.conversationId || historyBefore == null || browsing.current) return;
    browsing.current = true;
    try {
      const page = await readHistoryPage(historyBefore);
      const latest = latestSnapshot.current;
      if (page?.conversationId !== snapshot.conversationId || latest?.conversationId !== snapshot.conversationId) return;
      setBrowsed((current) => ({ ...page, messages: [...page.messages, ...(current?.messages ?? latest.conversation)] }));
    } catch (error) {
      report(error);
    } finally {
      browsing.current = false;
    }
  }, [connection, historyBefore, latestSnapshot, readHistoryPage, snapshot]);

  useEffect(() => {
    if (!connection) return;
    let revision = options?.initial.chatRevision;
    let stateRevision = options?.initial.stateRevision;
    let interval = revision === undefined ? 550 : 0;
    return poll((signal) => stateRevision !== undefined && connection.watchState
      ? connection.watchState(stateRevision, signal) : connection.snapshot(signal, revision), (value) => {
      if (value === null) return;
      stateRevision = value.stateRevision;
      revision = value.chatRevision;
      interval = revision === undefined ? (value.pending ? 150 : 550) : 0;
      acceptSnapshot(value);
      setDisconnected(false);
    }, () => {
      revision = stateRevision = undefined;
      interval = 550;
      setDisconnected(true);
    }, () => interval, () => stateRevision !== undefined && connection.watchState ? STATE_HEARTBEAT_MS + 5000 : 5000);
  }, [acceptSnapshot, connection, options?.initial.chatRevision, options?.initial.stateRevision, setDisconnected]);

  useEffect(() => {
    const opening = snapshot?.projectOpening;
    if (!opening) {
      seenProjectOpening.current = "";
      updatePanel((panel) => panel?.projectAuthorizationTurnId ? null : panel);
      return;
    }
    const key = opening.turnId + ":" + opening.project.id;
    if (options?.permissions.readonly || seenProjectOpening.current === key) return;
    seenProjectOpening.current = key;
    updatePanel(projectAuthorizationPanel(opening.project, snapshot.pending?.id === opening.turnId ? opening.turnId : undefined));
  }, [snapshot?.projectOpening, snapshot?.pending, options?.permissions.readonly, updatePanel]);

  const readingExecution = reader?.kind === "task" || reader?.kind === "child";
  const selectedTask = snapshot?.tasks?.find((item) => item.id === taskId);
  const followedTask = useRef("");
  const { setOffset } = sidebarScroll;
  useEffect(() => {
    // Only follow live activity. Opening a completed task is a request to read its history.
    if (tab !== "activity") {
      followedTask.current = "";
    } else if (selectedTask?.status === "running" || selectedTask?.status === "queued") {
      followedTask.current = taskId;
    } else if (taskId && followedTask.current === taskId && !readingExecution &&
      (selectedTask?.status === "completed" || !selectedTask)) {
      // Older running tasks can fall off the first history page on completion.
      followedTask.current = "";
      setTab("overview");
      setOffset(0);
      setTaskId("");
      setDetail(undefined);
      setFiles(undefined);
    }
  }, [tab, taskId, selectedTask?.status, readingExecution, setOffset, setDetail, setFiles]);
  const detailTaskId = reader?.kind === "task" ? reader.id : taskId;
  // Idle panels need one read per state change. Active work and legacy
  // services still need independent refreshes for streaming detail.
  const idleRevision = !snapshot?.activeTasks && !snapshot?.pending && !snapshot?.taskReportDraft
    ? snapshot?.stateRevision : undefined;
  useEffect(() => {
    if (!connection || !detailTaskId) return;
    return poll((signal) => connection.call<TaskDetail>({ action: "task", value: detailTaskId, id: readingExecution ? "detail" : "view" }, signal),
      (value) => { setDetail(value); setDetailError(undefined); },
      (error) => {
        const message = redactText(error instanceof Error ? error.message : String(error));
        setDetailError({ taskId: detailTaskId, message });
      }, idleRevision === undefined ? 550 : null);
  }, [connection, detailTaskId, readingExecution, setDetail, setDetailError, idleRevision, disconnected]);

  const viewingChildren = tab === "children" && detail?.task.id === taskId && Boolean(detail.children?.length);
  const hasTaskSessions = Boolean(snapshot?.tasks?.some((task) => task.sessionId));
  const listingChildParents = tab === "children" && !viewingChildren && hasTaskSessions;
  useEffect(() => {
    if (!connection || !listingChildParents) return;
    return poll((signal) => connection.call<string[]>({ action: "child-task-parents" }, signal),
      (ids) => {
        setChildParents(ids);
        setChildParentsError(false);
      },
      (error) => { setChildParentsError(true); report(error); }, idleRevision === undefined ? 1500 : null);
  }, [connection, listingChildParents, setChildParents, setChildParentsError, idleRevision, disconnected]);

  const listingFileParents = tab === "files" && !files?.length && hasTaskSessions;
  useEffect(() => {
    if (!connection || !listingFileParents) return;
    return poll((signal) => connection.call<string[]>({ action: "file-task-parents" }, signal),
      (ids) => {
        setFileParents(ids);
        setFileParentsError(false);
      },
      (error) => { setFileParentsError(true); report(error); }, idleRevision === undefined ? 1500 : null);
  }, [connection, listingFileParents, setFileParents, setFileParentsError, idleRevision, disconnected]);

  const readingFiles = tab === "files" || reader?.kind === "file";
  useEffect(() => {
    if (!connection || !taskId || !readingFiles) return;
    return poll((signal) => connection.call<TaskFile[]>({ action: "task-files", value: taskId }, signal), setFiles, report,
      idleRevision === undefined ? 1200 : null);
  }, [connection, taskId, readingFiles, setFiles, idleRevision, disconnected]);

  useEffect(() => {
    if (!reader || reader.kind === "clone") return;
    const taskDetail = detail?.task.id === detailTaskId ? detail : undefined;
    const error = detailError?.taskId === detailTaskId ? detailError?.message : undefined;
    const child = taskDetail?.children?.find((item) => item.id === reader.id);
    const approval = snapshot?.approvals?.find((item) => item.id === reader.id);
    const generalAccess = approval?.kind === "general-access";
    const approvalTask = approval && snapshot?.tasks?.find(item => item.id === approval.taskId)?.title;
    const file = files?.find((item) => item.path === reader.id);
    const task = snapshot?.tasks?.find((item) => item.id === reader.id);
    const title = reader.kind === "child" ? child?.title || child?.profile || "子智能体详情"
      : reader.kind === "approval" ? (generalAccess ? "授权通用任务完全访问？" : "审批详情") : reader.kind === "file" ? "文件路径" : task?.title ?? taskDetail?.task.title ?? task?.project ?? "分身详情";
    const text = reader.kind === "child" ? (child ? [agentTaskStatusLabel(child.status), "模型 · " + (child.model || "未记录")] : [taskDetail ? "没有已保存的子智能体详情" : "正在读取子智能体…"])
      : reader.kind === "approval" ? [approvalTask, approval?.preview ?? "该审批已处理。"]
        : reader.kind === "file" ? [file?.path ?? "该文件已不可用。"]
          : taskDetail ? [executionStatus(taskDetail.task), "模型 · " + ([taskDetail.task.worker?.provider, taskDetail.task.worker?.model, taskDetail.task.worker?.effort].filter(Boolean).join(" · ") || "未记录"), taskDetail.task.reason] : ["正在读取任务…"];
    const output = reader.kind === "child" ? child?.output : reader.kind === "task" ? taskDetail?.output : undefined;
    const status = reader.kind === "child" ? child?.status : taskDetail?.task.status;
    const actions: NonNullable<TuiCommandPanel["actions"]> = [];
    const parent = taskDetail?.task;
    if (parent && reader.kind === "task") {
      const value = parent.id;
      if (parent.status === "running" && !options?.permissions.readonly && (!parent.control || parent.control === "paused")) {
        actions.push({ label: "[引导会话]", kind: "controller-guide", value },
          parent.control === "paused" ? { label: "[继续]", kind: "controller-resume", value }
            : { label: "[暂停]", kind: "controller-pause", value });
      }
      if (parent.status === "running" || parent.status === "queued") {
        if (parent.control !== "stopping") actions.push({ label: "[停止任务]", kind: "controller-halt", value });
      } else if (canResumeTask(parent) && !options?.permissions.readonly && !taskDetail?.archiveOnly) {
        actions.push({ label: "[接续任务]", kind: "controller-reopen", value });
      }
    } else if (reader.kind === "child" && child?.stoppable) {
      actions.push({ label: "[停止子任务]", kind: "controller-child-halt", value: child.id });
    }
    const operations = reader.kind === "child" ? child?.operations : reader.kind === "task" ? taskDetail?.operations : undefined;
    updatePanel((previous) => previous?.controllerReader === reader ? {
      ...previous,
      ...controllerReaderPanel(reader),
      title,
      lines: [
        ...(readingExecution && parent ? [
          line("◆  " + [reader.kind === "child" ? child?.profile || "子智能体" : parent.route || parent.mode === "high"
            ? executionModeLabel(parent) : parent.cloneId ? "克隆体维护" : "影分身",
            reader.kind === "child" ? parent.title : task?.project, parent.id.slice(0, 8)].filter(Boolean).join("  ·  "), false, "yellow", { bold: true })
        ] : []),
        ...(readingExecution && error ? [line("无法读取任务详情 · " + stripVTControlCharacters(error).replace(/[\r\n]+/g, " "), false, "yellow")] : []),
        ...(readingExecution && error && !taskDetail ? [] : text.flatMap((value) => value ? stripVTControlCharacters(value).split(/\r?\n/).map((row) => line(row)) : [])),
        ...(reader.kind === "task" && taskDetail?.activity && !taskDetail.activity.startsWith("工具 · ") ? [line("› " + taskDetail.activity, false, "yellow")] : []),
        ...(reader.kind === "child" && child?.progress ? [line("› " + child.progress, true)] : []),
        ...(reader.kind === "task" && taskDetail?.children?.length ? [
          line(""), line("◇  子智能体  " + taskDetail.children.length, false, "yellow", { bold: true }),
          ...taskDetail.children.map((item, index, items) => line((index === items.length - 1 ? "└─ " : "├─ ") +
            [item.title || item.profile, agentTaskStatusLabel(item.status), item.model].filter(Boolean).join("  ·  ")))
        ] : []),
        ...(readingExecution && taskDetail?.archiveOnly ? [line("项目目录不可用，仅显示已保存的详情", true)] : []),
        ...(readingExecution && status && operations ? [
          line(""),
          line("◇  操作记录  " + operations.length, false, "yellow", { bold: true }),
          ...(operations?.length ? operations.flatMap((item, index) => [
            line([String(index + 1).padStart(2, "0"), item.at ? new Date(item.at).toLocaleTimeString() : "", item.label, item.status]
              .filter(Boolean).join(" · "), false, "yellow"),
            ...(item.detail ? stripVTControlCharacters(item.detail).split(/\r?\n/).map((row) => line("  │ " + row, true)) : [])
          ]) : [line(status === "running" || status === "queued" ? "暂无操作" : "没有可用的操作记录", true)]),
        ] : []),
        ...(output ? [line(""), line(status === "running" ? "◆  当前输出" : "◆  任务结果", false, "yellow", { bold: true }), line(stripVTControlCharacters(output), false, undefined, {
          markdown: { streaming: status === "running" || status === "queued" }
        })] : [])
      ],
      actions: approval && reader.kind === "approval" ? generalAccess ? [
        { label: "[仅工作区]", kind: "controller-decision", value: "workspace" },
        { label: "[授权]", kind: "controller-decision", value: "full" }
      ] : [
        { label: "[拒绝]", kind: "controller-decision", value: "deny" },
        { label: "[允许]", kind: "controller-decision", value: "approve" }
      ] : actions.length ? actions : undefined
    } : previous);
  }, [reader, detail, detailError, detailTaskId, files, snapshot, updatePanel, readingExecution]);

  const cloneReaderId = reader?.kind === "clone" ? reader.id : "";
  useEffect(() => {
    if (!connection || !cloneReaderId) return;
    return poll((signal) => connection.call<CloneDetail>({ action: "clone-detail", value: cloneReaderId }, signal),
      setCloneDetail, report, idleRevision === undefined ? 550 : null);
  }, [connection, cloneReaderId, setCloneDetail, idleRevision, disconnected]);

  function showClone(clone: CloneSummary) {
    setCloneDetail(undefined);
    updatePanel({ ...controllerReaderPanel({ kind: "clone", id: clone.id }), title: clone.name, lines: [] });
  }

  useEffect(() => {
    if (!cloneReaderId) return;
    const loaded = cloneDetail?.clone.id === cloneReaderId ? cloneDetail : undefined;
    const clone = loaded?.clone ?? snapshot?.clones?.find((item) => item.id === cloneReaderId);
    if (!clone) return;
    const writable = !options?.permissions.readonly;
    const actions: TuiCommandPanel["actions"] = [];
    if (clone.status === "active") actions.push({ label: "[立即运行]", kind: "controller-clone-run", value: clone.id });
    if (writable && clone.status !== "retired") actions.push({ label: "[管理]", kind: "controller-clone-manage", value: clone.id });
    if (loaded?.tasksBefore) actions.push({ label: "[更早]", kind: "controller-task-history", value: loaded.tasksBefore });
    const schedule = cloneScheduleText(clone);
    updatePanel((previous) => previous?.controllerReader?.kind === "clone" && previous.controllerReader.id === cloneReaderId ? {
      ...previous, title: clone.name, actions,
      lines: [
        line(cloneStatus(clone) + (clone.queued ? ` · 排队 ${clone.queued}` : "")),
        line("配置模型 · " + (clone.model || "未记录")),
        ...clone.duty.split(/\r?\n/).map((row) => line(row)),
        ...(schedule ? [line("定时 · " + schedule + (clone.nextRunAt ? " · 下次 " + new Date(clone.nextRunAt).toLocaleString() : ""))] : []),
        ...(loaded?.progress ? [line(""), line("上次进度", false, "cyan"),
          ...loaded.progress.split(/\r?\n/).map((row) => line(row))] : []),
        ...(loaded?.tasks.length ? [line(""), line("任务历史", false, "cyan"),
          ...loaded.tasks.map((task) => line(`[${task.title ?? clone.name}] · ${taskStatusLabel(task.status)} · ${new Date(task.createdAt).toLocaleString()}`,
            false, "cyan", { sidebarAction: { kind: "controller-clone-task", value: task.id } }))] : []),
        ...(!loaded ? [line("正在读取详情…", true)] : [])
      ],
    } : previous);
  }, [cloneReaderId, cloneDetail, snapshot?.clones, options?.permissions.readonly, updatePanel]);

  if (!options || !connection || !snapshot) return null;
  const tasks = snapshot.tasks ?? [];
  const projects = snapshot.projects ?? [];
  const clones = snapshot.clones ?? [];
  const currentProject = projects.find((item) => item.id === snapshot.currentProjectId);
  const showingChildTask = tab === "children" && selectedTask && (viewingChildren || childParents?.includes(taskId));
  const showingFileTask = tab === "files" && selectedTask && Boolean(files?.length);
  const showingTask = showingChildTask || showingFileTask;
  const active = tasks.filter((item) => item.status === "running" || item.status === "queued");
  const recent = tasks.filter((item) => item.status !== "running" && item.status !== "queued");
  const questions = snapshot.questions ?? [];
  const target = (kind: SidebarAction["kind"], value: string) => ({ sidebarAction: { kind, value } });
  const tabs = [
    { value: "overview", label: "总览" }, { value: "children", label: "子智能体" },
    { value: "projects", label: "项目" }, { value: "files", label: "文件" }
  ];
  const taskRows = (items: typeof tasks, showProject = true) => items.flatMap((item) => {
    const action = { ...target(tab === "activity" ? "controller-activity" : "controller-task", item.id), sidebarSelected: item.id === taskId };
    const waiting = questions.some((question) => question.taskId === item.id) ? "待确认"
      : snapshot.approvals?.some((approval) => approval.taskId === item.id) ? "待审批" : undefined;
    const color = waiting ? "warning" : taskTone(item.status, item.control);
    return [line(item.title || item.project || "任务 " + item.id.slice(0, 8), !showProject, undefined, {
      ...action, sidebarStatus: { label: waiting ?? executionStatus(item), color }
    }), ...(showProject && item.title && item.project ? [line("  " + item.project, true, undefined, action)] : [])];
  });
  const title = {
    overview: "", projects: "", approvals: "待审批",
    activity: selectedTask?.cloneId || selectedTask?.cloneTask ? "克隆体任务" : "影分身过程", children: "", files: "", clones: ""
  }[tab];
  const rows = title ? [line(title, false, undefined, { bold: true })] : [];
  const section = (label: string) => line(label, true, undefined, { bold: true, sidebarDivider: true });
  const cloneProject = projects.find((item) => item.id === cloneProjectId);
  const generalClones = cloneProjectId === "general";
  const generalLink = line("[通用克隆体]", false, "cyan", target("controller-clones", "general"));
  const pinned = tab === "overview"
    ? [
      ...(currentProject ? [line("当前项目  " + currentProject.name, false, undefined, { ...target("controller-tab", "projects"), bold: true })] : []),
      ...(snapshot.clones ? [generalLink] : []),
      ...(snapshot.tasksBefore ? [line("[更早]  任务历史", false, "cyan", target("controller-task-history", snapshot.tasksBefore))] : []),
    ]
    : tab === "clones" && (generalClones || cloneProject) ? [
      generalClones ? line("[总览] 通用克隆体", false, undefined, target("controller-tab", "overview"))
        : line("[项目] " + cloneProject?.name, false, undefined, target("controller-tab", "projects")),
      ...(!options.permissions.readonly ? [line("[＋ 新建克隆体]", false, "cyan", target("controller-clone-new", cloneProjectId))] : [])
    ] : [];
  const appendChildren = () => {
    const children = detail?.children ?? [];
    for (const child of children) {
      const action = target("controller-child", child.id);
      rows.push(line(child.title || child.profile, false, undefined, { ...action,
        sidebarStatus: { label: agentTaskStatusLabel(child.status), color: taskTone(child.status) }
      }));
      if (child.progress) rows.push(line("  " + child.progress, true, undefined, action));
    }
    if (!detail) rows.push(line("正在读取任务…", true));
  };
  if (tab === "overview") {
    if (questions.length || snapshot.pendingApprovals) rows.push(section("待你处理"));
    if (snapshot.pendingApprovals) rows.push(line("待审批 " + snapshot.pendingApprovals, false, "yellow", target("controller-tab", "approvals")));
    rows.push(...questions.map((question) => line(question.title, false, undefined, {
      ...target("controller-question", question.id), sidebarStatus: { label: "待确认", color: "warning" }
    })));
    if (active.length) rows.push(section("在途任务 " + active.length));
    rows.push(...(active.length ? taskRows(active) : [line("暂无在途任务", true)]));
    const general = recent.filter(item => item.scope === "general");
    const projectTasks = recent.filter(item => item.scope !== "general");
    if (general.length) rows.push(section("通用任务"), ...taskRows(general, false));
    if (projectTasks.length) rows.push(section(general.length ? "近期项目任务" : "近期任务"), ...taskRows(projectTasks, false));
  } else if (tab === "projects") {
    for (const project of projects) {
      const current = project.id === currentProject?.id;
      rows.push(line((current ? "› " : "  ") + project.name, false, undefined, {
        ...target("controller-project", project.id), sidebarSelected: current,
        sidebarStatus: project.fullAccessGranted ? { label: "完全访问", color: "danger" } : { label: "待授权" }
      }));
      if (current && snapshot.clones) rows.push(line("    [克隆体]", false, "cyan", target("controller-clones", project.id)));
      rows.push(line("    [取消注册]", true, undefined, target("controller-remove-project", project.id)));
    }
    if (snapshot.clones) rows.push(generalLink);
    if (!projects.length) rows.push(line("暂无项目", true));
  } else if (tab === "clones") {
    const projectClones = clones.filter((clone) => generalClones ? clone.scope === "general" : clone.projectId === cloneProjectId);
    for (const clone of projectClones.slice().sort((a, b) => Number(a.status === "retired") - Number(b.status === "retired"))) {
      rows.push(line(clone.name, false, undefined, { ...target("controller-clone-detail", clone.id),
        sidebarStatus: { label: cloneStatus(clone), color: clone.status !== "active" ? "dim" : clone.running ? "running" : clone.queued ? "warning" : "dim" } }));
    }
    if (!projectClones.length) rows.push(line("暂无克隆体", true));
  } else if (tab === "approvals") {
    rows.push(...(snapshot.approvals?.length ? snapshot.approvals.map((item) =>
      line(item.kind === "general-access" ? "通用任务 · 完全访问" : `#${item.id} ${item.project} · ${item.tool}`, false, undefined, target("controller-approval", item.id)))
      : [line(snapshot.pendingApprovals ? "审批详情暂不可用" : "暂无待审批", true)]));
  } else if (tab === "activity") {
    if (selectedTask) rows.push(...taskRows([selectedTask]), line(selectedTask.cloneId || selectedTask.cloneTask ? "[查看任务详情]" : "[查看分身详情]", false, undefined, target("controller-reader", taskId)));
    if (detail?.activity) rows.push(line(detail.activity, true, undefined, target("controller-activity", taskId)));
    if (detail?.children?.length) rows.push(section("子智能体"));
    appendChildren();
  } else if (tab === "children") {
    if (showingChildTask && selectedTask) {
      rows.push(line("[切换任务]", false, undefined, target("controller-task", "")), line(selectedTask.title ?? selectedTask.project ?? selectedTask.id));
      appendChildren();
    } else {
      const parents = [...active, ...recent].filter((task) => childParents?.includes(task.id));
      rows.push(...(parents.length ? taskRows(parents) : [line(!listingChildParents ? "暂无子智能体"
        : childParentsError ? "无法读取子智能体" : childParents ? "暂无子智能体" : "正在读取子智能体…", true)]));
    }
  } else if (!selectedTask || !files?.length) {
    const parents = [...active, ...recent].filter((task) => fileParents?.includes(task.id));
    rows.push(...(parents.length ? taskRows(parents) : [line(!listingFileParents ? "暂无文件"
      : fileParentsError ? "无法读取文件列表" : fileParents ? "暂无文件" : "正在读取文件列表…", true)]));
  } else {
    rows.push(line("[切换任务]", false, undefined, target("controller-task", "")), line(selectedTask.title ?? selectedTask.project ?? selectedTask.id));
    for (const group of ["delivered", "inProcess"] as const) {
      const listed = files.filter((item) => item[group]);
      if (!listed.length) continue;
      rows.push(section(group === "delivered" ? "交付文件" : "过程文件"));
      rows.push(...listed.map((item) => line(item.relativePath, false, undefined, target("controller-file", item.path))));
    }
  }
  for (const row of [...pinned, ...rows]) row.text = stripVTControlCharacters(row.text).replace(/[\r\n\t]/g, " ");

  function changeTab(next: Tab, restore = false) {
    if (next === tab) return;
    if (!showingTask) listOffsets.current[tab] = sidebarScroll.offset.current;
    setTab(next);
    sidebarScroll.setOffset(restore ? listOffsets.current[next] ?? 0 : 0);
  }

  function selectTask(id: string) {
    if (tab === "children" || tab === "files") {
      if (id === taskId) return;
      if (id && !showingTask) listOffsets.current[tab] = sidebarScroll.offset.current;
      sidebarScroll.setOffset(id ? 0 : listOffsets.current[tab] ?? 0);
    } else {
      changeTab("activity");
    }
    if (taskId !== id) {
      setTaskId(id);
      setDetail(undefined);
      setFiles(undefined);
    }
  }

  function backSidebar() {
    if (showingTask) selectTask("");
    else if (tab === "clones") changeTab(generalClones ? "overview" : "projects", true);
    else if (tab !== "overview") changeTab("overview", true);
    else return false;
    return true;
  }

  async function submit(prompt: string) {
    if (!options || !connection) return;
    const id = randomUUID();
    const slash = prompt.startsWith("/");
    setFeedback(undefined);
    if (!slash) pendingId.current = id;
    try {
      const result = await sendSuperagentInput(connection, prompt, {
        cwd, permissions: options.permissions, id, steer: true,
        onProjectOpened(project) {
          if (!project.fullAccessGranted && !options.permissions.readonly) updatePanel(projectAuthorizationPanel(project));
        }
      });
      const next = await connection.snapshot(AbortSignal.timeout(2000)).catch(() => null);
      if (next) acceptSnapshot(next);
      const newest = next?.conversation.slice().reverse() ?? [];
      const sent = newest.findIndex((message) => message.role === "user" && message.content === prompt);
      if (slash || pendingId.current === id) {
        const label = !slash && sent > 0 ? newest[sent - 1]?.timelineLabel : undefined;
        if (label) notify(label, label.startsWith("批量派发") ? "warning" : label.startsWith("派发 ") ? "success"
          : /」(?:已排队|待确认并发)(?: · |$)/u.test(label) ? "warning" : "dim");
      }
      return slash ? result : undefined;
    } catch (error) {
      if (!slash && pendingId.current === id) report(error);
      throw error;
    } finally {
      if (pendingId.current === id) pendingId.current = "";
    }
  }

  async function mutateClone(input: Record<string, unknown>) {
    if (!connection || !options) return false;
    try {
      const result = await connection.call<{ message: string }>({ action: "clone-action", clone: input, permissions: options.permissions },
        AbortSignal.timeout(5000));
      notify(result.message);
      const next = await connection.snapshot(AbortSignal.timeout(2000)).catch(() => null);
      if (next) acceptSnapshot(next);
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  }

  async function runClone(id: string, objective: string) {
    if (!connection || !options) return;
    try {
      const result = await connection.call<DispatchReceipt>({ action: "clone-run", value: id, id: objective, permissions: options.permissions },
        AbortSignal.timeout(5000));
      notify(dispatchStatusText(result), result.status === "starting" ? "success" : "warning");
    } catch (error) { report(error); }
  }

  async function control(command: TaskCommand) {
    if (!connection || !options) return;
    try {
      const message = await connection.call<string>({ action: "task-control", command, permissions: options.permissions }, AbortSignal.timeout(10000));
      notify(message);
    } catch (error) { report(error); }
  }

  async function select(kind: SidebarAction["kind"], id: string, returnTo?: TuiCommandPanel["returnTo"]) {
    if (!connection) return;
    const progress = PROJECT_ACTION_STATUS[kind];
    const actionKey = kind + ":" + id;
    if (progress) {
      if (pendingActions.current.has(actionKey)) return;
      pendingActions.current.set(actionKey, progress);
      setPendingActionStatus(progress);
      setFeedback(undefined);
    }
    try {
      if (kind === "controller-child-halt") await control({ action: "stop", taskId: detailTaskId, childId: id });
      else if (kind === "controller-pause" || kind === "controller-resume" || kind === "controller-halt") {
        await control({ action: kind === "controller-pause" ? "pause" : kind === "controller-resume" ? "resume" : "stop", taskId: id });
      }
      else if (kind === "controller-sidebar") setSidebarOpen((value) => !value);
      else if (kind === "controller-tab") changeTab(id as Tab);
      else if (kind === "controller-clones") {
        setCloneProjectId(id);
        changeTab("clones");
      } else if (kind === "controller-clone-detail") {
        const clone = clones.find((item) => item.id === id);
        if (clone) showClone(clone);
      } else if (kind === "controller-clone-task") {
        updatePanel({ ...controllerReaderPanel({ kind: "task", id }), returnTo, title: "正在读取…", lines: [] });
      } else if (kind === "controller-clone-manage") {
        const clone = clones.find((item) => item.id === id);
        if (!clone || clone.status === "retired") return;
        updatePanel({ kind: "side-detail", title: clone.name + " · 管理", lines: [line(cloneStatus(clone))],
          actions: [
            clone.status === "paused" ? { label: "[恢复]", kind: "controller-clone-resume", value: id }
              : { label: "[暂停]", kind: "controller-clone-pause", value: id },
            { label: "[定时]", kind: "controller-clone-schedule", value: id },
            ...(clone.schedule ? [{ label: "[取消定时]", kind: "controller-clone-clear-schedule" as const, value: id }] : []),
            ...(clone.running ? [{ label: "[停止任务]", kind: "controller-clone-stop" as const, value: id }] : []),
            { label: "[回收]", kind: "controller-clone-retire", value: id }
          ] });
      } else if (kind === "controller-clone-retire") {
        const clone = clones.find((item) => item.id === id);
        if (!clone || clone.status === "retired") return;
        updatePanel({ kind: "side-detail", dialog: "confirm", title: "回收「" + clone.name + "」？", lines: [
          ...(clone.running ? [line("当前任务会继续收尾。")] : []),
          ...(clone.queued ? [line(`取消 ${clone.queued} 项待执行任务。`)] : []),
          ...(clone.schedule ? [line("取消定时安排 · " + cloneScheduleText(clone))] : []),
          line("项目文件、工作记忆和历史记录会保留。")
        ], actions: [{ label: "[确认回收]", kind: "controller-clone-confirm", value: id }] });
      } else if (kind === "controller-clone-pause" || kind === "controller-clone-resume" ||
          kind === "controller-clone-clear-schedule" || kind === "controller-clone-confirm" || kind === "controller-clone-stop") {
        const action = kind === "controller-clone-confirm" ? "retire" : kind.replace("controller-clone-", "").replace(/-/g, "_");
        if (await mutateClone({ action, cloneId: id })) updatePanel(null);
      }
      else if (kind === "controller-project") {
        const project = await connection.call<ProjectRegistration>({ action: "select-project", value: id }, AbortSignal.timeout(5000));
        patchSnapshot((current) => ({ ...current, currentProjectId: project.id }));
        if (!project.fullAccessGranted && !options.permissions.readonly) updatePanel(projectAuthorizationPanel(project));
      } else if (kind === "controller-remove-project") {
        const project = projects.find((item) => item.id === id);
        if (!project) return;
        updatePanel({ kind: "side-detail", dialog: "confirm", title: "取消注册「" + stripVTControlCharacters(project.name) + "」？",
          lines: [line(stripVTControlCharacters(project.cwd)), line("项目文件、任务历史和工作记忆会保留。")],
          actions: [{ label: "[确认取消注册]", kind: "controller-unregister-project", value: id }] });
      } else if (kind === "controller-unregister-project") {
        const project = await connection.call<ProjectRegistration>({ action: "unregister", value: id }, AbortSignal.timeout(5000));
        updatePanel((panel) => panel?.actions?.some((item) => item.kind === kind && item.value === id) ? null : panel);
        notify("已取消注册 " + project.name);
        const next = await connection.snapshot(AbortSignal.timeout(2000)).catch(() => null);
        if (next) acceptSnapshot(next);
      } else if (kind === "controller-task") {
        selectTask(id);
      } else if (kind === "controller-close") {
        const confirmation = await connection.call<ShutdownConfirmation>({ action: "confirm-stop" }, AbortSignal.timeout(5000));
        updatePanel({ kind: "side-detail", dialog: "confirm", title: "关闭 SuperAgent 后台？",
          lines: [line(confirmation.activeTasks ? `关闭会中断 ${confirmation.activeTasks} 个在途任务。` : "关闭将停止主控后台。"),
            ...(snapshot?.conversationId ? [line("聊天历史按会话存储设置保留。")] : [line("当前主控对话将结束。")])],
          actions: [{ label: "[确认关闭]", kind: "controller-stop", value: confirmation.confirmation }] });
      } else if (kind === "controller-stop") {
        await connection.call({ action: "stop", value: id }, AbortSignal.timeout(5000));
        exit();
      } else if (kind === "controller-authorize" && !options.permissions.readonly) {
        const project = await connection.call<ProjectRegistration>({ action: "authorize-project", value: id }, AbortSignal.timeout(5000));
        patchSnapshot((current) => ({
          ...current, projects: current.projects?.map((item) => item.id === project.id ? project : item),
          projectOpening: current.projectOpening?.project.id === project.id ? undefined : current.projectOpening
        }));
        updatePanel((panel) => panel?.actions?.some((item) => item.kind === kind && item.value === id) ? null : panel);
        notify("已授权 " + project.name + " 完全访问", "success");
      } else if (kind === "controller-decision" && reader?.kind === "approval") {
        const general = snapshot?.approvals?.find(item => item.id === reader.id)?.kind === "general-access";
        if (general ? id !== "full" && id !== "workspace" : id !== "approve" && id !== "deny") return;
        const accepted = await connection.call<boolean>(general
          ? { action: "authorize-general", id: reader.id, value: id, permissions: options?.permissions }
          : { action: id, value: reader.id }, AbortSignal.timeout(5000));
        patchSnapshot((current) => withResolvedApproval(current, reader.id));
        const message = general ? (id === "full" ? "通用任务已授权完全访问" : "通用任务使用工作区权限")
          : id === "approve" ? "已批准，任务继续" : "已拒绝，决定已返回任务";
        notify(accepted ? message : "该审批已处理或取消", accepted && id !== "deny" ? "success" : "dim");
      } else {
        const readers = { "controller-reader": "task", "controller-child": "child", "controller-file": "file", "controller-approval": "approval" } as const;
        const readerKind = readers[kind as keyof typeof readers];
        if (readerKind) updatePanel({
          ...controllerReaderPanel({ kind: readerKind, id }), returnTo,
          title: "正在读取…", lines: []
        });
      }
    } catch (error) {
      report(error);
    } finally {
      if (progress) {
        pendingActions.current.delete(actionKey);
        setPendingActionStatus(Array.from(pendingActions.current.values()).at(-1) ?? "");
      }
    }
  }

  return {
    snapshot, transcriptSnapshot,
    loadOlder, readHistoryPage, modelCatalog, feedback, disconnected, pendingActionStatus, sidebarOpen,
    readTaskHistoryPage(before: string, cloneId?: string) {
      return connection.call<TaskHistoryPage>({ action: "task-history-page", value: before, id: cloneId }, AbortSignal.timeout(5000));
    },
    sidebar: { view: tab === "clones" ? (generalClones ? "overview" : "projects") : tab === "activity" ? "overview" : tab, tabs, pinned, rows }, submit, select, backSidebar,
    mutateClone, runClone, control,
    loadRoleModels() {
      return connection.call<ControllerModelCatalog>({ action: "models", value: "role" }, AbortSignal.timeout(5000));
    },
    async refreshModels() {
      const action = "refresh-models";
      if (pendingActions.current.has(action)) return;
      const progress = "正在刷新当前渠道的模型…";
      pendingActions.current.set(action, progress);
      setPendingActionStatus(progress);
      setFeedback(undefined);
      try {
        const result = await connection.call<ControllerModelRefresh | string>(
          { action, value: "picker", permissions: options.permissions }, AbortSignal.timeout(30000));
        // Older services return only the human-readable receipt.
        return typeof result === "string" ? { message: result, providerId: snapshot.modelProviderId ?? "", addedIds: [] } : result;
      } finally {
        pendingActions.current.delete(action);
        setPendingActionStatus(Array.from(pendingActions.current.values()).at(-1) ?? "");
      }
    },
    async loadModels(effortPicker = false, refreshed?: ControllerModelRefresh) {
      if (effortPicker) {
        const { current, levels } = await connection.call<ControllerEfforts>({ action: "efforts" }, AbortSignal.timeout(5000));
        const catalog: ControllerModelCatalog = {
          effortPicker, current: current ?? "",
          models: levels.map(id => ({ id, label: id, description: "", thinking: false, contextTokens: null }))
        };
        setModelCatalog(catalog);
        return catalog;
      }
      const catalog = await connection.call<ControllerModelCatalog>({ action: "models" }, AbortSignal.timeout(5000));
      if (refreshed?.addedIds.length) {
        const added = new Set(refreshed.addedIds);
        catalog.models = catalog.models.map(model => model.provider?.id === refreshed.providerId && added.has(model.id)
          ? { ...model, newlyAdded: true } : model);
      }
      setModelCatalog(catalog);
      return catalog;
    },
    cancelProjectAuthorization(id: string) {
      void connection.call({ action: "cancel-project-authorization", id }, AbortSignal.timeout(3000)).catch(report);
    },
    async answerQuestion(id: string, answer: TaskQuestionAnswer) {
      try {
        const accepted = await connection.call<boolean>({ action: "answer-question", value: id, answer }, AbortSignal.timeout(5000));
        patchSnapshot(current => ({ ...current, questions: current.questions?.filter(item => item.id !== id) }));
        const concurrency = snapshot.questions?.some((question) => question.id === id && question.kind === "concurrency");
        notify(!accepted ? "该问题已回答或取消" : concurrency
          ? answer.cancelled ? "已取消立即启动" : "已提交并发决定"
          : answer.cancelled ? "已取消回答，任务已收到" : "已提交回答，任务继续");
        return true;
      } catch (error) {
        report(error);
        return false;
      }
    },
    interrupt() {
      const id = snapshot?.pending?.id || pendingId.current;
      if (id) void connection.call({ action: "interrupt", id }, AbortSignal.timeout(3000)).catch(report);
    }
  };
}

function withResolvedApproval(snapshot: LocalSnapshot, id: string): LocalSnapshot {
  if (!snapshot.approvals?.some((approval) => approval.id === id)) return snapshot;
  return { ...snapshot, approvals: snapshot.approvals.filter((approval) => approval.id !== id),
    pendingApprovals: Math.max(0, snapshot.pendingApprovals - 1) };
}

const PROJECT_ACTION_STATUS: Partial<Record<SidebarAction["kind"], string>> = {
  "controller-project": "正在切换项目…",
  "controller-unregister-project": "正在取消注册…",
  "controller-close": "正在取得关闭确认…",
  "controller-stop": "正在关闭后台…",
  "controller-authorize": "正在授权项目…",
  "controller-decision": "正在提交审批…"
};

function poll<T>(read: (signal: AbortSignal) => Promise<T>, accept: (result: T) => void, onError: (error: unknown) => void,
  delay: number | null | (() => number) = 550, timeout = () => 5000) {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function tick() {
    let retry = false;
    try {
      const result = await read(AbortSignal.any([stop.signal, AbortSignal.timeout(timeout())]));
      if (!stop.signal.aborted) accept(result);
    } catch (error) {
      retry = true;
      if (!stop.signal.aborted) onError(error);
    } finally {
      if (!stop.signal.aborted && (delay !== null || retry)) {
        timer = setTimeout(() => { void tick(); }, typeof delay === "function" ? delay() : delay ?? 1500);
      }
    }
  }
  void tick();
  return () => { stop.abort(); clearTimeout(timer); };
}
