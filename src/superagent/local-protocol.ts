import path from "node:path";
import { userConfigDir } from "../permissions/workspace-trust.ts";
import type { ProjectClone, ProjectRegistration, ProjectTask } from "./state.ts";
import type { ExecutionChild, ExecutionOperation } from "./project-records.ts";
import type { LabModel } from "../model-gateway/models.ts";
import type { Preferences } from "./preferences.ts";

export const SERVICE_FLAG = "--superagent-service";
export const SERVICE_VERSION = 1;
export const STATE_HEARTBEAT_MS = 15_000;
export const TUI_CHAT_PAGE_SIZE = 25;
export const CHAT_HISTORY_PAGE_SIZE = 40;
export const TASK_HISTORY_PAGE_SIZE = 30;

export type SuperagentPermissions = { readonly?: boolean; approveWorkspace?: boolean };
export type ControllerModelProvider = { id: string; label: string };
export type ControllerModelOption = Pick<LabModel, "id" | "label" | "description" | "thinking" | "contextTokens"> & {
  provider?: ControllerModelProvider;
  effortLevels?: string[];
  newlyAdded?: boolean;
};
export type ControllerModelRefresh = { providerId: string; addedIds: string[]; message: string };
export type ControllerEfforts = { current: string | null; levels: string[] };
export type ControllerModelCatalog = {
  effortPicker?: boolean; current: string; currentProvider?: ControllerModelProvider; models: ControllerModelOption[];
  roleModels?: Preferences["roles"];
};
export type LocalEndpoint = { version: number; port: number; token: string; pid: number };
export type ChatMessage = { projectState?: string; taskId?: string; role: "user" | "assistant"; content: string; timelineLabel?: string; id?: number; at?: string; projectId?: string };
export type ControllerTaskReportDraft = { id: string; text: string };
export type ChatHistoryPage = { conversationId: string; messages: ChatMessage[]; before: number | null };
export type TaskSummary = ProjectTask & { project?: string; modeLabel: string };
export type TaskHistoryPage = { tasks: TaskSummary[]; before: string | null };
export type ApprovalSummary = { kind?: "general-access"; id: string; taskId: string; project: string; tool: string; preview: string };
export type TaskQuestion = { id: string; taskId: string; project: string; title: string; kind?: "concurrency" | "computer-takeover"; request: Record<string, unknown> };
export const START_CONCURRENT_TASK = "立即启动";
export type DispatchReceipt = {
  taskId: string; title: string; project: string; mode: string; reason: string;
  cloneName?: string;
  status: "starting" | "queued" | "confirmation_required";
  queueReason?: string;
};
export type ControllerUsage = {
  contextTokens: number;
  promptTokens?: number;
  cachePercent?: number;
  cumulativePercent?: number;
  requesting?: boolean;
  compacting?: boolean;
  compaction?: string;
  cachedPromptTokens?: number;
  providerInputTokens?: number;
};
export type TaskQuestionAnswer = {
  answer: string;
  selectedChoice?: string | null;
  selectedChoices?: string[];
  customAnswer?: string | null;
  cancelled?: boolean;
  workflowReminder?: string | null;
};
export type TaskFile = { path: string; relativePath: string; inProcess: boolean; delivered: boolean };
export type TaskDetail = {
  task: ProjectTask;
  output?: string;
  activity?: string;
  operations?: ExecutionOperation[];
  children?: ExecutionChild[];
  archiveOnly?: boolean;
};
export type CloneSummary = ProjectClone & { model?: string; running: number; queued: number };
export type CloneDetail = { clone: CloneSummary; progress: string; tasks: TaskSummary[]; tasksBefore?: string | null };
export type LocalSnapshot = {
  stateRevision?: number;
  chatRevision?: number;
  conversationId?: string;
  historyBefore?: number | null;
  conversation: ChatMessage[];
  pending: { id: string; prompt: string; additionalPrompts?: string[]; text?: string; steering?: boolean; guidance?: string[] } | null;
  taskReportDraft?: ControllerTaskReportDraft;
  projectOpening?: { turnId: string; project: ProjectRegistration };
  model?: string;
  modelProviderId?: string;
  reasoningEffort?: string | null;
  controllerUsage?: ControllerUsage;
  notices: string[];
  pendingApprovals: number;
  generalFullAccessGranted?: boolean;
  approvals?: ApprovalSummary[];
  questions?: TaskQuestion[];
  activeTasks: number;
  projectCount?: number;
  projects?: ProjectRegistration[];
  currentProjectId?: string;
  stopping: boolean;
  tasks?: TaskSummary[];
  tasksBefore?: string | null;
  clones?: CloneSummary[];
};
export type ShutdownConfirmation = { confirmation: string; activeTasks: number };
export type TaskCommand = { action: "guide" | "pause" | "resume" | "stop" | "reopen"; taskId: string; childId?: string; guidance?: string };
export type LocalCall = {
  command?: TaskCommand;
  action: string;
  value?: string;
  historyLimit?: number;
  id?: string;
  permissions?: SuperagentPermissions;
  awaitProjectAuthorization?: boolean;
  steer?: boolean;
  answer?: TaskQuestionAnswer;
  clone?: Record<string, unknown>;
};

export function superagentDirectory(env: NodeJS.ProcessEnv) {
  return path.join(userConfigDir(env), "superagent");
}
