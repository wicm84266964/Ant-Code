import { Operations } from "../computer/runtime.ts";
import { coordinate } from "../computer/coordinator.ts";
import { createWebCache } from "./web-cache.ts";
import { rankResults, searchDomains } from "./search-ranking.ts";
import crypto from "node:crypto";
import path from "node:path";
import { registerBackgroundAgentTask } from "../agents/background-registry.ts";
import { cancelBackgroundTerminalTasks, listBackgroundTerminalTasks } from "../agents/background-terminal-registry.ts";
import { createAgentTaskStore } from "../agents/task-store.ts";
import { createAgentTaskGroupStore, safeGroupId, summarizeGroupStatus } from "../agents/task-group-store.ts";
import { noteWakeHandoff } from "../agents/wake-batch.ts";
import { buildSubagentGroupWakePrompt } from "../agents/wakeup.ts";
import { decidePermission } from "../permissions/policy-engine.ts";
import { getAgentProfile, listAgentProfileLabels, type AgentProfile } from "../agents/profiles.ts";
import { loadConfig, type LabAgentConfig } from "../config/load-config.ts";
import type { PermissionRequest } from "../permissions/policy-engine.ts";
import type { SubagentResult } from "../agents/runner.ts";
import { collectHookTargetPaths } from "../hooks/events.ts";
import { runHooks } from "../hooks/runner.ts";
import { loadSkills, readSkill, runSkill } from "../skills/registry.ts";
import { BUILT_IN_TOOLS, ESCALATE_TASK } from "./definitions.ts";
import { documentIntakeTool } from "./document-tools.ts";
import { editFileTool, globTool, grepTool, listFilesTool, readFileTool, readImageTool, writeFileTool } from "./file-tools.ts";
import {
  gitAddTool,
  gitBranchListTool,
  gitBranchTool,
  gitCommitTool,
  gitDiffTool,
  gitLogTool,
  gitShowTool,
  gitStashListTool,
  gitStashTool,
  gitStatusTool,
  gitTagListTool,
  gitTagTool
} from "./git-tools.ts";
import { rgCountTool, rgFilesTool, rgFilesWithMatchesTool, rgSearchTool } from "./rg-tools.ts";
import { tsDiagnosticsTool, tsFindDefinitionTool, tsFindReferencesTool, tsSymbolsTool } from "./semantic-tools.ts";
import { backgroundShellTool, bashTool, powershellTool } from "./shell-tools.ts";
import {
  markVisualEvidenceStatus,
  normalizeEvidenceIds,
  pendingVisualEvidence,
  resolveVisualEvidence,
  type ToolImagePayload
} from "../core/visual-evidence.ts";
import {
  networkHostsForWebTool,
  utf8Prefix,
  WEB_FETCH_DEFAULT_MAX_BYTES,
  webFetchResponseTooLargeError,
  webFetchTool,
  webSearchTool
} from "./web-tools.ts";
import { collectShellArtifacts } from "./artifacts.ts";
import { createWorkflowState, planUpdateTool, recordFileChange, recordValidation, todoReadTool, todoWriteTool } from "./workflow-tools.ts";
import { scheduleCreateTool, scheduleListTool } from "../schedules/tools.ts";

const HANDLERS = Object.freeze({
  read_file: readFileTool,
  read_image: readImageTool,
  list_files: listFilesTool,
  glob: globTool,
  grep: grepTool,
  rg_search: rgSearchTool,
  rg_files: rgFilesTool,
  rg_files_with_matches: rgFilesWithMatchesTool,
  rg_count: rgCountTool,
  ts_symbols: tsSymbolsTool,
  ts_diagnostics: tsDiagnosticsTool,
  ts_find_definition: tsFindDefinitionTool,
  ts_find_references: tsFindReferencesTool,
  git_status: gitStatusTool,
  git_diff: gitDiffTool,
  git_log: gitLogTool,
  git_show: gitShowTool,
  git_branch_list: gitBranchListTool,
  git_stash_list: gitStashListTool,
  git_tag_list: gitTagListTool,
  git_add: gitAddTool,
  git_commit: gitCommitTool,
  git_branch: gitBranchTool,
  git_stash: gitStashTool,
  git_tag: gitTagTool,
  web_fetch: webFetchTool,
  web_search: webSearchTool,
  document_intake: documentIntakeTool,
  write_file: writeFileTool,
  edit_file: editFileTool,
  powershell: powershellTool,
  bash: bashTool,
  background_shell: backgroundShellTool
});

export type ToolExecutionResult = {
  ok?: boolean;
  blocked?: boolean;
  interrupted?: boolean;
  partial?: boolean;
  error?: { code?: string; message?: string; [key: string]: unknown } | string;
  result?: Record<string, unknown> | unknown;
  decision?: { decision?: string; [key: string]: unknown };
  taskId?: string;
  profile?: unknown;
  taskStatus?: unknown;
  outputSummary?: unknown;
  output?: unknown;
  hook?: unknown;
  [key: string]: unknown;
};

export type PermissionPolicy = {
  workspace?: string;
  permissionMode?: string;
  networkMode?: string;
  allowedHosts?: string[];
  readonly?: boolean;
  fullAccess?: boolean;
  approvals?: { workspaceWrites?: boolean; workspaceCommands?: boolean };
  approved?: boolean;
  approvedOutsideWorkspace?: boolean;
};

export type PermissionDecision = {
  decision: string;
  reason?: string;
  outsideWorkspace?: boolean;
  [key: string]: unknown;
};

type ToolDefinition = {
  name: string;
  description: string;
  risk: string;
  supportsAbort?: boolean;
  inputSchema: { type?: string; required?: string[]; properties?: Record<string, unknown>; [key: string]: unknown };
};

type ToolRuntimeConfig = LabAgentConfig & {
  web?: {
    searchMcp?: unknown;
    searchProviders?: string[];
    searxngUrl?: string;
    fetchProvider?: unknown;
    fetch?: { provider?: unknown };
  };
};

type SkillRecord = {
  name: string;
  content?: string;
  agent?: unknown;
  allowedTools?: string[];
  model?: unknown;
  path?: unknown;
  root?: unknown;
  [key: string]: unknown;
};

type HookRunResult = {
  ok?: boolean;
  blocked?: boolean;
  blockingError?: { message?: string; code?: string; [key: string]: unknown };
  results?: Array<{ blocked?: boolean; event?: string; hook?: string; message?: string }>;
};

type AgentGroupRecord = {
  taskIds: string[];
  status: string;
  summary?: string;
  waitFor?: string;
  wakeParent?: boolean;
  wakePromptQueuedAt?: unknown;
  [key: string]: unknown;
};

type BuiltinHandler = (input: Record<string, unknown>) => Promise<unknown> | unknown;

const EMPTY_POLICY: PermissionPolicy = {};
const EMPTY_RECORD: Record<string, unknown> = {};
const TERMINAL_AGENT_TASK_STATUSES = new Set(["completed", "failed", "partial", "blocked", "cancelled", "interrupted"]);

export type ToolRuntimeOptions = {
  prepareUpgrade?: (input: Record<string, unknown>) => void;
  independentWorker?: boolean;
  operations?: Operations;
  imageCapable?: boolean;
  controlDirectory?: string;
  onComputerEvent?: (event: Record<string, unknown>) => void;
  cwd: string;
  config?: ToolRuntimeConfig;
  env?: NodeJS.ProcessEnv;
  policy?: PermissionPolicy;
  workflowState?: ReturnType<typeof createWorkflowState>;
  parentSessionId?: string;
  backgroundParentSessionId?: string;
  hooksTrusted?: boolean;
  allowedSkills?: string[];
  allowedMcpServers?: string[];
  allowedToolNames?: ReadonlySet<string>;
  signal?: AbortSignal;
  mcpRuntime?: {
    callTool: (serverName: string, toolName: string, args?: Record<string, unknown>, signal?: AbortSignal) => Promise<Record<string, unknown>>;
    listPrompts: (server: string, signal?: AbortSignal) => Promise<unknown> | unknown;
    listResources: (server: string, signal?: AbortSignal) => Promise<unknown> | unknown;
    readResource: (server: string, uri: unknown, signal?: AbortSignal) => Promise<unknown> | unknown;
    listTools: (server: string, refresh?: boolean, signal?: AbortSignal) => Promise<unknown> | unknown;
    listServers: () => unknown;
  };
  approve?: (request: {
    toolName: string;
    input: Record<string, unknown>;
    decision: Record<string, unknown>;
    definition: Record<string, unknown>;
  }) => boolean | Promise<boolean>;
  askUser?: (input: Record<string, unknown>, dismissed?: AbortSignal) => Promise<Record<string, unknown>> | Record<string, unknown>;
  projectWorkSummary?: string;
  collectBackgroundResults?: boolean;
  onBackgroundAgentEvent?: (event: Record<string, unknown>) => void | Promise<void>;
  onBackgroundTerminalEvent?: (event: Record<string, unknown>) => void | Promise<void>;
  visualEvidence?: import("../core/visual-evidence.ts").VisualEvidenceStore | null;
  onToolImage?: (image: ToolImagePayload) => boolean;
  readToolEvidence?: (input: Record<string, unknown>) => Promise<unknown>;
};

