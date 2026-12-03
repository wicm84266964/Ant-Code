import path from "node:path";
import { userConfigDir } from "../permissions/workspace-trust.ts";
import type { ProjectRegistration, ProjectTask } from "./state.ts";
import type { ExecutionOperation } from "./project-records.ts";
import type { LabModel } from "../model-gateway/models.ts";

export const SERVICE_FLAG = "--superagent-service";
export const SERVICE_VERSION = 1;

export type SuperagentPermissions = { readonly?: boolean; approveWorkspace?: boolean };
export type ControllerModelOption = Pick<LabModel, "id" | "label" | "description" | "thinking" | "contextTokens">;
export type ControllerModelCatalog = { current: string; models: ControllerModelOption[] };
export type LocalEndpoint = { version: number; port: number; token: string; pid: number };
export type ChatMessage = { role: "user" | "assistant"; content: string; timelineLabel?: string; id?: number; at?: string; projectId?: string };
export type ChatHistoryPage = { conversationId: string; messages: ChatMessage[]; before: number | null };
export type TaskSummary = ProjectTask & { project?: string; modeLabel: string };
export type ApprovalSummary = { id: string; taskId: string; project: string; tool: string; preview: string };
export type TaskQuestion = { id: string; taskId: string; project: string; title: string; request: Record<string, unknown> };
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
  children?: Array<{ id: string; title: string; profile: string; status: string; progress: string; output: string; operations?: ExecutionOperation[] }>;
};
export type LocalSnapshot = {
  chatRevision?: number;
  conversationId?: string;
  historyBefore?: number | null;
  conversation: ChatMessage[];
  pending: { id: string; prompt: string; text?: string } | null;
  projectOpening?: { turnId: string; project: ProjectRegistration };
  model?: string;
  notices: string[];
  pendingApprovals: number;
  approvals?: ApprovalSummary[];
  questions?: TaskQuestion[];
  activeTasks: number;
  projectCount?: number;
  projects?: ProjectRegistration[];
  currentProjectId?: string;
  stopping: boolean;
  tasks?: TaskSummary[];
};
export type ShutdownConfirmation = { confirmation: string; activeTasks: number };
export type LocalCall = {
  action: string;
  value?: string;
  id?: string;
  permissions?: SuperagentPermissions;
  awaitProjectAuthorization?: boolean;
  answer?: TaskQuestionAnswer;
};

export function superagentDirectory(env: NodeJS.ProcessEnv) {
  return path.join(userConfigDir(env), "superagent");
}
