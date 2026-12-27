import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { atomicWriteFile } from "../storage/durable-file.ts";
import { nextCloneRun, type CloneSchedule } from "./clone-schedule.ts";
import { canResumeTask, resolveCloneRoute, type DeliveryType, type TaskRoute } from "./routing.ts";

export type ProjectRegistration = { id: string; name: string; cwd: string; fullAccessGranted?: boolean; sourceTaskId?: string };
// Existing records have projectId and no scope. General work never enters the registry.
export type TaskScope = { scope: "general"; projectId?: never } | { scope?: "project"; projectId: string };
function taskScope(projectId: string | undefined): TaskScope {
  return projectId === undefined ? { scope: "general" } : { scope: "project", projectId };
}
export type ProjectClone = TaskScope & {
  id: string;
  name: string;
  duty: string;
  status: "active" | "paused" | "retired";
  schedule?: CloneSchedule;
  nextRunAt?: string;
};
type TaskStatus = "queued" | "running" | "completed" | "failed" | "interrupted";
export type ProjectTask = TaskScope & {
  id: string;
  title?: string;
  delivery?: DeliveryType;
  route?: TaskRoute;
  mode: "quick" | "high";
  reason: string;
  status: TaskStatus;
  createdAt: string;
  sessionId?: string;
  verification?: string;
  control?: "pausing" | "paused" | "resuming" | "guiding" | "stopping";
  cloneTask?: boolean;
  worker?: import("./preferences.ts").Target;
  cloneId?: string;
  queuedCloneInput?: string;
};

type State = {
  version: 1;
  projects: ProjectRegistration[];
  unregisteredProjects?: ProjectRegistration[];
  tasks: ProjectTask[];
  clones?: ProjectClone[];
  currentProjectId?: string;
  generalFullAccessGranted?: boolean;
};

export class ProjectDirectoryError extends Error {}

export async function resolveProjectDirectory(requestedPath: string) {
  try {
    const cwd = await fs.realpath(requestedPath);
    if ((await fs.stat(cwd)).isDirectory()) return cwd;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR")) {
      throw new ProjectDirectoryError(`找不到项目目录「${requestedPath}」。`, { cause: error });
    }
    throw error;
  }
  throw new ProjectDirectoryError(`「${requestedPath}」不是文件夹。`);
}

