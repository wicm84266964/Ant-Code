import { resolveModelContextTokens } from "../model-gateway/models.ts";
import { createOpenAIChatCompletionRequest } from "../model-gateway/openai-chat.ts";
import { createOpenAIResponsesRequest } from "../model-gateway/openai-responses.ts";
import { createAnthropicMessagesRequest } from "../model-gateway/anthropic-messages.ts";
import { createGatewayRequest } from "../model-gateway/protocol.ts";
import { createInternalAgentRequest } from "../agents/internal.ts";
import { runHooks } from "../hooks/runner.ts";
import { normalizeProviderUsageAggregate } from "./provider-usage.ts";
import { utf8Truncate } from "../tools/result.ts";

const DEFAULT_MAX_MESSAGES = 100000;
const DEFAULT_MAX_TOKENS = 200000;
const DEFAULT_MAX_BYTES = DEFAULT_MAX_TOKENS * 4;
const DEFAULT_TOKEN_BYTES = 4;
const DEFAULT_KEEP_MESSAGES = 8;
const DEFAULT_SUMMARY_BYTES = 64 * 1024;
const DEFAULT_TAIL_TURNS = 2;
const DEFAULT_PRESERVE_RECENT_TOKENS = 8_000;

export type ContextWindow = {
  maxMessages: number;
  maxBytes: number;
  maxTokens: number;
  modelMaxTokens: number | null;
  keepRecentMessages: number;
  tailTurns: number;
  preserveRecentTokens: number;
  summaryBytes: number;
  summary: string;
  compactionCount: number;
  compactedMessages: number;
  lastCompactedAt: string | null;
  lastReason: string | null;
  lastStrategy: string | null;
  lastFallbackReason: string | null;
  lastInternalAgent: string | null;
};