export function createToolRuntime(options: ToolRuntimeOptions) {
  const webCache = createWebCache();
  const operations = options.operations ?? new Operations(options.parentSessionId ?? crypto.randomUUID());
  const tools = new Map(BUILT_IN_TOOLS.map((tool) => [tool.name, tool]));
  const workflowState = options.workflowState ?? createWorkflowState();

  return {
    close: () => options.operations ? Promise.resolve() : operations.close(),
    captureToolInput: options.projectWorkSummary !== undefined,
    cwd: options.cwd,
    config: options.config,
    parentSessionId: options.parentSessionId,
    hooksTrusted: options.hooksTrusted === true,
    visualEvidence: options.visualEvidence ?? null,
    definitions: BUILT_IN_TOOLS,
    /**
     * @param {string} name
     * @param {Record<string, any>} input
     */
    async execute(name: string, input: Record<string, unknown>): Promise<unknown> {
      const definition: ToolDefinition | undefined = name === ESCALATE_TASK.name && options.prepareUpgrade
        ? ESCALATE_TASK : tools.get(name);
      if (!definition) {
        return { ok: false, error: { code: "TOOL_NOT_FOUND", message: `Unknown tool: ${name}` } };
      }
      if (options.allowedToolNames && !options.allowedToolNames.has(name)) {
        return blockedScope("TOOL_NOT_ALLOWED", `Tool is unavailable in this mode: ${name}`);
      }

      input = normalizeToolInput(name, input);
      const validation = validateInput(definition.inputSchema, input);
      if (!validation.ok) {
        if (name === "agent_run") {
          await writeInvalidAgentTaskRecord(options, input, validation.error ?? { code: "TOOL_INPUT_INVALID", message: "Invalid tool input" });
        }
        return { ok: false, error: validation.error };
      }

      const beforeHook = await emitToolHook(options, "tool.before", name, input, definition);
      if (beforeHook.blocked) {
        return {
          ok: false,
          blocked: true,
          error: beforeHook.blockingError ?? { code: "HOOK_BLOCKED", message: "Tool blocked by hook" },
          hook: summarizeHookBlock(beforeHook)
        };
      }
      if (options.signal?.aborted) {
        return finishTool(options, name, input, definition, interruptedToolExecution(name, input, definition));
      }

      if (name === ESCALATE_TASK.name && options.prepareUpgrade) {
        try {
          options.prepareUpgrade(input);
        } catch (error) {
          return finishTool(options, name, input, definition, { ok: false, error: {
            code: "UPGRADE_UNAVAILABLE", message: error instanceof Error ? error.message : String(error)
          } });
        }
        return finishTool(options, name, input, definition, { ok: true, result: {
          message: "执行策略已调整。在原任务中继续，复用已有证据，不要重复写入。", assignment: input.assignment
        } });
      }
      if (name === "browser" || name === "computer") {
        const outcome = await operations.run(options, name, input);
        return finishTool(options, name, input, definition, outcome);
      }
      if (name === "mcp_list") {
        if (!options.mcpRuntime) {
          return finishTool(options, name, input, definition, { ok: false, error: { code: "MCP_NOT_CONFIGURED", message: "MCP runtime is not available" } });
        }
        const listServer = asString(input.server);
        if (listServer && !isAllowedMcpServer(options, listServer)) {
          return finishTool(options, name, input, definition, blockedScope("MCP_SERVER_NOT_ALLOWED", `MCP server is not allowed for this agent profile: ${listServer}`));
        }
        const mcp = options.mcpRuntime;
        if (!listServer) {
          const servers = mcp.listServers();
          const visible = Array.isArray(servers) ? servers.filter(item => isAllowedMcpServer(options, item.name))
            .map(({ name, description, enabled, transport, status }) => ({ name, description, enabled, transport, status })) : [];
          return finishTool(options, name, input, definition, { ok: true, result: visible });
        }
        const response = asResultRecord(await (input.kind === "prompts" ? mcp.listPrompts(listServer, options.signal)
          : input.kind === "resources" ? mcp.listResources(listServer, options.signal)
          : input.kind === "resource" ? mcp.readResource(listServer, input.uri, options.signal)
          : mcp.listTools(listServer, input.refresh === true, options.signal)));
        if (!response.ok) return finishTool(options, name, input, definition, response);
        // Preserve legacy top-level fields for direct callers. All model-facing
        // paths (including quick citations) consume the same result envelope.
        const { ok, ...payload } = response;
        if (input.tool && Array.isArray(payload.tools)) {
          payload.tools = payload.tools.filter(tool => tool.name === input.tool);
        }
        return finishTool(options, name, input, definition, { ...response, result: { server: listServer, ...payload } });
      }

      if (name === "mcp_call") {
        if (!options.mcpRuntime) {
          return finishTool(options, name, input, definition, { ok: false, error: { code: "MCP_NOT_CONFIGURED", message: "MCP runtime is not available" } });
        }
        const mcpServer = asString(input.server) ?? "";
        if (!isAllowedMcpServer(options, mcpServer)) {
          return finishTool(options, name, input, definition, blockedScope("MCP_SERVER_NOT_ALLOWED", `MCP server is not allowed for this agent profile: ${mcpServer}`));
        }
        const mcp = options.mcpRuntime;
        const invoke = (signal?: AbortSignal) => mcp.callTool(mcpServer, asString(input.tool) ?? "",
          isPlainObject(input.arguments) ? input.arguments : EMPTY_RECORD, signal);
        const managed = String(input.tool).startsWith("browser_") || /^(computer|desktop)[_-]/.test(String(input.tool));
        const execution = managed ? await coordinate({ owner: options.parentSessionId ?? mcpServer, action:"mcp",
          keys: ["desktop","mcp:"+mcpServer], signal:options.signal, dir:options.controlDirectory }, invoke)
          .catch(error => ({ok:false, error:{code:"MCP_CONTROL", message:String(error)}})) : await invoke(options.signal);
        return finishTool(options, name, input, definition, options.signal?.aborted
          ? interruptedToolExecution(name, input, definition, execution)
          : execution);
      }

      if (name === "skill_list") {
        return finishTool(options, name, input, definition, await listSkillsForTool(options, input));
      }

      if (name === "skill_read") {
        return finishTool(options, name, input, definition, await readSkillForTool(options, input));
      }

      if (name === "skill_run") {
        return finishTool(options, name, input, definition, await runSkillForTool(options, input));
      }

      if (name === "schedule_list") {
        return finishTool(options, name, input, definition, await scheduleListTool(options.cwd));
      }

      if (name === "schedule_create") {
        return finishTool(options, name, input, definition, await scheduleCreateTool(input, {
          cwd: options.cwd,
          sessionId: options.parentSessionId,
          policy: options.policy,
          askUser: options.askUser
        }));
      }

      if (name === "ask_user") {
        if (!options.askUser) {
          return finishTool(options, name, input, definition, {
            ok: false,
            blocked: true,
            error: { code: "USER_INPUT_UNAVAILABLE", message: "ask_user requires an interactive session" }
          });
        }
        return finishTool(options, name, input, definition, { ok: true, result: await options.askUser(input) });
      }

      if (name === "background_terminal_list") {
        return finishTool(options, name, input, definition, {
          ok: true,
          result: listBackgroundTerminalsForTool(options, input)
        });
      }

      if (name === "agent_run") {
        const execution = await runAgentTool(options, input, definition);
        const agentResult = asResultRecord(execution);
        return finishTool(options, name, input, definition, options.signal?.aborted && agentResult.interrupted !== true
          ? interruptedToolExecution(name, input, definition, agentResult)
          : execution);
      }

      if (name === "web_fetch") {
        const execution = await executeWebFetchTool({ ...options, operations }, input, definition, webCache);
        const fetchResult = asResultRecord(execution);
        if (fetchResult.ok === true) {
          recordToolEffect(workflowState, name, input, isPlainObject(fetchResult.result) ? fetchResult.result : EMPTY_RECORD, options.cwd);
        }
        return finishTool(options, name, input, definition, options.signal?.aborted && fetchResult.interrupted !== true
          ? interruptedToolExecution(name, input, definition, fetchResult)
          : execution);
      }

      if (name === "web_search") {
        const execution = await executeWebSearchTool(options, input, definition, webCache);
        const searchResult = asResultRecord(execution);
        return finishTool(options, name, input, definition, options.signal?.aborted && searchResult.interrupted !== true
          ? interruptedToolExecution(name, input, definition, searchResult)
          : execution);
      }

      const decision = decidePermission(
        {
          toolName: name,
          risk: asPermissionRisk(definition.risk),
          cwd: options.cwd,
          targetPaths: typeof input.path === "string" ? [input.path] : [],
          networkHosts: networkHostsForWebTool(name, input, options.config, options.env),
          command: asString(permissionCommandForTool(name, input)),
          summary: definition.description
        },
        { workspace: options.cwd, ...(options.policy ?? EMPTY_POLICY) }
      );

      let approvedByUser = false;
      if (decision.decision === "ask" && options.approve) {
        const approved = await options.approve({
          toolName: name,
          input,
          decision,
          definition
        });
        if (!approved) {
          await emitPermissionDeniedHook(options, name, input, definition, decision);
          return finishTool(options, name, input, definition, { ok: false, blocked: true, decision });
        }
        approvedByUser = true;
      } else if (decision.decision !== "allow") {
        await emitPermissionDeniedHook(options, name, input, definition, decision);
        return finishTool(options, name, input, definition, { ok: false, blocked: true, decision });
      }

      const handler = lookupHandler(name);
      if (name === "tool_result_read") {
        return finishTool(options, name, input, definition, options.readToolEvidence
          ? await options.readToolEvidence(input)
          : { ok: false, error: { code: "EVIDENCE_UNAVAILABLE", message: "Tool evidence is unavailable in this context." } });
      }
      if (name === "todo_read") {
        return finishTool(options, name, input, definition, { ok: true, result: todoReadTool({ workflow: workflowState }) });
      }
      if (name === "todo_write") {
        const execution = { ok: true, result: todoWriteTool({ workflow: workflowState, items: asRecordArray(input.items ?? input.todos ?? input.tasks ?? input.list) }) };
        await emitTodoUpdatedHook(options, input, execution.result);
        return finishTool(options, name, input, definition, execution);
      }
      if (name === "plan_update") {
        return finishTool(options, name, input, definition, {
          ok: true,
          result: planUpdateTool({
            workflow: workflowState,
            explanation: typeof input.explanation === "string" ? input.explanation : undefined,
            steps: asRecordArray(input.steps ?? input.plan ?? input.items)
          })
        });
      }

      if (name === "background_terminal_cancel") {
        const result = await cancelBackgroundTerminalForTool(options, input);
        await notifyBackgroundTerminalEvent(options, {
          type: "background_terminal_cancelled",
          taskId: result.taskId,
          cancelledTaskIds: result.cancelledTaskIds
        });
        return finishTool(options, name, input, definition, { ok: true, result });
      }

      if (!handler) {
        return finishTool(options, name, input, definition, { ok: false, error: { code: "TOOL_NOT_IMPLEMENTED", message: `${name} is scaffolded but not implemented yet` } });
      }
      if ((name === "powershell" || name === "bash") && isKnownLongTerminalCommand(asString(input.command) ?? "")) {
        return finishTool(options, name, input, definition, {
          ok: false,
          blocked: true,
          error: {
            code: "BACKGROUND_SHELL_REQUIRED",
            message: "This discover command is a known long-running terminal task. Use background_shell with the same command, a stable taskId, and report the log paths instead of running it in the foreground shell."
          }
        });
      }

      try {
        const rawResult = await handler({
          ...input,
          cwd: options.cwd,
          config: options.config,
          env: options.env,
          parentSessionId: name === "background_shell"
            ? options.backgroundParentSessionId ?? options.parentSessionId
            : options.parentSessionId,
          onBackgroundTerminalEvent: name === "background_shell"
            ? options.onBackgroundTerminalEvent
            : undefined,
          signal: options.signal,
          onToolImage: options.onToolImage,
          policy: {
            ...(options.policy ?? EMPTY_POLICY),
            approved: approvedByUser,
            approvedOutsideWorkspace: approvedByUser && asResultRecord(decision).outsideWorkspace === true
          }
        });
        if (isPlainObject(rawResult) && rawResult.ok === false) {
          return finishTool(options, name, input, definition, options.signal?.aborted
            ? interruptedToolExecution(name, input, definition, rawResult)
            : rawResult);
        }
        const result = Array.isArray(rawResult) ? rawResult : asResultRecord(rawResult);
        const resultFields = asResultRecord(Array.isArray(rawResult) ? EMPTY_RECORD : rawResult);
        if (name === "background_shell" && resultFields.started === true) {
          await notifyBackgroundTerminalEvent(options, {
            type: "background_terminal_started",
            taskId: resultFields.taskId,
            pid: resultFields.pid,
            stdoutPath: resultFields.stdoutPath,
            stderrPath: resultFields.stderrPath,
            command: resultFields.command
          });
        }
        if (options.signal?.aborted || resultFields.interrupted === true) {
          recordToolEffect(workflowState, name, input, resultFields, options.cwd);
          if (name === "write_file" || (name === "edit_file" && resultFields.edited !== false)) {
            await emitFileChangedHook(options, name, input, resultFields);
          }
          return finishTool(options, name, input, definition, interruptedToolExecution(name, input, definition, resultFields));
        }
        recordToolEffect(workflowState, name, input, resultFields, options.cwd);
        if (name === "write_file" || (name === "edit_file" && resultFields.edited !== false)) {
          await emitFileChangedHook(options, name, input, resultFields);
        }
        return finishTool(options, name, input, definition, { ok: true, result });
      } catch (error) {
        const execution = {
          ok: false,
          error: {
            code: error && typeof error === "object" && "code" in error ? String(error.code) : "TOOL_RUNTIME_ERROR",
            message: error instanceof Error ? error.message : String(error)
          }
        };
        return finishTool(options, name, input, definition, options.signal?.aborted
          ? interruptedToolExecution(name, input, definition, execution)
          : execution);
      }
    }
  };
}