export async function openSuperagentState(directory: string) {
  const file = path.join(directory, "state.json");
  let state = await readState(file);
  let writes = Promise.resolve<unknown>(undefined);
  function mutate<T>(change: (snapshot: State) => T) {
    const next = writes.catch(() => {}).then(async () => {
      const snapshot = structuredClone(state);
      const result = change(snapshot);
      await atomicWriteFile(file, JSON.stringify(snapshot, null, 2) + "\n");
      state = snapshot;
      return result;
    });
    writes = next;
    return next;
  }
  const interrupted = (task: ProjectTask) => task.status === "running" ||
    (task.status === "queued" && !task.queuedCloneInput);
  const usesOldCloneRoute = (task: ProjectTask) => task.status === "queued" && Boolean(task.cloneId) && !task.cloneTask &&
    (task.mode !== "quick" || task.delivery !== "routine");
  if (state.tasks.some((task) => interrupted(task) || usesOldCloneRoute(task))) {
    await mutate((snapshot) => {
      const { mode, delivery, reason } = resolveCloneRoute();
      for (const task of snapshot.tasks) {
        if (interrupted(task)) task.status = "interrupted";
        else if (usesOldCloneRoute(task)) Object.assign(task, { mode, delivery, reason });
      }
    });
  }

  return {
    get projects() { return state.projects; },
    get currentProjectId() {
      return state.currentProjectId ?? (state.projects.length === 1 ? state.projects[0].id : undefined);
    },
    get tasks() { return state.tasks; },
    get clones() { return state.clones ?? []; },
    wasUnregistered(projectId: string) { return state.unregisteredProjects?.some((project) => project.id === projectId) === true; },
    projectForTask(task: ProjectTask) {
      return state.projects.find((project) => project.id === task.projectId)
        ?? state.unregisteredProjects?.find((project) => project.id === task.projectId);
    },
    async register(requestedPath: string, sourceTaskId?: string): Promise<ProjectRegistration> {
      const cwd = await resolveProjectDirectory(requestedPath);
      return mutate((snapshot) => {
        const existing = snapshot.projects.find((project) => sameRoot(project.cwd, cwd));
        if (existing) {
          snapshot.currentProjectId = existing.id;
          return existing;
        }
        if (snapshot.projects.some((project) => insideRoot(project.cwd, cwd) || insideRoot(cwd, project.cwd))) {
          throw new Error("项目根目录与已注册项目重叠。");
        }
        const project = { id: randomUUID(), name: path.basename(cwd) || cwd, cwd, ...(sourceTaskId ? { sourceTaskId } : {}) };
        snapshot.projects.push(project);
        snapshot.currentProjectId = project.id;
        return project;
      });
    },
    async selectProject(projectId: string) {
      return mutate((snapshot) => {
        const project = snapshot.projects.find((item) => item.id === projectId);
        if (!project) throw new Error("找不到项目。");
        snapshot.currentProjectId = project.id;
        return project;
      });
    },
    async unregister(projectId: string) {
      return mutate((snapshot) => {
        const index = snapshot.projects.findIndex((project) => project.id === projectId);
        if (index < 0) throw new Error("找不到已注册项目。");
        if (snapshot.tasks.some((task) => task.projectId === projectId && (task.status === "queued" || task.status === "running"))) {
          throw new Error("该项目有在途任务，请等任务结束或取消任务后再移除注册。");
        }
        const [project] = snapshot.projects.splice(index, 1);
        (snapshot.unregisteredProjects ??= []).push(project);
        for (const clone of snapshot.clones ?? []) {
          if (clone.projectId === projectId && clone.status === "active") {
            clone.status = "paused";
            delete clone.nextRunAt;
          }
        }
        if (snapshot.currentProjectId === projectId) delete snapshot.currentProjectId;
        return project;
      });
    },
    get generalFullAccessGranted() { return state.generalFullAccessGranted; },
    async setGeneralAccess(full: boolean, firstDecision: boolean) {
      return mutate((snapshot) => {
        if (firstDecision && snapshot.generalFullAccessGranted !== undefined) return false;
        snapshot.generalFullAccessGranted = full;
        return true;
      });
    },
    async grantFullAccess(projectId: string) {
      return mutate((snapshot) => {
        const project = snapshot.projects.find((item) => item.id === projectId);
        if (!project) throw new Error("找不到待授权项目。");
        project.fullAccessGranted = true;
        return project;
      });
    },
    async createClone(projectId: string | undefined, name: string, duty: string, schedule?: CloneSchedule) {
      return mutate((snapshot) => {
        if (projectId !== undefined && !snapshot.projects.some((project) => project.id === projectId)) throw new Error("请先注册项目。");
        const clones = snapshot.clones ??= [];
        if (clones.some((clone) => clone.projectId === projectId && clone.name.toLowerCase() === name.toLowerCase() &&
            clone.status !== "retired")) throw new Error(projectId ? "这个项目已有同名克隆体。" : "已有同名通用克隆体。");
        const clone: ProjectClone = { id: randomUUID(), ...taskScope(projectId), name, duty, status: "active", schedule,
          nextRunAt: schedule ? nextCloneRun(schedule) : undefined };
        clones.push(clone);
        return { ...clone };
      });
    },
    async updateClone(id: string, change: { status?: ProjectClone["status"]; schedule?: CloneSchedule | null }, runningIds: ReadonlySet<string>) {
      return mutate((snapshot) => {
        const clone = snapshot.clones?.find((item) => item.id === id);
        if (!clone || clone.status === "retired") throw new Error("找不到可管理的克隆体。");
        if (change.status === "active" && clone.scope !== "general" && !snapshot.projects.some((project) => project.id === clone.projectId)) {
          throw new Error("项目已取消注册。");
        }
        clone.status = change.status ?? clone.status;
        if (change.schedule !== undefined) clone.schedule = change.schedule ?? undefined;
        if (clone.status === "retired") {
          delete clone.schedule;
          for (const task of snapshot.tasks) {
            if (task.cloneId === id && task.status === "queued" && !runningIds.has(task.id)) {
              task.status = "interrupted";
              delete task.queuedCloneInput;
            }
          }
        }
        clone.nextRunAt = clone.status === "active" && clone.schedule ? nextCloneRun(clone.schedule) : undefined;
        return { ...clone };
      });
    },
    async skipCloneRun(id: string, dueAt: string) {
      return mutate((snapshot) => {
        const clone = snapshot.clones?.find((item) => item.id === id);
        if (clone?.schedule && clone.status === "active" && clone.nextRunAt === dueAt) clone.nextRunAt = nextCloneRun(clone.schedule);
      });
    },
    async createTask(projectId: string | undefined, title: string, route: Pick<ProjectTask, "delivery" | "mode" | "reason" | "route">, taskId: string = randomUUID(),
      cloneId?: string, dueAt?: string, queuedCloneInput?: string, worker?: ProjectTask["worker"]) {
      const task: ProjectTask = {
        id: taskId, ...taskScope(projectId), title, delivery: route.delivery, mode: route.mode, reason: route.reason, route: route.route,
        status: "queued", createdAt: new Date().toISOString(), cloneId, queuedCloneInput, worker, cloneTask: route.mode === "high"
      };
      return mutate((snapshot) => {
        if (projectId !== undefined && !snapshot.projects.some((project) => project.id === projectId)) throw new Error("项目已取消注册。");
        if (cloneId) {
          const clone = snapshot.clones?.find((item) => item.id === cloneId && item.projectId === projectId);
          if (clone?.status !== "active") throw new Error("该克隆体当前不接收任务。");
          if (dueAt) {
            if (!clone.schedule || clone.nextRunAt !== dueAt) throw new Error("定时安排已更新。");
            clone.nextRunAt = nextCloneRun(clone.schedule);
          }
        }
        snapshot.tasks.push(task);
        return { ...task };
      });
    },
    async updateRoute(task: ProjectTask, change: Pick<ProjectTask, "mode" | "route" | "reason" | "cloneTask">) {
      await mutate(snapshot => {
        const record = snapshot.tasks.find(item => item.id === task.id);
        if (!record || record.status !== "running") throw new Error("任务已停止。");
        Object.assign(record, change);
      });
      Object.assign(task, change);
    },
    async reopenTask(id: string, queuedCloneInput?: string, next?: Pick<ProjectTask, "delivery" | "mode" | "reason" | "route">) {
      return mutate((snapshot) => {
        const task = snapshot.tasks.find((item) => item.id === id);
        if (!task || !canResumeTask(task) || ["queued", "running"].includes(task.status)) {
          throw new Error("只能接续有可用会话且已经结束的任务。");
        }
        if (next) Object.assign(task, { mode: next.mode, delivery: next.delivery, reason: next.reason,
          route: next.route, cloneTask: next.mode === "high" });
        task.status = "queued";
        task.queuedCloneInput = queuedCloneInput;
        delete task.verification;
        return { ...task };
      });
    },
    async updateTask(task: ProjectTask, status: TaskStatus, sessionId = task.sessionId, verification = task.verification) {
      await mutate((snapshot) => {
        const record = snapshot.tasks.find((item) => item.id === task.id);
        if (!record) throw new Error("找不到任务记录。");
        record.status = status;
        record.sessionId = sessionId;
        record.verification = verification;
        if (status !== "queued") delete record.queuedCloneInput;
      });
      task.status = status;
      task.sessionId = sessionId;
      task.verification = verification;
      if (status !== "queued") delete task.queuedCloneInput;
    }
  };
}

export function sameRoot(left: string, right: string) {
  return path.relative(left, right) === "";
}

function insideRoot(root: string, child: string) {
  const relative = path.relative(root, child);
  return relative !== "" && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

async function readState(file: string): Promise<State> {
  let text: string;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return { version: 1, projects: [], tasks: [] };
    }
    throw error;
  }
  const state = JSON.parse(text);
  if (state?.version !== 1 || !Array.isArray(state.projects) || !Array.isArray(state.tasks)) {
    throw new Error("SuperAgent 状态文件版本不受支持。");
  }
  return state;
}