type ContextSession = {
  config?: Parameters<typeof createContextWindow>[0];
  id?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  messages?: Array<Record<string, unknown>>;
  contextWindow?: ContextWindow;
  lastPromptEstimate?: Record<string, unknown> | null;
  usage?: unknown;
  goal?: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * @param {Record<string, any>} config
 */
export function createContextWindow(config: {
  context?: {
    maxMessages?: number;
    maxBytes?: number;
    maxTokens?: number;
    modelMaxTokens?: number | null;
    keepRecentMessages?: number;
    tailTurns?: number;
    tail_turns?: number;
    preserveRecentTokens?: number;
    preserve_recent_tokens?: number;
    summaryBytes?: number;
  };
  modelAlias?: string;
  models?: unknown;
} = {}): ContextWindow {
  const context = config.context ?? {};
  const maxMessages = positiveInteger(context.maxMessages, DEFAULT_MAX_MESSAGES);
  const modelMaxTokens = positiveIntegerOrNull(context.modelMaxTokens) ?? resolveModelContextTokens(config);
  const configuredMaxTokens = positiveInteger(context.maxTokens, modelMaxTokens ?? DEFAULT_MAX_TOKENS);
  const maxTokens = modelMaxTokens ? Math.min(configuredMaxTokens, modelMaxTokens) : configuredMaxTokens;
  const configuredMaxBytes = positiveInteger(context.maxBytes, DEFAULT_MAX_BYTES);
  const maxBytes = modelMaxTokens
    ? Math.min(configuredMaxBytes, modelMaxTokens * DEFAULT_TOKEN_BYTES)
    : configuredMaxBytes;
  const keepRecentMessages = Math.min(
    positiveInteger(context.keepRecentMessages, DEFAULT_KEEP_MESSAGES),
    Math.max(1, maxMessages)
  );

  return {
    maxMessages,
    maxBytes,
    maxTokens,
    modelMaxTokens,
    keepRecentMessages,
    tailTurns: positiveInteger(context.tailTurns ?? context.tail_turns, DEFAULT_TAIL_TURNS),
    preserveRecentTokens: positiveInteger(
      context.preserveRecentTokens ?? context.preserve_recent_tokens,
      DEFAULT_PRESERVE_RECENT_TOKENS
    ),
    summaryBytes: positiveInteger(context.summaryBytes, DEFAULT_SUMMARY_BYTES),
    summary: "",
    compactionCount: 0,
    compactedMessages: 0,
    lastCompactedAt: null,
    lastReason: null,
    lastStrategy: null,
    lastFallbackReason: null,
    lastInternalAgent: null
  };
}

/**
 * @param {{ config?: Record<string, any>; messages?: Array<Record<string, any>>; contextWindow?: ReturnType<typeof createContextWindow> }} session
 * @param {{ force?: boolean; reason?: string; keepRecentMessages?: number }} options
 */
export function compactSessionContext(session: { config?: Record<string, unknown>; messages?: Array<Record<string, unknown>>; contextWindow?: ReturnType<typeof createContextWindow> }, options: { force?: boolean; reason?: string; keepRecentMessages?: number } = {}) {
  session.contextWindow ??= createContextWindow(session.config ?? {});
  const window = session.contextWindow;
  const messages = Array.isArray(session.messages) ? session.messages : [];
  const bytes = estimateMessagesBytes(messages);
  const tokens = estimateMessagesTokens(messages);
  const overBudget = messages.length > window.maxMessages || bytes > window.maxBytes || tokens >= window.maxTokens;

  if (!options.force && !overBudget) {
    return {
      compacted: false,
      reason: options.reason ?? "within_budget",
      beforeMessages: messages.length,
      afterMessages: messages.length,
      beforeBytes: bytes,
      afterBytes: bytes,
      beforeTokens: tokens,
      afterTokens: tokens,
      summaryBytes: Buffer.byteLength(window.summary ?? "", "utf8"),
      strategy: "none"
    };
  }

  const keepCount = selectRecentConversationContext(messages, window, options).keepCount;
  const splitAt = messages.length - keepCount;
  if (splitAt <= 0) {
    return {
      compacted: false,
      reason: "nothing_to_compact",
      beforeMessages: messages.length,
      afterMessages: messages.length,
      beforeBytes: bytes,
      afterBytes: bytes,
      beforeTokens: tokens,
      afterTokens: tokens,
      summaryBytes: Buffer.byteLength(window.summary ?? "", "utf8"),
      strategy: "none"
    };
  }

  const plan = createCompactionPlan(session, options, { bytes, tokens, keepCount, splitAt });
  const olderMessages = plan.olderMessages;
  const recentMessages = plan.recentMessages;
  const mergedSummary = composeSummary(window, olderMessages);
  session.messages = recentMessages;
  window.summary = mergedSummary;
  window.compactionCount += 1;
  window.compactedMessages += olderMessages.length;
  window.lastCompactedAt = new Date().toISOString();
  window.lastReason = options.reason ?? (overBudget ? "budget" : "manual");
  window.lastStrategy = "local";
  window.lastFallbackReason = null;
  window.lastInternalAgent = null;

  return {
    compacted: true,
    reason: window.lastReason,
    strategy: "local",
    beforeMessages: messages.length,
    afterMessages: recentMessages.length,
    beforeBytes: bytes,
    afterBytes: estimateMessagesBytes(recentMessages),
    beforeTokens: tokens,
    afterTokens: estimateMessagesTokens(recentMessages),
    summaryBytes: Buffer.byteLength(window.summary, "utf8")
  };
}

/**
 * @param {{ config?: Record<string, any>; id?: string; cwd?: string; env?: NodeJS.ProcessEnv; messages?: Array<Record<string, any>>; contextWindow?: ReturnType<typeof createContextWindow>; lastPromptEstimate?: Record<string, any>; usage?: Record<string, any>; goal?: Record<string, any> }} session
 * @param {{ force?: boolean; reason?: string; keepRecentMessages?: number; env?: NodeJS.ProcessEnv; hooksTrusted?: boolean; gateway?: { configured?: boolean; sendChat?: (request: Record<string, any>) => Promise<Record<string, any>> }; signal?: AbortSignal; onBeforeCompact?: (payload: Record<string, any>) => void | Promise<void> }} options
 */
export type ContextCompactResult = {
  compacted: boolean;
  reason: string | null;
  beforeMessages: number;
  afterMessages: number;
  beforeBytes: number;
  afterBytes: number;
  beforeTokens: number;
  afterTokens: number;
  summaryBytes: number;
  strategy: string;
  internalAgent?: string | null;
  fallbackReason?: string | null;
  model?: string | null;
  error?: unknown;
};

export async function compactSessionContextWithModel(session: { config?: Record<string, unknown>; id?: string; cwd?: string; env?: NodeJS.ProcessEnv; messages?: Array<Record<string, unknown>>; contextWindow?: ReturnType<typeof createContextWindow>; lastPromptEstimate?: Record<string, unknown>; usage?: Record<string, unknown>; goal?: Record<string, unknown> }, options: { force?: boolean; reason?: string; keepRecentMessages?: number; env?: NodeJS.ProcessEnv; hooksTrusted?: boolean; gateway?: { configured?: boolean; sendChat?: (request: {
    messages: Array<Record<string, unknown>>;
    tools?: Array<Record<string, unknown>>;
    toolResults?: Array<Record<string, unknown>>;
    sessionId?: string;
    stream?: boolean;
    signal?: AbortSignal;
    onEvent?: (event: Record<string, unknown>) => void | Promise<void>;
  }) => Promise<unknown> }; signal?: AbortSignal; onBeforeCompact?: (payload: Record<string, unknown>) => void | Promise<void> } = {}): Promise<ContextCompactResult> {
  session.contextWindow ??= createContextWindow(session.config ?? {});
  const window = session.contextWindow;
  const messages = Array.isArray(session.messages) ? session.messages : [];
  const bytes = estimateMessagesBytes(messages);
  const tokens = estimateMessagesTokens(messages);
  const overBudget = messages.length > window.maxMessages || bytes > window.maxBytes || tokens >= window.maxTokens;
  const beforePayload = {
    reason: options.reason ?? (overBudget ? "budget" : "manual"),
    force: options.force === true,
    beforeMessages: messages.length,
    beforeBytes: bytes,
    beforeTokens: tokens,
    maxMessages: window.maxMessages,
    maxBytes: window.maxBytes,
    maxTokens: window.maxTokens
  };

  if (!options.force && !overBudget) {
    const result = {
      compacted: false,
      reason: options.reason ?? "within_budget",
      beforeMessages: messages.length,
      afterMessages: messages.length,
      beforeBytes: bytes,
      afterBytes: bytes,
      beforeTokens: tokens,
      afterTokens: tokens,
      summaryBytes: Buffer.byteLength(window.summary ?? "", "utf8"),
      strategy: "none"
    };
    await emitCompactAfterHook(session, options, beforePayload, result);
    return result;
  }

  const keepCount = selectRecentConversationContext(messages, window, options).keepCount;
  const splitAt = messages.length - keepCount;
  if (splitAt <= 0) {
    const result = {
      compacted: false,
      reason: "nothing_to_compact",
      beforeMessages: messages.length,
      afterMessages: messages.length,
      beforeBytes: bytes,
      afterBytes: bytes,
      beforeTokens: tokens,
      afterTokens: tokens,
      summaryBytes: Buffer.byteLength(window.summary ?? "", "utf8"),
      strategy: "none"
    };
    await emitCompactAfterHook(session, options, beforePayload, result);
    return result;
  }

  const beforeHook = await runHooks({
    config: session.config,
    cwd: session.cwd,
    env: options.env,
    hooksTrusted: options.hooksTrusted,
    event: "compact.before",
    sessionId: session.id,
    payload: beforePayload
  });
  if (beforeHook.blocked) {
    const result = {
      compacted: false,
      reason: "blocked_by_hook",
      beforeMessages: messages.length,
      afterMessages: messages.length,
      beforeBytes: bytes,
      afterBytes: bytes,
      beforeTokens: tokens,
      afterTokens: tokens,
      summaryBytes: Buffer.byteLength(window.summary ?? "", "utf8"),
      strategy: "none",
      error: beforeHook.blockingError
    };
    await emitCompactAfterHook(session, options, beforePayload, result);
    return result;
  }

  if (typeof options.onBeforeCompact === "function") {
    await options.onBeforeCompact(beforePayload);
  }

  const gateway = options.gateway;
  if (!gateway?.configured || typeof gateway.sendChat !== "function") {
    const result = fallbackLocalCompaction(session, options, "gateway_not_configured");
    await emitCompactAfterHook(session, options, beforePayload, result);
    return result;
  }

  const plan = createCompactionPlan(session, options, { bytes, tokens, keepCount, splitAt });
  const request = buildModelCompactionRequest(session, plan);
  if (!request) {
    const result = fallbackLocalCompaction(session, options, "compaction_request_over_budget");
    await emitCompactAfterHook(session, options, beforePayload, result);
    return result;
  }
  let response: { ok?: boolean; error?: { code?: unknown }; data?: { text?: unknown; model?: unknown } };
  try {
    response = await gateway.sendChat({
      messages: request.messages,
      tools: request.tools ?? [],
      toolResults: request.toolResults ?? [],
      sessionId: session.id,
      stream: false,
      signal: options.signal
    }) as typeof response;
  } catch (error) {
    const result = fallbackLocalCompaction(session, options, `model_compaction_exception:${error instanceof Error ? error.message : String(error)}`);
    await emitCompactAfterHook(session, options, beforePayload, result);
    return result;
  }

  if (!response?.ok) {
    const code = typeof response?.error?.code === "string" ? response.error.code : "model_compaction_failed";
    const result = fallbackLocalCompaction(session, options, code);
    await emitCompactAfterHook(session, options, beforePayload, result);
    return result;
  }

  const summaryText = String(response.data?.text ?? "").trim();
  if (!summaryText) {
    const result = fallbackLocalCompaction(session, options, "model_compaction_empty");
    await emitCompactAfterHook(session, options, beforePayload, result);
    return result;
  }

  const result = applyModelCompactionSummary(session, plan, summaryText, {
    reason: options.reason ?? (overBudget ? "budget" : "manual"),
    model: typeof response.data?.model === "string" ? response.data.model : null
  });
  await emitCompactAfterHook(session, options, beforePayload, result);
  return result;
}

/**
 * @param {{ config?: Record<string, any>; messages?: Array<Record<string, any>>; contextWindow?: ReturnType<typeof createContextWindow> }} session
 */
export function clearSessionContext(session: { config?: Record<string, unknown>; messages?: Array<Record<string, unknown>>; contextWindow?: ReturnType<typeof createContextWindow> }) {
  session.messages = [];
  session.contextWindow = createContextWindow(session.config ?? {});
  return summarizeContextWindow(session);
}

/**
 * @param {{ contextWindow?: ReturnType<typeof createContextWindow> }} session
 */
export function buildCompactedContextMessage(session: { contextWindow?: ReturnType<typeof createContextWindow> }) {
  const summary = session.contextWindow?.summary?.trim();
  if (!summary) {
    return null;
  }

  return {
    role: "system",
    content: [{
      type: "text",
      text: [
        "Ant Code compacted older conversation context into this handoff summary.",
        "Continue the current task from the summary and the recent messages that follow.",
        "If work is unfinished, call tools. If you can answer, write visible text for the user.",
        "The summary is a handoff, not a completed reply. Re-read files or rerun tools when exact details matter.",
        "",
        summary
      ].join("\n")
    }]
  };
}

/**
 * @param {{ config?: Record<string, any>; messages?: Array<Record<string, any>>; contextWindow?: ReturnType<typeof createContextWindow> }} session
 */
export function summarizeContextWindow(session: { config?: Parameters<typeof createContextWindow>[0]; messages?: unknown[]; contextWindow?: ContextWindow; lastPromptEstimate?: unknown; usage?: unknown }) {
  const window = session.contextWindow ?? createContextWindow(session.config ?? {});
  const messages = Array.isArray(session.messages) ? session.messages : [];
  const messageBytes = estimateMessagesBytes(messages);
  const summaryBytes = Buffer.byteLength(window.summary ?? "", "utf8");
  const promptEstimate = isRecord(session.lastPromptEstimate) ? session.lastPromptEstimate : null;
  const providerUsage = normalizeProviderUsageAggregate(session.usage);
  const messageTokens = estimateTokensFromBytes(messageBytes);
  const promptTokens = typeof promptEstimate?.tokens === "number" && Number.isFinite(promptEstimate.tokens)
    ? promptEstimate.tokens
    : null;
  return {
    messages: messages.length,
    messageBytes,
    messageTokens,
    livePromptTokens: promptTokens ?? messageTokens,
    promptBytes: typeof promptEstimate?.bytes === "number" && Number.isFinite(promptEstimate.bytes) ? promptEstimate.bytes : null,
    promptTokens,
    promptMessageTokens: typeof promptEstimate?.messageTokens === "number" && Number.isFinite(promptEstimate.messageTokens) ? promptEstimate.messageTokens : null,
    promptToolSchemaTokens: typeof promptEstimate?.toolSchemaTokens === "number" && Number.isFinite(promptEstimate.toolSchemaTokens) ? promptEstimate.toolSchemaTokens : null,
    promptToolResultTokens: typeof promptEstimate?.toolResultTokens === "number" && Number.isFinite(promptEstimate.toolResultTokens) ? promptEstimate.toolResultTokens : null,
    promptRound: typeof promptEstimate?.round === "number" && Number.isFinite(promptEstimate.round) ? promptEstimate.round : null,
    promptSource: promptEstimate?.source ?? null,
    providerUsage,
    providerUsageReports: Number.isFinite(providerUsage.reports) ? providerUsage.reports : 0,
    providerPromptTokens: Number.isFinite(providerUsage.lastPromptTokens) ? providerUsage.lastPromptTokens : null,
    providerCompletionTokens: Number.isFinite(providerUsage.lastCompletionTokens) ? providerUsage.lastCompletionTokens : null,
    providerTotalTokens: Number.isFinite(providerUsage.lastTotalTokens) ? providerUsage.lastTotalTokens : null,
    providerCachedPromptTokens: Number.isFinite(providerUsage.lastCachedPromptTokens) ? providerUsage.lastCachedPromptTokens : null,
    providerPromptTokensTotal: Number.isFinite(providerUsage.promptTokens) ? providerUsage.promptTokens : null,
    providerCompletionTokensTotal: Number.isFinite(providerUsage.completionTokens) ? providerUsage.completionTokens : null,
    providerTotalTokensTotal: Number.isFinite(providerUsage.totalTokens) ? providerUsage.totalTokens : null,
    providerCachedPromptTokensTotal: Number.isFinite(providerUsage.cachedPromptTokens) ? providerUsage.cachedPromptTokens : null,
    providerRound: Number.isFinite(providerUsage.lastRound) ? providerUsage.lastRound : null,
    providerModel: providerUsage.lastModel ?? null,
    maxMessages: window.maxMessages,
    maxBytes: window.maxBytes,
    maxTokens: window.maxTokens,
    modelMaxTokens: window.modelMaxTokens ?? null,
    keepRecentMessages: window.keepRecentMessages,
    tailTurns: window.tailTurns,
    preserveRecentTokens: window.preserveRecentTokens,
    compacted: window.compactionCount,
    compactedMessages: window.compactedMessages,
    hasSummary: Boolean(window.summary),
    summaryBytes,
    summaryTokens: estimateTokensFromBytes(summaryBytes),
    lastCompactedAt: window.lastCompactedAt,
    lastReason: window.lastReason,
    lastStrategy: window.lastStrategy ?? null,
    lastFallbackReason: window.lastFallbackReason ?? null,
    lastInternalAgent: window.lastInternalAgent ?? null
  };
}

/**
 * @param {{ config?: Record<string, any>; messages?: Array<Record<string, any>>; contextWindow?: ReturnType<typeof createContextWindow> }} session
 */
export function formatContextWindowStatus(session: { config?: Record<string, unknown>; messages?: Array<Record<string, unknown>>; contextWindow?: ReturnType<typeof createContextWindow> }) {
  const summary = summarizeContextWindow(session);
  return [
    `context messages: ${summary.messages}/${summary.maxMessages}`,
    `context tokens: ${summary.livePromptTokens}/${summary.maxTokens}`,
    `context bytes: ${summary.messageBytes}/${summary.maxBytes}`,
    summary.promptTokens ? `latest model input tokens: ${summary.promptTokens}` : null,
    Number.isFinite(summary.providerPromptTokens) ? `latest provider input tokens: ${summary.providerPromptTokens}` : null,
    `model message tokens: ${summary.messageTokens}`,
    `compactions: ${summary.compacted}`,
    `compacted messages: ${summary.compactedMessages}`,
    `summary bytes: ${summary.summaryBytes}`,
    `last strategy: ${summary.lastStrategy ?? "never"}`,
    `last compacted: ${summary.lastCompactedAt ?? "never"}`
  ].filter(Boolean).join("\n");
}

/**
 * @param {{ config?: Record<string, any>; messages?: Array<Record<string, any>>; contextWindow?: ReturnType<typeof createContextWindow> }} session
 * @param {{ keepRecentMessages?: number }} options
 * @param {{ bytes: number; tokens: number; keepCount: number; splitAt: number }} metrics
 */
function createCompactionPlan(session: { config?: Record<string, unknown>; messages?: Array<Record<string, unknown>>; contextWindow?: ReturnType<typeof createContextWindow> }, options: { keepRecentMessages?: number }, metrics: { bytes: number; tokens: number; keepCount: number; splitAt: number }) {
  const messages = Array.isArray(session.messages) ? session.messages : [];
  const olderMessages = messages.slice(0, metrics.splitAt);
  const recentMessages = messages.slice(metrics.splitAt);
  return {
    beforeMessages: messages.length,
    beforeBytes: metrics.bytes,
    beforeTokens: metrics.tokens,
    keepCount: metrics.keepCount,
    splitAt: metrics.splitAt,
    olderMessages,
    recentMessages
  };
}

/**
 * @param {{ contextWindow?: ReturnType<typeof createContextWindow>; goal?: Record<string, any>; config?: Record<string, any>; cwd?: string }} session
 * @param {ReturnType<typeof createCompactionPlan>} plan
 */
function buildModelCompactionRequest(session: { contextWindow?: ContextWindow; goal?: Record<string, unknown>; config?: Record<string, unknown>; cwd?: string }, plan: ReturnType<typeof createCompactionPlan>): {
  messages: Array<Record<string, unknown>>;
  tools?: Array<Record<string, unknown>>;
  toolResults?: Array<Record<string, unknown>>;
} | null {
  const window = session.contextWindow!;
  const lab = isRecord(session.config?.lab) ? session.config.lab : {};
  const maxBytes = Math.floor(0.9 * Math.min(window.maxBytes, window.maxTokens * DEFAULT_TOKEN_BYTES));
  const rows = historyRows(plan.olderMessages);
  if (window.summary) rows.unshift({ priority: 0, line: "Previous compacted summary: " + redactContextText(window.summary) });
  if (session.goal?.text) rows.unshift({ priority: 0, line: "Active Goal: " + redactContextText(String(session.goal.text)) });
  const request = compactionEnvelope(session);
  const user = request.messages.at(-1)!;
  const prefix = user.content + "\n";
  const estimate = () => estimatePromptPayload({
    model: String(session.config?.modelAlias ?? ""), gatewayProtocol: String(lab.gatewayProtocol ?? "openai-chat"),
    messages: request.messages, tools: [], toolResults: []
  }).bytes;
  let remaining = maxBytes - estimate();
  // JSON escaping and the configured gateway envelope also count against the window.
  while (remaining > 0) {
    const transcript = fitHistory(rows, remaining);
    if (!transcript) break;
    user.content = prefix + transcript;
    const over = estimate() - maxBytes;
    if (over <= 0) return request;
    remaining -= Math.max(over, Math.ceil(remaining / 10));
  }
  return null;
}

function compactionEnvelope(session: { config?: Record<string, unknown>; cwd?: string }) {
  const input = [
    "Compress the older conversation context below into a durable handoff summary for the next model turn.",
    "",
    "Rules:",
    "- Preserve the conversation spine: user requests and assistant final conclusions are more important than raw telemetry.",
    "- Preserve user goals, decisions, constraints, file paths, commands, validation results, unresolved bugs, and next steps.",
    "- Preserve code identifiers, command names, slash commands, model ids, config keys, and error strings exactly when useful.",
    "- Older in-turn tool rounds are compactable history. Keep only the facts needed to continue; do not copy raw tool payloads.",
    "- Summarize large tool outputs, web fetches, file contents, logs, and repetitive progress instead of copying them verbatim.",
    "- Prefer the user's language for product-facing notes; keep technical names unchanged.",
    "- Do not invent facts. If something is uncertain, say it is uncertain.",
    "- Do not include secrets, API keys, credentials, Bearer tokens, or password/token values.",
    "- Return only the compacted summary text. Do not call tools.",
    "",
    "Required summary shape:",
    "## Goal",
    "## Conversation spine",
    "## Decisions and current state",
    "## Important files, commands, and errors",
    "## Open questions and next steps",
    "",
    "Conversation spine to preserve: prioritize user requests and final answers in the numbered transcript.",
    "Older messages to compact:"
  ].join("\n");

  const internal = createInternalAgentRequest({
    profileName: "compaction",
    config: session.config,
    cwd: session.cwd,
    task: "Create a durable compacted conversation summary.",
    input,
    rules: [
      "Preserve user goals, decisions, constraints, validation results, unresolved bugs, and next steps.",
      "Prefer the user's language for product-facing notes; keep technical names unchanged.",
      "Do not invent facts. If something is uncertain, say it is uncertain."
    ]
  });

  return internal.ok && internal.request
    ? {
      messages: internal.request.messages as Array<Record<string, unknown>>,
      tools: (internal.request as { tools?: Array<Record<string, unknown>> }).tools ?? [],
      toolResults: (internal.request as { toolResults?: Array<Record<string, unknown>> }).toolResults ?? []
    }
    : {
      messages: [
        {
          role: "system",
          content: [{
            type: "text",
            text: [
              "You are Ant Code's conversation context compactor.",
              "Your job is to turn older transcript messages into a concise, faithful, safe summary for future turns.",
              "Keep user requests and assistant final conclusions as the durable spine. Summarize old tool output aggressively.",
              "Never request tools. Never expose secrets."
            ].join("\n")
          }]
        },
        { role: "user", content: input }
      ],
      tools: [],
      toolResults: []
    };
}

type HistoryRow = { priority: number; line: string };

function historyRows(messages: Array<Record<string, unknown>>): HistoryRow[] {
  return messages.map((message, i) => {
    const role = String(message.role ?? "unknown");
    const name = message.name ? " " + message.name : "";
    const calls = Array.isArray(message.toolCalls) ? message.toolCalls.map(call => call.name).join(",") : "";
    const text = redactContextText(extractMessageText(message.content));
    return {
      priority: role === "user" ? 0 : role === "assistant" && !calls ? 1 : 2,
      line: `${i + 1}. ${role}${name}${calls ? " toolCalls=" + calls : ""}: ${text || "[no text]"}`
    };
  });
}

// Only shorten overflowing rows. Keep both ends on UTF-8 boundaries.
function excerpt(line: string, bytes: number) {
  if (Buffer.byteLength(line) <= bytes) return line;
  const gap = " […] ";
  const available = bytes - Buffer.byteLength(gap);
  if (available < 8) return utf8Truncate(line, bytes);
  const input = Buffer.from(line);
  let tail = input.length - Math.floor(available / 2);
  while ((input[tail] & 0xc0) === 0x80) tail++;
  return utf8Truncate(line, Math.ceil(available / 2)) + gap + input.toString("utf8", tail);
}

function fitHistory(rows: HistoryRow[], budget: number) {
  if (budget <= 0) return "";
  const lines = rows.map(row => row.line);
  const sizes = lines.map(line => Buffer.byteLength(line) + 1);
  if (sizes.reduce((a, b) => a + b, 0) <= budget + 1) return lines.join("\n");
  const kept: string[] = [];
  let remaining = budget + 1;
  // Spend unused space on the next group. Leave some room for conclusions
  // and tool output even if just one request is larger than the window.
  for (const priority of [0, 1, 2]) {
    const indexes = rows.flatMap((row, i) => row.priority === priority ? [i] : []);
    if (!indexes.length) continue;
    const reserve = rows.some(row => row.priority > priority) ? Math.floor(remaining / 4) : 0;
    const count = Math.max(1, Math.floor((remaining - reserve) / 64));
    if (indexes.length > count) indexes.splice(priority === 0 && count > 1 ? 1 : 0, indexes.length - count);
    indexes.sort((a, b) => sizes[a] - sizes[b]);
    for (const [k, index] of indexes.entries()) {
      const share = Math.floor((remaining - reserve) / (indexes.length - k));
      if (share <= 1) break;
      const line = excerpt(lines[index], share - 1);
      kept[index] = line;
      remaining -= Buffer.byteLength(line) + 1;
    }
  }
  return kept.filter(Boolean).join("\n");
}
export function selectRecentConversationContext(messages: Array<Record<string, unknown>>, window: ContextWindow, options: { keepRecentMessages?: number } = {}) {
  const explicit = Number.isInteger(options.keepRecentMessages) ? Number(options.keepRecentMessages) : null;
  if (explicit !== null) {
    return {
      keepCount: Math.min(messages.length, Math.max(0, explicit)),
      reason: "explicit_keep_recent_messages"
    };
  }
  const tailTurns = Math.max(0, Number.isInteger(window.tailTurns) ? window.tailTurns : DEFAULT_TAIL_TURNS);
  const preserveTokens = Math.max(1, Number.isInteger(window.preserveRecentTokens) ? window.preserveRecentTokens : DEFAULT_PRESERVE_RECENT_TOKENS);
  const fallbackKeep = Math.min(messages.length, Math.max(0, window.keepRecentMessages));
  if (!Array.isArray(messages) || messages.length === 0) {
    return { keepCount: 0, reason: "empty" };
  }
  if (tailTurns <= 0) {
    return { keepCount: fallbackKeep, reason: "fallback_keep_recent_messages" };
  }

  let userTurns = 0;
  let startIndex = messages.length;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === "user") {
      userTurns += 1;
      if (userTurns >= tailTurns) {
        startIndex = index;
        break;
      }
    }
  }
  if (userTurns < tailTurns) {
    startIndex = 0;
  }

  const minimumStart = minimumTailStartIndex(messages);
  while (startIndex < minimumStart && estimateMessagesTokens(messages.slice(startIndex)) > preserveTokens) {
    let absoluteNextUser = -1;
    for (let index = startIndex + 1; index < messages.length; index += 1) {
      if (messages[index]?.role === "user") {
        absoluteNextUser = index;
        break;
      }
    }
    if (absoluteNextUser > startIndex && absoluteNextUser <= minimumStart) {
      startIndex = absoluteNextUser;
    } else {
      startIndex += 1;
    }
  }

  startIndex = snapToToolPairStart(messages, Math.min(startIndex, minimumStart));
  if (startIndex <= 0 && estimateMessagesTokens(messages) <= preserveTokens && messages.length > fallbackKeep) {
    startIndex = snapToToolPairStart(messages, messages.length - fallbackKeep);
  }

  return {
    keepCount: Math.min(messages.length, Math.max(1, messages.length - startIndex)),
    reason: "tail_turns_with_token_budget"
  };
}

