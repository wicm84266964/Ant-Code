import { borrowOperations } from "../computer/runtime.ts";
import { modelSupportsImages as canSeeScreen } from "./session-messages.ts";
import crypto from "node:crypto";
import { toolResultBudget } from "./tool-delivery.ts";
import { readToolEvidence } from "./tool-summary.ts";
import { toolActivityTranscriptMessage } from "./session-tools.ts";
import { toolLabel } from "../tools/labels.ts";
import { formatProjectMemory, workerDirective } from "../context/builder.ts";
import { loadConfig, type LabAgentConfig } from "../config/load-config.ts";
import {
  applyRuntimeModelSelection,
  currentRuntimeModelSelection,
  patchSessionModelSelectionMetadata,
  resolveSessionModelSelection
} from "../config-v2/runtime-selection.ts";
import { formatGatewayError, normalizeGatewayError } from "../model-gateway/errors.ts";
import { highestListedReasoningEffort, supportedEffortIdsFromRejection } from "../model-gateway/reasoning-capabilities.ts";
import { createLabModelGateway } from "../model-gateway/client.ts";
import { listConfiguredModels, listRoutingModels } from "../model-gateway/models.ts";
import { runHooks } from "../hooks/runner.ts";
import { mcpForOwner } from "../mcp/manager.ts";
import { createMcpRuntime } from "../mcp/runtime.ts";
import { appendThinkingPreview, limitThinkingPreview } from "../model-gateway/thinking-budget.ts";
import { createSessionStore } from "../storage/session-store.ts";
import { serializeToolResult } from "../tools/result.ts";
import { countLineChanges } from "../tools/diff.ts";
import { createToolRuntime } from "../tools/runtime.ts";
import { ESCALATE_TASK } from "../tools/definitions.ts";
import { createWorkflowState, formatWorkflowContext, summarizeWorkflow, syncWorkflowCompletionOnFinal, type WorkflowState } from "../tools/workflow-tools.ts";
import { getAgentProfile } from "../agents/profiles.ts";
import { resolveMaxParallelReadonlyAgentRuns } from "../agents/orchestration-config.ts";
import { appendDelegationReminderToExecution, createDelegationGuard } from "../agents/delegation-guard.ts";
import { createReviewGate } from "../agents/review-policy.ts";
import { createQuickSources, QUICK_EXCLUDED_TOOLS, QUICK_SYSTEM_PROMPT } from "./quick-turn.ts";
import {
  buildBatchedWakePrompt,
  hasPendingWakeHandoffs,
  markWakeHandoffsConsumed,
  takeWakeHandoffs,
  wakeHandoffDisplay
} from "../agents/wake-batch.ts";
import { buildCompactedContextMessage, compactSessionContextWithModel, createContextWindow, summarizeContextWindow } from "./context-window.ts";
import { buildGoalSystemPromptAppendix, normalizeSessionGoal, serializeSessionGoal, stripGoalStatusFromContent, stripGoalStatusMarkers } from "./goal.ts";
import { createAntEventNormalizer } from "./events.ts";
import { accumulateProviderUsage, normalizeProviderUsageAggregate, sanitizeProviderUsage, type ProviderUsageAggregate } from "./provider-usage.ts";
import { resolveMainToolRounds } from "./tool-rounds.ts";
import { diagnoseWorkspace } from "./workspace-diagnostics.ts";
import {
  DEFAULT_PROMPT_COMPACT_RATIO,
  OUTPUT_HEALTH_CHECK_ENABLED,
  OUTPUT_HEALTH_MAX_RETRIES,
  OUTPUT_HEALTH_RETRY_REQUIRED_REASONS,
  TRANSCRIPT_MEMORY_MESSAGES,
  DEFAULT_RESUME_CONTEXT_MESSAGES,
  DEFAULT_RESUME_CONTEXT_TOKENS,
  DEFAULT_RESUME_CONTEXT_BYTES
} from "./session-types.ts";
import type {
  CreateSessionOptions,
  SessionMessage,
  AgentSession,
  SessionEvent,
  TranscriptArchiveChunk,
  RestoredContextMessages,
  TranscriptArchiveState,
  TurnChangeTracker,
  RunSessionTurnOptions,
  SessionToolResult,
  SessionTurnMetadata
} from "./session-types.ts";
import {
  buildTurnMessages,
  prepareVisionAttachmentsForTurn,
  buildUserTurnMessage,
  persistableUserTurnMessage,
  savedAttachmentPaths,
  normalizeInputAttachments,
  attachmentMetadataList,
  liveModelMessages,
  mergePersistableImageSummaries
} from "./session-messages.ts";
import { ingestComposerDocuments } from "../tools/composer-documents.ts";
import {
  formatAssistantOutput,
  analyzeAssistantOutputHealth,
  assistantResponseText,
  finishIncompleteAssistantResponse,
  shouldRetryOutputHealth,
  buildOutputHealthRepairPrompt,
  gatewayThinkingBytes,
  toolRoundLimitMessage,
  mainToolRoundLimitReached,
  contextOverflowMessage,
  hasCurrentWorkerDirective,
  preparePromptBudgetForGateway,
  executeToolCalls
} from "./session-health.ts";
import {
  createToolImageInput,
  createVisualEvidenceStore,
  distillLiveImageBlocks,
  registerVisualEvidence
} from "./visual-evidence.ts";
import {
  createTurnChangeTracker,
  createTurnMetadata,
  recordGatewayRoundRequest,
  recordGatewayRoundResponse,
  recordGatewayRoundError,
  recordOutputHealth,
  recordSessionProviderUsage
} from "./session-tools.ts";
import {
  appendSessionMessages,
  appendTranscriptMessages,
  appendModelContextArchiveMessages,
  persistableContextMessages,
  persistSessionMetadata
} from "./session-persist.ts";
import {
  finishInterruptedTurn,
  abortSignalReason,
  createInterruptedDraftCapture,
  captureInterruptedDraftEvent,
  appendFailedGatewayDraft,
  summarizeToolCalls,
  summarizeToolCallRequests,
  withAntEventOptions,
  emitEvent,
  emitGatewayStreamEvent,
  createThinkingCapture,
  captureThinkingEvent,
  thinkingForRound
} from "./session-resume.ts";


