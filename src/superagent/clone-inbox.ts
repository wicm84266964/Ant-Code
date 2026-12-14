type Member = { group: string; all: boolean; prompt?: string; consumed?: boolean };

// One inbox per execution. Producers can finish during a model request or while idle.
export function cloneInbox(signal: AbortSignal) {
  const members = new Map<string, Member>();
  let wake: (() => void) | undefined;
  const values = () => Array.from(members.values());
  const counts = () => {
    const total = members.size;
    const pending = values().filter(item => !item.prompt).length;
    const unread = values().filter(item => item.prompt && !item.consumed).length;
    return `已返回 ${total - pending}/${total} · 待返回 ${pending} · 待处理 ${unread}`;
  };
  return {
    counts,
    interrupt() { wake?.(); },
    accept(event: Record<string, unknown>) {
      const id = String(event.taskId);
      if (event.type === "subagent_group_started" && event.wakeParent && event.waitFor !== "none" && !members.has(id)) {
        members.set(id, { group: String(event.groupId), all: event.waitFor === "all" });
      }
      const member = members.get(id);
      if (!member || member.prompt || signal.aborted) return;
      if (event.type === "subagent_delivery") member.prompt = String(event.wakePrompt);
      else if (event.type === "subagent_delivery_failed") member.prompt = "子任务 " + id + " 回传失败：" + String(event.message);
      else return;
      wake?.();
      return counts();
    },
    async next(interrupted = () => false) {
      while (true) {
        signal.throwIfAborted();
        if (interrupted()) return;
        const remaining = values().filter(item => !item.consumed);
        if (!remaining.length) return;
        const blocked = new Set(remaining.filter(item => item.all && !item.prompt).map(item => item.group));
        const ready = remaining.filter(item => item.prompt && !blocked.has(item.group));
        if (ready.length) {
          for (const item of ready) item.consumed = true;
          return [...ready.map(item => item.prompt), counts(), "以上交接仅供参考。核验后继续原任务，仍有待返回或待处理时只汇报阶段进展。"].join("\n\n");
        }
        await new Promise<void>(resolve => {
          wake = resolve;
          signal.addEventListener("abort", resolveOnAbort, { once: true });
        }).finally(() => {
          wake = undefined;
          signal.removeEventListener("abort", resolveOnAbort);
        });
      }
    }
  };
  function resolveOnAbort() { wake?.(); }
}