function minimumTailStartIndex(messages: Array<Record<string, unknown>>) {
  let lastUser = -1;
  let lastAssistantTools = -1;
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    if (message?.role === "user") {
      lastUser = index;
    }
    const toolCalls = message?.toolCalls;
    if (message?.role === "assistant" && Array.isArray(toolCalls) && toolCalls.length > 0) {
      lastAssistantTools = index;
    }
  }
  if (lastAssistantTools >= 0) {
    return lastAssistantTools;
  }
  if (lastUser >= 0) {
    return lastUser;
  }
  return Math.max(0, messages.length - 1);
}

function snapToToolPairStart(messages: Array<Record<string, unknown>>, startIndex: number) {
  let index = Math.max(0, Math.min(startIndex, Math.max(0, messages.length - 1)));
  while (index > 0 && messages[index]?.role === "tool") {
    index -= 1;
  }
  return index;
}

/**
 * @param {{ messages?: Array<Record<string, any>>; contextWindow?: ReturnType<typeof createContextWindow> }} session
 * @param {ReturnType<typeof createCompactionPlan>} plan
 * @param {string} summaryText
 * @param {{ reason: string; model?: string | null }} options
 */
function applyModelCompactionSummary(session: { messages?: Array<Record<string, unknown>>; contextWindow?: ContextWindow }, plan: ReturnType<typeof createCompactionPlan>, summaryText: string, options: { reason: string; model?: string | null }) {
  const window = session.contextWindow as ContextWindow;
  const summary = composeSummary(window, plan.olderMessages, redactContextText(summaryText).trim());
  session.messages = plan.recentMessages;
  window.summary = summary;
  window.compactionCount += 1;
  window.compactedMessages += plan.olderMessages.length;
  window.lastCompactedAt = new Date().toISOString();
  window.lastReason = options.reason;
  window.lastStrategy = "agent:compaction";
  window.lastFallbackReason = null;
  window.lastInternalAgent = "compaction";

  return {
    compacted: true,
    reason: window.lastReason,
    strategy: "agent:compaction",
    internalAgent: "compaction",
    model: options.model ?? null,
    beforeMessages: plan.beforeMessages,
    afterMessages: plan.recentMessages.length,
    beforeBytes: plan.beforeBytes,
    afterBytes: estimateMessagesBytes(plan.recentMessages),
    beforeTokens: plan.beforeTokens,
    afterTokens: estimateMessagesTokens(plan.recentMessages),
    summaryBytes: Buffer.byteLength(window.summary, "utf8")
  };
}