/**
 * @param {Parameters<typeof createToolRuntime>[0]} options
 * @param {Record<string, any>} input
 */
async function listSkillsForTool(options: ToolRuntimeOptions, input: Record<string, unknown>) {
  const skills = await loadSkills({
    cwd: options.cwd,
    config: options.config,
    env: options.env
  });
  const query = String(input.query ?? "").trim().toLowerCase();
  const includeDisabled = Boolean(input.includeDisabled);
  return {
    ok: true,
    result: skills
      .filter((skill) => isAllowedSkill(options, skill.name))
      .filter((skill) => includeDisabled || !skill.disabled)
      .filter((skill) => !query || [skill.name, skill.description, skill.whenToUse].some((value) => String(value ?? "").toLowerCase().includes(query)))
      .map((skill) => ({
        name: skill.name,
        description: skill.description,
        whenToUse: skill.whenToUse,
        allowedTools: skill.allowedTools,
        model: skill.model,
        disabled: skill.disabled,
        source: skill.source,
        contentBytes: skill.contentBytes
      }))
  };
}

/**
 * @param {Parameters<typeof createToolRuntime>[0]} options
 * @param {Record<string, any>} input
 */
async function readSkillForTool(options: ToolRuntimeOptions, input: Record<string, unknown>) {
  const skillName = asString(input.name) ?? "";
  if (!isAllowedSkill(options, skillName)) {
    return blockedScope("SKILL_NOT_ALLOWED", `Skill is not allowed for this agent profile: ${skillName}`);
  }
  const result = await readSkill({
    cwd: options.cwd,
    config: options.config,
    env: options.env,
    name: skillName
  });
  if (!result.ok || !result.skill) {
    return result;
  }
  return { ok: true, result: relativizeSkill(options.cwd, result.skill as SkillRecord) };
}

/**
 * @param {Parameters<typeof createToolRuntime>[0]} options
 * @param {Record<string, any>} input
 */
async function runSkillForTool(options: ToolRuntimeOptions, input: Record<string, unknown>) {
  const skillName = asString(input.name) ?? "";
  if (!isAllowedSkill(options, skillName)) {
    return blockedScope("SKILL_NOT_ALLOWED", `Skill is not allowed for this agent profile: ${skillName}`);
  }
  const result = await runSkill({
    cwd: options.cwd,
    config: options.config,
    env: options.env,
    name: skillName,
    message: asString(input.message)
  });
  if (!result.ok || !result.skill) {
    return result;
  }
  const skill = result.skill as SkillRecord;
  if ("execution" in result && result.execution === "fork-ready") {
    if (options.independentWorker) return blockedScope("SKILL_FORK_UNAVAILABLE", "该技能需要子智能体。可用 skill_read 查看说明。");
    const subagent = await runSkillSubagent(options, skill, String(input.message ?? ""));
    return {
      ok: subagent.ok === true,
      result: {
        ...result,
        execution: "fork",
        skill: relativizeSkill(options.cwd, skill),
        task: subagent
      },
      error: subagent.ok ? undefined : subagent.error,
      interrupted: subagent.interrupted === true,
      blocked: subagent.blocked === true,
      decision: subagent.decision
    };
  }
  return { ok: true, result: { ...result, skill: relativizeSkill(options.cwd, skill) } };
}

function isAllowedSkill(options: ToolRuntimeOptions, name: string) {
  if (options.policy?.fullAccess) {
    return true;
  }
  const allowed = Array.isArray(options.allowedSkills) ? options.allowedSkills : [];
  if (allowed.length === 0) {
    return true;
  }
  const requested = String(name ?? "").toLowerCase();
  return allowed.some((item) => String(item).toLowerCase() === requested);
}

function isAllowedMcpServer(options: ToolRuntimeOptions, name: string) {
  if (options.policy?.fullAccess) {
    return true;
  }
  const allowed = Array.isArray(options.allowedMcpServers) ? options.allowedMcpServers : [];
  if (allowed.length === 0) {
    return true;
  }
  const requested = String(name ?? "").toLowerCase();
  return allowed.some((item) => String(item).toLowerCase() === requested);
}

function blockedScope(code: string, message: string) {
  return {
    ok: false,
    blocked: true,
    error: { code, message },
    decision: { decision: "deny", reason: message }
  };
}

async function executeWebFetchTool(options: ToolRuntimeOptions, input: Record<string, unknown>, definition: ToolDefinition, cache: ReturnType<typeof createWebCache>) {
  const provider = normalizeWebFetchProvider(options.config);
  const useMcp = options.mcpRuntime && isAllowedMcpServer(options, "fetch");
  if (provider === "mcp-only" && !useMcp) {
    return { ok: false, blocked: true, error: { code: "MCP_FETCH_UNAVAILABLE", message: "当前任务无法使用指定的 Fetch MCP。" } };
  }
  if (provider.startsWith("mcp-") && useMcp) {
    const mcpExecution = await executeMcpFetchTool(options, input);
    if (mcpExecution.ok === true || provider === "mcp-only" || isTerminalFetchMcpResult(mcpExecution)) {
      return locateWebPassage(mcpExecution, input);
    }
  }
  const response = await executeBuiltinWebFetchTool(options, input, definition, cache);
  if (provider === "auto" && asResultRecord(asResultRecord(response).error).code === "WEB_RENDER_REQUIRED"
      && (options.approve || options.policy?.fullAccess) && options.operations && (!options.allowedToolNames || options.allowedToolNames.has("browser"))) {
    const browser = options.operations;
    const previousPage = browser.currentPage();
    const opened = await browser.run(options, "browser", { action: "open", url: input.url, timeoutMs: input.timeoutMs });
    if (!opened.ok) return opened;
    const targetId = asResultRecord(opened.result).targetId;
    try {
      const rendered = await browser.run(options, "browser", { action: "read", targetId, timeoutMs: input.timeoutMs });
      if (!rendered.ok) return rendered;
      const data = asResultRecord(rendered.result);
      const text = String(data.content ?? "");
      const bytes = Buffer.byteLength(text);
      const limit = positiveIntegerOrNull(input.maxBytes) ?? WEB_FETCH_DEFAULT_MAX_BYTES;
      return locateWebPassage({ok:true, result:{...data, ok:true, url:input.url, finalUrl:data.url,
        provider:"browser", format:"text", status:null, contentType:"text/html", bytes,
        content:utf8Prefix(Buffer.from(text),limit), truncated:bytes > limit || text.length >= 100000}}, input);
    } finally {
      await browser.run(options, "browser", { action: "close", targetId });
      browser.restorePage(previousPage);
    }
  }
  return locateWebPassage(response, input);
}

function locateWebPassage(execution: Record<string, unknown>, input: Record<string, unknown>) {
  if (!execution.ok || !isPlainObject(execution.result)) return execution;
  const result = execution.result;
  const text = String(result.content ?? "");
  const find = String(input.find ?? "").trim();
  const base = Number(result.offset) || 0;
  const start = Math.max(0, Math.floor(Number(input.offset) || 0) - base);
  const offset = find ? text.toLowerCase().indexOf(find.toLowerCase(), start) : start;
  if (offset < 0 || offset > text.length) return { ok: false, error: {
    code: "WEB_PASSAGE_NOT_FOUND", message: "已读取的内容中没有匹配位置。" + (result.truncated ? "原响应已截断。" : "")
  } };
  if (!offset && !find) return execution;
  const from = find ? Math.max(start, text.lastIndexOf("\n", offset) + 1, offset - 256) : offset;
  return { ...execution, result: { ...result, offset: base + from, content: text.slice(from) } };
}

