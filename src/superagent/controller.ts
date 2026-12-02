import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { createLabModelGateway } from "../model-gateway/client.ts";
import { listConfiguredModels, resolveModelSelection } from "../model-gateway/models.ts";
import { configWithModelSelection } from "../dashboard/runtime/session-model.ts";
import { normalizeContent } from "../model-gateway/protocol.ts";
import { loadConfig, type LabAgentConfig } from "../config/load-config.ts";
import { applyRuntimeModelSelection, currentRuntimeModelSelection } from "../config-v2/runtime-selection.ts";
import { createSession, runSessionTurn, type CreateSessionOptions } from "../core/session.ts";
import { redactText } from "../core/events.ts";
import { buildApprovalPreview, sanitizeSensitiveValue } from "../dashboard/permissions.ts";
import { collectSessionFiles } from "../dashboard/files.ts";
import { cancelBackgroundAgentTasks } from "../agents/background-registry.ts";
import { cancelBackgroundTerminalTasks } from "../agents/background-terminal-registry.ts";
import { createAgentTaskStore } from "../agents/task-store.ts";
import { readLiveAgentOutput } from "../agents/live-output.ts";
import { resolveWorkspaceTrust, trustWorkspace } from "../permissions/workspace-trust.ts";
import { createSessionStore } from "../storage/session-store.ts";
import { DELIVERY_TYPES, executionModeLabel, resolveDeliveryRoute } from "./routing.ts";
import { openSuperagentState, ProjectDirectoryError, resolveProjectDirectory, sameRoot, type ProjectRegistration, type ProjectTask } from "./state.ts";
import type { ApprovalSummary, ChatMessage, SuperagentPermissions, TaskFile, TaskQuestion, TaskQuestionAnswer } from "./local-protocol.ts";
import { formatWorkMemory, memoryKindLabels, projectRecords, recordText, type ExecutionOperation, type MemoryKind } from "./project-records.ts";

const CONTROLLER_PROMPT = [
  "你是 Ant Code 的全局主控。用用户的语言对话。普通讨论和解释直接回答，涉及项目执行才调用 dispatch_project_task。",
  "用已注册项目的 ID 派发。项目归属不明确时向用户问清项目。不要让用户选择执行模式。",
  "每轮以本条系统消息的当前项目与已注册项目授权状态为准。fullAccessGranted=true 表示授权已生效，即使前文仍在等待。",
  "日常聊天自然简短，通常一两句话。仅在用户要求详细解释或有实际工作结果需要汇报时展开。等待分身时不预写汇报，也不猜测结果。",
  "用户询问项目用途、内容或结构时，派发查看任务，在目标中说明只检查相关文件。用户说“这个项目”时优先使用当前项目。不要根据目录名或历史推断。",
  "项目已授予完全访问时，分身沿用该权限，具体操作范围写入任务目标。readonly 仅用于尚未授予完全访问的项目，显式以只读模式启动的终端始终保持只读。",
  "用户明确指定某个绝对目录作为项目起点、项目目录，或要求开启该项目时，调用 open_project 直接注册，不要让用户提供 ID 或改输命令。只有一个已注册项目且用户未指定其他项目时，可使用该项目。",
  "开启项目不会授权工具。open_project 返回需要确认时，客户端会显示项目授权。此时告诉用户在授权框处理，不要再询问是否注册，也不要提前派发该项目任务。用户仅开启项目时，简短确认即可。",
  "open_project 返回目录错误时，直接告知用户并请对方提供正确目录，不要猜测位置。",
  "按实际交付物确定 delivery。code 是编写或修改项目代码。public_content 是撰写论文、投稿材料或其他对外发布的成稿。",
  "routine 是日常搜索、整理已有资料、处理文档或本机信息、撰写内部材料，以及只读解释代码。混合任务包含代码改动或对外成稿时选对应的高性能类别。",
  "用户要求实际测试子智能体时用 subagent_test，并保留同一请求里的其他目标。派发前直接调用工具，无需先解释。后台确认派发和回传结果。查进度调用 list_project_tasks。"
].join("\n");