/**
 * @param {Parameters<typeof compactSessionContext>[0]} session
 * @param {Parameters<typeof compactSessionContext>[1]} options
 * @param {string} fallbackReason
 */
function fallbackLocalCompaction(session: Parameters<typeof compactSessionContext>[0], options: Parameters<typeof compactSessionContext>[1], fallbackReason: string) {
  const result = compactSessionContext(session, options);
  if (session.contextWindow) {
    session.contextWindow.lastFallbackReason = fallbackReason;
  }
  return {
    ...result,
    fallbackReason
  };
}

async function emitCompactAfterHook(session: { config?: unknown; cwd?: unknown; id?: unknown }, options: { env?: unknown; hooksTrusted?: unknown }, beforePayload: Record<string, unknown>, result: ContextCompactResult) {
  return runHooks({
    config: session.config,
    cwd: session.cwd,
    env: options.env,
    hooksTrusted: options.hooksTrusted,
    event: "compact.after",
    sessionId: session.id,
    payload: {
      ...beforePayload,
      compacted: result.compacted === true,
      reason: result.reason,
      strategy: result.strategy,
      fallbackReason: result.fallbackReason ?? null,
      beforeMessages: result.beforeMessages,
      afterMessages: result.afterMessages,
      beforeBytes: result.beforeBytes,
      afterBytes: result.afterBytes,
      beforeTokens: result.beforeTokens,
      afterTokens: result.afterTokens,
      summaryBytes: result.summaryBytes,
      error: result.error ?? null
    }
  });
}

