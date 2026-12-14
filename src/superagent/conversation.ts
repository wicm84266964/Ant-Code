import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { resolveContainedPath } from "../storage/durable-file.ts";
import { createSessionStore, normalizeTranscriptPolicy } from "../storage/session-store.ts";
import { CHAT_HISTORY_PAGE_SIZE, TUI_CHAT_PAGE_SIZE, type ChatHistoryPage, type ChatMessage } from "./local-protocol.ts";
import { recordText } from "./project-records.ts";

const SESSION_KEY = "superagent-main";
type Archive = Awaited<ReturnType<ReturnType<typeof createSessionStore>["writeTranscriptChunks"]>>;
type Pending = { user: ChatMessage; followups?: ChatMessage[]; operations: ChatOperation[] };
export type ChatOperation = { tool: string; projectId?: string; taskId?: string; target?: string; result?: string };
type Summary = { details?: string; taskIds?: string[]; through: number; text: string };
type ConversationMetadata = { conversationId?: string; transcript?: { archive?: Archive }; pendingTurn?: Pending | null; summary?: Summary };

export async function openControllerConversation(directory: string, transcript: Record<string, unknown> | undefined, env: NodeJS.ProcessEnv) {
  const policy = normalizeTranscriptPolicy(transcript);
  const enabled = policy.enabled && policy.retentionDays !== 0;
  const store = createSessionStore({ cwd: directory, transcript, env });
  let id: string = randomUUID();
  let archive: Archive | undefined;
  let pending: Pending | undefined;
  let summary: Summary | undefined;
  let recent: ChatMessage[] = [];
  let contextMessages: ChatMessage[] = [];
  const memory: ChatMessage[] = [];
  let writes = Promise.resolve<unknown>(undefined);

  function serial<T>(operation: () => Promise<T>) {
    const next = writes.catch(() => {}).then(operation);
    writes = next;
    return next;
  }

  const total = () => archive?.totalMessages ?? memory.length;

  async function readPage(before = total(), limit = CHAT_HISTORY_PAGE_SIZE): Promise<ChatHistoryPage> {
    const end = Math.min(total(), before);
    if (!archive) {
      const start = Math.max(0, end - limit);
      return { conversationId: id, messages: memory.slice(start, end), before: start > 0 ? start : null };
    }
    const page = await store.readTranscriptPage(archive, { before: end, limit });
    if (page.ok !== true) throw new Error("无法读取主控聊天历史。");
    const info = page.summary as { hasMore: boolean; start: number };
    return { conversationId: id, messages: page.messages as ChatMessage[], before: info.hasMore ? info.start : null };
  }

  async function commit(messages: ChatMessage[], nextPending: Pending | null | undefined = pending, nextSummary = summary) {
    const rows = messages.map((entry, index) => ({ ...entry, id: total() + index + 1, at: entry.at ?? new Date().toISOString() }));
    if (enabled) {
      const oldTail = archive?.chunks.at(-1)?.file;
      await store.withSessionMutation(SESSION_KEY, async () => {
        const nextArchive = rows.length
          ? await store.writeTranscriptChunks(SESSION_KEY, rows, archive, { lockHeld: true }) : archive;
        await store.writeMetadata({ id: SESSION_KEY, conversationId: id, pendingTurn: nextPending, summary: nextSummary,
          transcript: { archive: nextArchive } }, { lockHeld: true });
        if (oldTail && !nextArchive?.chunks.some(({ file }) => file === oldTail)) {
          await resolveContainedPath(store.root, path.join(store.root, oldTail)).then((file) => fs.rm(file, { force: true })).catch(() => {});
        }
        archive = nextArchive;
      });
    } else {
      memory.push(...rows);
    }
    pending = nextPending ?? undefined;
    if (summary !== nextSummary && nextSummary) {
      contextMessages = contextMessages.filter(({ id }) => (id ?? 0) > nextSummary.through);
    }
    summary = nextSummary;
    if (rows.length) {
      recent = [...recent, ...rows].slice(-TUI_CHAT_PAGE_SIZE);
      contextMessages.push(...rows);
    }
  }

  if (enabled) {
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    await store.cleanupExpiredSessions(policy.retentionDays);
    const saved = await store.readMetadataExact(SESSION_KEY);
    if (saved.ok) {
      const metadata: ConversationMetadata = saved.metadata;
      id = metadata.conversationId ?? id;
      archive = metadata.transcript?.archive;
      pending = metadata.pendingTurn ?? undefined;
      summary = metadata.summary;
      recent = (await readPage(total(), TUI_CHAT_PAGE_SIZE)).messages;
      const through = summary?.through ?? 0;
      const contextPages = [recent.filter(({ id }) => (id ?? 0) > through)];
      let before = total() - recent.length;
      while (before > through) {
        const page = await readPage(before);
        contextPages.push(page.messages.filter(({ id }) => (id ?? 0) > through));
        if (page.before === null) break;
        before = page.before;
      }
      contextMessages = contextPages.reverse().flat();
    } else if (saved.error.code !== "SESSION_NOT_FOUND") {
      throw new Error("无法打开主控聊天历史。" + saved.error.message);
    }
  }

  return {
    get id() { return id; },
    get pending() { return pending; },
    get summary() { return summary; },
    get recent() { return recent; },
    get contextMessages() { return contextMessages; },
    get before() { return total() > TUI_CHAT_PAGE_SIZE ? total() - TUI_CHAT_PAGE_SIZE : null; },
    begin(user: ChatMessage, followups: ChatMessage[] = []) {
      return serial(() => commit([], { user: cleanMessage(user),
        ...(followups.length ? { followups: followups.map(cleanMessage) } : {}), operations: [] }));
    },
    bindState(projectState: string) {
      if (pending) pending.user.projectState = projectState;
    },
    checkpoint(operation: ChatOperation, replace = false) {
      return serial(async () => {
        if (!pending) return;
        const item = { ...operation, target: operation.target && recordText(operation.target, 1024),
          result: operation.result && recordText(operation.result, 500) };
        const current = replace ? pending.operations.slice(0, -1) : pending.operations;
        await commit([], { ...pending, operations: [...current, item] });
      });
    },
    finish(assistant: ChatMessage) {
      return serial(async () => {
        if (!pending) return;
        await commit([pending.user, ...(pending.followups ?? []), cleanMessage(assistant)], null);
      });
    },
    append(message: ChatMessage) {
      return serial(() => commit([cleanMessage(message)]));
    },
    saveSummary(next: Summary) {
      return serial(() => commit([], pending, { ...next, text: recordText(next.text, 16_000) }));
    },
    page(before?: number, limit?: number) {
      return serial(() => readPage(before, limit));
    },
    search(value: string, projectId?: string, signal?: AbortSignal) {
      return serial(async () => {
        const query = value.trim().slice(0, 160).toLocaleLowerCase();
        const results: ChatMessage[] = [];
        if (!query && !projectId) return results;
        function collect(rows: ChatMessage[]) {
          for (let index = rows.length - 1; index >= 0; index--) {
            const row = rows[index];
            const match = row.content.toLocaleLowerCase().indexOf(query);
            if ((projectId && row.projectId !== projectId) || (query && match < 0 && query !== `#${row.id}`)) continue;
            const start = Math.max(0, match - 160);
            results.push({ ...row, content: (start ? "…" : "") + row.content.slice(start, start + 850) +
              (row.content.length > start + 850 ? "…" : "") });
            if (results.length === 6) return;
          }
        }
        if (archive) {
          for (let index = archive.chunks.length - 1; index >= 0 && results.length < 6; index--) {
            signal?.throwIfAborted();
            const chunk = await store.readTranscriptChunk(archive, archive.chunks[index].index);
            if (!chunk.ok) throw new Error("无法搜索主控聊天历史。");
            collect(chunk.messages as ChatMessage[]);
          }
        } else {
          collect(memory);
        }
        return results;
      });
    },
    async clear() {
      await serial(async () => {
        const hasArchive = await fs.stat(store.root).then(() => true, (error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
          return false;
        });
        if (hasArchive) {
          const result = await store.deleteSession(SESSION_KEY);
          if (!result.ok && result.error?.code !== "SESSION_NOT_FOUND") throw new Error(result.error?.message ?? "无法清除主控聊天历史。");
        }
        id = randomUUID();
        archive = pending = summary = undefined;
        memory.length = 0;
        recent = [];
        contextMessages = [];
      });
    }
  };
}

function cleanMessage(message: ChatMessage): ChatMessage {
  return { ...message, content: recordText(message.content, Infinity),
    timelineLabel: message.timelineLabel && recordText(message.timelineLabel, 200), at: message.at ?? new Date().toISOString() };
}