const CONTROLLER_TOOLS = [
  {
    name: "open_project",
    description: "打开用户明确指定的项目目录。仅注册目录，项目权限由用户在终端确认。",
    inputSchema: {
      type: "object",
      properties: { cwd: { type: "string", description: "用户指定的本机绝对目录。" } },
      required: ["cwd"], additionalProperties: false
    }
  },
  {
    name: "dispatch_project_task",
    description: "将当前用户要求的执行工作派发到一个已注册项目。",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        title: { type: "string", description: "简短的任务标题，具体描述用户派发的工作。" },
        objective: { type: "string", description: "项目分身可独立执行的任务目标、必要约束和交付要求。" },
        readonly: { type: "boolean", description: "项目尚未授予完全访问时，可设为 true 以只读方式执行。" },
        delivery: { type: "string", enum: DELIVERY_TYPES }
      },
      required: ["title", "objective", "delivery"],
      additionalProperties: false
    }
  },
  {
    name: "list_project_tasks",
    description: "读取最近项目任务的状态、模式和理由。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  }
];

type Work = { task: ProjectTask; project: ProjectRegistration; objective: string; config: LabAgentConfig; abort: AbortController;
  permissions: SuperagentPermissions; modelRequestedReadonly: boolean };
type PendingApproval = ApprovalSummary & { respond: (allowed: boolean) => void };
type PendingQuestion = TaskQuestion & { respond: (answer: TaskQuestionAnswer) => void };
type Options = {
  directory: string;
  env: NodeJS.ProcessEnv;
  readonly?: boolean;
  approveWorkspace?: boolean;
  notify: (message: string) => void;
  onUpdate?: () => void;
};

