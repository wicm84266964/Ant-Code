import fs from "node:fs/promises";
import path from "node:path";
import { ensureContainedDirectory } from "../storage/durable-file.ts";
import { sameRoot, type ProjectRegistration } from "./state.ts";

type GeneralWorkspace = { scope: "general"; id: string; name: string; cwd: string; cloneId?: string };
export type Workspace = (ProjectRegistration & { scope?: "project" }) | GeneralWorkspace;

export function generalWorkspace(root: string, id: string, cloneId?: string): GeneralWorkspace {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("通用任务 ID 无效。");
  return { scope: "general", id, cloneId, name: "通用任务", cwd: path.join(root, "workspaces", id) };
}

async function managedDirectory(root: string, name: string) {
  const directory = path.join(root, name);
  const resolved = await ensureContainedDirectory(root, directory);
  if (!sameRoot(resolved, directory)) throw new Error("通用工作目录已移动。");
  return resolved;
}

export async function createTaskWorkspace(root: string, workspace: GeneralWorkspace) {
  await managedDirectory(root, "workspaces");
  await fs.mkdir(workspace.cwd, { mode: 0o700 });
  await Promise.all(["inputs", "work", "outputs"].map(name => fs.mkdir(path.join(workspace.cwd, name), { mode: 0o700 })));
}

// A new project owns a copy. Reopening the task must never change project files.
export async function copyTaskOutputs(root: string, workspace: GeneralWorkspace, title = "") {
  const outputs = path.join(workspace.cwd, "outputs");
  if (!sameRoot(outputs, await fs.realpath(outputs))) throw new Error("任务交付目录已移动。");
  const files = await fs.readdir(outputs, { recursive: true, withFileTypes: true });
  if (files.some(file => file.isSymbolicLink())) throw new Error("交付目录包含链接，请先将链接替换为实际文件。");
  if (!files.some(file => file.isFile() && !path.relative(outputs, file.parentPath).toLowerCase().split(path.sep).includes(".lab-agent"))) {
    throw new Error("请先让原任务将需要开发的文件放入 outputs。");
  }
  const projects = await managedDirectory(root, "projects");
  const prefix = Array.from(title.replace(/[^\p{L}\p{N}_-]+/gu, "-")).slice(0, 40).join("") || "project";
  const cwd = await fs.mkdtemp(path.join(projects, prefix + "-"));
  // mkdtemp has already created the root. Each child must be a new path.
  for (const file of files) {
    if (!sameRoot(file.parentPath, outputs)) continue;
    await fs.cp(path.join(outputs, file.name), path.join(cwd, file.name), {
      recursive: true, force: false, errorOnExist: true,
      filter: entry => path.basename(entry).toLowerCase() !== ".lab-agent"
    });
  }
  return cwd;
}
