import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { atomicWriteFile, withFileMutationLock } from "../storage/durable-file.ts";

// All clients of the same OS account share this queue, independent of project,
// installation directory and LAB_AGENT_HOME. The lock only covers metadata.
function controlRoot() {
  // Resolving HOME during import would also affect unrelated CLI processes
  // such as the updater. Use the operating system account for cross-client coordination.
  const home = os.userInfo().homedir;
  return path.join(home, ".ant-code", "control");
}
type Ticket = { id: string; pid: number; owner: string; keys: string[]; active: boolean; action: string };
type State = { revisions?: Record<string,string>; mode: "ready" | "pause" | "takeover" | "stop"; epoch: number; queue: Ticket[] };
export const digest = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 24);
export const controlOwner = (sessionId: string) => digest(sessionId).slice(0, 8);
export const COMPUTER_CONTROLS = ["status", "pause", "takeover", "resume", "stop"] as const;
export function isComputerControl(action: unknown): action is typeof COMPUTER_CONTROLS[number] {
  return COMPUTER_CONTROLS.some(value => value === action);
}
export function failure(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}
function alive(pid: number) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code !== "ESRCH"; }
}
async function read(dir: string): Promise<State> {
  try { return JSON.parse(await fs.readFile(path.join(dir, "queue.json"), "utf8")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { mode: "ready", epoch: 0, queue: [] };
  }
}
function update<T>(dir: string, edit: (state: State) => T) {
  const file = path.join(dir, "queue.json");
  return withFileMutationLock(file, async () => {
    const state = await read(dir);
    const before = JSON.stringify(state);
    state.queue = state.queue.filter(item => alive(item.pid));
    const result = edit(state);
    const after = JSON.stringify(state);
    if (after !== before) await atomicWriteFile(file, after, { mode: 0o600 });
    return result;
  }, { staleMs: 1500, timeoutMs: 8000 });
}
export async function control(action = "status", dir = controlRoot(), expected?: { mode: State["mode"]; epoch?: number }) {
  if (!isComputerControl(action)) {
    throw failure("COMPUTER_CONTROL", "/computer status | pause | takeover | resume | stop");
  }
  return update(dir, state => {
    if (expected && (expected.mode !== state.mode || expected.epoch !== undefined && expected.epoch !== state.epoch)) {
      throw failure("COMPUTER_PAUSED", "控制权已变化，请查看本机电脑操控状态。");
    }
    const next = action === "status" ? state.mode : action === "resume" ? "ready" : action;
    if (next !== state.mode) {
      state.mode = next;
      state.epoch++;
    }
    const running = state.queue.filter(t => t.active).map(t => ({ owner: t.owner, action: t.action }));
    const waiting = state.queue.length - running.length;
    const label = { ready: "可用", pause: "已暂停", takeover: "人工接管", stop: "已停止" }[state.mode];
    return { mode: state.mode, epoch: state.epoch, running, waiting,
      message: "本机电脑操控 · " + label + (running.length ? " · " + running.map(t => t.owner + " " + t.action).join("、") : "")
        + (waiting ? " · 排队 " + waiting : "") };
  });
}

// A different client can return control while the requesting worker is still
// waiting for its question. Only the original takeover may accept that answer.
export async function requestTakeover(dir = controlRoot(), ask: (signal: AbortSignal) => Promise<boolean>) {
  const start = await control("takeover", dir, { mode: "ready" });
  const changed = new AbortController();
  const timer = setInterval(() => {
    void read(dir).then(state => {
      if (state.epoch !== start.epoch) changed.abort();
    }).catch(error => changed.abort(error));
  }, 250);
  timer.unref();
  try {
    if (await ask(changed.signal) && !changed.signal.aborted) {
      return await control("resume", dir, { mode: "takeover", epoch: start.epoch });
    }
    return await control("status", dir);
  } finally {
    clearInterval(timer);
  }
}

export async function coordinate<T>(request: {
  owner: string; action: string; keys: string[]; signal?: AbortSignal; dir?: string; epoch?: number;
  waiting?: (owner: string) => void;
  revision?: string; updateTarget?: (revision: string) => void;
}, work: (signal: AbortSignal, epoch: number) => Promise<T>) {
  const dir = request.dir ?? controlRoot();
  const ticket: Ticket = { id: randomUUID(), pid: process.pid, active: false, owner: controlOwner(request.owner),
    keys: request.keys.map(digest), action: request.action.slice(0, 40) };
  const interrupted = new AbortController();
  const signal = request.signal ? AbortSignal.any([interrupted.signal, request.signal]) : interrupted.signal;
  let epoch = request.epoch;
  let last = "";
  let timer: NodeJS.Timeout | undefined;
  const check = (state: State) => {
    epoch ??= state.epoch;
    if (state.mode !== "ready" || state.epoch !== epoch) {
      throw failure("COMPUTER_PAUSED", "控制权已变化。等待用户继续后重新观察目标。");
    }
  };
  try {
    for (;;) {
      signal.throwIfAborted();
      const owner = await update(dir, state => {
        check(state);
        let i = state.queue.findIndex(entry => entry.id === ticket.id);
        if (i < 0) i = state.queue.push(ticket) - 1;
        const earlier = state.queue.slice(0, i).find(entry => entry.keys.some(key => ticket.keys.includes(key)));
        if (!earlier) {
          const resource = ticket.keys[0];
          if (request.revision && state.revisions?.[resource] !== request.revision)
            throw failure("COMPUTER_STALE", "另一项任务使用过此目标，请重新观察。");
          if (request.updateTarget) {
            const revisions = state.revisions ??= {};
            delete revisions[resource];
            revisions[resource] = ticket.id;
            const oldest = Object.keys(revisions);
            if (oldest.length > 256) delete revisions[oldest[0]];
            request.updateTarget(ticket.id);
          }
          state.queue[i].active = true;
        }
        return earlier?.owner;
      });
      if (!owner) break;
      if (last !== owner) request.waiting?.(owner);
      last = owner;
      await delay(90, undefined, { signal });
    }
    timer = setInterval(() => {
      void read(dir).then(check).catch(e => interrupted.abort(e));
    }, 80);
    timer.unref();
    signal.throwIfAborted();
    const result = await work(signal, epoch!);
    check(await read(dir));
    signal.throwIfAborted();
    return result;
  } finally {
    clearInterval(timer);
    await update(dir, state => { state.queue = state.queue.filter(entry => entry.id !== ticket.id); });
  }
}