export async function runSessionTurn(session: AgentSession, options: RunSessionTurnOptions) {
  const previousChanges = new Set(session.workflow.changes);
  let quickMode = options.quickMode === true && !session.goal?.enabled;
  let workerMode = options.workerMode;
  const workSummary = options.projectWorkSummary;
  if (workSummary && (workerMode || !quickMode) && !session.context.system.includes(workSummary)) session.context.system.push(workSummary);
  // Quick compaction stays local. Pass exactly the same system text as full mode.
  let systemText = quickMode ? workerMode ? session.context.system.join("\n").trim() : [
    QUICK_SYSTEM_PROMPT,
    `Client surface: ${session.clientSurface}. Network mode: ${session.networkMode}. Sensitivity: ${session.sensitivity}.`,
    session.workspaceDiagnostic?.warning,
    "Follow project rules. Local memory has lower priority. Use only the tools available in this turn.",
    ...formatProjectMemory(session.cwd, session.context.memory),
    workSummary
  ].filter(Boolean).join("\n") : undefined;
  const quickSources = quickMode ? createQuickSources() : undefined;
  const tools = quickMode && !workerMode
    ? session.context.tools.filter(tool => !QUICK_EXCLUDED_TOOLS.has(tool.name)) : session.context.tools;
  const canUpgrade = () => workerMode === "solo" && options.prepareUpgrade !== undefined && (quickMode || !options.forbidDelegation);
  function enabled(name: string) {
    if (name === ESCALATE_TASK.name) return canUpgrade();
    if (quickMode) return !QUICK_EXCLUDED_TOOLS.has(name);
    return workerMode !== "solo" || name !== "agent_run";
  }
  function currentDirective(): SessionMessage | undefined {
    if (!workerMode) return;
    const disabled = tools.map(tool => tool.name).filter(name => !enabled(name));
    return { role: "user", workerDirective: true,
      content: workerDirective(session, quickMode ? "quick" : workerMode, disabled, !!options.forbidDelegation) };
  }
  let directive = currentDirective();
  const displayPrompt = typeof options.displayPrompt === "string" ? options.displayPrompt : options.prompt;
  const ingested = await ingestComposerDocuments({
    cwd: session.cwd,
    attachments: options.attachments,
    existingImageCount: normalizeInputAttachments(options.attachments).length
  });
  const imagePaths = savedAttachmentPaths(options.attachments?.filter(item => item.type === "image"));
  const attachmentContext = [ingested.promptAppendix, imagePaths].filter(Boolean).join("\n\n");
  const modelPrompt = [options.prompt, attachmentContext].filter((part) => String(part ?? "").trim()).join("\n\n");
  const attachments = [
    ...normalizeInputAttachments(options.attachments),
    ...ingested.visionImages
  ].slice(0, 6);
  const thinkingCapture = createThinkingCapture();
  const interruptedDraft = createInterruptedDraftCapture();
  const visibleProcess = createVisibleProcessCapture();
  const eventOptions = withAntEventOptions(session, {
    ...options,
    onEvent: async (event: SessionEvent) => {
      if (quickSources?.hasSources && (event.type === "assistant_delta" || event.type === "assistant_text_delta")) return;
      captureThinkingEvent(thinkingCapture, event);
      captureInterruptedDraftEvent(interruptedDraft, event);
      captureVisibleProcessEvent(visibleProcess, event);
      if (options.onEvent) {
        await options.onEvent(event);
      }
    }
  });

  await emitEvent(eventOptions, {
    type: "turn_start",
    sessionId: session.id,
    turnIndex: session.turnCount + 1,
    promptBytes: Buffer.byteLength(options.prompt, "utf8"),
    attachmentCount: attachments.length,
    attachments: attachmentMetadataList(attachments)
  });
  await runHooks({
    config: session.config,
    cwd: session.cwd,
    env: options.env,
    hooksTrusted: options.hooksTrusted,
    event: "user.prompt",
    sessionId: session.id,
    payload: {
      sessionId: session.id,
      turnIndex: session.turnCount + 1,
      promptBytes: Buffer.byteLength(options.prompt, "utf8"),
      promptPreview: displayPrompt,
      attachmentCount: attachments.length,
      attachments: attachmentMetadataList(attachments)
    }
  });

  const gateway = createLabModelGateway(session.config);
  const mcpOptions = {
    cwd: session.cwd,
    config: session.config,
    policy: {
      networkMode: session.config.networkMode,
      allowedHosts: session.config.allowedHosts,
      readonly: session.readonly,
      fullAccess: session.fullAccess,
      approvals: {
        workspaceWrites: session.allowWrite,
        workspaceCommands: session.allowCommand
      }
    },
    approve: options.approvalCallback
  };
  const mcpRuntime = options.mcpOwner ? mcpForOwner(options.mcpOwner).acquire(session.id, mcpOptions)
    : createMcpRuntime(mcpOptions);
  session.visualEvidence ??= createVisualEvidenceStore();
  const toolImages = createToolImageInput();
  const controls = borrowOperations(options.mcpOwner, session.id, mcpOptions);
  let upgrade: ReturnType<NonNullable<RunSessionTurnOptions["prepareUpgrade"]>> | undefined;
  let singleCall = false;
  const makeRuntime = () => createToolRuntime({
    cwd: session.cwd,
    config: session.config,
    env: options.env,
    signal: options.signal,
    independentWorker: workerMode === "solo",
    prepareUpgrade: canUpgrade() ? input => {
      if (!singleCall) throw new Error("升级请求需单独调用。");
      upgrade = options.prepareUpgrade!(input);
    } : undefined,
    allowedToolNames: quickMode || workerMode ? new Set(tools.map(tool => tool.name).filter(enabled)) : undefined,
    mcpRuntime,
    workflowState: session.workflow,
    visualEvidence: session.visualEvidence,
    onToolImage: toolImages.add,
    imageCapable: canSeeScreen(session.config, session.model),
    operations: controls.ops,
    controlDirectory: options.controlDirectory,
    onComputerEvent: event => { void emitEvent(eventOptions, event); },
    readToolEvidence: (input) => readToolEvidence(session, input, options.env),
    approve: options.approvalCallback,
    askUser: options.userInputCallback,
    projectWorkSummary: workSummary,
    parentSessionId: session.id,
    backgroundParentSessionId: session.id,
    hooksTrusted: options.hooksTrusted,
    collectBackgroundResults: workerMode === "collaborate" || options.collectBackgroundResults,
    onBackgroundAgentEvent: (event: Record<string, unknown>) => emitEvent(eventOptions, event),
    onBackgroundTerminalEvent: (event: Record<string, unknown>) => emitEvent(eventOptions, event),
    policy: {
      networkMode: session.config.networkMode,
      allowedHosts: session.config.allowedHosts,
      readonly: session.readonly,
      fullAccess: session.fullAccess,
      approvals: {
        workspaceWrites: session.allowWrite,
        workspaceCommands: session.allowCommand
      }
    }
  });
  let toolRuntime = makeRuntime();
  const delegationGuard = quickMode || workerMode ? undefined : createDelegationGuard({
    config: session.config,
    cwd: session.cwd,
    sessionId: session.id,
    prompt: options.prompt
  });
  const makeReviewGate = () => quickMode ? undefined : createReviewGate({
    independent: workerMode === "solo",
    config: session.config,
    prompt: options.prompt
  });
  let reviewGate = makeReviewGate();
  session.turnCount += 1;
  const metadata = createTurnMetadata(session, displayPrompt);
  const sessionStore = createSessionStore({
    cwd: session.cwd,
    transcript: session.config.transcript,
    env: options.env ?? process.env
  });
  sessionStore.assertReady();
  let finalOutput = "";
  let outputHealthRetries = 0;
  let reasoningEffortRetried = false;
  const finishTurnInterrupted = (input: Parameters<typeof finishInterruptedTurn>[0]) => finishInterruptedTurn({
    ...input,
    prompt: "",
    displayPrompt: ""
  });

  try {
  const historyBeforeTurn = session.messages.slice();
  // Persist control data only in the model history. The displayed transcript
  // and the user's original prompt remain unchanged on follow-up and restart.
  if (directive && !hasCurrentWorkerDirective(historyBeforeTurn, directive)) {
    historyBeforeTurn.push(directive);
    session.messages.push(directive);
    appendModelContextArchiveMessages(session, [directive]);
  }
  const archivedUser = persistableUserTurnMessage(options.prompt, options.attachments ?? attachments);
  if (attachmentContext) archivedUser.attachmentContext = attachmentContext;
  session.messages.push(...persistableContextMessages([archivedUser]));
  appendModelContextArchiveMessages(session, [archivedUser]);
  appendTranscriptMessages(session, [persistableUserTurnMessage(displayPrompt, options.attachments ?? attachments)]);
  const saveOptions = { ...options, userMessageRecorded: true };
  await persistSessionMetadata(sessionStore, metadata, "", "running", session, saveOptions);
  options.onUserMessageCheckpointed?.();

  if (options.signal?.aborted) {
      return finishTurnInterrupted({
        session,
        sessionStore,
        metadata,
        eventOptions,
        prompt: options.prompt,
        displayPrompt,
        env: options.env,
        hooksTrusted: options.hooksTrusted,
        draft: interruptedDraft,
        reason: abortSignalReason(options.signal)
      });
  }

  if (!gateway.configured) {
    finalOutput = [
      "Print mode is scaffolded.",
      "Set LAB_MODEL_GATEWAY_URL to enable model turns through the lab gateway.",
      `Received prompt bytes: ${Buffer.byteLength(options.prompt, "utf8")}`
    ].join("\n");
    await emitEvent(eventOptions, {
      type: "gateway_not_configured",
      outputBytes: Buffer.byteLength(finalOutput, "utf8")
    });
    await persistSessionMetadata(sessionStore, metadata, finalOutput, "gateway_not_configured", session, saveOptions);
    await emitEvent(eventOptions, {
      type: "turn_complete",
      status: "gateway_not_configured",
      outputBytes: Buffer.byteLength(finalOutput, "utf8")
    });
    return {
      session,
      output: finalOutput
    };
  }

  const visionPreparation = await prepareVisionAttachmentsForTurn({
    session,
    prompt: options.prompt,
    attachments,
    gateway,
    allowVisionFallback: !quickMode,
    pdfDocuments: ingested.pdfDocuments,
    signal: options.signal,
    eventOptions,
    metadata
  });
  if (!visionPreparation.ok) {
    finalOutput = String(visionPreparation.output ?? "");
    await persistSessionMetadata(sessionStore, metadata, finalOutput, String(visionPreparation.status ?? "vision_error"), session, saveOptions);
    await emitEvent(eventOptions, {
      type: "turn_complete",
      status: visionPreparation.status,
      outputBytes: Buffer.byteLength(finalOutput, "utf8")
    });
    return { session, output: finalOutput };
  }

  for (const attachment of normalizeInputAttachments(attachments)) {
    registerVisualEvidence(session.visualEvidence, {
      source: "user",
      name: attachment.name,
      mimeType: attachment.mimeType,
      data: attachment.data,
      bytes: attachment.size
    });
  }

  const userMessage = buildUserTurnMessage(modelPrompt, quickMode ? undefined : session.workflow, visionPreparation.attachments, visionPreparation.analysisText);
  let messages: SessionMessage[] = buildTurnMessages(session, userMessage, historyBeforeTurn, systemText);
  const currentUser = messages.at(-1);
  const contextForPersistence = (history: SessionMessage[]) => liveModelMessages(history).map((message) => (
    message === currentUser ? mergePersistableImageSummaries([message], [archivedUser])[0] : message
  ));
  let toolResults: SessionToolResult[] = [];
  let toolImageMessage: SessionMessage | undefined;
  const turnMessages: SessionMessage[] = [];
  const transcriptTurnMessages: SessionMessage[] = [];
  const maxToolRounds = resolveMainToolRounds(session.config);
  const turnChangeTracker = createTurnChangeTracker();

  for (let round = 0; ; round += 1) {
    if (options.signal?.aborted) {
      return finishTurnInterrupted({
        session,
        sessionStore,
        metadata,
        eventOptions,
        prompt: options.prompt,
        displayPrompt,
        env: options.env,
        hooksTrusted: options.hooksTrusted,
        draft: interruptedDraft,
        reason: abortSignalReason(options.signal)
      });
    }
    if (!quickMode) await injectPendingWakeHandoffs(session, messages, turnMessages, transcriptTurnMessages, eventOptions);
    if (round > 0) {
      messages = distillLiveImageBlocks(messages, session.visualEvidence);
    }
    // Keep the image out of history and retain it across a rejected reasoning-effort retry.
    toolImageMessage ??= toolImages.take();
    const budgetPreparation = await preparePromptBudgetForGateway({
      session,
      prompt: modelPrompt,
      messages,
      toolResults,
      round,
      gateway,
      tools,
      systemText,
      directive,
      signal: options.signal,
      env: options.env,
      hooksTrusted: options.hooksTrusted,
      eventOptions,
      attachments: round === 0 ? visionPreparation.attachments : [],
      visionAnalysisText: visionPreparation.analysisText,
      toolImageMessage
    });
    messages = budgetPreparation.messages;
    if (budgetPreparation.blocked) {
      session.messages = persistableContextMessages(contextForPersistence(messages));
      finalOutput = contextOverflowMessage(budgetPreparation.estimate, session.contextWindow);
      await persistSessionMetadata(sessionStore, metadata, finalOutput, "context_overflow", session, saveOptions);
      await emitEvent(eventOptions, {
        type: "turn_complete",
        status: "context_overflow",
        outputBytes: Buffer.byteLength(finalOutput, "utf8")
      });
      return { session, output: finalOutput };
    }

    const requestMessages = toolImageMessage ? [...messages, toolImageMessage] : messages;
    const promptEstimate = budgetPreparation.estimate;
    session.lastPromptEstimate = {
      ...promptEstimate,
      round: round + 1,
      source: "local-estimate"
    };
    recordGatewayRoundRequest(metadata, {
      round: round + 1,
      messageCount: requestMessages.length,
      toolResultCount: toolResults.length,
      toolSchemaCount: tools.length,
      promptEstimate
    });
    await emitEvent(eventOptions, {
      type: "gateway_request_start",
      round: round + 1,
      messageCount: requestMessages.length,
      toolResultCount: toolResults.length,
      toolSchemaCount: tools.length,
      promptBytesEstimate: promptEstimate.bytes,
      promptTokensEstimate: promptEstimate.tokens,
      promptMessageTokensEstimate: promptEstimate.messageTokens,
      promptToolSchemaTokensEstimate: promptEstimate.toolSchemaTokens,
      promptToolResultTokensEstimate: promptEstimate.toolResultTokens
    });
    const response = await gateway.sendChat({
      messages: requestMessages,
      tools,
      toolResults,
      sessionId: session.id,
      sessionAffinity: session.gatewaySessionAffinity,
      stream: session.mode === "interactive" || options.stream === true,
      signal: options.signal,
      onEvent: (event: Record<string, unknown>) => emitGatewayStreamEvent(eventOptions, event, round + 1)
    });

    if (options.signal?.aborted) {
      return finishTurnInterrupted({
        session,
        sessionStore,
        metadata,
        eventOptions,
        prompt: options.prompt,
        displayPrompt,
        env: options.env,
        hooksTrusted: options.hooksTrusted,
        draft: interruptedDraft,
        reason: abortSignalReason(options.signal)
      });
    }

    if (!response.ok) {
      const requestedEffort = String(session.config.reasoningEffort ?? "").trim().toLowerCase();
      const supportedEfforts = supportedEffortIdsFromRejection(response.error);
      const fallbackEffort = !reasoningEffortRetried
        ? highestListedReasoningEffort(supportedEfforts, requestedEffort)
        : "";
      if (fallbackEffort && requestedEffort && !supportedEfforts.includes(requestedEffort)) {
        reasoningEffortRetried = true;
        session.config.reasoningEffort = fallbackEffort;
        await emitEvent(eventOptions, {
          type: "gateway_retry",
          round: round + 1,
          stage: "reasoning_effort",
          message: `思考档位 ${requestedEffort} 不被这条路线接受，已改用 ${fallbackEffort}`
        });
        continue;
      }
      metadata.gatewayErrors.push(response.error?.code ?? "GATEWAY_ERROR");
      recordGatewayRoundError(metadata, {
        round: round + 1,
        error: response.error
      });
      finalOutput = formatGatewayError(response.error ?? {
        code: "GATEWAY_ERROR",
        message: "request failed"
      });
      const failedDraft = appendFailedGatewayDraft({
        session,
        metadata,
        prompt: "",
        displayPrompt: "",
        draft: interruptedDraft,
        reason: `gateway_error:${response.error?.code ?? "GATEWAY_ERROR"}`
      });
      if (failedDraft) {
        await emitEvent(eventOptions, {
          type: "assistant_interrupted_draft",
          reason: failedDraft.reason,
          text: failedDraft.text,
          outputBytes: failedDraft.bytes,
          thinking: failedDraft.thinking,
          thinkingBytes: failedDraft.thinkingBytes
        });
      }
      await emitEvent(eventOptions, {
        type: "gateway_error",
        error: response.error,
        draftText: failedDraft?.text ?? "",
        draftBytes: failedDraft?.bytes ?? 0,
        draftThinkingBytes: failedDraft?.thinkingBytes ?? 0,
        outputBytes: Buffer.byteLength(finalOutput, "utf8")
      });
      await persistSessionMetadata(sessionStore, metadata, finalOutput, "gateway_error", session, saveOptions);
      await emitEvent(eventOptions, {
        type: "turn_complete",
        status: "gateway_error",
        outputBytes: Buffer.byteLength(finalOutput, "utf8")
      });
      return { session, output: finalOutput };
    }

    toolImageMessage = undefined;
    const providerUsage = recordSessionProviderUsage(session, response.data.usage, {
      round: round + 1,
      model: response.data.model ?? session.model
    });

    await emitEvent(eventOptions, {
      type: "gateway_response",
      round: round + 1,
      messageId: response.data.id,
      model: response.data.model,
      textBytes: Buffer.byteLength(response.data.text ?? "", "utf8"),
      thinkingBytes: gatewayThinkingBytes(response.data),
      toolCallCount: response.data.toolCalls.length,
      usage: response.data.usage ?? null,
      usageTotals: providerUsage ?? session.usage ?? null,
      stopReason: response.data.stopReason
    });
    recordGatewayRoundResponse(metadata, {
      round: round + 1,
      response: response.data
    });

    if (options.signal?.aborted) {
      return finishTurnInterrupted({
        session,
        sessionStore,
        metadata,
        eventOptions,
        prompt: options.prompt,
        displayPrompt,
        env: options.env,
        hooksTrusted: options.hooksTrusted,
        draft: interruptedDraft,
        reason: abortSignalReason(options.signal)
      });
    }

    if (response.data.toolCalls.length === 0) {
      if (!quickMode && hasPendingWakeHandoffs(session.id)) {
        continue;
      }
      const reviewReminder = reviewGate?.beforeFinal();
      if (reviewReminder) {
        const reminderMessage = {
          role: "user",
          content: reviewReminder.text
        };
        messages.push(reminderMessage);
        turnMessages.push(reminderMessage);
        await emitEvent(eventOptions, {
          type: "review_gate",
          level: reviewReminder.level,
          reasons: reviewReminder.reasons,
          text: reviewReminder.text
        });
        await runHooks({
          config: session.config,
          cwd: session.cwd,
          env: options.env,
          hooksTrusted: options.hooksTrusted,
          event: "review.gate",
          sessionId: session.id,
          payload: {
            level: reviewReminder.level,
            reasons: reviewReminder.reasons
          }
        });
        continue;
      }
      metadata.rounds = round + 1;
      finalOutput = formatAssistantOutput(response.data);
      const thinking = thinkingForRound(thinkingCapture, round + 1, response.data);
      const outputHealth = analyzeAssistantOutputHealth(response.data, finalOutput, thinking, {
        toolNames: tools.map(tool => tool.name).filter(enabled)
      });
      if ((!quickMode && OUTPUT_HEALTH_CHECK_ENABLED) || outputHealth.mustRetry) {
        const retryOutput = !quickMode && !outputHealth.ok && shouldRetryOutputHealth(outputHealth, outputHealthRetries);
        recordOutputHealth(metadata, {
          round: round + 1,
          ...outputHealth,
          retry: retryOutput
        });
        if (retryOutput) {
          outputHealthRetries += 1;
          if (outputHealth.reasons.includes("promised_tool_without_call")) {
            rotateGatewaySessionAffinity(session);
            await emitEvent(eventOptions, {
              type: "output_health_retry",
              round: round + 1,
              reasons: outputHealth.reasons,
              stopReason: response.data.stopReason ?? null,
              textBytes: Buffer.byteLength(finalOutput, "utf8"),
              thinkingBytes: thinking?.bytes ?? gatewayThinkingBytes(response.data),
              retry: outputHealthRetries,
              gatewaySessionAffinity: session.gatewaySessionAffinity
            });
            continue;
          }
          const retryAssistantMessage: SessionMessage = {
            role: "assistant",
            content: response.data.content.length > 0
              ? response.data.content
              : []
          };
          if (thinking) {
            retryAssistantMessage.thinking = thinking;
          }
          const retryPromptMessage = {
            role: "user",
            content: buildOutputHealthRepairPrompt(
              outputHealth,
              outputHealth.reasons.includes("missing_terminal_signal")
                ? assistantResponseText(
                  /** @type {{ data: import("../model-gateway/protocol.ts").NormalizedGatewayResponse }} */ (response).data
                )
                : finalOutput
            )
          };
          messages.push(retryAssistantMessage);
          messages.push(retryPromptMessage);
          turnMessages.push(retryAssistantMessage, retryPromptMessage);
          await emitEvent(eventOptions, {
            type: "output_health_retry",
            round: round + 1,
            reasons: outputHealth.reasons,
            stopReason: response.data.stopReason ?? null,
            textBytes: Buffer.byteLength(finalOutput, "utf8"),
            thinkingBytes: thinking?.bytes ?? gatewayThinkingBytes(response.data),
            retry: outputHealthRetries
          });
          continue;
        }
        if (!outputHealth.ok && outputHealth.mustRetry) {
          return finishIncompleteAssistantResponse({
            session,
            sessionStore,
            metadata,
            eventOptions,
            round: round + 1,
            outputHealth,
            options: saveOptions
          });
        }
      }
      if (!quickMode && !session.goal?.enabled) {
        const workflowSync = syncWorkflowCompletionOnFinal(session.workflow, finalOutput);
        if (workflowSync.changed) {
          await emitEvent(eventOptions, {
            type: "workflow_updated",
            reason: "assistant_final_sync",
            todosCompleted: workflowSync.todosCompleted,
            planStepsCompleted: workflowSync.planStepsCompleted
          });
        }
      }
      const cited = quickSources?.render(finalOutput);
      const citedOutput = cited?.text || finalOutput;
      const assistantData = citedOutput !== finalOutput
        ? { ...response.data, text: citedOutput, content: [{ type: "text" as const, text: citedOutput }] }
        : response.data;
      finalOutput = citedOutput;
      const turnCreatedFiles = [...new Set(session.workflow.changes
        .filter((change) => change.created && !previousChanges.has(change))
        .map((change) => change.path))];
      const compaction = await appendSessionMessages(session, assistantData, finalOutput, {
        gateway: quickMode ? undefined : gateway,
        signal: options.signal,
        env: options.env,
        hooksTrusted: options.hooksTrusted,
        eventOptions,
        thinking,
        thinkingProcess: interruptedDraft.text,
        processItems: visibleProcessItemsForTranscript(visibleProcess),
        sourceAppendix: cited?.sourceAppendix,
        turnCreatedFiles,
        turnMessages,
        transcriptMessages: transcriptTurnMessages,
        modelContextMessages: contextForPersistence(messages)
      });
      await emitEvent(eventOptions, {
        type: "assistant_final",
        text: finalOutput,
        ...(cited?.sourceAppendix ? { sourceAppendix: cited.sourceAppendix } : {}),
        outputBytes: Buffer.byteLength(finalOutput, "utf8")
      });
      if (compaction.compacted) {
        await emitEvent(eventOptions, {
          type: "context_compacted",
          beforeMessages: compaction.beforeMessages,
          afterMessages: compaction.afterMessages,
          beforeTokens: compaction.beforeTokens,
          afterTokens: compaction.afterTokens,
          summaryBytes: compaction.summaryBytes,
          strategy: compaction.strategy,
          internalAgent: compaction.internalAgent ?? null,
          fallbackReason: compaction.fallbackReason ?? null,
          reason: compaction.reason ?? "automatic"
        });
      }
      await persistSessionMetadata(sessionStore, metadata, finalOutput, "completed", session, options);
      await emitEvent(eventOptions, {
        type: "turn_complete",
        status: "completed",
        outputBytes: Buffer.byteLength(finalOutput, "utf8")
      });
      return { session, output: finalOutput };
    }

    if (mainToolRoundLimitReached(maxToolRounds, round)) {
      finalOutput = toolRoundLimitMessage(maxToolRounds, response.data.toolCalls);
      await emitEvent(eventOptions, {
        type: "tool_limit",
        toolCallCount: response.data.toolCalls.length,
        maxToolRounds,
        outputBytes: Buffer.byteLength(finalOutput, "utf8")
      });
      await persistSessionMetadata(sessionStore, metadata, finalOutput, "tool_limit", session, saveOptions);
      await emitEvent(eventOptions, {
        type: "turn_complete",
        status: "tool_limit",
        outputBytes: Buffer.byteLength(finalOutput, "utf8")
      });
      return {
        session,
        output: finalOutput
      };
    }

    const assistantToolMessage = {
      role: "assistant",
      content: response.data.content,
      toolCalls: response.data.toolCalls,
      thinking: thinkingForRound(thinkingCapture, round + 1, response.data),
      ...(Array.isArray(response.data.responseItems) && response.data.responseItems.length > 0
        ? { responseItems: response.data.responseItems }
        : {})
    };
    messages.push(assistantToolMessage);

    await emitEvent(eventOptions, {
      type: "tool_calls_requested",
      round: round + 1,
      toolCalls: summarizeToolCallRequests(response.data.toolCalls)
    });

    const configuredToolLimit = (session.config.context as { maxToolResultBytes?: number } | undefined)?.maxToolResultBytes;
    const assistantBytes = Buffer.byteLength(JSON.stringify(assistantToolMessage));
    const maxBytes = toolResultBudget(session.contextWindow, {
      bytes: promptEstimate.bytes + assistantBytes, tokens: promptEstimate.tokens + Math.ceil(assistantBytes / 4)
    }, response.data.toolCalls.length, configuredToolLimit);
    let checkpointedResponseBatches = 0;
    singleCall = response.data.toolCalls.length === 1;
    toolResults = await executeToolCalls(response.data.toolCalls, toolRuntime, {
      ...eventOptions,
      delivery: { session, env: options.env, maxBytes, canRead: tools.some(tool => tool.name === "tool_result_read") },
      delegationGuard,
      reviewGate,
      quickSources,
      turnChangeTracker,
      onBatchComplete: async (completedCalls, completedResults) => {
        const firstBatch = checkpointedResponseBatches++ === 0;
        const completedIds = new Set(completedCalls.map(call => call.id));
        const checkpointAssistant = {
          ...assistantToolMessage,
          content: firstBatch ? assistantToolMessage.content : [],
          thinking: firstBatch ? assistantToolMessage.thinking : undefined,
          toolCalls: completedCalls,
          ...(assistantToolMessage.responseItems ? {
            responseItems: assistantToolMessage.responseItems.filter(item => (
              ["function_call","computer_call"].includes(String(item.type)) ? completedIds.has(String(item.call_id ?? "")) : firstBatch
            ))
          } : {})
        };
        const completedMessages = completedResults.map(result => ({
          role: "tool", toolCallId: result.toolCallId, name: result.name,
          content: [{ type: "text", text: result.content }]
        }));
        const modelCheckpoint = [...turnMessages, checkpointAssistant, ...completedMessages];
        session.messages.push(...persistableContextMessages(modelCheckpoint));
        appendModelContextArchiveMessages(session, modelCheckpoint);
        appendTranscriptMessages(session, [
          ...transcriptTurnMessages,
          ...completedResults.flatMap((result, index) => [completedMessages[index], toolActivityTranscriptMessage(result)])
        ]);
        metadata.toolCalls.push(...summarizeToolCalls(completedCalls, completedResults));
        turnMessages.length = 0;
        transcriptTurnMessages.length = 0;
        // Await durable storage before admitting the next tool or model request.
        await persistSessionMetadata(sessionStore, metadata, "", "running", session, options);
      }
    });
    if (options.signal?.aborted) {
      return finishTurnInterrupted({
        session,
        sessionStore,
        metadata,
        eventOptions,
        prompt: options.prompt,
        displayPrompt,
        env: options.env,
        hooksTrusted: options.hooksTrusted,
        draft: interruptedDraft,
        reason: abortSignalReason(options.signal)
      });
    }
    for (const result of toolResults) {
      const toolMessage = {
        role: "tool",
        toolCallId: result.toolCallId,
        name: result.name,
        content: [{ type: "text", text: result.content }]
      };
      messages.push(toolMessage);
    }
    if (upgrade) {
      // Keep the checkpointed call and its result adjacent. Never rewrite the
      // prefix or restart a turn just to change the execution policy.
      workerMode = await upgrade();
      upgrade = undefined;
      quickMode = false;
      systemText = undefined;
      toolRuntime = makeRuntime();
      reviewGate = makeReviewGate();
      directive = currentDirective();
      if (directive) {
        messages.push(directive);
        turnMessages.push(directive);
      }
    }
  }

  finalOutput = "Tool call loop ended unexpectedly.";
  await emitEvent(eventOptions, {
    type: "turn_unexpected_end",
    outputBytes: Buffer.byteLength(finalOutput, "utf8")
  });
  await persistSessionMetadata(sessionStore, metadata, finalOutput, "unexpected_loop_end", session, saveOptions);
  await emitEvent(eventOptions, {
    type: "turn_complete",
    status: "unexpected_loop_end",
    outputBytes: Buffer.byteLength(finalOutput, "utf8")
  });
  return { session, output: finalOutput };
  } finally {
    controls.release();
    mcpRuntime.close();
  }
}

