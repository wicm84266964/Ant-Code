import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { redactText } from "../core/events.ts";
import { atomicWriteFile, withFileMutationLock } from "../storage/durable-file.ts";
import { createSuperagent } from "./controller.ts";
import { CHAT_HISTORY_PAGE_SIZE, SERVICE_VERSION, STATE_HEARTBEAT_MS, superagentDirectory, type LocalCall, type LocalSnapshot } from "./local-protocol.ts";
import { startServiceDiagnostics } from "./service-diagnostics.ts";

type ChatRequest = {
  id: string;
  prompt: string;
  call: LocalCall;
  resolve: (value: string) => void;
  reject: (reason: unknown) => void;
};

export async function runSuperagentService(env: NodeJS.ProcessEnv) {
  const directory = superagentDirectory(env);
  const record = startServiceDiagnostics(directory);
  const endpointFile = path.join(directory, "endpoint.json");
  await withFileMutationLock(path.join(directory, "controller"), async () => {
    const token = randomBytes(32).toString("hex");
    const notices: string[] = [];
    let stateRevision = 0;
    let chatRevision = 0;
    const waiters = new Set<() => void>();
    function publishState() {
      stateRevision++;
      for (const send of waiters) send();
    }
    function publishChatUpdate() {
      chatRevision++;
      publishState();
    }
    const controller = await createSuperagent({
      directory, env,
      notify(message) {
        notices.push(message);
        if (notices.length > 30) notices.shift();
        publishState();
      },
      onProjectUnregistered(project) {
        if (projectOpening?.project.id !== project.id) return;
        if (resumeProjectOpening) active?.abort.abort();
        projectOpening = undefined;
        resumeProjectOpening = undefined;
      },
      onUpdate: publishChatUpdate
    });
    let active: { id: string; prompt: string; followups: string[]; text: string; abort: AbortController; result: Promise<string> } | null = null;
    const guidance: ChatRequest[] = [];
    let projectOpening: LocalSnapshot["projectOpening"];
    let resumeProjectOpening: ((project: NonNullable<LocalSnapshot["projectOpening"]>["project"]) => void) | undefined;
    async function finishActiveChat() {
      for (const request of guidance.splice(0)) request.reject(new Error("后台正在关闭。"));
      const chat = active;
      chat?.abort.abort();
      await chat?.result.catch(() => {});
    }
    let stopping = false;
    const confirmations = new Map<string, number>();
    let requestStop!: () => void;
    const stopRequested = new Promise<void>((resolve) => { requestStop = resolve; });
    const stop = (signal: "SIGINT" | "SIGTERM") => {
      if (!stopping) record(`stop-requested signal=${signal}`);
      stopping = true;
      publishState();
      requestStop();
    };
    const onSigint = () => stop("SIGINT");
    const onSigterm = () => stop("SIGTERM");
    const snapshot = (): LocalSnapshot => ({
      stateRevision,
      chatRevision,
      conversation: controller.conversation,
      conversationId: controller.conversationId,
      historyBefore: controller.historyBefore,
      pending: active ? { id: active.id, prompt: active.prompt, text: active.text,
        additionalPrompts: active.followups, steering: guidance.length > 0, guidance: guidance.map(({ prompt }) => prompt) } : null,
      taskReportDraft: controller.taskReportDraft,
      projectOpening,
      model: controller.model,
      modelProviderId: controller.modelProviderId,
      reasoningEffort: controller.reasoningEffort,
      controllerUsage: controller.usage,
      notices: notices.slice(),
      pendingApprovals: controller.listApprovals().length,
      generalFullAccessGranted: controller.generalFullAccessGranted,
      approvals: controller.approvalSummaries(),
      questions: controller.questionSummaries(),
      activeTasks: controller.activeTasks,
      projectCount: controller.projects.length,
      projects: controller.projects,
      currentProjectId: controller.currentProjectId,
      tasks: controller.listOverviewTasks(),
      tasksBefore: controller.tasksBefore,
      clones: controller.listClones(),
      stopping
    });
    async function runChat(requests: ChatRequest[]) {
      const [{ id: turnId, prompt }, ...extra] = requests;
      const followups = extra.map((request) => request.prompt);
      const abort = new AbortController();
      projectOpening = undefined;
      const result = controller.chat(prompt, abort.signal, {
        readonly: requests.some(({ call }) => call.permissions?.readonly === true),
        approveWorkspace: requests.every(({ call }) => call.permissions?.approveWorkspace === true)
      }, {
        followups,
        shouldYield: () => guidance.length > 0,
        onText(text) {
          if (active?.id === turnId && active.text !== text) {
            active.text = text;
            publishChatUpdate();
          }
        },
        onProject(project) {
          abort.signal.throwIfAborted();
          projectOpening = { turnId, project };
          publishChatUpdate();
          if (!requests.some(({ call }) => call.awaitProjectAuthorization === true)) return;
          return new Promise<typeof project>((resolve, reject) => {
            const cancel = () => reject(new Error("已取消项目授权，本轮已结束。"));
            resumeProjectOpening = (authorized) => {
              abort.signal.removeEventListener("abort", cancel);
              resolve(authorized);
            };
            abort.signal.addEventListener("abort", cancel, { once: true });
          });
        }
      });
      active = { id: turnId, prompt, followups, text: "", abort, result };
      publishChatUpdate();
      try {
        const text = await result;
        for (const request of requests) request.resolve(text);
      } catch (error) {
        for (const request of requests) request.reject(error);
      } finally {
        active = null;
        if (requests.some(({ call }) => call.awaitProjectAuthorization === true)) {
          projectOpening = undefined;
          resumeProjectOpening = undefined;
        }
        if (!stopping && guidance.length) void runChat(guidance.splice(0));
        else publishChatUpdate();
      }
    }
    const server = http.createServer((request, response) => {
      void handle(request, response).catch((error: unknown) => {
        if (!response.headersSent) reply(response, 400, { error: redactText(error instanceof Error ? error.message : String(error)) });
      });
    });
    async function handle(request: IncomingMessage, response: ServerResponse) {
      if (request.headers.authorization !== `Bearer ${token}` || request.headers.origin) {
        reply(response, 403, { error: "访问被拒绝。" });
        return;
      }
      if (request.method === "GET" && (request.url === "/state" || request.url?.startsWith("/state?"))) {
        const params = new URLSearchParams(request.url.split("?", 2)[1]);
        const watchState = params.has("afterStateRevision");
        const after = params.get(watchState ? "afterStateRevision" : "afterChatRevision");
        if (after !== String(watchState ? stateRevision : chatRevision) || stopping) {
          reply(response, 200, snapshot());
          return;
        }
        function cleanup() {
          clearTimeout(timer);
          waiters.delete(send);
        }
        function send() {
          cleanup();
          // Legacy clients always expect a snapshot. New clients accept a four-byte heartbeat.
          if (!response.destroyed) reply(response, 200, watchState && after === String(stateRevision) ? null : snapshot());
        }
        const timer = setTimeout(send, watchState ? STATE_HEARTBEAT_MS : 550);
        waiters.add(send);
        response.once("close", cleanup);
        return;
      }
      if (request.method !== "POST" || request.url !== "/call") {
        reply(response, 404, { error: "找不到请求的操作。" });
        return;
      }
      const call = await readCall(request);
      if (stopping) throw new Error("后台正在关闭。");
      if (call.action === "confirm-stop") {
        const now = Date.now();
        for (const [key, expiry] of confirmations) {
          if (expiry <= now) confirmations.delete(key);
        }
        const confirmation = randomBytes(24).toString("hex");
        confirmations.set(confirmation, now + 120_000);
        reply(response, 200, { confirmation, activeTasks: controller.activeTasks });
      } else if (call.action === "stop") {
        const expiry = confirmations.get(call.value ?? "");
        if (!expiry || expiry <= Date.now()) throw new Error("关闭确认已失效，请重新打开确认弹窗。");
        confirmations.clear();
        record("stop-requested source=user");
        stopping = true;
        publishState();
        response.once("finish", requestStop);
        response.once("close", requestStop);
        reply(response, 200, true);
      } else {
        const abort = new AbortController();
        response.once("close", () => abort.abort());
        reply(response, 200, await execute(call, abort.signal));
      }
    }
    async function execute(call: LocalCall, signal: AbortSignal): Promise<unknown> {
      const value = call.value ?? "";
      switch (call.action) {
        case "register": {
          if (!path.isAbsolute(value)) throw new Error("请提供项目绝对路径。");
          const registered = await controller.register(value);
          publishState();
          return registered;
        }
        case "unregister": return controller.unregister(value);
        case "trust":
          if (!path.isAbsolute(value)) throw new Error("请提供项目绝对路径。");
          return controller.trustProject(await fs.realpath(value));
        case "authorize-general":
          if (value !== "full" && value !== "workspace") throw new Error("请选择完全访问或仅工作区。");
          return controller.setGeneralAccess(value === "full", call.id, call.permissions);
        case "authorize-project": {
          const project = await controller.authorizeProject(value);
          if (projectOpening?.project.id === project.id) {
            projectOpening = undefined;
            resumeProjectOpening?.(project);
            resumeProjectOpening = undefined;
            publishChatUpdate();
          } else publishState();
          return project;
        }
        case "projects": return controller.projects;
        case "history-page": {
          const before = value ? Number(value) : undefined;
          if (before !== undefined && (!Number.isSafeInteger(before) || before <= 0)) throw new Error("聊天历史位置无效。");
          const limit = call.historyLimit;
          if (limit !== undefined && (!Number.isSafeInteger(limit) || limit <= 0 || limit > CHAT_HISTORY_PAGE_SIZE)) {
            throw new Error("聊天历史页大小无效。");
          }
          return controller.historyPage(before, limit);
        }
        case "history-search": return controller.searchHistory(value);
        case "history-clear": return controller.clearHistory();
        case "context": case "startup": case "default-effort": case "role":
          return controller.preference(call.action, value, call.permissions?.readonly);
        case "usage": return controller.usageReport();
        case "compact": return controller.compact(value, signal);
        case "efforts": return controller.efforts();
        case "select-effort": return controller.selectEffort(value);
        case "detect-efforts":
          if (call.permissions?.readonly) throw new Error("只读模式无法保存检测结果。");
          return controller.detectEfforts();
        case "refresh-models": {
          if (call.permissions?.readonly) throw new Error("只读模式无法保存模型。请用 /model 查看已配置的模型。");
          const refreshed = await controller.refreshModels();
          return value === "picker" ? refreshed : refreshed.message + "用 /model 查看。";
        }
        case "models": return controller.modelCatalog(value === "role");
        case "select-model": return controller.selectModel(value);
        case "select-provider-model":
          if (!call.id) throw new Error("请提供渠道 ID。");
          return controller.selectModel(value, call.id);
        case "select-project": return controller.selectProject(value);
        case "tasks": return controller.listTasks();
        case "task-history-page": return controller.taskHistoryPage(value || undefined, call.id);
        case "clone-action": return controller.cloneAction(call.clone ?? {}, call.permissions ?? {});
        case "clone-detail": return controller.cloneDetail(value);
        case "clone-run": return controller.runClone(value, call.id ?? "", call.permissions ?? {}, true);
        case "child-task-parents": return controller.listChildTaskParents();
        case "file-task-parents": return controller.listFileTaskParents();
        case "memory": return controller.manageMemory(call.id ?? "list", value, call.permissions?.readonly === true);
        case "task": {
          const task = controller.getTask(value);
          if (!task) throw new Error("找不到任务。");
          const output = await controller.getResult(task);
          if (call.id !== "view" && call.id !== "detail") return { task, output };
          const { draft, activity, children, operations, archiveOnly } = await controller.getActivity(task, call.id === "detail");
          return { task, output: output || draft, activity, children, operations, archiveOnly };
        }
        case "task-files": {
          const task = controller.getTask(value);
          if (!task) throw new Error("找不到任务。");
          return controller.getFiles(task);
        }
        case "task-control":
          if (!call.command) throw new Error("缺少任务指令。");
          return controller.controlTask(call.command, call.permissions);
        case "cancel": return controller.cancel(value);
        case "approvals": return controller.listApprovals();
        case "approve": return controller.respondToApproval(value, true);
        case "deny": return controller.respondToApproval(value, false);
        case "answer-question": {
          const answer = call.answer;
          if (!answer || typeof answer.answer !== "string" || (answer.cancelled !== true && !answer.answer.trim())) {
            throw new Error("请先填写回答或选择选项。");
          }
          return controller.answerQuestion(value, answer);
        }
        case "cancel-project-authorization":
          if (active && active.id === call.id && projectOpening?.turnId === active.id) {
            active.abort.abort();
            return true;
          }
          return false;
        case "interrupt":
          if (active && active.id === call.id) {
            active.abort.abort();
            return true;
          }
          return false;
        case "chat": {
          const id = call.id;
          if (!value.trim() || !id) throw new Error("请输入消息。");
          if (active && call.steer !== true) throw new Error("主控正在处理上一条消息。");
          return new Promise<string>((resolve, reject) => {
            const request = { id, prompt: value, call, resolve, reject };
            if (active) {
              guidance.push(request);
              publishChatUpdate();
            } else {
              void runChat([request]);
            }
          });
        }
        default: throw new Error("未知操作。");
      }
    }
    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("SuperAgent 后台监听失败。");
      await atomicWriteFile(endpointFile, JSON.stringify({ version: SERVICE_VERSION, port: address.port, token, pid: process.pid }));
      record("ready");
      await stopRequested;
    } finally {
      stopping = true;
      await finishActiveChat();
      try {
        await controller.close();
      } finally {
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        });
        await fs.rm(endpointFile, { force: true });
        process.off("SIGINT", onSigint);
        process.off("SIGTERM", onSigterm);
      }
    }
  }, { timeoutMs: 3000, staleMs: 500 });
  record("stopped");
}

async function readCall(request: IncomingMessage): Promise<LocalCall> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) throw new Error("请求过大。");
    chunks.push(chunk);
  }
  const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!data || typeof data !== "object" || !("action" in data) || typeof data.action !== "string") {
    throw new Error("请求格式无效。");
  }
  const call = data as LocalCall;
  if ((call.value !== undefined && typeof call.value !== "string") || (call.id !== undefined && typeof call.id !== "string")) {
    throw new Error("请求参数无效。");
  }
  return call;
}

function reply(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(body ?? null));
}