function composeSummary(window: ContextWindow, older: Array<Record<string, unknown>>, modelSummary?: string) {
  const budget = Math.min(window.summaryBytes ?? DEFAULT_SUMMARY_BYTES, Math.floor(Math.min(window.maxBytes, window.maxTokens * DEFAULT_TOKEN_BYTES) / 4));
  const references = new Set<string>();
  const previous = (window.summary ?? "").split("\n").filter(line => {
    if (!line.startsWith("tool_result_read evidenceId=") && !line.startsWith("Saved attachment: ")) return true;
    references.add(line);
    return false;
  }).join("\n").trim();
  const rows = historyRows(older);
  // Keep the recovery coordinates even when the model omits them or a
  // large tool result is displaced by user instructions in a later pass.
  for (const [index, { line }] of rows.entries()) {
    for (const match of line.matchAll(/\bevidenceId=(?:[a-f0-9]{24}\b|task:[\w.-]+)(?: item=\d+)?/g)) {
      references.add("tool_result_read " + match[0]);
    }
    for (const match of line.matchAll(/\bant-code-uploads\/[\w.\u4e00-\u9fff-]+/g)) {
      references.add("Saved attachment: " + match[0]);
    }
    // Raw tool output is untrusted. Do not promote it to system instructions.
    if (older[index].role === "tool") {
      rows[index].line = `${index + 1}. tool ${older[index].name ?? ""}: resultBytes=${Buffer.byteLength(extractMessageText(older[index].content))}`;
    }
  }
  let available = budget;
  const links = [];
  for (const reference of [...references].reverse()) {
    const size = Buffer.byteLength(reference) + 1;
    if (size > available || (links.length && available - size < budget / 2)) break;
    links.push(reference);
    available -= size;
  }
  if (previous) rows.unshift({ priority: 0, line: previous });
  const body = modelSummary ? excerpt(modelSummary, available) : fitHistory(rows, available);
  return [body, ...links.reverse()].filter(Boolean).join("\n");
}