async function injectPendingWakeHandoffs(
  session: AgentSession,
  messages: SessionMessage[],
  turnMessages: SessionMessage[],
  transcriptTurnMessages: SessionMessage[],
  eventOptions: Parameters<typeof emitEvent>[0]
) {
  if (!hasPendingWakeHandoffs(session.id)) {
    return false;
  }
  const handoffs = takeWakeHandoffs(session.id);
  const prompt = buildBatchedWakePrompt(handoffs, session.config.agents?.backgroundWakeup?.maxWakeSummaryBytes);
  if (!prompt) {
    return false;
  }
  const modelMessage: SessionMessage = { role: "user", content: prompt };
  messages.push(modelMessage);
  turnMessages.push(modelMessage);
  transcriptTurnMessages.push(persistableUserTurnMessage(wakeHandoffDisplay(handoffs)));
  session.messages = [...session.messages, modelMessage];
  await emitEvent(eventOptions, {
    type: "subagent_handoff_injected",
    groupIds: handoffs.map((item) => item.groupId),
    handoffCount: handoffs.length,
    promptBytes: Buffer.byteLength(prompt, "utf8")
  });
  await markWakeHandoffsConsumed(session.cwd, handoffs.map((item) => item.groupId));
  return true;
}

function rotateGatewaySessionAffinity(session: AgentSession) {
  session.gatewaySessionAffinity = `retry-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
}

export type VisibleProcessItem = {
  kind: "draft" | "tool";
  title: string;
  text: string;
  status?: string;
  toolCallId?: string;
};

export function createVisibleProcessCapture() {
  return { items: [] as VisibleProcessItem[] };
}

export function captureVisibleProcessEvent(capture: { items: VisibleProcessItem[] } | null | undefined, event: Record<string, unknown>) {
  if (!capture || !event || typeof event !== "object") return;
  if (event.type === "assistant_delta" || event.type === "assistant_text_delta") {
    const text = String(event.text ?? "");
    if (!text) return;
    const round = Number(event.round);
    const title = Number.isFinite(round) ? `思考 · 第 ${round} 轮` : "思考";
    const last = capture.items.at(-1);
    if (last?.kind === "draft" && last.title === title) {
      last.text += text;
      return;
    }
    capture.items.push({ kind: "draft", title, text });
    return;
  }
  if (event.type === "tool_start") {
    const toolCallId = String(event.toolCallId ?? "").trim();
    capture.items.push({
      kind: "tool",
      title: `正在${toolLabel(event.name)}`,
      text: "",
      status: "running",
      toolCallId
    });
    return;
  }
  if (event.type !== "tool_finish") return;
  const built = toolActivityTranscriptMessage({
    toolCallId: String(event.toolCallId ?? ""),
    name: String(event.name ?? ""),
    display: {
      ok: event.ok === true,
      blocked: event.blocked === true,
      errorCode: typeof event.errorCode === "string" ? event.errorCode : "",
      resultBytes: Number(event.resultBytes),
      truncated: event.truncated === true,
      preview: typeof event.resultPreview === "string" ? event.resultPreview : ""
    }
  });
  const title = String(built.content?.[0]?.text ?? "").trim() || "工具";
  const text = String(built.toolDetail ?? "");
  const toolCallId = String(event.toolCallId ?? "").trim();
  const existing = toolCallId
    ? [...capture.items].reverse().find((item) => item.kind === "tool" && item.toolCallId === toolCallId)
    : undefined;
  const status = event.blocked === true ? "blocked" : event.ok === true ? "completed" : "failed";
  if (existing) {
    existing.title = title;
    existing.text = text;
    existing.status = status;
    return;
  }
  capture.items.push({ kind: "tool", title, text, status, toolCallId });
}

export function visibleProcessItemsForTranscript(capture: { items: VisibleProcessItem[] } | null | undefined) {
  return (capture?.items ?? [])
    .map((item) => ({
      kind: item.kind,
      title: item.title.trim(),
      text: item.text.trim(),
      ...(item.kind === "tool" && item.status ? { status: item.status } : {})
    }))
    .filter((item) => item.title || item.text);
}

/**
 * @param {AgentSession} session
 * @param {string} prompt
 */