export async function createSuperagent(options: Options) {
  const state = await openSuperagentState(options.directory);
  let config = await loadConfig({ cwd: options.directory, env: options.env });
  const conversationId = randomUUID();
  const conversation: ChatMessage[] = [];
  const pendingReports: ChatMessage[] = [];
  let activeChats = 0;
  const queued: Work[] = [];
  const running = new Map<Work, Promise<void>>();
  const results = new Map<string, string>();
  const live = new Map<string, { text: string; activity: string; round: unknown; session: Awaited<ReturnType<typeof createSession>>; operations: ExecutionOperation[] }>();
  const approvals = new Map<string, PendingApproval>();
  const questions = new Map<string, PendingQuestion>();
  let approvalSequence = 0;
  let closed = false;

  const summarizeTask = (task: ProjectTask) => ({
    ...task,
    project: state.projects.find((project) => project.id === task.projectId)?.name,
    modeLabel: executionModeLabel(task.mode)
  });
  const listTasks = () => state.tasks.slice(-30).reverse().map(summarizeTask);
  const findProject = (id: unknown) => state.projects.find((item) => item.id === (id ?? state.currentProjectId));
  const recordsFor = (project: ProjectRegistration, projectConfig: LabAgentConfig) =>
    projectRecords(options.directory, project.id, projectConfig.transcript, options.env);

  async function readWorkMemory(project: ProjectRegistration, projectConfig: LabAgentConfig) {
    try {
      return formatWorkMemory(await recordsFor(project, projectConfig).readMemory());
    } catch (error) {
      options.notify("无法读取「" + project.name + "」的工作记忆：" + errorText(error));
      return "";
    }
  }

  async function dispatch(input: Record<string, unknown>, permissions: SuperagentPermissions, turnConfig: LabAgentConfig) {
    if (closed) throw new Error("主控正在退出。");
    const project = findProject(input.projectId);
    if (!project) throw new Error("找不到派发的项目。");
    const objective = typeof input.objective === "string" ? input.objective.trim() : "";
    if (!objective) throw new Error("任务目标不能为空。");
    const projectConfig = await loadConfig({ cwd: project.cwd, env: options.env });
    await checkWorkspace(project, projectConfig, options.env);
    const snapshot = projectModelConfig(turnConfig, projectConfig);
    const route = resolveDeliveryRoute(input.delivery, objective);
    const title = briefText(typeof input.title === "string" ? input.title : "", 26) || route.label;
    const task = await state.createTask(project.id, title, route);
    if (closed) {
      await state.updateTask(task, "interrupted");
      throw new Error("主控正在退出。");
    }
    queued.push({ task, project, objective, config: snapshot, abort: new AbortController(), permissions,
      modelRequestedReadonly: input.readonly === true });
    options.onUpdate?.();
    drainQueue();
    return { taskId: task.id, title, project: project.name, mode: executionModeLabel(task.mode), reason: task.reason };
  }

  function drainQueue() {
    while (!closed && running.size < 2) {
      const busyProjects = new Set(Array.from(running.keys(), (item) => item.project.id));
      const index = queued.findIndex((item) => !busyProjects.has(item.project.id));
      if (index < 0) return;
      const [work] = queued.splice(index, 1);
      const completion = runWork(work)
        .catch((error: unknown) => options.notify(`任务 ${work.task.id} 状态保存失败：${errorText(error)}`))
        .finally(() => {
          running.delete(work);
          options.onUpdate?.();
          drainQueue();
        });
      running.set(work, completion);
    }
  }

  async function runWork(work: Work) {
    const { task, project, config: projectConfig, abort, permissions } = work;
    const completion: { status: ProjectTask["status"] } = { status: "failed" };
    const records = recordsFor(project, projectConfig);
    const operations: ExecutionOperation[] = [];
    let executionWrite = Promise.resolve();
    let executionError: unknown;
    function operation(label: string, status?: string, detail?: string) {
      operations.push({ at: new Date().toISOString(), label, status, detail });
      const snapshot = operations.slice();
      executionWrite = executionWrite.then(() => records.writeExecution(task.id, snapshot)).catch((error: unknown) => {
        executionError ??= error;
      });
    }
    let output: string;
    let verification = "";
    try {
      await checkWorkspace(project, projectConfig, options.env);
      abort.signal.throwIfAborted();
      const projectGranted = state.projects.some((item) => item.id === project.id && item.fullAccessGranted === true);
      const readonly = permissions.readonly === true || (!projectGranted && work.modelRequestedReadonly);
      const sessionOptions: CreateSessionOptions = {
        cwd: project.cwd,
        config: projectConfig,
        mode: "interactive",
        clientSurface: "chat",
        env: options.env,
        readonly,
        fullAccess: !readonly && projectGranted,
        allowWrite: !readonly && permissions.approveWorkspace,
        allowCommand: !readonly && permissions.approveWorkspace
      };
      const session = await createSession(sessionOptions);
      const projectWorkSummary = await readWorkMemory(project, projectConfig);
      abort.signal.throwIfAborted();
      await state.updateTask(task, "running", session.id);
      const progress = { text: "", activity: "", round: undefined as unknown, session, operations };
      live.set(task.id, progress);
      operation("开始执行", undefined, recordText(work.objective));
      options.onUpdate?.();
      const result = await runSessionTurn(session, {
        prompt: task.delivery === "subagent_test"
          ? `${work.objective}\n\n先实际调用 agent_run 做一次前台子智能体验证，等待结果，随后完成其余目标并简短汇报。只依据真实工具结果报告是否通过。`
          : work.objective,
        env: options.env,
        signal: abort.signal,
        quickMode: task.mode === "quick",
        projectWorkSummary,
        stream: true,
        approvalCallback(request) {
          if (abort.signal.aborted) return false;
          const id = String(++approvalSequence);
          const details = buildApprovalPreview(request);
          const preview = redactText(`${id} · ${project.name} · ${task.id} · ${request.toolName}\n${details.join("\n")}`);
          return new Promise<boolean>((resolve) => {
            const onAbort = () => respond(false);
            const respond = (allowed: boolean) => {
              abort.signal.removeEventListener("abort", onAbort);
              approvals.delete(id);
              operation("审批决定 · " + request.toolName, allowed ? "已允许" : "未允许");
              options.onUpdate?.();
              resolve(allowed);
            };
            approvals.set(id, { id, taskId: task.id, project: redactText(project.name), tool: request.toolName, preview, respond });
            operation("请求审批 · " + request.toolName, "等待");
            abort.signal.addEventListener("abort", onAbort, { once: true });
            options.notify(`待审批 ${id} · ${project.name} · ${request.toolName}。使用 /approvals 查看。`);
            options.onUpdate?.();
          });
        },
        userInputCallback(request) {
          const cancelled = { answer: "", selectedChoice: null, selectedChoices: [], cancelled: true };
          if (abort.signal.aborted) return cancelled;
          const id = randomUUID();
          const question = { id, taskId: task.id, title: task.title ?? "分身任务", project: redactText(project.name),
            request: sanitizeSensitiveValue(request) as Record<string, unknown> };
          return new Promise<TaskQuestionAnswer>((resolve) => {
            const onAbort = () => respond(cancelled);
            const respond = (answer: TaskQuestionAnswer) => {
              abort.signal.removeEventListener("abort", onAbort);
              questions.delete(id);
              operation("需求确认", answer.cancelled ? "已取消" : "已回答");
              options.onUpdate?.();
              resolve(answer);
            };
            questions.set(id, { ...question, respond });
            operation("请求需求确认", "等待", recordText(request.question ?? request.prompt));
            abort.signal.addEventListener("abort", onAbort, { once: true });
            options.onUpdate?.();
          });
        },
        onEvent(event) {
          if (event.type === "turn_complete" && event.status === "completed") completion.status = "completed";
          if (event.type === "assistant_delta" && typeof event.text === "string") {
            if (progress.text && progress.round !== event.round) progress.text += "\n\n";
            progress.round = event.round;
            progress.text = (progress.text + event.text).slice(-32_000);
          }
          if (event.type === "tool_start") {
            progress.activity = "工具 · " + String(event.name ?? "");
            operation(String(event.name ?? "工具"), "开始", recordText(event.inputSummary));
          } else if (event.type === "tool_finish") {
            const detail = [event.resultPreview, event.errorCode].map((value) => recordText(value)).filter(Boolean).join("\n");
            operation(String(event.name ?? "工具"), event.interrupted ? "已中断" : event.blocked ? "已阻止" : event.ok ? "完成" : "失败", detail);
          }
        }
      });
      output = result.output;
      if (task.delivery === "subagent_test" && completion.status === "completed") {
        const children = await createAgentTaskStore({ cwd: project.cwd }).listTasks({ parentSessionId: session.id });
        const passed = children.filter((child) => child.status === "completed").length;
        verification = passed ? `子智能体验证通过，${passed} 个子智能体已完成。`
          : children.length ? "已启动子智能体，但没有子智能体完成。" : "分身未启动子智能体，测试未通过。";
        if (!passed) completion.status = "failed";
      }
    } catch (error) {
      completion.status = "failed";
      output = errorText(error);
    }
    if (abort.signal.aborted && task.sessionId) {
      const target = { parentSessionId: task.sessionId };
      cancelBackgroundAgentTasks(target);
      await cancelBackgroundTerminalTasks({ ...target, cwd: project.cwd }).catch((error: unknown) =>
        options.notify(`任务 ${task.id} 的后台终端取消失败：${errorText(error)}`));
    }
    if (abort.signal.aborted && completion.status !== "completed") completion.status = "interrupted";
    const details = [verification, output].filter(Boolean).join("\n\n");
    if (details) results.set(task.id, details);
    if (task.sessionId) {
      operation("任务结束", taskStatusLabel(completion.status), recordText(verification));
      await executionWrite;
      if (executionError) options.notify("执行记录保存失败：" + errorText(executionError));
      if (records.enabled && completion.status === "completed" && details.trim()) {
        try {
          await records.appendMemory({ id: task.id, kind: "result", text: details, taskId: task.id, sessionId: task.sessionId });
        } catch (error) {
          options.notify("工作记忆保存失败：" + errorText(error));
        }
      }
    }
    try {
      await state.updateTask(task, completion.status, task.sessionId, verification || undefined);
    } finally {
      live.delete(task.id);
    }
    const prefix = `「${task.title}」${taskStatusLabel(task.status)}。`;
    const reportOutput = task.status === "completed" || !verification ? stripVTControlCharacters(redactText(output)) : "";
    const report: ChatMessage = { role: "assistant", content: [prefix, verification, reportOutput].filter(Boolean).join("\n\n"),
      timelineLabel: prefix };
    (activeChats ? pendingReports : conversation).push(report);
  }

  return {
    register: state.register,
    async manageMemory(action: string, value: string, readonly = options.readonly === true) {
      const project = findProject(undefined);
      if (!project) throw new Error("请先选择项目。");
      const projectConfig = await loadConfig({ cwd: project.cwd, env: options.env });
      await checkWorkspace(project, projectConfig, options.env);
      const records = recordsFor(project, projectConfig);
      if (!records.enabled) return "当前项目未启用工作记忆保留。";
      if (action === "list" || action === "history") {
        const entries = await records.readMemory(action === "history");
        return [project.name + " · 共同记忆", ...entries.slice().reverse().map((entry) =>
          [entry.id + " · " + memoryKindLabels[entry.kind] + " · " + entry.at.slice(0, 10), entry.text,
            entry.taskId && "任务 " + entry.taskId, entry.supersedes && "替代 " + entry.supersedes].filter(Boolean).join("\n"))]
          .join("\n\n") + (entries.length ? "" : "\n暂无记录。");
      }
      if (readonly || options.readonly) throw new Error("只读模式无法修改工作记忆。");
      if (action === "remove") return await records.removeMemory(value) ? "已删除该记录及其替代的旧版本。" : "找不到该记忆。";
      const [first, ...rest] = value.split(/\s+/u);
      if (action === "correct") {
        const existing = (await records.readMemory()).find((entry) => entry.id === first);
        if (!existing) throw new Error("找不到可纠正的记忆。");
        const corrected = await records.appendMemory({ kind: existing.kind === "result" ? "decision" : existing.kind,
          text: rest.join(" "), taskId: existing.taskId, sessionId: existing.sessionId, supersedes: existing.id });
        return "已纠正 " + corrected.id;
      }
      if (action !== "add") throw new Error("未知记忆操作。");
      const type = Object.hasOwn(memoryKindLabels, first) && first !== "result" ? first as MemoryKind : undefined;
      const entry = await records.appendMemory({ kind: type ?? "decision", text: type ? rest.join(" ") : value });
      return "已记录 " + entry.id;
    },
    selectProject: state.selectProject,
    async authorizeProject(projectId: string) {
      const project = state.projects.find((item) => item.id === projectId);
      if (!project) throw new Error("找不到待授权项目。");
      if (!sameRoot(project.cwd, await fs.realpath(project.cwd))) throw new Error("项目目录已移动，请重新核对注册路径。");
      const projectConfig = await loadConfig({ cwd: project.cwd, env: options.env });
      if (projectConfig.security?.sensitivity === "high") throw new Error("高敏项目请在项目 Dashboard 中完成本次授权并执行。");
      return state.grantFullAccess(projectId);
    },
    async trustProject(cwd: string) {
      const project = state.projects.find((item) => sameRoot(item.cwd, cwd));
      if (!project) throw new Error("请先用 /project 注册该目录。");
      if (!sameRoot(project.cwd, await fs.realpath(project.cwd))) throw new Error("项目目录已移动，请重新核对注册路径。");
      const projectConfig = await loadConfig({ cwd: project.cwd, env: options.env });
      if (projectConfig.security?.sensitivity === "high") throw new Error("高敏项目请在项目 Dashboard 中完成本次授权并执行。");
      await trustWorkspace({ cwd: project.cwd, env: options.env });
      return project.name;
    },
    get projects() { return state.projects; },
    get currentProjectId() { return state.currentProjectId; },
    get model() { return config.modelAlias; },
    modelCatalog() {
      return {
        current: config.modelAlias,
        models: listConfiguredModels(config).map(({ id, label, description, thinking, contextTokens }) =>
          ({ id, label, description, thinking, contextTokens }))
      };
    },
    selectModel(requested: string) {
      const selected = resolveModelSelection(config, requested);
      if (!selected.ok) throw new Error("找不到模型「" + requested + "」。用 /model 查看可选模型。");
      if (selected.model.id === config.modelAlias) return config.modelAlias;
      const candidate = configWithModelSelection(config, selected.model.id);
      const provider = config.configV2?.enabled ? currentRuntimeModelSelection(candidate) : null;
      if (config.configV2?.enabled) {
        const resolved = provider && applyRuntimeModelSelection(candidate, provider);
        if (!resolved || resolved.status !== "resolved") throw new Error("后台无法使用该模型的网关配置。");
        config = resolved.config as LabAgentConfig;
      } else {
        config = candidate;
      }
      options.onUpdate?.();
      return config.modelAlias;
    },
    get conversation() { return conversation.slice(); },
    get activeTasks() { return queued.length + running.size; },
    listTasks,
    listOverviewTasks() {
      const recent = state.tasks.slice(-30).reverse();
      const earlierActive = state.tasks.slice(0, -30).filter((task) => task.status === "running" || task.status === "queued");
      return [...recent, ...earlierActive].map(summarizeTask);
    },
    getTask(id: string) {
      return state.tasks.find((task) => task.id === id);
    },
    async getActivity(task: ProjectTask, detailed = false) {
      const project = state.projects.find((item) => item.id === task.projectId);
      if (!project || !task.sessionId) return {};
      const projectConfig = await loadConfig({ cwd: project.cwd, env: options.env });
      await checkWorkspace(project, projectConfig, options.env);
      const records = await createAgentTaskStore({ cwd: project.cwd }).listTasks({ parentSessionId: task.sessionId });
      const progress = live.get(task.id);
      let operations = detailed ? progress?.operations ?? await recordsFor(project, projectConfig).readExecution(task.id) : undefined;
      if (detailed && !progress && !operations?.length && recordsFor(project, projectConfig).enabled) {
        const store = createSessionStore({ cwd: project.cwd, transcript: projectConfig.transcript, env: options.env });
        const page = await store.readTranscriptPage(task.sessionId, { limit: 100, visibleRoles: ["assistant"] });
        const messages = page.messages as Array<{ processItems?: Array<{ kind: string; title: string; text: string; status?: string }> }>;
        const snapshot = messages?.slice().reverse().find((message) => message?.processItems?.some((item) => item.kind === "tool"));
        operations = snapshot?.processItems?.filter((item) => item.kind === "tool").map((item) => ({
          at: "", label: recordText(item.title), status: item.status, detail: recordText(item.text),
        }));
      }
      return {
        draft: progress?.text,
        activity: progress?.activity,
        operations,
        children: records.map((child) => ({
          id: child.id, title: child.title, profile: child.profile, status: child.status,
          progress: child.latestProgress,
          output: detailed ? readLiveAgentOutput(project.cwd, child.id) || child.output || child.outputSummary : "",
          operations: detailed ? child.toolCalls.map((call) => ({
            at: call.finishedAt ?? call.startedAt ?? "",
            label: call.name,
            status: call.running ? (child.status === "running" ? "进行中" : "未记录结果")
              : call.interrupted ? "已中断" : call.blocked ? "已阻止" : call.ok ? "完成" : "失败",
            detail: [call.inputSummary, call.errorCode, call.resultBytes === null ? null : "结果 " + call.resultBytes + " 字节"]
              .filter(Boolean).join("\n")
          })) : undefined
        }))
      };
    },
    async getResult(task: ProjectTask) {
      const project = state.projects.find((item) => item.id === task.projectId);
      if (!project || !task.sessionId) return results.get(task.id);
      const projectConfig = await loadConfig({ cwd: project.cwd, env: options.env });
      await checkWorkspace(project, projectConfig, options.env);
      const liveOutput = results.get(task.id);
      if (liveOutput !== undefined) return liveOutput;
      const store = createSessionStore({ cwd: project.cwd, transcript: projectConfig.transcript, env: options.env });
      const page = await store.readTranscriptPage(task.sessionId, { limit: 8, visibleRoles: ["assistant"] });
      const messages: unknown[] = Array.isArray(page.messages) ? page.messages : [];
      for (const message of messages.slice().reverse()) {
        if (message && typeof message === "object" && "content" in message &&
            !("thinkingProcess" in message && message.thinkingProcess) && !("interruptedDraft" in message && message.interruptedDraft)) {
          const text = normalizeContent(message.content).map((block) => block.text).join("\n");
          if (text) return [task.verification, text].filter(Boolean).join("\n\n");
        }
      }
      return task.verification;
    },
    async getFiles(task: ProjectTask): Promise<TaskFile[]> {
      const project = state.projects.find((item) => item.id === task.projectId);
      if (!project || !task.sessionId) return [];
      const projectConfig = await loadConfig({ cwd: project.cwd, env: options.env });
      await checkWorkspace(project, projectConfig, options.env);
      const activeSession = live.get(task.id)?.session;
      const store = createSessionStore({ cwd: project.cwd, transcript: projectConfig.transcript, env: options.env });
      const record = activeSession ? undefined : await store.readMetadataExact(task.sessionId);
      const metadata = record?.ok ? record.metadata : undefined;
      const output = task.status === "completed" ? await this.getResult(task) : undefined;
      const page = !activeSession && output ? await store.readTranscriptPage(task.sessionId, { limit: 1, visibleRoles: ["assistant"] }) : undefined;
      const files = collectSessionFiles({
        cwd: project.cwd,
        workflow: activeSession?.workflow ?? metadata?.workflow,
        visualEvidence: activeSession?.visualEvidence,
        transcriptMessages: activeSession?.transcriptMessages ?? page?.messages,
        artifacts: metadata?.artifacts
      }, output);
      return files.filter((file) => file.inProcess || file.delivered).map((file) => ({
        path: file.path, relativePath: file.relativePath, inProcess: Boolean(file.inProcess), delivered: Boolean(file.delivered)
      }));
    },
    listApprovals() {
      return Array.from(approvals.values(), (item) => item.preview);
    },
    approvalSummaries(): ApprovalSummary[] {
      return Array.from(approvals.values(), ({ respond: _respond, ...summary }) => summary);
    },
    respondToApproval(id: string, allowed: boolean) {
      const approval = approvals.get(id);
      if (!approval) return false;
      approval.respond(allowed);
      return true;
    },
    questionSummaries(): TaskQuestion[] {
      return Array.from(questions.values(), ({ respond: _respond, ...question }) => question);
    },
    answerQuestion(id: string, answer: TaskQuestionAnswer) {
      const question = questions.get(id);
      if (!question) return false;
      question.respond(answer);
      return true;
    },
    async chat(prompt: string, signal?: AbortSignal, permissions: SuperagentPermissions = options,
      updates: { onText?: (text: string) => void; onProject?: (project: ProjectRegistration) => void | Promise<ProjectRegistration> } = {}) {
      activeChats += 1;
      const turnConfig = config;
      try {
        const complete = (text: string, timelineLabel?: string) => {
          conversation.push({ role: "user", content: prompt }, { role: "assistant", content: text, timelineLabel });
          return text;
        };
        const openProject = async (cwd: unknown) => {
          signal?.throwIfAborted();
          if (typeof cwd !== "string" || !path.isAbsolute(cwd)) throw new Error("请提供项目绝对目录。");
          const project = await state.register(cwd);
          if (!project.fullAccessGranted && !permissions.readonly) {
            return await updates.onProject?.(project) ?? project;
          }
          return project;
        };
        const projectPath = explicitProjectOpeningPath(prompt);
        if (projectPath) {
          try {
            const project = await openProject(projectPath);
            return complete("已打开项目 " + project.name + (project.fullAccessGranted ? "，授权已生效。" : "。"));
          } catch (error) {
            if (!(error instanceof ProjectDirectoryError) || signal?.aborted) throw error;
            return complete(stripVTControlCharacters(errorText(error)) + "请核对路径，再把正确的目录发给我。");
          }
        }
        let project = findProject(undefined);
        const systemMessage = async () => {
          let summary = "";
          if (project) {
            const projectConfig = await loadConfig({ cwd: project.cwd, env: options.env });
            if (await checkWorkspace(project, projectConfig, options.env).then(() => true, () => false)) {
              summary = await readWorkMemory(project, projectConfig);
            }
          }
          return {
            role: "system", content: CONTROLLER_PROMPT + "\n当前项目 ID：" + (project?.id ?? "未选定")
              + (summary ? "\n" + summary : "")
              + "\n已注册项目：" + JSON.stringify(state.projects.map(({ id, name, fullAccessGranted }) => ({ id, name, fullAccessGranted: fullAccessGranted === true })))
          };
        };
        const messages: Array<Record<string, unknown>> = [
          {},
          ...conversation.slice(-24).map(({ role, content }) => ({ role, content })),
          { role: "user", content: prompt }
        ];
        const gateway = createLabModelGateway(turnConfig);
        for (let round = 0; round < 4; round += 1) {
          signal?.throwIfAborted();
          messages[0] = await systemMessage();
          let draft = "";
          const response = await gateway.sendChat({
            messages, tools: CONTROLLER_TOOLS, sessionId: conversationId, signal, stream: true,
            onEvent(event) {
              if (event.type === "gateway_retry") draft = "";
              else if (event.type === "text_delta" && typeof event.text === "string") draft += event.text;
              else return;
              updates.onText?.(draft);
            }
          });
          if (!response.ok) throw new Error(response.error.message);
          const { text, toolCalls } = response.data;
          if (toolCalls.length === 0) return complete(text);
          updates.onText?.("");
          messages.push({ role: "assistant", content: response.data.content, toolCalls });
          const receipts: Array<Awaited<ReturnType<typeof dispatch>>> = [];
          const rejected: string[] = [];
          for (const call of toolCalls) {
            let result: unknown;
            try {
              if (call.name === "dispatch_project_task") {
                signal?.throwIfAborted();
                const receipt = await dispatch({ ...call.input, projectId: call.input.projectId ?? project?.id }, permissions, turnConfig);
                receipts.push(receipt);
                result = receipt;
              } else if (call.name === "list_project_tasks") {
                result = listTasks();
              } else if (call.name === "open_project") {
                project = await openProject(call.input.cwd);
                result = { projectId: project.id, project: project.name, fullAccessGranted: project.fullAccessGranted === true,
                  authorizationRequired: !project.fullAccessGranted && !permissions.readonly };
              } else {
                throw new Error("主控不具备此工具。");
              }
            } catch (error) {
              if (signal?.aborted && call.name === "open_project") throw error;
              result = { error: errorText(error) };
              if (call.name === "dispatch_project_task") rejected.push(errorText(error));
            }
            messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: JSON.stringify(result) });
          }
          if (receipts.length) {
            const titles = receipts.slice(0, 2).map((receipt) => `「${receipt.title}」`).join("、");
            const count = receipts.length > 2 ? `等 ${receipts.length} 项任务` : "";
            const error = rejected.length ? `另有 ${rejected.length} 项未派发。` : "";
            return complete(`已派发${titles}${count}，有结果我会告诉你。${error}`, "派发 " + titles + count);
          }
          if (rejected.length) return complete(stripVTControlCharacters(rejected[0]));
        }
        return complete("主控未能完成本轮操作。");
      } finally {
        activeChats -= 1;
        if (!activeChats && pendingReports.length) conversation.push(...pendingReports.splice(0));
      }
    },
    async cancel(id: string) {
      const index = queued.findIndex((work) => work.task.id === id);
      if (index >= 0) {
        const [work] = queued.splice(index, 1);
        await state.updateTask(work.task, "interrupted");
        options.onUpdate?.();
        return true;
      }
      const work = Array.from(running.keys()).find((item) => item.task.id === id);
      work?.abort.abort();
      return Boolean(work);
    },
    async close() {
      closed = true;
      const pending = queued.splice(0);
      for (const work of running.keys()) work.abort.abort();
      await Promise.all([...pending.map(({ task }) => state.updateTask(task, "interrupted")), ...running.values()]);
    }
  };
}