async function executeMcpFetchTool(options: ToolRuntimeOptions, input: Record<string, unknown>) {
  if (!options.mcpRuntime) {
    return { ok: false, error: { code: "MCP_NOT_CONFIGURED", message: "MCP runtime is not available" } };
  }
  const execution = await options.mcpRuntime.callTool("fetch", "fetch", buildMcpFetchArguments(input), options.signal);
  if (!execution.ok && asResultRecord(execution.result).isError !== true) {
    return execution;
  }
  try {
    const result = isPlainObject(execution.result) ? execution.result : EMPTY_RECORD;
    const text = extractMcpText(result);
    if (result.isError === true || /^\s*Error executing tool fetch:/i.test(text)) {
      const summary = text.trim().split(/\r?\n/, 1)[0];
      const status = summary.match(/\bstatus code\s+(\d{3})\b/i)?.[1];
      const message = /robots\.txt/i.test(summary)
        ? "网站访问规则限制自动抓取。"
        : status ? `网页抓取失败（HTTP ${status}）。` : "抓取服务未返回网页正文。";
      return { ok: false, error: { code: "MCP_FETCH_FAILED", message } };
    }
    return {
      ok: true,
      result: normalizeMcpFetchResult(input, text)
    };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: error && typeof error === "object" && "code" in error ? String(error.code) : "MCP_FETCH_RESULT_INVALID",
        message: error instanceof Error ? error.message : String(error)
      }
    };
  }
}

async function executeBuiltinWebFetchTool(options: ToolRuntimeOptions, input: Record<string, unknown>, definition: ToolDefinition, cache: ReturnType<typeof createWebCache>) {
  const decision = decidePermission(
    {
      toolName: "web_fetch",
      risk: asPermissionRisk(definition.risk),
      cwd: options.cwd,
      networkHosts: networkHostsForWebTool("web_fetch", input, options.config, options.env),
      summary: definition.description
    },
    { workspace: options.cwd, ...(options.policy ?? EMPTY_POLICY) }
  );

  let approvedByUser = false;
  if (decision.decision === "ask" && options.approve) {
    const approved = await options.approve({
      toolName: "web_fetch",
      input,
      decision,
      definition
    });
    if (!approved) {
      await emitPermissionDeniedHook(options, "web_fetch", input, definition, decision);
      return { ok: false, blocked: true, decision };
    }
    approvedByUser = true;
  } else if (decision.decision !== "allow") {
    await emitPermissionDeniedHook(options, "web_fetch", input, definition, decision);
    return { ok: false, blocked: true, decision };
  }

  try {
    const result = await cache(JSON.stringify(["fetch", input.url, input.format, input.maxBytes, input.timeoutMs, input.pageStart, options.policy]), input.refresh === true, options.signal, signal => webFetchTool({
      ...input,
      cwd: options.cwd,
      config: options.config,
      env: options.env,
      signal,
      allowRedirect: (url: string) => decidePermission({
        toolName: "web_fetch", risk: "network", cwd: options.cwd, networkHosts: [url], summary: definition.description
      }, options.policy).decision === "allow"
    }), value => value.ok && "cacheable" in value && value.cacheable === true && !value.needsRendering &&
      !approvedByUser && value.bytes <= 1024 * 1024);
    if (!result.ok) return { ok: false, error: { code: "WEB_HTTP_ERROR", message: "HTTP " + result.status }, result };
    if ("needsRendering" in result && result.needsRendering) return {
      ok: false, error: { code: "WEB_RENDER_REQUIRED", message: "网页依赖脚本渲染。可通过已授权的浏览器读取。" }
    };
    return { ok: true, result: { ...result, provider: "builtin" } };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: error && typeof error === "object" && "code" in error ? String(error.code) : "TOOL_RUNTIME_ERROR",
        message: error instanceof Error ? error.message : String(error)
      }
    };
  }
}

function normalizeWebFetchProvider(config: ToolRuntimeConfig | Record<string, unknown> | undefined = EMPTY_RECORD) {
  const web = isPlainObject(config.web) ? config.web : EMPTY_RECORD;
  const fetch = isPlainObject(web.fetch) ? web.fetch : EMPTY_RECORD;
  const value = String(web.fetchProvider ?? fetch.provider ?? "mcp-first").trim().toLowerCase();
  if (["builtin", "auto", "mcp-only", "mcp-first"].includes(value)) {
    return value;
  }
  return "mcp-first";
}

async function searchWithMcp(options: ToolRuntimeOptions, input: Record<string, unknown>, route: Record<string, unknown>) {
  const server = asString(route.server);
  const tool = asString(route.tool);
  const query = String(input.query ?? "").trim();
  if (!server || !tool) return blockedScope("WEB_SEARCH_MCP_CONFIG", "搜索 MCP 需要指定 server 和 tool。");
  if (!query) return blockedScope("WEB_SEARCH_QUERY_REQUIRED", "搜索内容不能为空。");
  const count = Math.max(1, Math.min(10, Number(input.maxResults) || 5));
  const timeout = AbortSignal.timeout(Math.floor(Math.max(1000, Math.min(120000, Number(input.timeoutMs) || 30000))));
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const provider = "mcp:" + server;
  try {
    const domains = searchDomains(input.domains);
    // Use the normal tool path so profile scopes, hooks and MCP permissions still apply.
    const execution = asResultRecord(await createToolRuntime({ ...options, signal }).execute("mcp_call", {
      server, tool, arguments: { [asString(route.queryParam) || "query"]: query }
    }));
    if (timeout.aborted) return { ok: false, error: { code: "WEB_SEARCH_TIMEOUT", message: "搜索 MCP 超时。" } };
    if (!execution.ok) return execution;
    const result = asResultRecord(execution.result);
    const data = result.structuredContent ?? JSON.parse(extractMcpText(result));
    const rows = Array.isArray(data) ? data : data.results ?? data.sources;
    if (!Array.isArray(rows)) throw new Error("missing search results");
    const ranked = rankResults(query, rows.map(item => {
      const row = asResultRecord(item);
      return { title: String(row.title ?? ""), url: String(row.url ?? row.link ?? ""), source: provider,
        snippet: String(row.snippet ?? row.description ?? row.text ?? row.content ?? "").slice(0, 1500) };
    }), domains);
    return { ok: true, result: { query, provider, results: ranked.slice(0, count),
      status: ranked.length ? "ok" : "no_match", truncated: ranked.length > count } };
  } catch (error) {
    return { ok: false, error: { code: asResultRecord(error).code ?? "WEB_SEARCH_MCP_RESPONSE",
      message: "请检查查询域名和搜索 MCP 返回的 JSON 结果列表。" } };
  }
}

async function executeWebSearchTool(options: ToolRuntimeOptions, input: Record<string, unknown>, definition: ToolDefinition, cache: ReturnType<typeof createWebCache>) {
  if (options.config?.web?.searchMcp != null) return searchWithMcp(options, input, asResultRecord(options.config.web.searchMcp));
  const targets = networkHostsForWebTool("web_search", input, options.config, options.env);
  const allowed: string[] = [];
  const ask: string[] = [];
  for (const target of targets) {
    const decision = decidePermission({ toolName: "web_search", risk: "network", cwd: options.cwd,
      networkHosts: [target], summary: definition.description }, options.policy);
    if (decision.decision === "allow") allowed.push(target);
    if (decision.decision === "ask") ask.push(target);
  }
  if (!allowed.length || (options.approve && ask.includes(targets[0]))) {
    const origins = [...new Set(ask.map(url => new URL(url).origin))];
    const decision = { decision: ask.length ? "ask" : "deny", reason: ask.length
      ? "联网检索 " + origins.join(", ") : "没有可用且获准的搜索来源。", origins };
    if (!ask.length || !await options.approve?.({ toolName: "web_search", input, decision, definition })) {
      await emitPermissionDeniedHook(options, "web_search", input, definition, decision);
      return { ok: false, blocked: true, decision };
    }
    allowed.splice(0, allowed.length, ...targets.filter(url => allowed.includes(url) || ask.includes(url)));
  }

  try {
    const result = await cache(JSON.stringify(["search", allowed, input.query, input.domains, input.maxResults,
      input.timeoutMs, options.policy]), input.refresh === true, options.signal, signal => webSearchTool({
      ...input, config: options.config, env: options.env, signal, approvedSources: allowed
    }), value => value.status === "ok" && !/最新|今天|实时|today|latest/i.test(String(input.query)));
    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: error && typeof error === "object" && "code" in error ? String(error.code) : "TOOL_RUNTIME_ERROR",
        message: error instanceof Error ? error.message : String(error)
      }
    };
  }
}

function buildMcpFetchArguments(input: Record<string, unknown>) {
  const args: { url: unknown; max_length?: number; start_index?: number; raw?: boolean } = { url: input.url };
  const requestedMaxLength = Number(input.maxBytes ?? input.maxLength);
  const maxLength = Number.isFinite(requestedMaxLength) && requestedMaxLength > 0
    ? Math.floor(requestedMaxLength)
    : WEB_FETCH_DEFAULT_MAX_BYTES;
  // mcp-server-fetch accepts 1..999999 characters per request. The local
  // response budget is in UTF-8 bytes and is enforced after unwrapping.
  args.max_length = Math.min(999_999, Math.max(1, maxLength));
  const start = positiveIntegerOrNull(input.offset);
  if (start !== null) args.start_index = start;
  if (String(input.format ?? "").toLowerCase() === "html") {
    args.raw = true;
  }
  return args;
}

function normalizeMcpFetchResult(input: Record<string, unknown>, text: string) {
  const body = text.replace(/^Contents of https?:\/\/[^\r\n]+:[ \t]*\r?\n/i, "");
  const marker = /\r?\n\r?\n<error>Content truncated\. Call the fetch tool with a start_index of (\d+) to get more content\.<\/error>\s*$/.exec(body);
  const bounded = normalizeMcpFetchContent(marker ? body.slice(0, marker.index) : body, input);
  const offset = positiveIntegerOrNull(input.offset) ?? 0;
  const nextOffset = bounded.truncated ? offset + Array.from(bounded.text).length : marker ? Number(marker[1]) : undefined;
  return {
    url: input.url,
    finalUrl: null,
    status: null,
    ok: true,
    contentType: input.format === "html" ? "text/html" : "text/markdown",
    format: input.format ?? "markdown",
    bytes: bounded.bytes,
    truncated: bounded.truncated || !!marker,
    offset,
    ...(nextOffset && nextOffset > offset ? { nextOffset } : {}),
    provider: "mcp-fetch",
    content: bounded.text,
    mcp: {
      server: "fetch",
      tool: "fetch"
    }
  };
}