/**
 * @param {unknown} value
 */
function extractMessageText(value: unknown) {
  if (typeof value === "string") {
    return normalizeWhitespace(value);
  }
  if (!Array.isArray(value)) {
    return "";
  }

  return normalizeWhitespace(value.map((item) => {
    if (typeof item === "string") {
      return item;
    }
    if (item && typeof item === "object" && "text" in item) {
      return String(item.text ?? "");
    }
    return "";
  }).filter(Boolean).join(" "));
}

/**
 * @param {Array<Record<string, any>>} messages
 */
function estimateMessagesBytes(messages: unknown) {
  return Buffer.byteLength(JSON.stringify(messagesForContextBudget(messages)), "utf8");
}

/**
 * @param {Array<Record<string, any>>} messages
 */
function estimateMessagesTokens(messages: unknown) {
  return estimateTokensFromBytes(estimateMessagesBytes(messages));
}

/**
 * @param {{ messages?: Array<Record<string, any>>; tools?: Array<Record<string, any>>; toolResults?: Array<Record<string, any>>; gatewayProtocol?: string }} input
 */
export function estimatePromptPayload(input: { model?: string; messages?: unknown[]; tools?: unknown[]; toolResults?: unknown[]; gatewayProtocol?: string } = {}) {
  const messages = (Array.isArray(input.messages) ? input.messages : []) as Array<Record<string, unknown>>;
  const tools = (Array.isArray(input.tools) ? input.tools : []) as Array<Record<string, unknown>>;
  const toolResults = (Array.isArray(input.toolResults) ? input.toolResults : []) as Array<Record<string, unknown>>;
  const messageBytes = estimateMessagesBytes(messages);
  const toolSchemaBytes = estimateJsonBytes(tools);
  const requestBytes = estimateGatewayRequestBytes({
    model: typeof input.model === "string" ? input.model : "",
    gatewayProtocol: input.gatewayProtocol,
    messages,
    tools,
    toolResults
  });
  const toolResultBytes = estimateToolResultBytes({
    gatewayProtocol: input.gatewayProtocol,
    messages,
    toolResults
  });
  return {
    bytes: requestBytes,
    tokens: estimateTokensFromBytes(requestBytes),
    messageBytes,
    messageTokens: estimateTokensFromBytes(messageBytes),
    toolSchemaBytes,
    toolSchemaTokens: estimateTokensFromBytes(toolSchemaBytes),
    toolResultBytes,
    toolResultTokens: estimateTokensFromBytes(toolResultBytes)
  };
}

