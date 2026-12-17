import assert from "node:assert/strict";
import test from "node:test";
import { createInternalAgentRequest } from "../../src/agents/internal.ts";
import { applyModelContextBudget } from "../../src/config/context-budget.ts";
import { buildCompactedContextMessage, clearSessionContext, compactSessionContext, compactSessionContextWithModel, createContextWindow, estimatePromptPayload, estimateTokensFromBytes, summarizeContextWindow } from "../../src/core/context-window.ts";
import { compactInFlightToolMessages, DEFAULT_IN_FLIGHT_COMPACT_RATIO } from "../../src/core/inflight-compaction.ts";

test("context window compacts older messages into a bounded redacted summary", () => {
  const session = {
    config: {
      context: {
        maxMessages: 4,
        maxBytes: 4096,
        keepRecentMessages: 2,
        summaryBytes: 2048
      }
    },
    contextWindow: createContextWindow({
      context: {
        maxMessages: 4,
        maxBytes: 4096,
        keepRecentMessages: 2,
        summaryBytes: 2048
      }
    }),
    messages: [
      { role: "user", content: "token=super-secret path=C:\\private\\file.txt" },
      { role: "assistant", content: [{ type: "text", text: "noted" }] },
      { role: "user", content: "recent question" },
      { role: "assistant", content: [{ type: "text", text: "recent answer" }] },
      { role: "user", content: "new question" }
    ]
  };

  const result = compactSessionContext(session);
  const summary = summarizeContextWindow(session);
  const message = buildCompactedContextMessage(session);

  assert.equal(result.compacted, true);
  assert.equal(result.strategy, "local");
  assert.equal(session.messages.length, 3);
  assert.equal(summary.compacted, 1);
  assert.equal(summary.compactedMessages, 2);
  assert.match(message.content[0].text, /Ant Code compacted older conversation context/);
  assert.doesNotMatch(message.content[0].text, /super-secret/);
  assert.match(message.content[0].text, /token=\[redacted\]/);
  assert.match(message.content[0].text, /path=C:\\private\\file\.txt/);
});

test("local compaction protects instructions and linked evidence across repeated summaries", () => {
  const contextWindow = createContextWindow({ context: { summaryBytes: 2048 } });
  const session = { contextWindow, messages: [
    { role: "user", content: "检查".repeat(200) + " 保存原表格 token=sensitive" },
    { role: "tool", name: "read_file", content: "[tool evidence] evidenceId=11223344556677889900aabb item=2 " + "x".repeat(30000) },
    { role: "user", content: "复核数据" }
  ] };
  compactSessionContext(session, { force: true, keepRecentMessages: 1 });
  assert.match(contextWindow.summary, /保存原表格/);
  assert.doesNotMatch(contextWindow.summary, /sensitive|�/);
  session.messages.push({ role: "assistant", content: "很长的输出".repeat(1500) }, { role: "user", content: "继续" });
  compactSessionContext(session, { force: true, keepRecentMessages: 1 });
  assert.match(contextWindow.summary, /evidenceId=11223344556677889900aabb item=2/);
  assert.match(contextWindow.summary, /tool_result_read/);
  assert.ok(Buffer.byteLength(contextWindow.summary) <= contextWindow.summaryBytes);
});

test("compaction spends available space on the full transcript once and retains evidence without relying on the model", async () => {
  for (const maxBytes of [600000, 16000]) {
    const requests = [];
    const contextWindow = createContextWindow({ context: { maxBytes, summaryBytes: 2048 } });
    const session = { contextWindow, messages: [
      { role: "user", content: "RULE_FIRST " + "A".repeat(9500) + " RULE_FINAL" },
      { role: "tool", name: "read_file", content: "[tool evidence] evidenceId=11223344556677889900aabb item=0 " +
        "甲".repeat(47000) + " CENTER_MARK " + "乙".repeat(47000) + " TOOL_FINAL" },
      { role: "user", content: "continue" }
    ] };
    await compactSessionContextWithModel(session, { force: true, keepRecentMessages: 1, gateway: {
      configured: true, async sendChat(request) {
        requests.push(request);
        return { ok: true, data: { text: "提炼的结论" } };
      }
    } });
    const body = JSON.stringify(requests[0]);
    assert.ok(Buffer.byteLength(body) < maxBytes);
    assert.equal(body.split("RULE_FIRST").length, 2);
    assert.match(body, /RULE_FINAL/);
    if (maxBytes > 300000) assert.match(body, /CENTER_MARK/);
    assert.match(body, /TOOL_FINAL/);
    assert.doesNotMatch(body, /�/);
    assert.match(contextWindow.summary, /提炼的结论/);
    assert.match(contextWindow.summary, /evidenceId=11223344556677889900aabb item=0/);
  }
});