function explicitProjectOpeningPath(prompt: string) {
  const match = /^["“‘'`]([^"”’'`\r\n]+)["”’'`]\s*[，,]?\s*(?:这里\s*)?(?:作为|设为|用作)(?:我的|我们(?:的)?|这次的)?(?:第[一二三四五六七八九十\d]+个)?项目(?:起点|目录|根目录)?[。.!！\s]*$/u.exec(prompt.trim());
  return match && path.isAbsolute(match[1]) ? match[1] : undefined;
}

function projectModelConfig(controller: LabAgentConfig, project: LabAgentConfig) {
  const modelSelection = currentRuntimeModelSelection(controller);
  const selection = modelSelection ? applyRuntimeModelSelection(project, modelSelection) : null;
  if (selection && selection.status !== "resolved") throw new Error("项目配置无法使用主控的模型选择。");
  let effective = (selection?.config ?? project) as LabAgentConfig;
  if (!selection && (project.modelAlias !== controller.modelAlias || project.reasoningEffort !== controller.reasoningEffort)
    && listConfiguredModels(project).some((model) => model.id === controller.modelAlias)) {
    effective = configWithModelSelection(project, controller.modelAlias, controller.reasoningEffort, { explicitReasoningEffort: true });
  }
  if (!effective.lab.gatewayUrl || effective.lab.gatewayUrl !== controller.lab.gatewayUrl ||
      effective.lab.gatewayProtocol !== controller.lab.gatewayProtocol || effective.modelAlias !== controller.modelAlias ||
      effective.reasoningEffort !== controller.reasoningEffort || effective.lab.sourceCredentialSelectionRequired) {
    throw new Error("项目的网关、模型或推理配置与主控不兼容。");
  }
  return effective;
}

async function checkWorkspace(project: ProjectRegistration, config: LabAgentConfig, env: NodeJS.ProcessEnv) {
  if (!sameRoot(project.cwd, await resolveProjectDirectory(project.cwd))) throw new Error("项目目录已移动，请重新核对注册路径。");
  const trust = await resolveWorkspaceTrust({ cwd: project.cwd, env, sensitivity: config.security?.sensitivity });
  if (trust.requiresPerProcessConfirmation) throw new Error("该项目需要会话内信任确认。");
  if (!trust.trusted && project.fullAccessGranted !== true) throw new Error("请先用 /project <目录> 开启并授权项目，或用 /trust <目录> 仅信任项目。");
}

export function taskStatusLabel(status: ProjectTask["status"]) {
  return { queued: "排队中", running: "运行中", completed: "已完成", failed: "失败", interrupted: "已中断" }[status];
}

function errorText(error: unknown) {
  return redactText(error instanceof Error ? error.message : String(error));
}

function briefText(value: string, limit: number) {
  const text = stripVTControlCharacters(redactText(value)).replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  return chars.length > limit ? chars.slice(0, limit).join("") + "…" : text;
}