function extractMcpText(result: Record<string, unknown>) {
  if (typeof result?.text === "string") {
    return result.text;
  }
  if (Array.isArray(result?.content)) {
    return result.content
      .map((item: unknown) => {
        if (isPlainObject(item) && typeof item.text === "string") {
          return item.text;
        }
        if (isPlainObject(item) && typeof item.data === "string") {
          return item.data;
        }
        return JSON.stringify(item);
      })
      .filter(Boolean)
      .join("\n");
  }
  return JSON.stringify(result ?? {});
}

function normalizeMcpFetchContent(content: unknown, input: Record<string, unknown>) {
  const requestedMaxBytes = positiveIntegerOrNull(input.maxBytes ?? input.maxLength);
  const maxBytes = requestedMaxBytes ?? WEB_FETCH_DEFAULT_MAX_BYTES;
  const buffer = Buffer.from(String(content ?? ""), "utf8");
  if (buffer.length <= maxBytes) {
    return { text: buffer.toString("utf8"), bytes: buffer.length, truncated: false };
  }
  if (requestedMaxBytes === null) {
    throw webFetchResponseTooLargeError(maxBytes, buffer.length);
  }
  return {
    text: utf8Prefix(buffer, maxBytes),
    bytes: buffer.length,
    truncated: true
  };
}

function positiveIntegerOrNull(value: unknown) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function isTerminalFetchMcpResult(execution: unknown) {
  const result = isPlainObject(execution) ? execution : EMPTY_RECORD;
  if (result.blocked || result.interrupted) {
    return true;
  }
  const error = isPlainObject(result.error) ? result.error : undefined;
  const code = error?.code;
  if (typeof code !== "string" || !code) {
    return false;
  }
  return ![
    "MCP_NOT_CONFIGURED",
    "MCP_SERVER_NOT_FOUND",
    "MCP_SERVER_DISABLED",
    "MCP_COMMAND_MISSING",
    "MCP_TRANSPORT_UNSUPPORTED",
    "MCP_REQUEST_FAILED"
  ].includes(code);
}

function listBackgroundTerminalsForTool(options: ToolRuntimeOptions, input: Record<string, unknown> = EMPTY_RECORD) {
  const parentSessionId = input.includeAllSessions === true ? null : options.backgroundParentSessionId ?? options.parentSessionId ?? null;
  const tasks = listBackgroundTerminalTasks({
    cwd: options.cwd,
    parentSessionId,
    taskId: typeof input.taskId === "string" && input.taskId.trim() ? input.taskId.trim() : undefined
  });
  const activeOnly = input.activeOnly !== false;
  const filtered = activeOnly
    ? tasks.filter((task) => task.status === "starting" || task.status === "running" || task.status === "cancelling")
    : tasks;
  return {
    parentSessionId,
    activeOnly,
    count: filtered.length,
    tasks: filtered.map(formatBackgroundTerminalTask)
  };
}

async function cancelBackgroundTerminalForTool(options: ToolRuntimeOptions, input: Record<string, unknown> = EMPTY_RECORD) {
  const taskId = String(input.taskId ?? "").trim();
  const parentSessionId = input.includeAllSessions === true ? null : options.backgroundParentSessionId ?? options.parentSessionId ?? null;
  const results = await cancelBackgroundTerminalTasks({
    cwd: options.cwd,
    parentSessionId,
    taskId
  });
  const cancelled = results.filter((task) => task.cancellationConfirmed === true && task.status === "cancelled");
  return {
    taskId,
    parentSessionId,
    cancelledTaskIds: cancelled.map((task) => task.taskId),
    cancelled: cancelled.map(formatBackgroundTerminalTask),
    unconfirmed: results.filter((task) => task.cancellationConfirmed !== true).map(formatBackgroundTerminalTask)
  };
}

function formatBackgroundTerminalTask(task: {
  taskId?: string;
  parentSessionId?: string | null;
  title?: string;
  command?: string;
  cwd?: string | null;
  pid?: number | null;
  launcherPid?: number | null;
  status?: string;
  startedAt?: string;
  updatedAt?: string;
  finishedAt?: string | null;
  cancelledAt?: string | null;
  cancellationConfirmed?: boolean;
  cancelRequestedAt?: string | null;
  cancelFailedAt?: string | null;
  cancelError?: string | null;
  processIdentity?: string | null;
  launcherIdentity?: string | null;
  stdoutPath?: string | null;
  stderrPath?: string | null;
  exitCode?: number | null;
  signal?: string | null;
}) {
  return {
    taskId: task.taskId,
    parentSessionId: task.parentSessionId,
    title: task.title,
    command: task.command,
    cwd: task.cwd,
    pid: task.pid,
    launcherPid: task.launcherPid,
    status: task.status,
    startedAt: task.startedAt,
    updatedAt: task.updatedAt,
    finishedAt: task.finishedAt,
    cancelledAt: task.cancelledAt,
    cancellationConfirmed: task.cancellationConfirmed === true,
    cancelRequestedAt: task.cancelRequestedAt,
    cancelFailedAt: task.cancelFailedAt,
    cancelError: task.cancelError,
    processIdentity: task.processIdentity,
    launcherIdentity: task.launcherIdentity,
    stdoutPath: task.stdoutPath,
    stderrPath: task.stderrPath,
    exitCode: task.exitCode,
    signal: task.signal
  };
}

function permissionCommandForTool(name: string, input: Record<string, unknown> = EMPTY_RECORD) {
  if (name === "background_terminal_cancel") {
    return `cancel background terminal ${String(input.taskId ?? "").trim()}`;
  }
  return input.command;
}

/**
 * @param {string} name
 * @param {Record<string, any>} input
 * @param {Record<string, any>} _definition
 * @param {Record<string, any> | null} result
 */
function interruptedToolExecution(name: string, input: Record<string, unknown>, _definition: ToolDefinition | Record<string, unknown> = EMPTY_RECORD, result: Record<string, unknown> | null = null) {
  return {
    ok: false,
    interrupted: true,
    error: result?.error ?? { code: "TOOL_INTERRUPTED", message: `${name} was interrupted by the local user.` },
    result: result ?? undefined,
    input
  };
}

async function emitToolHook(options: ToolRuntimeOptions, event: string, name: string, input: Record<string, unknown>, definition: ToolDefinition, execution: unknown = null) {
  const exec = isPlainObject(execution) ? execution : null;
  const execResult = isPlainObject(exec?.result) ? exec.result : EMPTY_RECORD;
  return runHooks({
    config: options.config,
    cwd: options.cwd,
    env: options.env,
    hooksTrusted: options.hooksTrusted,
    event,
    sessionId: options.parentSessionId,
    payload: {
      toolName: name,
      risk: definition.risk,
      input,
      targetPaths: collectHookTargetPaths(input, execResult),
      ok: exec?.ok,
      blocked: exec?.blocked,
      decision: exec?.decision,
      error: exec?.error,
      result: summarizeToolResultForHook(execResult)
    }
  });
}

async function emitPermissionDeniedHook(options: ToolRuntimeOptions, name: string, input: Record<string, unknown>, definition: ToolDefinition, decision: unknown) {
  return runHooks({
    config: options.config,
    cwd: options.cwd,
    env: options.env,
    hooksTrusted: options.hooksTrusted,
    event: "permission.denied",
    sessionId: options.parentSessionId,
    payload: {
      toolName: name,
      risk: definition.risk,
      input,
      targetPaths: collectHookTargetPaths(input, EMPTY_RECORD),
      decision
    }
  });
}

async function emitFileChangedHook(options: ToolRuntimeOptions, name: string, input: Record<string, unknown>, result: Record<string, unknown>) {
  return runHooks({
    config: options.config,
    cwd: options.cwd,
    env: options.env,
    hooksTrusted: options.hooksTrusted,
    event: "file.changed",
    sessionId: options.parentSessionId,
    payload: {
      toolName: name,
      path: result.path ?? input.path ?? null,
      targetPaths: collectHookTargetPaths(input, result),
      created: result.created === true,
      edited: result.edited === true,
      diffBytes: Buffer.byteLength(String(result.diff ?? ""), "utf8"),
      diffTruncated: result.diffTruncated === true
    }
  });
}

async function emitTodoUpdatedHook(options: ToolRuntimeOptions, input: Record<string, unknown>, result: Record<string, unknown>) {
  return runHooks({
    config: options.config,
    cwd: options.cwd,
    env: options.env,
    hooksTrusted: options.hooksTrusted,
    event: "todo.updated",
    sessionId: options.parentSessionId,
    payload: {
      input,
      count: Array.isArray(result?.todos) ? result.todos.length : 0,
      todos: Array.isArray(result?.todos)
        ? result.todos.map((todo: unknown) => {
          const item = isPlainObject(todo) ? todo : EMPTY_RECORD;
          return { id: item.id, status: item.status, content: item.content };
        })
        : []
    }
  });
}

async function finishTool(options: ToolRuntimeOptions, name: string, input: Record<string, unknown>, definition: ToolDefinition, execution: unknown) {
  const exec = isPlainObject(execution) ? execution : EMPTY_RECORD;
  const event = exec.ok === true ? "tool.after" : "tool.failed";
  await emitToolHook(options, event, name, input, definition, execution);
  return execution;
}

function summarizeHookBlock(hookResult: unknown) {
  const result = (hookResult ?? EMPTY_RECORD) as HookRunResult;
  const blocking = result.results?.find((item) => item.blocked);
  return {
    event: blocking?.event ?? "tool.before",
    name: blocking?.hook ?? null,
    message: blocking?.message ?? result.blockingError?.message ?? "blocked by hook"
  };
}

function summarizeToolResultForHook(result: Record<string, unknown>) {
  if (!result || typeof result !== "object") {
    return result;
  }
  return {
    path: result.path,
    created: result.created,
    edited: result.edited,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    interrupted: result.interrupted,
    bytesRead: result.bytesRead,
    bytesWritten: result.bytesWritten,
    truncated: result.truncated,
    diffBytes: result.diff ? Buffer.byteLength(String(result.diff), "utf8") : undefined,
    stdoutBytes: result.stdout ? Buffer.byteLength(String(result.stdout), "utf8") : undefined,
    stderrBytes: result.stderr ? Buffer.byteLength(String(result.stderr), "utf8") : undefined,
    contentBytes: result.content ? Buffer.byteLength(String(result.content), "utf8") : undefined
  };
}