test("model compaction summarizes older messages through the configured gateway", async () => {
  const requests = [];
  const session = {
    id: "session-model-compact",
    config: {
      context: {
        maxMessages: 4,
        maxBytes: 4096,
        keepRecentMessages: 2,
        summaryBytes: 2048
      }
    },
    contextWindow: createContextWindow({
      context: {
        maxMessages: 4,
        maxBytes: 4096,
        keepRecentMessages: 2,
        summaryBytes: 2048
      }
    }),
    messages: [
      { role: "user", content: "早期目标 token=super-secret path=C:\\private\\paper.txt" },
      { role: "assistant", content: [{ type: "text", text: "早期结论" }] },
      { role: "user", content: "recent question" },
      { role: "assistant", content: [{ type: "text", text: "recent answer" }] },
      { role: "user", content: "new question" }
    ]
  };
  const gateway = {
    configured: true,
    async sendChat(request) {
      requests.push(request);
      return {
        ok: true,
        data: {
          model: "mock-summarizer",
          text: "模型摘要：保留早期目标和早期结论，继续处理 new question。token=leaked path=C:\\private\\paper.txt"
        }
      };
    }
  };

  const result = await compactSessionContextWithModel(session, {
    force: true,
    reason: "manual",
    gateway
  });

  assert.equal(result.compacted, true);
  assert.equal(result.strategy, "agent:compaction");
  assert.equal(result.internalAgent, "compaction");
  assert.equal(result.model, "mock-summarizer");
  assert.equal(session.messages.length, 3);
  assert.equal(session.contextWindow.lastStrategy, "agent:compaction");
  assert.equal(session.contextWindow.lastInternalAgent, "compaction");
  assert.match(session.contextWindow.summary, /模型摘要/);
  assert.doesNotMatch(session.contextWindow.summary, /super-secret|leaked/);
  assert.match(session.contextWindow.summary, /token=\[redacted\]/);
  assert.match(session.contextWindow.summary, /path=C:\\private\\paper\.txt/);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].tools.length, 0);
  assert.match(requests[0].messages[0].content[0].text, /context compactor/);
  assert.match(requests[0].messages[1].content, /Older messages to compact/);
  assert.match(requests[0].messages[1].content, /Conversation spine to preserve/);
  assert.match(requests[0].messages[1].content, /## Conversation spine/);
  assert.match(requests[0].messages[1].content, /Summarize large tool outputs/);
  assert.doesNotMatch(requests[0].messages[1].content, /super-secret/);
  assert.match(requests[0].messages[1].content, /path=C:\\private\\paper\.txt/);
});

test("internal compaction agent keeps full selected input by default", () => {
  const sentinel = "KEEP_FULL_COMPACTION_INPUT_SENTINEL";
  const input = `${"older context ".repeat(900)}${sentinel}`;

  const result = createInternalAgentRequest({
    profileName: "compaction",
    task: "Create a durable compacted conversation summary.",
    input
  });

  assert.equal(result.ok, true);
  const userPrompt = result.request.messages[1].content;
  assert.match(userPrompt, new RegExp(sentinel));
  assert.doesNotMatch(userPrompt, /\[internal input truncated\]/);
});

