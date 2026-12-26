import path from "node:path";
import { listSuperagentCommands } from "../commands/registry.ts";
import { parseSlashCommand } from "../commands/parser.ts";
import { taskStatusLabel } from "../superagent/controller.ts";
import type { SuperagentConnection } from "../superagent/local-client.ts";
import { TUI_CHAT_PAGE_SIZE, type ChatHistoryPage, type ChatMessage, type ControllerEfforts, type ControllerModelCatalog, type SuperagentPermissions } from "../superagent/local-protocol.ts";
import { executionModeLabel } from "../superagent/routing.ts";
import type { ProjectRegistration, ProjectTask } from "../superagent/state.ts";
import { normalizeQuestionPrompt } from "./tui/format.ts";

export function projectOpenedText(project: ProjectRegistration, readonly?: boolean) {
  const name = `${project.name} · ${project.cwd}`;
  if (project.fullAccessGranted || readonly) return name;
  return `${name}\n允许完全访问后，项目任务可读写文件、执行命令和访问网络，操作可能超出项目目录。\n输入 /authorize ${project.id} 确认授权。`;
}

export async function sendSuperagentInput(
  connection: SuperagentConnection,
  input: string,
  options: { cwd: string; permissions: SuperagentPermissions; id: string; steer?: boolean; onProjectOpened?: (project: ProjectRegistration) => void }
) {
  const token = input.match(/^\/[^\s]+/u)?.[0]?.toLowerCase();
  const argument = token ? input.slice(token.length).trim() : "";
  const setting = (action: string, value: string) => connection.call<string>(
    { action, value, permissions: options.permissions }, action === "compact" ? undefined : AbortSignal.timeout(5000));
  if (token === "/model" && /^(default|role)(\s|$)/i.test(argument)) {
    return setting(/^role/i.test(argument) ? "role" : "startup", argument.replace(/^\S+\s*/, ""));
  }
  if (token === "/effort" && /^default(\s|$)/i.test(argument)) return setting("default-effort", argument.slice(7).trim());
  switch (token) {
    case "/context": case "/usage": case "/compact": return setting(token.slice(1), argument);
    case "/help":
      return listSuperagentCommands({ tui: Boolean(options.onProjectOpened) }).flatMap(({ name, description, subcommands }) =>
        [`/${name}  ${description}`, ...(subcommands ?? []).map((item) => "  " + item.usage)]).join("\n");
    case "/status": {
      const state = await connection.snapshot(AbortSignal.timeout(2000));
      const status = state.stopping ? "正在关闭" : state.controllerUsage?.compacting ? "压缩中" : state.pending ? "回复中" : "就绪";
      return `主控${status} · 项目 ${state.projectCount ?? (await connection.call<ProjectRegistration[]>({ action: "projects" })).length} · 在途任务 ${state.activeTasks} · 待审批 ${state.pendingApprovals}`;
    }
    case "/effort": {
      const value = argument.toLowerCase();
      if (!value) {
        const { current, levels } = await connection.call<ControllerEfforts>({ action: "efforts" }, AbortSignal.timeout(5000));
        return levels.length ? "当前思考强度 " + (current || "默认") + " · 可选 " + levels.join("、") : "当前模型没有可选的思考档位。";
      }
      if (value === "detect") {
        return connection.call<string>({ action: "detect-efforts", permissions: options.permissions }, AbortSignal.timeout(40000));
      }
      return connection.call<string>({ action: "select-effort", value }, AbortSignal.timeout(5000));
    }
    case "/model": {
      const [qualified, channel, model] = /^use\s+--channel(?:\s+(\S+)(?:\s+([\s\S]+))?)?$/iu.exec(argument) ?? [];
      if (qualified) {
        if (!channel || !model) throw new Error("用法 /model use --channel <渠道 ID> <模型名>。");
        const selected = await connection.call<string>(
          { action: "select-provider-model", id: channel, value: model }, AbortSignal.timeout(5000));
        return `主控模型已切换为 ${selected} · ${channel}`;
      }
      const args = parseSlashCommand(input)?.args ?? [];
      const verb = args[0]?.toLowerCase();
      if (verb === "refresh") {
        if (args.length !== 1) throw new Error("用法 /model refresh。");
        return connection.call<string>({ action: "refresh-models", permissions: options.permissions }, AbortSignal.timeout(30000));
      }
      if (verb === "use" && args.length === 1) throw new Error("用法 /model use <模型名>。");
      if (args.length && !(verb === "list" && args.length === 1)) {
        const name = (verb === "use" ? args.slice(1) : args).join(" ");
        const selected = await connection.call<string>({ action: "select-model", value: name }, AbortSignal.timeout(5000));
        return "主控模型已切换为 " + selected;
      }
      const { current, currentProvider, models } = await connection.call<ControllerModelCatalog>({ action: "models" }, AbortSignal.timeout(5000));
      const lines = [`主控模型 ${current}${currentProvider ? " · " + currentProvider.label : ""}`];
      for (const [index, { id, label, provider }] of models.entries()) {
        if (provider && provider.id !== models[index - 1]?.provider?.id) {
          lines.push("", provider.label === provider.id ? provider.id : `${provider.label}（${provider.id}）`);
        }
        lines.push(id + (label === id ? "" : " · " + label));
      }
      return lines.join("\n");
    }
    case "/memory": {
      const [action = "list", ...rest] = argument ? argument.split(/\s+/u) : [];
      if (!["list", "history", "add", "correct", "remove"].includes(action)) {
        return "/memory [list | history | add [类型] 内容 | correct ID 内容 | remove ID]";
      }
      return connection.call<string>({ action: "memory", id: action, value: rest.join(" "), permissions: options.permissions });
    }
    case "/history": {
      if (argument === "clear confirm") {
        await connection.call({ action: "history-clear" }, AbortSignal.timeout(5000));
        return "已清除主控聊天和摘要。";
      }
      if (argument === "clear") return "输入 /history clear confirm 确认清除主控聊天和摘要。";
      const before = /^before\s+(\d+)$/u.exec(argument)?.[1];
      const page = !argument || before
        ? await connection.call<ChatHistoryPage>({ action: "history-page", value: before,
          historyLimit: options.onProjectOpened ? TUI_CHAT_PAGE_SIZE : undefined }, AbortSignal.timeout(5000)) : null;
      const rows = page?.messages ?? await connection.call<ChatMessage[]>({ action: "history-search", value: argument }, AbortSignal.timeout(10000));
      return [
        ...rows.map(({ id, role, content }) => `#${id} ${role === "user" ? "你" : "主控"}\n${content}`),
        ...(page?.before ? [`更早记录 /history before ${page.before}`] : [])
      ].join("\n\n") || "暂无匹配的主控历史。";
    }
    case "/project": {
      if (!argument) throw new Error("请提供项目目录。");
      const directory = unquoteArgument(argument);
      if (!directory) throw new Error("请提供项目目录。");
      const project = await connection.call<ProjectRegistration>({ action: "register", value: path.resolve(options.cwd, directory) });
      if (options.onProjectOpened) {
        options.onProjectOpened(project);
        return `${project.name} · ${project.cwd}`;
      }
      return projectOpenedText(project, options.permissions.readonly);
    }
    case "/authorize": {
      if (options.permissions.readonly) throw new Error("只读模式下无法授权。");
      if (argument === "general" || argument === "general workspace") {
        const full = argument === "general";
        await connection.call({ action: "authorize-general", value: full ? "full" : "workspace", permissions: options.permissions });
        return full ? "通用任务已授权完全访问。" : "通用任务已恢复工作区权限。";
      }
      if (!argument) throw new Error("请提供项目 ID，或用 /authorize general 授权通用任务。");
      const project = await connection.call<ProjectRegistration>({ action: "authorize-project", value: argument });
      return `已授权 ${project.name} 完全访问。`;
    }
    case "/trust": {
      if (!argument) throw new Error("请提供要信任的项目目录。");
      const directory = unquoteArgument(argument);
      if (!directory) throw new Error("请提供要信任的项目目录。");
      const name = await connection.call<string>({ action: "trust", value: path.resolve(options.cwd, directory) });
      return `已信任项目 ${name}。`;
    }
    case "/projects": {
      const projects = await connection.call<ProjectRegistration[]>({ action: "projects" });
      return projects.map((project) => `${project.name} · ${project.cwd}\n  ID ${project.id}`).join("\n") || "暂无注册项目。";
    }
    case "/unregister": {
      if (!argument) throw new Error("用法 /unregister <项目 ID>。输入 /projects 查看项目 ID。");
      const project = await connection.call<ProjectRegistration>({ action: "unregister", value: argument }, AbortSignal.timeout(5000));
      return `已取消注册 ${project.name}。`;
    }
    case "/tasks": {
      const tasks = await connection.call<Array<ProjectTask & { project: string; modeLabel: string }>>({ action: "tasks" });
      return tasks.map((task) => [task.title, task.id, task.project, task.modeLabel, taskStatusLabel(task.status), task.reason].filter(Boolean).join(" · ")).join("\n") || "暂无任务。";
    }
    case "/task": {
      if (!argument) throw new Error("用法 /task <任务 ID>。");
      const { task, output } = await connection.call<{ task: ProjectTask; output?: string }>({ action: "task", value: argument });
      return [[task.title, task.id, executionModeLabel(task.mode), taskStatusLabel(task.status), task.reason].filter(Boolean).join(" · "),
        task.sessionId && `会话 ${task.sessionId}`, output].filter(Boolean).join("\n");
    }
    case "/cancel":
      if (!argument) throw new Error("用法 /cancel <任务 ID>。");
      return await connection.call<boolean>({ action: "cancel", value: argument }) ? "已请求取消。" : "没有匹配的活动任务。";
    case "/questions": {
      const { questions = [] } = await connection.snapshot(AbortSignal.timeout(2000));
      return questions.map(({ id, title, request }) =>
        [id + " · " + title, request.question ?? request.prompt, ...(Array.isArray(request.choices) ? request.choices : [])
          .map((choice) => typeof choice === "string" ? choice : choice?.label ?? choice?.value)].filter(Boolean).join("\n"))
        .join("\n\n") || "暂无待确认需求。";
    }
    case "/answer": {
      const match = /^(\S+)(?:\s+([\s\S]+))?$/.exec(argument);
      if (!match) throw new Error("请提供待确认问题 ID。");
      const [, id, input = ""] = match;
      const { questions } = await connection.snapshot(AbortSignal.timeout(2000));
      const question = questions?.find((item) => item.id === id);
      if (!question) return "该问题已回答或取消。";
      const answer = normalizeQuestionPrompt(question.request);
      const values = answer.multiple ? input.split(/[,，]\s*/u) : [input];
      const choices = values.map((value) => answer.choices.find((choice) => value === choice.label || value === choice.value));
      const selectedChoices = choices.flatMap((choice) => choice ? [choice.label] : []);
      const customAnswer = selectedChoices.length === values.length ? null : input || null;
      if (customAnswer && !answer.allowCustom) throw new Error("请选择问题列出的选项。");
      const accepted = await connection.call<boolean>({ action: "answer-question", value: id, answer: {
        answer: customAnswer ?? selectedChoices.join(", "), selectedChoices, selectedChoice: selectedChoices[0] ?? null,
        customAnswer, cancelled: !input
      } }, AbortSignal.timeout(5000));
      return accepted ? (input ? "已提交回答，任务继续。" : "已取消回答。") : "该问题已回答或取消。";
    }
    case "/approvals": {
      const approvals = await connection.call<string[]>({ action: "approvals" });
      return approvals.join("\n") || "暂无待审批。";
    }
    case "/approve":
    case "/deny":
      if (!argument) throw new Error("请提供审批 ID。");
      return await connection.call<boolean>({ action: token.slice(1), value: argument }) ? "已提交决定。" : "审批已结束或不存在。";
    default:
      if (input.startsWith("/")) throw new Error("当前主控不支持该命令。输入 /help 查看可用命令。");
      return connection.call<string>({ action: "chat", value: input, id: options.id, permissions: options.permissions,
        steer: options.steer, awaitProjectAuthorization: Boolean(options.onProjectOpened) });
  }
}

function unquoteArgument(value: string) {
  const quoted = /^(["'])([\s\S]*)\1$/u.exec(value);
  return (quoted?.[2] ?? value).trim();
}
