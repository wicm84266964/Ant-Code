import { EventEmitter } from "node:events";
import path from "node:path";

const drafts = new Map<string, string>();
const changes = new EventEmitter();

function taskKey(cwd: string, taskId: string) {
  return JSON.stringify([path.resolve(cwd), taskId]);
}

export function setLiveAgentOutput(cwd: string, taskId: string, text: string) {
  const key = taskKey(cwd, taskId);
  if (text) {
    drafts.set(key, text.slice(-32_000));
    changes.emit(key);
  } else {
    drafts.delete(key);
  }
}

export function readLiveAgentOutput(cwd: string, taskId: string) {
  return drafts.get(taskKey(cwd, taskId)) ?? "";
}

export function subscribeLiveAgentOutput(cwd: string, taskId: string, callback: () => void) {
  const key = taskKey(cwd, taskId);
  changes.on(key, callback);
  return () => { changes.off(key, callback); };
}