function estimateGatewayRequestBytes(input: {
  model: string;
  gatewayProtocol?: string;
  messages: Array<Record<string, unknown>>;
  tools?: Array<Record<string, unknown>>;
  toolResults?: Array<Record<string, unknown>>;
}) {
  const messages = messagesForContextBudget(input.messages);
  const protocol = String(input.gatewayProtocol ?? "openai-chat").trim();
  if (protocol === "openai-chat") {
    return Buffer.byteLength(JSON.stringify(createOpenAIChatCompletionRequest({
      model: input.model,
      messages,
      tools: input.tools,
      toolResults: input.toolResults,
      stream: false
    })), "utf8");
  }
  if (protocol === "openai-responses") {
    return Buffer.byteLength(JSON.stringify(createOpenAIResponsesRequest({
      model: input.model,
      messages,
      tools: input.tools,
      toolResults: input.toolResults,
      stream: false
    })), "utf8");
  }
  if (protocol === "anthropic-messages") {
    return Buffer.byteLength(JSON.stringify(createAnthropicMessagesRequest({
      model: input.model,
      messages,
      tools: input.tools,
      toolResults: input.toolResults,
      stream: false
    })), "utf8");
  }
  return Buffer.byteLength(JSON.stringify(createGatewayRequest({
    model: input.model,
    messages,
    tools: input.tools,
    toolResults: input.toolResults,
    stream: false,
    sessionId: undefined
  })), "utf8");
}