test("model compaction preserves summaries beyond the old 8KB ceiling", async () => {
  const longSection = "durable detail ".repeat(900);
  const summaryText = [
    "## Goal",
    "Preserve a long-running task handoff.",
    "## Conversation spine",
    longSection,
    "## Open questions and next steps",
    "LONG_SUMMARY_AFTER_8KB_SENTINEL"
  ].join("\n");
  const session = {
    id: "session-large-model-compact",
    config: {},
    contextWindow: createContextWindow(),
    messages: [
      { role: "user", content: "older request" },
      { role: "assistant", content: [{ type: "text", text: "older final reply" }] },
      { role: "user", content: "current request" }
    ]
  };
  const gateway = {
    configured: true,
    async sendChat() {
      return {
        ok: true,
        data: {
          model: "mock-summarizer",
          text: summaryText
        }
      };
    }
  };

  const result = await compactSessionContextWithModel(session, {
    force: true,
    reason: "manual",
    keepRecentMessages: 1,
    gateway
  });

  assert.equal(result.compacted, true);
  assert.ok(result.summaryBytes > 8192);
  assert.match(session.contextWindow.summary, /^## Goal/);
  assert.match(session.contextWindow.summary, /LONG_SUMMARY_AFTER_8KB_SENTINEL/);
  assert.doesNotMatch(session.contextWindow.summary, /\[earlier compacted context omitted\]/);
});

test("model compaction falls back to local compaction when the gateway is unavailable", async () => {
  const session = {
    config: {
      context: {
        maxMessages: 4,
        keepRecentMessages: 1,
        summaryBytes: 2048
      }
    },
    contextWindow: createContextWindow({
      context: {
        maxMessages: 4,
        keepRecentMessages: 1,
        summaryBytes: 2048
      }
    }),
    messages: [
      { role: "user", content: "first" },
      { role: "assistant", content: "second" }
    ]
  };

  const result = await compactSessionContextWithModel(session, {
    force: true,
    reason: "manual",
    gateway: { configured: false }
  });

  assert.equal(result.compacted, true);
  assert.equal(result.strategy, "local");
  assert.equal(result.fallbackReason, "gateway_not_configured");
  assert.equal(session.contextWindow.lastStrategy, "local");
  assert.equal(session.contextWindow.lastFallbackReason, "gateway_not_configured");
});

test("clearSessionContext removes compacted summary and recent messages", () => {
  const session = {
    config: {},
    contextWindow: createContextWindow(),
    messages: [
      { role: "user", content: "old" },
      { role: "assistant", content: [{ type: "text", text: "older" }] },
      { role: "user", content: "recent" }
    ]
  };

  compactSessionContext(session, { force: true, keepRecentMessages: 1 });
  assert.equal(buildCompactedContextMessage(session).role, "system");

  const summary = clearSessionContext(session);

  assert.equal(session.messages.length, 0);
  assert.equal(summary.hasSummary, false);
  assert.equal(buildCompactedContextMessage(session), null);
});

test("context summaries expose local token budget and configured model window", () => {
  const config = {
    modelAlias: "local-large",
    models: [
      {
        id: "local-large",
        contextTokens: 128000
      }
    ],
    context: {
      maxMessages: 20,
      maxBytes: 4000,
      maxTokens: 1000,
      keepRecentMessages: 4,
      summaryBytes: 1024
    }
  };
  const session = {
    config,
    contextWindow: createContextWindow(config),
    messages: [
      { role: "user", content: "hello" },
      { role: "assistant", content: [{ type: "text", text: "world" }] }
    ]
  };

  const summary = summarizeContextWindow(session);

  assert.equal(summary.maxTokens, 1000);
  assert.equal(summary.modelMaxTokens, 128000);
  assert.equal(summary.messageTokens, estimateTokensFromBytes(summary.messageBytes));
});

test("switching to a larger model raises the local context budget to the model window", () => {
  const local = {
    modelAlias: "small-model",
    models: [
      { id: "small-model", contextTokens: 256000 },
      { id: "large-model", contextTokens: 500000 }
    ],
    context: {
      maxTokens: 256000,
      maxBytes: 1024000,
      resumeMaxTokens: 256000,
      resumeMaxBytes: 1024000
    }
  };
  const next = {
    ...local,
    modelAlias: "large-model"
  };
  applyModelContextBudget(next, local, 500000);
  const window = createContextWindow(next);

  assert.equal(next.context.maxTokens, 500000);
  assert.equal(next.context.maxBytes, 2000000);
  assert.equal(window.modelMaxTokens, 500000);
  assert.equal(window.maxTokens, 500000);
});

test("model context windows cap larger local token and byte budgets", () => {
  const window = createContextWindow({
    modelAlias: "smaller-model",
    models: [{ id: "smaller-model", contextTokens: 128000 }],
    context: {
      maxTokens: 400000,
      maxBytes: 1600000
    }
  });

  assert.equal(window.modelMaxTokens, 128000);
  assert.equal(window.maxTokens, 128000);
  assert.equal(window.maxBytes, 512000);
});

test("prompt payload estimates do not treat image bytes as text tokens", () => {
  const prompt = {
    role: "user",
    content: [
      { type: "text", text: "see this screenshot" },
      { type: "image", name: "shot.png", mimeType: "image/png", size: 12, data: "aGVsbG8=" }
    ]
  };
  const tiny = estimatePromptPayload({ messages: [prompt] });
  const huge = estimatePromptPayload({
    messages: [{
      role: "user",
      content: [
        { type: "text", text: "see this screenshot" },
        { type: "image", name: "shot.png", mimeType: "image/png", size: 4000000, data: "A".repeat(4_000_000) }
      ]
    }]
  });

  assert.ok(tiny.tokens > 0);
  assert.ok(Math.abs(tiny.tokens - huge.tokens) < 20);
  assert.ok(huge.bytes < 2000);
});

test("prompt payload estimates include tools and tool results shown to the model", () => {
  const toolResultText = "file content\n".repeat(200);
  const estimate = estimatePromptPayload({
    gatewayProtocol: "lab-agent-gateway",
    messages: [
      { role: "system", content: [{ type: "text", text: "system prompt" }] },
      { role: "user", content: "read file" },
      { role: "tool", toolCallId: "read-1", name: "read_file", content: [{ type: "text", text: toolResultText }] }
    ],
    tools: [{ name: "read_file", description: "Read", inputSchema: { type: "object" } }],
    toolResults: [{ toolCallId: "read-1", name: "read_file", content: toolResultText }]
  });
  const session = {
    config: {},
    contextWindow: createContextWindow(),
    messages: [{ role: "user", content: "read file" }],
    lastPromptEstimate: { ...estimate, round: 2, source: "local-estimate" }
  };
  const summary = summarizeContextWindow(session);

  assert.ok(estimate.toolResultTokens > 0);
  assert.ok(estimate.tokens > summary.messageTokens);
  assert.equal(summary.promptTokens, estimate.tokens);
  assert.equal(summary.promptToolResultTokens, estimate.toolResultTokens);
});

test("OpenAI-compatible prompt estimates do not double-count represented tool results", () => {
  const toolResultText = "file content\n".repeat(200);
  const base = {
    gatewayProtocol: "lab-agent-gateway",
    messages: [
      { role: "system", content: [{ type: "text", text: "system prompt" }] },
      { role: "user", content: "read file" },
      { role: "assistant", content: [], toolCalls: [{ id: "read-1", name: "read_file", input: { path: "a.txt" } }] },
      { role: "tool", toolCallId: "read-1", name: "read_file", content: [{ type: "text", text: toolResultText }] }
    ],
    tools: [{ name: "read_file", description: "Read", inputSchema: { type: "object" } }],
    toolResults: [{ toolCallId: "read-1", name: "read_file", content: toolResultText }]
  };

  const labEstimate = estimatePromptPayload(base);
  const openAiEstimate = estimatePromptPayload({
    ...base,
    gatewayProtocol: "openai-chat"
  });

  assert.ok(labEstimate.toolResultTokens > 0);
  assert.equal(openAiEstimate.toolResultTokens, 0);
  assert.ok(openAiEstimate.tokens < labEstimate.tokens);
});

test("automatic compaction is token-budget driven by default", () => {
  const quietSession = {
    config: {},
    contextWindow: createContextWindow(),
    messages: Array.from({ length: 25 }, (_, index) => ({
      role: index % 2 === 0 ? "user" : "assistant",
      content: `small message ${index}`
    }))
  };

  const quietResult = compactSessionContext(quietSession);

  assert.equal(quietSession.contextWindow.maxTokens, 200000);
  assert.equal(quietResult.compacted, false);

  const tokenSession = {
    config: {
      context: {
        maxMessages: 100000,
        maxBytes: 800000,
        maxTokens: 10,
        keepRecentMessages: 1,
        summaryBytes: 1024
      }
    },
    contextWindow: createContextWindow({
      context: {
        maxMessages: 100000,
        maxBytes: 800000,
        maxTokens: 10,
        keepRecentMessages: 1,
        summaryBytes: 1024
      }
    }),
    messages: [
      { role: "user", content: "one two three four five six seven eight nine ten" },
      { role: "assistant", content: "answer" }
    ]
  };

  const tokenResult = compactSessionContext(tokenSession);

  assert.equal(tokenResult.compacted, true);
  assert.ok(tokenResult.beforeTokens >= 10);
  assert.equal(tokenSession.messages.length, 1);
});

test("compaction keeps recent user turns with a token budget instead of only message count", () => {
  const session = {
    config: {
      context: {
        maxMessages: 100000,
        maxBytes: 800000,
        maxTokens: 40,
        keepRecentMessages: 1,
        tailTurns: 2,
        preserveRecentTokens: 200,
        summaryBytes: 2048
      }
    },
    contextWindow: createContextWindow({
      context: {
        maxMessages: 100000,
        maxBytes: 800000,
        maxTokens: 40,
        keepRecentMessages: 1,
        tailTurns: 2,
        preserveRecentTokens: 200,
        summaryBytes: 2048
      }
    }),
    messages: [
      { role: "user", content: "old question" },
      { role: "assistant", content: "old answer" },
      { role: "user", content: "recent question one" },
      { role: "assistant", content: "recent answer one" },
      { role: "user", content: "recent question two" },
      { role: "assistant", content: "recent answer two" }
    ]
  };

  const result = compactSessionContext(session);

  assert.equal(result.compacted, true);
  assert.deepEqual(session.messages.map((message) => message.content), [
    "recent question one",
    "recent answer one",
    "recent question two",
    "recent answer two"
  ]);
  assert.match(session.contextWindow.summary, /old question/);
});

test("compaction token budget drops older in-turn tool rounds instead of keeping eight huge tools", () => {
  const tools = Array.from({ length: 12 }, (_, index) => ([
    { role: "assistant", content: [], toolCalls: [{ id: `t${index}`, name: "read_file", input: {} }] },
    { role: "tool", toolCallId: `t${index}`, name: "read_file", content: "tool-output-".repeat(400) }
  ])).flat();
  const session = {
    config: {
      context: {
        maxTokens: 500,
        keepRecentMessages: 8,
        tailTurns: 2,
        preserveRecentTokens: 120,
        summaryBytes: 2048
      }
    },
    contextWindow: createContextWindow({
      context: {
        maxTokens: 500,
        keepRecentMessages: 8,
        tailTurns: 2,
        preserveRecentTokens: 120,
        summaryBytes: 2048
      }
    }),
    messages: [
      { role: "user", content: "continue" },
      ...tools
    ]
  };

  const result = compactSessionContext(session, { force: true });
  const toolCount = session.messages.filter((message) => message.role === "tool").length;
  assert.equal(result.compacted, true);
  assert.ok(session.messages.length < 10);
  assert.ok(toolCount >= 1 && toolCount < 8);
  assert.equal(session.messages.some((message) => message.role === "tool"), true);
});

test("in-flight compaction summarizes older tool results before context limit", () => {
  const longContent = "source evidence ".repeat(400);
  const messages = [
    { role: "system", content: [{ type: "text", text: "system" }] },
    { role: "assistant", content: [], toolCalls: [{ id: "fetch-1", name: "web_fetch", input: {} }] },
    {
      role: "tool",
      toolCallId: "fetch-1",
      name: "web_fetch",
      content: [{
        type: "text",
        text: JSON.stringify({
          ok: true,
          result: {
            url: "https://example.com/a",
            status: 200,
            bytes: longContent.length,
            content: longContent
          }
        })
      }]
    },
    { role: "assistant", content: [], toolCalls: [{ id: "fetch-2", name: "web_fetch", input: {} }] },
    {
      role: "tool",
      toolCallId: "fetch-2",
      name: "web_fetch",
      content: [{
        type: "text",
        text: JSON.stringify({
          ok: true,
          result: {
            url: "https://example.com/b",
            status: 200,
            bytes: 5,
            content: "fresh"
          }
        })
      }]
    }
  ];

  const result = compactInFlightToolMessages(messages, {
    maxTokens: 100,
    triggerRatio: 0.1,
    keepRecentTools: 1,
    maxToolTextChars: 500
  });

  const olderTool = messages[2].content[0].text;
  const recentTool = messages[4].content[0].text;
  assert.equal(result.compacted, true);
  assert.equal(result.compactedTools, 1);
  assert.ok(result.afterTokens < result.beforeTokens);
  assert.match(olderTool, /\[compacted tool result\]/);
  assert.match(olderTool, /https:\/\/example.com\/a/);
  assert.ok(olderTool.length < longContent.length / 2);
  assert.match(recentTool, /fresh/);
});

test("in-flight compaction waits until the configured token window by default", () => {
  assert.equal(DEFAULT_IN_FLIGHT_COMPACT_RATIO, 1);
  const text = "tool-output-".repeat(400);
  const messages = [
    { role: "assistant", content: [], toolCalls: [{ id: "t1", name: "read_file", input: {} }] },
    { role: "tool", toolCallId: "t1", name: "read_file", content: [{ type: "text", text }] },
    { role: "assistant", content: [], toolCalls: [{ id: "t2", name: "read_file", input: {} }] },
    { role: "tool", toolCallId: "t2", name: "read_file", content: [{ type: "text", text: "recent" }] }
  ];
  const sample = compactInFlightToolMessages(structuredClone(messages), { maxTokens: 1_000_000, keepRecentTools: 1 });
  const tokens = sample.beforeTokens;
  const below = compactInFlightToolMessages(structuredClone(messages), { maxTokens: tokens + 50, keepRecentTools: 1 });
  const above = compactInFlightToolMessages(structuredClone(messages), { maxTokens: Math.max(1, tokens - 1), keepRecentTools: 1 });
  assert.equal(below.compacted, false);
  assert.equal(above.compacted, true);
});

test("in-flight compaction shrinks oversized recent tool results when still over budget", () => {
  const longContent = "glob match ".repeat(2000);
  const messages = Array.from({ length: 5 }, (_, index) => ([
    { role: "assistant", content: [], toolCalls: [{ id: `glob-${index}`, name: "glob", input: {} }] },
    {
      role: "tool",
      toolCallId: `glob-${index}`,
      name: "glob",
      content: [{
        type: "text",
        text: JSON.stringify({
          ok: true,
          result: {
            matches: Array.from({ length: 50 }, (unused, matchIndex) => `${longContent}-${index}-${matchIndex}`)
          }
        })
      }]
    }
  ])).flat();

  const result = compactInFlightToolMessages(messages, {
    maxTokens: 200,
    triggerRatio: 0.5,
    keepRecentTools: 4,
    maxToolTextChars: 400,
    oversizedRecentChars: 800
  });

  const compacted = messages.filter((message) => (
    message.role === "tool" && JSON.stringify(message.content).includes("[compacted tool result]")
  ));
  assert.equal(result.compacted, true);
  assert.ok(result.compactedTools >= 5);
  assert.equal(compacted.length, 5);
  assert.ok(result.afterTokens < result.beforeTokens);
  assert.ok(result.afterTokens < result.beforeTokens / 4);
});
