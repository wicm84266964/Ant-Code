import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { atomicWriteFile } from "../storage/durable-file.ts";
import type { resolveDeliveryRoute } from "./routing.ts";

export type ProjectRegistration = { id: string; name: string; cwd: string; fullAccessGranted?: boolean };
type TaskStatus = "queued" | "running" | "completed" | "failed" | "interrupted";
export type ProjectTask = {
  id: string;
  projectId: string;
  title?: string;
  delivery?: ReturnType<typeof resolveDeliveryRoute>["delivery"];
  mode: "quick" | "high";
  reason: string;
  status: TaskStatus;
  createdAt: string;
  sessionId?: string;
  verification?: string;
};

type State = {
  version: 1;
  projects: ProjectRegistration[];
  unregisteredProjects?: ProjectRegistration[];
  tasks: ProjectTask[];
  currentProjectId?: string;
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
  if (state.tasks.some((task) => task.status === "running" || task.status === "queued")) {
    await mutate((snapshot) => {
      for (const task of snapshot.tasks) {
        if (task.status === "running" || task.status === "queued") task.status = "interrupted";
      }
    });
  }

  return {
    get projects() { return state.projects; },
    get currentProjectId() {
      return state.currentProjectId ?? (state.projects.length === 1 ? state.projects[0].id : undefined);
    },
    get tasks() { return state.tasks; },
    wasUnregistered(projectId: string) { return state.unregisteredProjects?.some((project) => project.id === projectId) === true; },
    projectForTask(task: ProjectTask) {
      return state.projects.find((project) => project.id === task.projectId)
        ?? state.unregisteredProjects?.find((project) => project.id === task.projectId);
    },
    async register(requestedPath: string): Promise<ProjectRegistration> {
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
        const project = { id: randomUUID(), name: path.basename(cwd) || cwd, cwd };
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
        if (snapshot.currentProjectId === projectId) delete snapshot.currentProjectId;
        return project;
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
    async createTask(projectId: string, title: string, route: ReturnType<typeof resolveDeliveryRoute>, taskId = randomUUID()) {
      const task: ProjectTask = {
        id: taskId, projectId, title, delivery: route.delivery, mode: route.mode, reason: route.reason,
        status: "queued", createdAt: new Date().toISOString()
      };
      return mutate((snapshot) => {
        if (!snapshot.projects.some((project) => project.id === projectId)) throw new Error("项目已取消注册。");
        snapshot.tasks.push(task);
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
      });
      task.status = status;
      task.sessionId = sessionId;
      task.verification = verification;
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