async function runSkillSubagent(options: ToolRuntimeOptions, skill: SkillRecord, message: string) {
  const baseConfig = options.config ?? await loadConfig({ cwd: options.cwd, env: options.env });
  const baseProfileName = asString(skill.agent) || "explorer";
  const baseProfile = getAgentProfile(baseProfileName, baseConfig, { cwd: options.cwd });
  if (!baseProfile) {
    return {
      ok: false,
      error: { code: "SKILL_AGENT_NOT_FOUND", message: `Skill agent is not configured: ${baseProfileName}` }
    };
  }
  const profileName = `skill-${skill.name}`.replace(/[^A-Za-z0-9._-]+/g, "-");
  const fullAccess = Boolean(options.policy?.fullAccess);
  const allowedTools = Array.isArray(skill.allowedTools) ? skill.allowedTools : [];
  const tools = !fullAccess && allowedTools.length > 0
    ? baseProfile.tools.filter((tool) => allowedTools.includes(tool))
    : baseProfile.tools;
  const config = {
    ...baseConfig,
    agents: {
      ...(baseConfig.agents ?? {}),
      profiles: [
        ...(baseConfig.agents?.profiles ?? []),
        {
          name: profileName,
          mode: baseProfile.mode,
          tools,
          hidden: true,
          model: skill.model ?? baseProfile.model ?? null,
          description: `Skill fork agent for ${skill.name}`,
          system: [
            `Apply the local skill '${skill.name}' as a bounded workflow.`,
            fullAccess
              ? "Full access mode is active: the parent session explicitly allows this skill fork to use the base profile's full toolset."
              : `Declared allowed tools: ${tools.length > 0 ? tools.join(", ") : "none"}.`,
            "",
            "Skill instructions:",
            skill.content
          ].join("\n")
        }
      ]
    }
  };
  const { runSubagent } = await import("../agents/runner.ts");
  return runSubagent({
    cwd: options.cwd,
    config,
    env: options.env,
    signal: options.signal,
    readonly: Boolean(options.policy?.readonly),
    allowWrite: Boolean(options.policy?.approvals?.workspaceWrites),
    allowCommand: Boolean(options.policy?.approvals?.workspaceCommands),
    fullAccess: Boolean(options.policy?.fullAccess),
    workflowState: options.workflowState,
    approvalCallback: options.approve,
    onBackgroundTerminalEvent: options.onBackgroundTerminalEvent,
    parentSessionId: options.parentSessionId,
    backgroundParentSessionId: options.backgroundParentSessionId ?? options.parentSessionId,
    hooksTrusted: options.hooksTrusted,
    profileName,
    allowHiddenProfile: true,
    query: message || `Run skill ${skill.name}.`
  });
}

/**
 * @param {string} cwd
 * @param {Record<string, any>} skill
 */
function relativizeSkill(cwd: string, skill: SkillRecord) {
  const skillPath = asString(skill.path);
  const skillRoot = asString(skill.root);
  return {
    ...skill,
    path: skillPath ? path.relative(cwd, skillPath) || path.basename(skillPath) : skill.path,
    root: skillRoot ? path.relative(cwd, skillRoot) || path.basename(skillRoot) : skill.root
  };
}

/**
 * @param {Parameters<typeof createToolRuntime>[0]} options
 * @param {Record<string, any>} input
 * @param {Record<string, any>} definition
 */
async function runAgentTool(options: ToolRuntimeOptions, input: Record<string, unknown>, definition: ToolDefinition) {
  const profileName = String(input.profile ?? input.profileName ?? "");
  const profile = getAgentProfile(profileName, options.config, { cwd: options.cwd });
  if (!profile) {
    const available = listAgentProfileLabels(options.config ?? EMPTY_RECORD, { cwd: options.cwd }).join(", ");
    return {
      ok: false,
      error: {
        code: "AGENT_PROFILE_NOT_FOUND",
        message: `Unknown agent profile: ${profileName}. Available profiles: ${available || "none"}`
      }
    };
  }

  const agentRisk = agentRunRisk(profile);
  const decision = decidePermission(
    {
      toolName: "agent_run",
      risk: agentRisk,
      cwd: options.cwd,
      summary: `Run local subagent ${profile.name}${profile.purpose ? ` (${profile.purpose})` : ""}`
    },
    { workspace: options.cwd, ...(options.policy ?? EMPTY_POLICY) }
  );

  if (decision.decision === "ask" && options.approve) {
    const approved = await options.approve({
      toolName: "agent_run",
      input,
      decision,
      definition
    });
    if (!approved) {
      await emitPermissionDeniedHook(options, "agent_run", input, definition, decision);
      await writeBlockedAgentTaskRecord(options, input, profile, decision);
      return { ok: false, blocked: true, decision };
    }
  } else if (decision.decision !== "allow") {
    await emitPermissionDeniedHook(options, "agent_run", input, definition, decision);
    await writeBlockedAgentTaskRecord(options, input, profile, decision);
    return { ok: false, blocked: true, decision };
  }

  const { runSubagent } = await import("../agents/runner.ts");
  if (shouldRunAgentInBackground(options, input)) {
    return startBackgroundAgentTool(options, input, definition, profile, runSubagent);
  }
  return runSubagent({
    cwd: options.cwd,
    config: options.config,
    env: options.env,
    signal: options.signal,
    readonly: Boolean(options.policy?.readonly),
    allowWrite: Boolean(options.policy?.approvals?.workspaceWrites),
    allowCommand: Boolean(options.policy?.approvals?.workspaceCommands),
    fullAccess: Boolean(options.policy?.fullAccess),
    workflowState: options.workflowState,
    approvalCallback: options.approve,
    onBackgroundTerminalEvent: options.onBackgroundTerminalEvent,
    parentSessionId: options.parentSessionId,
    backgroundParentSessionId: options.backgroundParentSessionId ?? options.parentSessionId,
    hooksTrusted: options.hooksTrusted,
    taskId: typeof input.taskId === "string" && input.taskId.trim() ? input.taskId.trim() : undefined,
    profileName: profile.name,
    title: typeof input.title === "string" && input.title.trim() ? input.title.trim() : undefined,
    routeDecision: buildAgentRouteDecision(input, profile),
    writeScope: input.writeScope,
    acceptance: input.acceptance,
    contextPack: isPlainObject(input.contextPack) ? input.contextPack : undefined,
    projectWorkSummary: options.projectWorkSummary,
    query: String(input.query ?? ""),
    visualEvidence: resolveAgentVisualEvidence(options, profile, input)
  });
}

function resolveAgentVisualEvidence(
  options: ToolRuntimeOptions,
  profile: AgentProfile,
  input: Record<string, unknown>
) {
  const visualProfile = profile.purpose === "visual" || profile.name === "visual-verifier";
  if (!visualProfile || !options.visualEvidence) {
    return [];
  }
  const requested = normalizeEvidenceIds(input.evidenceIds);
  const selected = requested.length > 0
    ? resolveVisualEvidence(options.visualEvidence, requested)
    : pendingVisualEvidence(options.visualEvidence);
  markVisualEvidenceStatus(options.visualEvidence, selected.map((item) => item.id), "inspected");
  return selected;
}

function shouldRunAgentInBackground(options: ToolRuntimeOptions, input: Record<string, unknown>) {
  const config = options.config?.agents?.backgroundWakeup;
  if (config?.enabled === false) {
    return false;
  }
  if (input.background === true) {
    return true;
  }
  return config?.defaultForModelAgentRun === true && input.background !== false;
}

