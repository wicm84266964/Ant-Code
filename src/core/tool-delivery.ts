import { formatToolResultForModel, renderToolResultView } from "../tools/result-view.ts";
import { capToolResultText, type ToolResultValue } from "../tools/result.ts";
import type { AgentSession } from "./session-types.ts";
import { retainToolOriginal } from "./tool-summary.ts";

export type ToolDelivery = {
  session: AgentSession;
  env?: NodeJS.ProcessEnv;
  maxBytes: number;
  transient?: boolean;
  canRead?: boolean;
};

// Reserve room for the next answer. Share the remaining request space across
// this batch and the four newest tool messages protected by summarization.
export function toolResultBudget(window: Pick<AgentSession["contextWindow"], "maxBytes" | "maxTokens">,
  prompt: { tokens: number; bytes: number }, calls: number, explicit?: unknown) {
  const remaining = Math.min(window.maxBytes * 0.9 - prompt.bytes, (window.maxTokens * 0.9 - prompt.tokens) * 4);
  const share = Math.max(1024, Math.floor(remaining / Math.max(calls, 4)));
  const limit = Number(explicit);
  return Number.isSafeInteger(limit) && limit > 0 ? Math.min(share, limit) : share;
}

export async function deliverToolResult(name: string, execution: ToolResultValue, delivery: ToolDelivery,
  evidence: Array<{ id?: string; name?: string; bytes?: number }> = []) {
  const { maxBytes, session, env, transient } = delivery;
  const view = formatToolResultForModel(name, execution, { maxBytes, evidence });
  if (!view.truncated || name === "tool_result_read" || delivery.canRead === false) return view;

  // Only retain the tool's model-facing text, never internal snapshots or image data.
  const result = execution.result as Record<string, unknown> | undefined;
  const original = (name === "write_file" || name === "edit_file") && typeof result?.diff === "string"
    ? result.diff : renderToolResultView(name, execution, evidence, Number.MAX_SAFE_INTEGER).text;
  if (original === view.content) return view;
  const id = await retainToolOriginal(session, name, original, env, transient);
  const note = id
    ? `[tool evidence] evidenceId=${id} item=0 use tool_result_read offset=0`
    : "[tool evidence] original unavailable; do not repeat side effects.";
  const room = maxBytes - Buffer.byteLength(note) - 1;
  if (room < 64) return view;
  const excerpt = formatToolResultForModel(name, execution, { maxBytes: room, evidence });
  return capToolResultText(note + "\n" + excerpt.content, { maxBytes, truncated: true });
}