function estimateToolResultBytes(input: {
  gatewayProtocol?: string;
  messages?: Array<Record<string, unknown>>;
  toolResults?: Array<Record<string, unknown>>;
}) {
  if (["openai-chat", "openai-responses", "anthropic-messages"].includes(String(input.gatewayProtocol ?? "openai-chat").trim())) {
    const missingToolResults = toolResultsNotRepresentedInMessages(input.messages, input.toolResults);
    return missingToolResults.length > 0 ? estimateJsonBytes(missingToolResults) : 0;
  }
  return estimateJsonBytes(input.toolResults);
}

function toolResultsNotRepresentedInMessages(messages: Array<Record<string, unknown>> = [], toolResults: Array<Record<string, unknown>> = []) {
  const represented = new Set<string>();
  for (const message of messages) {
    if (!message || typeof message !== "object" || message.role !== "tool") {
      continue;
    }
    const id = toolResultId(message);
    if (id) {
      represented.add(id);
    }
  }
  return toolResults.filter((result) => {
    const id = toolResultId(result);
    return !id || !represented.has(id);
  });
}

function toolResultId(value: unknown) {
  if (!value || typeof value !== "object") {
    return "";
  }
  const record = value as Record<string, unknown>;
  return String(record.toolCallId ?? record.tool_call_id ?? record.id ?? "").trim();
}

function estimateJsonBytes(value: unknown) {
  return Buffer.byteLength(JSON.stringify(value ?? []), "utf8");
}

function messagesForContextBudget(messages: unknown = []): Array<Record<string, unknown>> {
  if (!Array.isArray(messages)) {
    return [];
  }
  return messages.map((message) => redactImageDataForEstimate(message));
}

function redactImageDataForEstimate(message: unknown): Record<string, unknown> {
  if (!isRecord(message) || !Array.isArray(message.content)) {
    return isRecord(message) ? message : {};
  }
  return {
    ...message,
    content: message.content.map((item) => {
      if (!isRecord(item) || item.type !== "image") {
        return item;
      }
      return {
        type: "image",
        name: item.name,
        mimeType: item.mimeType ?? item.mime_type,
        size: item.size,
        redacted: true
      };
    })
  };
}

export function estimateTokensFromBytes(bytes: unknown) {
  const number = Number(bytes);
  if (!Number.isFinite(number) || number <= 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(number / DEFAULT_TOKEN_BYTES));
}

/**
 * @param {string} value
 */
function redactContextText(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[redacted]")
    .replace(/(^|[\s"'`])(--?(?:api-?key|token|secret|password|credential|authorization)(?:=|\s+))\S+/gi, "$1$2[redacted]")
    .replace(/\b([A-Za-z0-9_.-]*(?:api[-_]?key|token|secret|password|credential|authorization)[A-Za-z0-9_.-]*\s*(?:=|:|\bis\b)\s*)\S+/gi, "$1[redacted]")
    .replace(/([?&](?:api[-_]?key|token|secret|password|credential|authorization)=)[^&\s]+/gi, "$1[redacted]")
    .replace(/(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]");
}

/**
 * @param {string} value
 */
function normalizeWhitespace(value: string) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

/**
 * @param {unknown} value
 * @param {number} fallback
 */
function positiveInteger(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function positiveIntegerOrNull(value: unknown) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}