async function startBackgroundAgentTool(
  options: ToolRuntimeOptions,
  input: Record<string, unknown>,
  definition: ToolDefinition,
  profile: AgentProfile,
  runSubagent: (options: Parameters<typeof import("../agents/runner.ts").runSubagent>[0]) => Promise<SubagentResult>
) {
  const taskId = typeof input.taskId === "string" && input.taskId.trim()
    ? input.taskId.trim()
    : `task-${crypto.randomUUID()}`;
  const groupId = normalizeGroupId(input.groupId) ?? `group-${crypto.randomUUID()}`;
  let waitFor = pickEnum(
    input.waitForGroup,
    ["all", "any", "none"] as const,
    pickEnum(options.config?.agents?.backgroundWakeup?.defaultWaitFor, ["all", "any", "none"] as const, "all") ?? "all"
  ) ?? "all";
  let wakeParent = input.wakeParent !== false && options.config?.agents?.backgroundWakeup?.autoQueueParentPrompt !== false;
  const wakeReason = typeof input.wakeReason === "string" && input.wakeReason.trim()
    ? input.wakeReason.trim()
    : "后台子任务完成后继续主控编排";
  const groupStore = createAgentTaskGroupStore({ cwd: options.cwd });
  const ensuredGroup = await groupStore.ensureGroup({
    id: groupId,
    parentSessionId: options.parentSessionId ?? null,
    status: "running",
    waitFor,
    wakeParent,
    wakeReason,
    taskIds: [taskId],
    latestProgress: `后台子任务 ${profile.name} 已启动`,
    metadata: {
      source: "agent_run",
      background: true
    }
  });
  if (!ensuredGroup.ok) {
    return { ok: false, error: ensuredGroup.error };
  }
  const wakePolicyMerged = ensuredGroup.group.waitFor !== waitFor || ensuredGroup.group.wakeParent !== wakeParent;
  waitFor = ensuredGroup.group.waitFor as "all" | "any" | "none";
  wakeParent = ensuredGroup.group.wakeParent;
  await runHooks({
    config: options.config,
    cwd: options.cwd,
    env: options.env,
    hooksTrusted: options.hooksTrusted,
    event: "subagent.group.started",
    sessionId: options.parentSessionId,
    taskId,
    payload: {
      groupId,
      taskId,
      profile: profile.name,
      waitFor,
      wakeParent,
      status: "running"
    }
  });
  void notifyBackgroundAgentEvent(options, {
    type: "subagent_group_started",
    groupId,
    taskId,
    profile: profile.name,
    waitFor,
    wakeParent
  });

  const controller = new AbortController();
  const unregister = registerBackgroundAgentTask({
    taskId,
    groupId,
    parentSessionId: options.parentSessionId,
    profile: profile.name,
    controller
  });
  const runPromise = runSubagent({
    cwd: options.cwd,
    config: options.config,
    env: options.env,
    signal: controller.signal,
    readonly: Boolean(options.policy?.readonly),
    allowWrite: Boolean(options.policy?.approvals?.workspaceWrites),
    allowCommand: Boolean(options.policy?.approvals?.workspaceCommands),
    fullAccess: Boolean(options.policy?.fullAccess),
    workflowState: options.workflowState,
    approvalCallback: options.approve,
    onBackgroundTerminalEvent: options.onBackgroundTerminalEvent,
    parentSessionId: options.parentSessionId,
    backgroundParentSessionId: options.backgroundParentSessionId ?? options.parentSessionId,
    groupId,
    hooksTrusted: options.hooksTrusted,
    taskId,
    profileName: profile.name,
    title: typeof input.title === "string" && input.title.trim() ? input.title.trim() : undefined,
    routeDecision: buildAgentRouteDecision(input, profile),
    writeScope: input.writeScope,
    acceptance: input.acceptance,
    contextPack: isPlainObject(input.contextPack) ? input.contextPack : undefined,
    projectWorkSummary: options.projectWorkSummary,
    query: String(input.query ?? ""),
    visualEvidence: resolveAgentVisualEvidence(options, profile, input)
  });

  runPromise
    .then((result) => finalizeBackgroundAgentTool(options, {
      groupId,
      taskId,
      profile,
      result,
      waitFor,
      wakeParent,
      wakeReason
    }))
    .catch((error: unknown) => finalizeBackgroundAgentTool(options, {
      groupId,
      taskId,
      profile,
      result: {
        ok: false,
        profile: profile.name,
        error: {
          code: "BACKGROUND_AGENT_ERROR",
          message: error instanceof Error ? error.message : String(error)
        }
      },
      waitFor,
      wakeParent,
      wakeReason
    }))
    .catch((error: unknown) => {
      if (!options.collectBackgroundResults) throw error;
      return notifyBackgroundAgentEvent(options, {
        type: "subagent_delivery_failed", taskId, message: String(error)
      });
    })
    .finally(() => {
      unregister();
    });

  return {
    ok: true,
    background: true,
    profile: profile.name,
    taskId,
    groupId,
    taskStatus: "running",
    outputSummary: `后台子智能体 ${profile.name} 已启动；group=${groupId}，完成后将${wakeParent && waitFor !== "none" ? "自动唤醒主控" : "记录结果" }。${wakePolicyMerged ? "同组唤醒设置已合并，保留已开启的唤醒并采用更严格的等待条件。" : ""}`,
    result: {
      taskId,
      groupId,
      profile: profile.name,
      status: "running",
      background: true,
      waitForGroup: waitFor,
      wakeParent,
      wakePolicyMerged
    }
  };
}

async function finalizeBackgroundAgentTool(options: ToolRuntimeOptions, state: {
  groupId: string;
  taskId: string;
  profile: AgentProfile;
  result: SubagentResult | Record<string, unknown>;
  waitFor: string;
  wakeParent: boolean;
  wakeReason: string;
}) {
  const groupStore = createAgentTaskGroupStore({ cwd: options.cwd });
  const taskStore = createAgentTaskStore({ cwd: options.cwd });
  await persistBackgroundAgentResultIfNeeded(taskStore, state);
  type GroupUpdateResult = { ok?: boolean; group?: AgentGroupRecord };
  const asGroupUpdate = (value: unknown): GroupUpdateResult => (
    value && typeof value === "object" ? value as GroupUpdateResult : {}
  );
  let groupResult = asGroupUpdate(await groupStore.readGroup(state.groupId));
  if (options.collectBackgroundResults && !groupResult.group) throw new Error("找不到后台任务组");
  if (!groupResult.ok) {
    return;
  }
  let group = groupResult.group;
  if (!group) {
    return;
  }
  const tasks = await readGroupTasks(groupStore, taskStore, state.groupId);
  const summary = summarizeGroupStatus(tasks, { waitFor: group.waitFor });
  const completedAt = summary.completed ? new Date().toISOString() : null;
  const patch = {
    status: summary.status,
    completedAt,
    latestProgress: summary.summary,
    summary: summary.summary
  };
  groupResult = asGroupUpdate(await groupStore.updateGroup(state.groupId, patch));
  if (!groupResult.ok && options.collectBackgroundResults) throw new Error("无法更新后台任务组");
  if (!groupResult.ok) {
    return;
  }
  group = groupResult.group ?? group;
  if (summary.completed && group) {
    await runHooks({
      config: options.config,
      cwd: options.cwd,
      env: options.env,
      hooksTrusted: options.hooksTrusted,
      event: "subagent.group.completed",
      sessionId: options.parentSessionId,
      taskId: state.taskId,
      payload: {
        groupId: state.groupId,
        taskIds: group.taskIds,
        status: group.status,
        summary: group.summary
      }
    });
  }
  await notifyBackgroundAgentEvent(options, {
    type: "subagent_group_progress",
    groupId: state.groupId,
    taskId: state.taskId,
    profile: state.profile.name,
    status: group.status,
    waitFor: group.waitFor,
    wakeParent: group.wakeParent,
    completed: summary.completed,
    summary: summary.summary
  });
  // A managed session consumes each member exactly once, including late siblings of an "any" group.
  if (options.collectBackgroundResults) {
    const child = tasks.find((task) => task.id === state.taskId);
    if (!child) throw new Error("找不到子智能体回传记录");
    await notifyBackgroundAgentEvent(options, {
      type: "subagent_delivery", taskId: state.taskId, status: child.status,
      title: child.title, summary: child.outputSummary || child.output || child.latestProgress,
      wakePrompt: buildSubagentGroupWakePrompt({ group: { id: group.id, parentSessionId: group.parentSessionId, wakeReason: group.wakeReason }, tasks: [child],
        maxBytes: options.config?.agents?.backgroundWakeup?.maxWakeSummaryBytes })
    });
    return;
  }
  if (!group || !shouldQueueWakePrompt(group, summary)) {
    return;
  }
  const maxBytes = options.config?.agents?.backgroundWakeup?.maxWakeSummaryBytes;
  const wakePrompt = buildSubagentGroupWakePrompt({
    group: {
      id: group.id,
      parentSessionId: group.parentSessionId,
      wakeReason: group.wakeReason
    },
    tasks,
    maxBytes
  });
  noteWakeHandoff({
    groupId: state.groupId,
    parentSessionId: String(group.parentSessionId ?? options.parentSessionId ?? ""),
    cwd: options.cwd,
    wakePrompt,
    summary: String(group.summary ?? ""),
    taskId: state.taskId,
    profile: state.profile.name,
    notedAt: new Date().toISOString()
  });
  groupResult = asGroupUpdate(await groupStore.updateGroup(state.groupId, {
    wakePrompt,
    wakePromptQueuedAt: new Date().toISOString(),
    latestProgress: "后台子任务组已完成，已生成主控续跑提示"
  }));
  group = groupResult.ok ? (groupResult.group ?? group) : group;
  await runHooks({
    config: options.config,
    cwd: options.cwd,
    env: options.env,
    hooksTrusted: options.hooksTrusted,
    event: "subagent.group.wakeup_queued",
    sessionId: options.parentSessionId,
    taskId: state.taskId,
    payload: {
      groupId: state.groupId,
      taskIds: group?.taskIds,
      status: group?.status,
      wakePromptBytes: Buffer.byteLength(wakePrompt, "utf8")
    }
  });
  await notifyBackgroundAgentEvent(options, {
    type: "subagent_group_wakeup",
    groupId: state.groupId,
    taskId: state.taskId,
    profile: state.profile.name,
    status: group?.status,
    waitFor: group?.waitFor,
    wakeParent: group?.wakeParent,
    wakePrompt,
    summary: group?.summary
  });
}

async function readGroupTasks(
  groupStore: ReturnType<typeof createAgentTaskGroupStore>,
  taskStore: ReturnType<typeof createAgentTaskStore>,
  groupId: string
) {
  const groupResult = await groupStore.readGroup(groupId);
  const group = groupResult.ok ? groupResult.group as AgentGroupRecord | undefined : undefined;
  const taskIds = Array.isArray(group?.taskIds) ? group.taskIds : [];
  const tasks = [];
  for (const id of taskIds) {
    const result = await taskStore.readTask(id);
    if (result.ok) {
      tasks.push(result.task);
    }
  }
  return tasks;
}

async function persistBackgroundAgentResultIfNeeded(
  taskStore: ReturnType<typeof createAgentTaskStore>,
  state: {
    taskId: string;
    result: SubagentResult | Record<string, unknown>;
  }
) {
  const read = await taskStore.readTask(state.taskId);
  if (!read.ok || TERMINAL_AGENT_TASK_STATUSES.has(String(read.task.status))) {
    return;
  }
  const result = isPlainObject(state.result) ? state.result : EMPTY_RECORD;
  const interrupted = result.interrupted === true;
  const ok = result.ok === true;
  const partial = result.partial === true;
  const error = isPlainObject(result.error)
    ? result.error
    : ok
      ? null
      : {
        code: "BACKGROUND_AGENT_ERROR",
        message: "后台子智能体异常结束"
      };
  const now = new Date().toISOString();
  await taskStore.updateTask(state.taskId, {
    status: ok ? (partial ? "partial" : "completed") : interrupted ? "interrupted" : "failed",
    finishedAt: now,
    heartbeatAt: now,
    progressAt: now,
    latestProgress: interrupted
      ? (typeof result.output === "string" && result.output.trim() ? "子智能体已中断，已保留工具记录和草稿" : "后台子智能体已中断")
      : ok
        ? (partial ? "子智能体阶段性暂停，可继续" : "子智能体已完成")
        : String(error?.message ?? "后台子智能体异常结束"),
    ...(typeof result.output === "string" && result.output.trim()
      ? {
        outputSummary: result.output.split(/\r?\n/).slice(0, 8).join("\n"),
        output: result.output
      }
      : {}),
    ...(Array.isArray(result.tools) ? { toolCalls: result.tools } : {}),
    ...(typeof result.continuationPrompt === "string" ? { continuationPrompt: result.continuationPrompt } : {}),
    error: ok ? null : error
  });
}

