import { randomUUID } from "node:crypto";
import { isDeepStrictEqual, stripVTControlCharacters } from "node:util";
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { redactText } from "../../core/events.ts";
import { taskStatusLabel } from "../../superagent/controller.ts";
import type { SuperagentConnection } from "../../superagent/local-client.ts";
import type { ControllerModelCatalog, LocalSnapshot, ShutdownConfirmation, SuperagentPermissions, TaskDetail, TaskFile, TaskQuestionAnswer } from "../../superagent/local-protocol.ts";
import type { ProjectRegistration } from "../../superagent/state.ts";
import { sendSuperagentInput } from "../superagent-commands.ts";
import { agentTaskStatusLabel } from "./activity.ts";
import { line, type SidebarAction } from "./format.ts";
import type { TuiCommandPanel, TuiEntry } from "./types.ts";

export type TuiSuperagentOptions = { connection: SuperagentConnection; initial: LocalSnapshot; permissions: SuperagentPermissions; openingProject?: ProjectRegistration };
type Reader = NonNullable<TuiCommandPanel["controllerReader"]>;
type Tab = "overview" | "children" | "projects" | "files" | "approvals" | "activity";

export function superagentEntries(snapshot: LocalSnapshot): TuiEntry[] {
  return [
    ...snapshot.conversation.map((message, index) => ({
      id: "controller-chat-" + index, kind: message.role, title: message.role === "user" ? "你" : "主控",
      body: stripVTControlCharacters(message.content),
      ...(message.timelineLabel ? { timelineLabel: stripVTControlCharacters(message.timelineLabel) } : {}),
    })),
    ...(snapshot.pending ? [{ id: "controller-chat-pending", kind: "user", title: "你", body: stripVTControlCharacters(snapshot.pending.prompt) }] : []),
    ...snapshot.notices.slice(-5).map((notice, index) => ({
      id: "controller-notice-" + index, kind: "system", title: stripVTControlCharacters(notice)
    }))
  ];
}