function shouldQueueWakePrompt(group: AgentGroupRecord, summary: { completed?: boolean; status?: string; summary?: string }) {
  if (!summary.completed || group.wakeParent === false || group.waitFor === "none" || group.wakePromptQueuedAt) {
    return false;
  }
  return true;
}

async function notifyBackgroundAgentEvent(options: ToolRuntimeOptions, event: Record<string, unknown>) {
  if (typeof options.onBackgroundAgentEvent !== "function") {
    return;
  }
  try {
    await options.onBackgroundAgentEvent(event);
  } catch {
    // UI notifications must not break background agent completion.
  }
}

async function notifyBackgroundTerminalEvent(options: ToolRuntimeOptions, event: Record<string, unknown>) {
  if (typeof options.onBackgroundTerminalEvent !== "function") {
    return;
  }
  try {
    await options.onBackgroundTerminalEvent(event);
  } catch {
    // UI notifications must not break tool execution.
  }
}

function normalizeGroupId(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {
    return null;
  }
  return safeGroupId(text);
}

function buildAgentRouteDecision(input: Record<string, unknown>, profile: AgentProfile) {
  const difficulty = pickEnum(input.difficulty, ["quick", "standard", "deep"] as const, null);
  const risk = pickEnum(input.risk, ["low", "medium", "high"] as const, null);
  const routeDecision = {
    profile: profile.name,
    purpose: pickEnum(input.purpose, ["explore", "research", "plan", "execute", "verify", "review", "browser", "visual"] as const, asString(profile.purpose) ?? null),
    difficulty,
    risk,
    modelTier: typeof input.modelTier === "string" && input.modelTier.trim()
      ? input.modelTier.trim()
      : inferAgentModelTier({ profile, difficulty, risk })
  };
  return Object.fromEntries(Object.entries(routeDecision).filter(([, value]) => value !== null && value !== undefined && value !== ""));
}

function agentRunRisk(profile: AgentProfile) {
  if (profile.purpose === "browser" || profile.purpose === "visual" || profile.name === "browser-verifier" || profile.name === "visual-verifier") {
    return "browser";
  }
  if (profile.mode === "write-capable") {
    return "write";
  }
  if (profile.mode === "execute") {
    return "execute";
  }
  return "read";
}

async function writeBlockedAgentTaskRecord(options: ToolRuntimeOptions, input: Record<string, unknown>, profile: AgentProfile, decision: PermissionDecision) {
  const taskId = typeof input.taskId === "string" && input.taskId.trim() ? input.taskId.trim() : null;
  if (!taskId) {
    return null;
  }
  try {
    const store = createAgentTaskStore({ cwd: options.cwd });
    const now = new Date().toISOString();
    return await store.createTask({
      id: taskId,
      parentSessionId: options.parentSessionId ?? null,
      childSessionId: `agent-${profile.name}-blocked`,
      profile: profile.name,
      purpose: profile.purpose ?? null,
      title: `Blocked ${profile.name} subagent`,
      prompt: String(input.query ?? ""),
      contextPack: input.contextPack && typeof input.contextPack === "object" ? input.contextPack : null,
      routeDecision: buildAgentRouteDecision(input, profile),
      status: "blocked",
      mode: profile.mode,
      startedAt: now,
      finishedAt: now,
      latestProgress: decision.reason ?? "子智能体被权限策略阻止",
      outputSummary: decision.reason ?? "子智能体被权限策略阻止",
      output: [
        "子智能体未启动。",
        "",
        `profile: ${profile.name}`,
        `status: blocked`,
        `reason: ${decision.reason ?? "permission denied"}`,
        "",
        "这是启动 agent_run 时的权限阻止记录，子智能体模型请求尚未发出。"
      ].join("\n"),
      error: {
        code: "AGENT_RUN_BLOCKED",
        message: decision.reason ?? "Subagent launch was blocked by permission policy.",
        decision
      }
    });
  } catch {
    return null;
  }
}

async function writeInvalidAgentTaskRecord(options: ToolRuntimeOptions, input: Record<string, unknown>, error: { code?: string; message?: string }) {
  const taskId = typeof input.taskId === "string" && input.taskId.trim() ? input.taskId.trim() : null;
  if (!taskId) {
    return null;
  }
  try {
    const store = createAgentTaskStore({ cwd: options.cwd });
    const profileName = typeof input.profile === "string" && input.profile.trim() ? input.profile.trim() : "agent";
    const now = new Date().toISOString();
    return await store.createTask({
      id: taskId,
      parentSessionId: options.parentSessionId ?? null,
      childSessionId: `agent-${profileName}-invalid`,
      profile: profileName,
      purpose: typeof input.purpose === "string" ? input.purpose : null,
      title: `Invalid ${profileName} subagent request`,
      prompt: typeof input.query === "string" ? input.query : "",
      contextPack: input.contextPack && typeof input.contextPack === "object" ? input.contextPack : null,
      routeDecision: {
        profile: profileName,
        ...(typeof input.modelTier === "string" ? { modelTier: input.modelTier } : {})
      },
      status: "failed",
      mode: "invalid",
      startedAt: now,
      finishedAt: now,
      latestProgress: error?.message ?? "agent_run input validation failed",
      outputSummary: error?.message ?? "agent_run input validation failed",
      output: [
        "子智能体未启动。",
        "",
        `profile: ${profileName}`,
        "status: failed",
        `reason: ${error?.message ?? "invalid agent_run input"}`,
        "",
        "这是 agent_run 输入校验失败记录；子智能体模型请求尚未发出。"
      ].join("\n"),
      error: {
        code: error?.code ?? "TOOL_INPUT_INVALID",
        message: error?.message ?? "Invalid agent_run input"
      }
    });
  } catch {
    return null;
  }
}

function inferAgentModelTier({ profile, difficulty, risk }: { profile?: AgentProfile; difficulty?: unknown; risk?: unknown }) {
  if (risk === "high" || difficulty === "deep") {
    return "strong";
  }
  return profile?.modelTier ?? null;
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T | null): T | null {
  const text = typeof value === "string" ? value.trim() : "";
  return (allowed as readonly string[]).includes(text) ? text as T : fallback;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asRecordArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value as Record<string, unknown>[] : [];
}

function asPermissionRisk(value: string): PermissionRequest["risk"] {
  switch (value) {
    case "read":
    case "write":
    case "execute":
    case "network":
    case "browser":
    case "document":
    case "mcp":
    case "memory":
      return value;
    default:
      return "read";
  }
}

function asResultRecord(value: unknown): Record<string, unknown> {
  return isPlainObject(value) ? value : EMPTY_RECORD;
}

function lookupHandler(name: string): BuiltinHandler | undefined {
  if (!Object.prototype.hasOwnProperty.call(HANDLERS, name)) {
    return undefined;
  }
  return HANDLERS[name as keyof typeof HANDLERS] as BuiltinHandler;
}

/**
 * @param {ReturnType<typeof createWorkflowState>} workflowState
 * @param {string} name
 * @param {Record<string, any>} input
 * @param {Record<string, any>} result
 */
function recordToolEffect(workflowState: ReturnType<typeof createWorkflowState>, name: string, input: Record<string, unknown>, result: Record<string, unknown>, cwd: string = "") {
  if (name === "write_file") {
    recordFileChange(workflowState, {
      toolName: name,
      path: result.path,
      created: result.created,
      diffBytes: Buffer.byteLength(String(result.diff ?? ""), "utf8"),
      diffTruncated: result.diffTruncated
    });
  } else if (name === "edit_file" && result.edited !== false) {
    recordFileChange(workflowState, {
      toolName: name,
      path: result.path,
      edited: true,
      diffBytes: Buffer.byteLength(String(result.diff ?? ""), "utf8"),
      diffTruncated: result.diffTruncated
    });
  } else if (name === "powershell" || name === "bash") {
    recordValidation(workflowState, {
      toolName: name,
      command: input.command,
      exitCode: result.exitCode,
      timedOut: result.timedOut,
      interrupted: result.interrupted,
      durationMs: result.durationMs,
      stdout: result.stdout,
      stderr: result.stderr,
      stdoutTruncated: result.stdoutTruncated,
      stderrTruncated: result.stderrTruncated,
      error: result.error
    });
    for (const artifact of collectShellArtifacts(cwd, {
      command: input.command,
      stdout: result.stdout,
      stderr: result.stderr,
      durationMs: result.durationMs
    })) {
      recordFileChange(workflowState, {
        toolName: name,
        path: artifact.path,
        created: artifact.created
      });
    }
  }
}

/**
 * @param {{ required?: string[] }} schema
 * @param {Record<string, any>} input
 */
function validateInput(schema: { required?: string[] }, input: Record<string, unknown>) {
  for (const key of schema.required ?? []) {
    if (!(key in input)) {
      return {
        ok: false,
        error: { code: "TOOL_INPUT_INVALID", message: `Missing required input field: ${key}` }
      };
    }
  }
  return { ok: true };
}

function normalizeToolInput(name: string, input: Record<string, unknown> = {}) {
  if (name === "agent_run") {
    const next = { ...input };
    if (!("query" in next)) {
      for (const key of ["message", "prompt", "task", "instruction", "instructions"]) {
        if (typeof next[key] === "string" && next[key].trim()) {
          next.query = next[key];
          break;
        }
      }
    }
    return next;
  }
  if (name === "web_fetch") {
    const next = { ...input };
    if (!("url" in next)) {
      for (const key of ["target", "uri", "href", "link"]) {
        if (typeof next[key] === "string") {
          next.url = next[key];
          break;
        }
      }
    }
    if (typeof next.url === "string") {
      next.url = normalizeLooseHttpUrl(next.url);
    }
    return next;
  }
  if ((name === "powershell" || name === "bash") && !("command" in input)) {
    for (const key of ["cmd", "script", "commandText"]) {
      if (typeof input[key] === "string") {
        return { ...input, command: input[key] };
      }
    }
  }
  return input;
}

function isKnownLongTerminalCommand(command: string) {
  const text = String(command ?? "").toLowerCase();
  return text.includes("antscan_downloader.cli") && /\bdiscover\b/.test(text);
}

function normalizeLooseHttpUrl(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) {
    return text;
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    return text;
  }
  if (/^(?:localhost|127(?:\.\d{1,3}){3}|\[?::1\]?)(?::\d+)?(?:[/?#]|$)/i.test(text)) {
    return `http://${text}`;
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(text)) {
    return `https://${text}`;
  }
  return text;
}