export function mergeSuperagentEntries(previous: TuiEntry[], snapshot: LocalSnapshot): TuiEntry[] {
  const remote = superagentEntries(snapshot);
  const byId = new Map(remote.map((entry) => [entry.id, entry]));
  const merged: TuiEntry[] = [];
  for (const entry of previous) {
    if (!entry.id?.startsWith("controller-")) {
      merged.push(entry);
      continue;
    }
    if (entry.id === "controller-chat-pending" || entry.id.startsWith("controller-notice-")) continue;
    const updated = byId.get(entry.id);
    if (updated) {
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

export function useSuperagentState(options: TuiSuperagentOptions | undefined, cwd: string, reader: Reader | undefined,
  updatePanel: Dispatch<SetStateAction<TuiCommandPanel | null>>, exit: () => void) {
  const connection = options?.connection;
  const [snapshot, setSnapshot] = useState(options?.initial);
  const [modelCatalog, setModelCatalog] = useState<ControllerModelCatalog>();
  const [tab, setTab] = useState<Tab>("overview");
  const [taskId, setTaskId] = useState("");
  const [detail, setDetail] = useState<TaskDetail>();
  const [files, setFiles] = useState<TaskFile[]>();
  const [failure, setFailure] = useState("");
  const [pendingActionStatus, setPendingActionStatus] = useState("");
  const pendingActions = useRef(new Map<string, string>());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pendingId = useRef("");
  const seenProjectOpening = useRef("");
  const report = (error: unknown) => setFailure(redactText(error instanceof Error ? error.message : String(error)));
  const acceptSnapshot = useCallback((next: LocalSnapshot) => {
    setSnapshot((current) =>
      (next.chatRevision ?? 0) < (current?.chatRevision ?? 0) || isDeepStrictEqual(current, next) ? current : next);
  }, []);

  useEffect(() => {
    if (!connection) return;
    let revision = options?.initial.chatRevision;
    let interval = revision === undefined ? 550 : 0;
    return poll((signal) => connection.snapshot(signal, revision), (value) => {
      revision = value.chatRevision;
      interval = revision === undefined ? (value.pending ? 150 : 550) : 0;
      acceptSnapshot(value);
      setFailure((text) => text === "后台连接已断开" ? "" : text);
    }, () => {
      interval = 550;
      setFailure("后台连接已断开");
    }, () => interval);
  }, [acceptSnapshot, connection, options?.initial.chatRevision]);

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
  useEffect(() => {
    if (!connection || !taskId) return;
    return poll((signal) => connection.call<TaskDetail>({ action: "task", value: taskId, id: readingExecution ? "detail" : "view" }, signal), setDetail, report);
  }, [connection, taskId, readingExecution]);

  const readingFiles = tab === "files" || reader?.kind === "file";
  useEffect(() => {
    if (!connection || !taskId || !readingFiles) return;
    return poll((signal) => connection.call<TaskFile[]>({ action: "task-files", value: taskId }, signal), setFiles, report, 1200);
  }, [connection, taskId, readingFiles]);

  useEffect(() => {
    if (!reader) return;
    const child = detail?.children?.find((item) => item.id === reader.id);
    const approval = snapshot?.approvals?.find((item) => item.id === reader.id);
    const file = files?.find((item) => item.path === reader.id);
    const task = snapshot?.tasks?.find((item) => item.id === reader.id);
    const title = reader.kind === "child" ? child?.title || child?.profile || "子智能体详情"
      : reader.kind === "approval" ? "审批详情" : reader.kind === "file" ? "文件路径" : task?.title ?? task?.project ?? "分身详情";
    const text = reader.kind === "child" ? (child ? [agentTaskStatusLabel(child.status)] : ["正在读取子智能体…"])
      : reader.kind === "approval" ? [approval?.preview ?? "该审批已处理。"]
        : reader.kind === "file" ? [file?.path ?? "该文件已不可用。"]
          : detail ? [taskStatusLabel(detail.task.status), detail.task.reason] : ["正在读取任务…"];
    const output = reader.kind === "child" ? child?.output : reader.kind === "task" ? detail?.output : undefined;
    const status = reader.kind === "child" ? child?.status : detail?.task.status;
    const operations = reader.kind === "child" ? child?.operations : reader.kind === "task" ? detail?.operations : undefined;
    updatePanel({
      ...controllerReaderPanel(reader),
      title,
      lines: [
        ...text.flatMap((value) => value ? stripVTControlCharacters(value).split(/\r?\n/).map((row) => line(row)) : []),
        ...(readingExecution && status ? [
          line(""),
          line("操作记录", false, "cyan"),
          ...(operations?.length ? operations.flatMap((item, index) => [
            line([String(index + 1).padStart(2, "0"), item.at ? new Date(item.at).toLocaleTimeString() : "", item.label, item.status]
              .filter(Boolean).join(" · "), false, "cyan"),
            ...(item.detail ? stripVTControlCharacters(item.detail).split(/\r?\n/).map((row) => line("  " + row)) : [])
          ]) : [line(status === "running" || status === "queued" ? "暂无操作" : "没有可用的操作记录", true)]),
        ] : []),
        ...(output ? [line(""), line(status === "running" ? "当前输出" : "任务结果", false, "cyan"), line(stripVTControlCharacters(output), false, undefined, {
          markdown: { streaming: status === "running" || status === "queued" }
        })] : [])
      ],
      actions: approval && reader.kind === "approval" ? [
        { label: "[拒绝]", kind: "controller-decision", value: "deny" },
        { label: "[允许]", kind: "controller-decision", value: "approve" }
      ] : undefined
    });
  }, [reader, detail, files, snapshot, updatePanel, readingExecution]);

  if (!options || !connection || !snapshot) return null;
  const tasks = snapshot.tasks ?? [];
  const projects = snapshot.projects ?? [];
  const currentProject = projects.find((item) => item.id === snapshot.currentProjectId);
  const selectedTask = tasks.find((item) => item.id === taskId);
  const active = tasks.filter((item) => item.status === "running" || item.status === "queued");
  const recent = tasks.filter((item) => item.status !== "running" && item.status !== "queued");
  const questions = snapshot.questions ?? [];
  const target = (kind: SidebarAction["kind"], value: string) => ({ sidebarAction: { kind, value } });
  const tabs = [
    { value: "overview", label: "总览" }, { value: "children", label: "子智能体" },
    { value: "projects", label: "项目" }, { value: "files", label: "文件" }
  ];
  const taskRows = (items: typeof tasks) => items.flatMap((item) => {
    const action = { ...target("controller-task", item.id), sidebarSelected: item.id === taskId };
    const state = questions.some((question) => question.taskId === item.id) ? "待确认"
      : snapshot.approvals?.some((approval) => approval.taskId === item.id) ? "待审批" : taskStatusLabel(item.status);
    const status = [item.project ?? item.id.slice(0, 8), state, item.modeLabel].join(" · ");
    return [...(item.title ? [line(item.title, false, undefined, action)] : []), line(status, false, undefined, action)];
  });
  const title = {
    overview: "全局总览", projects: "项目", approvals: "待审批",
    activity: selectedTask ? [selectedTask.project ?? "项目分身", taskStatusLabel(selectedTask.status)].join(" · ") : "分身过程",
    children: "子智能体", files: "文件"
  }[tab];
  const rows = [line(title, false, "accent")];
  const appendChildren = () => {
    const children = detail?.children ?? [];
    for (const child of children) {
      const action = target("controller-child", child.id);
      rows.push(line([child.title || child.profile, agentTaskStatusLabel(child.status)].join(" · "), false, undefined, action));
      if (child.progress) rows.push(line("  " + child.progress, true, undefined, action));
    }
    if (!detail) rows.push(line("正在读取任务…", true));
    else if (!children.length && tab === "children") rows.push(line("该任务暂无子智能体", true));
  };
  if (tab === "overview") {
    const projectCount = snapshot.projectCount ?? new Set(tasks.map((item) => item.projectId)).size;
    const running = active.filter((item) => item.status === "running").length;
    rows.push(line(`项目 ${projectCount} · 运行 ${running} · 排队 ${active.length - running}`),
      ...(currentProject ? [line("当前 · " + currentProject.name, false, undefined, target("controller-tab", "projects"))] : []),
      ...(snapshot.pendingApprovals ? [line("待审批 " + snapshot.pendingApprovals, false, undefined, target("controller-tab", "approvals"))] : []));
    rows.push(...questions.map((question) => line("待确认 · " + question.title, false, "yellow", target("controller-question", question.id))));
    rows.push(...(active.length ? taskRows(active) : [line("暂无在途任务", true)]));
    if (recent.length) rows.push(line("近期任务"), ...taskRows(recent));
  } else if (tab === "projects") {
    for (const project of projects) {
      const status = project.fullAccessGranted ? "完全访问" : "未授予完全访问";
      rows.push(line((project.id === currentProject?.id ? "当前 · " : "") + project.name + " · " + status,
        false, undefined, { ...target("controller-project", project.id), sidebarSelected: project.id === currentProject?.id }));
    }
    if (!projects.length) rows.push(line("暂无项目", true));
  } else if (tab === "approvals") {
    rows.push(...(snapshot.approvals?.length ? snapshot.approvals.map((item) =>
      line(`#${item.id} ${item.project} · ${item.tool}`, false, undefined, target("controller-approval", item.id)))
      : [line(snapshot.pendingApprovals ? "审批详情暂不可用" : "暂无待审批", true)]));
  } else if (tab === "activity") {
    if (selectedTask?.title) rows.push(line(selectedTask.title));
    if (selectedTask) rows.push(line(selectedTask.reason), line("[查看分身详情]", false, undefined, target("controller-reader", taskId)));
    if (detail?.activity) rows.push(line(detail.activity));
    appendChildren();
  } else if (!selectedTask) {
    if (tasks.length) rows.push(line("选择分身任务", true), ...taskRows([...active, ...recent]));
    else rows.push(line("暂无分身任务", true));
  } else if (tab === "children") {
    rows.push(line("[切换任务]", false, undefined, target("controller-task", "")), line(selectedTask.project ?? selectedTask.id));
    appendChildren();
  } else {
    rows.push(line("[切换任务]", false, undefined, target("controller-task", "")), line(selectedTask.project ?? selectedTask.id));
    for (const group of ["delivered", "inProcess"] as const) {
      rows.push(line(group === "delivered" ? "交付文件" : "过程文件"));
      const listed = files?.filter((item) => item[group]) ?? [];
      rows.push(...(listed.length ? listed.map((item) => line(item.relativePath, false, undefined, target("controller-file", item.path)))
        : [line(files ? "暂无文件" : "正在读取文件…", true)]));
    }
  }
  for (const row of rows) row.text = stripVTControlCharacters(row.text).replace(/[\r\n\t]/g, " ");

  async function submit(prompt: string) {
    if (!options || !connection) return;
    const id = randomUUID();
    const slash = prompt.startsWith("/");
    if (!slash) pendingId.current = id;
    try {
      const result = await sendSuperagentInput(connection, prompt, {
        cwd, permissions: options.permissions, id,
        onProjectOpened(project) {
          if (!project.fullAccessGranted && !options.permissions.readonly) updatePanel(projectAuthorizationPanel(project));
        }
      });
      const next = await connection.snapshot(AbortSignal.timeout(2000)).catch(() => null);
      if (next) acceptSnapshot(next);
      setFailure("");
      return slash ? result : undefined;
    } finally {
      if (pendingId.current === id) pendingId.current = "";
    }
  }

  async function select(kind: SidebarAction["kind"], id: string) {
    if (!connection) return;
    const progress = PROJECT_ACTION_STATUS[kind];
    const actionKey = kind + ":" + id;
    if (progress) {
      if (pendingActions.current.has(actionKey)) return;
      pendingActions.current.set(actionKey, progress);
      setPendingActionStatus(progress);
      setFailure("");
    }
    try {
      if (kind === "controller-sidebar") setSidebarOpen((value) => !value);
      else if (kind === "controller-tab") setTab(id as Tab);
      else if (kind === "controller-project") {
        const project = await connection.call<ProjectRegistration>({ action: "select-project", value: id }, AbortSignal.timeout(5000));
        setSnapshot((current) => current && { ...current, currentProjectId: project.id });
        if (!project.fullAccessGranted && !options.permissions.readonly) updatePanel(projectAuthorizationPanel(project));
      }
      else if (kind === "controller-task") {
        if (taskId !== id) {
          setTaskId(id);
          setDetail(undefined);
          setFiles(undefined);
        }
        if (tab !== "files" && tab !== "children") setTab("activity");
      } else if (kind === "controller-close") {
        const confirmation = await connection.call<ShutdownConfirmation>({ action: "confirm-stop" }, AbortSignal.timeout(5000));
        updatePanel({ kind: "side-detail", dialog: "confirm", title: "关闭 SuperAgent 后台？",
          lines: [line(confirmation.activeTasks ? `关闭会中断 ${confirmation.activeTasks} 个在途任务，并结束当前对话。` : "关闭将结束当前主控对话。")],
          actions: [{ label: "[确认关闭]", kind: "controller-stop", value: confirmation.confirmation }] });
      } else if (kind === "controller-stop") {
        await connection.call({ action: "stop", value: id }, AbortSignal.timeout(5000));
        exit();
      } else if (kind === "controller-authorize" && !options.permissions.readonly) {
        const project = await connection.call<ProjectRegistration>({ action: "authorize-project", value: id }, AbortSignal.timeout(5000));
        setSnapshot((current) => current && {
          ...current, projects: current.projects?.map((item) => item.id === project.id ? project : item),
          projectOpening: current.projectOpening?.project.id === project.id ? undefined : current.projectOpening
        });
        updatePanel((panel) => panel?.actions?.some((item) => item.kind === kind && item.value === id) ? null : panel);
        setFailure("已授权 " + project.name + " 完全访问");
      } else if (kind === "controller-decision" && reader?.kind === "approval") {
        const accepted = await connection.call<boolean>({ action: id, value: reader.id }, AbortSignal.timeout(5000));
        if (accepted) setSnapshot((current) => current && withResolvedApproval(current, reader.id));
        updatePanel((panel) => panel?.controllerReader?.id === reader.id && panel.controllerReader.kind === "approval" ? null : panel);
        setFailure(accepted ? (id === "approve" ? "已批准，任务继续" : "已拒绝，决定已返回任务") : "该审批已处理或取消");
      } else {
        const readers = { "controller-reader": "task", "controller-child": "child", "controller-file": "file", "controller-approval": "approval" } as const;
        const readerKind = readers[kind as keyof typeof readers];
        if (readerKind) updatePanel({
          ...controllerReaderPanel({ kind: readerKind, id }),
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
    snapshot, modelCatalog, failure, pendingActionStatus, sidebarOpen, sidebar: { view: tab === "activity" ? "overview" : tab, tabs, rows }, submit, select,
    async loadModels() {
      const catalog = await connection.call<ControllerModelCatalog>({ action: "models" }, AbortSignal.timeout(5000));
      setModelCatalog(catalog);
      return catalog;
    },
    cancelProjectAuthorization(id: string) {
      void connection.call({ action: "cancel-project-authorization", id }, AbortSignal.timeout(3000)).catch(report);
    },
    async answerQuestion(id: string, answer: TaskQuestionAnswer) {
      try {
        const accepted = await connection.call<boolean>({ action: "answer-question", value: id, answer }, AbortSignal.timeout(5000));
        setFailure(accepted ? (answer.cancelled ? "已取消回答，任务已收到" : "已提交回答，任务继续") : "该问题已回答或取消");
      } catch (error) {
        report(error);
      }
    },
    interrupt() {
      const id = pendingId.current || snapshot?.pending?.id;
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
  "controller-close": "正在取得关闭确认…",
  "controller-stop": "正在关闭后台…",
  "controller-authorize": "正在授权项目…",
  "controller-decision": "正在提交审批…"
};

function poll<T>(read: (signal: AbortSignal) => Promise<T>, accept: (result: T) => void, onError: (error: unknown) => void, delay: number | (() => number) = 550) {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function tick() {
    try {
      const result = await read(AbortSignal.any([stop.signal, AbortSignal.timeout(5000)]));
      if (!stop.signal.aborted) accept(result);
    } catch (error) {
      if (!stop.signal.aborted) onError(error);
    } finally {
      if (!stop.signal.aborted) timer = setTimeout(() => { void tick(); }, typeof delay === "function" ? delay() : delay);
    }
  }
  void tick();
  return () => { stop.abort(); clearTimeout(timer); };
}
