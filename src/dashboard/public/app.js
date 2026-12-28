// src/dashboard/public/app-core.ts
var MANUAL_AGENT_MODEL_VALUE = "__manual_agent_model_id__";
function eventTargetOf(event) {
  return event.target ?? event.currentTarget ?? document.body;
}
function eventElement(event) {
  const target = event.target;
  if (target instanceof HTMLElement) {
    return target;
  }
  const current = event.currentTarget;
  return current instanceof HTMLElement ? current : null;
}
function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
var emptyBackgroundSubagent = {};
var emptySessionStatus = {};
function modelSourceOf(model) {
  const source = model?.source;
  return typeof source === "object" && source ? source : null;
}
function errorMessageOf(error) {
  if (error instanceof Error) {
    return error.message;
  }
  if (isPlainObject(error) && error.message != null) {
    return String(error.message);
  }
  return String(error ?? "");
}
var state = {
  cwd: "",
  sessions: (
    /** @type {DashboardSessionSummary[]} */
    []
  ),
  currentSessionId: null,
  eventSource: null,
  eventSourceSessionId: null,
  lastEventSequence: 0,
  requestScopes: /* @__PURE__ */ new Map(),
  connectionState: "idle",
  eventReconnectAttempt: 0,
  eventReconnectTimer: null,
  eventConnectTimer: (
    /** @type {ReturnType<typeof setTimeout> | null} */
    null
  ),
  eventStaleTimer: null,
  lastEventAt: 0,
  permissionMode: "plan",
  highPerformanceMode: false,
  goal: {
    enabled: false,
    status: "off",
    text: "",
    previousPermissionMode: "plan",
    roundCount: 0,
    continueCount: 0,
    maxAutoContinues: 12,
    lastContinueReason: "",
    lastBlockReason: "",
    lastEvidence: null,
    hasWrites: false,
    recap: null
  },
  goalSubmitting: false,
  pendingApproval: null,
  approvalQueue: [],
  approvalSubmitting: false,
  pendingQuestion: null,
  questionSubmitting: false,
  questionReviewMode: false,
  questionReviewInertEntries: (
    /** @type {{ node: any; inert: boolean }[]} */
    []
  ),
  trust: null,
  queue: [],
  queueCancelling: /* @__PURE__ */ new Set(),
  backgroundCancelling: /* @__PURE__ */ new Set(),
  sessionsLoading: false,
  sessionsStatusTimer: null,
  sessionsRefreshTimer: null,
  sessionsRefreshDueAt: 0,
  sidebarCollapsed: false,
  sessionSearchQuery: "",
  contentSearch: {
    query: "",
    status: "idle",
    hits: [],
    unreadable: 0,
    truncated: false,
    error: "",
    pendingJump: null
  },
  deletingSessions: /* @__PURE__ */ new Set(),
  deleteConfirmSessionId: "",
  files: [],
  previewPath: "",
  fileCategory: "process",
  followFiles: true,
  liveTitle: "",
  liveActivities: /* @__PURE__ */ new Map(),
  backgroundSubagents: /* @__PURE__ */ new Map(),
  liveStatusExpanded: false,
  completedActivities: [],
  running: false,
  turnSubmitting: false,
  turnRequest: null,
  pendingGuide: null,
  guideSubmitting: false,
  attachments: [],
  workflow: null,
  workflowNode: null,
  workflowExpanded: false,
  models: (
    /** @type {any[]} */
    []
  ),
  gatewayConfig: (
    /** @type {any} */
    null
  ),
  gatewayProfiles: (
    /** @type {any[]} */
    []
  ),
  agentModelTiers: {},
  agentRouting: { cheap: null, default: null, strong: null, vision: null },
  officialSources: [],
  schedules: [],
  visionAgent: (
    /** @type {any} */
    null
  ),
  modelPanelOpen: false,
  applyAgentDefaultsOnSwitch: true,
  settingsOpen: false,
  settingsSection: "models",
  settings: (
    /** @type {any} */
    null
  ),
  settingsSaving: false,
  settingsRefreshing: false,
  settingsSaveTarget: "project",
  modelDefaultScope: (
    /** @type {"global" | "project"} */
    "project"
  ),
  modelDefaultSelections: (
    /** @type {Record<"global" | "project", any>} */
    { global: null, project: null }
  ),
  settingsProviderId: "",
  configRevisions: { global: "", project: "", credentials: "" },
  configPaths: { global: "", project: "" },
  settingsFeedback: (
    /** @type {{ tone: string, message: string } | null} */
    null
  ),
  settingsReturnFocus: (
    /** @type {HTMLElement | null} */
    null
  ),
  modelConfigOpen: false,
  modelConfigSaving: false,
  modelConfigIntent: "",
  modelConfigDialogGeneration: 0,
  modelConfigEndpointRevision: 0,
  modelConfigCredentialRevision: 0,
  modelConfigReasoningEditRevision: 0,
  modelConfigReasoningLocked: false,
  modelConfigReasoningSource: "unknown",
  modelConfigReasoningDiscovery: (
    /** @type {any} */
    null
  ),
  modelConfigReasoningCandidate: (
    /** @type {any} */
    null
  ),
  editingGatewayProfileId: "",
  gatewayProbeRunning: false,
  gatewayProbeResult: null,
  gatewayProbeError: "",
  modelCapabilityProbeRunning: false,
  modelCapabilityProbeError: "",
  modelCapabilityDiscoveryToken: "",
  modelCatalogTestKey: "",
  modelCatalogTestResults: {},
  modelSwitching: false,
  reasoningEffortSwitching: false,
  deletingModelKey: "",
  deleteConfirmModelKey: "",
  deletingGatewayProfileId: "",
  deleteConfirmGatewayProfileId: "",
  draftEpoch: 0,
  processOrder: 0,
  toolActivityCards: /* @__PURE__ */ new Map(),
  assistantDrafts: /* @__PURE__ */ new Map(),
  transcriptPaging: {
    cursor: null,
    hasMore: false,
    loading: false,
    error: "",
    total: 0
  },
  transcriptHistoryNode: null,
  transcriptWindow: {
    unloadedOlder: 0,
    unloadedNewer: 0,
    olderNode: null,
    newerNode: null
  },
  transcriptScrollFrame: null,
  transcriptScrollForce: false,
  activeTurnId: "",
  processedEventIds: /* @__PURE__ */ new Set(),
  lastAssistantFinalSignature: "",
  sessionStatus: (
    /** @type {any} */
    null
  ),
  newTaskModelState: (
    /** @type {any} */
    null
  ),
  turnChangeStats: { additions: 0, deletions: 0, files: 0, redacted: false, truncated: false, approximate: false },
  lightboxItems: [],
  lightboxIndex: 0,
  tableLightboxSheetIndex: 0,
  editingModelId: "",
  responsiveView: "conversation",
  previewWidth: 360,
  previewPreferredWidth: 360,
  previewResizeStartX: (
    /** @type {number | null} */
    null
  ),
  previewResizeStartWidth: (
    /** @type {number | null} */
    null
  ),
  transcriptFollowing: true,
  newReplyAvailable: false,
  promptRail: {
    turns: [],
    hoverIndex: -1,
    activeIndex: -1,
    nextId: 0,
    pointerInside: false,
    responseOpen: false,
    labelIndex: -1,
    labelTimer: null,
    highlightTimer: null
  },
  modalContext: null,
  shutdownActivity: null,
  shutdownStatusVersion: 0,
  dashboardClientId: ""
};
var els = {
  projectPath: document.querySelector("#project-path"),
  copyProjectPath: document.querySelector("#copy-project-path"),
  threadList: document.querySelector("#thread-list"),
  threadScroller: document.querySelector("#thread-scroller"),
  threadScrollbar: document.querySelector("#thread-scrollbar"),
  threadScrollbarThumb: document.querySelector("#thread-scrollbar-thumb"),
  sessionSearch: document.querySelector("#session-search"),
  contentSearchResults: document.querySelector("#content-search-results"),
  refreshSessions: document.querySelector("#refresh-sessions"),
  collapseSidebar: document.querySelector("#collapse-sidebar"),
  sessionsStatus: document.querySelector("#sessions-status"),
  newTask: document.querySelector("#new-task"),
  runStatus: document.querySelector("#run-status"),
  connectionStatus: document.querySelector("#connection-status"),
  workflowStrip: document.querySelector("#workflow-strip"),
  transcript: document.querySelector("#transcript"),
  transcriptJump: document.querySelector("#transcript-jump"),
  promptRail: document.querySelector("#prompt-rail"),
  promptRailFrame: document.querySelector("#prompt-rail-frame"),
  promptRailScroller: document.querySelector("#prompt-rail-scroller"),
  promptRailMarks: document.querySelector("#prompt-rail-marks"),
  promptRailPreview: document.querySelector("#prompt-rail-preview"),
  emptyState: document.querySelector("#empty-state"),
  promptInput: document.querySelector("#prompt-input"),
  attachmentInput: document.querySelector("#attachment-input"),
  attachmentStrip: document.querySelector("#attachment-strip"),
  attachButton: document.querySelector("#attach-button"),
  sendButton: document.querySelector("#send-button"),
  permissionMode: document.querySelector("#permission-mode"),
  goalMode: document.querySelector("#goal-mode"),
  highPerformanceMode: document.querySelector("#high-performance-mode"),
  goalConfirmPanel: document.querySelector("#goal-confirm-panel"),
  goalTextPanel: document.querySelector("#goal-text-panel"),
  goalStatusBar: document.querySelector("#goal-status-bar"),
  modeDescription: document.querySelector("#mode-description"),
  liveStatus: document.querySelector("#live-status"),
  activityToggle: document.querySelector("#activity-toggle"),
  liveTitle: document.querySelector("#live-title"),
  liveSubtasks: document.querySelector("#live-subtasks"),
  approvalPanel: document.querySelector("#approval-panel"),
  questionPanel: document.querySelector("#question-panel"),
  fileList: document.querySelector("#file-list"),
  previewBody: document.querySelector("#preview-body"),
  imageLightbox: document.querySelector("#image-lightbox"),
  lightboxBackdrop: document.querySelector("#lightbox-backdrop"),
  lightboxClose: document.querySelector("#lightbox-close"),
  lightboxPrevious: document.querySelector("#lightbox-previous"),
  lightboxNext: document.querySelector("#lightbox-next"),
  lightboxImage: document.querySelector("#lightbox-image"),
  lightboxTitle: document.querySelector("#lightbox-title"),
  lightboxCounter: document.querySelector("#lightbox-counter"),
  lightboxOpen: document.querySelector("#lightbox-open"),
  lightboxCanvas: document.querySelector("#lightbox-canvas"),
  lightboxTable: document.querySelector("#lightbox-table"),
  collapsePreview: document.querySelector("#collapse-preview"),
  scheduleList: document.querySelector("#schedule-list"),
  refreshSchedules: document.querySelector("#refresh-schedules"),
  shutdownButton: document.querySelector("#shutdown-button"),
  headerShutdownButton: document.querySelector("#header-shutdown-button"),
  shutdownPanel: document.querySelector("#shutdown-panel"),
  shutdownCopy: document.querySelector("#shutdown-copy"),
  shutdownCancel: document.querySelector("#shutdown-cancel"),
  shutdownConfirm: document.querySelector("#shutdown-confirm"),
  trustPanel: document.querySelector("#trust-panel"),
  permissionConfirmPanel: document.querySelector("#permission-confirm-panel"),
  queuePanel: document.querySelector("#queue-panel"),
  contextPanel: document.querySelector("#context-panel"),
  contextClear: document.querySelector("#context-clear"),
  contextCompact: document.querySelector("#context-compact"),
  modelPanel: document.querySelector("#model-panel"),
  modelConfigPanel: document.querySelector("#model-config-panel"),
  modelStatus: document.querySelector("#model-status"),
  settingsButton: document.querySelector("#settings-button"),
  settingsBack: document.querySelector("#settings-back"),
  settingsView: document.querySelector("#settings-view"),
  settingsRail: document.querySelector("#settings-rail"),
  settingsContent: document.querySelector("#settings-content"),
  contextStatus: document.querySelector("#context-status"),
  changeStatus: document.querySelector("#change-status"),
  contextActionHint: document.querySelector("#context-action-hint"),
  sidebar: document.querySelector("#session-panel"),
  workspace: document.querySelector(".workspace"),
  preview: document.querySelector("#file-panel"),
  previewResizeHandle: document.querySelector("#preview-resize-handle"),
  responsiveNavigation: document.querySelector("#responsive-navigation"),
  responsiveScrim: document.querySelector("#responsive-scrim"),
  dashboardLiveRegion: document.querySelector("#dashboard-live-region")
};
var MODE_DESCRIPTIONS = {
  plan: "写入和命令需确认",
  workspace: "工作区常规操作自动同意",
  fullAccess: "高风险：本机工具和网络自动同意",
  goal: "Goal 模式：无人值守，本机工具与网络自动同意"
};
var LOCAL_FILE_EXTENSIONS = /* @__PURE__ */ new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "pdf",
  "md",
  "markdown",
  "txt",
  "log",
  "json",
  "csv",
  "tsv",
  "yaml",
  "yml",
  "js",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "jsx",
  "css",
  "html",
  "xml",
  "py",
  "ps1",
  "cmd",
  "sh",
  "java",
  "c",
  "cpp",
  "h",
  "hpp",
  "cs",
  "go",
  "rs",
  "php",
  "rb",
  "sql",
  "toml",
  "ini",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx"
]);
var FILE_REFERENCE_PATTERN = /(?:[A-Za-z0-9_.-]+[\\/])*[A-Za-z0-9_.-]+\.[A-Za-z0-9]{1,8}(?::\d+)?/g;
var TRANSCRIPT_DOM_LIMIT = 300;
var EVENT_STALE_AFTER_MS = 35e3;
var EVENT_CONNECT_TIMEOUT_MS = 1e4;
var EVENT_RECONNECT_MAX_ATTEMPTS = 6;
var DASHBOARD_REQUEST_TIMEOUT_MS = 15e3;
var DASHBOARD_TURN_START_TIMEOUT_MS = 6e4;
var DASHBOARD_API_VERSION = "dashboard.v2";
var DASHBOARD_LIFECYCLE_TIMEOUT_MS = 5e3;
var DASHBOARD_SHUTDOWN_TIMEOUT_MS = 15e3;
var DASHBOARD_INTERRUPT_TIMEOUT_MS = 5e3;
var MAX_IMAGE_ATTACHMENTS = 6;
var MAX_IMAGE_ATTACHMENT_BYTES = 8 * 1024 * 1024;
var MAX_DOCUMENT_ATTACHMENTS = 4;
var MAX_DOCUMENT_ATTACHMENT_BYTES = 40 * 1024 * 1024;
var DOCUMENT_EXTENSIONS = /* @__PURE__ */ new Set([".pdf", ".docx", ".xlsx", ".pptx", ".txt", ".md", ".markdown", ".csv", ".json", ".html", ".htm"]);
var IMAGE_EXTENSIONS = /* @__PURE__ */ new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);
var CURRENT_SESSION_STORAGE_KEY = "ant-code-dashboard-current-session";
var DASHBOARD_CLIENT_STORAGE_KEY = "ant-code-dashboard-client-id";
var PREVIEW_WIDTH_STORAGE_KEY = "ant-code-dashboard-preview-width";
var PREVIEW_WIDTH_DEFAULT = 360;
var PREVIEW_WIDTH_MIN = 300;
var PREVIEW_WIDTH_MAX = 640;
var PREVIEW_WORKSPACE_MIN = 520;
var HIGH_PERFORMANCE_MODE_STORAGE_PREFIX = "ant-code-dashboard-high-performance-mode:";
var highPerformanceModes = /* @__PURE__ */ new Set();
function readHighPerformanceMode(sessionId) {
  const key = HIGH_PERFORMANCE_MODE_STORAGE_PREFIX + (sessionId ?? "draft");
  try {
    const storage = sessionId ? window.localStorage : window.sessionStorage;
    return storage.getItem(key) === "true";
  } catch {
    return highPerformanceModes.has(key);
  }
}
function saveHighPerformanceMode(sessionId, enabled) {
  const key = HIGH_PERFORMANCE_MODE_STORAGE_PREFIX + (sessionId ?? "draft");
  if (enabled) highPerformanceModes.add(key);
  else highPerformanceModes.delete(key);
  try {
    const storage = sessionId ? window.localStorage : window.sessionStorage;
    if (enabled) storage.setItem(key, "true");
    else storage.removeItem(key);
  } catch {
  }
}
function saveDraftHighPerformanceMode(sessionId) {
  saveHighPerformanceMode(sessionId, state.highPerformanceMode);
  saveHighPerformanceMode(null, false);
}

// src/dashboard/public/prompt-rail.ts
var PROMPT_RAIL_MIN_TURNS = 2;
var PROMPT_RAIL_LABEL_DELAY_MS = 150;
function normalizePromptRailText(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}
function promptRailWidth(index, hoverIndex, activeIndex) {
  if (hoverIndex >= 0) {
    const distance = Math.abs(index - hoverIndex);
    if (distance === 0) return 40;
    if (distance === 1) return 30;
    if (distance === 2) return 20;
    return index === activeIndex ? 16 : 12;
  }
  return index === activeIndex ? 16 : 12;
}
function shouldShowPromptRail(count) {
  return count >= PROMPT_RAIL_MIN_TURNS;
}
function promptTextFromEntry(entry) {
  const text = normalizePromptRailText(entry.text);
  if (text) return text;
  const names = typeof entry.node.querySelectorAll === "function" ? Array.from(entry.node.querySelectorAll(".attachment-chip")).map((chip) => normalizePromptRailText(chip.textContent ?? "")).filter(Boolean) : [];
  return names.length > 0 ? names.join("、") : "附件";
}
function pairPromptRailTurns(entries, idFor) {
  const turns = [];
  let current = null;
  for (const entry of entries) {
    if (entry.role === "user") {
      current = {
        id: idFor(turns.length),
        prompt: promptTextFromEntry(entry),
        response: "",
        node: entry.node
      };
      entry.node.dataset.promptTurn = "true";
      entry.node.dataset.promptId = current.id;
      turns.push(current);
      continue;
    }
    if (current) {
      const response = normalizePromptRailText(entry.text);
      if (response) current.response = response;
    }
  }
  return turns;
}
function railElements() {
  return {
    rail: els.promptRail instanceof HTMLElement ? els.promptRail : null,
    frame: els.promptRailFrame instanceof HTMLElement ? els.promptRailFrame : null,
    scroller: els.promptRailScroller instanceof HTMLElement ? els.promptRailScroller : null,
    marks: els.promptRailMarks instanceof HTMLElement ? els.promptRailMarks : null,
    preview: els.promptRailPreview instanceof HTMLElement ? els.promptRailPreview : null
  };
}
function nextPromptId() {
  state.promptRail.nextId += 1;
  return `prompt-${state.promptRail.nextId}`;
}
function markSignature(turns) {
  return turns.map((turn) => turn.id).join("\n");
}
function responseFromFollowingNodes(node) {
  let response = "";
  let sibling = node.nextElementSibling;
  while (sibling) {
    if (sibling.classList.contains("message") && sibling.classList.contains("user")) break;
    if (sibling.classList.contains("message") && sibling.classList.contains("assistant") && !sibling.classList.contains("draft-message")) {
      const text = normalizePromptRailText(sibling.querySelector(".message-body")?.textContent ?? "");
      if (text) response = text;
    }
    sibling = sibling.nextElementSibling;
  }
  return response;
}
function fillMissingResponse(turn) {
  if (turn.response || !turn.node.isConnected) return;
  turn.response = responseFromFollowingNodes(turn.node);
}
function resetPromptRail() {
  if (state.promptRail.highlightTimer) clearTimeout(state.promptRail.highlightTimer);
  state.promptRail.turns = [];
  state.promptRail.hoverIndex = -1;
  state.promptRail.activeIndex = -1;
  state.promptRail.pointerInside = false;
  state.promptRail.responseOpen = false;
  clearPromptRailLabelTimer();
  state.promptRail.labelIndex = -1;
  state.promptRail.highlightTimer = null;
  renderPromptRail();
}
function adoptPromptRailEntries(entries, options = {}) {
  const turns = pairPromptRailTurns(entries, () => nextPromptId());
  if (turns.length === 0) {
    renderPromptRail();
    return;
  }
  const last = turns[turns.length - 1];
  if (last) fillMissingResponse(last);
  if (options.prepend) {
    state.promptRail.hoverIndex = -1;
    state.promptRail.turns = [...turns, ...state.promptRail.turns];
    if (state.promptRail.activeIndex >= 0) state.promptRail.activeIndex += turns.length;
  } else {
    state.promptRail.turns = [...state.promptRail.turns, ...turns];
    state.promptRail.responseOpen = true;
  }
  renderPromptRail();
  syncPromptRailActive();
}
function registerPromptTurn(node, text) {
  node.dataset.promptTurn = "true";
  const turn = {
    id: nextPromptId(),
    prompt: promptTextFromEntry({ role: "user", text, node }),
    response: "",
    node
  };
  node.dataset.promptId = turn.id;
  state.promptRail.turns.push(turn);
  state.promptRail.responseOpen = true;
  renderPromptRail();
  syncPromptRailActive();
}
function closePromptRailResponse() {
  state.promptRail.responseOpen = false;
}
function notePromptRailResponse(text) {
  const response = normalizePromptRailText(text);
  const turn = state.promptRail.turns[state.promptRail.turns.length - 1];
  if (!state.promptRail.responseOpen || !response || !turn) return;
  turn.response = response;
  renderPromptRail();
}
function syncPromptRailActive() {
  const transcript = els.transcript instanceof HTMLElement ? els.transcript : null;
  if (!transcript) return;
  const top = transcript.getBoundingClientRect().top + 28;
  let active = -1;
  for (let index = 0; index < state.promptRail.turns.length; index += 1) {
    const node = state.promptRail.turns[index]?.node;
    if (!node?.isConnected) continue;
    if (active < 0 || node.getBoundingClientRect().top <= top) active = index;
  }
  if (active < 0 || active === state.promptRail.activeIndex) return;
  state.promptRail.activeIndex = active;
  renderPromptRail();
}
function announcePromptJump(message) {
  const region = els.dashboardLiveRegion;
  if (!region) return;
  region.textContent = "";
  requestAnimationFrame(() => {
    region.textContent = message;
  });
}
function jumpToPromptTurn(index) {
  const turn = state.promptRail.turns[index];
  const transcript = els.transcript instanceof HTMLElement ? els.transcript : null;
  if (!turn || !transcript || !turn.node.isConnected) {
    announcePromptJump("这条提示已不在当前页面");
    return;
  }
  const reduceMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const delta = turn.node.getBoundingClientRect().top - transcript.getBoundingClientRect().top;
  transcript.scrollTo({
    top: Math.max(0, transcript.scrollTop + delta - 24),
    behavior: reduceMotion ? "auto" : "smooth"
  });
  for (const item of state.promptRail.turns) item.node.classList.remove("prompt-jump-target");
  turn.node.classList.add("prompt-jump-target");
  if (state.promptRail.highlightTimer) clearTimeout(state.promptRail.highlightTimer);
  state.promptRail.highlightTimer = setTimeout(() => {
    turn.node.classList.remove("prompt-jump-target");
    state.promptRail.highlightTimer = null;
  }, 2e3);
  state.promptRail.activeIndex = index;
  state.transcriptFollowing = false;
  announcePromptJump(`已回到第 ${index + 1} 条提示`);
  renderPromptRail();
}
function ensureMarks(marks, turns) {
  const signature = markSignature(turns);
  if (marks.dataset.signature === signature && marks.childElementCount === turns.length) return;
  marks.dataset.signature = signature;
  marks.replaceChildren();
  turns.forEach((turn, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "prompt-rail-mark";
    button.dataset.index = String(index);
    const label = turn.prompt.length > 80 ? `${turn.prompt.slice(0, 79)}…` : turn.prompt;
    button.setAttribute("aria-label", `跳到第 ${index + 1} 条提示：${label}`);
    marks.append(button);
  });
}
function applyMarkState(marks) {
  const { turns, hoverIndex, activeIndex } = state.promptRail;
  Array.from(marks.children).forEach((node, index) => {
    if (!(node instanceof HTMLElement)) return;
    const width = promptRailWidth(index, hoverIndex, activeIndex);
    node.style.setProperty("--prompt-width", `${width}px`);
    const visual = hoverIndex === index ? "hover" : activeIndex === index ? "active" : "rest";
    node.dataset.state = visual;
    if (activeIndex === index) node.setAttribute("aria-current", "true");
    else node.removeAttribute("aria-current");
    if (hoverIndex === index) node.setAttribute("aria-describedby", "prompt-rail-preview");
    else node.removeAttribute("aria-describedby");
  });
}
function renderPreview(frame, marks, preview) {
  const index = state.promptRail.labelIndex;
  const turn = index >= 0 ? state.promptRail.turns[index] : void 0;
  const indexLabel = preview.querySelector(".prompt-rail-index");
  const prompt = preview.querySelector(".prompt-rail-prompt");
  const response = preview.querySelector(".prompt-rail-response");
  if (!turn || !(prompt instanceof HTMLElement) || !(response instanceof HTMLElement)) {
    preview.classList.add("hidden");
    preview.hidden = true;
    return;
  }
  if (indexLabel instanceof HTMLElement) indexLabel.textContent = String(index + 1).padStart(2, "0");
  prompt.textContent = turn.prompt;
  response.textContent = turn.response;
  response.classList.toggle("hidden", turn.response.length === 0);
  preview.classList.remove("hidden");
  preview.hidden = false;
  const mark = marks.children[index];
  if (!(mark instanceof HTMLElement)) return;
  const frameRect = frame.getBoundingClientRect();
  const markRect = mark.getBoundingClientRect();
  const height = preview.offsetHeight || 72;
  const center = markRect.top + markRect.height / 2 - frameRect.top;
  const top = Math.max(8, Math.min(Math.max(8, frameRect.height - height - 8), center - height / 2));
  preview.style.top = `${top}px`;
}
function centerActiveMark(scroller, marks) {
  if (state.promptRail.pointerInside) return;
  const mark = marks.children[state.promptRail.activeIndex];
  if (!(mark instanceof HTMLElement) || scroller.clientHeight <= 0) return;
  const target = mark.offsetTop - scroller.clientHeight / 2 + mark.offsetHeight / 2;
  scroller.scrollTop = Math.max(0, target);
}
function renderPromptRail() {
  const { rail, frame, scroller, marks, preview } = railElements();
  if (!rail || !frame || !scroller || !marks || !preview) return;
  const turns = state.promptRail.turns;
  const visible = shouldShowPromptRail(turns.length);
  rail.classList.toggle("hidden", !visible);
  rail.hidden = !visible;
  rail.dataset.open = state.promptRail.hoverIndex >= 0 ? "true" : "false";
  if (!visible) {
    marks.dataset.signature = "";
    marks.replaceChildren();
    preview.classList.add("hidden");
    preview.hidden = true;
    return;
  }
  ensureMarks(marks, turns);
  applyMarkState(marks);
  renderPreview(frame, marks, preview);
  centerActiveMark(scroller, marks);
  syncPromptRailFade(scroller);
}
function indexFromEvent(event) {
  const target = event.target instanceof Element ? event.target.closest(".prompt-rail-mark") : null;
  if (!(target instanceof HTMLElement)) return -1;
  const index = Number(target.dataset.index);
  return Number.isInteger(index) ? index : -1;
}
function clearPromptRailLabelTimer() {
  if (!state.promptRail.labelTimer) return;
  clearTimeout(state.promptRail.labelTimer);
  state.promptRail.labelTimer = null;
}
function setHover(index, options = {}) {
  const hoverChanged = state.promptRail.hoverIndex !== index;
  state.promptRail.hoverIndex = index;
  if (index < 0) {
    clearPromptRailLabelTimer();
    const labelChanged = state.promptRail.labelIndex !== -1;
    state.promptRail.labelIndex = -1;
    if (hoverChanged || labelChanged) renderPromptRail();
    return;
  }
  if (options.immediateLabel) {
    clearPromptRailLabelTimer();
    state.promptRail.labelIndex = index;
    renderPromptRail();
    return;
  }
  if (!hoverChanged) return;
  clearPromptRailLabelTimer();
  const labelWasVisible = state.promptRail.labelIndex !== -1;
  state.promptRail.labelIndex = -1;
  state.promptRail.labelTimer = setTimeout(() => {
    state.promptRail.labelTimer = null;
    if (state.promptRail.hoverIndex !== index) return;
    state.promptRail.labelIndex = index;
    renderPromptRail();
  }, PROMPT_RAIL_LABEL_DELAY_MS);
  if (hoverChanged || labelWasVisible) renderPromptRail();
}
function syncPromptRailFade(scroller) {
  const overflow = scroller.scrollHeight - scroller.clientHeight;
  const top = scroller.scrollTop > 1;
  const bottom = overflow > 1 && scroller.scrollTop < overflow - 1;
  scroller.dataset.fade = top && bottom ? "both" : top ? "top" : bottom ? "bottom" : "none";
}
function bindPromptRail() {
  const { rail, frame, scroller } = railElements();
  if (!rail || !frame || rail.dataset.bound === "true") return;
  rail.dataset.bound = "true";
  frame.addEventListener("pointerenter", () => {
    state.promptRail.pointerInside = true;
  });
  frame.addEventListener("pointerleave", () => {
    state.promptRail.pointerInside = false;
    setHover(-1);
  });
  frame.addEventListener("pointerover", (event) => {
    const index = indexFromEvent(event);
    if (index >= 0) setHover(index);
  });
  frame.addEventListener("pointermove", (event) => {
    const index = indexFromEvent(event);
    if (index >= 0) setHover(index);
  });
  frame.addEventListener("click", (event) => {
    const index = indexFromEvent(event);
    if (index < 0) return;
    event.preventDefault();
    jumpToPromptTurn(index);
  });
  frame.addEventListener("focusin", (event) => {
    state.promptRail.pointerInside = true;
    setHover(indexFromEvent(event), { immediateLabel: true });
  });
  scroller?.addEventListener("scroll", () => syncPromptRailFade(scroller));
  frame.addEventListener("focusout", (event) => {
    const next = event.relatedTarget;
    if (next instanceof Node && frame.contains(next)) return;
    state.promptRail.pointerInside = false;
    setHover(-1);
  });
  frame.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Escape") return;
    const buttons = Array.from(frame.querySelectorAll(".prompt-rail-mark"));
    if (event.key === "Escape") {
      setHover(-1);
      return;
    }
    event.preventDefault();
    const current = buttons.indexOf(document.activeElement instanceof HTMLButtonElement ? document.activeElement : buttons[0]);
    const next = event.key === "ArrowDown" ? Math.min(buttons.length - 1, Math.max(0, current) + 1) : Math.max(0, current - 1);
    buttons[next]?.focus();
  });
}

// src/dashboard/public/source-update.ts
var REASONS = {
  NO_UPSTREAM: "当前分支没有上游，请先在本机配置并确认官方 HTTPS 上游。",
  UNSAFE_UPSTREAM: "当前分支没有安全上游，请先在本机检查分支跟踪配置。",
  UNSUPPORTED_UPSTREAM: "仅支持官方公开 HTTPS 源码仓库的当前分支上游。",
  DIRTY: "源码有未提交或未跟踪文件，请自行处理后重试；更新不会自动清理或暂存。",
  DIRTY_WORKTREE: "源码有未提交或未跟踪文件，请自行处理后重试；更新不会自动清理或暂存。",
  DETACHED_OR_INVALID_HEAD: "当前不在有效分支上，请先在本机检查 Git 分支。",
  GIT_OPERATION_IN_PROGRESS: "Git 合并、变基或其他操作尚未完成，请先自行处理。",
  DIVERGED: "本地分支与上游已分叉，不能安全快进，请在本机检查。",
  NON_FAST_FORWARD: "本地分支不能安全快进，请在本机检查；不会强制覆盖。",
  ROUTE_REQUIRED: "未发现支持的代理。请手填 HTTP(S) 代理，或明确勾选「仅本次直连」。",
  INVALID_PROXY: "代理地址无效，请填写完整的 HTTP(S) 地址，不带路径、查询或片段。",
  UNSUPPORTED_PROXY: "不支持此代理协议；仅支持 HTTP(S)，不执行 SOCKS 或 PAC。",
  PAC_UNSUPPORTED: "检测到 PAC，无法安全执行。请手填 HTTP(S) 代理或明确选择仅本次直连。",
  AMBIGUOUS_ROUTE: "手填代理与仅本次直连不能同时选择。",
  ACTIVE_WORK: "仍有运行、排队、待确认或状态不确定的任务。当前这个窗口可以留着。请先处理那些任务，更新不会自动取消它们。",
  OTHER_DASHBOARD_RUNNING: "另一个 Dashboard 窗口仍在运行，而且还不能确认它是空闲的。你正在用的这个窗口可以留着，它会在更新时自动重启。请关掉另一个窗口后再试。",
  OTHER_DASHBOARD_BUSY: "另一个 Dashboard 里还有活动任务。请先处理那个窗口里的任务。当前窗口可以留着。",
  OTHER_INSTANCE: "另一个 Dashboard 窗口仍在运行。当前这个窗口可以留着，它会在更新时自动重启。",
  OTHER_INSTANCES: "还有其他 Dashboard 窗口在运行。当前这个窗口可以留着，它会在更新时自动重启。",
  UPDATE_BUSY: "更新任务正在进行，请勿重复操作。",
  UPDATE_LOCKED: "更新锁尚未解除，请检查之前的更新记录，不要盲目删除锁重试。",
  PLAN_STALE: "检查结果已过期或源码状态发生变化，请重新检查版本。",
  REPOSITORY_CHANGED: "检查后源码状态发生变化，请重新检查版本。",
  RUNTIME_SOURCE_CHANGED: "源码与当前启动快照不同，请先手动重启 Dashboard 再检查。",
  SOURCE_INSTALL_REQUIRED: "仅支持独立源码安装；成品包、链接工作树等不能在此更新。",
  SOURCE_UPDATE_UNAVAILABLE: "当前安装不支持源码自更新，请使用原安装方式维护。",
  STRICT_RESTART_REQUIRED: "当前服务尚不支持严格同端口重启，不能执行自动更新。",
  UNSAFE_GIT_CONFIG: "此源码仓库的 Git 配置包含更新器不能安全使用的执行、重写、TLS 或代理设置。个人 Git 配置已隔离，请检查仓库本地配置。",
  HIDDEN_INDEX_CHANGES: "Git 索引含隐藏修改或稀疏配置，不能安全更新。",
  IGNORED_COLLISION: "目标源码与本机忽略文件冲突，请自行检查并备份后处理。",
  UNTRACKED_COLLISION: "目标源码与本机文件冲突，请自行检查并备份后处理。",
  UNSAFE_DEPENDENCY: "候选依赖不满足安全约束，已阻止自动更新。",
  UNSUPPORTED_NPM_CONFIG: "候选 npm 配置需要人工审查，已阻止自动更新。",
  CHECK_FAILED: "版本检查失败。请检查上游与所选网络路由；不会自动改为直连。",
  GIT_FAILED: "Git 检查或网络操作失败。请检查上游与所选代理；不会自动改为直连。",
  ARCHIVE_NETWORK_FAILED: "官方备用通道连接失败，请检查网络或改用 HTTP(S) 代理。",
  ARCHIVE_RATE_LIMITED: "GitHub 官方 API 访问次数受限，请稍后重试或改用代理 Git 更新。",
  ARCHIVE_HISTORY_LIMIT: "待更新历史超过备用通道上限，请改用代理 Git 更新。",
  ARCHIVE_LIMIT: "源码归档超过备用更新大小限制，请改用代理 Git 更新。",
  ARCHIVE_COMMIT_UNSUPPORTED: "官方提交格式无法精确还原校验，请改用代理 Git 更新。",
  ARCHIVE_TREE_MISMATCH: "官方归档与目标提交内容不一致，已阻止更新。",
  ARCHIVE_METADATA_INVALID: "官方备用提交信息校验失败，已阻止更新。",
  ARCHIVE_INVALID: "官方源码归档格式校验失败，已阻止更新。",
  ARCHIVE_OBJECT_STORE_UNSAFE: "本地 Git 对象目录不满足安全要求，已阻止备用更新。",
  ARCHIVE_URL_INVALID: "备用更新地址不满足官方 HTTPS 限制，已阻止更新。",
  PROCESS_LIMIT: "更新子进程超时或超出限制，请检查网络和本机环境。",
  WORKER_INTERRUPTED: "更新进程中断，需要检查本机更新记录。",
  WORKER_INTERRUPTED_INSPECT_JOURNAL: "更新进程中断，需要检查本机更新记录。",
  START_FAILED: "更新准备失败，请检查本机更新记录后再操作。",
  AUTH_REQUIRED: "本机鉴权已失效，请保留当前内容并重新打开此 Dashboard。",
  CSRF_INVALID: "本机鉴权已变化，请保留当前内容并重新打开此 Dashboard。"
};
function sourceUpdateReason(code) {
  return typeof code === "string" && Object.hasOwn(REASONS, code) ? REASONS[code] : "更新被安全检查阻止或未能完成。请在本机检查更新记录；详细错误不会在此显示。";
}
function sourceUpdateBoot(value) {
  if (!value || typeof value !== "object") return null;
  const boot = value;
  if (typeof boot.productVersion !== "string" || !boot.productVersion || typeof boot.instanceId !== "string" || !boot.instanceId) return null;
  if (boot.bootCommit !== null && (typeof boot.bootCommit !== "string" || !/^[a-f0-9]{40,64}$/i.test(boot.bootCommit))) return null;
  return { productVersion: boot.productVersion, bootCommit: boot.bootCommit, instanceId: boot.instanceId };
}
function readSnapshot(reply) {
  const boot = sourceUpdateBoot(reply.boot);
  const phases = ["idle", "checking", "ready", "upToDate", "blocked", "staging", "handingOff", "handoff", "applying", "restarting", "succeeded", "failed", "manualRecovery"];
  if (reply.ok === false || !boot || !phases.includes(String(reply.phase))) throw reply;
  return { ...reply, boot };
}
function sourceUpdateSucceeded(expected, snapshot, status) {
  const boot = sourceUpdateBoot(status);
  return Boolean(boot && snapshot.phase === "succeeded" && snapshot.jobId === expected.jobId && /^[a-f0-9]{40,64}$/i.test(expected.target) && boot.bootCommit === expected.target && snapshot.boot.bootCommit === expected.target && boot.instanceId !== expected.oldInstanceId && snapshot.boot.instanceId === boot.instanceId && snapshot.boot.productVersion === boot.productVersion);
}
function sourceUpdateCheckBody(proxyUrl, allowDirect) {
  const value = proxyUrl.trim();
  if (value && allowDirect) throw { code: "AMBIGUOUS_ROUTE" };
  if (value) {
    if (value.length > 2048 || /[\r\n\0]/.test(value)) throw { code: "INVALID_PROXY" };
    let url;
    try {
      url = new URL(value);
    } catch {
      throw { code: "INVALID_PROXY" };
    }
    if (!["http:", "https:"].includes(url.protocol)) throw { code: "UNSUPPORTED_PROXY" };
    if (!url.hostname || url.pathname !== "/" || url.search || url.hash) throw { code: "INVALID_PROXY" };
    return { proxyUrl: value };
  }
  return allowDirect ? { allowDirect: true } : {};
}
var PHASE_TEXT = {
  idle: "尚未检查版本。",
  checking: "正在检测真实代理配置并检查当前分支上游…",
  ready: "发现可快进更新。请核对分支和目标提交后确认。",
  upToDate: "当前分支已是上游最新版本。",
  staging: "正在隔离准备依赖；此阶段失败不会替换旧服务。",
  handingOff: "准备交接并停止旧服务…",
  handoff: "准备交接并停止旧服务…",
  applying: "正在快进源码并切换依赖…",
  restarting: "正在原地址重启，等待新实例核验…",
  succeeded: "服务已报告完成，仍需核验任务、目标提交和新实例。",
  blocked: "更新已阻止。",
  failed: "更新未完成。",
  manualRecovery: "更新中断，需要人工恢复。"
};
var RECOVERY = "请勿反复点击更新、删除更新锁或执行 reset/clean。关闭其他 CLI/TUI，在本机源码安装的 .git/ant-source-update 中检查 journal.json、实际 HEAD 和依赖备份；确认完成步骤后再恢复依赖并按原地址手动启动 Dashboard。请先备份，不要盲目回滚。";
var activePhase = (phase) => ["checking", "staging", "handingOff", "handoff", "applying", "restarting"].includes(phase ?? "");
var errorCode = (error) => error && typeof error === "object" ? error.code : void 0;
function createSourceUpdateController(deps, render) {
  const view = { snapshot: null, busy: false, message: "尚未检查版本。", recovery: false, verified: false };
  const sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const paint = () => render({ ...view });
  const apply = (snapshot) => {
    view.snapshot = snapshot;
    view.message = PHASE_TEXT[snapshot.phase] ?? "正在等待更新状态…";
    if (snapshot.plan?.transport === "codeload") view.message += " 已通过官方备用通道获取并校验提交与源码；依赖仍按所选路由下载。";
    view.recovery = ["failed", "manualRecovery"].includes(snapshot.phase);
    if (["blocked", "failed", "manualRecovery"].includes(snapshot.phase)) view.message += ` ${sourceUpdateReason(snapshot.message)}`;
    paint();
  };
  const finishReload = () => {
    const reason = deps.unsentReason();
    if (reason) {
      view.message = `新实例已核验，但尚未刷新：${reason} 处理后可点击「刷新新版页面」。`;
      paint();
      return;
    }
    deps.rememberSession();
    deps.reload();
  };
  return {
    isBusy: () => view.busy,
    async open() {
      if (view.busy || view.verified) {
        paint();
        return;
      }
      view.busy = true;
      view.message = "正在读取本机更新能力…";
      paint();
      try {
        apply(readSnapshot(await deps.get("/api/source-update")));
      } catch (error) {
        view.message = sourceUpdateReason(errorCode(error));
      } finally {
        view.busy = false;
        paint();
      }
    },
    invalidate() {
      if (view.busy || view.verified) return;
      if (view.snapshot?.phase === "ready") view.snapshot = { ...view.snapshot, phase: "idle", plan: void 0 };
      view.message = "网络选择已改变，请重新检查版本。";
      paint();
    },
    async check(proxyUrl, allowDirect) {
      if (view.busy || view.verified || view.recovery || activePhase(view.snapshot?.phase) || view.snapshot?.phase === "manualRecovery") return;
      view.busy = true;
      view.recovery = false;
      view.message = PHASE_TEXT.checking;
      if (view.snapshot?.phase === "ready") view.snapshot = { ...view.snapshot, phase: "idle", plan: void 0 };
      paint();
      try {
        const body = sourceUpdateCheckBody(proxyUrl, allowDirect);
        proxyUrl = "";
        let reply;
        try {
          reply = await deps.post("/api/source-update/check", body);
        } finally {
          delete body.proxyUrl;
        }
        if (reply.ok === false || reply.accepted !== true) throw reply;
        view.snapshot = null;
        for (let attempt = 0; attempt < 240; attempt += 1) {
          await sleep(2e3);
          const snapshot = readSnapshot(await deps.get("/api/source-update"));
          apply(snapshot);
          if (["ready", "upToDate", "blocked", "failed", "manualRecovery"].includes(snapshot.phase)) return;
        }
        view.message = "检查等待已超时。未启动更新；请稍后重新读取状态，不要重复发起检查。";
      } catch (error) {
        view.message = sourceUpdateReason(errorCode(error));
      } finally {
        proxyUrl = "";
        view.busy = false;
        paint();
      }
    },
    async start(confirmed) {
      const snapshot = view.snapshot, plan = snapshot?.plan;
      if (view.busy || view.verified || view.recovery || snapshot?.phase !== "ready" || !plan) return;
      if (!confirmed) {
        view.message = "请确认分支与目标提交。当前窗口会自动重启；其他 CLI/TUI 仍须自行关闭。";
        paint();
        return;
      }
      if (!snapshot.strictRestartSupported) {
        view.message = sourceUpdateReason("STRICT_RESTART_REQUIRED");
        paint();
        return;
      }
      if (!sourceUpdateBoot(snapshot.boot) || !/^[a-f0-9]{40,64}$/i.test(plan.target) || !Number.isFinite(plan.expiresAt) || Date.now() >= plan.expiresAt) {
        view.message = sourceUpdateReason("PLAN_STALE");
        paint();
        return;
      }
      const reason = deps.unsentReason();
      if (reason) {
        view.message = `${reason} 请先关闭此窗口并处理；更新不会保存或丢弃这些内容。`;
        paint();
        return;
      }
      view.busy = true;
      view.recovery = false;
      view.message = "正在提交更新任务，请勿重复操作…";
      paint();
      deps.rememberSession();
      try {
        const reply = await deps.post("/api/source-update/start", { planId: plan.id });
        if (reply.ok === false) throw reply;
        if (reply.accepted !== true || typeof reply.jobId !== "string" || !reply.jobId) throw { code: "START_FAILED" };
        const expected = { jobId: reply.jobId, target: plan.target, oldInstanceId: snapshot.boot.instanceId };
        const reconnectDeadline = Date.now() + 10 * 6e4;
        for (let attempt = 0; attempt < 180 && Date.now() < reconnectDeadline; attempt += 1) {
          await sleep(2e3);
          try {
            await deps.bootstrap();
            const status = await deps.get("/api/status");
            if (status.ok === false || !sourceUpdateBoot(status)) throw status;
            const current = readSnapshot(await deps.get("/api/source-update"));
            apply(current);
            if (current.jobId === expected.jobId && ["failed", "manualRecovery", "blocked"].includes(current.phase)) {
              view.recovery = true;
              return;
            }
            if (sourceUpdateSucceeded(expected, current, status)) {
              view.verified = true;
              view.message = "任务、目标提交与新实例已核验，正在刷新新版页面…";
              paint();
              finishReload();
              return;
            }
          } catch {
            view.message = "服务正在交接或鉴权尚未恢复，等待原地址的新实例；尚未确认更新成功…";
            paint();
          }
        }
        view.recovery = true;
        view.message = "重连等待已结束，尚未核验更新成功。请按恢复指引检查，不要重复启动更新。";
      } catch (error) {
        view.recovery = true;
        view.message = `${sourceUpdateReason(errorCode(error))} 尚未确认任务是否被接受，请先检查本机更新记录。`;
        if (view.snapshot) view.snapshot = { ...view.snapshot, phase: "failed", plan: void 0 };
      } finally {
        view.busy = false;
        paint();
      }
    },
    refresh() {
      if (view.verified && !view.busy) finishReload();
    }
  };
}
function routeText(snapshot) {
  if (!snapshot?.route) return "检查时自动读取配置、环境变量、Git/npm 和 Windows 静态系统代理；不猜测端口、不扫描。";
  if (snapshot.route.mode === "direct") return "路由：仅本次明确授权的直连；Git 失败后自动尝试官方 API + codeload 备用更新。";
  const source = String(snapshot.route.source ?? "");
  const label = source === "manual" ? "一次性手填" : source === "config" ? "产品配置" : source.startsWith("env:") ? "环境变量" : source === "git" ? "Git 配置" : source.startsWith("npm:") ? "npm 配置" : source === "windows" ? "Windows 静态系统代理" : "自动配置";
  return `路由：HTTP(S) 代理（${label}）。代理失效不会自动直连。`;
}
function bindSourceUpdateUI(root, deps) {
  const dialog = root.querySelector("#source-update-dialog");
  const trigger = root.querySelector("#source-update-button");
  if (!dialog || !trigger) return { setBoot(_value) {
  } };
  const find = (id) => dialog.querySelector(`#${id}`);
  const progress = find("source-update-progress"), route = find("source-update-route");
  const plan = find("source-update-plan"), recovery = find("source-update-recovery");
  const proxy = find("source-update-proxy"), direct = find("source-update-direct");
  const confirm = find("source-update-confirm"), check = find("source-update-check");
  const start = find("source-update-start"), close = find("source-update-close");
  const refresh = find("source-update-refresh");
  let lastPlanId;
  const controller = createSourceUpdateController(deps, (view) => {
    progress.textContent = view.message;
    dialog.dataset.busy = String(view.busy);
    route.textContent = routeText(view.snapshot);
    const currentPlan = view.snapshot?.phase === "ready" ? view.snapshot.plan : void 0;
    if (lastPlanId !== currentPlan?.id) confirm.checked = false;
    lastPlanId = currentPlan?.id;
    plan.hidden = !currentPlan;
    find("source-update-branch").textContent = currentPlan?.branch ?? "";
    find("source-update-target").textContent = currentPlan?.target ?? "";
    const ready = Boolean(currentPlan && !view.busy && !view.verified && !view.recovery && view.snapshot?.strictRestartSupported);
    start.hidden = !currentPlan;
    start.disabled = !ready || !confirm.checked;
    confirm.disabled = !ready;
    check.disabled = view.busy || view.verified || view.recovery || activePhase(view.snapshot?.phase) || view.snapshot?.phase === "manualRecovery";
    proxy.disabled = direct.disabled = view.busy || view.verified;
    close.disabled = view.busy;
    refresh.hidden = !view.verified;
    recovery.hidden = !view.recovery;
    recovery.textContent = RECOVERY;
    find("source-update-capability").textContent = view.snapshot && !view.snapshot.strictRestartSupported ? sourceUpdateReason("STRICT_RESTART_REQUIRED") : "";
  });
  trigger.addEventListener("click", () => {
    confirm.checked = false;
    if (!dialog.open) dialog.showModal();
    void controller.open();
  });
  close.addEventListener("click", () => {
    if (!controller.isBusy()) dialog.close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Tab" || event.key === "Escape") event.stopPropagation();
  });
  dialog.addEventListener("cancel", (event) => {
    if (controller.isBusy()) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    proxy.value = "";
    direct.checked = false;
    trigger.focus();
  });
  proxy.addEventListener("input", () => controller.invalidate());
  direct.addEventListener("change", () => controller.invalidate());
  confirm.addEventListener("change", () => {
    start.disabled = confirm.disabled || !confirm.checked;
  });
  check.addEventListener("click", () => {
    const value = proxy.value, allowDirect = direct.checked;
    proxy.value = "";
    direct.checked = false;
    void controller.check(value, allowDirect);
  });
  start.addEventListener("click", () => void controller.start(confirm.checked));
  refresh.addEventListener("click", () => controller.refresh());
  return {
    setBoot(value) {
      const boot = sourceUpdateBoot(value);
      const version = root.querySelector("#product-version");
      if (version) version.textContent = boot ? `v${boot.productVersion}` : "版本未知";
      find("source-update-current").textContent = boot ? `v${boot.productVersion} · ${boot.bootCommit?.slice(0, 12) ?? "源码提交未知"}` : "无法读取启动版本身份";
    }
  };
}

// src/dashboard/public/app-ui2.ts
function activateModal(modal, options = {}) {
  if (!modal) return;
  if (state.modalContext?.modal === modal) {
    focusModalInitialTarget(modal, options.initialFocus);
    return;
  }
  if (state.modalContext) {
    deactivateModal(state.modalContext.modal, { restoreFocus: false });
  }
  const inertEntries = collectModalBackground(modal);
  const returnFocus = options.returnFocus ?? document.activeElement;
  state.modalContext = {
    modal,
    returnFocus,
    inertEntries,
    previousRole: modal.getAttribute("role"),
    previousAriaModal: modal.getAttribute("aria-modal"),
    previousTabIndex: modal.getAttribute("tabindex")
  };
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  if (!modal.hasAttribute("tabindex")) modal.setAttribute("tabindex", "-1");
  if (modal !== els.modelConfigPanel && modal !== els.imageLightbox) {
    modal.classList.add("modal-interaction");
  }
  for (const entry of inertEntries) entry.node.inert = true;
  focusModalInitialTarget(modal, options.initialFocus);
}
function collectModalBackground(modal) {
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  let branch = modal;
  while (branch?.parentElement) {
    const parent = branch.parentElement;
    for (const node of Array.from(parent.children ?? [])) {
      if (node === branch || seen.has(node)) continue;
      seen.add(node);
      entries.push({ node, inert: Boolean(node.inert) });
    }
    branch = parent;
    if (parent === document.body) break;
  }
  return entries;
}
function focusModalInitialTarget(modal, selector) {
  requestAnimationFrame(() => {
    if (!modal || state.modalContext?.modal !== modal) return;
    if (modal.contains(document.activeElement)) return;
    const target = typeof selector === "string" ? modal.querySelector(selector) : modalFocusableElements(modal)[0];
    (target ?? modal).focus({ preventScroll: true });
  });
}
function deactivateModal(modal, options = {}) {
  const context = state.modalContext;
  if (!context || context.modal !== modal) return;
  state.modalContext = null;
  for (const entry of context.inertEntries) entry.node.inert = entry.inert;
  modal.classList.remove("modal-interaction");
  restoreModalAttribute(modal, "role", context.previousRole);
  restoreModalAttribute(modal, "aria-modal", context.previousAriaModal);
  restoreModalAttribute(modal, "tabindex", context.previousTabIndex);
  syncResponsiveNavigation();
  if (options.restoreFocus === false) return;
  const fallback = typeof options.fallbackFocus === "string" ? document.querySelector(options.fallbackFocus) : options.fallbackFocus;
  const target = context.returnFocus?.isConnected === false ? fallback : context.returnFocus ?? fallback;
  requestAnimationFrame(() => target?.focus?.({ preventScroll: true }));
}
function restoreModalAttribute(element, name, value) {
  if (!element) return;
  if (value === null || typeof value === "undefined") element.removeAttribute(name);
  else element.setAttribute(name, String(value));
}
function handleGlobalKeydown(event) {
  if (event.target instanceof HTMLOptionElement) return;
  const activeModal = state.modalContext?.modal;
  if (activeModal) {
    if (event.key === "Tab") {
      const focusables = modalFocusableElements(activeModal);
      const target = focusTrapTarget(focusables, document.activeElement, event.shiftKey);
      event.preventDefault();
      (target ?? activeModal).focus?.({ preventScroll: true });
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closeActiveModal(activeModal);
      return;
    }
    if (activeModal === els.imageLightbox && event.key === "ArrowLeft") {
      event.preventDefault();
      moveLightbox(-1);
    } else if (activeModal === els.imageLightbox && event.key === "ArrowRight") {
      event.preventDefault();
      moveLightbox(1);
    }
    return;
  }
  if (state.questionReviewMode && event.key === "Escape") {
    event.preventDefault();
    returnToQuestion();
    return;
  }
  if (event.key === "Escape") {
    if (state.modelPanelOpen) hideModelPanel();
    else if (state.settingsOpen) hideSettingsWorkspace();
    else if (state.responsiveView !== "conversation") setResponsiveView("conversation");
  }
}
function closeActiveModal(modal) {
  if (modal === els.modelConfigPanel) hideModelConfigPanel();
  else if (modal === els.imageLightbox) hideLightbox();
  else if (modal === els.shutdownPanel) hideShutdownPanel();
  else if (modal === els.contextPanel) hideContextConfirm();
  else if (modal === els.permissionConfirmPanel) hidePermissionConfirm();
  else if (modal === els.goalConfirmPanel) hideGoalConfirm();
  else if (modal === els.goalTextPanel) hideGoalTextPanel();
  else if (modal === els.approvalPanel) resolveApproval("cancel");
  else if (modal === els.questionPanel) cancelQuestion();
}
async function loadTrust(options = {}) {
  const result = await getJson("/api/trust", { signal: options.signal }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error), aborted: isAbortError(error) }));
  if (!result.ok) {
    if (!options.silent && !result.aborted) {
      showError(result.error ?? "无法读取工作区信任状态");
    }
    return result;
  }
  state.trust = result.trust ?? null;
  renderTrustPanel();
  return result;
}
async function loadSessions(options = {}) {
  const feedback = options.feedback === true;
  if (!feedback && state.sessionsLoading) {
    return null;
  }
  const request = beginScopedRequest("sessions");
  if (feedback) {
    setSessionsRefreshState("loading", "刷新中");
  }
  try {
    const result = await getJson("/api/sessions", { signal: request.signal });
    if (!isCurrentScopedRequest(request)) return result;
    if (!result.ok) {
      throw new Error(result.error ?? "刷新会话失败");
    }
    state.sessions = result.sessions ?? [];
    renderSessions();
    if (sessionsNeedRefresh()) {
      scheduleSessionsRefresh(4e3);
    }
    if (feedback) {
      setSessionsRefreshState("success", `已刷新 ${state.sessions.length} 个会话`);
    }
    return result;
  } catch (error) {
    if (isAbortError(error) || !isCurrentScopedRequest(request)) return null;
    if (feedback) {
      setSessionsRefreshState("error", "刷新失败");
    }
    showError(errorMessageOf(error) || "刷新会话失败");
    return { ok: false, error: errorMessageOf(error) };
  } finally {
    finishScopedRequest(request);
  }
}
async function restoreInitialSession() {
  if (state.currentSessionId) {
    return;
  }
  const sessionId = initialSessionId() || latestBackgroundSessionId();
  if (!sessionId) {
    return;
  }
  const listed = state.sessions.some((session) => session.id === sessionId);
  await openSession(sessionId, { restore: !listed });
}
function latestBackgroundSessionId() {
  return state.sessions.find((session) => session.backgroundVisible === true)?.id ?? "";
}
function initialSessionId() {
  try {
    const params = new URLSearchParams(window.location?.search ?? "");
    return params.get("sessionId") || window.localStorage?.getItem(CURRENT_SESSION_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}
function rememberCurrentSession(sessionId) {
  try {
    const id = String(sessionId ?? "").trim();
    if (id) {
      window.localStorage?.setItem(CURRENT_SESSION_STORAGE_KEY, id);
    } else {
      window.localStorage?.removeItem(CURRENT_SESSION_STORAGE_KEY);
    }
  } catch {
  }
}
function renderSessions() {
  const threadList = els.threadList;
  if (!threadList) return;
  threadList.innerHTML = "";
  const visibleSessions = state.sessions.filter((session) => sessionMatchesQuery(session, state.sessionSearchQuery));
  if (state.sessions.length === 0) {
    const empty = document.createElement("div");
    empty.className = "thread-meta";
    empty.textContent = "暂无历史任务";
    threadList.append(empty);
    syncThreadScrollbar();
    return;
  }
  if (visibleSessions.length === 0) {
    const empty = document.createElement("div");
    empty.className = "thread-meta";
    empty.textContent = "没有匹配的会话";
    threadList.append(empty);
    syncThreadScrollbar();
    return;
  }
  for (const session of visibleSessions) {
    const status = sessionStatusView(session);
    const title = session.title || "未命名任务";
    const meta = sessionMeta(session, status);
    const item = document.createElement("div");
    item.className = `thread-item${session.id === state.currentSessionId ? " active" : ""}`;
    item.dataset.tone = status.tone;
    item.innerHTML = `
      <button type="button" class="thread-open" title="${escapeAttribute(`${title} · ${status.label}`)}" aria-label="${escapeAttribute(`${title}，${status.label}${meta ? `，${meta}` : ""}`)}">
        <span class="thread-status-dot" aria-hidden="true"></span>
        <div class="thread-main">
          <div class="thread-title">${escapeHtml(title)}</div>
          <div class="thread-meta">${escapeHtml(meta)}</div>
        </div>
      </button>
      ${state.deleteConfirmSessionId === session.id ? `
          <div class="thread-delete-confirm">
            <div class="thread-delete-title">确认删除这个会话？</div>
            <div class="thread-delete-copy">历史记录和 transcript 分片会被删除，操作不可撤销。</div>
            <div class="thread-actions">
              <button type="button" class="thread-action" data-action="cancel-delete" data-session-id="${escapeHtml(session.id)}">保留</button>
              <button type="button" class="thread-action danger strong" data-action="confirm-delete" data-session-id="${escapeHtml(session.id)}" ${state.deletingSessions.has(session.id) ? "disabled" : ""}>确认删除</button>
            </div>
          </div>
        ` : `
          <div class="thread-actions">
            <button type="button" class="thread-action" data-action="copy-id" data-session-id="${escapeHtml(session.id)}" title="复制会话 ID">复制 ID</button>
            <button type="button" class="thread-action danger" data-action="delete" data-session-id="${escapeHtml(session.id)}" ${session.running ? "disabled" : ""} title="${session.running ? "会话运行中，结束后可删除" : "删除会话"}">删除</button>
          </div>
        `}
    `;
    item.querySelector(".thread-open")?.addEventListener("click", () => openSession(session.id));
    item.querySelectorAll("button[data-action]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        handleSessionAction(String(button.dataset.action ?? ""), String(button.dataset.sessionId ?? ""));
      });
    });
    threadList.append(item);
  }
  syncThreadScrollbar();
}
function bindThreadScrollbar() {
  const list = els.threadList;
  const bar = els.threadScrollbar;
  const thumb = els.threadScrollbarThumb;
  if (!(list instanceof HTMLElement) || !(bar instanceof HTMLElement) || !(thumb instanceof HTMLElement)) return;
  if (bar.dataset.bound === "true") return;
  bar.dataset.bound = "true";
  list.addEventListener("scroll", syncThreadScrollbar, { passive: true });
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => syncThreadScrollbar());
    observer.observe(list);
    if (els.threadScroller instanceof HTMLElement) observer.observe(els.threadScroller);
  }
  thumb.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    thumb.setPointerCapture(event.pointerId);
    bar.classList.add("is-dragging");
    bar.dataset.dragPointer = String(event.pointerId);
    bar.dataset.dragStartY = String(event.clientY);
    bar.dataset.dragStartScroll = String(list.scrollTop);
  });
  thumb.addEventListener("pointermove", (event) => {
    if (bar.dataset.dragPointer !== String(event.pointerId)) return;
    const overflow = Math.max(0, list.scrollHeight - list.clientHeight);
    const maxTop = Math.max(1, bar.clientHeight - thumb.offsetHeight);
    const delta = event.clientY - Number(bar.dataset.dragStartY);
    list.scrollTop = Number(bar.dataset.dragStartScroll) + delta / maxTop * overflow;
  });
  const endDrag = (event) => {
    if (bar.dataset.dragPointer !== String(event.pointerId)) return;
    delete bar.dataset.dragPointer;
    bar.classList.remove("is-dragging");
  };
  thumb.addEventListener("pointerup", endDrag);
  thumb.addEventListener("pointercancel", endDrag);
  bar.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target === thumb) return;
    const rect = bar.getBoundingClientRect();
    const ratio = rect.height <= 0 ? 0 : (event.clientY - rect.top) / rect.height;
    list.scrollTop = ratio * Math.max(0, list.scrollHeight - list.clientHeight);
  });
  bar.addEventListener("keydown", (event) => {
    const page = Math.max(48, Math.round(list.clientHeight * 0.85));
    if (event.key === "ArrowDown") list.scrollTop += 48;
    else if (event.key === "ArrowUp") list.scrollTop -= 48;
    else if (event.key === "PageDown") list.scrollTop += page;
    else if (event.key === "PageUp") list.scrollTop -= page;
    else if (event.key === "Home") list.scrollTop = 0;
    else if (event.key === "End") list.scrollTop = list.scrollHeight;
    else return;
    event.preventDefault();
  });
  syncThreadScrollbar();
}
function syncThreadScrollbar() {
  const list = els.threadList;
  const bar = els.threadScrollbar;
  const thumb = els.threadScrollbarThumb;
  const scroller = els.threadScroller;
  if (!(list instanceof HTMLElement) || !(bar instanceof HTMLElement) || !(thumb instanceof HTMLElement)) return;
  const overflow = list.scrollHeight - list.clientHeight;
  const needed = overflow > 1;
  bar.hidden = !needed;
  bar.setAttribute("aria-hidden", needed ? "false" : "true");
  if (scroller instanceof HTMLElement) scroller.classList.toggle("has-overflow", needed);
  if (!needed) return;
  const track = bar.clientHeight;
  const thumbHeight = Math.max(28, Math.min(track, Math.round(list.clientHeight / list.scrollHeight * track)));
  const maxTop = Math.max(0, track - thumbHeight);
  const top = maxTop === 0 ? 0 : Math.round(list.scrollTop / overflow * maxTop);
  thumb.style.height = `${thumbHeight}px`;
  thumb.style.transform = `translateY(${top}px)`;
  bar.setAttribute("aria-valuemax", String(Math.round(overflow)));
  bar.setAttribute("aria-valuenow", String(Math.round(list.scrollTop)));
}
function clearContentSearch() {
  state.contentSearch = {
    query: "",
    status: "idle",
    hits: [],
    unreadable: 0,
    truncated: false,
    error: "",
    pendingJump: state.contentSearch.pendingJump
  };
  renderContentSearchResults();
}
async function searchSessionContent() {
  const query = String(els.sessionSearch?.value ?? "").trim();
  state.sessionSearchQuery = query;
  renderSessions();
  if (!query) {
    clearContentSearch();
    return;
  }
  const request = beginScopedRequest("content-search", query);
  state.contentSearch = {
    query,
    status: "loading",
    hits: [],
    unreadable: 0,
    truncated: false,
    error: "",
    pendingJump: null
  };
  renderContentSearchResults();
  const result = await getJson(`/api/sessions/search?${new URLSearchParams({ q: query })}`, { signal: request.signal }).catch((error) => ({
    ok: false,
    error: error instanceof Error ? error.message : String(error),
    aborted: isAbortError(error)
  }));
  if (!isCurrentScopedRequest(request)) return;
  finishScopedRequest(request);
  if (result.aborted) return;
  if (!result.ok) {
    state.contentSearch.status = "error";
    state.contentSearch.error = String(result.error ?? "搜索记录失败");
    renderContentSearchResults();
    return;
  }
  state.contentSearch = {
    query,
    status: "done",
    hits: Array.isArray(result.hits) ? result.hits : [],
    unreadable: Number(result.unreadable) || 0,
    truncated: result.truncated === true,
    error: "",
    pendingJump: null
  };
  renderContentSearchResults();
}
function renderContentSearchResults() {
  const root = els.contentSearchResults;
  if (!(root instanceof HTMLElement)) return;
  const search = state.contentSearch;
  if (search.status === "idle") {
    root.classList.add("hidden");
    root.replaceChildren();
    return;
  }
  root.classList.remove("hidden");
  root.replaceChildren();
  const status = document.createElement("div");
  status.className = "content-search-status";
  if (search.status === "loading") {
    status.textContent = "正在搜索记录…";
    root.append(status);
    return;
  }
  if (search.status === "error") {
    status.textContent = search.error || "搜索记录失败";
    root.append(status);
    return;
  }
  const notes = [];
  notes.push(search.hits.length > 0 ? `记录里找到 ${search.hits.length} 处` : "记录里没有找到");
  if (search.unreadable > 0) notes.push(`${search.unreadable} 个会话无法读取`);
  if (search.truncated) notes.push("结果已截断");
  status.textContent = notes.join(" · ");
  root.append(status);
  for (const hit of search.hits) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "content-search-hit";
    button.innerHTML = `
      <span class="content-search-title">${escapeHtml(hit.title || "未命名任务")}</span>
      <span class="content-search-excerpt">${escapeHtml(`${hit.role === "assistant" ? "Ant Code" : "你"} · ${hit.excerpt}`)}</span>
    `;
    button.addEventListener("click", () => {
      void openContentSearchHit(hit);
    });
    root.append(button);
  }
}
async function openContentSearchHit(hit) {
  state.contentSearch.pendingJump = hit;
  if (state.currentSessionId === hit.sessionId && revealContentSearchNode(hit)) {
    state.contentSearch.pendingJump = null;
    return;
  }
  await openSession(hit.sessionId);
}
async function revealContentSearchHit() {
  const hit = state.contentSearch.pendingJump;
  if (!hit || state.currentSessionId !== hit.sessionId) return;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    if (revealContentSearchNode(hit)) {
      state.contentSearch.pendingJump = null;
      return;
    }
    if (!state.transcriptPaging.hasMore) break;
    await loadOlderTranscript();
  }
  state.contentSearch.pendingJump = null;
  announceStatus("这条记录不在当前已载入的页面里");
}
function revealContentSearchNode(hit) {
  const transcript = els.transcript;
  if (!(transcript instanceof HTMLElement)) return false;
  const core = hit.excerpt.replace(/^…/, "").replace(/…$/, "").trim();
  const selector = hit.role === "assistant" ? ".message.assistant" : ".message.user";
  const node = Array.from(transcript.querySelectorAll(selector)).find((item) => {
    const text = item.textContent?.replace(/\s+/g, " ") ?? "";
    return core ? text.includes(core) : false;
  });
  if (!(node instanceof HTMLElement)) return false;
  const delta = node.getBoundingClientRect().top - transcript.getBoundingClientRect().top;
  transcript.scrollTo({ top: Math.max(0, transcript.scrollTop + delta - 24), behavior: "auto" });
  transcript.querySelectorAll(".prompt-jump-target").forEach((item) => item.classList.remove("prompt-jump-target"));
  node.classList.add("prompt-jump-target");
  state.transcriptFollowing = false;
  updateTranscriptJump();
  return true;
}
function sessionMatchesQuery(session, query) {
  const needle = String(query ?? "").trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return [session.title, session.id, session.model, session.status].some((value) => String(value ?? "").toLowerCase().includes(needle));
}
function sessionMeta(session, status = sessionStatusView(session)) {
  const parts = [
    Number(session.queueLength ?? 0) > 0 ? `${session.queueLength} 排队` : null,
    status.detail,
    session.model || null,
    formatTime(session.modifiedAt)
  ].filter(Boolean);
  return parts.join(" · ");
}
function sessionStatusView(session) {
  const raw = String(session.status ?? "").toLowerCase();
  if (session.running === true) {
    return { label: "运行中", tone: "running", detail: Number(session.queueLength ?? 0) > 0 ? "有排队" : "" };
  }
  if (session.backgroundVisible) {
    const kinds = Array.isArray(session.backgroundKinds) ? session.backgroundKinds : [];
    if (kinds.includes("terminal") && !kinds.includes("subagent")) {
      return { label: "终端后台", tone: "background", detail: Number(session.backgroundCount ?? 0) > 1 ? `${session.backgroundCount} 个任务` : "" };
    }
    if (kinds.includes("terminal")) {
      return { label: "后台运行", tone: "background", detail: Number(session.backgroundCount ?? 0) > 1 ? `${session.backgroundCount} 个任务` : "" };
    }
    return { label: "子智能体后台", tone: "background", detail: Number(session.backgroundCount ?? 0) > 1 ? `${session.backgroundCount} 个任务` : "" };
  }
  if (raw === "guided" || raw.includes("引导")) {
    return { label: "引导中", tone: "running", detail: "" };
  }
  if (Number(session.queueLength ?? 0) > 0) {
    return { label: "排队中", tone: "waiting", detail: "" };
  }
  if (["failed", "error"].includes(raw) || raw.endsWith("_error") || raw.includes("失败")) {
    return { label: "失败", tone: "error", detail: "" };
  }
  if (["paused", "running"].includes(raw)) {
    return { label: "已暂停", tone: "warning", detail: "无实时任务" };
  }
  if (["interrupted", "cancelled"].includes(raw) || raw.includes("中断")) {
    return { label: "已中断", tone: "warning", detail: "" };
  }
  if (["completed", "done"].includes(raw) || raw.includes("完成")) {
    return { label: "完成", tone: "done", detail: "" };
  }
  if (session.active) {
    return { label: "已打开", tone: "active", detail: "" };
  }
  return { label: "历史", tone: "idle", detail: raw && raw !== "unknown" ? session.status : "" };
}
function toggleSidebar() {
  setSidebarCollapsed(!state.sidebarCollapsed);
}
function setSidebarCollapsed(collapsed) {
  state.sidebarCollapsed = Boolean(collapsed);
  document.body.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
  els.collapseSidebar.textContent = state.sidebarCollapsed ? "›" : "‹";
  els.collapseSidebar.title = state.sidebarCollapsed ? "展开会话栏" : "收起会话栏";
  els.collapseSidebar.setAttribute("aria-label", els.collapseSidebar.title);
  setPreviewWidth(state.previewPreferredWidth, { updatePreference: false });
}
function sessionsNeedRefresh() {
  return state.sessions.some(
    (session) => session.running || session.backgroundVisible || Number(session.queueLength) > 0
  );
}
function scheduleSessionsRefresh(delayMs = 800) {
  const normalizedDelay = Math.max(0, Number(delayMs) || 0);
  const dueAt = Date.now() + normalizedDelay;
  if (state.sessionsRefreshTimer && state.sessionsRefreshDueAt <= dueAt) {
    return;
  }
  if (state.sessionsRefreshTimer) {
    clearTimeout(state.sessionsRefreshTimer);
  }
  state.sessionsRefreshDueAt = dueAt;
  state.sessionsRefreshTimer = setTimeout(() => {
    state.sessionsRefreshTimer = null;
    state.sessionsRefreshDueAt = 0;
    loadSessions().catch(() => null);
  }, normalizedDelay);
}
function handleSessionAction(action, sessionId) {
  if (!sessionId) {
    return;
  }
  if (action === "delete") {
    state.deleteConfirmSessionId = sessionId;
    renderSessions();
    return;
  }
  if (action === "cancel-delete") {
    state.deleteConfirmSessionId = "";
    renderSessions();
    return;
  }
  if (action === "confirm-delete") {
    deleteSession(sessionId);
    return;
  }
  if (action === "copy-id") {
    copySessionId(sessionId);
  }
}
async function openSession(id, options = {}) {
  state.turnRequest = null;
  const request = beginScopedRequest("session", id);
  cancelScopedRequest("transcript");
  cancelScopedRequest("file");
  els.runStatus.textContent = "加载会话";
  let result;
  try {
    result = await getJson(`/api/sessions/${encodeURIComponent(id)}`, { signal: request.signal });
  } catch (error) {
    if (!isAbortError(error) && isCurrentScopedRequest(request) && options.restore !== true) {
      showError(errorMessageOf(error) || "无法读取会话");
    }
    finishScopedRequest(request);
    return;
  }
  if (!isCurrentScopedRequest(request)) return;
  finishScopedRequest(request);
  if (!result.ok) {
    if (options.restore !== true) {
      showError(typeof result.error === "string" ? result.error : result.error ?? "无法读取会话");
    }
    return;
  }
  const loadedSession = result.session;
  if (!loadedSession) {
    if (options.restore !== true) {
      showError("无法读取会话");
    }
    return;
  }
  state.currentSessionId = id;
  state.highPerformanceMode = readHighPerformanceMode(id);
  applyGoalSnapshot(loadedSession.goal, { permissionMode: loadedSession.permission?.mode ?? "plan" });
  state.running = loadedSession.active === true && loadedSession.running === true;
  rememberCurrentSession(id);
  disconnectEvents();
  hideApproval();
  hideQuestion();
  hideContextConfirm();
  clearTranscript();
  resetLiveStatus();
  state.queue = [];
  state.queueCancelling.clear();
  state.backgroundCancelling.clear();
  clearPendingGuide();
  state.activeTurnId = "";
  resetEventReplayState();
  state.deleteConfirmSessionId = "";
  renderQueuePanel();
  state.models = markCurrentModel(state.models, loadedSession.sessionStatus?.model ?? loadedSession.model);
  state.sessionStatus = null;
  updateSessionStatus(loadedSession.sessionStatus ?? {
    model: loadedSession.model,
    context: isPlainObject(loadedSession.context) ? loadedSession.context : null
  });
  updateSendButton();
  resetTurnChangeStats();
  state.previewPath = "";
  state.followFiles = true;
  state.fileCategory = "process";
  applySessionFiles(Array.isArray(loadedSession.files) ? loadedSession.files : [], { force: true });
  els.runStatus.textContent = loadedSession.status || "历史";
  setTranscriptPaging(loadedSession.transcriptPage);
  renderTranscriptMessages(loadedSession.transcript ?? []);
  renderSessionFailure(loadedSession.failure);
  if (state.contentSearch.pendingJump?.sessionId === id) {
    await revealContentSearchHit();
  } else {
    scrollTranscript({ force: true });
  }
  const hasBackground = restoreBackgroundSnapshot(loadedSession.backgroundSnapshot);
  if (loadedSession.active && loadedSession.running) {
    rememberEventCursor(loadedSession.eventCursor);
    ensureEventsConnected(id);
    els.runStatus.textContent = loadedSession.status === "引导中" ? "引导中" : "运行中";
    setLiveTitle(loadedSession.status === "引导中" ? "正在按引导继续" : "正在恢复运行中的任务");
    state.running = true;
    updateSendButton();
  } else if (loadedSession.active && hasBackground) {
    rememberEventCursor(loadedSession.eventCursor);
    ensureEventsConnected(id);
    applyIdleRunStatus("完成");
    updateSendButton();
  }
  renderSessions();
}
function restoreBackgroundSnapshot(snapshot) {
  if (!isPlainObject(snapshot) || !Array.isArray(snapshot.groups)) {
    return false;
  }
  reconcileBackgroundSubagentSnapshot(snapshot.groups);
  return state.backgroundSubagents.size > 0;
}
async function deleteSession(sessionId) {
  if (!sessionId || state.deletingSessions.has(sessionId)) {
    return;
  }
  state.deletingSessions.add(sessionId);
  renderSessions();
  const result = await deleteJson(`/api/sessions/${encodeURIComponent(sessionId)}`).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  state.deletingSessions.delete(sessionId);
  state.deleteConfirmSessionId = "";
  if (!result.ok) {
    showError(result.error ?? "删除会话失败");
    renderSessions();
    return;
  }
  saveHighPerformanceMode(sessionId, false);
  if (state.currentSessionId === sessionId) {
    newTask();
    rememberCurrentSession(null);
  }
  await loadSessions();
}
function setSessionsRefreshState(tone, message = "") {
  if (state.sessionsStatusTimer) {
    clearTimeout(state.sessionsStatusTimer);
    state.sessionsStatusTimer = null;
  }
  state.sessionsLoading = tone === "loading";
  els.refreshSessions.disabled = state.sessionsLoading;
  els.refreshSessions.dataset.state = tone;
  els.refreshSessions.textContent = tone === "success" ? "✓" : tone === "error" ? "!" : "↻";
  els.refreshSessions.title = message || "刷新";
  if (els.sessionsStatus) {
    els.sessionsStatus.textContent = message;
    els.sessionsStatus.dataset.tone = tone;
  }
  if (tone === "success" || tone === "error") {
    state.sessionsStatusTimer = setTimeout(() => {
      els.refreshSessions.dataset.state = "idle";
      els.refreshSessions.textContent = "↻";
      els.refreshSessions.title = "刷新";
      if (els.sessionsStatus) {
        els.sessionsStatus.textContent = "";
        els.sessionsStatus.dataset.tone = "idle";
      }
      state.sessionsStatusTimer = null;
    }, 1800);
  }
}
async function copySessionId(sessionId) {
  try {
    await navigator.clipboard.writeText(sessionId);
    appendActivity({
      title: "会话 ID 已复制",
      detail: sessionId,
      severity: "success",
      collapsed: true
    });
  } catch {
    showError("复制会话 ID 失败");
  }
}
function newTask() {
  cancelScopedRequest("session");
  cancelScopedRequest("transcript");
  cancelScopedRequest("file");
  state.turnRequest = null;
  state.currentSessionId = null;
  state.highPerformanceMode = false;
  saveHighPerformanceMode(null, false);
  applyGoalSnapshot(null, { permissionMode: "plan" });
  state.running = false;
  rememberCurrentSession(null);
  disconnectEvents();
  hideApproval();
  hideQuestion();
  hideContextConfirm();
  clearTranscript();
  state.files = [];
  state.previewPath = "";
  state.followFiles = true;
  state.fileCategory = "process";
  state.queue = [];
  state.queueCancelling.clear();
  state.backgroundCancelling.clear();
  state.completedActivities = [];
  clearPendingGuide();
  state.activeTurnId = "";
  resetEventReplayState();
  state.deleteConfirmSessionId = "";
  resetLiveStatus();
  resetTurnChangeStats();
  restoreNewTaskModelState();
  clearAttachments();
  renderQueuePanel();
  renderFiles();
  resetPreview();
  els.runStatus.textContent = "空闲";
  updateSendButton();
  resizePromptInput();
  els.promptInput.focus();
  refreshNewTaskModelState().catch(() => null);
}
function rememberNewTaskModelState() {
  state.newTaskModelState = {
    models: normalizeModels(state.models),
    gatewayConfig: normalizeGatewayConfig(state.gatewayConfig),
    gatewayProfiles: normalizeGatewayProfiles(state.gatewayProfiles),
    agentModelTiers: normalizeAgentModelTiers(state.agentModelTiers),
    visionAgent: normalizeVisionAgent(state.visionAgent),
    sessionStatus: {
      ...state.sessionStatus ?? emptySessionStatus,
      context: state.sessionStatus?.context ? { ...state.sessionStatus.context } : null
    }
  };
}
function restoreNewTaskModelState() {
  const snapshot = state.newTaskModelState;
  if (!snapshot) {
    return;
  }
  state.models = normalizeModels(snapshot.models);
  state.gatewayConfig = normalizeGatewayConfig(snapshot.gatewayConfig);
  state.gatewayProfiles = normalizeGatewayProfiles(snapshot.gatewayProfiles);
  state.agentModelTiers = normalizeAgentModelTiers(snapshot.agentModelTiers);
  state.visionAgent = normalizeVisionAgent(snapshot.visionAgent);
  state.sessionStatus = null;
  updateSessionStatus(snapshot.sessionStatus);
}
async function refreshNewTaskModelState() {
  const result = await getJson(statusUrl());
  if (!result.ok || state.currentSessionId) {
    return;
  }
  state.models = normalizeModels(result.models);
  state.gatewayConfig = normalizeGatewayConfig(result.gatewayConfig);
  state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
  state.agentModelTiers = normalizeAgentModelTiers(result.agentModelTiers);
  state.visionAgent = normalizeVisionAgent(result.visionAgent);
  updateConfigRevisions(result);
  state.sessionStatus = null;
  updateSessionStatus({
    ...result.sessionStatus,
    providerId: result.sessionStatus?.providerId ?? result.gatewayConfig?.activeProfileId ?? ""
  });
  rememberNewTaskModelState();
}
async function addAttachmentFiles(files) {
  const list = Array.from(files ?? []).filter((file) => file instanceof File);
  if (list.length === 0) {
    return;
  }
  let ignoredUnknown = 0;
  for (const file of list) {
    const kind = classifyComposerFile(file);
    if (kind === "image") {
      const imageCount = state.attachments.filter((item) => item.type !== "document").length;
      if (imageCount >= MAX_IMAGE_ATTACHMENTS) {
        showError(`最多可附加 ${MAX_IMAGE_ATTACHMENTS} 张图片`);
        continue;
      }
      if (file.size > MAX_IMAGE_ATTACHMENT_BYTES) {
        showError(`${file.name || "图片"} 超过 8MB，暂不发送`);
        continue;
      }
      try {
        state.attachments.push(await readImageAttachment(file));
      } catch (error) {
        showError(errorMessageOf(error) || "读取图片失败");
      }
      continue;
    }
    if (kind === "document") {
      const documentCount = state.attachments.filter((item) => item.type === "document").length;
      if (documentCount >= MAX_DOCUMENT_ATTACHMENTS) {
        showError(`最多可附加 ${MAX_DOCUMENT_ATTACHMENTS} 个文档`);
        continue;
      }
      if (file.size > MAX_DOCUMENT_ATTACHMENT_BYTES) {
        showError(`${file.name || "文档"} 超过 40MB，暂不发送`);
        continue;
      }
      try {
        state.attachments.push(await readDocumentAttachment(file));
      } catch (error) {
        showError(errorMessageOf(error) || "读取文档失败");
      }
      continue;
    }
    ignoredUnknown += 1;
  }
  if (ignoredUnknown > 0) {
    showError("回形针只接收图片和 PDF / Word / Excel / PPT / 文本，不支持旧版 .doc .xls .ppt");
  }
  renderAttachmentStrip();
  updateSendButton();
}
function classifyComposerFile(file) {
  const name = String(file.name ?? "");
  const ext = name.includes(".") ? `.${name.split(".").pop()?.toLowerCase() ?? ""}` : "";
  const mime = String(file.type ?? "").toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext) || mime === "image/png" || mime === "image/jpeg" || mime === "image/gif" || mime === "image/webp") {
    return "image";
  }
  if (DOCUMENT_EXTENSIONS.has(ext) || mime === "application/pdf") {
    return "document";
  }
  return "unsupported";
}
function readImageAttachment(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("error", () => reject(new Error("读取图片失败")));
    reader.addEventListener("load", () => {
      const dataUrl = String(reader.result ?? "");
      const match = dataUrl.match(/^data:([^;,]+);base64,([\s\S]+)$/);
      if (!match) {
        reject(new Error("图片格式无法作为附件发送"));
        return;
      }
      resolve({
        id: `attachment-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        type: "image",
        name: file.name || "image",
        mimeType: /^(image\/(png|jpeg|gif|webp))$/i.test(match[1]) ? match[1].toLowerCase() : imageMimeFromName(file.name),
        size: file.size,
        data: match[2],
        previewUrl: dataUrl
      });
    });
    reader.readAsDataURL(file);
  });
}
function readDocumentAttachment(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("error", () => reject(new Error("读取文档失败")));
    reader.addEventListener("load", () => {
      const dataUrl = String(reader.result ?? "");
      const match = dataUrl.match(/^data:([^;,]+);base64,([\s\S]+)$/);
      if (!match) {
        reject(new Error("文档格式无法作为附件发送"));
        return;
      }
      resolve({
        id: `attachment-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        type: "document",
        name: file.name || "document",
        mimeType: match[1] || file.type || "application/octet-stream",
        size: file.size,
        data: match[2],
        previewUrl: ""
      });
    });
    reader.readAsDataURL(file);
  });
}
function renderAttachmentStrip() {
  if (!els.attachmentStrip) {
    return;
  }
  els.attachmentStrip.innerHTML = "";
  els.attachmentStrip.classList.toggle("hidden", state.attachments.length === 0);
  for (const attachment of state.attachments) {
    const item = document.createElement("div");
    item.className = "attachment-chip";
    const isDocument = attachment.type === "document";
    const label = attachment.name || (isDocument ? "文档" : "图片");
    const preview = isDocument || !attachment.previewUrl ? `<span class="attachment-chip-file">${escapeHtml(documentChipLabel(attachment.name))}</span>` : `<img alt="" src="${attachment.previewUrl}" />`;
    item.innerHTML = `
      ${preview}
      <span>${escapeHtml(label)}</span>
      <button type="button" aria-label="移除 ${escapeHtml(label)}">×</button>
    `;
    item.querySelector("button").addEventListener("click", () => {
      state.attachments = state.attachments.filter((candidate) => candidate.id !== attachment.id);
      renderAttachmentStrip();
      updateSendButton();
    });
    if (isDocument && /\.pdf$/i.test(label)) {
      const range = document.createElement("div");
      range.className = "attachment-page-range";
      const hint = document.createElement("p");
      hint.className = "attachment-page-range-hint";
      hint.textContent = "不填则扫描件只识别前几页；全量视觉请填写结束页";
      range.append(hint);
      for (const [key, labelText, placeholder] of [["pageStart", "起始页", "1"], ["pageEnd", "结束页", "末页"]]) {
        const field = document.createElement("label");
        field.className = "attachment-page-field";
        const caption = document.createElement("span");
        caption.textContent = labelText;
        const input = document.createElement("input");
        input.type = "number";
        input.min = "1";
        input.step = "1";
        input.placeholder = placeholder;
        input.title = key === "pageEnd" ? "扫描件不填则只视觉识别前几页；全量视觉请填写结束页" : "不填则从第 1 页开始";
        input.setAttribute("aria-label", `${label} ${labelText}`);
        input.value = attachment[key] === void 0 ? "" : String(attachment[key]);
        input.addEventListener("input", () => {
          attachment[key] = input.value ? Number(input.value) : void 0;
        });
        field.append(caption);
        field.append(input);
        range.append(field);
      }
      item.append(range);
    }
    els.attachmentStrip.append(item);
  }
}
function documentChipLabel(name) {
  const ext = String(name ?? "").split(".").pop()?.toUpperCase() ?? "FILE";
  return ext.slice(0, 4);
}
function imageMimeFromName(name) {
  const extension = name.split(".").pop()?.toLowerCase();
  return { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" }[extension ?? ""] || "application/octet-stream";
}
function attachmentPayload(attachment) {
  return {
    type: attachment.type === "document" ? "document" : "image",
    name: attachment.name,
    mimeType: attachment.mimeType,
    size: attachment.size,
    data: attachment.data,
    pageStart: attachment.pageStart,
    pageEnd: attachment.pageEnd
  };
}
function clearAttachments() {
  state.attachments = [];
  if (els.attachmentInput) {
    els.attachmentInput.value = "";
  }
  renderAttachmentStrip();
}
function attachmentSignature(attachments = []) {
  return JSON.stringify(attachments.map((item) => [item.id, item.name, item.mimeType, item.size, item.pageStart, item.pageEnd]));
}
function composerHasOutboundContent() {
  return Boolean(els.promptInput?.value?.trim()) || state.attachments.length > 0;
}
async function sendPrompt() {
  if (state.turnSubmitting) {
    return;
  }
  if (currentSessionNeedsModelSelection()) {
    showError("请先重新选择模型来源和模型");
    return;
  }
  const prompt = els.promptInput.value.trim();
  const attachments = state.attachments.slice();
  if (!prompt && attachments.length === 0) {
    return;
  }
  if (!state.trust?.trusted) {
    showTrustPanel();
    return;
  }
  const submittedSessionId = state.currentSessionId ?? null;
  const submittedPrompt = prompt;
  const submittedAttachments = attachmentSignature(attachments);
  state.turnSubmitting = true;
  updateSendButton();
  els.runStatus.textContent = state.running ? "已排队" : "启动中";
  const quickMode = !state.highPerformanceMode && !state.goal.enabled;
  const turnRequest = stableTurnRequest(prompt, attachments, quickMode);
  let result;
  try {
    result = await postJson("/api/turns", {
      requestId: turnRequest.id,
      prompt,
      attachments: attachments.map(attachmentPayload),
      sessionId: submittedSessionId,
      clientId: submittedSessionId ? void 0 : dashboardClientId(),
      permissionMode: state.permissionMode,
      quickMode,
      goalMode: state.goal.enabled === true,
      goalText: state.goal.enabled ? state.goal.text : void 0,
      clientPreviousPermissionMode: state.goal.enabled ? state.goal.previousPermissionMode : void 0
    }, { timeoutMs: DASHBOARD_TURN_START_TIMEOUT_MS });
  } catch (error) {
    result = { ok: false, error: errorMessageOf(error) };
  } finally {
    state.turnSubmitting = false;
    updateSendButton();
  }
  const sessionChanged = (state.currentSessionId ?? null) !== submittedSessionId;
  const draftUnchanged = els.promptInput.value.trim() === submittedPrompt && attachmentSignature(state.attachments) === submittedAttachments;
  if (sessionChanged) {
    return;
  }
  if (!result.ok) {
    if (Number.isFinite(Number(result.status))) {
      state.turnRequest = null;
    }
    if (result.trust) {
      state.trust = result.trust;
      renderTrustPanel();
    }
    showError(result.error ?? "任务启动失败");
    els.runStatus.textContent = result.status === 403 ? "待信任" : "失败";
    updateSendButton();
    return;
  }
  state.turnRequest = null;
  if (draftUnchanged) {
    els.promptInput.value = "";
    resizePromptInput();
    clearAttachments();
  }
  state.queue = result.queue ?? state.queue;
  state.running = result.running === true || state.running;
  applyGoalSnapshot(result.goal ?? state.goal, { permissionMode: result.permission?.mode ?? state.permissionMode });
  updateSessionStatus(result.sessionStatus);
  updateTurnChangeStats(result.changeStats, { replace: true });
  renderQueuePanel();
  if (result.running === true) {
    els.runStatus.textContent = "运行中";
    setLiveTitle("正在处理你的任务");
  }
  updateSendButton();
  const previousSessionId = state.currentSessionId;
  if (!previousSessionId && result.sessionId) saveDraftHighPerformanceMode(result.sessionId);
  state.currentSessionId = result.sessionId ?? null;
  rememberCurrentSession(result.sessionId ?? null);
  if (previousSessionId !== result.sessionId) {
    resetEventReplayState();
  }
  rememberEventCursor(result.eventCursor);
  if (result.sessionId) {
    ensureEventsConnected(result.sessionId);
  }
  await loadSessions();
}
function stableTurnRequest(prompt, attachments, quickMode) {
  const signature = JSON.stringify({
    prompt,
    sessionId: state.currentSessionId,
    permissionMode: state.permissionMode,
    quickMode,
    attachments: attachments.map((item) => [item.id, item.name, item.mimeType, item.size, item.pageStart, item.pageEnd])
  });
  if (state.turnRequest?.signature === signature) {
    return state.turnRequest;
  }
  const request = { id: dashboardRequestId(), signature };
  state.turnRequest = request;
  return request;
}
function dashboardRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  }
  return `turn-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
function dashboardClientId() {
  if (state.dashboardClientId) return state.dashboardClientId;
  try {
    const stored = sessionStorage.getItem(DASHBOARD_CLIENT_STORAGE_KEY);
    if (stored) {
      state.dashboardClientId = stored;
      return stored;
    }
  } catch {
  }
  const clientId = `dashboard-${dashboardRequestId()}`;
  state.dashboardClientId = clientId;
  try {
    sessionStorage.setItem(DASHBOARD_CLIENT_STORAGE_KEY, clientId);
  } catch {
  }
  return clientId;
}
function statusUrl() {
  return `/api/status?clientId=${encodeURIComponent(dashboardClientId())}`;
}
async function interruptTurn() {
  if (!state.currentSessionId) {
    return;
  }
  els.sendButton.disabled = true;
  els.sendButton.textContent = "中断中";
  const result = await postJson("/api/turns/interrupt", {
    sessionId: state.currentSessionId,
    reason: "user"
  }, { timeoutMs: DASHBOARD_INTERRUPT_TIMEOUT_MS }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  els.sendButton.disabled = false;
  if (!result.ok) {
    showError(result.error ?? "中断失败");
  }
  updateSessionStatus(result.sessionStatus);
  updateSendButton();
}
async function guideTurn(queueItemId = "") {
  const source = guideSource(queueItemId);
  if (!source || !state.currentSessionId || !state.running || state.guideSubmitting) {
    return;
  }
  const clientId = `guide-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  state.guideSubmitting = true;
  setPendingGuide({
    clientId,
    sessionId: state.currentSessionId,
    phase: "registering",
    preview: source.preview
  });
  hideApproval();
  hideQuestion();
  els.runStatus.textContent = "引导中";
  setLiveTitle("正在登记引导");
  const result = await postJson("/api/turns/guide", {
    sessionId: state.currentSessionId,
    guidance: source.guidance,
    queueItemId: source.queueItemId,
    permissionMode: state.permissionMode
  }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  state.guideSubmitting = false;
  if (!result.ok) {
    if (state.pendingGuide?.clientId === clientId) {
      clearPendingGuide();
    } else {
      renderQueuePanel();
    }
    showError(result.error ?? "引导失败");
    return;
  }
  els.promptInput.value = "";
  state.queue = result.queue ?? state.queue;
  updateSessionStatus(result.sessionStatus);
  hideApproval();
  hideQuestion();
  setPendingGuide({
    clientId,
    sessionId: state.currentSessionId,
    phase: result.stopped ? "stopped" : "registered",
    preview: source.preview
  });
  syncGuideButton();
}
async function cancelQueuedTurn(queueItemId) {
  if (!queueItemId || !state.currentSessionId || state.queueCancelling.has(queueItemId)) {
    return;
  }
  state.queueCancelling.add(queueItemId);
  renderQueuePanel();
  const result = await postJson("/api/turns/queue/cancel", {
    sessionId: state.currentSessionId,
    queueItemId
  }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  state.queueCancelling.delete(queueItemId);
  if (!result.ok) {
    showError(result.error ?? "取消排队失败");
    renderQueuePanel();
    return;
  }
  state.queue = result.queue ?? state.queue.filter((item) => item.id !== queueItemId);
  updateSessionStatus(result.sessionStatus);
  if (result.item?.kind === "guide" && state.pendingGuide?.phase !== "continuing") {
    clearPendingGuide();
  } else {
    renderQueuePanel();
  }
  syncGuideButton();
}

// src/dashboard/public/markdown.ts
var renderInstanceCounter = 0;
var MAX_INLINE_DATA_IMAGE_BYTES = 2 * 1024 * 1024;
var LOCAL_FILE_EXTENSIONS3 = /* @__PURE__ */ new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "pdf",
  "md",
  "markdown",
  "txt",
  "log",
  "json",
  "csv",
  "tsv",
  "yaml",
  "yml",
  "js",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "jsx",
  "css",
  "html",
  "xml",
  "py",
  "ps1",
  "cmd",
  "sh",
  "java",
  "c",
  "cpp",
  "h",
  "hpp",
  "cs",
  "go",
  "rs",
  "php",
  "rb",
  "sql",
  "toml",
  "ini",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx"
]);
function renderMarkdown(value, options = {}) {
  const blocks = parseMarkdownBlocks(value);
  if (blocks.length === 0) {
    return "";
  }
  const context = createRenderContext(blocks, value, options);
  const body = blocks.map((block) => renderBlock(block, context)).join("");
  return context.includeToc ? `${renderToc(context.headings)}${body}` : body;
}
function parseMarkdownBlocks(value) {
  const lines = String(value ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let paragraph = [];
  let list = null;
  let code = null;
  let math = null;
  function flushParagraph() {
    if (paragraph.length > 0) {
      blocks.push({ type: "paragraph", text: paragraph.join("\n") });
      paragraph = [];
    }
  }
  function flushList() {
    if (list?.items?.length) {
      blocks.push(list);
    }
    list = null;
  }
  function flushOpenText() {
    flushParagraph();
    flushList();
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = line.match(/^```([^`]*)\s*$/);
    const mathFence = line.match(/^\s*\$\$\s*$/);
    if (math) {
      if (mathFence) {
        blocks.push(math);
        math = null;
      } else {
        math.text.push(line);
      }
      continue;
    }
    if (code) {
      if (fence) {
        blocks.push(code);
        code = null;
      } else {
        code.text.push(line);
      }
      continue;
    }
    if (mathFence) {
      flushOpenText();
      math = { type: "math", display: true, text: [] };
      continue;
    }
    if (fence) {
      flushOpenText();
      code = { type: "code", language: normalizeCodeLanguage(fence[1]), text: [] };
      continue;
    }
    if (/^\s*$/.test(line)) {
      flushOpenText();
      continue;
    }
    const table = readTable(lines, index);
    if (table) {
      flushOpenText();
      blocks.push(table.block);
      index = table.endIndex;
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      flushOpenText();
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
      continue;
    }
    const listItem = line.match(/^\s*[-*]\s+(.+)$/);
    if (listItem) {
      flushParagraph();
      if (!list || list.ordered) {
        flushList();
        list = { type: "list", ordered: false, items: [] };
      }
      list.items.push(parseListItem(listItem[1]));
      continue;
    }
    const orderedItem = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (orderedItem) {
      flushParagraph();
      if (!list || !list.ordered) {
        flushList();
        list = { type: "list", ordered: true, items: [] };
      }
      list.items.push(parseListItem(orderedItem[1]));
      continue;
    }
    const blockquote = readBlockquote(lines, index);
    if (blockquote) {
      flushOpenText();
      blocks.push(blockquote.block);
      index = blockquote.endIndex;
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  if (code) {
    blocks.push(code);
  }
  if (math) {
    blocks.push(math);
  }
  flushOpenText();
  return blocks;
}
function createRenderContext(blocks, source, options = {}) {
  const lightweight = options.lightweight === true;
  const instance = `md-${++renderInstanceCounter}`;
  const headingCounts = /* @__PURE__ */ new Map();
  const headings = [];
  for (const block of blocks) {
    if (block.type !== "heading") {
      continue;
    }
    const headingText = Array.isArray(block.text) ? block.text.join(" ") : String(block.text ?? "");
    const base = slugifyHeading(headingText) || "section";
    const count = headingCounts.get(base) ?? 0;
    headingCounts.set(base, count + 1);
    const id = `${instance}-${base}${count > 0 ? `-${count + 1}` : ""}`;
    block.id = id;
    headings.push({
      id,
      level: block.level ?? 1,
      text: headingText
    });
  }
  const includeToc = !lightweight && options.toc !== false && headings.length > 0 && (headings.length >= 3 || String(source ?? "").length > 2500 || blocks.length > 12);
  return { headings, includeToc, basePath: normalizeBasePath(options.basePath), lightweight };
}
function renderToc(headings) {
  const items = headings.filter((heading) => heading.level <= 3).map((heading) => `<a class="md-toc-item md-toc-level-${heading.level}" href="#${escapeAttribute2(heading.id)}">${renderInlineText(heading.text)}</a>`).join("");
  return `<details class="md-toc"><summary>目录 · ${headings.length} 节</summary><div class="md-toc-list">${items}</div></details>`;
}
function renderBlock(block, context) {
  if (block.type === "heading") {
    const id = block.id ? ` id="${escapeAttribute2(block.id)}"` : "";
    return `<h${block.level}${id}>${renderInline(block.text, context)}</h${block.level}>`;
  }
  if (block.type === "table") {
    if (context.lightweight) {
      return renderPlainDraftBlock(tableBlockToMarkdown(block), "表格预览");
    }
    return renderTable(block, context);
  }
  if (block.type === "code") {
    return renderCodeBlock(block, context);
  }
  if (block.type === "math") {
    if (context.lightweight) {
      return renderPlainDraftBlock(textLines(block.text).join("\n").trim(), "公式预览");
    }
    return renderMathBlock(block);
  }
  if (block.type === "list") {
    const tag = block.ordered ? "ol" : "ul";
    const items = (block.items ?? []).map((item) => renderListItem(item, context)).join("");
    return `<${tag}>${items}</${tag}>`;
  }
  if (block.type === "blockquote") {
    return `<blockquote>${renderMarkdown(typeof block.text === "string" ? block.text : textLines(block.text).join("\n"), { toc: false, basePath: context.basePath, lightweight: context.lightweight })}</blockquote>`;
  }
  return `<p>${renderInline(typeof block.text === "string" ? block.text : textLines(block.text).join("\n"), context).replace(/\n/g, "<br>")}</p>`;
}
function textLines(text) {
  if (Array.isArray(text)) return text;
  return text ? [text] : [];
}
function renderCodeBlock(block, context = {}) {
  const text = textLines(block.text).join("\n");
  if (block.language === "quote") {
    return `<blockquote><p>${escapeHtml2(text).replace(/\n/g, "<br>")}</p></blockquote>`;
  }
  if (context.lightweight) {
    const label = block.language ? `${block.language} 预览` : "代码预览";
    return renderPlainDraftBlock(text, label);
  }
  if (block.language === "mermaid") {
    return renderMermaidBlock(text);
  }
  if (isDataLanguage(block.language)) {
    return renderDataBlock(block.language, text);
  }
  const language = block.language ? `<span>${escapeHtml2(block.language)}</span>` : "";
  const diff = isDiffLanguage(block.language) ? " diff-code" : "";
  const code = isDiffLanguage(block.language) ? renderDiffCode(text) : escapeHtml2(text);
  return `<div class="md-code-frame"><div class="md-code-bar">${language}<button type="button" class="md-copy-code">复制</button></div><pre class="md-code${diff}"><code>${code}</code></pre></div>`;
}
function renderMathBlock(block) {
  const text = textLines(block.text).join("\n").trim();
  return `<div class="md-math-block" data-math-display="true" data-math-source="${escapeAttribute2(text)}"><div class="md-rich-label">公式</div><div class="md-math-output"><code>${escapeHtml2(text)}</code></div></div>`;
}
function renderMermaidBlock(text) {
  return `<div class="md-mermaid-frame"><div class="md-rich-bar"><span>流程图</span><button type="button" class="md-toggle-raw">查看原文</button></div><div class="md-mermaid-output" data-mermaid-source="${escapeAttribute2(text)}">正在渲染流程图</div><pre class="md-raw-source hidden"><code>${escapeHtml2(text)}</code></pre></div>`;
}
function renderDataBlock(language, text) {
  const label = dataLanguageLabel(language);
  return `<div class="md-data-frame" data-data-kind="${escapeAttribute2(language)}"><div class="md-rich-bar"><span>${escapeHtml2(label)}数据预览</span><button type="button" class="md-toggle-raw">查看原文</button></div><div class="md-data-output">正在整理数据预览</div><pre class="md-raw-source hidden"><code>${escapeHtml2(text)}</code></pre></div>`;
}
function renderPlainDraftBlock(text, label) {
  return `<div class="md-draft-plain"><div class="md-draft-plain-label">${escapeHtml2(label)}</div><pre><code>${escapeHtml2(text)}</code></pre></div>`;
}
function renderDiffCode(text) {
  return text.split("\n").map((line) => {
    const escaped = escapeHtml2(line);
    if (line.startsWith("+") && !line.startsWith("+++")) return `<span class="diff-add">${escaped}</span>`;
    if (line.startsWith("-") && !line.startsWith("---")) return `<span class="diff-del">${escaped}</span>`;
    if (line.startsWith("@@")) return `<span class="diff-hunk">${escaped}</span>`;
    return `<span>${escaped}</span>`;
  }).join("\n");
}
function renderListItem(item, context) {
  if (item.task) {
    return `<li class="task-list-item"><input type="checkbox" disabled${item.checked ? " checked" : ""}> <span>${renderInline(item.text, context)}</span></li>`;
  }
  return `<li>${renderInline(item.text, context)}</li>`;
}
function renderTable(block, context) {
  const headers = (block.headers ?? []).map(
    (cell, index) => `<th${alignmentAttribute((block.alignments ?? [])[index])}>${renderInline(cell, context)}</th>`
  ).join("");
  const rows = (block.rows ?? []).map((row) => {
    const cells = (block.headers ?? []).map(
      (_, index) => `<td${alignmentAttribute((block.alignments ?? [])[index])}>${renderInline(row[index] ?? "", context)}</td>`
    ).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  return `<div class="md-table-wrap"><table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
function tableBlockToMarkdown(block) {
  const alignments = (block.alignments ?? []).map((alignment) => {
    if (alignment === "center") return ":---:";
    if (alignment === "right") return "---:";
    if (alignment === "left") return ":---";
    return "---";
  });
  return [block.headers ?? [], alignments, ...block.rows ?? []].map((row) => `| ${row.map((cell) => String(cell ?? "").replace(/\|/g, "\\|")).join(" | ")} |`).join("\n");
}
function alignmentAttribute(value) {
  return value ? ` class="align-${value}"` : "";
}
function readTable(lines, startIndex) {
  if (startIndex + 1 >= lines.length) {
    return null;
  }
  const header = parseTableRow(lines[startIndex]);
  const separator = parseTableSeparator(lines[startIndex + 1]);
  if (!header || !separator || header.length !== separator.length) {
    return null;
  }
  const rows = [];
  let index = startIndex + 2;
  for (; index < lines.length; index += 1) {
    if (/^\s*$/.test(lines[index])) {
      break;
    }
    const row = parseTableRow(lines[index]);
    if (!row || row.length !== header.length) {
      break;
    }
    rows.push(row);
  }
  return {
    block: {
      type: "table",
      headers: header,
      alignments: separator,
      rows
    },
    endIndex: index - 1
  };
}
function readBlockquote(lines, startIndex) {
  if (!/^>\s?/.test(lines[startIndex] ?? "")) {
    return null;
  }
  const quote = [];
  let index = startIndex;
  for (; index < lines.length; index += 1) {
    const match = lines[index].match(/^>\s?(.*)$/);
    if (!match) {
      break;
    }
    quote.push(match[1]);
  }
  return {
    block: { type: "blockquote", text: quote.join("\n") },
    endIndex: index - 1
  };
}
function parseListItem(value) {
  const text = String(value ?? "").trim();
  const task = text.match(/^\[([ xX])\]\s+(.+)$/);
  if (task) {
    return {
      task: true,
      checked: task[1].toLowerCase() === "x",
      text: task[2].trim()
    };
  }
  return { task: false, checked: false, text };
}
function parseTableRow(line) {
  const trimmed = String(line ?? "").trim();
  if (!trimmed.includes("|")) {
    return null;
  }
  const normalized = trimmed.startsWith("|") && trimmed.endsWith("|") ? trimmed.slice(1, -1) : trimmed;
  const cells = splitTableCells(normalized).map((cell) => cell.trim());
  return cells.length >= 2 ? cells : null;
}
function parseTableSeparator(line) {
  const cells = parseTableRow(line);
  if (!cells || !cells.every((cell) => /^:?-+:?$/.test(cell.replace(/\s+/g, "")))) {
    return null;
  }
  return cells.map((cell) => {
    const marker = cell.replace(/\s+/g, "");
    if (marker.startsWith(":") && marker.endsWith(":")) return "center";
    if (marker.endsWith(":")) return "right";
    if (marker.startsWith(":")) return "left";
    return "";
  });
}
function splitTableCells(value) {
  const cells = [];
  let current = "";
  let escaped = false;
  for (const char of value) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (char === "|") {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current);
  return cells;
}
function renderInline(value, context) {
  const parts = String(value ?? "").split(/(`[^`]+`)/g);
  return parts.map((part) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return `<code>${escapeHtml2(part.slice(1, -1))}</code>`;
    }
    return renderInlineMath(part, context);
  }).join("");
}
function renderInlineMath(value, context) {
  if (context.lightweight) {
    return renderInlineMarkdown(value, context);
  }
  return String(value ?? "").split(/(\$[^$\n]+\$)/g).map((part) => {
    if (/^\$[^$\n]+\$$/.test(part)) {
      const source = part.slice(1, -1).trim();
      if (!source) {
        return escapeHtml2(part);
      }
      return `<span class="md-math-inline" data-math-source="${escapeAttribute2(source)}"><code>${escapeHtml2(source)}</code></span>`;
    }
    return renderInlineMarkdown(part, context);
  }).join("");
}
function renderInlineMarkdown(value, context) {
  return String(value ?? "").split(/(!?\[[^\]]*\]\([^)]+\))/g).map((part) => {
    const image = part.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);
    if (image) {
      return renderImage(image[1], image[2], context);
    }
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);
    if (link) {
      return renderLink(link[1], link[2], context);
    }
    return renderInlineText(part);
  }).join("");
}
function renderInlineText(value) {
  return escapeHtml2(value).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/~~([^~]+)~~/g, "<del>$1</del>").replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<em>$2</em>");
}
function renderLink(label, href, context) {
  const safeHref = safeUrl(href);
  if (!safeHref) {
    return renderInlineText(label);
  }
  const resolvedHref = resolveRelativeUrl(safeHref, context?.basePath);
  if (isLocalWorkspaceUrl(resolvedHref)) {
    return `<button type="button" class="file-link" data-file="${escapeAttribute2(resolvedHref)}" title="${escapeAttribute2(resolvedHref)}">${renderInlineText(label)}</button>`;
  }
  return `<a href="${escapeAttribute2(resolvedHref)}" target="_blank" rel="noopener noreferrer">${renderInlineText(label)}</a>`;
}
function renderImage(alt, src, context) {
  const safeSrc = safeUrl(src, { allowDataImage: true });
  if (!safeSrc) {
    return renderInlineText(alt);
  }
  const resolvedSrc = resolveRelativeUrl(safeSrc, context?.basePath);
  if (resolvedSrc.startsWith("/") && !resolvedSrc.startsWith("/api/files/raw?")) {
    return renderInlineText(alt);
  }
  if (context?.lightweight) {
    return `<span class="md-draft-media">${renderInlineText(alt || "图片")} · ${escapeHtml2(resolvedSrc)}</span>`;
  }
  if (/^https?:\/\//i.test(resolvedSrc)) {
    const host = remoteImageHost(resolvedSrc);
    const label = alt || "远程图片";
    return `<span class="md-draft-media md-remote-media"><span>${renderInlineText(label)} · ${escapeHtml2(host)}</span> <a href="${escapeAttribute2(resolvedSrc)}" target="_blank" rel="noopener noreferrer">${escapeHtml2(resolvedSrc)}</a></span>`;
  }
  const escapedAlt = escapeAttribute2(alt);
  return `<button type="button" class="md-image-button" data-image-src="${escapeAttribute2(resolvedSrc)}" data-image-alt="${escapedAlt}" aria-label="打开 ${escapedAlt} 大图"><img src="${escapeAttribute2(resolvedSrc)}" alt="${escapedAlt}"></button>`;
}
function safeUrl(value, options = {}) {
  const text = String(value ?? "").trim();
  if (options.allowDataImage && /^data:/i.test(text)) {
    return safeDataImageUrl(text);
  }
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      return url.protocol === "http:" || url.protocol === "https:" ? text : "";
    } catch {
      return "";
    }
  }
  if (/^(\/|\.\/|\.\.\/)/i.test(text) || isLikelyLocalFileUrl(text)) {
    return text;
  }
  return "";
}
function safeDataImageUrl(value) {
  const match = String(value ?? "").match(/^data:image\/(png|jpeg|gif|webp);base64,([a-z0-9+/]+={0,2})$/i);
  if (!match || match[2].length % 4 !== 0) {
    return "";
  }
  const padding = match[2].endsWith("==") ? 2 : match[2].endsWith("=") ? 1 : 0;
  const decodedBytes = match[2].length / 4 * 3 - padding;
  if (decodedBytes <= 0 || decodedBytes > MAX_INLINE_DATA_IMAGE_BYTES) {
    return "";
  }
  let prefix;
  try {
    prefix = atob(match[2].slice(0, 32));
  } catch {
    return "";
  }
  const bytes = Array.from(prefix, (char) => char.charCodeAt(0));
  if (!matchesBitmapSignature(match[1].toLowerCase(), bytes)) {
    return "";
  }
  return String(value);
}
function matchesBitmapSignature(kind, bytes) {
  if (kind === "png") {
    return startsWithBytes(bytes, [137, 80, 78, 71, 13, 10, 26, 10]);
  }
  if (kind === "jpeg") {
    return startsWithBytes(bytes, [255, 216, 255]);
  }
  if (kind === "gif") {
    return startsWithBytes(bytes, [71, 73, 70, 56, 55, 97]) || startsWithBytes(bytes, [71, 73, 70, 56, 57, 97]);
  }
  return startsWithBytes(bytes, [82, 73, 70, 70]) && startsWithBytes(bytes.slice(8), [87, 69, 66, 80]);
}
function startsWithBytes(value, expected) {
  return expected.every((byte, index) => value[index] === byte);
}
function remoteImageHost(value) {
  try {
    return new URL(value).host || "remote";
  } catch {
    return "remote";
  }
}
function isLikelyLocalFileUrl(value) {
  if (!/^[A-Za-z0-9_.\-\/\\]+\.[A-Za-z0-9]{1,8}$/i.test(value)) {
    return false;
  }
  const extension = value.split(".").pop()?.toLowerCase() ?? "";
  return LOCAL_FILE_EXTENSIONS3.has(extension);
}
function normalizeBasePath(value) {
  const text = String(value ?? "").trim().replace(/\\/g, "/");
  if (!text || text.startsWith("/") || text.startsWith("../") || text.includes("://")) {
    return "";
  }
  return text.replace(/^\.\/+/, "").replace(/\/+$/, "");
}
function resolveRelativeUrl(url, basePath = "") {
  const text = String(url ?? "").trim().replace(/\\/g, "/");
  if (!text || !basePath || /^(https?:|\/|data:image\/)/i.test(text)) {
    return text;
  }
  if (isWorkspaceRelativeToBase2(text, basePath)) {
    return normalizeRelativePath2(text);
  }
  return normalizeRelativePath2(`${basePath}/${text}`);
}
function isLocalWorkspaceUrl(value) {
  const text = String(value ?? "").trim();
  return Boolean(text) && !/^(https?:|\/|data:image\/|#)/i.test(text);
}
function normalizeRelativePath2(value) {
  const parts = String(value ?? "").replace(/\\/g, "/").split("/");
  const stack = [];
  for (const part of parts) {
    if (!part || part === ".") {
      continue;
    }
    if (part === "..") {
      if (stack.length > 0 && stack[stack.length - 1] !== "..") {
        stack.pop();
      } else {
        stack.push(part);
      }
      continue;
    }
    stack.push(part);
  }
  return stack.join("/");
}
function isWorkspaceRelativeToBase2(value, basePath = "") {
  const firstBaseSegment = String(basePath ?? "").split("/").filter(Boolean)[0];
  return Boolean(firstBaseSegment) && String(value ?? "").startsWith(`${firstBaseSegment}/`);
}
function normalizeCodeLanguage(value) {
  return String(value ?? "").trim().split(/\s+/)[0].toLowerCase();
}
function isDiffLanguage(value) {
  return ["diff", "patch"].includes(String(value ?? "").toLowerCase());
}
function isDataLanguage(value) {
  return ["json", "yaml", "yml", "csv", "tsv"].includes(String(value ?? "").toLowerCase());
}
function dataLanguageLabel(value) {
  const language = String(value ?? "").toLowerCase();
  if (language === "yml") return "YAML ";
  return language ? `${language.toUpperCase()} ` : "";
}
function slugifyHeading(value) {
  const ascii = String(value ?? "").trim().toLowerCase().replace(/[`*_~()[\]{}:;,.!?/\\|"'<>]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  if (ascii) {
    return ascii.slice(0, 64);
  }
  const encoded = Array.from(String(value ?? "").trim()).slice(0, 24).map((char) => char.codePointAt(0)?.toString(16) ?? "").filter(Boolean).join("-");
  return encoded ? `section-${encoded}` : "section";
}
function escapeHtml2(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function escapeAttribute2(value) {
  return escapeHtml2(value).replace(/`/g, "&#96;");
}

// src/dashboard/public/app-ui9.ts
function lockClosedDashboard2() {
  for (const surface of [
    els.sidebar,
    els.preview,
    els.responsiveNavigation,
    document.querySelector(".workspace-header"),
    els.workflowStrip,
    document.querySelector(".composer-shell")
  ]) {
    if (surface) surface.inert = true;
  }
}
function normalizeLifecycleActivity2(activity = {}) {
  const record = isPlainObject(activity) ? activity : {};
  const count = (value) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
  };
  const sessions = count(record.sessions);
  const activeTurns = count(record.activeTurns);
  const quarantinedTurns = count(record.quarantinedTurns);
  const queuedTurns = count(record.queuedTurns);
  const backgroundTasks = count(record.backgroundTasks);
  const pendingInteractions = count(record.pendingInteractions);
  return {
    sessions,
    activeTurns,
    quarantinedTurns,
    queuedTurns,
    backgroundTasks,
    pendingInteractions,
    uncertain: record.uncertain === true,
    total: count(record.total) || activeTurns + quarantinedTurns + queuedTurns + backgroundTasks + pendingInteractions
  };
}
function shutdownRequestBody2(activity) {
  const normalized = normalizeLifecycleActivity2(activity);
  if (normalized.uncertain) {
    return { cancel: true, force: true, timeoutMs: DASHBOARD_SHUTDOWN_TIMEOUT_MS };
  }
  return normalized.total > 0 ? { cancel: true } : {};
}
function shutdownResultIsClosed2(result) {
  return result?.ok === true;
}
function lifecycleActivitySummary2(activity) {
  return `活动会话 ${activity.sessions} 个，主任务 ${activity.activeTurns} 个，隔离任务 ${activity.quarantinedTurns} 个，队列 ${activity.queuedTurns} 项，后台任务 ${activity.backgroundTasks} 个，待确认 ${activity.pendingInteractions} 项`;
}
function renderShutdownActivity2() {
  const activity = state.shutdownActivity;
  if (!activity) return;
  const summary = lifecycleActivitySummary2(activity);
  els.shutdownCopy.textContent = activity.total > 0 ? `${summary}。关闭会取消这些未完成工作并等待收束；也可以返回继续处理。` : `${summary}。当前没有未完成工作，确认后会停止本机 WebUI。`;
  els.shutdownConfirm.disabled = false;
  els.shutdownConfirm.textContent = activity.total > 0 ? "取消任务并关闭" : "确认关闭";
}
var EXHIBIT_FILE_KINDS = /* @__PURE__ */ new Set([
  "image",
  "pdf",
  "office-preview",
  "office",
  "markdown",
  "table-preview",
  "data"
]);
var EXHIBIT_TEXT_EXTENSIONS = /* @__PURE__ */ new Set(["txt", "log", "html", "htm"]);
function isExhibitFile(file) {
  if (!file?.relativePath) {
    return false;
  }
  const kind = String(file.kind ?? "");
  if (EXHIBIT_FILE_KINDS.has(kind)) {
    return true;
  }
  if (kind !== "text") {
    return false;
  }
  const name = String(file.relativePath ?? file.name ?? "");
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
  return EXHIBIT_TEXT_EXTENSIONS.has(ext);
}
function pickExhibitFile(files, options = {}) {
  const previous = new Set(
    (options.previousPaths ?? []).map((value) => String(value ?? "").replace(/\\/g, "/").toLowerCase()).filter(Boolean)
  );
  const items = (Array.isArray(files) ? files : []).filter(isExhibitFile);
  const fresh = items.filter((file) => !previous.has(String(file.relativePath ?? "").replace(/\\/g, "/").toLowerCase()));
  const pool = fresh.length > 0 ? fresh : options.force === true ? items : [];
  return pool.at(-1) ?? null;
}
function visibleActivityFiles(files, category) {
  return files.filter((file) => category === "delivery" ? file.delivered === true : file.inProcess === true || file.inProcess === void 0 && ["created", "edited", "changed"].includes(String(file.source))).sort((a, b) => String(b.activityAt ?? "").localeCompare(String(a.activityAt ?? "")));
}
function renderFileToolbar() {
  const toolbar = document.querySelector("#file-toolbar");
  if (!toolbar) return;
  const focusedId = toolbar.contains(document.activeElement) ? document.activeElement?.id : "";
  toolbar.innerHTML = "";
  for (const [category, label] of [["process", "过程动态"], ["delivery", "交付文件"]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = `file-category-${category}`;
    button.textContent = `${label} · ${visibleActivityFiles(state.files, category).length}`;
    button.setAttribute("aria-pressed", String(state.fileCategory === category));
    button.addEventListener("click", () => {
      state.fileCategory = category;
      cancelScopedRequest("file");
      resetPreview(category === "process" ? "文件改写和图片动态会显示在这里" : "最终回复列出的交付文件会显示在这里");
      renderFiles();
      const first = visibleActivityFiles(state.files, category)[0];
      if (first?.relativePath) void openFile2(first.relativePath, { automatic: true });
    });
    toolbar.append(button);
  }
  const follow = document.createElement("button");
  follow.type = "button";
  follow.id = "file-follow";
  follow.textContent = state.followFiles ? "跟随中" : "跟随最新";
  follow.setAttribute("aria-pressed", String(state.followFiles));
  follow.addEventListener("click", () => {
    state.followFiles = !state.followFiles;
    renderFileToolbar();
    const first = visibleActivityFiles(state.files, state.fileCategory)[0];
    if (state.followFiles && first?.relativePath) void openFile2(first.relativePath, { automatic: true });
  });
  toolbar.append(follow);
  if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
}
function applySessionFiles(files, options = {}) {
  const previous = new Map(state.files.map((file) => [file.relativePath, file.revision]));
  state.files = Array.isArray(files) ? files : [];
  renderFiles();
  if (options.exhibit === false) return;
  const visible = visibleActivityFiles(state.files, state.fileCategory);
  const next = visible.find((file) => !previous.has(file.relativePath) || previous.get(file.relativePath) !== file.revision) ?? (options.force || !state.previewPath ? visible[0] : null);
  if (state.followFiles && next?.relativePath) {
    void openFile2(next.relativePath, { automatic: true });
    return;
  }
  if (!state.previewPath) resetPreview(state.fileCategory === "delivery" ? "最终回复列出的交付文件会显示在这里" : "文件改写和图片动态会显示在这里");
  syncFileListSelection();
}
function renderFiles() {
  renderFileToolbar();
  els.fileList.innerHTML = "";
  const files = visibleActivityFiles(state.files, state.fileCategory);
  if (files.length === 0) {
    const empty = document.createElement("div");
    empty.className = "thread-meta";
    empty.textContent = state.fileCategory === "delivery" ? "暂无交付文件" : "暂无文件动态";
    els.fileList.append(empty);
    return;
  }
  const sourceLabels = { created: "已生成", edited: "已修改", changed: "已更新", viewed: "已查看图片", screenshot: "已截图" };
  for (const file of files) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "file-item";
    item.dataset.file = file.relativePath ?? "";
    item.title = file.relativePath ?? "";
    item.innerHTML = `
      <div class="file-name">${escapeHtml(file.name)}</div>
      <div class="file-meta">${escapeHtml(state.fileCategory === "delivery" ? "最终回复交付" : sourceLabels[String(file.source)] ?? "已更新")} · ${escapeHtml(file.kind)}</div>
    `;
    item.classList.toggle("active", Boolean(state.previewPath) && item.dataset.file === state.previewPath);
    item.addEventListener("click", () => openFile2(file.relativePath));
    els.fileList.append(item);
  }
}
function syncFileListSelection() {
  els.fileList.querySelectorAll(".file-item").forEach((item) => {
    if (!(item instanceof HTMLElement)) {
      return;
    }
    item.classList.toggle("active", Boolean(state.previewPath) && item.dataset.file === state.previewPath);
  });
}
function currentImageFiles2() {
  return visibleActivityFiles(state.files, state.fileCategory).filter((file) => file.kind === "image").map((file) => ({
    name: file.name,
    rawUrl: rawFileUrl2(file.relativePath),
    relativePath: file.relativePath
  }));
}
async function openFile2(filePath, options = {}) {
  if (!filePath) return;
  if (!options.automatic) {
    state.followFiles = false;
    renderFileToolbar();
  }
  state.previewPath = filePath;
  syncFileListSelection();
  const sessionId = state.currentSessionId;
  const request = beginScopedRequest("file", `${sessionId ?? "new"}:${filePath}`);
  els.previewBody.className = "preview-body";
  els.previewBody.innerHTML = `<div class="preview-placeholder">正在加载文件预览</div>`;
  const result = await getJson(filePreviewUrl2(filePath), { signal: request.signal }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error), aborted: isAbortError(error) }));
  if (!isCurrentScopedRequest(request) || state.currentSessionId !== sessionId) return;
  finishScopedRequest(request);
  if (result.aborted) return;
  els.previewBody.className = "preview-body";
  if (!result.ok) {
    els.previewBody.innerHTML = `<div class="office-card">${escapeHtml(result.error ?? "无法预览文件")}</div>`;
    return;
  }
  const file = result.file;
  if (!file) {
    els.previewBody.innerHTML = `<div class="office-card">无法预览文件</div>`;
    return;
  }
  if (file.kind === "image") {
    els.previewBody.innerHTML = `
      <button class="preview-image-button" type="button" aria-label="打开 ${escapeHtml(file.name)} 大图">
        <img class="preview-image" alt="${escapeHtml(file.name)}" src="${escapeAttribute(`${file.rawUrl}&revision=${encodeURIComponent(String(state.files.find((item) => item.relativePath === filePath)?.revision ?? ""))}`)}" />
      </button>
    `;
    els.previewBody.querySelector(".preview-image-button")?.addEventListener("click", () => {
      const images = currentImageFiles2();
      const index = Math.max(0, images.findIndex((item) => item.relativePath === file.relativePath));
      showImageLightbox2(file, images.length ? images : [file], index);
    });
  } else if (file.kind === "pdf") {
    els.previewBody.classList.add("document-preview-body");
    els.previewBody.innerHTML = `
      <div class="pdf-preview">
        <header class="office-preview-header">
          <div>
            <strong>${escapeHtml(file.name)}</strong>
            <span>PDF 预览</span>
          </div>
          ${localOpenButtonHtml(file.relativePath)}
        </header>
        <iframe class="preview-frame" title="${escapeHtml(file.name)}" src="${escapeAttribute(`${file.rawUrl}&revision=${encodeURIComponent(String(state.files.find((item) => item.relativePath === filePath)?.revision ?? ""))}`)}"></iframe>
      </div>
    `;
  } else if (file.kind === "office-preview") {
    els.previewBody.classList.add("document-preview-body");
    els.previewBody.replaceChildren(renderOfficePreview2(file));
  } else if (file.kind === "table-preview") {
    els.previewBody.classList.add("document-preview-body");
    els.previewBody.replaceChildren(renderTablePreview2(file));
  } else if (file.kind === "office") {
    els.previewBody.innerHTML = `<div class="office-card"><strong>${escapeHtml(file.name)}</strong><p>${escapeHtml(file.message ?? "此文件第一版不直接预览。")}</p><p>${escapeHtml(file.relativePath)}</p>${localOpenButtonHtml(file.relativePath)}</div>`;
  } else if (file.kind === "binary" || file.kind === "download") {
    const download = file.downloadOnly ? ` download="${escapeHtml(file.name)}"` : "";
    const target = file.downloadOnly ? "" : ` target="_blank"`;
    els.previewBody.innerHTML = `<div class="office-card"><strong>${escapeHtml(file.name)}</strong><p>${escapeHtml(file.message ?? "此文件第一版不直接预览。")}</p><p>${escapeHtml(file.relativePath)}</p><a class="open-file" href="${file.rawUrl}"${download}${target} rel="noopener noreferrer">${file.downloadOnly ? "下载文件" : "打开文件"}</a></div>`;
  } else if (file.kind === "markdown") {
    els.previewBody.classList.add("document-preview-body");
    const article = document.createElement("article");
    article.className = "markdown-document markdown-body";
    article.tabIndex = 0;
    article.setAttribute("aria-label", `${file.name} Markdown 内容`);
    renderMessageText2(article, file.content ?? "", { markdown: true, basePath: parentDirectory2(file.relativePath) });
    els.previewBody.replaceChildren(article);
  } else if (file.kind === "data") {
    els.previewBody.classList.add("document-preview-body");
    const article = document.createElement("article");
    article.className = "markdown-document markdown-body";
    article.tabIndex = 0;
    article.setAttribute("aria-label", `${file.name} 数据预览`);
    renderMessageText2(article, fencedDataForFile2(file), { markdown: true });
    els.previewBody.replaceChildren(article);
  } else {
    els.previewBody.classList.add("document-preview-body");
    els.previewBody.innerHTML = `<pre class="preview-code" tabindex="0" aria-label="${escapeHtml(file.name)} 文档内容">${escapeHtml(file.content ?? "")}</pre>`;
  }
}
function localOpenButtonHtml(relativePath) {
  return `<button type="button" class="open-file" data-open-local="${escapeAttribute(relativePath ?? "")}" title="用系统应用打开">打开</button>`;
}
function handleLocalFileOpenClick(event) {
  const button = eventTargetOf(event).closest("[data-open-local]");
  if (!(button instanceof HTMLElement)) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  void openLocalFile(button.getAttribute("data-open-local") ?? "", button);
}
async function openLocalFile(filePath, button = null) {
  const relativePath = String(filePath ?? "").trim();
  if (!relativePath) {
    showError("没有可打开的本地文件路径");
    return;
  }
  const label = button?.textContent ?? "打开";
  if (button) {
    button.setAttribute("disabled", "true");
    button.textContent = "正在打开…";
  }
  try {
    const result = await postJson("/api/files/open", {
      path: relativePath,
      sessionId: state.currentSessionId ?? ""
    }).catch((error) => ({
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    }));
    if (!result.ok) {
      showError(result.error ?? "无法打开本地文件");
    }
  } finally {
    if (button) {
      button.removeAttribute("disabled");
      button.textContent = label;
    }
  }
}
function renderOfficePreview2(file) {
  if (file.table) {
    return renderTablePreview2(file);
  }
  const article = document.createElement("article");
  article.className = `office-preview office-preview-${escapeHtml(file.officeKind ?? "document")}`;
  article.tabIndex = 0;
  article.setAttribute("aria-label", `${file.name} 轻量预览`);
  const meta = officePreviewMeta2(file);
  article.innerHTML = `
    <header class="office-preview-header">
      <div>
        <strong>${escapeHtml(file.name)}</strong>
        <span>${escapeHtml(meta)}</span>
      </div>
      ${localOpenButtonHtml(file.relativePath)}
    </header>
    ${officePreviewBodyHtml2(file)}
    ${file.truncated ? `<div class="office-preview-note">仅显示前 ${formatNumber2(file.content?.length ?? 0)} 字符，完整内容请打开文件。</div>` : ""}
  `;
  return article;
}
function officePreviewMeta2(file) {
  const kind = String(file.officeKind ?? "").toLowerCase();
  if (kind === "xlsx") return "Excel 轻量预览";
  if (kind === "pptx") return "PPT 文本预览";
  return "DOCX 文本预览";
}
function officePreviewBodyHtml2(file) {
  const kind = String(file.officeKind ?? "").toLowerCase();
  if (kind === "xlsx") {
    return `<div class="office-sheet-list">${renderSheetPreviewHtml2(file.content ?? "")}</div>`;
  }
  return `<pre class="office-text-preview">${escapeHtml(file.content ?? "")}</pre>`;
}
function renderTablePreview2(file) {
  const article = document.createElement("article");
  article.className = "office-preview table-preview";
  article.tabIndex = 0;
  article.setAttribute("aria-label", `${file.name} 表格预览`);
  const table = normalizeTablePreview2(file.table);
  const meta = tablePreviewMeta2(file, table);
  article.innerHTML = `
    <header class="office-preview-header">
      <div>
        <strong>${escapeHtml(file.name)}</strong>
        <span>${escapeHtml(meta)}</span>
      </div>
      <div class="office-preview-actions">
        <button class="open-file table-expand-button" type="button">放大</button>
        ${localOpenButtonHtml(file.relativePath)}
      </div>
    </header>
    <div class="table-preview-button" role="button" tabindex="0" aria-label="放大查看 ${escapeHtml(file.name)}">
      ${renderCompactTableHtml2(table)}
    </div>
    ${tableTruncationNote2(table)}
  `;
  const previewButton = article.querySelector(".table-preview-button");
  previewButton?.addEventListener("click", () => showTableLightbox2(file));
  previewButton?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      showTableLightbox2(file);
    }
  });
  article.querySelector(".table-expand-button")?.addEventListener("click", () => showTableLightbox2(file));
  return article;
}
function normalizeTablePreview2(table) {
  const record = isPlainObject(table) ? table : {};
  const sheets = Array.isArray(record.sheets) ? record.sheets : [];
  return {
    kind: String(record.kind ?? "table"),
    totalSheets: Number(record.totalSheets ?? sheets.length),
    sheets: sheets.map((sheetValue, index) => {
      const sheet = isPlainObject(sheetValue) ? sheetValue : {};
      return {
        name: String(sheet.name || `Sheet ${index + 1}`),
        source: String(sheet.source ?? ""),
        rows: Array.isArray(sheet.rows) ? sheet.rows.map((row) => Array.isArray(row) ? row.map((cell) => String(cell ?? "")) : []) : [],
        truncatedRows: Boolean(sheet.truncatedRows),
        truncatedColumns: Boolean(sheet.truncatedColumns)
      };
    }).filter((sheet) => sheet.rows.length > 0)
  };
}
function tablePreviewMeta2(file, table) {
  const kind = String(file.officeKind ?? file.tableKind ?? table.kind ?? "table").toUpperCase();
  const sheetCount = table.totalSheets > 1 ? `${table.totalSheets} 个 Sheet` : "1 个表";
  const first = table.sheets[0];
  const size = first ? `${first.rows.length} 行 · ${maxVisibleColumns2(first.rows)} 列` : "空表";
  return `${kind} 表格预览 · ${sheetCount} · ${size}`;
}
function renderCompactTableHtml2(table) {
  const first = table.sheets[0];
  if (!first) {
    return `<div class="preview-placeholder">没有可展示的表格内容</div>`;
  }
  const rows = first.rows.slice(0, 16);
  const columns = Math.min(maxVisibleColumns2(rows), 8);
  return `
    <div class="compact-table-wrap">
      ${renderTableHtml2(rows, columns, { compact: true })}
    </div>
  `;
}
function renderExpandedTableHtml2(table, activeIndex = 0) {
  const sheets = table.sheets ?? [];
  const sheetIndex = Math.max(0, Math.min(activeIndex, Math.max(0, sheets.length - 1)));
  const sheet = sheets[sheetIndex];
  if (!sheet) {
    return `<div class="preview-placeholder">没有可展示的表格内容</div>`;
  }
  const columns = maxVisibleColumns2(sheet.rows);
  return `
    <div class="table-viewer ${sheets.length > 1 ? "has-sheets" : "single-sheet"}">
      ${sheets.length > 1 ? `<nav class="table-sheet-rail" aria-label="Sheet 切换">${sheets.map((item, index) => `<button class="${index === sheetIndex ? "active" : ""}" type="button" aria-current="${index === sheetIndex ? "true" : "false"}" data-sheet-index="${index}" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button>`).join("")}</nav>` : ""}
      <section class="table-viewer-main" aria-label="${escapeHtml(sheet.name)}">
        <div class="expanded-table-scroll">
          ${renderTableHtml2(sheet.rows, columns, { compact: false })}
        </div>
        ${sheet.truncatedRows || sheet.truncatedColumns ? `<div class="office-preview-note">表格较大，当前显示已限制行列数量。</div>` : ""}
      </section>
    </div>
  `;
}
function renderTableHtml2(rows, columns, options = {}) {
  const visibleRows = Array.isArray(rows) ? rows : [];
  const count = Math.max(1, columns);
  const bodyRows = visibleRows.map((row, rowIndex) => `
    <tr>
      <th scope="row">${rowIndex + 1}</th>
      ${Array.from({ length: count }, (_, columnIndex) => `<td>${escapeHtml(row[columnIndex] ?? "")}</td>`).join("")}
    </tr>
  `).join("");
  return `
    <table class="${options.compact ? "compact-table" : "expanded-table"}">
      <thead>
        <tr>
          <th scope="col"></th>
          ${Array.from({ length: count }, (_, index) => `<th scope="col">${escapeHtml(columnLabel2(index))}</th>`).join("")}
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
    </table>
  `;
}
function tableTruncationNote2(table) {
  const truncated = table.sheets.some((sheet) => sheet.truncatedRows || sheet.truncatedColumns);
  return truncated ? `<div class="office-preview-note">表格较大，右侧栏和放大预览会限制最多显示的行列。</div>` : "";
}
function maxVisibleColumns2(rows) {
  return rows.reduce((max, row) => Math.max(max, row.length), 0);
}
function columnLabel2(index) {
  let value = Number(index) + 1;
  let out = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    out = String.fromCharCode(65 + remainder) + out;
    value = Math.floor((value - 1) / 26);
  }
  return out;
}
function renderSheetPreviewHtml2(content) {
  const lines = String(content ?? "").split(/\r?\n/);
  const sections = [];
  let current = null;
  for (const line of lines) {
    const sheet = line.match(/^Sheet\s+\d+\s+\(([^)]+)\)$/i);
    if (sheet) {
      current = { title: line, rows: [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      current = { title: "Sheet", rows: [] };
      sections.push(current);
    }
    if (line.trim()) {
      current.rows.push(line);
    }
  }
  return sections.filter((section) => section.rows.length > 0).slice(0, 5).map((section) => `
      <section class="office-sheet">
        <h3>${escapeHtml(section.title.replace(/\s+\([^)]+\)$/, ""))}</h3>
        <dl>
          ${section.rows.slice(0, 80).map(renderSheetCellHtml2).join("")}
        </dl>
      </section>
    `).join("") || `<pre class="office-text-preview">${escapeHtml(content)}</pre>`;
}
function renderSheetCellHtml2(line) {
  const match = String(line).match(/^([^:]{1,12}):\s*([\s\S]*)$/);
  if (!match) {
    return `<div class="office-cell"><dt></dt><dd>${escapeHtml(line)}</dd></div>`;
  }
  return `<div class="office-cell"><dt>${escapeHtml(match[1])}</dt><dd>${escapeHtml(match[2])}</dd></div>`;
}
function resetPreview(message = "任务产物会显示在这里") {
  state.previewPath = "";
  els.previewBody.className = "preview-body";
  els.previewBody.innerHTML = `<div class="preview-placeholder">${escapeHtml(message)}</div>`;
  syncFileListSelection();
}
function fencedDataForFile2(file) {
  const language = dataLanguageForExtension2(file.extension);
  return `\`\`\`${language}
${file.content ?? ""}
\`\`\``;
}
function dataLanguageForExtension2(extension) {
  const ext = String(extension ?? "").toLowerCase();
  if (ext === ".yaml" || ext === ".yml") return "yaml";
  if (ext === ".csv") return "csv";
  if (ext === ".tsv") return "tsv";
  return "json";
}
function showImageLightbox2(file, items = null, index = 0) {
  const returnFocus = document.activeElement;
  const gallery = Array.isArray(items) && items.length > 0 ? items : [file];
  state.lightboxItems = gallery;
  state.lightboxIndex = Math.max(0, Math.min(index, gallery.length - 1));
  renderLightboxImage2();
  els.imageLightbox.classList.remove("hidden");
  document.body.classList.add("lightbox-opened");
  activateModal(els.imageLightbox, { initialFocus: "#lightbox-close", returnFocus });
}
function showTableLightbox2(file) {
  const returnFocus = document.activeElement;
  state.lightboxItems = [{
    type: "table",
    name: file.name,
    rawUrl: file.rawUrl ?? rawFileUrl2(file.relativePath),
    table: normalizeTablePreview2(file.table)
  }];
  state.lightboxIndex = 0;
  state.tableLightboxSheetIndex = 0;
  renderLightboxImage2();
  els.imageLightbox.classList.remove("hidden");
  document.body.classList.add("lightbox-opened");
  activateModal(els.imageLightbox, { initialFocus: "#lightbox-close", returnFocus });
}
function renderLightboxImage2() {
  const file = state.lightboxItems[state.lightboxIndex] ?? { type: "", name: "", rawUrl: "", table: void 0 };
  const isTable = file.type === "table";
  els.imageLightbox.dataset.mode = isTable ? "table" : "image";
  els.lightboxTitle.textContent = file.name || (isTable ? "表格预览" : "图片预览");
  els.lightboxOpen.href = file.rawUrl ?? "#";
  els.lightboxImage.classList.toggle("hidden", isTable);
  els.lightboxTable.classList.toggle("hidden", !isTable);
  if (isTable) {
    els.lightboxImage.removeAttribute("src");
    if (els.lightboxImage instanceof HTMLImageElement) els.lightboxImage.alt = "";
    els.lightboxTable.innerHTML = renderExpandedTableHtml2(normalizeTablePreview2(file.table), state.tableLightboxSheetIndex);
    bindTableLightboxControls2();
  } else {
    els.lightboxTable.innerHTML = "";
    if (els.lightboxImage instanceof HTMLImageElement) {
      els.lightboxImage.alt = file.name || "图片预览";
      els.lightboxImage.src = file.rawUrl ?? "";
    }
  }
  const total = state.lightboxItems.length;
  els.lightboxCounter.textContent = total > 1 ? `${state.lightboxIndex + 1} / ${total}` : "";
  els.lightboxPrevious.classList.toggle("hidden", total <= 1);
  els.lightboxNext.classList.toggle("hidden", total <= 1);
}
function bindTableLightboxControls2() {
  els.lightboxTable.querySelectorAll("[data-sheet-index]").forEach((button) => {
    button.addEventListener("click", () => {
      state.tableLightboxSheetIndex = Number(button.dataset.sheetIndex) || 0;
      renderLightboxImage2();
    });
  });
}
function moveLightbox(delta) {
  if (els.imageLightbox.classList.contains("hidden") || state.lightboxItems.length <= 1) {
    return;
  }
  const total = state.lightboxItems.length;
  state.lightboxIndex = (state.lightboxIndex + delta + total) % total;
  renderLightboxImage2();
}
function hideLightbox() {
  if (els.imageLightbox.classList.contains("hidden")) {
    return;
  }
  deactivateModal(els.imageLightbox);
  els.imageLightbox.classList.add("hidden");
  document.body.classList.remove("lightbox-opened");
  els.lightboxImage.removeAttribute("src");
  els.lightboxImage.classList.remove("hidden");
  els.lightboxTable.classList.add("hidden");
  els.lightboxTable.innerHTML = "";
  delete els.imageLightbox.dataset.mode;
  state.lightboxItems = [];
  state.lightboxIndex = 0;
  state.tableLightboxSheetIndex = 0;
}
function setPermissionMode2(mode) {
  if (!mode) return;
  if (state.goal?.enabled && mode !== "fullAccess") {
    mode = "fullAccess";
  }
  state.permissionMode = mode;
  els.permissionMode.querySelectorAll("button").forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-checked", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  document.body.classList.toggle("full-access-active", mode === "fullAccess");
  els.modeDescription.textContent = state.goal?.enabled ? MODE_DESCRIPTIONS.goal : MODE_DESCRIPTIONS[mode] ?? MODE_DESCRIPTIONS.plan;
  updateContextActions2();
  renderGoalControls2();
}
function clearTranscript() {
  cancelTranscriptAnimationFrames2();
  resetPromptRail();
  resetTranscriptWindow2();
  els.transcript.innerHTML = "";
  state.transcriptHistoryNode = null;
  els.transcript.append(els.emptyState);
  els.emptyState.classList.remove("hidden");
  state.workflow = null;
  state.workflowNode = null;
  state.workflowExpanded = false;
  renderWorkflowStrip2();
  state.assistantDrafts.clear();
  state.toolActivityCards?.clear();
  state.draftEpoch = 0;
  state.transcriptPaging = {
    cursor: null,
    hasMore: false,
    loading: false,
    error: "",
    total: 0
  };
  state.activeTurnId = "";
  resetEventReplayState();
  state.lastAssistantFinalSignature = "";
  state.transcriptFollowing = true;
  state.newReplyAvailable = false;
  updateTranscriptJump();
}
function cancelTranscriptAnimationFrames2() {
  clearAssistantDraftTimers2();
  cancelScheduledAnimationFrame2(state, "transcriptScrollFrame");
  state.transcriptScrollForce = false;
}
function clearAssistantDraftTimers2() {
  for (const draft of state.assistantDrafts.values()) {
    cancelScheduledAnimationFrame2(draft, "renderFrame");
  }
}
function hideEmptyState2() {
  els.emptyState.classList.add("hidden");
}
function showError(message) {
  hideEmptyState2();
  appendActivity({
    title: "发生错误",
    detail: message ?? "",
    severity: "danger",
    collapsed: false
  });
}
function showNotice2(message, detail = "本地配置已更新") {
  hideEmptyState2();
  appendActivity({
    title: message,
    detail: detail == null ? "本地配置已更新" : String(detail),
    severity: "info",
    collapsed: false
  });
}
var PROJECT_PATH_PLACEHOLDERS = /* @__PURE__ */ new Set(["", "加载中", "正在连接", "配置错误", "服务异常", "连接失败"]);
function setProjectPath(text) {
  const value = String(text ?? "");
  if (els.projectPath) {
    els.projectPath.textContent = value;
    els.projectPath.title = value;
  }
  const button = els.copyProjectPath;
  if (!(button instanceof HTMLButtonElement)) return;
  const copyable = value.trim().length > 0 && !PROJECT_PATH_PLACEHOLDERS.has(value.trim());
  button.disabled = !copyable;
  button.dataset.path = copyable ? value : "";
  if (button.textContent === "已复制" || button.textContent === "复制失败") {
    button.textContent = "复制";
  }
}
async function copyProjectPath() {
  const button = els.copyProjectPath;
  const pathText = button instanceof HTMLButtonElement ? button.dataset.path ?? "" : "";
  if (!pathText) return;
  try {
    await navigator.clipboard.writeText(pathText);
    if (button instanceof HTMLButtonElement) button.textContent = "已复制";
    announceStatus("项目路径已复制");
    window.setTimeout(() => {
      if (button instanceof HTMLButtonElement && button.textContent === "已复制") button.textContent = "复制";
    }, 1600);
  } catch {
    if (button instanceof HTMLButtonElement) button.textContent = "复制失败";
    announceStatus("复制项目路径失败");
  }
}
function renderBootstrapLoading2() {
  setProjectPath("正在连接");
  els.runStatus.textContent = "连接中";
  els.sendButton.disabled = true;
  setConnectionState2("connecting");
}
function renderBootstrapFailure2(error) {
  const failure2 = bootstrapFailurePresentation2(error, navigator.onLine !== false);
  setConnectionState2(failure2.connectionState);
  setProjectPath(failure2.projectLabel);
  els.runStatus.textContent = "初始化失败";
  els.sendButton.disabled = true;
  cancelTranscriptAnimationFrames2();
  resetTranscriptWindow2();
  els.transcript.innerHTML = `
      <div class="empty-state bootstrap-error">
        <div class="empty-kicker">Ant Code Dashboard</div>
      <div class="empty-title">${escapeHtml(failure2.title)}</div>
      <div class="empty-copy">${escapeHtml(failure2.message)}</div>
      <button type="button" class="bootstrap-retry">重新连接</button>
    </div>
  `;
  els.transcript.querySelector(".bootstrap-retry")?.addEventListener("click", () => {
    if (typeof window.location?.reload === "function") {
      window.location.reload();
    } else {
      bootstrapDashboard2();
    }
  });
}
function dashboardPayloadError2(payload, fallback) {
  const error = new Error(String(payload?.error ?? fallback));
  for (const key of ["code", "status", "requestId", "configPath"]) {
    if (payload?.[key] !== void 0) Object.defineProperty(error, key, { value: payload[key] });
  }
  return error;
}
function bootstrapFailurePresentation2(error, online = true) {
  const issue = isPlainObject(error) ? error : {};
  const message = error instanceof Error ? error.message : String(error ?? "Dashboard 初始化失败");
  const code = String(issue.code ?? "").trim();
  const status = Number(issue.status);
  const serverResponded = Boolean(code) || Number.isInteger(status) && status >= 400;
  const requestId = /^[A-Za-z0-9_-]{8,128}$/.test(String(issue.requestId ?? "")) ? String(issue.requestId) : "";
  const diagnosticMessage = requestId ? `${message}（请求编号：${requestId}）` : message;
  if (code.startsWith("CONFIG_V2_")) {
    return {
      connectionState: "error",
      projectLabel: "配置错误",
      title: "模型配置加载失败",
      message: diagnosticMessage
    };
  }
  if (serverResponded) {
    return {
      connectionState: "error",
      projectLabel: "服务异常",
      title: "本地服务响应异常",
      message: diagnosticMessage
    };
  }
  return {
    connectionState: online ? "unavailable" : "offline",
    projectLabel: "连接失败",
    title: "无法连接本地服务",
    message: diagnosticMessage
  };
}
function clearBootstrapStatus2() {
  if (els.runStatus.textContent === "连接中") applyIdleRunStatus();
  if (state.connectionState === "connecting" && !state.currentSessionId) {
    setConnectionState2("idle");
  }
}
function scrollTranscript(options = {}) {
  if (!shouldFollowTranscript2({
    force: options.force,
    following: state.transcriptFollowing,
    onlyIfNearBottom: options.onlyIfNearBottom,
    wasAtBottom: options.wasAtBottom
  })) {
    state.transcriptFollowing = false;
    state.newReplyAvailable = true;
    updateTranscriptJump();
    return;
  }
  state.transcriptFollowing = true;
  state.newReplyAvailable = false;
  state.transcriptScrollForce = state.transcriptScrollForce || options.force === true;
  updateTranscriptJump();
  scheduleAnimationFrameOnce2(state, "transcriptScrollFrame", () => {
    const force = state.transcriptScrollForce;
    state.transcriptScrollForce = false;
    if (!force && !state.transcriptFollowing) {
      updateTranscriptJump();
      return;
    }
    els.transcript.scrollTop = els.transcript.scrollHeight;
    updateTranscriptJump();
  });
}
function isTranscriptNearBottom2(threshold = 96) {
  const limit = Number(threshold);
  return els.transcript.scrollHeight - els.transcript.scrollTop - els.transcript.clientHeight <= (Number.isFinite(limit) ? limit : 96);
}
function syncTranscriptFollowState2() {
  const nearBottom = isTranscriptNearBottom2();
  state.transcriptFollowing = nearBottom;
  if (nearBottom) state.newReplyAvailable = false;
  updateTranscriptJump();
}
function followTranscript2() {
  state.transcriptFollowing = true;
  state.newReplyAvailable = false;
  scrollTranscript({ force: true });
}
function updateTranscriptJump() {
  if (!els.transcriptJump) return;
  const visible = !state.transcriptFollowing;
  els.transcriptJump.classList.toggle("hidden", !visible);
  els.transcriptJump.textContent = state.newReplyAvailable ? "有新回复" : "回到底部";
  els.transcriptJump.setAttribute("aria-label", state.newReplyAvailable ? "有新回复，回到底部" : "回到底部");
}
function beginScopedRequest(scope, key = "") {
  cancelScopedRequest(scope);
  const controller = new AbortController();
  const request = { scope, key, controller, signal: controller.signal };
  state.requestScopes.set(scope, request);
  return request;
}
function isCurrentScopedRequest(request) {
  return Boolean(request) && state.requestScopes.get(request.scope) === request && !request.signal.aborted;
}
function finishScopedRequest(request) {
  if (state.requestScopes.get(request?.scope) === request) {
    state.requestScopes.delete(request.scope);
  }
}
function cancelScopedRequest(scope) {
  const request = state.requestScopes.get(scope);
  if (!request) return;
  state.requestScopes.delete(scope);
  if (!request.signal.aborted) {
    request.controller.abort();
  }
}
function isAbortError(error) {
  if (!error || typeof error !== "object") {
    return false;
  }
  const record = error;
  return record.name === "AbortError" || record.code === "ABORT_ERR";
}
async function getJson(url, options = {}) {
  return dashboardFetch2(url, {
    credentials: "same-origin",
    signal: options.signal
  }, options);
}
async function postJson(url, body, options = {}) {
  return dashboardFetch2(url, {
    method: "POST",
    credentials: "same-origin",
    headers: dashboardJsonHeaders2(),
    body: JSON.stringify(body),
    signal: options.signal
  }, options);
}
async function deleteJson(url, body = {}, options = {}) {
  return dashboardFetch2(url, {
    method: "DELETE",
    credentials: "same-origin",
    headers: dashboardJsonHeaders2(),
    body: JSON.stringify(body),
    signal: options.signal
  }, options);
}
async function dashboardFetch2(url, init11 = {}, options = {}) {
  const timeoutMs = options.timeoutMs === null ? null : Number.isFinite(Number(options.timeoutMs)) ? Math.max(1, Number(options.timeoutMs)) : DASHBOARD_REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  let timer = null;
  const callerSignal = options.signal instanceof AbortSignal ? options.signal : void 0;
  const abortFromCaller = () => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) {
    abortFromCaller();
  } else {
    callerSignal?.addEventListener("abort", abortFromCaller, { once: true });
  }
  if (typeof timeoutMs === "number") {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }
  try {
    const response = await fetch(url, { ...init11, signal: controller.signal });
    return await responseJson2(response);
  } catch (error) {
    if (timedOut) {
      const timeoutError = new Error(`请求超时（${Math.ceil((typeof timeoutMs === "number" ? timeoutMs : DASHBOARD_REQUEST_TIMEOUT_MS) / 1e3)} 秒）`);
      timeoutError.name = "TimeoutError";
      Object.defineProperty(timeoutError, "code", { value: "DASHBOARD_REQUEST_TIMEOUT" });
      throw timeoutError;
    }
    throw error;
  } finally {
    if (timer !== null) clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  }
}
async function responseJson2(response) {
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { ok: false, error: `服务返回了无效响应（HTTP ${response.status}）` };
  }
  if (!response.ok) {
    return { ...payload, ok: false, status: payload.status ?? response.status, error: payload.error ?? `HTTP ${response.status}` };
  }
  return payload;
}
function dashboardJsonHeaders2() {
  return {
    "content-type": "application/json",
    "x-antcode-csrf-token": dashboardCsrfToken2()
  };
}
function dashboardCsrfToken2() {
  const port = window.location.port || (window.location.protocol === "https:" ? "443" : "80");
  const cookieName = `antcode_dashboard_csrf_${port}`;
  for (const cookie of document.cookie.split(";")) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== cookieName) {
      continue;
    }
    try {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    } catch {
      return "";
    }
  }
  return "";
}
function messageText2(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((item) => {
    if (typeof item === "string") return item;
    if (item && typeof item === "object" && "text" in item) return item.text ?? "";
    return "";
  }).join("");
}
function messageDisplayText2(content) {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  const lines = [];
  for (const item of content) {
    if (typeof item === "string") {
      lines.push(item);
    } else if (item && typeof item === "object" && "text" in item) {
      lines.push(item.text ?? "");
    } else if (item && typeof item === "object" && item.type === "image") {
      lines.push(imageAttachmentLine2(item));
    }
  }
  return lines.filter(Boolean).join("\n");
}
function userMessageDisplayText2(text, attachments = []) {
  const lines = [String(text ?? "").trim()].filter(Boolean);
  const meta = normalizeAttachmentMetadata2(attachments);
  const imageLines = meta.filter((item) => item.type === "image").map(imageAttachmentLine2);
  const documentLines = meta.filter((item) => item.type === "document").map(documentAttachmentLine);
  return [...lines, ...documentLines, ...imageLines].join("\n");
}
function normalizeAttachmentMetadata2(attachments) {
  if (!Array.isArray(attachments)) {
    return [];
  }
  return attachments.filter((item) => item && typeof item === "object" && (item.type === "image" || item.type === "document")).map((item) => ({
    type: item.type === "document" ? "document" : "image",
    name: String(item.name ?? (item.type === "document" ? "document" : "image")),
    mimeType: String(item.mimeType ?? item.mime_type ?? (item.type === "document" ? "document" : "image")),
    size: Number.isFinite(Number(item.size)) ? Number(item.size) : Number(item.bytes ?? item.sizeBytes ?? 0),
    path: String(item.path ?? "").trim()
  }));
}
function transcriptMessageAttachments(message) {
  const record = isPlainObject(message) ? message : {};
  const stored = normalizeAttachmentMetadata2(record.attachments);
  if (stored.length > 0) {
    return stored;
  }
  return attachmentsFromPlaceholderText(messageDisplayText2(record.content));
}
function userTranscriptDisplayText(content, attachments = []) {
  const chips = normalizeAttachmentMetadata2(attachments);
  if (chips.length === 0) {
    return messageDisplayText2(content);
  }
  if (typeof content === "string") {
    return stripAttachmentPlaceholders(content);
  }
  if (!Array.isArray(content)) {
    return "";
  }
  return content.map((item) => {
    if (typeof item === "string") {
      return stripAttachmentPlaceholders(item);
    }
    if (item && typeof item === "object" && "text" in item) {
      return stripAttachmentPlaceholders(String(item.text ?? ""));
    }
    return "";
  }).filter(Boolean).join("\n");
}
function attachmentsFromPlaceholderText(text) {
  const items = [];
  const pattern = /\[(文档附件|图片附件)：([^\]]+)\]/g;
  let match = pattern.exec(text);
  while (match) {
    const name = String(match[2] ?? "").split(" · ")[0].trim();
    if (name) {
      items.push({
        type: match[1] === "图片附件" ? "image" : "document",
        name,
        mimeType: "",
        size: 0,
        path: ""
      });
    }
    match = pattern.exec(text);
  }
  return items;
}
function stripAttachmentPlaceholders(text) {
  return String(text ?? "").split(/\n/).filter((line) => {
    const value = line.trim();
    return !value.startsWith("[文档附件：") && !value.startsWith("[图片附件：");
  }).join("\n").trim();
}
function documentAttachmentLine(item) {
  const parts = [
    item.name ? String(item.name) : "document",
    Number.isFinite(Number(item.size)) && Number(item.size) > 0 ? formatBytes2(item.size) : ""
  ].filter(Boolean);
  return `[文档附件：${parts.join(" · ")}]`;
}
function imageAttachmentLine2(item) {
  const parts = [
    item.name ? String(item.name) : "image",
    item.mimeType ? String(item.mimeType) : "",
    Number.isFinite(Number(item.size)) && Number(item.size) > 0 ? formatBytes2(item.size) : ""
  ].filter(Boolean);
  return `[图片附件：${parts.join(" · ")}]`;
}
function renderMessageText2(node, text, options = {}) {
  if (!node) return;
  node.classList.toggle("markdown-body", options.markdown === true);
  const html = options.markdown ? renderMarkdown(text ?? "", { basePath: options.basePath, lightweight: options.lightweight === true }) : escapeHtml(text ?? "");
  node.innerHTML = html;
  if (!options.lightweight) {
    linkifyFileTextNodes2(node, options.basePath);
  }
  bindRichContent2(node, { lightweight: options.lightweight === true });
}
function renderLinkedText2(node, text) {
  node.textContent = text ?? "";
  linkifyFileTextNodes2(node);
  bindRichContent2(node);
}

// src/dashboard/public/app-ui1.ts
var sourceUpdateUI;
var pendingAttachmentReads = 0;
async function init3() {
  restorePreviewWidth3();
  state.highPerformanceMode = readHighPerformanceMode(null);
  renderGoalControls2();
  bindEvents3();
  observeRunStatus3();
  await bootstrapDashboard2();
}
async function loadSchedules() {
  const list = els.scheduleList;
  if (!(list instanceof HTMLElement)) return;
  const result = await getJson("/api/schedules").catch(() => ({ ok: false }));
  const schedules = Array.isArray(result.schedules) ? result.schedules : null;
  if (schedules) state.schedules = schedules;
  if (state.settingsOpen && state.settingsSection === "schedules") renderSettingsView3();
  if (!result.ok || !schedules) {
    list.innerHTML = `<div class="schedule-empty">暂时读不到定时任务</div>`;
    return;
  }
  if (schedules.length === 0) {
    list.innerHTML = `<div class="schedule-empty">还没有定时任务。在对话里说明时间和要做的事，确认后会保存在这里。</div>`;
    return;
  }
  list.innerHTML = schedules.map((schedule) => scheduleCard(schedule)).join("");
}
function scheduleCard(schedule) {
  const id = escapeAttribute(String(schedule.id ?? ""));
  const enabled = schedule.enabled !== false;
  const once = isPlainObject(schedule.cadence) && schedule.cadence.type === "once";
  const next = formatTime(schedule.nextRunAt);
  const last = schedule.lastStatus ? `${scheduleStatusLabel(schedule.lastStatus)}` : "尚未运行";
  const stateLabel = enabled ? `下次 ${next}` : once && schedule.lastStatus ? "已运行一次" : "已暂停";
  return `
    <article class="schedule-item${enabled ? "" : " paused"}">
      <div class="schedule-title">${escapeHtml(String(schedule.title ?? "定时任务"))}</div>
      <div class="schedule-meta">${escapeHtml(String(schedule.cadenceLabel ?? ""))} · ${escapeHtml(String(schedule.permissionLabel ?? ""))}</div>
      <div class="schedule-meta">${escapeHtml(stateLabel)} · ${escapeHtml(last)}</div>
      <div class="schedule-actions">
        <button type="button" data-schedule-action="${enabled ? "pause" : "resume"}" data-schedule-id="${id}">${enabled ? "暂停" : "恢复"}</button>
        <button type="button" data-schedule-action="delete" data-schedule-id="${id}">删除</button>
      </div>
    </article>
  `;
}
function scheduleStatusLabel(status) {
  const value = String(status ?? "");
  if (value === "completed") return "上次完成";
  if (value === "failed") return "上次失败";
  if (value === "skipped") return "上次跳过";
  if (value === "queued") return "已入队";
  if (value === "interrupted") return "上次已中断";
  return value;
}
async function handleScheduleAction(event) {
  const button = eventElement(event)?.closest("button[data-schedule-action]");
  if (!(button instanceof HTMLButtonElement)) return;
  const id = button.dataset.scheduleId ?? "";
  const action = button.dataset.scheduleAction ?? "";
  if (!id || !action) return;
  if (action === "delete") {
    await deleteJson(`/api/schedules/${encodeURIComponent(id)}`);
  } else {
    await postJson(`/api/schedules/${encodeURIComponent(id)}/${action}`, {});
  }
  await loadSchedules();
}
async function bootstrapDashboard2() {
  const request = beginScopedRequest("bootstrap");
  renderBootstrapLoading2();
  try {
    const status = await getJson(statusUrl(), { signal: request.signal });
    if (!isCurrentScopedRequest(request)) return;
    if (!status.ok) {
      throw dashboardPayloadError2(status, "Dashboard 初始化失败");
    }
    if (status.version !== DASHBOARD_API_VERSION) {
      throw new Error("Dashboard 前后端版本不一致，请重启 Dashboard 服务后刷新页面");
    }
    sourceUpdateUI?.setBoot(status);
    state.cwd = String(status.cwd ?? "");
    state.models = normalizeModels(status.models);
    state.gatewayConfig = normalizeGatewayConfig(status.gatewayConfig);
    state.gatewayProfiles = normalizeGatewayProfiles(status.gatewayProfiles);
    state.agentModelTiers = normalizeAgentModelTiers(status.agentModelTiers);
    state.agentRouting = normalizeAgentRouting(status.agentRouting);
    state.officialSources = Array.isArray(status.officialSources) ? status.officialSources : [];
    state.visionAgent = normalizeVisionAgent(status.visionAgent);
    state.settings = normalizeDashboardSettings3(status.settings);
    updateConfigRevisions(status);
    state.applyAgentDefaultsOnSwitch = Boolean(state.settings?.agents?.syncModelTiersOnSwitch);
    updateSessionStatus({
      ...status.sessionStatus,
      providerId: status.sessionStatus?.providerId ?? state.gatewayConfig?.activeProfileId ?? ""
    });
    rememberNewTaskModelState();
    setProjectPath(String(status.cwd ?? ""));
    const trust = await loadTrust({ signal: request.signal, silent: true });
    if (!trust?.ok) {
      throw dashboardPayloadError2(trust, "无法读取工作区信任状态");
    }
    if (!isCurrentScopedRequest(request)) return;
    await loadSessions();
    void loadSchedules();
    if (!isCurrentScopedRequest(request)) return;
    await restoreInitialSession();
    if (!isCurrentScopedRequest(request)) return;
    updateSendButton();
    renderComposerStatus3();
    clearBootstrapStatus2();
  } catch (error) {
    if (!isAbortError(error) && isCurrentScopedRequest(request)) {
      renderBootstrapFailure2(error);
    }
  } finally {
    finishScopedRequest(request);
  }
}
function observeRunStatus3() {
  updateRunStatusTone3();
  new MutationObserver(updateRunStatusTone3).observe(els.runStatus, { childList: true, characterData: true, subtree: true });
}
function updateRunStatusTone3() {
  const status = els.runStatus.textContent.trim();
  let tone = "idle";
  if (/失败|拒绝/.test(status)) {
    tone = "error";
  } else if (/失联|无进展/.test(status)) {
    tone = "error";
  } else if (/等待|待/.test(status)) {
    tone = "waiting";
  } else if (/运行|启动|引导|中断|停止|收尾|排队|压缩/.test(status)) {
    tone = "running";
  } else if (/完成/.test(status)) {
    tone = "done";
  }
  els.runStatus.dataset.tone = tone;
}
function bindComputerMenu() {
  const trigger = document.querySelector("#computer-control");
  const label = trigger?.querySelector("span");
  const menu = document.querySelector("#computer-menu");
  const group = trigger?.parentElement;
  if (!trigger || !label || !menu || !group) return;
  const items = Array.from(menu.querySelectorAll("button"));
  const close = (restoreFocus = false) => {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger.focus();
  };
  const open = (index) => {
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    items[index]?.focus();
  };
  trigger.addEventListener("click", () => menu.hidden ? open(0) : close());
  group.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const current = items.findIndex((item) => item === event.target);
    let next;
    if (event.key === "ArrowDown") next = (current + 1) % items.length;
    else if (event.key === "ArrowUp") next = current <= 0 ? items.length - 1 : current - 1;
    else if (event.key === "Home" && !menu.hidden) next = 0;
    else if (event.key === "End" && !menu.hidden) next = items.length - 1;
    else return;
    event.preventDefault();
    open(next);
  });
  const closeOutside = (event) => {
    if (!menu.hidden && event.target instanceof Node && !group.contains(event.target)) close();
  };
  document.addEventListener("pointerdown", closeOutside);
  document.addEventListener("focusin", closeOutside);
  for (const item of items) item.addEventListener("click", async () => {
    close(true);
    try {
      const result = await postJson("/api/computer/control", { action: item.value });
      label.textContent = result.mode === "ready" ? "电脑操控" : "操控已暂停";
      showNotice2(String(result.message), "当前后台主机");
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
    }
  });
}
function bindEvents3() {
  sourceUpdateUI = bindSourceUpdateUI(document, {
    get: (path) => dashboardFetch2(path, { credentials: "same-origin", cache: "no-store" }, { timeoutMs: 3e3, silent: true }),
    post: (path, body) => postJson(path, body, { timeoutMs: 5e3, silent: true }),
    // HTML bootstrap refreshes the restarted server's cookie before authenticated API reads.
    bootstrap: async () => {
      const response = await fetch("/", { method: "GET", credentials: "same-origin", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3e3) });
      if (!response.ok) throw new Error("UPDATE_BOOTSTRAP_FAILED");
      await response.body?.cancel();
    },
    unsentReason: () => {
      if (pendingAttachmentReads > 0 || els.promptInput.value.length > 0 || state.attachments.length > 0 || (els.attachmentInput.files?.length ?? 0) > 0) return "仍有未发送的输入或附件。";
      if (state.settingsOpen || state.modelConfigOpen || state.settingsSaving || state.modelConfigSaving) return "请先保存或取消设置修改并返回对话。";
      if (state.pendingQuestion || state.pendingApproval || state.turnSubmitting) return "请先处理待确认交互或正在提交的请求。";
      return null;
    },
    rememberSession: () => rememberCurrentSession(state.currentSessionId),
    reload: () => window.location.reload()
  });
  bindThreadScrollbar();
  els.refreshSessions.addEventListener("click", () => loadSessions({ feedback: true }));
  els.sessionSearch?.addEventListener("input", () => {
    state.sessionSearchQuery = String(els.sessionSearch.value ?? "");
    if (state.contentSearch.query && state.contentSearch.query !== state.sessionSearchQuery.trim()) {
      clearContentSearch();
    }
    renderSessions();
  });
  els.sessionSearch?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) {
      return;
    }
    event.preventDefault();
    void searchSessionContent();
  });
  els.copyProjectPath?.addEventListener("click", () => {
    void copyProjectPath();
  });
  els.sessionSearch?.addEventListener("search", () => {
    if (!String(els.sessionSearch.value ?? "").trim()) {
      clearContentSearch();
    }
  });
  els.collapseSidebar.addEventListener("click", () => {
    if (responsiveLayoutMode3() === "desktop") {
      toggleSidebar();
    } else {
      setResponsiveView("conversation");
    }
  });
  els.newTask.addEventListener("click", () => {
    newTask();
    setResponsiveView("conversation");
  });
  els.sendButton.addEventListener("click", () => {
    if (state.turnSubmitting) {
      return;
    }
    if (state.running) {
      if (composerHasOutboundContent()) {
        sendPrompt();
        return;
      }
      interruptTurn();
      return;
    }
    sendPrompt();
  });
  els.promptInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendPrompt();
    }
  });
  els.promptInput.addEventListener("input", () => {
    syncGuideButton();
    resizePromptInput();
    updateSendButton();
  });
  els.attachButton.addEventListener("click", () => els.attachmentInput.click());
  els.attachmentInput.addEventListener("change", async () => {
    pendingAttachmentReads += 1;
    try {
      await addAttachmentFiles(Array.from(els.attachmentInput.files ?? []));
    } finally {
      pendingAttachmentReads -= 1;
      els.attachmentInput.value = "";
    }
  });
  els.promptInput.addEventListener("paste", async (event) => {
    const files = Array.from(event.clipboardData?.files ?? []).filter((file) => classifyComposerFile(file) === "image");
    if (files.length === 0) {
      return;
    }
    event.preventDefault();
    pendingAttachmentReads += 1;
    try {
      await addAttachmentFiles(files);
    } finally {
      pendingAttachmentReads -= 1;
    }
  });
  document.addEventListener("keydown", handleGlobalKeydown);
  els.permissionMode.addEventListener("click", (event) => {
    const button = eventElement(event)?.closest("button[data-mode]");
    if (!(button instanceof HTMLButtonElement)) return;
    requestPermissionMode3(button.dataset.mode, button);
  });
  els.permissionMode.addEventListener("keydown", handlePermissionModeKeydown3);
  els.goalMode?.addEventListener("click", () => requestGoalMode3());
  els.highPerformanceMode?.addEventListener("click", () => {
    state.highPerformanceMode = !state.highPerformanceMode;
    saveHighPerformanceMode(state.currentSessionId, state.highPerformanceMode);
    renderGoalControls2();
  });
  els.preview.addEventListener("click", handleLocalFileOpenClick);
  els.collapsePreview.addEventListener("click", () => {
    if (responsiveLayoutMode3() === "desktop") {
      document.body.classList.toggle("preview-collapsed");
      syncPreviewResizeHandle3();
    } else {
      setResponsiveView("conversation");
    }
  });
  els.previewResizeHandle?.addEventListener("pointerdown", (event) => beginPreviewResize3(event));
  els.previewResizeHandle?.addEventListener("pointermove", (event) => updatePreviewResize3(event));
  els.previewResizeHandle?.addEventListener("pointerup", (event) => finishPreviewResize3(event));
  els.previewResizeHandle?.addEventListener("pointercancel", (event) => finishPreviewResize3(event));
  els.previewResizeHandle?.addEventListener("keydown", (event) => handlePreviewResizeKeydown3(event));
  els.previewResizeHandle?.addEventListener("dblclick", () => {
    setPreviewWidth(PREVIEW_WIDTH_DEFAULT, { persist: true, announce: true });
  });
  els.refreshSchedules?.addEventListener("click", () => void loadSchedules());
  els.scheduleList?.addEventListener("click", (event) => void handleScheduleAction(event));
  bindComputerMenu();
  els.shutdownButton.addEventListener("click", showShutdownPanel3);
  els.headerShutdownButton.addEventListener("click", showShutdownPanel3);
  els.shutdownCancel.addEventListener("click", hideShutdownPanel);
  els.shutdownConfirm.addEventListener("click", shutdownDashboard3);
  els.lightboxBackdrop.addEventListener("click", hideLightbox);
  els.lightboxClose.addEventListener("click", hideLightbox);
  els.lightboxPrevious.addEventListener("click", () => moveLightbox(-1));
  els.lightboxNext.addEventListener("click", () => moveLightbox(1));
  els.contextClear.addEventListener("click", () => showContextConfirm3("clear"));
  els.contextCompact.addEventListener("click", () => showContextConfirm3("compact"));
  els.modelStatus.addEventListener("click", handleModelStatusActivate3);
  els.modelStatus.addEventListener("keydown", handleModelStatusKeydown3);
  els.modelStatus.addEventListener("change", handleReasoningEffortChange3);
  els.modelPanel.addEventListener("click", handleModelPanelClick3);
  els.modelPanel.addEventListener("change", handleModelPanelChange3);
  els.modelConfigPanel.addEventListener("click", handleModelConfigPanelClick3);
  els.modelConfigPanel.addEventListener("input", handleModelConfigInput3);
  els.modelConfigPanel.addEventListener("change", handleModelConfigChange3);
  els.modelConfigPanel.addEventListener("submit", saveModelConfig3);
  els.settingsButton?.addEventListener("click", () => {
    if (state.settingsOpen) hideSettingsWorkspace();
    else showSettingsWorkspace3();
  });
  els.settingsBack?.addEventListener("click", () => hideSettingsWorkspace());
  els.settingsRail?.addEventListener("click", handleSettingsRailClick3);
  els.settingsContent?.addEventListener("click", handleSettingsClick3);
  els.settingsContent?.addEventListener("focusout", (event) => {
    const input = eventTargetOf(event);
    if (input instanceof HTMLInputElement && input.dataset.action === "save-model-context") {
      void commitModelContextInput(input);
    }
  });
  els.settingsContent?.addEventListener("keydown", handleModelContextKeydown);
  els.settingsContent?.addEventListener("input", handleSettingsFormChange3);
  els.settingsContent?.addEventListener("change", handleSettingsFormChange3);
  els.settingsContent?.addEventListener("submit", saveSettingsConfig3);
  els.liveSubtasks.addEventListener("click", (event) => {
    const button = eventTargetOf(event).closest("button[data-background-cancel]");
    if (!button) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    cancelBackgroundSubagent3(button.dataset.groupId, button.dataset.taskId);
  });
  document.addEventListener("click", (event) => {
    if (!state.modelPanelOpen) {
      return;
    }
    if (eventTargetOf(event).closest("#model-panel") || eventTargetOf(event).closest("#model-config-panel") || eventTargetOf(event).closest("#model-status-toggle")) {
      return;
    }
    hideModelPanel();
  });
  els.transcript.addEventListener("scroll", handleTranscriptScroll3);
  bindPromptRail();
  els.workflowStrip.addEventListener("click", (event) => {
    if (!eventTargetOf(event).closest("button[data-action='toggle-workflow']")) {
      return;
    }
    state.workflowExpanded = !state.workflowExpanded;
    renderWorkflowStrip2();
  });
  els.activityToggle.addEventListener("click", toggleLiveStatusDetails3);
  els.transcriptJump.addEventListener("click", followTranscript2);
  els.responsiveNavigation.querySelectorAll("button[data-dashboard-view]").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.dashboardView === "settings") {
        showSettingsWorkspace3();
        return;
      }
      if (state.settingsOpen) hideSettingsWorkspace({ restoreFocus: false });
      setResponsiveView(button.dataset.dashboardView);
    });
  });
  els.responsiveScrim.addEventListener("click", () => setResponsiveView("conversation"));
  els.threadList.addEventListener("click", (event) => {
    if (eventTargetOf(event).closest(".thread-open")) {
      setResponsiveView("conversation");
    }
  });
  document.addEventListener("click", handleResponsiveFileNavigation3);
  els.connectionStatus?.addEventListener("click", reconnectEventsManually3);
  window.addEventListener?.("online", () => {
    if (state.currentSessionId && state.connectionState !== "connected") {
      reconnectEventsManually3();
    }
  });
  window.addEventListener?.("offline", () => {
    if (state.currentSessionId && !state.eventSource) reconnectEventsManually3();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.currentSessionId && (!state.eventSource || Date.now() - state.lastEventAt > EVENT_STALE_AFTER_MS)) {
      reconnectEventsManually3();
    }
  });
  window.addEventListener?.("resize", () => {
    syncResponsiveNavigation();
    setPreviewWidth(state.previewPreferredWidth, { updatePreference: false });
  });
  window.visualViewport?.addEventListener?.("resize", syncVisualViewport3);
  window.visualViewport?.addEventListener?.("scroll", syncVisualViewport3);
  resizePromptInput();
  syncVisualViewport3();
  syncResponsiveNavigation();
}
function normalizedResponsiveView3(width, requestedView) {
  if (requestedView === "settings") return "settings";
  if (Number(width) >= 1200) return "conversation";
  return typeof requestedView === "string" && ["sessions", "conversation", "files"].includes(requestedView) ? requestedView : "conversation";
}
function composerHeightFor3(scrollHeight, minimum = 52, maximum = 160) {
  const measured = Number(scrollHeight);
  const safeMinimum = Math.max(1, Number(minimum) || 52);
  const safeMaximum = Math.max(safeMinimum, Number(maximum) || 160);
  return Math.min(safeMaximum, Math.max(safeMinimum, Number.isFinite(measured) ? measured : safeMinimum));
}
function previewWidthBounds3(viewportWidth, sidebarCollapsed = false) {
  const viewport = Math.max(0, Number(viewportWidth) || 0);
  const sidebarWidth = sidebarCollapsed ? 56 : 280;
  const available = viewport - 20 - 20 - sidebarWidth - PREVIEW_WORKSPACE_MIN;
  return {
    min: PREVIEW_WIDTH_MIN,
    max: Math.max(PREVIEW_WIDTH_MIN, Math.min(PREVIEW_WIDTH_MAX, available))
  };
}
function clampedPreviewWidth3(width, bounds) {
  const minimum = Math.max(0, Number(bounds?.min) || PREVIEW_WIDTH_MIN);
  const maximum = Math.max(minimum, Number(bounds?.max) || PREVIEW_WIDTH_MAX);
  const value = Number(width);
  return Math.min(maximum, Math.max(minimum, Number.isFinite(value) ? value : PREVIEW_WIDTH_DEFAULT));
}
function permissionIndexForKey3(currentIndex, key, length) {
  const count = Math.max(0, Number(length) || 0);
  if (count === 0) return -1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowRight" || key === "ArrowDown") return (Math.max(0, currentIndex) + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (Math.max(0, currentIndex) - 1 + count) % count;
  return currentIndex;
}
function focusTrapTarget(focusables, activeElement, shiftKey = false) {
  const items = Array.from(focusables ?? []);
  if (items.length === 0) return null;
  const current = activeElement ? items.indexOf(activeElement) : -1;
  if (current < 0) return shiftKey ? items.at(-1) : items[0];
  return items[(current + (shiftKey ? -1 : 1) + items.length) % items.length];
}
function shouldFollowTranscript2({ force = false, following = true, onlyIfNearBottom = false, wasAtBottom = true } = {}) {
  if (force) return true;
  if (!following) return false;
  return !onlyIfNearBottom || wasAtBottom !== false;
}
function scheduleAnimationFrameOnce2(holder, key, callback, scheduler = requestAnimationFrame) {
  if (holder[key] != null) return false;
  const frame = scheduler(() => {
    holder[key] = null;
    callback();
  });
  holder[key] = frame ?? true;
  return true;
}
function cancelScheduledAnimationFrame2(holder, key, cancel = cancelAnimationFrame) {
  const frame = holder[key];
  if (frame == null) return false;
  holder[key] = null;
  if (frame !== true) cancel(Number(frame));
  return true;
}
function appendPlainDraftDelta3(body, text, renderedLength = 0, createTextNode = (value) => document.createTextNode(value)) {
  const value = String(text ?? "");
  const start = Math.min(value.length, Math.max(0, Number(renderedLength) || 0));
  const pending = value.slice(start);
  if (pending) {
    if (typeof body?.append === "function") body.append(createTextNode(pending));
    else if (body) body.textContent = `${body.textContent ?? ""}${pending}`;
  }
  return value.length;
}
function renderFinalAssistantBody3(body, text, renderer = renderMessageText2) {
  renderer(body, text ?? "", { markdown: true });
}
function selectTranscriptNodesToRemove3(nodes, limit, direction = "append", isProtected = () => false) {
  const values = Array.from(nodes ?? []);
  let overflow = Math.max(0, values.length - Math.max(0, Number(limit) || 0));
  if (overflow === 0) return [];
  const ordered = direction === "prepend" ? values.slice().reverse() : values;
  const selected = [];
  for (const node of ordered) {
    if (overflow === 0) break;
    if (isProtected(node)) continue;
    selected.push(node);
    overflow -= 1;
  }
  return selected;
}
function responsiveLayoutMode3() {
  const width = Number(window.innerWidth) || Number(document.documentElement?.clientWidth) || 1200;
  if (width >= 1200) return "desktop";
  return width >= 768 ? "tablet" : "mobile";
}
function restorePreviewWidth3() {
  let saved = PREVIEW_WIDTH_DEFAULT;
  try {
    saved = Number(window.localStorage?.getItem(PREVIEW_WIDTH_STORAGE_KEY)) || PREVIEW_WIDTH_DEFAULT;
  } catch {
  }
  setPreviewWidth(saved);
}
function setPreviewWidth(width, options = {}) {
  const bounds = previewWidthBounds3(Number(window.innerWidth) || 1200, state.sidebarCollapsed);
  if (options.updatePreference !== false) {
    state.previewPreferredWidth = clampedPreviewWidth3(width, { min: PREVIEW_WIDTH_MIN, max: PREVIEW_WIDTH_MAX });
  }
  state.previewWidth = clampedPreviewWidth3(state.previewPreferredWidth, bounds);
  document.documentElement?.style?.setProperty("--preview-width", `${state.previewWidth}px`);
  syncPreviewResizeHandle3(bounds);
  if (options.persist) {
    try {
      window.localStorage?.setItem(PREVIEW_WIDTH_STORAGE_KEY, String(state.previewPreferredWidth));
    } catch {
    }
  }
  if (options.announce) announceStatus(`文件栏宽度 ${state.previewWidth} 像素`);
  return state.previewWidth;
}
function syncPreviewResizeHandle3(bounds = previewWidthBounds3(Number(window.innerWidth) || 1200, state.sidebarCollapsed)) {
  const handle = els.previewResizeHandle;
  if (!handle) return;
  handle.setAttribute("aria-valuemin", String(bounds.min));
  handle.setAttribute("aria-valuemax", String(bounds.max));
  handle.setAttribute("aria-valuenow", String(state.previewWidth));
  handle.setAttribute("aria-valuetext", `${state.previewWidth} 像素`);
  handle.setAttribute("aria-disabled", responsiveLayoutMode3() !== "desktop" || document.body.classList.contains("preview-collapsed") ? "true" : "false");
}
function beginPreviewResize3(event) {
  const handle = els.previewResizeHandle;
  if (!handle) return;
  if (responsiveLayoutMode3() !== "desktop" || document.body.classList.contains("preview-collapsed")) return;
  event.preventDefault();
  state.previewResizeStartX = Number(event.clientX);
  state.previewResizeStartWidth = state.previewWidth;
  handle.setPointerCapture?.(event.pointerId);
  document.body.classList.add("preview-resizing");
}
function updatePreviewResize3(event) {
  if (state.previewResizeStartX === null || state.previewResizeStartWidth === null) return;
  const delta = Number(event.clientX) - state.previewResizeStartX;
  setPreviewWidth(state.previewResizeStartWidth - delta);
}
function finishPreviewResize3(event) {
  const handle = els.previewResizeHandle;
  if (!handle) return;
  if (state.previewResizeStartX === null) return;
  handle.releasePointerCapture?.(event.pointerId);
  state.previewResizeStartX = null;
  state.previewResizeStartWidth = null;
  document.body.classList.remove("preview-resizing");
  setPreviewWidth(state.previewWidth, { persist: true, announce: true });
}
function handlePreviewResizeKeydown3(event) {
  if (responsiveLayoutMode3() !== "desktop" || document.body.classList.contains("preview-collapsed")) return;
  let next = state.previewWidth;
  const step = event.shiftKey ? 48 : 16;
  if (event.key === "ArrowLeft") next += step;
  else if (event.key === "ArrowRight") next -= step;
  else if (event.key === "Home") next = previewWidthBounds3(Number(window.innerWidth) || 1200, state.sidebarCollapsed).min;
  else if (event.key === "End") next = previewWidthBounds3(Number(window.innerWidth) || 1200, state.sidebarCollapsed).max;
  else return;
  event.preventDefault();
  setPreviewWidth(next, { persist: true, announce: true });
}
function setResponsiveView(view) {
  if (view !== "settings" && state.settingsOpen) {
    hideSettingsWorkspace({ restoreFocus: false });
  }
  state.responsiveView = normalizedResponsiveView3(Number(window.innerWidth) || 1200, view);
  syncResponsiveNavigation();
}
function emptyStateCopy(width = Number(window.innerWidth) || 1200) {
  return width >= 1200 ? "过程折叠。结果展开。文件留在右侧。" : "过程折叠。结果展开。文件在「文件」页。";
}
function syncEmptyStateCopy(width = Number(window.innerWidth) || 1200) {
  const copy = document.querySelector("#empty-copy");
  if (copy) {
    copy.textContent = emptyStateCopy(width);
  }
}
function syncResponsiveNavigation() {
  const width = Number(window.innerWidth) || Number(document.documentElement?.clientWidth) || 1200;
  const view = normalizedResponsiveView3(width, state.responsiveView);
  state.responsiveView = view;
  syncEmptyStateCopy(width);
  if (width < 1200) {
    state.sidebarCollapsed = false;
    document.body.classList.remove("sidebar-collapsed", "preview-collapsed");
  }
  document.body.dataset.dashboardView = view;
  els.responsiveNavigation?.querySelectorAll("button[data-dashboard-view]").forEach((button) => {
    const active = button.dataset.dashboardView === (state.settingsOpen ? "settings" : view);
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (state.modalContext) return;
  const desktop = width >= 1200;
  setResponsiveSurfaceInert3(els.sidebar, !desktop && view !== "sessions");
  setResponsiveSurfaceInert3(els.workspace, !desktop && !["conversation", "settings"].includes(view));
  setResponsiveSurfaceInert3(els.preview, !desktop && view !== "files");
}
function setResponsiveSurfaceInert3(element, inert) {
  if (!element) return;
  element.inert = Boolean(inert);
}
function handleResponsiveFileNavigation3(event) {
  if (responsiveLayoutMode3() === "desktop") return;
  if (eventTargetOf(event).closest(".file-item, .file-link, [data-file]")) {
    setResponsiveView("files");
  }
}
function syncVisualViewport3() {
  const viewportHeight = Number(window.visualViewport?.height) || Number(window.innerHeight) || 0;
  if (viewportHeight > 0) {
    document.documentElement?.style?.setProperty("--dashboard-viewport-height", `${Math.round(viewportHeight)}px`);
  }
  const keyboardVisible = Boolean(window.visualViewport) && Number(window.innerHeight) - viewportHeight > 120;
  document.body.classList.toggle("keyboard-visible", keyboardVisible);
}
function resizePromptInput() {
  if (!els.promptInput) return;
  els.promptInput.style.height = "auto";
  const height = composerHeightFor3(els.promptInput.scrollHeight);
  els.promptInput.style.height = `${height}px`;
  els.promptInput.style.overflowY = Number(els.promptInput.scrollHeight) > height ? "auto" : "hidden";
}
function handlePermissionModeKeydown3(event) {
  const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
  if (!keys.includes(event.key)) return;
  const buttons = Array.from(els.permissionMode.querySelectorAll("button[data-mode]"));
  const current = Math.max(0, buttons.indexOf(eventTargetOf(event).closest("button[data-mode]")));
  const next = permissionIndexForKey3(current, event.key, buttons.length);
  const button = buttons[next];
  if (!button) return;
  event.preventDefault();
  event.stopPropagation();
  button.focus();
  requestPermissionMode3(button.dataset.mode, button);
}
function requestPermissionMode3(mode, trigger = document.activeElement) {
  if (state.goal.enabled && mode !== "fullAccess") {
    showError("Goal 开启时不能降低权限。请先退出 Goal。");
    return;
  }
  if (mode === "fullAccess" && state.permissionMode !== "fullAccess") {
    showPermissionConfirm3(trigger);
    return;
  }
  hidePermissionConfirm({ restoreFocus: false });
  setPermissionMode2(mode);
}
function defaultGoalMaxAutoContinues3() {
  const value = Number(state.settings?.agents?.goalMaxAutoContinues);
  return Number.isInteger(value) && value >= 1 && value <= 100 ? value : 12;
}
function emptyGoalSnapshot3() {
  return {
    enabled: false,
    status: "off",
    text: "",
    previousPermissionMode: "plan",
    roundCount: 0,
    continueCount: 0,
    maxAutoContinues: defaultGoalMaxAutoContinues3(),
    lastContinueReason: "",
    lastBlockReason: "",
    lastEvidence: null,
    hasWrites: false,
    recap: null
  };
}
function applyGoalSnapshot(goal, options = {}) {
  const snapshot = isPlainObject(goal) ? goal : {};
  const enabled = snapshot.enabled === true;
  state.goal = {
    ...emptyGoalSnapshot3(),
    enabled,
    text: String(snapshot.text ?? ""),
    status: enabled ? String(snapshot.status || "active") : "off",
    previousPermissionMode: String(snapshot.previousPermissionMode ?? state.goal.previousPermissionMode ?? "plan"),
    roundCount: Number(snapshot.roundCount) || 0,
    continueCount: Number(snapshot.continueCount) || 0,
    maxAutoContinues: Number(snapshot.maxAutoContinues) || defaultGoalMaxAutoContinues3(),
    lastContinueReason: String(snapshot.lastContinueReason ?? ""),
    lastBlockReason: String(snapshot.lastBlockReason ?? ""),
    lastEvidence: snapshot.lastEvidence ?? null,
    hasWrites: snapshot.hasWrites === true,
    recap: isPlainObject(snapshot.recap) ? snapshot.recap : null
  };
  const permissionSource = options.permissionMode || (state.goal.enabled ? "fullAccess" : state.permissionMode);
  if (state.goal.enabled) {
    setPermissionMode2("fullAccess");
  } else if (options.permissionMode) {
    setPermissionMode2(options.permissionMode);
  } else {
    setPermissionMode2(permissionSource);
  }
  renderGoalControls2();
  syncPromptPlaceholder();
}
var DEFAULT_PROMPT_PLACEHOLDER = "输入任务，例如整理实验数据并生成报告";
function syncPromptPlaceholder() {
  if (!els.promptInput) return;
  els.promptInput.placeholder = DEFAULT_PROMPT_PLACEHOLDER;
}
function renderGoalControls2() {
  const enabled = state.goal.enabled === true;
  if (els.highPerformanceMode) {
    els.highPerformanceMode.disabled = enabled;
    els.highPerformanceMode.setAttribute("aria-pressed", String(state.highPerformanceMode));
    els.highPerformanceMode.title = enabled ? "退出 Goal 后可切换模式" : "允许调用子智能体";
  }
  const readonlyLocked = state.sessionStatus?.readonlyLocked === true || state.trust?.readonlyLocked === true;
  if (els.goalMode) {
    els.goalMode.setAttribute("aria-pressed", String(enabled));
    els.goalMode.classList.toggle("active", enabled);
    els.goalMode.disabled = readonlyLocked && !enabled;
    els.goalMode.title = readonlyLocked && !enabled ? "只读锁定会话不能启用 Goal" : "Goal 模式";
  }
  document.body.classList.toggle("goal-mode-active", enabled);
  els.permissionMode?.querySelectorAll("button[data-mode]").forEach((button) => {
    button.disabled = enabled && button.dataset.mode !== "fullAccess";
  });
  if (enabled) {
    els.modeDescription.textContent = MODE_DESCRIPTIONS.goal;
  }
  renderGoalStatusBar3();
}
function renderGoalStatusBar3() {
  const bar = els.goalStatusBar;
  if (!bar) return;
  if (!state.goal.enabled) {
    bar.classList.add("hidden");
    bar.replaceChildren();
    return;
  }
  bar.classList.remove("hidden");
  const statusLabel = {
    active: "进行中",
    running: "进行中",
    paused: "已暂停",
    verifying: "核验中",
    complete: "已完成",
    failed: "失败",
    off: "关闭"
  }[state.goal.status] ?? state.goal.status;
  const recapLine = String(state.goal.recap?.line ?? "").trim();
  const showRecap = recapLine.length > 0;
  const canResume = state.goal.status === "paused" || state.goal.status === "failed";
  const showPause = !canResume && state.goal.status !== "complete";
  const objectiveClass = ["goal-objective", showRecap ? "goal-objective-ellipsis" : ""].filter(Boolean).join(" ");
  const continueReason = String(state.goal.lastContinueReason ?? "").trim();
  bar.innerHTML = `
    <div class="goal-copy">
      <div class="goal-title">Goal · ${escapeHtml(statusLabel)}</div>
      <div class="${objectiveClass}" title="${escapeHtml(state.goal.text || "")}">${escapeHtml(state.goal.text || "")}</div>
      ${showRecap ? `<div class="goal-recap">${escapeHtml(recapLine)}</div>` : `<div class="goal-continue-meta">${Number(state.goal.continueCount) || 0} / ${Number(state.goal.maxAutoContinues) || defaultGoalMaxAutoContinues3()} 次续跑${continueReason ? ` · ${escapeHtml(continueReason)}` : ""}</div>`}
    </div>
    <div class="goal-status-actions">
      ${canResume ? `<button type="button" data-goal-action="resume">继续</button>` : ""}
      ${showPause ? `<button type="button" data-goal-action="pause">暂停</button>` : ""}
      <button type="button" data-goal-action="disable">退出 Goal</button>
    </div>
  `;
  bar.querySelectorAll("[data-goal-action]").forEach((button) => {
    button.addEventListener("click", () => submitGoalAction3(String(button.dataset.goalAction ?? "")));
  });
}
function requestGoalMode3() {
  if (state.goal.enabled) {
    submitGoalAction3("disable");
    return;
  }
  if (!state.trust?.trusted) {
    showTrustPanel();
    return;
  }
  showGoalConfirm3(els.goalMode);
}
function showGoalConfirm3(trigger) {
  const panel = els.goalConfirmPanel;
  if (!panel) return;
  panel.classList.remove("hidden");
  panel.innerHTML = `
    <div>
      <div class="context-title" id="goal-confirm-title">启用 Goal 模式？</div>
      <div class="context-copy">Goal 模式会在本会话朝着你给出的目标自动连续执行，直到完成、暂停、失败或预算用尽。<br><br>开启后当前会话将使用「完全访问」：本机工具、工作区外文件和网络操作将自动获准，并且不会在每个工具调用时停下等你批准。<br><br>这是无人值守自动执行，不是普通聊天。请确认本机工作区可被连续修改。你随时可以暂停、中断或退出 Goal。</div>
    </div>
    <div class="context-confirm-actions">
      <button type="button" data-action="cancel">取消</button>
      <button type="button" data-action="confirm" class="danger">确认 Goal 并完全访问</button>
    </div>
  `;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "goal-confirm-title");
  panel.setAttribute("tabindex", "-1");
  panel.querySelector("button[data-action='cancel']")?.addEventListener("click", () => hideGoalConfirm());
  panel.querySelector("button[data-action='confirm']")?.addEventListener("click", () => {
    hideGoalConfirm({ restoreFocus: false });
    showGoalTextPanel3(trigger);
  });
  activateModal(panel, { initialFocus: "button[data-action='cancel']", returnFocus: trigger });
}
function hideGoalConfirm(options = {}) {
  const panel = els.goalConfirmPanel;
  if (!panel || panel.classList.contains("hidden")) return;
  deactivateModal(panel, options);
  panel.classList.add("hidden");
  panel.replaceChildren();
}
function showGoalTextPanel3(trigger) {
  const panel = els.goalTextPanel;
  if (!panel) return;
  panel.classList.remove("hidden");
  panel.innerHTML = `
    <div>
      <div class="context-title" id="goal-text-title">输入 Goal 目标</div>
      <div class="context-copy">用一句话写清要完成的目标。提交后才会进入无人值守执行。</div>
      <label class="visually-hidden" for="goal-objective-input">目标</label>
      <textarea id="goal-objective-input" rows="3" placeholder="例如：给会话列表加上运行态筛选并补测试"></textarea>
      <div class="context-copy" id="goal-text-error" hidden>请输入目标</div>
    </div>
    <div class="context-confirm-actions">
      <button type="button" data-action="cancel">取消</button>
      <button type="button" data-action="confirm" class="danger">开始 Goal</button>
    </div>
  `;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "goal-text-title");
  const input = panel.querySelector("#goal-objective-input");
  panel.querySelector("button[data-action='cancel']")?.addEventListener("click", () => hideGoalTextPanel());
  panel.querySelector("button[data-action='confirm']")?.addEventListener("click", () => {
    const text = String(input?.value ?? "").trim();
    if (!text) {
      const error = panel.querySelector("#goal-text-error");
      if (error) error.hidden = false;
      input?.focus();
      return;
    }
    hideGoalTextPanel({ restoreFocus: false });
    enableGoalWithObjective3(text);
  });
  activateModal(panel, { initialFocus: "#goal-objective-input", returnFocus: trigger });
}
function hideGoalTextPanel(options = {}) {
  const panel = els.goalTextPanel;
  if (!panel || panel.classList.contains("hidden")) return;
  deactivateModal(panel, options);
  panel.classList.add("hidden");
  panel.replaceChildren();
}
async function enableGoalWithObjective3(text) {
  const previous = state.permissionMode;
  applyGoalSnapshot({
    enabled: true,
    status: "active",
    text,
    previousPermissionMode: previous
  });
  if (!state.currentSessionId) {
    if (currentSessionNeedsModelSelection()) {
      applyGoalSnapshot(null, { permissionMode: previous });
      showError("请先重新选择模型来源和模型");
      return;
    }
    state.turnSubmitting = true;
    updateSendButton();
    els.runStatus.textContent = "启动中";
    let result;
    try {
      result = await postJson("/api/turns", {
        requestId: dashboardRequestId(),
        prompt: text,
        permissionMode: "fullAccess",
        goalMode: true,
        goalText: text,
        clientPreviousPermissionMode: previous,
        clientId: dashboardClientId()
      }, { timeoutMs: DASHBOARD_TURN_START_TIMEOUT_MS });
    } catch (error) {
      result = { ok: false, error: errorMessageOf(error) };
    } finally {
      state.turnSubmitting = false;
      updateSendButton();
    }
    if (!result.ok) {
      applyGoalSnapshot(null, { permissionMode: previous });
      if (result.trust) {
        state.trust = result.trust;
        renderTrustPanel();
      }
      showError(result.error ?? "Goal 启动失败");
      els.runStatus.textContent = result.status === 403 ? "待信任" : "失败";
      updateSendButton();
      return;
    }
    adoptGoalRunResult3(result);
    await loadSessions();
    return;
  }
  await submitGoalAction3("enable", { objective: text });
}
async function submitGoalAction3(action, extra = {}) {
  if (state.goalSubmitting) return;
  if (!state.currentSessionId) {
    if (action === "disable" || action === "clear") {
      applyGoalSnapshot(null, { permissionMode: state.goal.previousPermissionMode || "plan" });
    }
    return;
  }
  state.goalSubmitting = true;
  const result = await postJson("/api/goal", {
    sessionId: state.currentSessionId,
    action,
    objective: extra.objective,
    clientPreviousPermissionMode: state.goal.enabled ? state.goal.previousPermissionMode : state.permissionMode,
    permissionMode: state.permissionMode
  }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  state.goalSubmitting = false;
  if (!result.ok) {
    showError(result.error ?? "Goal 操作失败");
    return;
  }
  adoptGoalRunResult3(result);
  await loadSessions();
}
function adoptGoalRunResult3(result) {
  applyGoalSnapshot(result.goal ?? state.goal, { permissionMode: result.permission?.mode ?? state.permissionMode });
  if (result.sessionStatus) {
    updateSessionStatus(result.sessionStatus);
  }
  state.queue = result.queue ?? state.queue;
  renderQueuePanel();
  const previousSessionId = state.currentSessionId;
  if (result.sessionId) {
    if (!previousSessionId) saveDraftHighPerformanceMode(result.sessionId);
    state.currentSessionId = result.sessionId;
    rememberCurrentSession(result.sessionId);
    if (previousSessionId !== result.sessionId) {
      resetEventReplayState();
    }
    rememberEventCursor(result.eventCursor);
    if (result.active !== false) ensureEventsConnected(result.sessionId);
  }
  if (result.running === true) {
    state.running = true;
    els.runStatus.textContent = result.interrupting === true ? "正在停止" : "运行中";
    setLiveTitle(result.interrupting === true ? "正在停止任务" : "正在推进 Goal");
  }
  updateSendButton();
}
function showPermissionConfirm3(trigger = document.activeElement) {
  const panel = els.permissionConfirmPanel;
  if (!panel) return;
  panel.classList.remove("hidden");
  panel.innerHTML = `
    <div>
      <div class="context-title" id="permission-confirm-title">启用完全访问？</div>
      <div class="context-copy">当前会话的本机工具、工作区外文件和网络操作将自动获准，直到你切换权限或离开该会话。</div>
    </div>
    <div class="context-confirm-actions">
      <button type="button" data-action="cancel">取消</button>
      <button type="button" data-action="confirm" class="danger">确认完全访问</button>
    </div>
  `;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "permission-confirm-title");
  panel.setAttribute("tabindex", "-1");
  panel.querySelector("button[data-action='cancel']")?.addEventListener("click", () => hidePermissionConfirm());
  panel.querySelector("button[data-action='confirm']")?.addEventListener("click", () => {
    hidePermissionConfirm({ restoreFocus: false });
    setPermissionMode2("fullAccess");
    els.permissionMode.querySelector("button[data-mode='fullAccess']")?.focus();
  });
  activateModal(panel, { initialFocus: "button[data-action='cancel']", returnFocus: trigger });
}
function hidePermissionConfirm(options = {}) {
  const panel = els.permissionConfirmPanel;
  if (!panel || panel.classList.contains("hidden")) return;
  deactivateModal(panel, options);
  panel.classList.add("hidden");
  panel.replaceChildren();
}
function updateContextActions2() {
  const noSession = !state.currentSessionId;
  const busy = state.running || state.turnSubmitting;
  const disabled = noSession || busy;
  const hint = noSession ? "请先打开一个空闲会话" : busy ? "任务运行期间不能清空或压缩上下文" : "可管理当前会话上下文";
  for (const button of [els.contextClear, els.contextCompact]) {
    if (!button) continue;
    button.disabled = disabled;
    button.title = hint;
  }
  if (els.contextActionHint) els.contextActionHint.textContent = hint;
}
function announceStatus(message) {
  if (!els.dashboardLiveRegion || !message) return;
  els.dashboardLiveRegion.textContent = "";
  requestAnimationFrame(() => {
    els.dashboardLiveRegion.textContent = String(message);
  });
}
var FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])"
].join(",");
function modalFocusableElements(modal) {
  if (!modal) return [];
  return Array.from(modal.querySelectorAll(FOCUSABLE_SELECTOR)).filter((node) => node.getAttribute("aria-hidden") !== "true" && !node.closest("[inert]"));
}

// src/dashboard/public/transcript.ts
function visibleTranscriptRole(role) {
  if (role === "assistant") return "assistant";
  if (role === "user") return "user";
  return null;
}

// src/dashboard/public/app-ui3.ts
async function cancelBackgroundSubagent3(groupId, taskId) {
  const key = backgroundCancelKey4(groupId, taskId);
  if (!state.currentSessionId || !key || state.backgroundCancelling.has(key)) {
    return;
  }
  state.backgroundCancelling.add(key);
  updateLiveStatus4();
  const item = Array.from(state.backgroundSubagents.values()).find((value) => groupId && value.groupId === groupId || taskId && value.taskId === taskId);
  const endpoint = item?.kind === "terminal" ? "/api/background-terminals/cancel" : "/api/background-subagents/cancel";
  const result = await postJson(endpoint, {
    sessionId: state.currentSessionId,
    groupId,
    taskId
  }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  state.backgroundCancelling.delete(key);
  if (!result.ok) {
    showError(result.error ?? "回收子智能体失败");
    updateLiveStatus4();
    return;
  }
  updateSessionStatus(result.sessionStatus);
  for (const [itemKey, item2] of state.backgroundSubagents.entries()) {
    if (groupId && item2.groupId === groupId || taskId && item2.taskId === taskId) {
      state.backgroundSubagents.set(itemKey, {
        ...item2,
        summary: item2.kind === "terminal" ? "已请求回收后台终端任务，等待状态刷新" : "已请求回收后台子智能体，等待状态刷新",
        status: "stale"
      });
    }
  }
  updateLiveStatus4();
  applyIdleRunStatus("空闲");
}
function backgroundCancelKey4(groupId, taskId) {
  const group = String(groupId ?? "").trim();
  const task = String(taskId ?? "").trim();
  return group || task ? `${group || "-"}:${task || "-"}` : "";
}
function connectEvents4(sessionId) {
  clearEventReconnectTimer4();
  closeEventSource4();
  state.eventSourceSessionId = sessionId;
  setConnectionState2(state.eventReconnectAttempt > 0 ? "reconnecting" : "connecting");
  const params = new URLSearchParams({ sessionId });
  if (state.lastEventSequence > 0) {
    params.set("after", String(state.lastEventSequence));
  }
  let source;
  try {
    source = new EventSource(`/api/events?${params.toString()}`, { withCredentials: true });
  } catch {
    scheduleEventReconnect4(sessionId);
    return;
  }
  state.eventSource = source;
  armEventConnectTimer4(source, sessionId);
  source.addEventListener("open", () => {
    if (state.eventSource !== source) return;
    clearEventConnectTimer4();
    markEventConnectionAlive4(false);
    setConnectionState2("connected");
  });
  source.addEventListener("heartbeat", () => {
    if (state.eventSource === source) {
      markEventConnectionAlive4(true);
    }
  });
  source.addEventListener("dashboard", (event) => {
    if (state.eventSource !== source || state.eventSourceSessionId !== sessionId) return;
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      setConnectionState2("stale");
      return;
    }
    markEventConnectionAlive4(true);
    if (shouldSkipDashboardEvent4(payload)) {
      return;
    }
    rememberEventCursor(payload.sequence);
    handleDashboardEvent4(payload);
  });
  source.addEventListener("error", () => {
    if (state.eventSource !== source) return;
    clearEventConnectTimer4();
    source.close();
    state.eventSource = null;
    clearEventStaleTimer4();
    scheduleEventReconnect4(sessionId);
  });
}
function ensureEventsConnected(sessionId) {
  if (state.eventSource && state.eventSourceSessionId === sessionId) {
    return;
  }
  connectEvents4(sessionId);
}
function disconnectEvents() {
  clearEventReconnectTimer4();
  clearEventConnectTimer4();
  clearEventStaleTimer4();
  closeEventSource4();
  state.eventSourceSessionId = null;
  state.eventReconnectAttempt = 0;
  state.lastEventAt = 0;
  setConnectionState2("idle");
}
function closeEventSource4() {
  clearEventConnectTimer4();
  clearEventStaleTimer4();
  state.eventSource?.close();
  state.eventSource = null;
}
function markEventConnectionAlive4(stable = true) {
  if (stable) {
    state.eventReconnectAttempt = 0;
  }
  state.lastEventAt = Date.now();
  clearEventConnectTimer4();
  if (["connecting", "stale", "reconnecting"].includes(state.connectionState)) {
    setConnectionState2("connected");
  }
  clearEventStaleTimer4();
  const sessionId = state.eventSourceSessionId;
  armEventStaleTimer4(sessionId, EVENT_STALE_AFTER_MS);
}
function armEventConnectTimer4(source, sessionId) {
  clearEventConnectTimer4();
  state.eventConnectTimer = setTimeout(() => {
    state.eventConnectTimer = null;
    if (state.eventSource !== source || state.eventSourceSessionId !== sessionId) return;
    source.close();
    state.eventSource = null;
    clearEventStaleTimer4();
    setConnectionState2("stale");
    scheduleEventReconnect4(sessionId);
  }, EVENT_CONNECT_TIMEOUT_MS);
}
function armEventStaleTimer4(sessionId, delay) {
  state.eventStaleTimer = setTimeout(() => {
    if (!sessionId || state.eventSourceSessionId !== sessionId) return;
    const remaining = EVENT_STALE_AFTER_MS - (Date.now() - state.lastEventAt);
    if (remaining > 0) {
      armEventStaleTimer4(sessionId, remaining);
      return;
    }
    setConnectionState2("stale");
    closeEventSource4();
    scheduleEventReconnect4(sessionId);
  }, Math.max(1, Number(delay) || 1));
}
function scheduleEventReconnect4(sessionId) {
  if (!sessionId || state.currentSessionId !== sessionId) return;
  clearEventReconnectTimer4();
  state.eventReconnectAttempt = Math.min(EVENT_RECONNECT_MAX_ATTEMPTS, state.eventReconnectAttempt + 1);
  setConnectionState2("reconnecting");
  const delay = Math.min(15e3, 500 * 2 ** (state.eventReconnectAttempt - 1));
  state.eventReconnectTimer = setTimeout(() => {
    state.eventReconnectTimer = null;
    if (state.currentSessionId === sessionId) {
      connectEvents4(sessionId);
    }
  }, delay);
}
function reconnectEventsManually3() {
  clearEventReconnectTimer4();
  state.eventReconnectAttempt = 0;
  if (!state.currentSessionId) {
    bootstrapDashboard2();
    return;
  }
  connectEvents4(state.currentSessionId);
}
function clearEventReconnectTimer4() {
  if (state.eventReconnectTimer) {
    clearTimeout(state.eventReconnectTimer);
    state.eventReconnectTimer = null;
  }
}
function clearEventConnectTimer4() {
  if (state.eventConnectTimer) {
    clearTimeout(state.eventConnectTimer);
    state.eventConnectTimer = null;
  }
}
function clearEventStaleTimer4() {
  if (state.eventStaleTimer) {
    clearTimeout(state.eventStaleTimer);
    state.eventStaleTimer = null;
  }
}
function setConnectionState2(next) {
  const previous = state.connectionState;
  state.connectionState = next;
  if (!els.connectionStatus) return;
  const labels = {
    idle: "本地服务就绪",
    connecting: "本地服务连接中",
    connected: "本地服务已连接",
    reconnecting: state.eventReconnectAttempt >= EVENT_RECONNECT_MAX_ATTEMPTS ? "本地服务持续重连中" : `本地服务重连 ${Math.max(1, state.eventReconnectAttempt)}/${EVENT_RECONNECT_MAX_ATTEMPTS}`,
    offline: "Dashboard 连接中断",
    unavailable: "本地服务不可用",
    error: "本地服务异常",
    stale: "本地连接过期"
  };
  const label = labels[next] ?? labels.unavailable;
  els.connectionStatus.dataset.state = next;
  els.connectionStatus.title = `${label}。仅表示本机 Dashboard 状态，模型可用性请在设置中测试。点击重新连接`;
  els.connectionStatus.setAttribute("aria-label", `${label}，点击重新连接`);
  const text = els.connectionStatus.querySelector(".connection-label");
  if (text) text.textContent = label;
  if (next !== previous && ["offline", "unavailable", "error", "reconnecting", "stale"].includes(next)) {
    const uncertain = "Dashboard 连接中断，任务状态暂时未知；请勿重复发送。点击连接状态重连；若服务已退出，请重新启动 Dashboard 后刷新页面。";
    els.connectionStatus.title = uncertain;
    if (state.running) els.runStatus.textContent = "连接中断 · 任务状态未知";
    announceStatus(uncertain);
  } else if (next === "connected" && ["offline", "unavailable", "error", "reconnecting", "stale"].includes(previous)) {
    announceStatus("本地服务已重新连接");
  }
}
function resetEventReplayState() {
  state.lastEventSequence = 0;
  state.processedEventIds.clear();
}
function rememberEventCursor(value) {
  const sequence = Number(value);
  if (Number.isInteger(sequence) && sequence > state.lastEventSequence) {
    state.lastEventSequence = sequence;
  }
}
function handleDashboardEvent4(event) {
  if (event.type === "session_sync") {
    handleDashboardEvent4({ ...event, type: "run_state" });
    const approvals = Array.isArray(event.approvals) ? event.approvals : [];
    const approvalIds = new Set(approvals.map((approval) => approval.id));
    state.approvalQueue = state.approvalQueue.filter((approval) => approvalIds.has(approval.id));
    if (state.pendingApproval && !approvalIds.has(state.pendingApproval.id)) hideApproval({ approvalId: state.pendingApproval.id });
    for (const approval of approvals) showApproval4(approval);
    const questions = Array.isArray(event.questions) ? event.questions : [];
    const question = questions.at(-1);
    if (state.pendingQuestion && state.pendingQuestion.id !== question?.id) hideQuestion();
    if (question && state.pendingQuestion?.id !== question.id) showQuestion4(question);
    if (event.replayGap === true) {
      showNotice2("连接已恢复并同步当前任务状态", "部分较早实时进展已过期，可重新打开会话查看已保存记录。");
    }
    updateLiveStatus4();
    return;
  }
  if (event.type === "session_disposed" || event.type === "error" && /会话不存在/.test(String(event.message ?? ""))) {
    state.running = false;
    state.queue = [];
    hideApproval();
    hideQuestion();
    clearPendingGuide();
    resetLiveStatus();
    disconnectEvents();
    els.runStatus.textContent = "会话已结束";
    renderQueuePanel();
    updateSendButton();
    scheduleSessionsRefresh(0);
    return;
  }
  if (event.type === "session_title_updated") {
    const title = String(event.title ?? "").trim();
    const sessionId = String(event.sessionId ?? state.currentSessionId ?? "");
    if (title && sessionId) {
      const listed = state.sessions.find((session) => session.id === sessionId);
      if (listed) {
        listed.title = title;
        renderSessions();
      }
    }
    return;
  }
  hideEmptyState2();
  updateSessionStatus(event.sessionStatus);
  updateTurnChangeStats(event.turnChangeStats ?? event.changeStats, {
    replace: event.type === "run_state" || event.type === "files_updated" || Boolean(event.turnChangeStats)
  });
  if (event.type === "user_message") {
    beginEventTurn4(event);
    updateTurnChangeStats(null, { reset: true });
    state.lastAssistantFinalSignature = "";
    appendMessage4(
      "user",
      event.queuedKind === "guide" ? "引导" : event.queuedKind === "wakeup" ? "子智能体" : event.queuedKind === "goal-continue" ? "Goal" : "你",
      event.text,
      event.attachments
    );
    state.running = true;
    scheduleSessionsRefresh();
    if (event.queuedKind === "guide") {
      els.runStatus.textContent = "引导中";
      setPendingGuide({
        sessionId: state.currentSessionId,
        phase: "continuing",
        preview: event.text
      });
      setLiveTitle("正在按引导继续");
    } else {
      els.runStatus.textContent = "运行中";
      setLiveTitle("正在处理你的任务");
    }
    updateSendButton();
    return;
  }
  if (event.type === "goal_state" || event.type === "goal_continued") {
    applyGoalSnapshot(event.goal ?? state.goal, { permissionMode: event.permission?.mode });
    if (event.type === "goal_continued") {
      setLiveTitle(event.reason ? `Goal 续跑：${event.reason}` : "Goal 续跑中");
    }
    return;
  }
  if (event.type === "goal_question_skipped") {
    appendActivity({
      title: "已跳过需求核对",
      detail: "Goal 无人值守，未打开核对面板",
      severity: "info",
      collapsed: true
    });
    return;
  }
  if (event.type === "run_state") {
    if (event.goal) {
      applyGoalSnapshot(event.goal, { permissionMode: event.permission?.mode });
    } else if (event.permission?.mode) {
      if (!(state.goal.enabled && event.permission.mode !== "fullAccess")) {
        setPermissionMode2(event.permission.mode);
      }
    }
    if (event.running === true) {
      beginEventTurn4(event);
    } else if (event.running === false && event.turnId === state.activeTurnId) {
      state.activeTurnId = "";
    }
    state.running = event.running === true;
    state.queue = event.queue ?? [];
    scheduleSessionsRefresh();
    if (state.running && event.current?.kind === "guide") {
      setPendingGuide({
        sessionId: state.currentSessionId,
        phase: "continuing",
        preview: event.current.preview ?? state.pendingGuide?.preview ?? ""
      });
      els.runStatus.textContent = "引导中";
      setLiveTitle("正在按引导继续");
    } else if (!state.running) {
      collapseAssistantDrafts4();
      collapseCompletedActivities4();
      clearPendingGuide();
      resetLiveStatus({ keepBackgroundSubagents: true });
      applyIdleRunStatus("空闲");
    } else {
      els.runStatus.textContent = "运行中";
      renderQueuePanel();
    }
    updateSendButton();
    return;
  }
  if (event.type === "guide_queued") {
    state.queue = event.queue ?? [];
    scheduleSessionsRefresh();
    setPendingGuide({
      sessionId: state.currentSessionId,
      phase: "registered",
      preview: event.guidance ?? event.item?.preview ?? state.pendingGuide?.preview ?? ""
    });
    els.runStatus.textContent = "引导中";
    return;
  }
  if (event.type === "prompt_queued" || event.type === "queue_updated") {
    state.queue = event.queue ?? [];
    scheduleSessionsRefresh();
    syncPendingGuideFromQueue4();
    els.runStatus.textContent = state.pendingGuide ? "引导中" : state.running ? "运行中" : "已排队";
    return;
  }
  if (event.type === "queue_item_cancelled") {
    state.queue = event.queue ?? [];
    state.queueCancelling.delete(event.item?.id);
    updateSessionStatus(event.sessionStatus);
    if (event.item?.kind === "guide" && state.pendingGuide?.phase !== "continuing") {
      clearPendingGuide();
    } else {
      renderQueuePanel();
    }
    els.runStatus.textContent = state.queue.length > 0 ? `${state.queue.length} 条排队中` : state.running ? "运行中" : "空闲";
    return;
  }
  if (event.type === "wakeup_attached") {
    setLiveTitle("子任务结果将并入当前轮");
    if (state.running) {
      els.runStatus.textContent = "主控整合子任务结果";
    }
    updateSendButton();
    return;
  }
  if (event.type === "wakeup_queued") {
    state.queue = event.queue ?? state.queue;
    scheduleSessionsRefresh();
    clearBackgroundSubagentStatus4(event.groupId);
    renderQueuePanel();
    els.runStatus.textContent = "主控接续中";
    setLiveTitle("子智能体已唤醒主控");
    updateSendButton();
    return;
  }
  if (event.type === "background_subagent_snapshot") {
    reconcileBackgroundSubagentSnapshot(event.groups, event.at);
    return;
  }
  if (event.type === "background_subagent_cancelled") {
    clearBackgroundSubagentStatus4(event.groupId || event.taskId);
    applyIdleRunStatus("空闲");
    return;
  }
  if (event.type === "background_terminal_cancelled") {
    clearBackgroundSubagentStatus4(event.taskId);
    applyIdleRunStatus("空闲");
    return;
  }
  if (event.type === "turn_interrupt_requested") {
    if (event.reason === "guided") {
      hideApproval();
      hideQuestion();
      setPendingGuide({
        sessionId: state.currentSessionId,
        phase: "interrupting",
        preview: state.pendingGuide?.preview ?? state.queue.find((item) => item.kind === "guide")?.preview ?? ""
      });
      els.runStatus.textContent = "引导中";
      setLiveTitle("引导已接管，等待当前轮次收束");
    } else {
      els.runStatus.textContent = "中断中";
      setLiveTitle("正在中断当前任务");
    }
    return;
  }
  if (event.type === "guide_stopped") {
    state.queue = event.queue ?? [];
    setPendingGuide({
      sessionId: state.currentSessionId,
      phase: "stopped",
      preview: event.guidance ?? ""
    });
    els.runStatus.textContent = "停止中";
    setLiveTitle("正在停止当前任务");
    return;
  }
  if (event.type === "context_cleared") {
    hideContextConfirm();
    appendActivity({
      title: "上下文已清空",
      detail: contextSummaryLine4(event.after),
      severity: "success",
      collapsed: true
    });
    return;
  }
  if (event.type === "context_boundary") {
    appendContextBoundary4(event);
    return;
  }
  if (event.type === "context_compacted") {
    appendContextBoundary4(event);
    return;
  }
  if (event.type === "activity") {
    if (event.rawType === "turn_interrupted") {
      keepInterruptedAssistantDrafts({
        steered: String(event.reason ?? "").trim() === "guided" || event.title === "引导已接管" || shouldKeepGuideFeedback4()
      });
    }
    if (isBackgroundSubagentActivity4(event)) {
      handleBackgroundSubagentActivity4(event);
      return;
    }
    handleActivity4(event);
    if (event.status === "waiting") els.runStatus.textContent = "等待确认";
    else if (event.status === "running") els.runStatus.textContent = state.pendingGuide ? "引导中" : "运行中";
    else if (event.status === "failed" && !isRecoverableToolFailure(event)) els.runStatus.textContent = "失败";
    else if (event.rawType === "context_compacted") els.runStatus.textContent = state.running ? "运行中" : "完成";
    return;
  }
  if (event.type === "workflow_snapshot") {
    renderWorkflowPanel4(event.workflow, event.summary);
    return;
  }
  if (event.type === "assistant_draft") {
    beginEventTurn4(event);
    appendAssistantDraft4(event);
    els.runStatus.textContent = state.pendingGuide ? "引导中" : "运行中";
    state.running = true;
    scheduleSessionsRefresh();
    updateSendButton();
    return;
  }
  if (event.type === "approval_required") {
    if (event.activity) handleActivity4(event.activity);
    showApproval4(event.approval);
    els.runStatus.textContent = "等待确认";
    setLiveTitle("等待权限确认");
    return;
  }
  if (event.type === "question_required") {
    showQuestion4(event.question);
    els.runStatus.textContent = "等待核对";
    setLiveTitle("等待需求核对");
    return;
  }
  if (event.type === "question_resolved") {
    hideQuestion();
    if (event.interrupted && state.pendingGuide) {
      els.runStatus.textContent = "引导中";
      setLiveTitle("引导已接管，等待当前轮次收束");
      updateSendButton();
      return;
    }
    appendMessage4("user", "你", questionResolutionText4(event));
    els.runStatus.textContent = "运行中";
    state.running = true;
    scheduleSessionsRefresh();
    updateSendButton();
    setLiveTitle(event.cancelled ? "继续处理需求核对结果" : "继续处理你的确认");
    return;
  }
  if (event.type === "approval_resolved") {
    hideApproval({ approvalId: event.approvalId });
    if (state.pendingApproval) {
      els.runStatus.textContent = "等待确认";
      setLiveTitle("等待权限确认");
      updateSendButton();
      return;
    }
    clearPermissionWaitActivity();
    if (event.interrupted && state.pendingGuide) {
      els.runStatus.textContent = "引导中";
      setLiveTitle("引导已接管，等待当前轮次收束");
      updateSendButton();
      return;
    }
    els.runStatus.textContent = event.allowed ? "运行中" : "已拒绝";
    if (!event.allowed) {
      resetLiveStatus({ keepBackgroundSubagents: true });
    }
    return;
  }
  if (event.type === "assistant_interrupted_draft") {
    keepInterruptedAssistantDrafts({
      steered: String(event.reason ?? "").trim() === "guided" || shouldKeepGuideFeedback4()
    });
    return;
  }
  if (event.type === "assistant_final") {
    beginEventTurn4(event);
    const finalSignature = normalizeComparableText4(event.text);
    if (finalSignature && state.lastAssistantFinalSignature === finalSignature) {
      clearAssistantDrafts4();
      return;
    }
    state.lastAssistantFinalSignature = finalSignature;
    const { text, sourceAppendix } = splitAssistantSourceAppendix(event.text ?? "", event.sourceAppendix);
    collapseAssistantDrafts4(event.text, sourceAppendix);
    collapseCompletedActivities4();
    resetLiveStatus({ keepBackgroundSubagents: true });
    clearPendingGuide();
    appendMessage4("assistant", "Ant Code", text);
    state.activeTurnId = "";
    els.runStatus.textContent = state.backgroundSubagents.size > 0 ? idleRunStatus4("收尾中") : "收尾中";
    updateSendButton();
    scheduleSessionsRefresh();
    return;
  }
  if (event.type === "artifacts_updated") {
    applySessionFiles(event.files ?? [], { exhibit: true });
    return;
  }
  if (event.type === "files_updated") {
    applySessionFiles(event.files ?? [], { exhibit: true });
    if (shouldKeepGuideFeedback4()) {
      els.runStatus.textContent = "引导中";
      updateLiveStatus4();
    } else {
      resetLiveStatus({ keepBackgroundSubagents: true });
      applyIdleRunStatus("完成");
      clearPendingGuide();
    }
    updateSendButton();
    scheduleSessionsRefresh();
    loadSessions();
    return;
  }
  if (event.type === "error") {
    if (state.pendingGuide && isInterruptError4(event.message)) {
      els.runStatus.textContent = "引导中";
      updateLiveStatus4();
      updateSendButton();
      return;
    }
    resetLiveStatus({ keepBackgroundSubagents: true });
    clearPendingGuide();
    keepInterruptedAssistantDrafts();
    collapseCompletedActivities4();
    showError(event.message ?? "任务失败");
    applyIdleRunStatus("失败");
    updateSendButton();
    scheduleSessionsRefresh();
  }
}
function shouldSkipDashboardEvent4(event) {
  if (!event || typeof event !== "object" || !event.id) {
    return false;
  }
  const id = String(event.id);
  if (state.processedEventIds.has(id)) {
    return true;
  }
  state.processedEventIds.add(id);
  if (state.processedEventIds.size > 1200) {
    state.processedEventIds = new Set(Array.from(state.processedEventIds).slice(-800));
  }
  return false;
}
function beginEventTurn4(event) {
  const turnId = typeof event.turnId === "string" ? event.turnId : "";
  if (!turnId) {
    return;
  }
  if (state.activeTurnId && state.activeTurnId !== turnId) {
    collapseAssistantDrafts4();
  }
  state.activeTurnId = turnId;
}
function persistedToolStatus(message) {
  const status = String(message.toolStatus ?? "").trim();
  if (status === "failed" || status === "blocked" || status === "running" || status === "completed") return status;
  const title = messageDisplayText2(message.content);
  if (/未成功|失败/.test(title)) return "failed";
  if (/被阻止/.test(title)) return "blocked";
  if (title.startsWith("正在")) return "running";
  return "completed";
}
function renderTranscriptMessages(messages, options = {}) {
  const nodes = [];
  const railEntries = [];
  const list = Array.isArray(messages) ? messages : [];
  for (let index = 0; index < list.length; index += 1) {
    const message = list[index];
    if (isPlainObject(message) && message.toolActivity === true) {
      if (toolActivityCoveredByProcess(list, index)) {
        continue;
      }
      const node2 = createActivityCardNode({
        title: messageDisplayText2(message.content),
        detail: String(message.toolDetail ?? ""),
        toolStatus: persistedToolStatus(message),
        collapsed: true
      });
      node2.setAttribute("aria-live", "off");
      nodes.push(node2);
      continue;
    }
    if (isThinkingProcessMessage(message)) {
      const next = list[index + 1];
      const sourceAppendix2 = isPlainObject(next) && next.role === "assistant" ? splitAssistantSourceAppendix(messageDisplayText2(next.content), next.sourceAppendix).sourceAppendix : "";
      const node2 = createThinkingProcessNode(message, {
        precedingTools: precedingToolActivities(list, index),
        finalText: followingAssistantText(list, index),
        sourceAppendix: sourceAppendix2
      });
      node2.setAttribute("aria-live", "off");
      nodes.push(node2);
      continue;
    }
    if (isInterruptedDraftMessage(message)) {
      const node2 = createInterruptedDraftNode(message);
      node2.setAttribute("aria-live", "off");
      nodes.push(node2);
      continue;
    }
    const role = visibleTranscriptRole(isPlainObject(message) ? message.role : message);
    if (!role) {
      continue;
    }
    const attachments = role === "user" ? transcriptMessageAttachments(message) : [];
    const { text, sourceAppendix } = role === "assistant" ? splitAssistantSourceAppendix(messageDisplayText2(message.content), message.sourceAppendix) : { text: userTranscriptDisplayText(message.content, attachments), sourceAppendix: "" };
    if (sourceAppendix && !isThinkingProcessMessage(list[index - 1])) {
      nodes.push(createThinkingProcessNode(null, { sourceAppendix }));
    }
    const node = createMessageNode4(role, role === "assistant" ? "Ant Code" : "你", text, attachments);
    node.setAttribute("aria-live", "off");
    if (role === "user") node.dataset.promptTurn = "true";
    railEntries.push({ role, text: text ?? "", node });
    nodes.push(node);
  }
  if (options.prepend) {
    hideEmptyState2();
    const anchor = transcriptFirstContentNode4();
    for (const node of nodes) {
      els.transcript.insertBefore(node, anchor);
    }
    trimTranscriptWindow4({ direction: "prepend", preserveAnchor: false });
    adoptPromptRailEntries(railEntries, { prepend: true });
    return nodes;
  }
  for (const node of nodes) {
    appendTranscriptNode4(node, { deferTrim: true });
  }
  trimTranscriptWindow4({ direction: "append", preserveAnchor: !state.transcriptFollowing });
  adoptPromptRailEntries(railEntries);
  return nodes;
}
var legacySourceBlock = (number) => String.raw`(?:［${number}］|\[${number}\])[ \t]*(?:网页正文|搜索摘要|信源原文|摘要|连接器返回)(?: · [^\n]+)?\n[ \t]*\n\x60{3}quote[ \t]*\n(?:(?!\x60{3})[^\n]*\n)+\x60{3}[ \t]*`;
var legacySourceAppendix = new RegExp(
  String.raw`(?:^|\n[ \t]*\n)((?:引用来自搜索摘要，正文待核实。\n[ \t]*\n)?${legacySourceBlock(1)}(?:\n[ \t]*\n${legacySourceBlock(2)})?)$`
);
function splitAssistantSourceAppendix(text, appendix) {
  const normalized = text.replace(/\r\n?/g, "\n").trimEnd();
  if (typeof appendix === "string" && appendix.trim()) {
    const sourceAppendix = appendix.replace(/\r\n?/g, "\n").trimEnd();
    if (normalized === sourceAppendix) return { text: "", sourceAppendix };
    const suffix = `

${sourceAppendix}`;
    if (normalized.endsWith(suffix)) return { text: normalized.slice(0, -suffix.length), sourceAppendix };
  }
  const match = legacySourceAppendix.exec(normalized);
  if (match) {
    const sourceBlocks = parseMarkdownBlocks(match[1]);
    const finalBlocks = parseMarkdownBlocks(normalized).slice(-sourceBlocks.length);
    if (JSON.stringify(finalBlocks) === JSON.stringify(sourceBlocks)) {
      return { text: normalized.slice(0, match.index), sourceAppendix: match[1] };
    }
  }
  return { text, sourceAppendix: "" };
}
function renderSessionFailure(failure2) {
  if (!isPlainObject(failure2) || failure2.kind !== "gateway") {
    return;
  }
  const primary = String(failure2.upstreamMessage ?? failure2.message ?? "").trim() || "模型网关请求失败";
  const details = [
    primary,
    Number.isInteger(failure2.httpStatus) ? `HTTP ${failure2.httpStatus}` : null,
    Number.isInteger(failure2.attempts) && Number(failure2.attempts) > 1 ? `已尝试 ${failure2.attempts} 次` : null,
    failure2.code ? String(failure2.code) : null
  ].filter(Boolean);
  appendActivity({
    title: "模型请求失败",
    detail: details.join(" · "),
    severity: "danger",
    collapsed: false
  });
}
function setTranscriptPaging(page = null) {
  const record = isPlainObject(page) ? page : {};
  state.transcriptPaging = {
    cursor: record.cursor ?? record.nextCursor ?? null,
    hasMore: record.hasMore === true,
    loading: false,
    error: "",
    total: Number.isFinite(Number(record.total)) ? Number(record.total) : 0
  };
  renderTranscriptHistoryStatus4();
}
function renderTranscriptHistoryStatus4() {
  if (!state.currentSessionId) {
    removeTranscriptHistoryStatus4();
    return;
  }
  const paging = state.transcriptPaging;
  if (!paging.hasMore && !paging.loading && !paging.error) {
    removeTranscriptHistoryStatus4();
    return;
  }
  if (!state.transcriptHistoryNode) {
    state.transcriptHistoryNode = document.createElement("button");
    state.transcriptHistoryNode.type = "button";
    state.transcriptHistoryNode.className = "history-loader";
    state.transcriptHistoryNode.addEventListener("click", () => loadOlderTranscript());
  }
  state.transcriptHistoryNode.disabled = paging.loading;
  state.transcriptHistoryNode.dataset.state = paging.error ? "error" : paging.loading ? "loading" : "idle";
  state.transcriptHistoryNode.textContent = paging.error ? "加载失败，点击重试" : paging.loading ? "正在加载更早记录" : "加载更早记录";
  if (els.transcript.firstChild !== state.transcriptHistoryNode) {
    els.transcript.insertBefore(state.transcriptHistoryNode, els.transcript.firstChild);
  }
}
function removeTranscriptHistoryStatus4() {
  state.transcriptHistoryNode?.remove();
  state.transcriptHistoryNode = null;
}
function transcriptFirstContentNode4() {
  let node = state.transcriptHistoryNode?.parentElement === els.transcript ? state.transcriptHistoryNode.nextSibling : els.transcript.firstChild;
  if (node === els.emptyState) node = node.nextSibling;
  return node;
}
function handleTranscriptScroll3() {
  syncTranscriptFollowState2();
  syncPromptRailActive();
  if (els.transcript.scrollTop > 180) {
    return;
  }
  if (!state.transcriptPaging.hasMore || state.transcriptPaging.loading) {
    return;
  }
  loadOlderTranscript();
}
async function loadOlderTranscript() {
  if (!state.currentSessionId || !state.transcriptPaging.hasMore || state.transcriptPaging.loading) {
    return;
  }
  const sessionId = state.currentSessionId;
  const request = beginScopedRequest("transcript", sessionId);
  const before = state.transcriptPaging.cursor;
  state.transcriptPaging.loading = true;
  state.transcriptPaging.error = "";
  renderTranscriptHistoryStatus4();
  const previousHeight = els.transcript.scrollHeight;
  const previousTop = els.transcript.scrollTop;
  const anchor = transcriptFirstContentNode4();
  const anchorTop = transcriptNodeTop4(anchor);
  const result = await getJson(`/api/sessions/${encodeURIComponent(sessionId)}/transcript?${new URLSearchParams({
    before: String(before ?? ""),
    limit: "100"
  }).toString()}`, { signal: request.signal }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error), aborted: isAbortError(error) }));
  if (!isCurrentScopedRequest(request) || state.currentSessionId !== sessionId) return;
  finishScopedRequest(request);
  state.transcriptPaging.loading = false;
  if (result.aborted) return;
  if (!result.ok) {
    state.transcriptPaging.error = result.error ?? "加载失败";
    renderTranscriptHistoryStatus4();
    return;
  }
  const page = result.transcriptPage;
  state.transcriptPaging.cursor = page?.cursor ?? page?.nextCursor ?? null;
  state.transcriptPaging.hasMore = page?.hasMore === true;
  const pageTotal = Number(page?.total);
  state.transcriptPaging.total = Number.isFinite(pageTotal) ? pageTotal : state.transcriptPaging.total;
  renderTranscriptMessages(result.transcript ?? [], { prepend: true });
  state.transcriptPaging.error = "";
  renderTranscriptHistoryStatus4();
  if (!restoreTranscriptNodeAnchor4(anchor, anchorTop)) {
    const delta = els.transcript.scrollHeight - previousHeight;
    els.transcript.scrollTop = previousTop + delta;
  }
}
function renderWorkflowPanel4(workflow, summary = null) {
  const record = isPlainObject(workflow) ? workflow : null;
  const todos = Array.isArray(record?.todos) ? record.todos : [];
  const plan = isPlainObject(record?.plan) ? record.plan : null;
  const steps = Array.isArray(plan?.steps) ? plan.steps : [];
  if (state.workflowNode) {
    state.workflowNode.remove();
    state.workflowNode = null;
  }
  if (!record || !todos.length && !steps.length) {
    state.workflow = null;
    state.workflowExpanded = false;
    renderWorkflowStrip2();
    return;
  }
  state.workflow = {
    ...record,
    todos,
    plan: plan ? { ...plan, steps } : void 0
  };
  renderWorkflowStrip2();
}
function renderWorkflowStrip2() {
  if (!state.workflow || !state.workflow.todos?.length && !state.workflow.plan?.steps?.length) {
    els.workflowStrip.classList.add("hidden");
    els.workflowStrip.innerHTML = "";
    return;
  }
  const totals = summarizeWorkflow4(state.workflow);
  const percent = totals.total > 0 ? Math.round(totals.completed / totals.total * 100) : 0;
  const activeItem = currentWorkflowItem4(state.workflow);
  const title = activeItem ? `正在：${activeItem.content ?? activeItem.title ?? ""}` : totals.completed === totals.total && totals.total > 0 ? "任务已完成" : "等待下一步";
  els.workflowStrip.classList.remove("hidden");
  els.workflowStrip.innerHTML = `
    <button class="workflow-strip-toggle" type="button" data-action="toggle-workflow" aria-expanded="${state.workflowExpanded ? "true" : "false"}">
      <span class="workflow-strip-label">任务进度</span>
      <strong>${totals.completed}/${totals.total}</strong>
      <span class="workflow-strip-current">${escapeHtml(title)}</span>
      <span class="workflow-strip-percent">${percent}%</span>
      <span class="workflow-strip-chevron">${state.workflowExpanded ? "收起" : "展开"}</span>
    </button>
    <div class="workflow-strip-meter"><span style="width: ${percent}%"></span></div>
    ${state.workflowExpanded ? `<div class="workflow-strip-detail">
      ${state.workflow.todos?.length ? workflowSection4("Todo", state.workflow.todos, Number.POSITIVE_INFINITY) : ""}
      ${state.workflow.plan?.steps?.length ? workflowSection4("Plan", state.workflow.plan.steps, Number.POSITIVE_INFINITY) : ""}
    </div>` : ""}
  `;
}
function currentWorkflowItem4(workflow) {
  const record = isPlainObject(workflow) ? workflow : {};
  const todos = Array.isArray(record.todos) ? record.todos : [];
  const plan = isPlainObject(record.plan) ? record.plan : {};
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  const items = [...todos, ...steps];
  return items.find((item) => normalizeWorkflowStatus4(item.status) === "in_progress") ?? items.find((item) => normalizeWorkflowStatus4(item.status) === "pending") ?? null;
}
function workflowSection4(label, items = [], limit = 8) {
  return `
    <div class="workflow-section">
      <div class="workflow-section-title">${label}</div>
      <div class="workflow-list">
        ${items.slice(0, limit).map((item) => workflowItem4(item)).join("")}
      </div>
    </div>
  `;
}
function workflowItem4(item = {}) {
  const status = normalizeWorkflowStatus4(item.status);
  return `
    <div class="workflow-item ${status}">
      <span class="workflow-mark"></span>
      <span class="workflow-text">${escapeHtml(item.content ?? item.title ?? "")}</span>
    </div>
  `;
}
function normalizeWorkflowStatus4(status) {
  if (status === "completed" || status === "in_progress" || status === "cancelled") {
    return status;
  }
  return "pending";
}
function summarizeWorkflow4(workflow) {
  const items = [...workflow?.todos ?? [], ...workflow?.plan?.steps ?? []];
  return {
    total: items.length,
    pending: items.filter((item) => item.status === "pending").length,
    in_progress: items.filter((item) => item.status === "in_progress").length,
    completed: items.filter((item) => item.status === "completed").length,
    cancelled: items.filter((item) => item.status === "cancelled").length
  };
}
function appendMessage4(kind, label, text, attachments = []) {
  const wasAtBottom = isTranscriptNearBottom2();
  const node = createMessageNode4(kind, label, text, attachments);
  if (kind === "user" && label === "你") node.dataset.promptTurn = "true";
  appendTranscriptNode4(node);
  if (kind === "user" && label === "你") registerPromptTurn(node, text ?? "");
  else if (kind === "user") closePromptRailResponse();
  else if (kind === "assistant") notePromptRailResponse(text ?? "");
  scrollTranscript({ onlyIfNearBottom: true, wasAtBottom });
  if (kind === "assistant") announceStatus("收到新的助手回复");
}
function createMessageNode4(kind, label, text, attachments = []) {
  hideEmptyState2();
  const node = document.createElement("article");
  node.className = `message ${kind}`;
  node.setAttribute("aria-live", "off");
  node.innerHTML = `
    <div class="message-label">${escapeHtml(label)}</div>
    <div class="message-body"></div>
  `;
  const body = node.querySelector(".message-body");
  if (kind === "assistant") renderFinalAssistantBody3(body, text);
  else {
    renderMessageText2(body, text ?? "", { markdown: false });
    appendMessageAttachmentChips(body, attachments);
  }
  return node;
}
function appendMessageAttachmentChips(body, attachments) {
  if (!body) {
    return;
  }
  const items = normalizeAttachmentMetadata2(attachments);
  if (items.length === 0) {
    return;
  }
  const row = document.createElement("div");
  row.className = "message-attachments";
  for (const item of items) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "file-link attachment-chip";
    button.dataset.file = resolveAttachedFilePath(item);
    const name = String(item.name ?? "file");
    button.textContent = name;
    button.title = name;
    row.append(button);
  }
  body.append(row);
  bindRichContent2(row);
}
function resolveAttachedFilePath(item) {
  const stored = String(item.path ?? "").trim().replace(/\\/g, "/");
  if (stored) {
    return stored;
  }
  const base = String(item.name ?? "").split(/[/\\]/).pop() ?? "";
  const files = Array.isArray(state.files) ? state.files : [];
  const match = [...files].reverse().find((file) => {
    const relative = String(file.relativePath ?? "").replace(/\\/g, "/");
    const name = String(file.name ?? "");
    return name === base || relative.endsWith(`/${base}`) || relative.endsWith(base);
  });
  return match?.relativePath ?? base;
}
function appendTranscriptNode4(node, options = {}) {
  hideEmptyState2();
  els.transcript.append(node);
  if (!options.deferTrim) {
    trimTranscriptWindow4({ direction: "append", preserveAnchor: !state.transcriptFollowing });
  }
}
function trimTranscriptWindow4(options = {}) {
  const direction = options.direction === "prepend" ? "prepend" : "append";
  const windowSide = direction === "prepend" ? "newer" : "older";
  const markerKey = windowSide === "newer" ? "newerNode" : "olderNode";
  const willAddMarker = !state.transcriptWindow[markerKey];
  const limit = Math.max(1, TRANSCRIPT_DOM_LIMIT - (willAddMarker ? 1 : 0));
  const nodes = Array.from(els.transcript.children ?? []);
  const toRemove = selectTranscriptNodesToRemove3(nodes, limit, direction, isProtectedTranscriptNode4);
  if (toRemove.length === 0) return 0;
  const anchor = options.preserveAnchor ? captureTranscriptViewportAnchor4(new Set(toRemove)) : null;
  for (const node of toRemove) node.remove();
  const countKey = windowSide === "newer" ? "unloadedNewer" : "unloadedOlder";
  state.transcriptWindow[countKey] += toRemove.length;
  renderTranscriptWindowMarker4(windowSide);
  restoreTranscriptViewportAnchor4(anchor);
  return toRemove.length;
}
function isProtectedTranscriptNode4(node) {
  return node === els.emptyState || node === state.transcriptHistoryNode || node === state.workflowNode || node === state.transcriptWindow.olderNode || node === state.transcriptWindow.newerNode || node.classList.contains("draft-message") || node instanceof HTMLElement && node.dataset.promptTurn === "true";
}

// src/model-gateway/vision-capabilities.ts
var VISION_HINT = /vision|visual|image|omni|multimodal|(?:^|[^a-z0-9])vl(?:$|[^a-z0-9])|-vl|qwen-vl/i;
var TEXT_ONLY = /(?:^|[^a-z0-9])(?:luna|embed(?:ding)?|whisper|tts|asr)(?:$|[^a-z0-9])/i;
function inferModelSupportsImages(modelId, catalogModalities) {
  const evidence = classifyModelVisionEvidence(modelId, catalogModalities);
  return evidence === "catalog" || evidence === "hint";
}
function classifyModelVisionEvidence(modelId, catalogModalities) {
  if (catalogListsImageModality(catalogModalities)) {
    return "catalog";
  }
  const id = String(modelId ?? "").trim().toLowerCase();
  if (!id) {
    return "uncertain";
  }
  if (TEXT_ONLY.test(id)) {
    return "text-only";
  }
  if (VISION_HINT.test(id)) {
    return "hint";
  }
  return "uncertain";
}
function needsVisionCapabilityProbe(modelId, catalogModalities) {
  const evidence = classifyModelVisionEvidence(modelId, catalogModalities);
  return evidence === "uncertain" || evidence === "hint";
}
function catalogListsImageModality(modalities) {
  if (!Array.isArray(modalities)) {
    return false;
  }
  return modalities.some((entry) => {
    const text = String(entry ?? "").trim().toLowerCase();
    return ["image", "images", "vision", "visual", "multimodal", "图片", "视觉"].includes(text);
  });
}

// src/model-gateway/models.ts
var DEFAULT_MODEL_OPTIONS = Object.freeze([
  {
    id: "claude-sonnet-4-5-20250929",
    label: "Sonnet 4.5",
    description: "Balanced coding model exposed by the local lab adapter.",
    thinking: false,
    modalities: ["text"],
    contextTokens: 2e5
  },
  {
    id: "claude-sonnet-4-5-20250929-thinking",
    label: "Sonnet 4.5 Thinking",
    description: "Adapter model with provider-exposed reasoning deltas when available.",
    thinking: true,
    modalities: ["text"],
    contextTokens: 2e5
  },
  {
    id: "claude-haiku-4-5-20251001",
    label: "Haiku 4.5",
    description: "Lower-latency local adapter model for lighter work.",
    thinking: false,
    modalities: ["text"],
    contextTokens: 2e5
  }
]);

// src/model-gateway/reasoning-capabilities.ts
var PROBE_EFFORT_IDS = Object.freeze(["none", "off", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"]);
var LEGACY_GPT56_ULTRA_PRESET_IDS = Object.freeze(["low", "medium", "high", "xhigh", "max", "ultra"]);
var EFFORT_PATHS = Object.freeze([
  ["reasoningEfforts"],
  ["supportedReasoningEfforts"],
  ["reasoning_efforts"],
  ["supported_reasoning_efforts"],
  ["supported_reasoning_levels"],
  ["reasoning", "efforts"],
  ["reasoning", "supportedEfforts"],
  ["reasoning", "supported_efforts"],
  ["capabilities", "reasoning", "efforts"],
  ["capabilities", "reasoning", "supported_efforts"],
  ["capabilities", "reasoningEfforts"],
  ["capabilities", "reasoning_efforts"]
]);
var DEFAULT_PATHS = Object.freeze([
  ["defaultReasoningEffort"],
  ["default_reasoning_effort"],
  ["reasoningEffort"],
  ["reasoning_effort"],
  ["reasoning", "default"],
  ["reasoning", "defaultEffort"],
  ["reasoning", "default_effort"],
  ["capabilities", "reasoning", "default"],
  ["capabilities", "reasoning", "default_effort"]
]);
var SUPPORT_PATHS = Object.freeze([
  ["supportsReasoningEffort"],
  ["supports_reasoning_effort"],
  ["supportsReasoning"],
  ["supports_reasoning"],
  ["reasoning", "supported"],
  ["reasoning", "enabled"],
  ["capabilities", "reasoning", "supported"],
  ["capabilities", "reasoning", "enabled"]
]);
var KNOWN_PRESETS = Object.freeze([
  Object.freeze({
    id: "xai.grok-4.5-4.6",
    modelIds: Object.freeze(["grok-4.5", "grok-4.6", "grok-4.7"]),
    protocols: Object.freeze(["openai-responses"]),
    efforts: Object.freeze(["low", "medium", "high", "xhigh"]),
    defaultEffort: "high"
  }),
  Object.freeze({
    id: "deepseek.v4-pro",
    modelIds: Object.freeze(["deepseek-v4-pro"]),
    protocols: Object.freeze(["openai-chat"]),
    efforts: Object.freeze(["low", "medium", "high", "xhigh"]),
    defaultEffort: "high"
  }),
  Object.freeze({
    id: "gpt-5.6.sol",
    modelIds: Object.freeze(["gpt-5.6-sol"]),
    protocols: Object.freeze(["openai-chat", "openai-responses"]),
    efforts: Object.freeze(["low", "medium", "high", "xhigh"]),
    defaultEffort: "high"
  }),
  Object.freeze({
    id: "gpt-5.6.terra",
    modelIds: Object.freeze(["gpt-5.6-terra"]),
    protocols: Object.freeze(["openai-chat", "openai-responses"]),
    efforts: Object.freeze(["low", "medium", "high", "xhigh"]),
    defaultEffort: "high"
  }),
  Object.freeze({
    id: "gpt-5.6.luna",
    modelIds: Object.freeze(["gpt-5.6-luna"]),
    protocols: Object.freeze(["openai-chat", "openai-responses"]),
    efforts: Object.freeze(["low", "medium", "high", "xhigh"]),
    defaultEffort: "high"
  })
]);
var STANDARD_THINKING_EFFORTS = Object.freeze(["low", "medium", "high", "xhigh"]);
var AUTOMATIC_MAX_GUESSES = Object.freeze([
  Object.freeze(["low", "medium", "high", "xhigh", "max"]),
  Object.freeze(["off", "high", "max"]),
  Object.freeze(["none", "low", "medium", "high", "xhigh", "max"])
]);
function preferPrefixedCatalog(models) {
  const coveredBare = /* @__PURE__ */ new Set();
  for (const model of models) {
    const id = String(model.id ?? "").trim();
    const slash = id.lastIndexOf("/");
    if (slash > 0 && slash < id.length - 1) coveredBare.add(id.slice(slash + 1).toLowerCase());
  }
  return models.filter((model) => {
    const id = String(model.id ?? "").trim();
    if (!id || id.includes("/")) return Boolean(id);
    return !coveredBare.has(id.toLowerCase());
  });
}

// src/dashboard/public/model-groups.ts
function visibleAgentModelCandidates(catalogModels, registeredModels) {
  const visibleIds = new Set(preferPrefixedCatalog([...catalogModels, ...registeredModels]).map((model) => model.id));
  const catalog = catalogModels.filter((model) => visibleIds.has(model.id));
  const registered = registeredModels.filter((model) => visibleIds.has(model.id));
  const catalogIds = new Set(catalog.map((model) => model.id));
  return {
    catalog,
    registered,
    registeredOnly: registered.filter((model) => !catalogIds.has(model.id))
  };
}
function modelPickerLabel(model, models) {
  const remark = model.label && model.label !== model.id ? model.label : "";
  const label = remark ? `${model.id} (${remark})` : model.id;
  const duplicates = models.filter((other) => other.id === model.id && (other.label || other.id) === (model.label || model.id));
  if (duplicates.length < 2) return label;
  return `${label} (配置 ${duplicates.findIndex((other) => other.switchProfileId === model.switchProfileId) + 1})`;
}
function providerRouteLabel(profile) {
  const label = String(profile.label ?? "").trim();
  if (label && !/^https?:\/\//i.test(label)) return label;
  const id = String(profile.id ?? "").trim();
  if (id && !/^gw-[a-f0-9]+$/i.test(id)) return id;
  const model = profile.models?.[0];
  return model?.label || model?.id || id || "未命名路线";
}
function providerRouteGroups(profiles) {
  return profiles.map((profile) => ({
    id: profile.id,
    label: providerRouteLabel(profile),
    profiles: [profile]
  }));
}

// src/dashboard/public/app-ui4.ts
function renderTranscriptWindowMarker4(side) {
  const countKey = side === "newer" ? "unloadedNewer" : "unloadedOlder";
  const nodeKey = side === "newer" ? "newerNode" : "olderNode";
  let node = state.transcriptWindow[nodeKey];
  if (!node) {
    node = document.createElement("div");
    node.className = `transcript-unloaded ${side}`;
    node.setAttribute("role", "note");
    node.setAttribute("aria-live", "off");
    node.innerHTML = `<span></span><button type="button">恢复最近消息</button>`;
    node.querySelector("button").addEventListener("click", () => {
      if (state.currentSessionId) openSession(state.currentSessionId);
    });
    state.transcriptWindow[nodeKey] = node;
  }
  const count = state.transcriptWindow[countKey];
  node.querySelector("span").textContent = side === "newer" ? `较新的 ${count} 项已从页面卸载` : `较早的 ${count} 项已从页面卸载`;
  if (side === "newer") {
    els.transcript.append(node);
    return;
  }
  const before = state.transcriptHistoryNode?.parentElement === els.transcript ? state.transcriptHistoryNode.nextSibling : els.transcript.firstChild;
  els.transcript.insertBefore(node, before);
}
function captureTranscriptViewportAnchor4(excluded = /* @__PURE__ */ new Set()) {
  const transcriptTop = els.transcript.getBoundingClientRect?.().top ?? 0;
  for (const node of Array.from(els.transcript.children ?? [])) {
    if (excluded.has(node)) continue;
    const rect = node.getBoundingClientRect?.();
    if (rect && rect.height > 0 && rect.bottom >= transcriptTop) {
      return { node, offset: rect.top - transcriptTop };
    }
  }
  return null;
}
function restoreTranscriptViewportAnchor4(anchor) {
  if (!anchor?.node || anchor.node.parentElement !== els.transcript) return false;
  const transcriptTop = els.transcript.getBoundingClientRect?.().top ?? 0;
  const nextTop = anchor.node.getBoundingClientRect?.().top;
  if (!Number.isFinite(nextTop)) return false;
  els.transcript.scrollTop += nextTop - transcriptTop - Number(anchor.offset ?? 0);
  return true;
}
function transcriptNodeTop4(node) {
  if (!(node instanceof Element) || node.parentElement !== els.transcript) {
    return null;
  }
  return node.getBoundingClientRect().top;
}
function restoreTranscriptNodeAnchor4(node, previousTop) {
  if (!Number.isFinite(Number(previousTop)) || !(node instanceof Element) || node.parentElement !== els.transcript) return false;
  const nextTop = node.getBoundingClientRect().top;
  if (!Number.isFinite(nextTop)) return false;
  els.transcript.scrollTop += nextTop - Number(previousTop);
  return true;
}
function resetTranscriptWindow2() {
  state.transcriptWindow.olderNode?.remove();
  state.transcriptWindow.newerNode?.remove();
  state.transcriptWindow = {
    unloadedOlder: 0,
    unloadedNewer: 0,
    olderNode: null,
    newerNode: null
  };
}
function appendAssistantDraft4(event) {
  const wasAtBottom = isTranscriptNearBottom2();
  const draft = ensureRoundDraft(event.round);
  draft.text += String(event.text ?? "");
  scheduleDraftRender5(draft);
  scrollTranscript({ onlyIfNearBottom: true, wasAtBottom });
  setLiveTitle("正在生成回复");
}
function upsertToolActivityCard(activity) {
  if (activity.toolDraft !== true) return;
  const id = String(activity.toolUseId ?? activity.coalesceKey ?? "").trim();
  if (!id) return;
  const status = activity.toolDraftStatus === "completed" || activity.toolDraftStatus === "failed" || activity.toolDraftStatus === "blocked" ? activity.toolDraftStatus : "running";
  const title = status === "failed" ? recoverableToolFailureTitle(activity) : String(activity.title ?? "").trim();
  const detail = String(activity.detail ?? "");
  if (!state.toolActivityCards) state.toolActivityCards = /* @__PURE__ */ new Map();
  let card = state.toolActivityCards.get(id);
  if (!card) {
    state.draftEpoch = Number(state.draftEpoch ?? 0) + 1;
    const node = createActivityCardNode({ title, detail, toolStatus: status, collapsed: true });
    card = { node, order: nextProcessOrder() };
    state.toolActivityCards.set(id, card);
    hideEmptyState2();
    appendTranscriptNode4(node);
  } else {
    updateActivityCardNode(card.node, { title, detail, toolStatus: status, collapsed: true });
  }
  scrollTranscript({ onlyIfNearBottom: true });
}
function nextProcessOrder() {
  state.processOrder = Number(state.processOrder ?? 0) + 1;
  return state.processOrder;
}
function ensureRoundDraft(round) {
  hideEmptyState2();
  const roundNumber = typeof round === "number" && Number.isFinite(round) ? round : null;
  const turnKey = state.activeTurnId || "turn";
  const roundKey = `${turnKey}:${roundNumber ?? "current"}:${Number(state.draftEpoch ?? 0)}`;
  const existing = state.assistantDrafts.get(roundKey);
  if (existing) return existing;
  const node = document.createElement("article");
  node.className = "message assistant draft-message";
  node.setAttribute("aria-live", "off");
  const label = roundNumber != null ? `思考 · 第 ${roundNumber} 轮` : "思考";
  node.innerHTML = `
    <div class="message-label">${escapeHtml(label)}</div>
    <div class="message-body draft-plain-text"></div>
  `;
  const draft = {
    kind: "text",
    round: roundNumber,
    order: nextProcessOrder(),
    text: "",
    node,
    body: node.querySelector(".message-body"),
    renderedLength: 0
  };
  state.assistantDrafts.set(roundKey, draft);
  appendTranscriptNode4(node);
  return draft;
}
function scheduleDraftRender5(draft) {
  scheduleAnimationFrameOnce2(draft, "renderFrame", () => renderAssistantDraft5(draft));
}
function renderAssistantDraft5(draft, options = {}) {
  const wasAtBottom = isTranscriptNearBottom2();
  if (options.force) cancelScheduledAnimationFrame2(draft, "renderFrame");
  if (draft.renderedLength === String(draft.text ?? "").length) {
    return;
  }
  draft.renderedLength = appendPlainDraftDelta3(draft.body, draft.text, draft.renderedLength);
  scrollTranscript({ onlyIfNearBottom: true, wasAtBottom });
}
function toolBarTone(status) {
  const value = String(status ?? "").trim();
  if (value === "failed") return "tool-failed";
  if (value === "blocked") return "tool-blocked";
  if (value === "running") return "tool-running";
  return "tool-ok";
}
function toolBarMark(status) {
  const tone = toolBarTone(status);
  if (tone === "tool-failed") return "×";
  if (tone === "tool-blocked") return "!";
  if (tone === "tool-running") return "•";
  return "✓";
}
function createActivityCardNode(activity) {
  const node = document.createElement("div");
  const open = activity.collapsed ? "" : " open";
  node.className = activity.toolStatus ? `activity-card tool-bar ${toolBarTone(activity.toolStatus)}${open}` : `activity-card ${activity.severity ?? "info"}${open}`;
  const mark = activity.toolStatus ? `<span class="tool-mark" aria-hidden="true">${toolBarMark(activity.toolStatus)}</span>` : `<span class="status-dot"></span>`;
  node.innerHTML = `
    <button class="activity-head" type="button" aria-expanded="${activity.collapsed ? "false" : "true"}">
      ${mark}
      <div class="activity-title">${escapeHtml(activity.title ?? "")}</div>
      <span class="chevron">⌄</span>
    </button>
    <div class="activity-detail">${escapeHtml(activity.detail ?? "")}</div>
  `;
  const toggle = node.querySelector(".activity-head");
  toggle?.addEventListener("click", () => {
    node.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(node.classList.contains("open")));
  });
  return node;
}
function updateActivityCardNode(node, activity) {
  const open = activity.collapsed ? "" : " open";
  node.className = activity.toolStatus ? `activity-card tool-bar ${toolBarTone(activity.toolStatus)}${open}` : `activity-card ${activity.severity ?? "info"}${open}`;
  const title = node.querySelector(".activity-title");
  const detail = node.querySelector(".activity-detail");
  const toggle = node.querySelector(".activity-head");
  const mark = node.querySelector(".tool-mark");
  if (title) title.textContent = activity.title ?? "";
  if (detail) detail.textContent = activity.detail ?? "";
  if (mark && activity.toolStatus) mark.textContent = toolBarMark(activity.toolStatus);
  toggle?.setAttribute("aria-expanded", activity.collapsed ? "false" : "true");
}
function appendActivity(activity) {
  const wasAtBottom = isTranscriptNearBottom2();
  const node = createActivityCardNode(activity);
  appendTranscriptNode4(node);
  scrollTranscript({ onlyIfNearBottom: true, wasAtBottom });
  if (activity.severity === "danger" || activity.severity === "warning") announceStatus(activity.title);
}
function appendContextBoundary4(event = {}) {
  const wasAtBottom = isTranscriptNearBottom2();
  hideEmptyState2();
  const node = document.createElement("div");
  node.className = "context-boundary";
  node.setAttribute("role", "separator");
  node.innerHTML = `
    <span class="context-boundary-line" aria-hidden="true"></span>
    <span class="context-boundary-label">${escapeHtml(contextBoundaryText5(event))}</span>
    <span class="context-boundary-line" aria-hidden="true"></span>
  `;
  appendTranscriptNode4(node);
  scrollTranscript({ onlyIfNearBottom: true, wasAtBottom });
}
function contextBoundaryText5(event = {}) {
  const detail = String(event.detail ?? "").trim();
  if (detail) {
    return `${event.title ?? "聊天内容已压缩"}，${detail}`;
  }
  return "聊天内容已压缩，以下回复基于压缩后的上下文继续";
}
var TURN_ENDING_ACTIVITY_TYPES = /* @__PURE__ */ new Set([
  "gateway_error",
  "gateway_not_configured",
  "turn_complete",
  "pdf_vision_error",
  "turn_interrupted"
]);
function isRecoverableToolFailure(activity) {
  if (!activity || activity.status !== "failed") {
    return false;
  }
  const rawType = String(activity.rawType ?? "");
  if (TURN_ENDING_ACTIVITY_TYPES.has(rawType) || activity.source === "gateway") {
    return false;
  }
  if (activity.source === "tool" || rawType === "tool_finish" || rawType === "tool_start" || activity.toolName || activity.toolUseId) {
    return true;
  }
  return state.running === true && activity.source !== "session";
}
function recoverableToolFailureTitle(activity) {
  const raw = String(activity.title ?? "").trim().replace(/失败$/, "未成功");
  const title = raw || "工具未成功";
  return title.includes("本轮继续") ? title : `${title}，本轮继续`;
}
function handleActivity4(activity) {
  if (activity.toolDraft === true) {
    upsertToolActivityCard(activity);
  }
  if (activity.status === "running" || activity.status === "waiting") {
    updateLiveActivity5(activity);
    return;
  }
  removeLiveActivity5(activity);
  if (activity.toolDraft === true && activity.rawType === "tool_finish") {
    return;
  }
  if (isRecoverableToolFailure(activity)) {
    appendActivity({
      ...activity,
      title: recoverableToolFailureTitle(activity),
      detail: String(activity.detail ?? ""),
      severity: "notice",
      collapsed: true
    });
    return;
  }
  if (activity.status === "failed") {
    keepInterruptedAssistantDrafts();
  }
  if (activity.status === "failed" || activity.status === "blocked") {
    appendActivity({
      ...activity,
      title: String(activity.title ?? (activity.status === "failed" ? "发生错误" : "任务未完成")),
      detail: String(activity.detail ?? ""),
      severity: activity.status === "failed" ? "danger" : "warning",
      collapsed: false
    });
    return;
  }
  if (isMeaningfulCompletedActivity5(activity)) {
    state.completedActivities.push(activity);
  }
}
function isBackgroundSubagentActivity4(activity) {
  const rawType = String(activity?.rawType ?? "");
  return activity?.backgroundSubagent === true || activity?.kind === "terminal" || rawType.startsWith("subagent_group_") || rawType.startsWith("background_terminal_");
}
function handleBackgroundSubagentActivity4(activity) {
  const key = activity.coalesceKey || activity.groupId || activity.taskId || activity.id;
  const previous = state.backgroundSubagents.get(key) ?? emptyBackgroundSubagent;
  const rawType = String(activity.rawType ?? "");
  const kind = typeof activity.kind === "string" ? activity.kind : typeof previous.kind === "string" ? previous.kind : rawType.startsWith("background_terminal_") ? "terminal" : void 0;
  const merged = {
    ...previous,
    ...activity,
    kind,
    groupId: activity.groupId ?? previous.groupId ?? null,
    taskId: activity.taskId ?? previous.taskId ?? null,
    profile: activity.profile ?? previous.profile ?? null,
    waitFor: activity.waitFor ?? previous.waitFor ?? null,
    wakeParent: typeof activity.wakeParent === "boolean" ? activity.wakeParent : previous.wakeParent ?? null,
    summary: activity.summary || activity.detail || previous.summary || "",
    wakePromptQueued: activity.wakePromptQueued === true || previous.wakePromptQueued === true,
    status: backgroundSubagentDisplayStatus5(activity, previous)
  };
  if (backgroundSubagentVisible5(merged)) {
    state.backgroundSubagents.set(key, merged);
  } else {
    state.backgroundSubagents.delete(key);
  }
  updateLiveStatus4();
  updateRunStatusForBackground5(backgroundSubagentVisible5(merged) ? "空闲" : "完成");
}
function clearBackgroundSubagentStatus4(groupId) {
  const id = String(groupId ?? "").trim();
  if (id) {
    state.backgroundSubagents.delete(`subagent-group:${id}`);
    state.backgroundSubagents.delete(`background-terminal:${id}`);
    for (const [key, item] of state.backgroundSubagents.entries()) {
      if (item.groupId === id || item.taskId === id) {
        state.backgroundSubagents.delete(key);
      }
    }
  } else {
    for (const [key, item] of state.backgroundSubagents.entries()) {
      if (item.status === "waiting" || item.wakePromptQueued === true) {
        state.backgroundSubagents.delete(key);
      }
    }
  }
  if (state.backgroundSubagents.size === 0) {
    state.liveStatusExpanded = false;
  }
  updateLiveStatus4();
}
function reconcileBackgroundSubagentSnapshot(groups, snapshotAt) {
  const visibleGroups = Array.isArray(groups) ? groups.filter(backgroundSubagentVisible5) : [];
  const nextKeys = /* @__PURE__ */ new Set();
  const snapshotTime = Date.parse(String(snapshotAt ?? "")) || Date.now();
  for (const group of visibleGroups) {
    const id = String(group.groupId ?? group.taskId ?? "").trim();
    if (!id) {
      continue;
    }
    const key = group.kind === "terminal" ? `background-terminal:${id}` : `subagent-group:${id}`;
    nextKeys.add(key);
    const previous = state.backgroundSubagents.get(key) ?? emptyBackgroundSubagent;
    state.backgroundSubagents.set(key, {
      ...previous,
      backgroundSubagent: true,
      coalesceKey: key,
      rawType: "background_subagent_snapshot",
      title: group.kind === "terminal" ? group.status === "cancelling" ? "终端后台任务正在确认退出" : "终端后台运行中" : group.status === "waiting" ? "等待子智能体唤醒主控" : "子智能体后台运行中",
      kind: group.kind ?? previous.kind ?? "subagent",
      groupId: group.groupId ?? previous.groupId ?? null,
      taskId: group.taskId ?? previous.taskId ?? null,
      profile: group.profile ?? previous.profile ?? null,
      waitFor: group.waitFor ?? previous.waitFor ?? null,
      wakeParent: typeof group.wakeParent === "boolean" ? group.wakeParent : previous.wakeParent ?? null,
      summary: group.summary || previous.summary || "",
      wakePromptQueued: group.wakePromptQueued === true,
      stale: group.stale === true,
      staleKind: group.staleKind ?? null,
      staleReason: group.staleReason ?? "",
      lastProgressAt: group.lastProgressAt ?? null,
      heartbeatAt: group.heartbeatAt ?? null,
      staleSeconds: Number.isFinite(group.staleSeconds) ? group.staleSeconds : null,
      heartbeatAgeSeconds: Number.isFinite(group.heartbeatAgeSeconds) ? group.heartbeatAgeSeconds : null,
      cancellable: group.cancellable !== false,
      runningCount: Number.isFinite(group.runningCount) ? group.runningCount : previous.runningCount ?? null,
      taskCount: Number.isFinite(group.taskCount) ? group.taskCount : previous.taskCount ?? null,
      status: group.status,
      at: group.updatedAt ?? previous.at ?? (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  for (const [key, item] of state.backgroundSubagents.entries()) {
    const tracked = item.kind === "terminal" || item.groupId || String(key).startsWith("subagent-group:") || String(key).startsWith("background-terminal:");
    if (!tracked || nextKeys.has(key)) {
      continue;
    }
    const itemTime = Date.parse(String(item.at ?? ""));
    if (Number.isFinite(itemTime) && itemTime > snapshotTime) {
      continue;
    }
    state.backgroundSubagents.delete(key);
  }
  if (state.backgroundSubagents.size === 0) {
    state.liveStatusExpanded = false;
  }
  updateLiveStatus4();
  applyIdleRunStatus("完成");
}
function backgroundSubagentDisplayStatus5(activity, previous = {}) {
  if (activity.rawType === "subagent_group_wakeup" || activity.wakePromptQueued === true) {
    return "waiting";
  }
  if (activity.rawType === "subagent_group_started") {
    return "running";
  }
  if (activity.completed === true) {
    const wakeParent = typeof activity.wakeParent === "boolean" ? activity.wakeParent : previous.wakeParent;
    const waitFor = activity.waitFor ?? previous.waitFor;
    return wakeParent !== false && waitFor !== "none" ? "waiting" : activity.status ?? "completed";
  }
  return activity.status ?? previous.status ?? "running";
}
function backgroundSubagentVisible5(activity) {
  return activity.status === "starting" || activity.status === "running" || activity.status === "cancelling" || activity.status === "waiting" || activity.status === "stale" || activity.status === "lost";
}
function updateLiveActivity5(activity) {
  const key = activity.coalesceKey || activity.toolUseId || activity.id;
  state.liveActivities.set(key, activity);
  setLiveTitle(activity.title || "正在处理");
}
function removeLiveActivity5(activity) {
  const key = activity.coalesceKey || activity.toolUseId || activity.id;
  state.liveActivities.delete(key);
  updateLiveStatus4();
}
function setLiveTitle(title) {
  state.liveTitle = title;
  updateLiveStatus4();
}
function toggleLiveStatusDetails3() {
  if (state.pendingApproval) {
    showApproval4(state.pendingApproval);
    return;
  }
  if (state.backgroundSubagents.size === 0) {
    return;
  }
  state.liveStatusExpanded = !state.liveStatusExpanded;
  updateLiveStatus4();
}
function updateLiveStatus4() {
  const active = Array.from(state.liveActivities.values()).filter((activity) => activity.status === "running" || activity.status === "waiting");
  const background = Array.from(state.backgroundSubagents.values()).filter(backgroundSubagentVisible5);
  if (background.length === 0) {
    state.liveStatusExpanded = false;
  }
  const waitingApproval = Boolean(state.pendingApproval);
  const visible = state.running || active.length > 0 || background.length > 0 || waitingApproval || state.liveTitle;
  els.liveStatus.classList.toggle("hidden", !visible);
  els.liveStatus.classList.toggle("has-background-subagents", background.length > 0);
  els.liveStatus.classList.toggle("has-pending-approval", waitingApproval);
  els.liveStatus.classList.toggle("expanded", state.liveStatusExpanded && background.length > 0);
  els.activityToggle.disabled = background.length === 0 && !waitingApproval;
  els.activityToggle.setAttribute("aria-expanded", String(state.liveStatusExpanded && background.length > 0));
  els.activityToggle.setAttribute("aria-label", waitingApproval ? "打开权限确认" : background.length > 0 ? `${state.liveStatusExpanded ? "收起" : "展开"}后台活动详情` : "当前活动");
  if (!visible) {
    els.liveTitle.textContent = "";
    els.liveSubtasks.innerHTML = "";
    return;
  }
  const primary = primaryLiveActivity5(active);
  const subtasks = active.filter((activity) => activity.toolName === "agent_run");
  els.liveTitle.textContent = liveStatusTitle5(primary, subtasks, background);
  els.liveSubtasks.innerHTML = "";
  if (primary?.rawType === "gateway_retry") {
    const chip = document.createElement("div");
    chip.className = "live-chip retry";
    chip.innerHTML = `<span class="chip-pulse" aria-hidden="true"></span>${escapeHtml(gatewayRetryChipText5(primary))}`;
    els.liveSubtasks.append(chip);
  }
  for (const task of subtasks.slice(0, 4)) {
    const chip = document.createElement("div");
    chip.className = "live-chip";
    chip.innerHTML = `<span class="chip-pulse" aria-hidden="true"></span>${escapeHtml(task.profile ? `${task.profile} 子任务运行中` : "子智能体运行中")}`;
    els.liveSubtasks.append(chip);
  }
  renderBackgroundSubagentStatus5(background);
}
function liveStatusTitle5(primary, subtasks, background) {
  if (state.pendingApproval) {
    return state.approvalQueue.length > 0 ? `等待权限确认 · 还有 ${state.approvalQueue.length} 个排队` : "等待权限确认";
  }
  if (primary?.rawType === "gateway_retry") {
    return "网关响应异常，正在自动重试";
  }
  if (background.length > 0 && (!primary || primary.title === "开始任务")) {
    const counts = backgroundSubagentCounts5();
    if (counts.terminalStarting > 0) {
      return `${counts.terminalStarting} 个终端后台任务启动中`;
    }
    if (counts.terminals > 0) {
      return `${counts.terminals} 个终端后台任务运行中`;
    }
    if (counts.running > 0) {
      return `${counts.running} 个子智能体后台运行中`;
    }
    if (counts.lost > 0) {
      return `${counts.lost} 个子智能体疑似失联`;
    }
    if (counts.stale > 0) {
      return `${counts.stale} 个子智能体长时间无进展`;
    }
    if (counts.waiting > 0) {
      return "等待子智能体唤醒主控";
    }
  }
  return primary?.title === "开始任务" && subtasks.length > 0 ? "子智能体运行中" : primary?.title || state.liveTitle || "正在处理";
}
function primaryLiveActivity5(active) {
  return active.find((activity) => activity.rawType === "gateway_retry") || active.find((activity) => activity.toolName !== "agent_run") || active[0];
}
function gatewayRetryChipText5(activity) {
  const attempt = Number.isFinite(activity.retryAttempt) && Number.isFinite(activity.retryMaxAttempts) ? `${activity.retryAttempt}/${activity.retryMaxAttempts}` : "";
  const code = activity.retryCode ? String(activity.retryCode) : "gateway";
  const delay = Number.isFinite(activity.retryDelayMs) ? `${activity.retryDelayMs}ms` : "";
  return ["重试", attempt, code, delay].filter(Boolean).join(" · ");
}
function renderBackgroundSubagentStatus5(background) {
  if (background.length === 0) {
    return;
  }
  const ordered = background.sort((left, right) => String(right.at ?? "").localeCompare(String(left.at ?? "")));
  if (!state.liveStatusExpanded) {
    for (const item of ordered.slice(0, 3)) {
      const chip = document.createElement("div");
      chip.className = `live-chip background-subagent-chip ${item.status}`;
      const cancelKey = backgroundCancelKey4(item.groupId, item.taskId);
      const cancelling = state.backgroundCancelling.has(cancelKey);
      chip.innerHTML = `
        <span class="chip-pulse" aria-hidden="true"></span>
        ${escapeHtml(backgroundSubagentCompactLabel5(item))}
        ${backgroundSubagentCancellable5(item) ? `
          <button type="button" class="live-chip-cancel" data-background-cancel="true" data-group-id="${escapeHtml(item.groupId ?? "")}" data-task-id="${escapeHtml(item.taskId ?? "")}" ${cancelling ? "disabled" : ""}>${cancelling ? "回收中" : "回收"}</button>
        ` : ""}
      `;
      els.liveSubtasks.append(chip);
    }
    if (ordered.length > 3) {
      const more = document.createElement("div");
      more.className = "live-chip background-subagent-chip";
      more.textContent = `+${ordered.length - 3}`;
      els.liveSubtasks.append(more);
    }
    return;
  }
  for (const item of ordered) {
    const row = document.createElement("div");
    row.className = `live-subagent-row ${item.status}`;
    const cancelKey = backgroundCancelKey4(item.groupId, item.taskId);
    const cancelling = state.backgroundCancelling.has(cancelKey);
    row.innerHTML = `
      <div class="live-subagent-head">
        <div class="live-subagent-title">
          <span class="chip-pulse" aria-hidden="true"></span>
          <span>${escapeHtml(backgroundSubagentTitle5(item))}</span>
        </div>
        ${backgroundSubagentCancellable5(item) ? `
          <button type="button" class="live-subagent-cancel" data-background-cancel="true" data-group-id="${escapeHtml(item.groupId ?? "")}" data-task-id="${escapeHtml(item.taskId ?? "")}" ${cancelling ? "disabled" : ""}>${cancelling ? "回收中" : "回收"}</button>
        ` : ""}
      </div>
      <div class="live-subagent-meta">${escapeHtml(backgroundSubagentMeta5(item))}</div>
      ${item.staleReason ? `<div class="live-subagent-warning">${escapeHtml(item.staleReason)}</div>` : ""}
      ${item.summary ? `<div class="live-subagent-summary">${escapeHtml(item.summary)}</div>` : ""}
    `;
    els.liveSubtasks.append(row);
  }
}
function backgroundSubagentCompactLabel5(item) {
  if (item.kind === "terminal") {
    if (item.status === "starting") return "终端任务启动中";
    if (item.status === "cancelling") return "终端任务退出确认中";
    if (item.status === "stale") return "终端任务回收中";
    return "终端后台运行";
  }
  const profile = item.profile ? `${item.profile} ` : "";
  if (item.status === "waiting") return `${profile}等待唤醒`;
  if (item.status === "lost") return `${profile}疑似失联`;
  if (item.status === "stale") return `${profile}无进展`;
  return `${profile}后台运行`;
}
function backgroundSubagentTitle5(item) {
  if (item.kind === "terminal") {
    if (item.status === "starting") return "终端后台任务启动中";
    if (item.status === "cancelling") return "终端后台任务退出确认中";
    if (item.status === "stale") return "终端后台任务回收中";
    return "终端后台任务运行中";
  }
  const profile = item.profile ? `${item.profile} ` : "";
  if (item.status === "waiting") return `${profile}等待主控接续`;
  if (item.status === "lost") return `${profile}子智能体疑似失联`;
  if (item.status === "stale") return `${profile}子智能体长时间无进展`;
  return `${profile}子智能体运行中`;
}
function waitForDisplay(value) {
  if (value === "all") return "等待全部完成";
  if (value === "any") return "等待任一完成";
  if (value === "none") return "完成后不接续";
  return value ? String(value) : "";
}
function backgroundSubagentMeta5(item) {
  if (item.kind === "terminal") {
    return [
      item.taskId ? `任务 ${item.taskId}` : null,
      item.status === "starting" ? "启动中" : null,
      item.status === "cancelling" ? "退出确认中" : null,
      item.runningCount === 1 ? "运行中" : null,
      item.lastProgressAt ? `更新 ${formatRelativeTime5(item.lastProgressAt)}` : null
    ].filter(Boolean).join(" · ");
  }
  return [
    item.groupId ? `组 ${item.groupId}` : null,
    item.taskId ? `任务 ${item.taskId}` : null,
    waitForDisplay(item.waitFor) || null,
    Number.isFinite(item.runningCount) && Number.isFinite(item.taskCount) ? `${item.runningCount}/${item.taskCount} 运行中` : null,
    item.lastProgressAt ? `进展 ${formatRelativeTime5(item.lastProgressAt)}` : null,
    item.heartbeatAt ? `心跳 ${formatRelativeTime5(item.heartbeatAt)}` : null,
    item.wakeParent === false ? "仅记录" : "自动唤醒"
  ].filter(Boolean).join(" · ");
}
function backgroundSubagentCancellable5(item) {
  return item.cancellable !== false && (item.status === "starting" || item.status === "running" || item.status === "stale" || item.status === "lost");
}
function resetLiveStatus(options = {}) {
  state.running = false;
  state.liveTitle = "";
  state.liveActivities.clear();
  if (!options.keepBackgroundSubagents) {
    state.backgroundSubagents.clear();
    state.liveStatusExpanded = false;
  }
  updateLiveStatus4();
  updateSendButton();
}
function backgroundSubagentCounts5() {
  const items = Array.from(state.backgroundSubagents.values()).filter(backgroundSubagentVisible5);
  const subagents = items.filter((item) => item.kind !== "terminal");
  const terminals = items.filter((item) => item.kind === "terminal");
  return {
    running: subagents.filter((item) => item.status === "running").length,
    terminalStarting: terminals.filter((item) => item.status === "starting").length,
    terminals: terminals.filter((item) => item.status === "running" || item.status === "cancelling").length,
    terminalStale: terminals.filter((item) => item.status === "stale").length,
    stale: subagents.filter((item) => item.status === "stale").length,
    lost: subagents.filter((item) => item.status === "lost").length,
    waiting: subagents.filter((item) => item.status === "waiting").length
  };
}
function idleRunStatus4(fallback) {
  const counts = backgroundSubagentCounts5();
  if (counts.terminalStarting > 0) {
    return "终端后台任务启动中";
  }
  if (counts.terminals > 0) {
    return "终端后台任务运行中";
  }
  if (counts.terminalStale > 0) {
    return "终端后台任务回收中";
  }
  if (counts.running > 0) {
    return "子智能体运行中";
  }
  if (counts.lost > 0) {
    return "子智能体疑似失联";
  }
  if (counts.stale > 0) {
    return "子智能体无进展";
  }
  if (counts.waiting > 0) {
    return "等待子智能体唤醒";
  }
  return fallback;
}
function applyIdleRunStatus(fallback = "空闲") {
  if (state.running) {
    return;
  }
  els.runStatus.textContent = idleRunStatus4(fallback);
}
function updateRunStatusForBackground5(fallback = "空闲") {
  if (state.running) {
    return;
  }
  const current = els.runStatus.textContent.trim();
  const base = /子智能体|终端后台任务|唤醒/.test(current) ? fallback : current || fallback;
  els.runStatus.textContent = idleRunStatus4(base);
}
function updateSessionStatus(status) {
  if (!status || typeof status !== "object") {
    renderComposerStatus3();
    return;
  }
  state.sessionStatus = {
    ...state.sessionStatus,
    ...status,
    context: status.context ?? state.sessionStatus?.context ?? null
  };
  state.models = markCurrentModel(state.models, state.sessionStatus.model);
  renderComposerStatus3();
  renderSettingsView3();
}
function updateTurnChangeStats(stats, options = {}) {
  if (options.reset) {
    resetTurnChangeStats();
    return;
  }
  if (!stats || typeof stats !== "object") {
    renderComposerStatus3();
    return;
  }
  const normalized = normalizeChangeStats5(stats);
  if (options.replace) {
    state.turnChangeStats = normalized;
  } else {
    state.turnChangeStats = {
      additions: state.turnChangeStats.additions + normalized.additions,
      deletions: state.turnChangeStats.deletions + normalized.deletions,
      files: state.turnChangeStats.files + normalized.files,
      redacted: state.turnChangeStats.redacted || normalized.redacted,
      truncated: state.turnChangeStats.truncated || normalized.truncated,
      approximate: state.turnChangeStats.approximate || normalized.approximate
    };
  }
  renderComposerStatus3();
}
function resetTurnChangeStats() {
  state.turnChangeStats = { additions: 0, deletions: 0, files: 0, redacted: false, truncated: false, approximate: false };
  renderComposerStatus3();
}
function normalizeChangeStats5(stats) {
  return {
    additions: nonNegativeInteger5(stats.additions),
    deletions: nonNegativeInteger5(stats.deletions),
    files: nonNegativeInteger5(stats.files),
    redacted: stats.redacted === true,
    truncated: stats.truncated === true,
    approximate: stats.approximate === true
  };
}
function renderComposerStatus3() {
  setConnectionState2(state.connectionState);
  if (!els.modelStatus || !els.contextStatus || !els.changeStatus) {
    return;
  }
  const selection = currentModelSelection5();
  const model = selection.model?.id || state.sessionStatus?.model || "";
  const modelInfo = selection.model ?? currentModelInfo5(model);
  const context = state.sessionStatus?.context ?? null;
  els.modelStatus.innerHTML = selection.resolved === false ? unresolvedModelStatusHtml5() : modelStatusHtml5(modelInfo, model);
  const toggle = els.modelStatus.querySelector("#model-status-toggle");
  if (toggle) {
    toggle.disabled = state.running || state.modelSwitching;
  }
  els.contextStatus.textContent = `上下文 ${formatContextUsage5(context)}`;
  const stats = state.turnChangeStats;
  const hasChanges = nonNegativeInteger5(stats.additions) > 0 || nonNegativeInteger5(stats.deletions) > 0 || stats.redacted === true;
  els.changeStatus.classList.toggle("hidden", !hasChanges);
  if (hasChanges) {
    const suffix = [
      stats.files ? `${stats.files} 文件` : null,
      stats.redacted ? "敏感差异已隐藏" : null,
      stats.truncated ? "已截断" : null,
      stats.approximate ? "近似" : null
    ].filter(Boolean).join(" · ");
    els.changeStatus.innerHTML = `
      <span class="change-label">本轮</span>
      <span class="change-add">+${nonNegativeInteger5(stats.additions)}</span>
      <span class="change-del">-${nonNegativeInteger5(stats.deletions)}</span>
      ${suffix ? `<span class="change-meta">· ${escapeHtml(suffix)}</span>` : ""}
    `;
  } else {
    els.changeStatus.replaceChildren();
  }
}
function modelStatusHtml5(modelInfo, fallbackModel) {
  const label = modelInfo?.label || fallbackModel || "未配置";
  const source = modelSourceLabel5(modelInfo);
  const efforts = normalizeReasoningEfforts6(modelInfo?.reasoningEfforts);
  const sessionDefinesEffort = Object.prototype.hasOwnProperty.call(state.sessionStatus ?? emptySessionStatus, "reasoningEffort");
  const selectedEffort = configuredReasoningEffort5(
    sessionDefinesEffort ? state.sessionStatus?.reasoningEffort : modelInfo?.reasoningEffort,
    efforts
  );
  const reasoningDisabled = state.running || state.modelSwitching || state.reasoningEffortSwitching || efforts.length === 0;
  return `
    <button class="model-status-summary" id="model-status-toggle" type="button" aria-haspopup="dialog" aria-controls="model-panel" aria-expanded="${state.modelPanelOpen ? "true" : "false"}" aria-label="切换模型来源和模型">
      <span class="model-status-source">${escapeHtml(source)}</span>
      <span class="model-status-separator" aria-hidden="true">&middot;</span>
      <span class="model-status-main">${escapeHtml(label)}</span>
      <span class="model-status-caret" aria-hidden="true">▾</span>
    </button>
    <label class="reasoning-effort-control${reasoningDisabled ? " disabled" : ""}" title="${efforts.length === 0 ? "当前模型未声明可调节的思考强度" : "调整当前会话的思考强度"}">
      <span>思考</span>
      <select id="reasoning-effort-select" aria-label="思考强度" ${reasoningDisabled ? "disabled" : ""}>
        <option value=""${selectedEffort ? "" : " selected"}>默认</option>
        ${efforts.map((effort) => `<option value="${escapeAttribute(effort.id)}"${selectedEffort === effort.id ? " selected" : ""}${effort.description ? ` title="${escapeAttribute(effort.description)}"` : ""}>${escapeHtml(effort.label)}</option>`).join("")}
      </select>
    </label>
  `;
}
function unresolvedModelStatusHtml5() {
  return `
    <button class="model-status-summary unresolved" id="model-status-toggle" type="button" aria-haspopup="dialog" aria-controls="model-panel" aria-expanded="${state.modelPanelOpen ? "true" : "false"}" aria-label="重新选择模型来源和模型">
      <span class="model-status-main">需要重新选择模型</span>
      <span class="model-status-caret" aria-hidden="true">▾</span>
    </button>
    <label class="reasoning-effort-control disabled" title="请先重新选择模型">
      <span>思考</span>
      <select id="reasoning-effort-select" aria-label="思考强度" disabled>
        <option value="" selected>不可用</option>
      </select>
    </label>
  `;
}
function handleModelStatusActivate3(event) {
  const toggle = eventTargetOf(event).closest("#model-status-toggle");
  if (!toggle || toggle.disabled || event.type === "click" && event.detail === 0) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  toggleModelPanel5();
}
function handleModelStatusKeydown3(event) {
  const toggle = eventTargetOf(event).closest("#model-status-toggle");
  if (!toggle || toggle.disabled) {
    return;
  }
  if (event.key !== "Enter" && event.key !== " ") {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  toggleModelPanel5();
}
function toggleModelPanel5() {
  const toggle = els.modelStatus.querySelector("#model-status-toggle");
  if (toggle?.disabled) {
    return;
  }
  state.modelPanelOpen = !state.modelPanelOpen;
  renderModelPanel5();
  renderComposerStatus3();
}
function hideModelPanel() {
  state.modelPanelOpen = false;
  renderModelPanel5();
  renderComposerStatus3();
}
function showSettingsWorkspace3() {
  const opening = !state.settingsOpen;
  if (opening) {
    state.settingsReturnFocus = document.activeElement;
    if (!gatewayProfileById5(state.settingsProviderId)) {
      state.settingsProviderId = state.gatewayConfig?.activeProfileId || "";
    }
  }
  state.settingsOpen = true;
  state.responsiveView = "settings";
  document.body.classList.add("settings-open");
  els.settingsView?.classList.remove("hidden");
  els.settingsButton?.setAttribute("aria-pressed", "true");
  els.settingsButton?.setAttribute("aria-label", "设置已打开");
  hideModelPanel();
  renderSettingsView3();
  syncResponsiveNavigation();
  requestAnimationFrame(() => els.settingsBack?.focus?.({ preventScroll: true }));
  if (opening) refreshSettingsConfiguration5();
}
async function refreshSettingsConfiguration5() {
  if (state.settingsRefreshing || state.settingsSaving || state.modelConfigSaving) return;
  const request = beginScopedRequest("settings-refresh");
  state.settingsRefreshing = true;
  renderSettingsView3();
  try {
    const result = await getJson(statusUrl(), { signal: request.signal });
    if (!isCurrentScopedRequest(request) || !state.settingsOpen) return;
    if (!result.ok) throw new Error(result.error ?? "读取设置失败");
    state.models = normalizeModels(result.models);
    state.gatewayConfig = normalizeGatewayConfig(result.gatewayConfig);
    state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    state.agentModelTiers = normalizeAgentModelTiers(result.agentModelTiers);
    state.visionAgent = normalizeVisionAgent(result.visionAgent);
    state.settings = normalizeDashboardSettings3(result.settings);
    state.applyAgentDefaultsOnSwitch = state.settings.agents.syncModelTiersOnSwitch;
    updateConfigRevisions(result);
    state.settingsFeedback = null;
    renderSettingsView3();
    renderComposerStatus3();
  } catch (error) {
    if (!isAbortError(error) && isCurrentScopedRequest(request) && state.settingsOpen) {
      state.settingsFeedback = { tone: "error", message: error instanceof Error ? error.message : "读取设置失败" };
      renderSettingsView3();
    }
  } finally {
    const current = isCurrentScopedRequest(request);
    if (current) state.settingsRefreshing = false;
    finishScopedRequest(request);
    if (current && state.settingsOpen) renderSettingsView3();
  }
}
function hideSettingsWorkspace(options = {}) {
  if (!state.settingsOpen || state.modelConfigSaving || state.settingsSaving) return;
  state.settingsOpen = false;
  state.responsiveView = "conversation";
  document.body.classList.remove("settings-open");
  els.settingsView?.classList.add("hidden");
  els.settingsButton?.setAttribute("aria-pressed", "false");
  els.settingsButton?.setAttribute("aria-label", "打开设置");
  syncResponsiveNavigation();
  if (options.restoreFocus === false) return;
  const returnFocus = state.settingsReturnFocus?.isConnected ? state.settingsReturnFocus : els.settingsButton;
  requestAnimationFrame(() => returnFocus?.focus?.({ preventScroll: true }));
}
function showModelConfigPanel5(modelId = "", profileId = "", intent = "") {
  cancelScopedRequest("gateway-probe");
  cancelScopedRequest("model-capabilities-probe");
  const returnFocus = document.activeElement;
  const requestedProfileId = String(profileId ?? "").trim();
  const requestedModelId = String(modelId ?? "").trim();
  const requestedProfile = gatewayProfileById5(requestedProfileId);
  const requestedModel = requestedModelId ? requestedProfile?.models?.find((model) => model.id === requestedModelId) ?? currentModelInfo5(requestedModelId) : null;
  const requestedSource = modelSourceOf(requestedModel);
  const modelProfileId = String(requestedSource?.profileId ?? requestedSource?.id ?? "").trim();
  state.modelConfigIntent = intent === "add-source" || intent === "add-model" || intent === "edit-model" || intent === "edit-profile" ? intent : requestedModelId ? "edit-model" : requestedProfileId ? "edit-profile" : "add-source";
  state.editingGatewayProfileId = state.modelConfigIntent === "add-source" ? "" : requestedProfileId || modelProfileId || "";
  const profile = gatewayProfileById5(state.editingGatewayProfileId);
  state.editingModelId = state.modelConfigIntent === "edit-model" ? requestedModelId : state.modelConfigIntent === "edit-profile" ? String(profile?.modelAlias ?? profile?.models?.[0]?.id ?? "").trim() : "";
  const editingModel = state.editingModelId ? profile?.models?.find((model) => model.id === state.editingModelId) ?? requestedModel : null;
  const hasStoredReasoningConfiguration = Boolean(editingModel);
  state.modelConfigDialogGeneration += 1;
  state.modelConfigEndpointRevision = 0;
  state.modelConfigCredentialRevision = 0;
  state.modelConfigReasoningEditRevision = 0;
  state.modelConfigReasoningLocked = false;
  state.modelConfigReasoningSource = hasStoredReasoningConfiguration ? "stored" : "unknown";
  state.modelConfigReasoningDiscovery = null;
  state.modelConfigReasoningCandidate = null;
  state.modelCapabilityProbeRunning = false;
  state.modelCapabilityProbeError = "";
  state.modelCapabilityDiscoveryToken = "";
  state.gatewayProbeRunning = false;
  state.gatewayProbeResult = null;
  state.gatewayProbeError = "";
  state.modelConfigOpen = true;
  renderModelConfigPanel5();
  activateModal(els.modelConfigPanel, {
    initialFocus: "input[name='gatewayUrl']",
    returnFocus
  });
}
function hideModelConfigPanel() {
  if (state.modelConfigSaving) {
    return;
  }
  cancelScopedRequest("gateway-probe");
  cancelScopedRequest("model-capabilities-probe");
  state.modelConfigDialogGeneration += 1;
  state.gatewayProbeRunning = false;
  state.modelCapabilityProbeRunning = false;
  state.modelCapabilityDiscoveryToken = "";
  deactivateModal(els.modelConfigPanel, { fallbackFocus: "#settings-add-model, #settings-add-source" });
  state.modelConfigOpen = false;
  state.modelConfigIntent = "";
  state.editingModelId = "";
  state.editingGatewayProfileId = "";
  renderModelConfigPanel5();
}
function renderModelPanel5() {
  if (!els.modelPanel) {
    return;
  }
  els.modelPanel.classList.toggle("hidden", !state.modelPanelOpen);
  if (!state.modelPanelOpen) {
    els.modelPanel.replaceChildren();
    return;
  }
  const profiles = state.gatewayProfiles ?? [];
  const selection = currentModelSelection5();
  const activeProfileId = selection.profile?.id || "";
  const activeModelId = selection.model?.id || "";
  const groups = providerRouteGroups(profiles).map((group) => ({
    ...group,
    models: preferPrefixedCatalog(group.profiles.flatMap((profile) => (profile.models ?? []).map((model) => ({
      ...model,
      switchProfileId: profile.id,
      switchReady: profile.ready !== false
    }))))
  })).filter((group) => group.models.length > 0);
  els.modelPanel.innerHTML = `
    <div class="model-panel-head">
      <div class="model-panel-title">模型</div>
      <div class="model-panel-subtitle">只切换当前会话，不改子智能体</div>
    </div>
    <div class="model-source-list">
      ${groups.map((group) => `
        <section>
          <h3>${escapeHtml(group.label)}</h3>
          <div>
            ${group.models.map((model) => `<button type="button" data-action="pick-model" data-model-id="${escapeAttribute(model.id)}" data-profile-id="${escapeAttribute(model.switchProfileId)}"${model.id === activeModelId && model.switchProfileId === activeProfileId ? ` class="active" aria-current="true"` : ""}${model.switchReady && !state.running && !state.modelSwitching ? "" : " disabled"}>${escapeHtml(modelPickerLabel(model, group.models))}</button>`).join("")}
          </div>
        </section>
      `).join("") || `<p class="model-panel-empty">尚未读取模型</p>`}
    </div>
  `;
}

// src/dashboard/public/app-ui5.ts
function modelCapabilityLabels6(model) {
  if (!model || typeof model !== "object") {
    return [];
  }
  const modalities = new Set(Array.isArray(model?.modalities) ? model.modalities : ["text"]);
  const labels = [];
  if (modalities.has("text")) labels.push("文本");
  if (modalities.has("image") || inferModelSupportsImages(model.id)) labels.push("视觉");
  if (model?.thinking) labels.push("thinking");
  return labels.length > 0 ? labels : ["文本"];
}
async function handleModelPanelClick3(event) {
  event.stopPropagation();
  const button = eventElement(event)?.closest("button[data-action='pick-model']");
  if (!(button instanceof HTMLButtonElement) || button.disabled) return;
  await switchModel6(button.dataset.modelId || "", { profileId: button.dataset.profileId || "" });
}
async function handleModelPanelChange3(event) {
  event.stopPropagation();
  const select = eventElement(event)?.closest("select[data-action]");
  if (!(select instanceof HTMLSelectElement) || select.disabled) return;
  if (select.dataset.action === "switch-source") {
    const profile = (state.gatewayProfiles ?? []).find((item) => item.id === select.value);
    const modelId = profile?.modelAlias || profile?.models?.[0]?.id || "";
    await switchModel6(modelId, { profileId: profile?.id || "", keepPanelOpen: true });
  } else if (select.dataset.action === "switch-model") {
    await switchModel6(select.value, { profileId: select.selectedOptions[0]?.dataset.profileId || currentModelSelection5().profile?.id || "" });
  }
}
function renderSettingsView3() {
  if (!els.settingsContent || !state.settingsOpen) return;
  els.settingsContent.toggleAttribute("aria-busy", state.settingsRefreshing);
  syncSettingsRail6();
  const sectionHtml = state.settingsSection === "transcript" ? transcriptSettingsHtml6() : state.settingsSection === "network" ? networkSettingsHtml6() : state.settingsSection === "agents" ? agentSettingsHtml6() : state.settingsSection === "schedules" ? scheduleSettingsHtml() : state.settingsSection === "reliability" ? reliabilitySettingsHtml6() : modelSettingsHtml6();
  els.settingsContent.innerHTML = `${settingsFeedbackHtml6()}${sectionHtml}`;
  els.settingsContent.querySelectorAll("form[data-settings-form]").forEach((form) => {
    initializeSettingsFormTracking6(
      /** @type {HTMLFormElement} */
      form
    );
  });
  const scheduleForm = els.settingsContent.querySelector("form[data-settings-form='schedule-create']");
  if (scheduleForm instanceof HTMLFormElement) {
    scheduleForm.querySelector("select[name='cadence']")?.addEventListener("change", () => syncScheduleCadenceFields(scheduleForm));
    syncScheduleCadenceFields(scheduleForm);
  }
}
function syncSettingsRail6() {
  els.settingsRail?.querySelectorAll("button[data-settings-section]").forEach((button) => {
    const active = button.dataset.settingsSection === state.settingsSection;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}
function modelSettingsHtml6() {
  const profiles = state.gatewayProfiles ?? [];
  const inspectedProfile = settingsInspectedGatewayProfile6();
  const models = preferPrefixedCatalog(inspectedProfile?.models ?? []);
  const scopedDefault = state.modelDefaultSelections[state.modelDefaultScope];
  return `
    <section class="settings-section" aria-labelledby="settings-sources-title">
      <div class="settings-section-head">
        <div>
          <div class="settings-section-kicker">模型来源</div>
          <h2 id="settings-sources-title">网关档案</h2>
        </div>
        <button class="settings-primary-action" id="settings-add-source" type="button" data-action="add-source"${state.settingsRefreshing ? " disabled" : ""}>添加来源</button>
      </div>
      <div class="settings-default-scope">
        <div class="settings-default-scope-picker" role="group" aria-label="设为默认时保存到">
          <span>设为默认时保存到</span>
          <button type="button" data-action="select-default-scope" data-scope="project" aria-pressed="${state.modelDefaultScope === "project"}"${state.settingsRefreshing ? " disabled" : ""}>当前项目</button>
          <button type="button" data-action="select-default-scope" data-scope="global" aria-pressed="${state.modelDefaultScope === "global"}"${state.settingsRefreshing ? " disabled" : ""}>全局</button>
        </div>
        <div class="settings-default-summary" aria-live="polite">
          <span>${state.modelDefaultScope === "global" ? "全局默认" : "当前项目默认"}</span>
          <strong>${escapeHtml(scopedDefaultModelLabel6(scopedDefault))}</strong>
        </div>
      </div>
      <div class="settings-current-source">
        <span class="settings-current-label">查看来源</span>
        <strong>${escapeHtml(inspectedProfile?.label || "未选择来源")}</strong>
        <span>${escapeHtml(inspectedProfile?.gatewayUrl || "未配置网关")}</span>
      </div>
      ${settingsFeedbackHtml6()}
      <div class="settings-profile-list">
        ${profiles.map(settingsGatewayProfileHtml6).join("") || `<div class="settings-empty">尚未保存模型来源</div>`}
      </div>
    </section>
    <section class="settings-section" aria-labelledby="settings-models-title">
      <div class="settings-section-head">
        <div>
          <div class="settings-section-kicker">${escapeHtml(inspectedProfile?.label || "当前来源")}</div>
          <h2 id="settings-models-title">模型</h2>
        </div>
        <div class="settings-section-tools">
          <span class="settings-section-count">${models.length} 个</span>
          <button class="settings-primary-action" type="button" data-action="refresh-source" data-profile-id="${escapeAttribute(inspectedProfile?.id || "")}"${!inspectedProfile || state.settingsRefreshing || state.running ? " disabled" : ""}>刷新目录</button>
        </div>
      </div>
      <p class="settings-source-note">每一行可以改这个模型的上下文上限。留空则不单独限制，压缩仍按本地预算，默认 20 万。任务进行中也可以保存，当前这轮仍用原来的上限，下一轮再生效。刷新目录会保留已经保存的数字。</p>
      <div class="settings-model-list">
        ${models.map((model) => settingsModelHtml6(model, inspectedProfile, models.length)).join("") || `<div class="settings-empty">该来源还没有模型。添加来源时会一次读入目录。</div>`}
      </div>
    </section>
  `;
}
function transcriptSettingsHtml6() {
  const settings = state.settings ?? normalizeDashboardSettings3(null);
  const transcript = settings.transcript;
  const managed = settings.managed;
  return `
    <form class="settings-form" data-settings-form="transcript">
      <section class="settings-section" aria-labelledby="settings-transcript-title">
        ${settingsSectionHeading6("隐私与历史", "会话记录", "settings-transcript-title")}
        <div class="settings-control-list">
          <label class="settings-toggle-row">
            <span><strong>保存会话历史</strong>${managedFieldHtml6(managed.transcriptEnabled)}</span>
            <input name="enabled" type="checkbox"${transcript.enabled ? " checked" : ""}${settingsDisabled6(managed.transcriptEnabled)} />
          </label>
          <label class="settings-field-row">
            <span><strong>保留期限</strong>${managedFieldHtml6(managed.transcriptRetentionDays)}</span>
            <select name="retentionDays" required${settingsDisabled6(managed.transcriptRetentionDays)}>
              ${transcriptRetentionOptionsHtml6(transcript.retentionDays)}
            </select>
          </label>
          <label class="settings-field-row">
            <span><strong>本地记录加密</strong>${managedFieldHtml6(managed.transcriptEncryption)}</span>
            <select name="encryption"${settingsDisabled6(managed.transcriptEncryption)}>
              <option value="off"${transcript.encryption === "off" ? " selected" : ""}>关闭</option>
              <option value="optional"${transcript.encryption === "optional" ? " selected" : ""}>有密钥时加密</option>
              <option value="required"${transcript.encryption === "required" ? " selected" : ""}${!transcript.encryptionKeyConfigured && transcript.encryption !== "required" ? " disabled" : ""}>强制加密</option>
            </select>
          </label>
        </div>
      </section>
      ${settingsFormActions6()}
    </form>
  `;
}
function transcriptRetentionOptionsHtml6(current) {
  const options = [
    ["0", "不保留"],
    ["1", "1 天"],
    ["7", "7 天"],
    ["30", "30 天"],
    ["90", "90 天"],
    ["180", "180 天"],
    ["365", "1 年"],
    ["730", "2 年"],
    ["1825", "5 年"],
    ["3650", "10 年（期限上限）"],
    ["forever", "永久保留"]
  ];
  const currentValue = current === null ? "forever" : String(current);
  if (current !== null && Number.isInteger(current) && !options.some(([value]) => value === currentValue)) {
    options.splice(options.length - 1, 0, [currentValue, `${current} 天（当前）`]);
  }
  return options.map(([value, label]) => `<option value="${escapeAttribute(value)}"${value === currentValue ? " selected" : ""}>${escapeHtml(label)}</option>`).join("");
}
function networkSettingsHtml6() {
  const settings = state.settings ?? normalizeDashboardSettings3(null);
  const network = settings.network;
  return `
    <form class="settings-form" data-settings-form="network">
      <section class="settings-section" aria-labelledby="settings-network-title">
        ${settingsSectionHeading6("网络边界", "出站访问", "settings-network-title")}
        <div class="settings-control-list">
          <label class="settings-field-row">
            <span><strong>网络模式</strong>${managedFieldHtml6(settings.managed.networkMode)}</span>
            <select name="mode"${settingsDisabled6(settings.managed.networkMode)}>
              ${networkModeOptionHtml6("offline", "离线", network)}
              ${networkModeOptionHtml6("lab-only", "仅实验室", network)}
              ${networkModeOptionHtml6("approved-web", "仅允许列表", network)}
              ${networkModeOptionHtml6("open-dev", "开放开发网络", network)}
            </select>
          </label>
          <label class="settings-field-stack">
            <span><strong>允许的主机</strong>${network.managedAllowedHosts.length > 0 ? `<small>环境追加 ${network.managedAllowedHosts.length} 个</small>` : ""}</span>
            <textarea name="allowedHosts" rows="6" spellcheck="false"${settingsDisabled6(false)}>${escapeHtml(network.allowedHosts.join("\n"))}</textarea>
          </label>
        </div>
        <div class="settings-control-list" role="group" aria-labelledby="settings-computer-title">
          <strong class="settings-control-title" id="settings-computer-title">后台主机电脑操控</strong>
          ${settingsToggleHtml6("browser", "浏览器自动化", network.computer?.browser !== false)}
          ${settingsToggleHtml6("headless", "隔离浏览器在后台运行", network.computer?.headless !== false)}
          ${settingsToggleHtml6("desktop", "桌面观察与窗口操作", network.computer?.desktop !== false)}
          ${settingsToggleHtml6("keyboard", "键鼠和控件输入", network.computer?.keyboard !== false)}
          ${settingsToggleHtml6("screenshots", "允许截图", network.computer?.screenshots !== false)}
          ${settingsToggleHtml6("sendImages", "允许向当前模型发送画面", network.computer?.sendImages !== false)}
        </div>
      </section>
      ${settingsFormActions6()}
    </form>
  `;
}
function networkModeOptionHtml6(value, label, network) {
  const allowed = Array.isArray(network.allowedModes) && network.allowedModes.includes(value);
  return `<option value="${escapeAttribute(value)}"${network.mode === value ? " selected" : ""}${allowed ? "" : " disabled"}>${escapeHtml(label)}</option>`;
}
function agentSettingsHtml6() {
  const settings = state.settings ?? normalizeDashboardSettings3(null);
  const agents = settings.agents;
  return `
    <form class="settings-form" data-settings-form="agents">
      <section class="settings-section" aria-labelledby="settings-agents-title">
        ${settingsSectionHeading6("子智能体", "默认行为", "settings-agents-title")}
        <div class="settings-control-list">
          <label class="settings-field-row">
            <span><strong>只读任务并行数</strong></span>
            <span class="settings-number-control"><input name="maxParallelReadonlyAgentRuns" type="number" min="1" max="8" step="1" required value="${escapeAttribute(agents.maxParallelReadonlyAgentRuns)}"${settingsDisabled6(false)} /><span>个</span></span>
          </label>
          ${settingsToggleHtml6("backgroundWakeupEnabled", "允许后台子智能体", agents.backgroundWakeupEnabled)}
          ${settingsToggleHtml6("backgroundByDefault", "模型子任务默认后台运行", agents.backgroundByDefault)}
          ${settingsToggleHtml6("reviewGateEnabled", "交付前审查提醒", agents.reviewGateEnabled)}
        </div>
      </section>
      <section class="settings-section" aria-labelledby="settings-goal-title">
        ${settingsSectionHeading6("Goal 模式", "自动续跑", "settings-goal-title")}
        <div class="settings-control-list">
          <label class="settings-field-row">
            <span><strong>自动续跑上限</strong></span>
            <span class="settings-number-control"><input name="goalMaxAutoContinues" type="number" min="1" max="100" step="1" required value="${escapeAttribute(agents.goalMaxAutoContinues)}"${settingsDisabled6(false)} /><span>次</span></span>
          </label>
        </div>
      </section>
      ${settingsFormActions6()}
    </form>
  `;
}
function scheduleSettingsHtml() {
  const schedules = state.schedules ?? [];
  return `
    <section class="settings-section" aria-labelledby="settings-schedules-title">
      ${settingsSectionHeading6("定时任务", "查看与管理", "settings-schedules-title")}
      <p class="settings-source-note">到点由本机 Dashboard 把保存的提示词再发一轮，使用完全访问，不再弹出放权。手动添加即视为确认。</p>
      <form class="settings-form schedule-settings-form" data-settings-form="schedule-create">
        <label class="settings-field-row"><span><strong>标题</strong></span><input name="title" maxlength="80" required placeholder="例如：早间检查" /></label>
        <label class="settings-field-row"><span><strong>提示词</strong></span><textarea name="prompt" required maxlength="4000" rows="4" placeholder="到点要让模型做什么"></textarea></label>
        <label class="settings-field-row"><span><strong>周期</strong></span>
          <select name="cadence" data-action="schedule-cadence">
            <option value="once">只跑一次</option>
            <option value="daily">每天</option>
            <option value="weekly">每周</option>
            <option value="interval">固定间隔</option>
          </select>
        </label>
        <label class="settings-field-row" data-schedule-field="once"><span><strong>几分钟后</strong></span><input name="delayMinutes" inputmode="numeric" value="5" /></label>
        <label class="settings-field-row" data-schedule-field="daily"><span><strong>每天时间</strong></span><input name="dailyTime" value="09:00" /></label>
        <label class="settings-field-row" data-schedule-field="weekly"><span><strong>星期</strong></span>
          <select name="weekday">
            <option value="1" selected>周一</option>
            <option value="2">周二</option>
            <option value="3">周三</option>
            <option value="4">周四</option>
            <option value="5">周五</option>
            <option value="6">周六</option>
            <option value="0">周日</option>
          </select>
        </label>
        <label class="settings-field-row" data-schedule-field="weekly"><span><strong>时间</strong></span><input name="weeklyTime" value="09:00" /></label>
        <label class="settings-field-row" data-schedule-field="interval"><span><strong>间隔分钟</strong></span><input name="everyMinutes" inputmode="numeric" value="60" /></label>
        <footer class="settings-form-actions">
          <button type="submit"${settingsDisabled6(false)}>添加定时任务</button>
        </footer>
      </form>
      <div class="schedule-settings-list">
        ${schedules.map((schedule) => scheduleSettingsCard(schedule)).join("") || `<div class="settings-empty">还没有定时任务</div>`}
      </div>
    </section>
  `;
}
function scheduleSettingsCard(schedule) {
  const id = escapeAttribute(String(schedule.id ?? ""));
  const enabled = schedule.enabled !== false;
  return `
    <article class="source-card">
      <div>
        <strong>${escapeHtml(String(schedule.title ?? "定时任务"))}</strong>
        <span>${escapeHtml(String(schedule.cadenceLabel ?? ""))} · ${escapeHtml(String(schedule.permissionLabel ?? "完全访问"))}</span>
        <small>${enabled ? `下次 ${escapeHtml(formatTime(schedule.nextRunAt))}` : "已暂停"} · ${escapeHtml(String(schedule.lastStatus ?? "尚未运行"))}</small>
      </div>
      <div class="source-card-actions">
        <button type="button" data-schedule-action="${enabled ? "pause" : "resume"}" data-schedule-id="${id}">${enabled ? "暂停" : "恢复"}</button>
        <button type="button" data-schedule-action="delete" data-schedule-id="${id}">删除</button>
      </div>
    </article>
  `;
}
function reliabilitySettingsHtml6() {
  const settings = state.settings ?? normalizeDashboardSettings3(null);
  const reliability = settings.reliability;
  const managed = settings.managed;
  return `
    <form class="settings-form" data-settings-form="reliability">
      <section class="settings-section" aria-labelledby="settings-reliability-title">
        ${settingsSectionHeading6("网关可靠性", "请求策略", "settings-reliability-title")}
        <div class="settings-control-list">
          <label class="settings-field-row">
            <span><strong>失败重试</strong>${managedFieldHtml6(managed.gatewayMaxRetries)}</span>
            <span class="settings-number-control"><input name="maxRetries" type="number" min="0" max="5" step="1" required value="${escapeAttribute(reliability.maxRetries)}"${settingsDisabled6(managed.gatewayMaxRetries)} /><span>次</span></span>
          </label>
          <label class="settings-field-row">
            <span><strong>总超时</strong>${managedFieldHtml6(managed.gatewayTimeoutMs)}</span>
            <span class="settings-number-control"><input name="timeoutSeconds" type="number" min="1" max="900" step="1" required value="${escapeAttribute(Math.round(reliability.timeoutMs / 1e3))}"${settingsDisabled6(managed.gatewayTimeoutMs)} /><span>秒</span></span>
          </label>
          <label class="settings-field-row">
            <span><strong>流空闲超时</strong>${managedFieldHtml6(managed.gatewayIdleTimeoutMs)}</span>
            <span class="settings-number-control"><input name="idleTimeoutSeconds" type="number" min="1" max="300" step="1" required value="${escapeAttribute(Math.round(reliability.idleTimeoutMs / 1e3))}"${settingsDisabled6(managed.gatewayIdleTimeoutMs)} /><span>秒</span></span>
          </label>
        </div>
      </section>
      ${settingsFormActions6()}
    </form>
  `;
}
function settingsSectionHeading6(kicker, title, id) {
  return `<div class="settings-section-head"><div><div class="settings-section-kicker">${escapeHtml(kicker)}</div><h2 id="${escapeAttribute(id)}">${escapeHtml(title)}</h2></div></div>`;
}
function settingsToggleHtml6(name, label, checked, detail = "") {
  return `<label class="settings-toggle-row"><span><strong>${escapeHtml(label)}</strong>${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</span><input name="${escapeAttribute(name)}" type="checkbox"${checked ? " checked" : ""}${settingsDisabled6(false)} /></label>`;
}
function managedFieldHtml6(managed) {
  return managed ? `<small>环境变量管理</small>` : "";
}
function settingsDisabled6(managed) {
  return state.settingsSaving || state.settingsRefreshing || state.running || managed ? " disabled" : "";
}
function settingsFormActions6() {
  return `
    <footer class="settings-form-actions">
      <label><span>保存到</span><select name="saveTarget"${settingsDisabled6(false)}><option value="project"${state.settingsSaveTarget === "project" ? " selected" : ""}>当前项目</option><option value="global"${state.settingsSaveTarget === "global" ? " selected" : ""}>全局默认</option></select></label>
      <button type="submit"${settingsDisabled6(false)}>${state.settingsSaving ? "保存中" : "保存"}</button>
    </footer>
  `;
}
function settingsFeedbackHtml6() {
  if (!state.settingsFeedback?.message) return "";
  return `<div class="settings-feedback ${escapeAttribute(state.settingsFeedback.tone)}" role="status">${escapeHtml(state.settingsFeedback.message)}</div>`;
}
function settingsGatewayProfileHtml6(profile) {
  const confirmingDelete = state.deleteConfirmGatewayProfileId === profile.id;
  const deleting = state.deletingGatewayProfileId === profile.id;
  const inspected = settingsInspectedGatewayProfile6()?.id === profile.id;
  const count = Number.isFinite(profile.modelCount) ? profile.modelCount : profile.models?.length ?? 0;
  return `
    <div class="settings-profile-row${inspected ? " active" : ""}${confirmingDelete ? " confirming-delete" : ""}">
      <span class="settings-source-indicator" aria-hidden="true">${inspected ? "›" : ""}</span>
      <div class="settings-row-main">
        <strong>${escapeHtml(providerRouteLabel(profile))}</strong>
        <span>${escapeHtml(profile.gatewayUrl || profile.id)}</span>
        <small>${escapeHtml(profile.ready === false ? `${protocolDisplayName6(profile.gatewayProtocol)} · 配置不完整` : `${protocolDisplayName6(profile.gatewayProtocol)} · ${profile.apiKeyConfigured ? "Key 已配置" : "无 Key"} · ${count} 模型`)}</small>
      </div>
      <div class="settings-row-actions">
        <button type="button" data-action="inspect-profile" data-profile-id="${escapeAttribute(profile.id)}" aria-pressed="${inspected}" ${state.settingsRefreshing ? "disabled" : ""}>${inspected ? "正在查看" : "查看模型"}</button>
        <button type="button" data-action="use-profile" data-profile-id="${escapeAttribute(profile.id)}" ${profile.ready === false || state.settingsRefreshing || state.running || state.modelSwitching ? "disabled" : ""}>设为默认</button>
        <button type="button" data-action="edit-gateway-profile" data-profile-id="${escapeAttribute(profile.id)}"${profile.editable === false ? ` title="${escapeAttribute(gatewayProfileReadonlyLabel6(profile))}"` : ""} ${profile.editable === false || state.settingsRefreshing || state.running || Boolean(state.deletingGatewayProfileId) ? "disabled" : ""}>${profile.editable === false ? "只读" : "编辑"}</button>
        <button class="danger" type="button" data-action="delete-gateway-profile" data-profile-id="${escapeAttribute(profile.id)}" ${profile.editable === false || state.settingsRefreshing || state.running || Boolean(state.deletingGatewayProfileId) ? "disabled" : ""}>${deleting ? "删除中" : confirmingDelete ? "确认删除" : "删除"}</button>
      </div>
      ${confirmingDelete ? `<div class="settings-delete-confirm">再次点击确认删除；删除当前来源后不会自动切换到其他来源。</div>` : ""}
    </div>
  `;
}
function gatewayProfileReadonlyLabel6(profile) {
  if (profile.ownerScope === "environment") return "该来源由环境变量管理";
  if (profile.ownerScope === "bundled") return "该来源由内置配置管理";
  return "该来源不能在这里直接编辑";
}
function providerModelKey6(providerId, modelId) {
  return JSON.stringify([String(providerId ?? ""), String(modelId ?? "")]);
}
function scopedDefaultModelLabel6(selection) {
  if (!selection?.provider || !selection?.model) return "未单独设置（使用上级默认）";
  const profile = gatewayProfileById5(selection.provider);
  const model = profile?.models?.find((candidate) => candidate.id === selection.model);
  const sourceLabel9 = profile?.label || selection.provider;
  const modelLabel = model?.label || selection.model;
  return modelLabel === selection.model ? `${sourceLabel9} · ${selection.model}` : `${sourceLabel9} · ${modelLabel} (${selection.model})`;
}
function settingsModelHtml6(model, profile, modelCount) {
  const tags = modelCapabilityLabels6(model);
  const efforts = normalizeReasoningEfforts6(model.reasoningEfforts);
  const contextValue = Number.isInteger(model.contextTokens) && Number(model.contextTokens) > 0 ? String(model.contextTokens) : "";
  const contextLocked = profile?.editable === false || state.settingsRefreshing || state.settingsSaving;
  const contextScope = profile?.saveTarget === "global" || profile?.saveTarget === "project" ? profile.saveTarget : "";
  const contextTitle = profile && profile.editable === false ? gatewayProfileReadonlyLabel6(profile) : state.running ? "正整数。离开输入框或按回车保存。当前这轮仍用原来的上限，下一轮再生效。" : "正整数。离开输入框或按回车保存。留空则不单独限制这个模型。";
  const scopedDefault = state.modelDefaultSelections[state.modelDefaultScope];
  const isScopedDefault = scopedDefault?.provider === (profile?.id || "") && scopedDefault?.model === model.id;
  const testKey = providerModelKey6(profile?.id || "", model.id);
  const testResult = state.modelCatalogTestResults[testKey];
  const testing = state.modelCatalogTestKey === testKey;
  const testBusy = Boolean(state.modelCatalogTestKey);
  return `
    <div class="settings-model-row${isScopedDefault ? " scope-default" : ""}">
      <div class="settings-row-main">
        <div class="settings-row-title">
          <strong>${escapeHtml(model.label || model.id)}</strong>
          ${isScopedDefault ? `<span>此范围默认</span>` : ""}
        </div>
        <span>${escapeHtml(model.id)}</span>
        <div class="settings-model-tags">
          ${tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}
          ${efforts.length > 0 ? `<span>思考 ${escapeHtml(efforts.map((effort) => effort.label).join(" / "))}</span>` : ""}
        </div>
        <label class="settings-model-context">
          <span>上下文</span>
          <input name="contextTokens" inputmode="numeric" pattern="[0-9]*" data-action="save-model-context" data-model-id="${escapeAttribute(model.id)}" data-profile-id="${escapeAttribute(profile?.id || "")}" data-save-target="${escapeAttribute(contextScope)}" data-saved-value="${escapeAttribute(contextValue)}" value="${escapeAttribute(contextValue)}" placeholder="例如 400000" aria-label="${escapeAttribute(`${model.label || model.id} 的上下文窗口`)}" title="${escapeAttribute(contextTitle)}"${contextLocked ? " disabled" : ""} />
        </label>
        <small class="settings-model-test ${escapeAttribute(testResult?.tone || "")}">${escapeHtml(testResult?.message || "未测试")}</small>
      </div>
      <div class="settings-row-actions">
        <button type="button" data-action="test-model" data-model-id="${escapeAttribute(model.id)}" data-profile-id="${escapeAttribute(profile?.id || "")}" title="发送一张程序内小图，并探测这条路线接受的思考档位。确认的能力将保存到模型配置，未确认的能力保持原配置。可能产生少量用量。" ${testBusy || state.settingsRefreshing || state.running ? "disabled" : ""}>${testing ? "测试中" : "测试"}</button>
        <button type="button" data-action="use-model" data-model-id="${escapeAttribute(model.id)}" data-profile-id="${escapeAttribute(profile?.id || "")}" ${isScopedDefault || state.settingsRefreshing || state.running || state.modelSwitching ? "disabled" : ""}>${isScopedDefault ? "已设为默认" : "设为默认"}</button>
      </div>
    </div>
  `;
}
function handleSettingsRailClick3(event) {
  const button = eventTargetOf(event).closest("button[data-settings-section]");
  if (!button || state.settingsSaving) return;
  state.settingsSection = button.dataset.settingsSection || "models";
  if (state.settingsSection === "schedules") void loadSchedules();
  state.settingsFeedback = null;
  renderSettingsView3();
}
function initializeSettingsFormTracking6(form) {
  for (const control of form.querySelectorAll("[name]")) {
    if (control.name === "saveTarget") continue;
    control.dataset.initialValue = settingsControlValue6(control);
  }
  form.dataset.changedFields = "[]";
}
function handleSettingsFormChange3(event) {
  const form = eventTargetOf(event).closest?.("form[data-settings-form]");
  if (!form || state.settingsSaving) return;
  form.dataset.changedFields = JSON.stringify(changedSettingsFields6(form));
}
function settingsControlValue6(control) {
  if (control instanceof HTMLInputElement && control.type === "checkbox") {
    return String(control.checked);
  }
  return "value" in control ? String(control.value ?? "") : "";
}
function changedSettingsFields6(form) {
  const section = String(form.dataset.settingsForm ?? "");
  const changed = [];
  for (const control of form.querySelectorAll("[name]")) {
    if (control.name === "saveTarget" || control.disabled && control.dataset.saveDisabledBefore === void 0) continue;
    if (settingsControlValue6(control) === String(control.dataset.initialValue ?? "")) continue;
    const field = canonicalSettingsField6(section, control.name);
    if (field && !changed.includes(field)) changed.push(field);
  }
  return changed;
}
function canonicalSettingsField6(section, name) {
  if (section === "reliability" && name === "timeoutSeconds") return "timeoutMs";
  if (section === "reliability" && name === "idleTimeoutSeconds") return "idleTimeoutMs";
  return name;
}
function setSettingsFormSaving6(form, saving) {
  setFormControlsSaving6(form, saving, "保存中");
  if (els.settingsBack) els.settingsBack.disabled = saving;
}
function renderSettingsFeedbackInPlace6() {
  if (!els.settingsContent) return;
  let feedback = els.settingsContent.querySelector(".settings-feedback");
  if (!state.settingsFeedback?.message) {
    feedback?.remove();
    return;
  }
  if (!feedback) {
    feedback = document.createElement("div");
    els.settingsContent.insertBefore(feedback, els.settingsContent.firstChild);
  }
  feedback.className = `settings-feedback ${state.settingsFeedback.tone}`;
  feedback.setAttribute("role", state.settingsFeedback.tone === "error" ? "alert" : "status");
  feedback.textContent = state.settingsFeedback.message;
}
function routeFromSelect(value) {
  const [provider, model] = value.split("::");
  return provider && model ? { provider, model } : null;
}
function syncScheduleCadenceFields(form) {
  if (!(form instanceof HTMLFormElement)) return;
  const cadence = String(new FormData(form).get("cadence") ?? "once");
  form.querySelectorAll("[data-schedule-field]").forEach((field) => {
    const active = field.dataset.scheduleField === cadence;
    field.classList.toggle("is-inactive", !active);
    field.querySelectorAll("input, select").forEach((input) => {
      if (input instanceof HTMLInputElement || input instanceof HTMLSelectElement) input.disabled = !active;
    });
  });
}
async function saveScheduleForm(form) {
  const data = new FormData(form);
  const cadence = String(data.get("cadence") ?? "once");
  const body = {
    title: String(data.get("title") ?? ""),
    prompt: String(data.get("prompt") ?? ""),
    cadence,
    sessionId: state.currentSessionId
  };
  if (cadence === "once") body.delayMinutes = Number(data.get("delayMinutes"));
  if (cadence === "daily") body.time = String(data.get("dailyTime") ?? "").trim();
  if (cadence === "weekly") {
    body.time = String(data.get("weeklyTime") ?? "").trim();
    body.weekday = String(data.get("weekday") ?? "");
  }
  if (cadence === "interval") body.everyMinutes = Number(data.get("everyMinutes"));
  state.settingsSaving = true;
  try {
    const result = await postJson("/api/schedules", body);
    if (!result.ok) throw new Error(result.error || "添加定时任务失败");
    showNotice2("定时任务已添加", "到点会用完全访问自动发送");
    await loadSchedules();
  } catch (error) {
    state.settingsFeedback = { tone: "error", message: errorMessageOf(error) || "添加定时任务失败" };
    renderSettingsView3();
  } finally {
    state.settingsSaving = false;
  }
}
async function saveSourceAgentForm(form) {
  const data = new FormData(form);
  const scope = state.modelDefaultScope === "project" ? "project" : "global";
  state.settingsSaving = true;
  try {
    const result = await postJson("/api/sources/agents", {
      saveTarget: scope,
      ...configMutationMetadata6(scope),
      providerId: form.dataset.profileId,
      cheap: String(data.get("cheap") ?? ""),
      defaultModel: String(data.get("defaultModel") ?? ""),
      strong: String(data.get("strong") ?? ""),
      visionModel: String(data.get("visionModel") ?? "")
    });
    if (!result.ok) throw new Error(result.error || "保存子智能体模型失败");
    updateConfigRevisions({ ...result, scope });
    state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    showNotice2("子智能体模型已保存", "只作用于这个渠道");
  } catch (error) {
    state.settingsFeedback = { tone: "error", message: errorMessageOf(error) || "保存子智能体模型失败" };
  } finally {
    state.settingsSaving = false;
    renderSettingsView3();
  }
}
async function saveAgentRoutingForm(form) {
  const data = new FormData(form);
  const scope = state.modelDefaultScope === "project" ? "project" : "global";
  state.settingsSaving = true;
  try {
    const result = await postJson("/api/agent-routing", {
      saveTarget: scope,
      ...configMutationMetadata6(scope),
      tiers: {
        cheap: routeFromSelect(String(data.get("cheap") ?? "")),
        default: routeFromSelect(String(data.get("default") ?? "")),
        strong: routeFromSelect(String(data.get("strong") ?? ""))
      },
      visionModel: routeFromSelect(String(data.get("vision") ?? ""))
    });
    if (!result.ok) throw new Error(result.error || "保存子智能体模型失败");
    updateConfigRevisions({ ...result, scope });
    state.agentModelTiers = normalizeAgentModelTiers(result.agentModelTiers);
    state.agentRouting = normalizeAgentRouting(result.agentRouting ?? {
      cheap: routeFromSelect(String(data.get("cheap") ?? "")),
      default: routeFromSelect(String(data.get("default") ?? "")),
      strong: routeFromSelect(String(data.get("strong") ?? "")),
      vision: routeFromSelect(String(data.get("vision") ?? ""))
    });
    state.visionAgent = normalizeVisionAgent(result.visionAgent);
    showNotice2("子智能体模型已保存", "聊天切换不会改写这些档位");
  } catch (error) {
    state.settingsFeedback = { tone: "error", message: errorMessageOf(error) || "保存子智能体模型失败" };
  } finally {
    state.settingsSaving = false;
    renderSettingsView3();
  }
}
async function saveSettingsConfig3(event) {
  const form = eventTargetOf(event).closest("form[data-settings-form]");
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  if (state.settingsSaving || state.running) return;
  if (form.dataset.settingsForm === "schedule-create") {
    await saveScheduleForm(form);
    return;
  }
  if (form.dataset.settingsForm === "source-agents") {
    await saveSourceAgentForm(form);
    return;
  }
  const section = form.dataset.settingsForm;
  const field = (name) => (
    /** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null} */
    form.elements.namedItem(name)
  );
  const checked = (name) => {
    const control = field(name);
    return Boolean(control instanceof HTMLInputElement && control.checked);
  };
  const value = (name) => String(field(name)?.value ?? "");
  const changedFields = changedSettingsFields6(form);
  const settings = section === "transcript" ? {
    enabled: checked("enabled"),
    retentionDays: value("retentionDays") === "forever" ? null : Number(value("retentionDays")),
    encryption: value("encryption")
  } : section === "network" ? {
    mode: value("mode"),
    allowedHosts: value("allowedHosts"),
    ...Object.fromEntries(["browser", "desktop", "keyboard", "screenshots", "sendImages", "headless"].filter((key) => changedFields.includes(key)).map((key) => [key, checked(key)]))
  } : section === "agents" ? {
    maxParallelReadonlyAgentRuns: Number(value("maxParallelReadonlyAgentRuns")),
    backgroundWakeupEnabled: checked("backgroundWakeupEnabled"),
    backgroundByDefault: checked("backgroundByDefault"),
    reviewGateEnabled: checked("reviewGateEnabled"),
    syncModelTiersOnSwitch: checked("syncModelTiersOnSwitch"),
    goalMaxAutoContinues: Number(value("goalMaxAutoContinues"))
  } : {
    maxRetries: Number(value("maxRetries")),
    timeoutMs: Number(value("timeoutSeconds")) * 1e3,
    idleTimeoutMs: Number(value("idleTimeoutSeconds")) * 1e3
  };
  state.settingsSaveTarget = value("saveTarget") === "global" ? "global" : "project";
  state.settingsSaving = true;
  state.settingsFeedback = null;
  renderSettingsFeedbackInPlace6();
  setSettingsFormSaving6(form, true);
  try {
    const result = await postJson("/api/settings-config", {
      section,
      saveTarget: state.settingsSaveTarget,
      sessionId: state.currentSessionId || null,
      settings,
      changedFields
    });
    if (!result.ok) throw new Error(result.error ?? "设置保存失败");
    state.settings = normalizeDashboardSettings3(result.settings);
    state.applyAgentDefaultsOnSwitch = state.settings.agents.syncModelTiersOnSwitch;
    state.goal.maxAutoContinues = state.settings.agents.goalMaxAutoContinues;
    state.settingsFeedback = { tone: "success", message: "设置已保存" };
    state.settingsSaving = false;
    if (els.settingsBack) els.settingsBack.disabled = false;
    if (result.sessionStatus) updateSessionStatus(result.sessionStatus);
    else renderSettingsView3();
    announceStatus("设置已保存");
  } catch (error) {
    state.settingsFeedback = { tone: "error", message: error instanceof Error ? error.message : "设置保存失败" };
    state.settingsSaving = false;
    setSettingsFormSaving6(form, false);
    renderSettingsFeedbackInPlace6();
    announceStatus(state.settingsFeedback.message);
  }
}
async function testCatalogModel(modelId, providerId) {
  const key = providerModelKey6(providerId || "", modelId || "");
  if (!modelId || !providerId || state.modelCatalogTestKey) return;
  state.modelCatalogTestKey = key;
  state.modelCatalogTestResults = {
    ...state.modelCatalogTestResults,
    [key]: { tone: "", message: "正在测试视觉和思考档位…" }
  };
  renderSettingsView3();
  try {
    const result = await postJson("/api/model-catalog/test", {
      providerId,
      profileId: providerId,
      modelId
    }, { timeoutMs: 4e4 });
    if (!result.ok) throw new Error(result.error || "模型测试失败");
    await refreshSettingsConfiguration5();
    state.modelCatalogTestResults = {
      ...state.modelCatalogTestResults,
      [key]: { tone: "success", message: String(result.summary || "测试完成") }
    };
  } catch (error) {
    state.modelCatalogTestResults = {
      ...state.modelCatalogTestResults,
      [key]: { tone: "error", message: errorMessageOf(error) || "模型测试失败" }
    };
  } finally {
    if (state.modelCatalogTestKey === key) state.modelCatalogTestKey = "";
    renderSettingsView3();
  }
}
async function handleSettingsClick3(event) {
  const scheduleButton = eventTargetOf(event).closest("button[data-schedule-action]");
  if (scheduleButton instanceof HTMLButtonElement && state.settingsSection === "schedules") {
    const id = scheduleButton.dataset.scheduleId ?? "";
    const scheduleAction = scheduleButton.dataset.scheduleAction ?? "";
    if (scheduleAction === "delete") await deleteJson(`/api/schedules/${encodeURIComponent(id)}`);
    else await postJson(`/api/schedules/${encodeURIComponent(id)}/${scheduleAction}`, {});
    await loadSchedules();
    return;
  }
  const action = eventTargetOf(event).closest("[data-action]");
  if (!action) return;
  if (action.dataset.action === "select-default-scope") {
    state.modelDefaultScope = configScope6(action.dataset.scope, "project");
    state.settingsFeedback = null;
    renderSettingsView3();
  } else if (action.dataset.action === "select-source-credential") {
    state.settingsRefreshing = true;
    try {
      const result = await postJson("/api/settings-config", { section: "source-credential", settings: { profileId: action.dataset.profileId }, saveTarget: state.modelDefaultScope, sessionId: state.currentSessionId || void 0 });
      if (!result.ok) throw new Error(result.error || "切换凭据失败");
      state.settingsRefreshing = false;
      await refreshSettingsConfiguration5();
    } catch (error) {
      state.settingsFeedback = { tone: "error", message: errorMessageOf(error) };
    } finally {
      state.settingsRefreshing = false;
      renderSettingsView3();
    }
  } else if (action.dataset.action === "inspect-profile") {
    state.settingsProviderId = action.dataset.profileId || "";
    state.deleteConfirmModelKey = "";
    state.settingsFeedback = null;
    renderSettingsView3();
  } else if (action.dataset.action === "import-custom-source") {
    const url = document.querySelector("#custom-source-url")?.value.trim() ?? "";
    const protocol = document.querySelector("#custom-source-protocol")?.value ?? "openai-chat";
    const apiKey = document.querySelector("#custom-source-key")?.value.trim() ?? "";
    await importModelSource({ kind: "custom", gatewayUrl: url, gatewayProtocol: protocol, gatewayApiKey: apiKey, activateFirst: false });
  } else if (action.dataset.action === "refresh-source") {
    const profile = (state.gatewayProfiles ?? []).find((item) => item.id === action.dataset.profileId);
    await importModelSource({
      kind: "refresh",
      providerId: action.dataset.profileId,
      profileId: action.dataset.profileId,
      saveTarget: profile?.saveTarget === "project" ? "project" : profile?.saveTarget === "global" ? "global" : void 0,
      activateFirst: false
    });
  } else if (action.dataset.action === "add-source") {
    showModelConfigPanel5("", "", "add-source");
  } else if (action.dataset.action === "add-model") {
    showModelConfigPanel5("", action.dataset.profileId || settingsInspectedGatewayProfile6()?.id || "", "add-model");
  } else if (action.dataset.action === "edit-model") {
    showModelConfigPanel5(action.dataset.modelId, action.dataset.profileId, "edit-model");
  } else if (action.dataset.action === "edit-gateway-profile") {
    showModelConfigPanel5("", action.dataset.profileId, "edit-profile");
  } else if (action.dataset.action === "test-model") {
    await testCatalogModel(action.dataset.modelId, action.dataset.profileId);
  } else if (action.dataset.action === "use-model") {
    await saveDefaultModelSelection6(
      action.dataset.modelId,
      action.dataset.profileId || currentGatewayProfile6()?.id || "",
      state.modelDefaultScope
    );
  } else if (action.dataset.action === "use-profile") {
    const profile = (state.gatewayProfiles ?? []).find((item) => item.id === action.dataset.profileId);
    await saveDefaultModelSelection6(
      profile?.modelAlias || profile?.models?.[0]?.id || "",
      profile?.id || "",
      state.modelDefaultScope
    );
  } else if (action.dataset.action === "delete-model") {
    await deleteModel6(action.dataset.modelId, {
      profileId: action.dataset.profileId,
      saveTarget: action.dataset.saveTarget
    });
  } else if (action.dataset.action === "delete-gateway-profile") {
    await deleteGatewayProfile6(action.dataset.profileId);
  }
}
function protocolDisplayName6(protocol) {
  if (protocol === "openai-responses") return "OpenAI Responses";
  if (protocol === "anthropic-messages") return "Anthropic Messages";
  return "OpenAI Chat Completions";
}
function agentModelPickerHtml6(name, label, value) {
  const modelId = String(value ?? "").trim();
  const inputId = `agent-model-${name}`;
  const selectId = `${inputId}-select`;
  return `
    <div class="agent-model-picker" data-agent-model-picker data-saved-model-id="${escapeAttribute(modelId)}">
      <label for="${escapeAttribute(selectId)}">${escapeHtml(label)}</label>
      <select id="${escapeAttribute(selectId)}" data-agent-model-select="${escapeAttribute(name)}" aria-controls="${escapeAttribute(inputId)}">
        <option value=""${modelId ? "" : " selected"}>未指定</option>
        ${modelId ? `<option value="${escapeAttribute(modelId)}" selected>${escapeHtml(modelId)}（已保存 · 等待目录核对）</option>` : ""}
        <option value="${MANUAL_AGENT_MODEL_VALUE}">手工输入 ID...</option>
      </select>
      <input class="agent-model-manual-input hidden" id="${escapeAttribute(inputId)}" name="${escapeAttribute(name)}" aria-label="${escapeAttribute(`${label} 手工模型 ID`)}" spellcheck="false" value="${escapeAttribute(modelId)}" placeholder="输入精确模型 ID" />
      <small class="agent-model-picker-status">${modelId ? "已保存，等待目录核对" : "未指定"}</small>
    </div>
  `;
}
function renderModelConfigPanel5() {
  if (!els.modelConfigPanel) {
    return;
  }
  els.modelConfigPanel.classList.toggle("hidden", !state.modelConfigOpen);
  if (!state.modelConfigOpen) {
    els.modelConfigPanel.replaceChildren();
    return;
  }
  const editingProfile = gatewayProfileById5(state.editingGatewayProfileId);
  const editing = state.editingModelId ? editingProfile?.models?.find((model) => model.id === state.editingModelId) ?? currentModelInfo5(state.editingModelId) : null;
  const addingSource = state.modelConfigIntent === "add-source";
  const editingChannel = state.modelConfigIntent === "edit-profile";
  const savedRouteName = editingChannel && editingProfile ? providerRouteLabel(editingProfile) : "";
  const channelForm = addingSource || editingChannel;
  const addingModel = state.modelConfigIntent === "add-model";
  const current = editing ?? { id: "" };
  const gateway = editingProfile ? {
    ...state.gatewayConfig ?? {
      gatewayUrl: "",
      gatewayHealthUrl: "",
      gatewayProtocol: "openai-chat",
      apiKeyConfigured: false,
      activeProfileId: "",
      globalSettingsPath: "",
      projectSettingsPath: "",
      globalConfigPath: "",
      projectConfigPath: "",
      sources: {
        gatewayUrl: { type: "", label: "" },
        gatewayHealthUrl: { type: "", label: "" },
        gatewayProtocol: { type: "", label: "" },
        apiKey: { type: "", label: "" }
      }
    },
    gatewayUrl: String(editingProfile.gatewayUrl ?? ""),
    gatewayHealthUrl: String(editingProfile.gatewayHealthUrl ?? ""),
    gatewayProtocol: String(editingProfile.gatewayProtocol ?? "openai-chat"),
    apiKeyConfigured: Boolean(editingProfile.apiKeyConfigured)
  } : addingSource || !state.gatewayConfig ? {
    gatewayUrl: "",
    gatewayHealthUrl: "",
    gatewayProtocol: "openai-chat",
    apiKeyConfigured: false,
    activeProfileId: "",
    globalSettingsPath: "",
    projectSettingsPath: "",
    globalConfigPath: "",
    projectConfigPath: "",
    sources: {
      gatewayUrl: { type: "", label: "" },
      gatewayHealthUrl: { type: "", label: "" },
      gatewayProtocol: { type: "", label: "" },
      apiKey: { type: "", label: "" }
    }
  } : state.gatewayConfig;
  const gatewayProtocol = gateway.gatewayUrl ? gateway.gatewayProtocol : "openai-chat";
  const sourceNote = gatewaySourceNote6(gateway);
  const keySource = editingProfile ? "该网关档案" : sourceLabel6(gateway.sources?.apiKey);
  const gatewayDefaultNote = environmentGatewayDefaultNote6(gateway);
  const modelSaveTarget = modelSourceOf(editing)?.saveTarget;
  const saveTarget = modelSaveTarget ? modelSaveTarget : editingProfile ? editingProfile.saveTarget === "global" ? "global" : "project" : gateway.sources?.gatewayUrl?.type === "project" ? "project" : "global";
  const lockedSaveTarget = modelSaveTarget === "project" || modelSaveTarget === "global" ? modelSaveTarget : editingProfile?.saveTarget === "project" || editingProfile?.saveTarget === "global" ? editingProfile.saveTarget : "";
  const profileAgentTiers = addingSource ? {} : editingProfile?.agentModelTiers ?? state.agentModelTiers ?? {};
  const currentAgentTiers = {
    cheap: current.agentModelTiers?.cheap ?? profileAgentTiers.cheap ?? "",
    default: current.agentModelTiers?.default ?? profileAgentTiers.default ?? "",
    strong: current.agentModelTiers?.strong ?? profileAgentTiers.strong ?? ""
  };
  const visionAgentModel = editingProfile ? editingProfile.visionAgent?.model ?? "" : addingSource ? "" : state.visionAgent?.model ?? firstVisionModelId6() ?? "";
  const currentEfforts = normalizeReasoningEfforts6(current.reasoningEfforts);
  const selectedEffortIds = new Set(currentEfforts.map((effort) => effort.id));
  const effortChoices = reasoningEffortCatalog6(currentEfforts);
  const defaultReasoningEffort = configuredReasoningEffort5(current.defaultReasoningEffort, currentEfforts);
  const panelKicker = addingSource ? "模型来源" : addingModel ? editingProfile?.label || "当前来源" : "模型配置";
  const panelTitle = addingSource ? "添加模型来源" : editingChannel ? "编辑模型来源" : addingModel ? "添加模型" : "编辑模型";
  els.modelConfigPanel.innerHTML = `
    <button class="model-config-backdrop" type="button" data-action="close-model-config" aria-label="关闭模型配置"></button>
    <form class="model-config-card" id="model-config-form">
      <div class="model-config-head">
        <div>
          <div class="model-config-kicker">${escapeHtml(panelKicker)}</div>
          <h2 id="model-config-title">${escapeHtml(panelTitle)}</h2>
        </div>
        <button class="icon-button" type="button" data-action="close-model-config" title="关闭">×</button>
      </div>
      <fieldset class="model-config-scope" aria-label="保存范围">
        <legend>保存范围</legend>
        <label>
          <input name="saveTarget" type="radio" value="project"${saveTarget === "project" ? " checked" : ""}${lockedSaveTarget === "global" ? " disabled" : ""} />
          <span>
            <strong>当前项目默认</strong>
            <small>${escapeHtml(state.configPaths.project || ".lab-agent/settings.json")}，优先于全局默认</small>
          </span>
        </label>
        <label>
          <input name="saveTarget" type="radio" value="global"${saveTarget === "global" ? " checked" : ""}${lockedSaveTarget === "project" ? " disabled" : ""} />
          <span>
            <strong>全局默认</strong>
            <small>${escapeHtml(state.configPaths.global || gateway.globalSettingsPath || gateway.globalConfigPath || "用户级 settings.json")}，新项目自动使用</small>
          </span>
        </label>
        ${lockedSaveTarget ? `<p class="model-config-scope-note">已有档案需保存回所属的${lockedSaveTarget === "global" ? "全局" : "项目"}配置。</p>` : ""}
      </fieldset>
      <div class="model-config-grid">
        ${channelForm ? `<label>
          <span>路线名</span>
          <input name="routeName" required maxlength="64" spellcheck="false" value="${escapeAttribute(savedRouteName)}" placeholder="例如 work、personal" />
          <small class="gateway-url-hint">${editingChannel ? "已保存的路线名会显示在这里。改名只改聊天里看到的名字，不会新建路线。" : "同一地址的不同密钥请用不同路线名，例如 work、personal。聊天里按这个名字切换。"}</small>
        </label>` : ""}
        <label>
          <span>网关 URL</span>
          <input name="gatewayUrl" type="url" required spellcheck="false" value="${escapeAttribute(gateway.gatewayUrl || "")}" placeholder="${escapeAttribute(gatewayUrlPlaceholder6(gatewayProtocol))}" />
          <small class="gateway-url-hint">${escapeHtml(gatewayUrlHint6(gatewayProtocol))}</small>
        </label>
        <label>
          <span>协议</span>
          <select name="gatewayProtocol">
            <option value="openai-chat"${gatewayProtocol === "openai-chat" ? " selected" : ""}>OpenAI Chat Completions</option>
            <option value="openai-responses"${gatewayProtocol === "openai-responses" ? " selected" : ""}>OpenAI Responses</option>
            <option value="anthropic-messages"${gatewayProtocol === "anthropic-messages" ? " selected" : ""}>Anthropic Messages (Claude)</option>
          </select>
        </label>
        <label>
          <span>API Key</span>
          <input name="gatewayApiKey" type="password" autocomplete="new-password" spellcheck="false" data-key-configured="${gateway.apiKeyConfigured ? "true" : "false"}" data-keep-placeholder="${escapeAttribute(gateway.apiKeyConfigured ? `已配置，来自${keySource}，留空则保留` : "可选")}" placeholder="${escapeAttribute(gateway.apiKeyConfigured ? `已配置，来自${keySource}，留空则保留` : "可选")}" />
        </label>
        <label>
          <span>健康检查 URL</span>
          <input name="gatewayHealthUrl" type="url" spellcheck="false" value="${escapeAttribute(gateway.gatewayHealthUrl || "")}" placeholder="可选" />
        </label>
        <div class="gateway-probe-row">
          <button type="button" data-action="probe-gateway" ${state.gatewayProbeRunning ? "disabled" : ""}>${state.gatewayProbeRunning ? "连接中" : channelForm ? "读取全部模型" : "测试连接 / 发现模型"}</button>
          <div class="gateway-probe-result" id="gateway-probe-result" aria-live="polite"></div>
        </div>
        ${channelForm ? `<p class="model-config-scope-note">保存时会写入这次读到的全部模型。子智能体只从这些模型里选，不需要再指定渠道。</p>` : `<label>
          <span>模型 ID</span>
          <input name="modelId" required spellcheck="false" value="${escapeAttribute(current.id || "")}" placeholder="example-coding-model" />
        </label>`}
        ${channelForm ? "" : `<label>
          <span>模型备注</span>
          <input name="label" maxlength="160" spellcheck="false" value="${escapeAttribute(current.label === current.id ? "" : current.label || "")}" placeholder="例如：科研分析、代码开发" />
        </label>
        <div class="model-capability-status" id="model-id-capability-status" aria-live="polite"></div>
        <label>
          <span>上下文窗口</span>
          <input name="contextTokens" inputmode="numeric" pattern="[0-9]*" value="${escapeAttribute(current.contextTokens || "")}" placeholder="例如 400000" />
        </label>`}
      </div>
      <fieldset class="agent-model-config">
        <legend>子智能体模型</legend>
        <span class="agent-model-catalog-status" id="agent-model-catalog-status" aria-live="polite">目录未读取</span>
        <div class="agent-model-picker-grid">
          ${agentModelPickerHtml6("agentCheapModel", "cheap", currentAgentTiers.cheap)}
          ${agentModelPickerHtml6("agentDefaultModel", "default", currentAgentTiers.default)}
          ${agentModelPickerHtml6("agentStrongModel", "strong", currentAgentTiers.strong)}
          ${agentModelPickerHtml6("visionAgentModel", "vision", visionAgentModel)}
        </div>
      </fieldset>
      ${channelForm ? "" : `<fieldset class="model-reasoning-config" data-reasoning-mode="${state.modelConfigReasoningLocked ? "manual" : "auto"}" data-reasoning-source="${escapeAttribute(state.modelConfigReasoningSource)}">
        <legend>思考强度</legend>
        <div class="model-reasoning-discovery">
          <span class="model-reasoning-status" id="reasoning-capability-status" role="status" aria-live="polite"></span>
          <div class="model-reasoning-discovery-actions">
            <button class="hidden" type="button" data-action="apply-reasoning-capabilities">使用发现值</button>
            <button type="button" data-action="detect-reasoning-capabilities" title="发送最小模型请求检测可用档位，可能产生少量用量"${!current.id || state.modelCapabilityProbeRunning ? " disabled" : ""}>${state.modelCapabilityProbeRunning ? "检测中" : "检测档位"}</button>
          </div>
        </div>
        <div class="model-reasoning-options">
          ${effortChoices.map((effort) => `
            <label>
              <input name="reasoningEfforts" type="checkbox" value="${escapeAttribute(effort.id)}" data-effort-label="${escapeAttribute(effort.label)}"${selectedEffortIds.has(effort.id) ? " checked" : ""} />
              <span>${escapeHtml(effort.label)}</span>
            </label>
          `).join("")}
        </div>
        <label class="model-reasoning-default">
          <span>模型默认强度</span>
          <select name="defaultReasoningEffort" ${selectedEffortIds.size === 0 ? "disabled" : ""}>
            <option value="">未指定</option>
            ${effortChoices.filter((effort) => selectedEffortIds.has(effort.id)).map((effort) => `<option value="${escapeAttribute(effort.id)}"${defaultReasoningEffort === effort.id ? " selected" : ""}>${escapeHtml(effort.label)}</option>`).join("")}
          </select>
        </label>
      </fieldset>`}
      <div class="model-config-toggles">
        ${channelForm ? "" : `<label><input name="text" type="checkbox" checked disabled /> 文本</label>
        <label class="model-vision-toggle"><input name="vision" type="checkbox"${Array.isArray(current.modalities) && current.modalities.includes("image") || inferModelSupportsImages(current.id) ? " checked" : ""} /> 视觉<span class="model-capability-status" aria-live="polite"></span></label>
        <label><input name="thinking" type="checkbox"${current.thinking ? " checked" : ""} /> thinking</label>`}
        <label><input name="clearGatewayApiKey" type="checkbox"${gateway.apiKeyConfigured ? "" : " disabled"} /> 清除已保存 Key</label>
        ${channelForm ? "" : `<label><input name="switchToModel" type="checkbox"${editing && !current.default ? "" : " checked"} /> 保存为该范围默认模型</label>
        <label><input name="applyAgentDefaults" type="checkbox" /> 保存后同步子智能体</label>`}
      </div>
      <div class="model-config-note">
        <div>${escapeHtml(sourceNote)}</div>
        ${gatewayDefaultNote ? `<div>${escapeHtml(gatewayDefaultNote)}</div>` : ""}
        <div>保存为当前项目默认会覆盖本文件夹；保存为全局默认会作为新项目兜底。Key 不会在这里回显。</div>
      </div>
      <div class="model-config-feedback hidden" role="alert" aria-live="assertive"></div>
      <div class="model-config-actions">
        <button type="button" data-action="close-model-config">取消</button>
        <button type="submit" ${state.modelConfigSaving ? "disabled" : ""}>${state.modelConfigSaving ? "保存中" : channelForm ? "保存来源" : "保存"}</button>
      </div>
    </form>
  `;
  initializeAgentModelPickerSnapshot6(els.modelConfigPanel.querySelector("#model-config-form"));
  renderGatewayProbeResult6();
  renderReasoningCapabilityStatus6();
}
async function handleModelConfigPanelClick3(event) {
  const action = eventTargetOf(event).closest("button[data-action]");
  if (action?.dataset.action === "close-model-config") {
    hideModelConfigPanel();
  } else if (action?.dataset.action === "probe-gateway") {
    await probeGateway6(action.closest("form"));
  } else if (action?.dataset.action === "select-probed-model") {
    applyProbedModel6(action);
  } else if (action?.dataset.action === "use-suggested-gateway-url") {
    applySuggestedGatewayUrl6(action);
  } else if (action?.dataset.action === "detect-reasoning-capabilities") {
    await probeModelCapabilities6(action.closest("form"));
  } else if (action?.dataset.action === "apply-reasoning-capabilities") {
    applyPendingReasoningCapabilities6(action.closest("form"));
  }
}
function handleModelConfigInput3(event) {
  const target = event.target;
  const form = target?.closest?.("form");
  if (!target || !form) return;
  if (target.matches("input[name='gatewayUrl']")) {
    markModelConfigEndpointChanged6(form);
    return;
  }
  if (target.matches("input[name='gatewayApiKey']")) {
    markModelConfigCredentialChanged6(form);
    return;
  }
  if (target.matches("input[name='modelId']")) {
    handleModelConfigModelIdChanged6(form);
    return;
  }
  if (target.matches(".agent-model-manual-input")) {
    const picker = target.closest(".agent-model-picker");
    if (picker) {
      picker.dataset.manualActive = "true";
      picker.dataset.modelSnapshot = modelConfigAgentModelsSnapshot6(form);
      updateAgentModelPickerManualStatus6(picker, target.value);
    }
  }
}
function handleModelConfigChange3(event) {
  if (eventTargetOf(event).matches("select[data-agent-model-select]")) {
    handleAgentModelSelection6(event.target);
  } else if (eventTargetOf(event).matches(".agent-model-manual-input")) {
    renderAgentModelPickers6(eventTargetOf(event).closest("form"));
  } else if (eventTargetOf(event).matches("input[name='reasoningEfforts']")) {
    markReasoningCapabilityManual6();
    syncReasoningDefaultOptions6(eventTargetOf(event).closest("form"));
    renderReasoningCapabilityStatus6();
  } else if (eventTargetOf(event).matches("select[name='defaultReasoningEffort'], input[name='thinking']")) {
    markReasoningCapabilityManual6();
    renderReasoningCapabilityStatus6();
  } else if (eventTargetOf(event).matches("select[name='gatewayProtocol']")) {
    markModelConfigEndpointChanged6(eventTargetOf(event).closest("form"));
    syncGatewayUrlHint6(eventTargetOf(event).closest("form"), eventTargetOf(event).value);
  } else if (eventTargetOf(event).matches("input[name='saveTarget']")) {
    state.modelCapabilityDiscoveryToken = "";
  } else if (eventTargetOf(event).matches("input[name='gatewayApiKey']") && eventTargetOf(event).value.trim()) {
    const keyInput = eventTargetOf(event);
    const clear = (keyInput instanceof HTMLInputElement ? keyInput.form : keyInput.closest("form"))?.querySelector("input[name='clearGatewayApiKey']");
    if (clear) clear.checked = false;
  } else if (eventTargetOf(event).matches("input[name='clearGatewayApiKey']")) {
    markModelConfigCredentialChanged6(eventTargetOf(event).closest("form"));
    const clearInput = eventTargetOf(event);
    const key = (clearInput instanceof HTMLInputElement ? clearInput.form : clearInput.closest("form"))?.querySelector("input[name='gatewayApiKey']");
    if (key) {
      if (eventTargetOf(event).checked) key.value = "";
      key.disabled = eventTargetOf(event).checked;
    }
  }
}
function markModelConfigCredentialChanged6(form) {
  state.modelConfigCredentialRevision += 1;
  cancelScopedRequest("gateway-probe");
  cancelScopedRequest("model-capabilities-probe");
  state.gatewayProbeRunning = false;
  state.modelCapabilityProbeRunning = false;
  state.modelCapabilityProbeError = "";
  state.modelCapabilityDiscoveryToken = "";
  state.gatewayProbeResult = null;
  state.gatewayProbeError = "";
  state.modelConfigReasoningCandidate = null;
  renderGatewayProbeResult6({ preserveAgentModels: true });
  renderReasoningCapabilityStatus6();
}

// src/dashboard/public/app-ui6.ts
function markModelConfigEndpointChanged6(form, options = {}) {
  state.modelConfigEndpointRevision += 1;
  syncAgentModelPickersForEndpoint7(form, {
    retainedCatalogModelIds: options.retainedAgentModelIds
  });
  cancelScopedRequest("gateway-probe");
  cancelScopedRequest("model-capabilities-probe");
  state.gatewayProbeRunning = false;
  state.modelCapabilityProbeRunning = false;
  state.modelCapabilityProbeError = "";
  state.modelCapabilityDiscoveryToken = "";
  if (options.preserveGatewayResult !== true) {
    state.gatewayProbeResult = null;
    state.gatewayProbeError = "";
  }
  if (options.preserveReasoning !== true) {
    state.modelConfigReasoningCandidate = null;
    if (!state.modelConfigReasoningLocked) {
      state.modelConfigReasoningSource = "unknown";
      state.modelConfigReasoningDiscovery = null;
      clearReasoningCapabilityControls7(form);
    }
  }
  renderGatewayProbeResult6();
  renderReasoningCapabilityStatus6();
}
var visionProbeTimer = 0;
var thinkingProbeTimer = 0;
function handleModelConfigModelIdChanged6(form) {
  cancelScopedRequest("model-capabilities-probe");
  cancelScopedRequest("model-vision-probe");
  window.clearTimeout(visionProbeTimer);
  window.clearTimeout(thinkingProbeTimer);
  state.modelCapabilityProbeRunning = false;
  state.modelCapabilityProbeError = "";
  state.modelCapabilityDiscoveryToken = "";
  state.modelConfigReasoningCandidate = null;
  if (!state.modelConfigReasoningLocked) {
    state.modelConfigReasoningSource = "unknown";
    state.modelConfigReasoningDiscovery = null;
    clearReasoningCapabilityControls7(form);
  }
  const modelInput = (
    /** @type {HTMLInputElement | null} */
    form?.querySelector("input[name='modelId']") ?? null
  );
  const modelId = String(modelInput?.value ?? "").trim();
  const discoveredModel = state.gatewayProbeResult?.models?.find((model) => model.id === modelId) ?? null;
  if (discoveredModel && applyGatewayDiscoveredModel7(form, discoveredModel)) return;
  syncVisionCheckboxForModel(form, modelId);
  scheduleThinkingCapabilityProbe(form);
  renderReasoningCapabilityStatus6();
}
function markReasoningCapabilityManual6() {
  state.modelConfigReasoningEditRevision += 1;
  state.modelConfigReasoningLocked = true;
  state.modelConfigReasoningSource = "manual";
}
function clearReasoningCapabilityControls7(form) {
  if (!form) return;
  for (
    const input of
    /** @type {NodeListOf<HTMLInputElement>} */
    form.querySelectorAll("input[name='reasoningEfforts']")
  ) {
    input.checked = false;
  }
  syncReasoningDefaultOptions6(form);
}
function syncGatewayUrlHint6(form, protocol) {
  const input = form?.querySelector("input[name='gatewayUrl']");
  const hint = form?.querySelector(".gateway-url-hint");
  if (input) input.placeholder = gatewayUrlPlaceholder6(protocol);
  if (hint) hint.textContent = gatewayUrlHint6(protocol);
}
function gatewayUrlPlaceholder6(protocol) {
  if (protocol === "openai-responses") return "https://api.x.ai/v1/responses";
  if (protocol === "anthropic-messages") return "https://api.anthropic.com/v1/messages";
  return "https://example.com/v1/chat/completions";
}
function gatewayUrlHint6(protocol) {
  if (protocol === "openai-responses") return "填写完整请求地址，例如 /v1/responses";
  if (protocol === "anthropic-messages") return "填写完整请求地址，例如 /v1/messages";
  return "填写完整请求地址，例如 /v1/chat/completions";
}
function syncReasoningDefaultOptions6(form) {
  const select = form?.querySelector("select[name='defaultReasoningEffort']");
  if (!form || !select) return;
  const previous = select.value;
  const efforts = Array.from(form.querySelectorAll("input[name='reasoningEfforts']:checked")).map((input) => ({
    id: input.value,
    label: input.dataset.effortLabel || input.value
  }));
  select.innerHTML = `<option value="">未指定</option>${efforts.map((effort) => `<option value="${escapeAttribute(effort.id)}">${escapeHtml(effort.label)}</option>`).join("")}`;
  select.disabled = efforts.length === 0;
  select.value = efforts.some((effort) => effort.id === previous) ? previous : "";
}
async function probeGateway6(form) {
  if (!(form instanceof HTMLFormElement) || state.gatewayProbeRunning) return;
  const data = new FormData(form);
  const profile = gatewayProfileById5(state.editingGatewayProfileId) ?? currentGatewayProfile6();
  const credentialAction = gatewayCredentialAction7(data, profile ?? state.gatewayConfig);
  const dialogGeneration = state.modelConfigDialogGeneration;
  const endpointRevision = state.modelConfigEndpointRevision;
  const credentialRevision = state.modelConfigCredentialRevision;
  const gatewayUrl = String(data.get("gatewayUrl") ?? "").trim();
  const gatewayProtocol = String(data.get("gatewayProtocol") ?? "").trim();
  const saveTarget = configScope6(data.get("saveTarget"), "global") || "global";
  const request = beginScopedRequest("gateway-probe", `${dialogGeneration}:${endpointRevision}:${credentialRevision}`);
  state.gatewayProbeRunning = true;
  state.gatewayProbeResult = null;
  state.gatewayProbeError = "";
  state.modelCapabilityDiscoveryToken = "";
  renderGatewayProbeResult6();
  try {
    const result = await postJson("/api/gateway-probe", {
      gatewayUrl: data.get("gatewayUrl"),
      gatewayProtocol: data.get("gatewayProtocol"),
      gatewayApiKey: data.get("gatewayApiKey"),
      credentialAction,
      clientId: dashboardClientId(),
      saveTarget,
      profileId: state.editingGatewayProfileId || "",
      previousGatewayUrl: profile?.gatewayUrl || state.gatewayConfig?.gatewayUrl || "",
      previousGatewayProtocol: profile?.gatewayProtocol || state.gatewayConfig?.gatewayProtocol || "openai-chat"
    }, { signal: request.signal });
    if (!isCurrentModelConfigRequest7(request, form, dialogGeneration, endpointRevision, credentialRevision)) return;
    if (!result.ok) throw new Error(result.error ?? "连接测试失败");
    state.gatewayProbeResult = {
      message: String(result.message ?? result.probe?.message ?? "连接成功"),
      models: normalizeGatewayProbeModels7(result.models ?? result.probe?.models),
      modelsUrl: String(result.modelsUrl ?? result.probe?.modelsUrl ?? ""),
      suggestedGatewayUrl: String(result.suggestedGatewayUrl ?? result.probe?.suggestedGatewayUrl ?? ""),
      discoveryToken: String(result.discoveryToken ?? result.probe?.discoveryToken ?? ""),
      dialogGeneration,
      endpointRevision,
      credentialRevision,
      gatewayUrl,
      gatewayProtocol,
      saveTarget
    };
    const currentModelId = String(form.querySelector("input[name='modelId']")?.value ?? "").trim();
    const discoveredModel = state.gatewayProbeResult.models?.find((model) => model.id === currentModelId) ?? null;
    if (discoveredModel) applyGatewayDiscoveredModel7(form, discoveredModel);
  } catch (error) {
    if (!isAbortError(error) && isCurrentModelConfigRequest7(request, form, dialogGeneration, endpointRevision, credentialRevision)) {
      state.gatewayProbeError = error instanceof Error ? error.message : "连接测试失败";
    }
  } finally {
    const current = isCurrentModelConfigRequest7(request, form, dialogGeneration, endpointRevision, credentialRevision);
    if (current) state.gatewayProbeRunning = false;
    finishScopedRequest(request);
    if (current) renderGatewayProbeResult6();
  }
}
function isCurrentModelConfigRequest7(request, form, dialogGeneration, endpointRevision, credentialRevision) {
  return isCurrentScopedRequest(request) && state.modelConfigOpen && state.modelConfigDialogGeneration === dialogGeneration && state.modelConfigEndpointRevision === endpointRevision && state.modelConfigCredentialRevision === credentialRevision && form.isConnected && form === els.modelConfigPanel?.querySelector("#model-config-form");
}
function currentGatewayProbeResult7(form) {
  const result = state.gatewayProbeResult;
  if (!(form instanceof HTMLFormElement) || !result) return null;
  const gatewayUrlInput = (
    /** @type {HTMLInputElement | null} */
    form.querySelector("input[name='gatewayUrl']")
  );
  const gatewayProtocolSelect = (
    /** @type {HTMLSelectElement | null} */
    form.querySelector("select[name='gatewayProtocol']")
  );
  const gatewayUrl = String(gatewayUrlInput?.value ?? "").trim();
  const gatewayProtocol = String(gatewayProtocolSelect?.value ?? "").trim();
  const saveTarget = configScope6(new FormData(form).get("saveTarget"), "global") || "global";
  return result.dialogGeneration === state.modelConfigDialogGeneration && result.endpointRevision === state.modelConfigEndpointRevision && result.credentialRevision === state.modelConfigCredentialRevision && result.gatewayUrl === gatewayUrl && result.gatewayProtocol === gatewayProtocol && result.saveTarget === saveTarget ? result : null;
}
function currentGatewayCatalogModels7(form) {
  return currentGatewayProbeResult7(form)?.models ?? [];
}
function modelConfigGatewayProfile7() {
  return state.editingGatewayProfileId ? gatewayProfileById5(state.editingGatewayProfileId) : state.modelConfigIntent === "add-source" ? null : currentGatewayProfile6();
}
function modelConfigEndpointChanged7(form) {
  if (!form) return false;
  const previous = modelConfigGatewayProfile7() ?? (state.modelConfigIntent === "add-source" ? null : state.gatewayConfig);
  const previousUrl = String(previous?.gatewayUrl ?? previous?.transport?.baseURL ?? "").trim();
  if (!previousUrl) return false;
  const previousProtocol = String(
    previous?.gatewayProtocol ?? previous?.transport?.protocol ?? "openai-chat"
  ).trim();
  const gatewayUrl = String(form.querySelector("input[name='gatewayUrl']")?.value ?? "").trim();
  const gatewayProtocol = String(form.querySelector("select[name='gatewayProtocol']")?.value ?? "openai-chat").trim();
  return gatewayUrl !== previousUrl || gatewayProtocol !== previousProtocol;
}
function modelConfigAgentModelsSnapshot6(form) {
  if (!form) return "";
  const gatewayUrl = String(form.querySelector("input[name='gatewayUrl']")?.value ?? "").trim();
  const gatewayProtocol = String(form.querySelector("select[name='gatewayProtocol']")?.value ?? "openai-chat").trim();
  return JSON.stringify([
    state.modelConfigEndpointRevision,
    state.modelConfigCredentialRevision,
    gatewayUrl,
    gatewayProtocol
  ]);
}
function initializeAgentModelPickerSnapshot6(form) {
  if (!form || form.dataset.agentModelsSnapshot) return;
  const snapshot = modelConfigAgentModelsSnapshot6(form);
  form.dataset.agentModelsSnapshot = snapshot;
  form.dataset.agentModelsEndpointChanged = String(modelConfigEndpointChanged7(form));
  for (const pickerElement of form.querySelectorAll("[data-agent-model-picker]")) {
    const picker = (
      /** @type {HTMLElement} */
      pickerElement
    );
    picker.dataset.modelSnapshot = snapshot;
  }
}
function syncAgentModelPickersForEndpoint7(form, options = {}) {
  if (!form) return;
  const changed = modelConfigEndpointChanged7(form);
  const keyInput = (
    /** @type {HTMLInputElement | null} */
    form.querySelector("input[name='gatewayApiKey']")
  );
  if (keyInput) {
    keyInput.placeholder = changed && keyInput.dataset.keyConfigured === "true" ? "地址或协议已变化，请重新输入 Key" : keyInput.dataset.keepPlaceholder || "可选";
  }
  const snapshot = modelConfigAgentModelsSnapshot6(form);
  const previousSnapshot = String(form.dataset.agentModelsSnapshot ?? "");
  if (!previousSnapshot) {
    initializeAgentModelPickerSnapshot6(form);
    return;
  }
  if (snapshot === previousSnapshot) return;
  const retainedCatalogModelIds = new Set(options.retainedCatalogModelIds ?? []);
  form.dataset.agentModelsEndpointChanged = String(changed);
  form.dataset.agentModelsSnapshot = snapshot;
  for (const pickerElement of form.querySelectorAll("[data-agent-model-picker]")) {
    const picker = (
      /** @type {HTMLElement} */
      pickerElement
    );
    const input = (
      /** @type {HTMLInputElement | null} */
      picker.querySelector(".agent-model-manual-input")
    );
    if (!input) continue;
    const currentValue = input.value.trim();
    const belongsToPreviousSnapshot = picker.dataset.modelSnapshot === previousSnapshot;
    const retainCatalogValue = changed && belongsToPreviousSnapshot && retainedCatalogModelIds.has(currentValue);
    input.value = changed ? retainCatalogValue ? currentValue : "" : String(picker.dataset.savedModelId ?? "").trim();
    picker.dataset.manualActive = "false";
    picker.dataset.modelSnapshot = snapshot;
  }
  renderAgentModelPickers6(form);
}
function uniqueAgentModelCandidates7(models) {
  const seen = /* @__PURE__ */ new Set();
  return (Array.isArray(models) ? models : []).map((model) => {
    const record = isPlainObject(model) ? model : {};
    return {
      id: String(record.id ?? "").trim(),
      label: String(record.label ?? record.id ?? "").trim()
    };
  }).filter((model) => model.id && !seen.has(model.id) && seen.add(model.id));
}
function appendAgentModelOptions7(select, label, models, suffix = "") {
  if (!(select instanceof HTMLSelectElement) || models.length === 0) return;
  const group = document.createElement("optgroup");
  group.label = label;
  for (const model of models) {
    const option = document.createElement("option");
    option.value = model.id;
    const displayName = model.label && model.label !== model.id ? ` · ${model.label}` : "";
    option.textContent = `${model.id}${displayName}${suffix}`;
    group.append(option);
  }
  select.append(group);
}
function renderAgentModelPickers6(form) {
  if (!form) return;
  initializeAgentModelPickerSnapshot6(form);
  const snapshot = modelConfigAgentModelsSnapshot6(form);
  const rawCatalogModels = uniqueAgentModelCandidates7(currentGatewayCatalogModels7(form));
  const rawRegisteredModels = form.dataset.agentModelsEndpointChanged === "true" ? [] : uniqueAgentModelCandidates7(modelConfigGatewayProfile7()?.models ?? []);
  const visibleModels = visibleAgentModelCandidates(rawCatalogModels, rawRegisteredModels);
  const catalogModels = visibleModels.catalog;
  const catalogIds = new Set(catalogModels.map((model) => model.id));
  const registeredModels = visibleModels.registered;
  const registeredOnly = visibleModels.registeredOnly;
  const registeredIds = new Set(registeredModels.map((model) => model.id));
  const catalogAvailable = rawCatalogModels.length > 0;
  for (const pickerElement of form.querySelectorAll("[data-agent-model-picker]")) {
    const picker = (
      /** @type {HTMLElement} */
      pickerElement
    );
    const select = (
      /** @type {HTMLSelectElement | null} */
      picker.querySelector("select[data-agent-model-select]")
    );
    const input = (
      /** @type {HTMLInputElement | null} */
      picker.querySelector(".agent-model-manual-input")
    );
    const status = picker.querySelector(".agent-model-picker-status");
    if (!(select instanceof HTMLSelectElement) || !input || !status) continue;
    if (picker.dataset.modelSnapshot !== snapshot) {
      input.value = "";
      picker.dataset.manualActive = "false";
      picker.dataset.modelSnapshot = snapshot;
    }
    const currentValue = input.value.trim();
    const savedValue = String(picker.dataset.savedModelId ?? "").trim();
    let manualActive = picker.dataset.manualActive === "true" || select.value === MANUAL_AGENT_MODEL_VALUE;
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "未指定";
    select.replaceChildren(empty);
    appendAgentModelOptions7(select, "当前来源已发现", catalogModels);
    appendAgentModelOptions7(
      select,
      catalogAvailable ? "已注册 · 目录未返回" : "已注册模型",
      registeredOnly,
      catalogAvailable ? "（目录未返回）" : ""
    );
    const knownValue = catalogIds.has(currentValue) || registeredIds.has(currentValue);
    const savedMissing = Boolean(currentValue) && currentValue === savedValue && !knownValue;
    if (knownValue) {
      manualActive = false;
    } else if (savedMissing) {
      const saved = document.createElement("option");
      saved.value = currentValue;
      saved.textContent = catalogAvailable ? `${currentValue}（已保存 · 目录未发现）` : `${currentValue}（已保存 · 等待目录核对）`;
      select.append(saved);
      manualActive = false;
    } else if (currentValue && !knownValue) {
      manualActive = true;
    }
    const manual = document.createElement("option");
    manual.value = MANUAL_AGENT_MODEL_VALUE;
    manual.textContent = "手工输入 ID...";
    select.append(manual);
    if (manualActive) {
      select.value = MANUAL_AGENT_MODEL_VALUE;
    } else if (currentValue && Array.from(select.options).some((option) => option.value === currentValue)) {
      select.value = currentValue;
    } else {
      select.value = "";
      if (!currentValue) input.value = "";
    }
    picker.dataset.manualActive = String(manualActive);
    input.classList.toggle("hidden", !manualActive);
    if (manualActive) {
      updateAgentModelPickerManualStatus6(picker, currentValue);
    } else if (!currentValue) {
      picker.dataset.modelState = "empty";
      status.textContent = catalogAvailable ? `${catalogModels.length} 个已发现模型可选` : "未指定";
    } else if (catalogIds.has(currentValue)) {
      picker.dataset.modelState = "catalog";
      status.textContent = "当前来源已发现";
    } else if (registeredIds.has(currentValue)) {
      picker.dataset.modelState = catalogAvailable ? "missing" : "registered";
      status.textContent = catalogAvailable ? "已注册，但当前目录未返回" : "已注册模型";
    } else {
      picker.dataset.modelState = "missing";
      status.textContent = catalogAvailable ? "已保存，但当前目录未发现" : "已保存，等待目录核对";
    }
  }
  const summary = form.querySelector("#agent-model-catalog-status");
  if (summary) {
    summary.textContent = state.gatewayProbeRunning ? "正在读取目录" : state.gatewayProbeError ? "目录读取失败" : catalogAvailable ? `已发现 ${catalogModels.length} 个` : "目录未读取";
  }
}
function updateAgentModelPickerManualStatus6(picker, value) {
  const status = picker.querySelector(".agent-model-picker-status");
  picker.dataset.modelState = "manual";
  if (status) status.textContent = String(value ?? "").trim() ? "手工模型 ID" : "等待输入模型 ID";
}
function handleAgentModelSelection6(select) {
  if (!(select instanceof HTMLSelectElement)) return;
  const picker = (
    /** @type {HTMLElement | null} */
    select.closest("[data-agent-model-picker]")
  );
  const form = (
    /** @type {HTMLFormElement | null} */
    select.closest("form")
  );
  const input = (
    /** @type {HTMLInputElement | null} */
    picker?.querySelector(".agent-model-manual-input") ?? null
  );
  if (!picker || !form || !input) return;
  picker.dataset.modelSnapshot = modelConfigAgentModelsSnapshot6(form);
  if (select.value === MANUAL_AGENT_MODEL_VALUE) {
    picker.dataset.manualActive = "true";
    input.classList.remove("hidden");
    updateAgentModelPickerManualStatus6(picker, input.value);
    requestAnimationFrame(() => input.focus({ preventScroll: true }));
    return;
  }
  picker.dataset.manualActive = "false";
  input.value = select.value;
  renderAgentModelPickers6(form);
}
function renderGatewayProbeResult6(options = {}) {
  const target = els.modelConfigPanel?.querySelector("#gateway-probe-result");
  if (!target) return;
  const form = target.closest("form");
  if (options.preserveAgentModels !== true) renderAgentModelPickers6(form);
  const button = (
    /** @type {HTMLButtonElement | null} */
    els.modelConfigPanel?.querySelector("button[data-action='probe-gateway']") ?? null
  );
  if (button) {
    button.disabled = state.gatewayProbeRunning;
    const readingCatalog = state.modelConfigIntent === "add-source" || state.modelConfigIntent === "edit-profile";
    button.textContent = state.gatewayProbeRunning ? "连接中" : readingCatalog ? "读取全部模型" : "测试连接 / 发现模型";
  }
  if (state.gatewayProbeRunning) {
    target.className = "gateway-probe-result loading";
    target.textContent = "正在验证网关";
    return;
  }
  if (state.gatewayProbeError) {
    target.className = "gateway-probe-result error";
    target.innerHTML = `<strong>连接失败</strong><span>${escapeHtml(state.gatewayProbeError)}</span>`;
    return;
  }
  const result = currentGatewayProbeResult7(form);
  if (!result) {
    target.className = "gateway-probe-result";
    target.replaceChildren();
    return;
  }
  target.className = "gateway-probe-result success";
  const gatewayUrlInput = (
    /** @type {HTMLInputElement | null} */
    els.modelConfigPanel?.querySelector("input[name='gatewayUrl']") ?? null
  );
  const currentGatewayUrl = gatewayUrlInput?.value.trim() || "";
  const suggestedGatewayUrl = String(result.suggestedGatewayUrl ?? "").trim();
  target.innerHTML = `
    <strong>${escapeHtml(result.message || "连接成功")}</strong>
    ${result.modelsUrl ? `<span>模型列表 ${escapeHtml(result.modelsUrl)}</span>` : ""}
    ${suggestedGatewayUrl && suggestedGatewayUrl !== currentGatewayUrl ? `<button class="gateway-probe-suggestion" type="button" data-action="use-suggested-gateway-url" data-gateway-url="${escapeAttribute(suggestedGatewayUrl)}">使用建议地址</button>` : ""}
    ${(result.models ?? []).length > 0 ? `
      <div class="gateway-probe-models" aria-label="发现的模型">
        ${(result.models ?? []).map((model) => `<button type="button" data-action="select-probed-model" data-model-id="${escapeAttribute(model.id)}" data-model-label="${escapeAttribute(model.label)}">${escapeHtml(model.label || model.id)}</button>`).join("")}
      </div>
    ` : `<span>未返回模型列表</span>`}
  `;
}
function applyProbedModel6(button) {
  const form = button.closest("form");
  const modelInput = form?.querySelector("input[name='modelId']");
  const modelId = button.dataset.modelId || "";
  const discoveredModel = currentGatewayCatalogModels7(form).find((model) => model.id === modelId) ?? null;
  if (modelInput) modelInput.value = modelId;
  if (discoveredModel) {
    applyGatewayDiscoveredModel7(form, discoveredModel);
  } else {
    const labelInput = form?.querySelector("input[name='label']");
    if (labelInput && !labelInput.value.trim()) labelInput.value = button.dataset.modelLabel || modelId;
    handleModelConfigModelIdChanged6(form);
  }
  modelInput?.focus?.({ preventScroll: true });
}
function setVisionCapabilityState(form, options) {
  const visionInput = form?.querySelector("input[name='vision']");
  if (visionInput instanceof HTMLInputElement && options.checked != null) {
    visionInput.checked = options.checked;
  }
  const text = String(options.status ?? "");
  for (const status of form?.querySelectorAll(".model-capability-status") ?? []) {
    status.textContent = text;
  }
}
function syncVisionCheckboxForModel(form, modelId) {
  const visionInput = form?.querySelector("input[name='vision']");
  if (!(visionInput instanceof HTMLInputElement)) {
    return;
  }
  const id = String(modelId ?? "").trim();
  const discovered = currentGatewayCatalogModels7(form ?? null).find((model) => model.id === id);
  const checked = discovered?.modalities?.includes("image") === true || inferModelSupportsImages(id);
  setVisionCapabilityState(form, {
    checked,
    status: checked ? discovered?.modalities?.includes("image") ? "目录已标明视觉" : "" : ""
  });
}
function scheduleThinkingCapabilityProbe(form) {
  window.clearTimeout(thinkingProbeTimer);
  if (!(form instanceof HTMLFormElement)) {
    return;
  }
  thinkingProbeTimer = window.setTimeout(() => {
    void probeModelCapabilities6(form);
  }, 800);
}
function scheduleUncertainVisionProbe(form, modelId) {
  window.clearTimeout(visionProbeTimer);
  const id = String(modelId ?? "").trim();
  const discovered = currentGatewayCatalogModels7(form ?? null).find((model) => model.id === id);
  if (!id || !form) {
    return;
  }
  if (!needsVisionCapabilityProbe(id, discovered?.modalities)) {
    const checked = discovered?.modalities?.includes("image") === true || inferModelSupportsImages(id);
    setVisionCapabilityState(form, {
      checked,
      status: checked ? "目录已标明视觉" : "无需检测视觉"
    });
    return;
  }
  const visionInput = form.querySelector("input[name='vision']");
  if (visionInput instanceof HTMLInputElement && visionInput.checked && discovered?.modalities?.includes("image") === true) {
    setVisionCapabilityState(form, { checked: true, status: "目录已标明视觉" });
    return;
  }
  setVisionCapabilityState(form, { status: "正在检测视觉…" });
  visionProbeTimer = window.setTimeout(() => {
    void probeUncertainVisionCapability(form, id);
  }, 200);
}
async function probeUncertainVisionCapability(form, modelId) {
  if (!(form instanceof HTMLFormElement) || !modelId) {
    return;
  }
  const data = new FormData(form);
  const profile = gatewayProfileById5(state.editingGatewayProfileId) ?? currentGatewayProfile6();
  const dialogGeneration = state.modelConfigDialogGeneration;
  const endpointRevision = state.modelConfigEndpointRevision;
  const credentialRevision = state.modelConfigCredentialRevision;
  const request = beginScopedRequest("model-vision-probe", `${dialogGeneration}:${endpointRevision}:${credentialRevision}:${modelId}`);
  try {
    const result = await postJson("/api/model-vision/probe", {
      modelId,
      gatewayUrl: data.get("gatewayUrl"),
      gatewayProtocol: data.get("gatewayProtocol"),
      gatewayApiKey: data.get("gatewayApiKey"),
      credentialAction: gatewayCredentialAction7(data, profile ?? state.gatewayConfig),
      clientId: dashboardClientId(),
      profileId: profile?.id || state.gatewayConfig?.activeProfileId || "",
      previousGatewayUrl: profile?.gatewayUrl || state.gatewayConfig?.gatewayUrl || "",
      previousGatewayProtocol: profile?.gatewayProtocol || state.gatewayConfig?.gatewayProtocol || "openai-chat"
    }, { signal: request.signal, timeoutMs: 12e3 });
    if (!isCurrentModelConfigRequest7(request, form, dialogGeneration, endpointRevision, credentialRevision)) {
      return;
    }
    const currentModelInput = form.querySelector("input[name='modelId']");
    if (String(currentModelInput instanceof HTMLInputElement ? currentModelInput.value : "").trim() !== modelId) {
      return;
    }
    if (result.ok && result.supported === true) {
      setVisionCapabilityState(form, { checked: true, status: "已确认支持视觉" });
    } else if (result.ok && result.supported === false) {
      setVisionCapabilityState(form, { status: "未确认视觉能力" });
    } else {
      const detail = String(result.error ?? "").trim();
      setVisionCapabilityState(form, { status: detail ? `视觉检测无结论：${detail}` : "视觉检测无结论" });
    }
  } catch (error) {
    if (isAbortError(error)) {
      return;
    }
    setVisionCapabilityState(form, { status: "视觉检测失败" });
  } finally {
    finishScopedRequest(request);
  }
}
function applyGatewayDiscoveredModel7(form, discoveredModel) {
  if (!form || !discoveredModel) return false;
  const modelInput = (
    /** @type {HTMLInputElement | null} */
    form.querySelector("input[name='modelId']")
  );
  const modelId = String(modelInput?.value ?? "").trim();
  if (!modelId || discoveredModel.id !== modelId) return false;
  const labelInput = (
    /** @type {HTMLInputElement | null} */
    form.querySelector("input[name='label']")
  );
  const contextInput = (
    /** @type {HTMLInputElement | null} */
    form.querySelector("input[name='contextTokens']")
  );
  const visionInput = (
    /** @type {HTMLInputElement | null} */
    form.querySelector("input[name='vision']")
  );
  if (labelInput && !labelInput.value.trim()) labelInput.value = discoveredModel.label || modelId;
  if (!state.editingModelId && contextInput && !contextInput.value.trim() && discoveredModel.contextTokens) {
    contextInput.value = String(discoveredModel.contextTokens);
  }
  if (visionInput) {
    const checked = discoveredModel.modalities?.includes("image") === true || inferModelSupportsImages(discoveredModel.id);
    setVisionCapabilityState(form, {
      checked,
      status: checked && discoveredModel.modalities?.includes("image") === true ? "目录已标明视觉" : "正在检测视觉…"
    });
  }
  applyReasoningCapabilityCandidate7(form, reasoningCapabilityCandidate7(discoveredModel));
  return true;
}
function applySuggestedGatewayUrl6(button) {
  const form = button.closest("form");
  const input = form?.querySelector("input[name='gatewayUrl']");
  if (!input) return;
  const result = currentGatewayProbeResult7(form);
  const retainedAgentModelIds = result?.models?.map((model) => model.id) ?? [];
  input.value = button.dataset.gatewayUrl || "";
  markModelConfigEndpointChanged6(form, {
    preserveGatewayResult: true,
    preserveReasoning: true,
    retainedAgentModelIds
  });
  if (result && state.gatewayProbeResult === result) {
    result.dialogGeneration = state.modelConfigDialogGeneration;
    result.endpointRevision = state.modelConfigEndpointRevision;
    result.credentialRevision = state.modelConfigCredentialRevision;
    result.gatewayUrl = input.value.trim();
    result.gatewayProtocol = String(form.querySelector("select[name='gatewayProtocol']")?.value ?? "").trim();
  }
  input.focus({ preventScroll: true });
  renderGatewayProbeResult6();
}
function gatewayCredentialAction7(data, previousGateway) {
  if (data.get("clearGatewayApiKey") === "on") return "clear";
  if (String(data.get("gatewayApiKey") ?? "").trim()) return "replace";
  const previousUrl = String(previousGateway?.gatewayUrl ?? previousGateway?.transport?.baseURL ?? "").trim();
  if (!previousUrl) return "keep";
  const gatewayUrl = String(data.get("gatewayUrl") ?? "").trim();
  const gatewayProtocol = String(data.get("gatewayProtocol") ?? "openai-chat").trim();
  const previousProtocol = String(
    previousGateway?.gatewayProtocol ?? previousGateway?.transport?.protocol ?? "openai-chat"
  ).trim();
  return gatewayUrl !== previousUrl || gatewayProtocol !== previousProtocol ? "clear" : "keep";
}
function normalizeGatewayProbeModels7(value) {
  return Array.isArray(value) ? value.map((modelValue) => {
    const model = typeof modelValue === "string" ? { id: modelValue, label: modelValue } : isPlainObject(modelValue) ? modelValue : {};
    const reasoning = isPlainObject(model.reasoning) ? model.reasoning : {};
    const id = String(model.id ?? model.model ?? "").trim();
    const reasoningEfforts = normalizeReasoningEfforts6(model.reasoningEfforts ?? reasoning.efforts);
    const requestedDefault = normalizedReasoningEffort7(model.defaultReasoningEffort ?? reasoning.default);
    const configuredDefault = configuredReasoningEffort5(requestedDefault, reasoningEfforts);
    const rawModalities = model.modalities ?? model.inputModalities;
    const contextTokens = Number(model.contextTokens ?? model.contextWindow);
    return {
      id,
      label: String(model.label ?? model.name ?? model.displayName ?? id),
      contextTokens: Number.isFinite(contextTokens) && contextTokens > 0 ? contextTokens : null,
      modalities: Array.isArray(rawModalities) ? rawModalities.map(String) : [],
      thinking: model.thinking === true,
      reasoningEfforts,
      defaultReasoningEffort: reasoningEfforts.some((effort) => effort.id === configuredDefault) ? configuredDefault : null,
      reasoningDiscovery: normalizeReasoningDiscovery7(
        model.reasoningDiscovery ?? reasoning.discovery,
        reasoningEfforts,
        model.thinking === true ? true : null
      )
    };
  }).filter((model) => model.id) : [];
}
function normalizeReasoningDiscovery7(value, efforts = [], fallbackSupport = null) {
  const record = isPlainObject(value) ? value : {};
  const source = String(record.source ?? (efforts.length > 0 ? "upstream-metadata" : "unknown")).trim() || "unknown";
  const supportsReasoning = record.supportsReasoning === true ? true : record.supportsReasoning === false ? false : efforts.length > 0 ? true : fallbackSupport;
  return {
    source,
    confidence: String(record.confidence ?? "unknown"),
    path: record.path == null ? null : String(record.path),
    presetId: record.presetId == null ? null : String(record.presetId),
    supportsReasoning,
    probeAvailable: record.probeAvailable === false ? false : true,
    warnings: Array.isArray(record.warnings) ? record.warnings.map(String).filter(Boolean) : []
  };
}
function reasoningCapabilityCandidate7(model) {
  const normalized = normalizeGatewayProbeModels7([model])[0] ?? {
    id: String(isPlainObject(model) ? model.id ?? "" : ""),
    reasoningEfforts: [],
    defaultReasoningEffort: null,
    reasoningDiscovery: normalizeReasoningDiscovery7(null, [])
  };
  return {
    modelId: normalized.id,
    reasoningEfforts: normalized.reasoningEfforts,
    defaultReasoningEffort: normalized.defaultReasoningEffort,
    reasoningDiscovery: normalized.reasoningDiscovery
  };
}
function applyReasoningCapabilityCandidate7(form, candidate, options = {}) {
  if (!form || !candidate) return false;
  const modelInput = (
    /** @type {HTMLInputElement | null} */
    form.querySelector("input[name='modelId']")
  );
  const modelId = String(modelInput?.value ?? "").trim();
  if (candidate.modelId && candidate.modelId !== modelId) return false;
  const normalized = reasoningCapabilityCandidate7({
    id: modelId,
    reasoningEfforts: candidate.reasoningEfforts,
    defaultReasoningEffort: candidate.defaultReasoningEffort,
    reasoningDiscovery: candidate.reasoningDiscovery
  });
  if (!reasoningCapabilityIsActionable7(normalized) && state.editingModelId && options.force !== true) {
    state.modelConfigReasoningDiscovery = normalized.reasoningDiscovery;
    state.modelConfigReasoningCandidate = null;
    state.modelCapabilityProbeError = "";
    renderReasoningCapabilityStatus6();
    return false;
  }
  if (state.modelConfigReasoningLocked && options.force !== true) {
    state.modelConfigReasoningCandidate = normalized;
    renderReasoningCapabilityStatus6();
    return false;
  }
  ensureReasoningEffortOptions7(form, normalized.reasoningEfforts);
  const selected = new Set(normalized.reasoningEfforts.map((effort) => effort.id));
  for (
    const input of
    /** @type {NodeListOf<HTMLInputElement>} */
    form.querySelectorAll("input[name='reasoningEfforts']")
  ) {
    input.checked = selected.has(input.value);
  }
  syncReasoningDefaultOptions6(form);
  const defaultSelect = (
    /** @type {HTMLSelectElement | null} */
    form.querySelector("select[name='defaultReasoningEffort']")
  );
  if (defaultSelect) defaultSelect.value = normalized.defaultReasoningEffort || "";
  const thinking = (
    /** @type {HTMLInputElement | null} */
    form.querySelector("input[name='thinking']")
  );
  if (thinking) {
    thinking.checked = normalized.reasoningDiscovery.supportsReasoning === true || normalized.reasoningEfforts.length > 0;
  }
  state.modelConfigReasoningSource = normalized.reasoningDiscovery.source;
  state.modelConfigReasoningDiscovery = normalized.reasoningDiscovery;
  state.modelConfigReasoningCandidate = null;
  state.modelCapabilityProbeError = "";
  if (options.force === true) {
    state.modelConfigReasoningLocked = true;
    state.modelConfigReasoningEditRevision += 1;
  }
  renderReasoningCapabilityStatus6();
  return true;
}
function ensureReasoningEffortOptions7(form, efforts) {
  const container = form.querySelector(".model-reasoning-options");
  if (!container) return;
  const normalizedEfforts = normalizeReasoningEfforts6(efforts);
  const configuredDisabled = normalizedEfforts.find((effort) => isDisabledReasoningEffort7(effort.id))?.id ?? "";
  if (configuredDisabled) {
    for (
      const input of
      /** @type {NodeListOf<HTMLInputElement>} */
      container.querySelectorAll("input[name='reasoningEfforts']")
    ) {
      if (isDisabledReasoningEffort7(input.value) && input.value !== configuredDisabled) {
        input.closest("label")?.remove();
      }
    }
  }
  for (const effort of normalizedEfforts) {
    const existing = Array.from(container.querySelectorAll("input[name='reasoningEfforts']")).find((candidate) => candidate.value === effort.id);
    if (existing) {
      existing.dataset.effortLabel = effort.label;
      const text = existing.parentElement?.querySelector("span");
      if (text) text.textContent = effort.label;
      continue;
    }
    const label = document.createElement("label");
    label.innerHTML = `<input name="reasoningEfforts" type="checkbox" value="${escapeAttribute(effort.id)}"><span></span>`;
    const created = label.querySelector("input");
    if (created) created.dataset.effortLabel = effort.label;
    const span = label.querySelector("span");
    if (span) span.textContent = effort.label;
    container.append(label);
  }
}
function applyPendingReasoningCapabilities6(form) {
  const candidate = state.modelConfigReasoningCandidate;
  if (!candidate) return;
  applyReasoningCapabilityCandidate7(form, candidate, { force: true });
}
function reasoningCapabilityIsActionable7(candidate) {
  if (!candidate) return false;
  return normalizeReasoningEfforts6(candidate.reasoningEfforts).length > 0 || candidate.reasoningDiscovery?.supportsReasoning === true || candidate.reasoningDiscovery?.supportsReasoning === false;
}
function renderReasoningCapabilityStatus6() {
  const form = (
    /** @type {HTMLFormElement | null} */
    els.modelConfigPanel?.querySelector("#model-config-form") ?? null
  );
  const fieldset = (
    /** @type {HTMLElement | null} */
    form?.querySelector(".model-reasoning-config") ?? null
  );
  const status = (
    /** @type {HTMLElement | null} */
    form?.querySelector("#reasoning-capability-status") ?? null
  );
  const detect = (
    /** @type {HTMLButtonElement | null} */
    form?.querySelector("button[data-action='detect-reasoning-capabilities']") ?? null
  );
  const apply = (
    /** @type {HTMLButtonElement | null} */
    form?.querySelector("button[data-action='apply-reasoning-capabilities']") ?? null
  );
  if (!form || !fieldset || !status || !detect || !apply) return;
  const modelInput = (
    /** @type {HTMLInputElement | null} */
    form.querySelector("input[name='modelId']")
  );
  const modelId = String(modelInput?.value ?? "").trim();
  const candidate = state.modelConfigReasoningCandidate;
  const candidateActionable = reasoningCapabilityIsActionable7(candidate);
  fieldset.dataset.reasoningMode = state.modelConfigReasoningLocked ? "manual" : "auto";
  fieldset.dataset.reasoningSource = state.modelConfigReasoningSource;
  status.classList.toggle("error", Boolean(state.modelCapabilityProbeError));
  if (state.modelCapabilityProbeRunning) {
    status.textContent = "正在检测档位";
  } else if (state.modelCapabilityProbeError) {
    status.textContent = `检测失败：${state.modelCapabilityProbeError}`;
  } else {
    status.textContent = reasoningCapabilityStatusText7(candidateActionable ? candidate : null);
  }
  apply.classList.toggle("hidden", !candidateActionable);
  apply.disabled = state.modelCapabilityProbeRunning;
  detect.textContent = state.modelCapabilityProbeRunning ? "检测中" : "检测档位";
  detect.disabled = !modelId || state.modelCapabilityProbeRunning;
  const discovery = state.modelConfigReasoningDiscovery;
  detect.classList.toggle("hidden", discovery?.probeAvailable === false && !candidateActionable);
}
function reasoningCapabilityStatusText7(candidate) {
  const base = state.modelConfigReasoningSource === "manual" ? "手动设置" : state.modelConfigReasoningSource === "stored" ? "已保存配置" : reasoningDiscoveryStatusText7({
    reasoningEfforts: Array.from(
      /** @type {NodeListOf<HTMLInputElement>} */
      els.modelConfigPanel?.querySelectorAll("input[name='reasoningEfforts']:checked") ?? []
    ).map((input) => ({ id: input.value })),
    reasoningDiscovery: state.modelConfigReasoningDiscovery
  });
  if (!candidate) return base;
  return `${base}，${reasoningDiscoveryStatusText7(candidate, true)}`;
}
function reasoningDiscoveryStatusText7(candidate, pending = false) {
  const efforts = normalizeReasoningEfforts6(candidate?.reasoningEfforts);
  const discovery = candidate?.reasoningDiscovery;
  const prefix = pending ? "发现" : "";
  if (discovery?.supportsReasoning === false) return `${prefix}未返回思考内容`;
  if (discovery?.supportsReasoning === true && efforts.length === 0) return `${prefix}已确认会思考，未发现档位列表`;
  if (discovery?.source === "known-preset") return `${pending ? "发现" : "已应用"}模型预设 ${efforts.length} 档`;
  if (discovery?.source === "active-probe" || discovery?.source === "explicit-probe" || discovery?.source === "probe" || discovery?.source === "capability-probe") {
    return efforts.length > 0 ? `${pending ? "发现" : "已检测"} ${efforts.length} 档` : `${prefix}已确认会思考，未发现档位列表`;
  }
  if (discovery?.source === "upstream-metadata") {
    return efforts.length > 0 ? `${pending ? "发现" : "上游已提供"} ${efforts.length} 档` : "上游未列出档位";
  }
  if (efforts.length > 0) return `${prefix || "已发现"} ${efforts.length} 档`;
  return "未自动发现档位";
}
async function probeModelCapabilities6(form) {
  if (!(form instanceof HTMLFormElement) || state.modelCapabilityProbeRunning) return;
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  const modelId = String(data.get("modelId") ?? "").trim();
  if (!modelId) return;
  const profile = gatewayProfileById5(state.editingGatewayProfileId) ?? currentGatewayProfile6();
  const dialogGeneration = state.modelConfigDialogGeneration;
  const endpointRevision = state.modelConfigEndpointRevision;
  const credentialRevision = state.modelConfigCredentialRevision;
  const reasoningEditRevision = state.modelConfigReasoningEditRevision;
  const saveTarget = configScope6(data.get("saveTarget"), "global") || "global";
  const gatewayDiscoveryToken = currentGatewayProbeResult7(form)?.discoveryToken || "";
  const request = beginScopedRequest("model-capabilities-probe", `${dialogGeneration}:${endpointRevision}:${credentialRevision}:${modelId}`);
  state.modelCapabilityProbeRunning = true;
  state.modelCapabilityProbeError = "";
  state.modelConfigReasoningCandidate = null;
  renderReasoningCapabilityStatus6();
  try {
    const result = await postJson("/api/model-capabilities/probe", {
      modelId,
      gatewayUrl: data.get("gatewayUrl"),
      gatewayProtocol: data.get("gatewayProtocol"),
      gatewayApiKey: data.get("gatewayApiKey"),
      credentialAction: gatewayCredentialAction7(data, profile ?? state.gatewayConfig),
      clientId: dashboardClientId(),
      saveTarget,
      ...configMutationMetadata6(saveTarget),
      gatewayDiscoveryToken,
      profileId: profile?.id || state.gatewayConfig?.activeProfileId || "",
      previousGatewayUrl: profile?.gatewayUrl || state.gatewayConfig?.gatewayUrl || "",
      previousGatewayProtocol: profile?.gatewayProtocol || state.gatewayConfig?.gatewayProtocol || "openai-chat"
    }, { signal: request.signal, timeoutMs: 25e3 });
    if (!isCurrentModelConfigRequest7(request, form, dialogGeneration, endpointRevision, credentialRevision)) return;
    const currentModelInput = (
      /** @type {HTMLInputElement | null} */
      form.querySelector("input[name='modelId']")
    );
    if (String(currentModelInput?.value ?? "").trim() !== modelId) return;
    if (!result.ok) throw new Error(result.error ?? "档位检测失败");
    state.modelCapabilityDiscoveryToken = String(result.discoveryToken ?? "");
    const raw = result.model && typeof result.model === "object" ? { ...result.model, id: result.model.id || modelId } : result.capability && typeof result.capability === "object" ? { ...result.capability, id: result.capability.id || modelId } : { ...result, id: result.modelId || modelId };
    const candidate = reasoningCapabilityCandidate7(raw);
    if (candidate.reasoningDiscovery.source === "unknown") {
      candidate.reasoningDiscovery = {
        ...candidate.reasoningDiscovery,
        source: "active-probe",
        confidence: "probed"
      };
    }
    if (state.modelConfigReasoningEditRevision !== reasoningEditRevision) {
      state.modelConfigReasoningCandidate = candidate;
      renderReasoningCapabilityStatus6();
    } else {
      applyReasoningCapabilityCandidate7(form, candidate);
    }
  } catch (error) {
    if (!isAbortError(error) && isCurrentModelConfigRequest7(request, form, dialogGeneration, endpointRevision, credentialRevision)) {
      state.modelCapabilityProbeError = error instanceof Error ? error.message : "档位检测失败";
    }
  } finally {
    const current = isCurrentModelConfigRequest7(request, form, dialogGeneration, endpointRevision, credentialRevision);
    if (current) state.modelCapabilityProbeRunning = false;
    finishScopedRequest(request);
    if (current) renderReasoningCapabilityStatus6();
  }
}
function setFormControlsSaving6(form, saving, pendingLabel) {
  for (const control of form.querySelectorAll("input, select, textarea, button")) {
    if (saving) {
      control.dataset.saveDisabledBefore = control.disabled ? "true" : "false";
      control.disabled = true;
    } else if (control.dataset.saveDisabledBefore !== void 0) {
      control.disabled = control.dataset.saveDisabledBefore === "true";
      delete control.dataset.saveDisabledBefore;
    }
  }
  const submit = form.querySelector("button[type='submit']");
  if (submit) {
    if (saving) {
      submit.dataset.saveLabelBefore = submit.textContent ?? "";
      submit.textContent = pendingLabel;
    } else if (submit.dataset.saveLabelBefore !== void 0) {
      submit.textContent = submit.dataset.saveLabelBefore;
      delete submit.dataset.saveLabelBefore;
    }
  }
  if (saving) form.setAttribute("aria-busy", "true");
  else form.removeAttribute("aria-busy");
}
function setModelConfigFormSaving7(form, saving) {
  setFormControlsSaving6(form, saving, "保存中");
  const backdrop = els.modelConfigPanel?.querySelector(".model-config-backdrop");
  if (backdrop) backdrop.disabled = saving;
}
function renderModelConfigFailure7(form, message) {
  const feedback = form.querySelector(".model-config-feedback");
  if (!feedback) return;
  feedback.classList.remove("hidden");
  feedback.textContent = message;
}
function clearModelConfigFailure7(form) {
  const feedback = form.querySelector(".model-config-feedback");
  if (!feedback) return;
  feedback.classList.add("hidden");
  feedback.textContent = "";
}
function manualAgentModelIds7(form) {
  const ids = [];
  const seen = /* @__PURE__ */ new Set();
  for (const pickerElement of form.querySelectorAll("[data-agent-model-picker]")) {
    const picker = (
      /** @type {HTMLElement} */
      pickerElement
    );
    if (picker.dataset.manualActive !== "true") continue;
    const input = (
      /** @type {HTMLInputElement | null} */
      picker.querySelector(".agent-model-manual-input")
    );
    const id = String(input?.value ?? "").trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

// src/dashboard/public/app-ui7.ts
function handleModelContextKeydown(event) {
  const input = eventTargetOf(event);
  if (!(input instanceof HTMLInputElement) || input.dataset.action !== "save-model-context" || event.key !== "Enter") return;
  event.preventDefault();
  input.blur();
}
async function commitModelContextInput(input) {
  if (input.dataset.action !== "save-model-context" || input.dataset.saving === "true") return;
  const nextValue = input.value.trim();
  const savedValue = String(input.dataset.savedValue ?? "");
  if (nextValue === savedValue.trim()) return;
  if (nextValue && !/^[0-9]+$/.test(nextValue)) {
    state.settingsFeedback = { tone: "error", message: "上下文请填写正整数，例如 400000" };
    renderSettingsFeedbackInPlace6();
    return;
  }
  const profileId = input.dataset.profileId || "";
  const modelId = input.dataset.modelId || "";
  const scope = input.dataset.saveTarget === "global" || input.dataset.saveTarget === "project" ? input.dataset.saveTarget : configScope6(state.modelDefaultScope, "project");
  input.dataset.saving = "true";
  input.disabled = true;
  try {
    const result = await postJson("/api/model-context", {
      providerId: profileId,
      profileId,
      modelId,
      contextTokens: nextValue,
      saveTarget: scope,
      sessionId: state.currentSessionId || void 0,
      ...configMutationMetadata6(scope)
    });
    if (!result.ok) {
      updateConfigRevisions({ ...result, scope });
      throw Object.assign(new Error(isConfigRevisionConflict8(result) ? configRevisionConflictMessage8() : result.error ?? "保存上下文失败"), {
        configConflict: isConfigRevisionConflict8(result)
      });
    }
    const savedScope = configScope6(result.scope ?? scope, scope);
    updateConfigRevisions({ ...result, scope: savedScope });
    if (Array.isArray(result.models)) state.models = normalizeModels(result.models);
    if (Array.isArray(result.gatewayProfiles)) state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    else rememberModelContext(profileId, modelId, positiveContextTokens(result.contextTokens));
    const savedTokens = positiveContextTokens(result.contextTokens);
    const appliesNextTurn = result.contextApplies === "next-turn";
    const savedLabel = savedTokens ? `已保存 ${modelId} 的上下文上限 ${savedTokens}` : `已取消 ${modelId} 的单独上下文上限`;
    state.settingsFeedback = {
      tone: "success",
      message: appliesNextTurn ? `${savedLabel}，当前这轮不变，下一轮生效` : savedLabel
    };
    updateSessionStatus(result.sessionStatus);
    renderSettingsView3();
  } catch (error) {
    if (isPlainObject(error) && error.configConflict) await refreshConfigRevisionsAfterConflict8();
    if (input.isConnected) {
      input.value = savedValue;
      input.disabled = state.settingsRefreshing || state.settingsSaving;
    }
    state.settingsFeedback = { tone: "error", message: error instanceof Error ? error.message : "保存上下文失败" };
    renderSettingsFeedbackInPlace6();
  } finally {
    delete input.dataset.saving;
  }
}
function rememberModelContext(profileId, modelId, tokens) {
  for (const profile of state.gatewayProfiles ?? []) {
    if (profile.id !== profileId) continue;
    for (const model of profile.models ?? []) {
      if (model.id === modelId) model.contextTokens = tokens;
    }
  }
  for (const model of state.models ?? []) {
    const source = modelSourceOf(model);
    const sourceId = typeof source === "string" ? source : source?.profileId || source?.id || "";
    if (model.id === modelId && (!sourceId || sourceId === profileId)) model.contextTokens = tokens;
  }
}
async function importModelSource(input) {
  const scope = input.saveTarget === "project" ? "project" : "global";
  state.settingsRefreshing = true;
  renderSettingsView3();
  try {
    const result = await postJson("/api/sources/import", {
      ...input,
      saveTarget: scope,
      ...configMutationMetadata6(scope)
    });
    if (!result.ok) throw new Error(result.error || "读取模型失败");
    updateConfigRevisions({ ...result, scope });
    state.models = normalizeModels(result.models);
    mergeGatewayConfig8(result.gatewayConfig);
    state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    state.agentModelTiers = normalizeAgentModelTiers(result.agentModelTiers);
    state.visionAgent = normalizeVisionAgent(result.visionAgent);
    if (Array.isArray(result.officialSources)) state.officialSources = result.officialSources;
    updateSessionStatus(result.sessionStatus);
    showNotice2("模型来源已保存", `已读取 ${Number(result.modelCount ?? 0) || (result.gatewayProfiles?.length ?? 0)} 个模型`);
  } catch (error) {
    state.settingsFeedback = { tone: "error", message: errorMessageOf(error) || "读取模型失败" };
  } finally {
    state.settingsRefreshing = false;
    renderSettingsView3();
    renderComposerStatus3();
  }
}
async function saveModelConfig3(event) {
  event.preventDefault();
  if (state.modelConfigSaving) {
    return;
  }
  const form = eventTargetOf(event).closest("form");
  if (!(form instanceof HTMLFormElement)) {
    return;
  }
  const data = new FormData(form);
  const editingProfile = gatewayProfileById5(state.editingGatewayProfileId);
  const profile = editingProfile ?? currentGatewayProfile6();
  const credentialAction = gatewayCredentialAction7(data, profile ?? state.gatewayConfig);
  const scope = configScope6(data.get("saveTarget"), "global") || "global";
  const discoveryToken = state.modelCapabilityDiscoveryToken || currentGatewayProbeResult7(form)?.discoveryToken || "";
  const payload = {
    saveTarget: scope,
    ...configMutationMetadata6(scope),
    profileId: editingProfile?.id || "",
    providerId: editingProfile?.id || "",
    clientId: dashboardClientId(),
    routeName: data.get("routeName"),
    gatewayUrl: data.get("gatewayUrl"),
    gatewayProtocol: data.get("gatewayProtocol"),
    gatewayApiKey: data.get("gatewayApiKey"),
    credentialAction,
    gatewayHealthUrl: data.get("gatewayHealthUrl"),
    previousModelId: state.editingModelId,
    previousGatewayUrl: state.gatewayConfig?.gatewayUrl,
    previousGatewayProtocol: state.gatewayConfig?.gatewayProtocol || "openai-chat",
    modelId: data.get("modelId"),
    label: data.get("label"),
    contextTokens: data.get("contextTokens"),
    agentCheapModel: data.get("agentCheapModel"),
    agentDefaultModel: data.get("agentDefaultModel"),
    agentStrongModel: data.get("agentStrongModel"),
    visionAgentModel: data.get("visionAgentModel"),
    gatewayDiscoveryToken: discoveryToken,
    manualAgentModelIds: manualAgentModelIds7(form),
    modalities: data.get("vision") || inferModelSupportsImages(data.get("modelId")) ? ["text", "image"] : ["text"],
    thinking: data.get("thinking") === "on",
    reasoningEfforts: data.getAll("reasoningEfforts").map(String),
    defaultReasoningEffort: data.get("defaultReasoningEffort") || null,
    switchToModel: data.get("switchToModel") === "on",
    applyAgentDefaults: data.get("applyAgentDefaults") === "on",
    sessionId: state.currentSessionId
  };
  if (profile) {
    payload.previousGatewayUrl = profile.gatewayUrl || payload.previousGatewayUrl;
    payload.previousGatewayProtocol = profile.gatewayProtocol || payload.previousGatewayProtocol;
  }
  state.modelConfigSaving = true;
  clearModelConfigFailure7(form);
  setModelConfigFormSaving7(form, true);
  try {
    const result = state.modelConfigIntent === "add-source" || state.modelConfigIntent === "edit-profile" ? await postJson("/api/sources/import", {
      kind: state.modelConfigIntent === "edit-profile" ? "refresh" : "custom",
      saveTarget: scope,
      ...configMutationMetadata6(scope),
      providerId: payload.providerId,
      profileId: payload.profileId,
      routeName: payload.routeName,
      displayName: payload.routeName,
      gatewayUrl: payload.gatewayUrl,
      gatewayProtocol: payload.gatewayProtocol,
      gatewayApiKey: payload.gatewayApiKey,
      activateFirst: payload.switchToModel,
      agentCheapModel: payload.agentCheapModel,
      agentDefaultModel: payload.agentDefaultModel,
      agentStrongModel: payload.agentStrongModel,
      visionAgentModel: payload.visionAgentModel
    }) : await postJson("/api/model-config", payload);
    if (!result.ok) {
      updateConfigRevisions({ ...result, scope });
      throw Object.assign(new Error(isConfigRevisionConflict8(result) ? configRevisionConflictMessage8() : result.error ?? "保存模型配置失败"), {
        configConflict: isConfigRevisionConflict8(result)
      });
    }
    updateConfigRevisions({ ...result, scope });
    state.models = normalizeModels(result.models);
    mergeGatewayConfig8(result.gatewayConfig);
    state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    state.agentModelTiers = normalizeAgentModelTiers(result.agentModelTiers);
    state.visionAgent = normalizeVisionAgent(result.visionAgent);
    updateSessionStatus(result.sessionStatus);
    if (!state.currentSessionId) rememberNewTaskModelState();
    state.modelConfigSaving = false;
    hideModelConfigPanel();
    hideModelPanel();
    renderSettingsView3();
    renderComposerStatus3();
    if (payload.switchToModel) {
      const defaultModelId = String(result.modelId ?? payload.modelId ?? "").trim();
      showNotice2("模型配置已保存", `${modelSaveTargetLabel8(payload.saveTarget)}，默认模型已设为 ${modelDisplayName8(defaultModelId, String(payload.label || payload.modelId || ""))}`);
    } else {
      showNotice2("模型配置已保存", `${modelSaveTargetLabel8(payload.saveTarget)}已更新`);
    }
  } catch (error) {
    if (isPlainObject(error) && error.configConflict) await refreshConfigRevisionsAfterConflict8();
    state.modelConfigSaving = false;
    setModelConfigFormSaving7(form, false);
    const message = error instanceof Error ? error.message : "保存模型配置失败";
    renderModelConfigFailure7(form, message);
    announceStatus(message);
    renderComposerStatus3();
  }
}
async function saveDefaultModelSelection6(modelId, providerId, scope) {
  if (!modelId || !providerId || state.modelSwitching || state.settingsRefreshing) return;
  const model = gatewayProfileById5(providerId)?.models?.find((candidate) => candidate.id === modelId) ?? currentModelInfo5(modelId) ?? null;
  const reasoningEffort = normalizedReasoningEffort7(model?.defaultReasoningEffort) || null;
  state.modelSwitching = true;
  state.settingsFeedback = null;
  renderSettingsView3();
  try {
    const result = await postJson("/api/default-model", {
      scope,
      providerId,
      modelId,
      reasoningEffort,
      expectedRevision: state.configRevisions[scope] || void 0
    });
    if (!result.ok) {
      updateConfigRevisions({ ...result, scope });
      throw Object.assign(new Error(isConfigRevisionConflict8(result) ? configRevisionConflictMessage8() : result.error ?? "保存默认模型失败"), {
        configConflict: isConfigRevisionConflict8(result)
      });
    }
    updateConfigRevisions({ ...result, scope });
    if (Array.isArray(result.models)) state.models = normalizeModels(result.models);
    if (result.gatewayConfig) mergeGatewayConfig8(result.gatewayConfig);
    if (Array.isArray(result.gatewayProfiles)) state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    state.settingsFeedback = { tone: "success", message: scope === "global" ? "全局默认模型已保存" : "当前项目默认模型已保存" };
    announceStatus(state.settingsFeedback.message);
  } catch (error) {
    if (isPlainObject(error) && error.configConflict) await refreshConfigRevisionsAfterConflict8();
    state.settingsFeedback = { tone: "error", message: error instanceof Error ? error.message : "保存默认模型失败" };
    announceStatus(state.settingsFeedback.message);
  } finally {
    state.modelSwitching = false;
    renderSettingsView3();
  }
}
async function switchModel6(modelId, options = {}) {
  if (!modelId || state.modelSwitching) {
    return;
  }
  const requestSessionId = state.currentSessionId;
  const requestClientId = requestSessionId ? void 0 : dashboardClientId();
  state.modelSwitching = true;
  renderComposerStatus3();
  renderModelPanel5();
  renderSettingsView3();
  try {
    const providerId = options.profileId || currentGatewayProfile6()?.id || "";
    const reasoningEffort = options.reasoningEffort ?? null;
    const result = await postJson("/api/model", {
      modelId,
      profileId: providerId || void 0,
      providerId: providerId || void 0,
      reasoningEffort,
      sessionId: requestSessionId,
      clientId: requestClientId,
      applyAgentDefaults: false
    });
    if (!result.ok) {
      throw new Error(result.error ?? "切换模型失败");
    }
    if (state.currentSessionId !== requestSessionId) return;
    state.models = normalizeModels(result.models);
    mergeGatewayConfig8(result.gatewayConfig);
    state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    state.agentModelTiers = normalizeAgentModelTiers(result.agentModelTiers);
    state.visionAgent = normalizeVisionAgent(result.visionAgent);
    updateSessionStatus({
      ...result.sessionStatus,
      providerId: result.sessionStatus?.providerId ?? providerId,
      selectionResolved: result.sessionStatus?.selectionResolved ?? true,
      selectionIssue: result.sessionStatus?.selectionIssue ?? null
    });
    if (!state.currentSessionId) rememberNewTaskModelState();
    if (options.keepPanelOpen) renderModelPanel5();
    else hideModelPanel();
    announceStatus(`模型已切换为 ${modelDisplayName8(modelId)}`);
  } catch (error) {
    if (state.currentSessionId === requestSessionId) {
      showError(errorMessageOf(error) || "切换模型失败");
    }
  } finally {
    state.modelSwitching = false;
    renderComposerStatus3();
    renderModelPanel5();
    renderSettingsView3();
    updateSendButton();
  }
}
async function handleReasoningEffortChange3(event) {
  const select = eventTargetOf(event).closest("#reasoning-effort-select");
  if (!select || select.disabled) return;
  await switchReasoningEffort8(select.value);
}
async function switchReasoningEffort8(reasoningEffort) {
  if (state.reasoningEffortSwitching || state.running || state.modelSwitching) {
    return;
  }
  const selection = currentModelSelection5();
  if (selection.resolved === false || !selection.profile || !selection.model) {
    showError("请先重新选择模型来源和模型");
    return;
  }
  const requestSessionId = state.currentSessionId;
  const requestClientId = requestSessionId ? void 0 : dashboardClientId();
  state.reasoningEffortSwitching = true;
  renderComposerStatus3();
  try {
    const normalized = normalizedReasoningEffort7(reasoningEffort);
    const result = await postJson("/api/reasoning-effort", {
      providerId: selection.profile.id,
      modelId: selection.model.id,
      reasoningEffort: normalized || null,
      sessionId: requestSessionId,
      clientId: requestClientId
    });
    if (!result.ok) {
      throw new Error(result.error ?? "调整思考强度失败");
    }
    if (state.currentSessionId !== requestSessionId) return;
    if (Array.isArray(result.models)) state.models = normalizeModels(result.models);
    if (result.gatewayConfig) mergeGatewayConfig8(result.gatewayConfig);
    if (Array.isArray(result.gatewayProfiles)) state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    updateSessionStatus(result.sessionStatus ?? { reasoningEffort: normalized || null });
    if (!state.currentSessionId) rememberNewTaskModelState();
    announceStatus(`思考强度已设为 ${normalized ? reasoningEffortLabel8(normalized) : "默认"}`);
  } catch (error) {
    if (state.currentSessionId === requestSessionId) {
      showError(errorMessageOf(error) || "调整思考强度失败");
    }
  } finally {
    state.reasoningEffortSwitching = false;
    renderComposerStatus3();
    renderSettingsView3();
  }
}
async function deleteGatewayProfile6(profileId) {
  if (!profileId || state.deletingGatewayProfileId || state.modelSwitching) {
    return;
  }
  if (state.deleteConfirmGatewayProfileId !== profileId) {
    state.deleteConfirmGatewayProfileId = profileId;
    renderSettingsView3();
    return;
  }
  state.deletingGatewayProfileId = profileId;
  renderSettingsView3();
  const requestSessionId = state.currentSessionId;
  const profile = gatewayProfileById5(profileId);
  const scope = configScope6(profile?.saveTarget) || "project";
  try {
    const result = await deleteJson(`/api/gateway-profile/${encodeURIComponent(profileId)}`, {
      sessionId: requestSessionId,
      providerId: profileId,
      saveTarget: scope,
      ...configMutationMetadata6(scope)
    });
    if (state.currentSessionId !== requestSessionId) return;
    if (!result.ok) {
      updateConfigRevisions({ ...result, scope });
      throw Object.assign(new Error(isConfigRevisionConflict8(result) ? configRevisionConflictMessage8() : result.error ?? "删除网关失败"), {
        configConflict: isConfigRevisionConflict8(result)
      });
    }
    updateConfigRevisions({ ...result, scope });
    state.models = normalizeModels(result.models);
    mergeGatewayConfig8(result.gatewayConfig);
    state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    state.agentModelTiers = normalizeAgentModelTiers(result.agentModelTiers);
    state.visionAgent = normalizeVisionAgent(result.visionAgent);
    updateSessionStatus(result.sessionStatus);
    state.deleteConfirmGatewayProfileId = "";
    renderSettingsView3();
    showNotice2(result.clearedGateway ? "当前网关已删除" : "网关档案已删除");
  } catch (error) {
    if (state.currentSessionId !== requestSessionId) return;
    if (isPlainObject(error) && error.configConflict) {
      await refreshConfigRevisionsAfterConflict8();
      state.settingsFeedback = { tone: "error", message: errorMessageOf(error) };
    }
    showError(error instanceof Error ? error.message : "删除网关失败");
  } finally {
    state.deletingGatewayProfileId = "";
    renderSettingsView3();
    renderComposerStatus3();
  }
}
async function deleteModel6(modelId, options = {}) {
  const providerId = options.profileId || currentGatewayProfile6()?.id || "";
  const modelKey = providerModelKey6(providerId, modelId);
  if (!modelId || !providerId || state.deletingModelKey || state.modelSwitching) {
    return;
  }
  if (state.deleteConfirmModelKey !== modelKey) {
    state.deleteConfirmModelKey = modelKey;
    renderSettingsView3();
    return;
  }
  state.deletingModelKey = modelKey;
  renderSettingsView3();
  renderComposerStatus3();
  const requestSessionId = state.currentSessionId;
  const scope = configScope6(options.saveTarget || currentGatewayProfile6()?.saveTarget) || "project";
  try {
    const result = await deleteJson(`/api/model-config/${encodeURIComponent(modelId)}`, {
      sessionId: requestSessionId,
      profileId: providerId,
      providerId,
      saveTarget: scope,
      ...configMutationMetadata6(scope)
    });
    if (state.currentSessionId !== requestSessionId) return;
    if (!result.ok) {
      updateConfigRevisions({ ...result, scope });
      throw Object.assign(new Error(isConfigRevisionConflict8(result) ? configRevisionConflictMessage8() : result.error ?? "删除模型失败"), {
        configConflict: isConfigRevisionConflict8(result)
      });
    }
    updateConfigRevisions({ ...result, scope });
    state.models = normalizeModels(result.models);
    mergeGatewayConfig8(result.gatewayConfig);
    state.gatewayProfiles = normalizeGatewayProfiles(result.gatewayProfiles);
    state.agentModelTiers = normalizeAgentModelTiers(result.agentModelTiers);
    state.visionAgent = normalizeVisionAgent(result.visionAgent);
    state.deleteConfirmModelKey = "";
    updateSessionStatus(result.sessionStatus);
    renderSettingsView3();
    showNotice2(result.clearedGateway ? "当前网关配置已清空" : "模型配置已删除");
  } catch (error) {
    if (state.currentSessionId !== requestSessionId) return;
    if (isPlainObject(error) && error.configConflict) {
      await refreshConfigRevisionsAfterConflict8();
      state.settingsFeedback = { tone: "error", message: errorMessageOf(error) };
    }
    showError(errorMessageOf(error) || "删除模型失败");
  } finally {
    state.deletingModelKey = "";
    renderSettingsView3();
    renderComposerStatus3();
  }
}
function updateConfigRevisions(payload) {
  const record = isPlainObject(payload) ? payload : {};
  const settings = isPlainObject(record.settings) ? record.settings : {};
  const configV2 = isPlainObject(record.configV2) ? record.configV2 : {};
  const modelSettings = isPlainObject(record.modelSettings) ? record.modelSettings : {};
  const configuration = isPlainObject(record.configuration) ? record.configuration : {};
  const containers = [
    record.configRevisions,
    record.settingsRevisions,
    record.revisions,
    settings.configRevisions,
    payload?.configV2?.revisions,
    configV2.revisions,
    modelSettings.revisions,
    configuration.revisions,
    record.settingsDocuments
  ];
  for (const scope of ["global", "project", "credentials"]) {
    for (const container of containers) {
      const containerRecord = isPlainObject(container) ? container : null;
      const entry = containerRecord?.[scope];
      const revision = typeof entry === "string" ? entry : isPlainObject(entry) ? String(entry.revision ?? "").trim() : "";
      if (revision) {
        state.configRevisions[scope] = revision;
        break;
      }
    }
  }
  const pathsValue = configV2.paths ?? modelSettings.paths;
  const paths = isPlainObject(pathsValue) ? pathsValue : null;
  if (paths) {
    state.configPaths.global = String(paths.global ?? state.configPaths.global);
    state.configPaths.project = String(paths.project ?? state.configPaths.project);
  }
  const defaultSelections = isPlainObject(configV2.defaultSelections) ? configV2.defaultSelections : null;
  if (defaultSelections) {
    state.modelDefaultSelections = {
      global: normalizeScopedDefaultSelection8(defaultSelections.global),
      project: normalizeScopedDefaultSelection8(defaultSelections.project)
    };
  }
  const mutationScope = configScope6(record.scope ?? record.saveTarget, "");
  const mutationRevision = String(record.revision ?? record.currentRevision ?? "").trim();
  if ((mutationScope === "global" || mutationScope === "project") && mutationRevision) {
    state.configRevisions[mutationScope] = mutationRevision;
  }
}
function normalizeScopedDefaultSelection8(value) {
  const record = isPlainObject(value) ? value : {};
  const provider = String(record.provider ?? "").trim();
  const model = String(record.model ?? "").trim();
  if (!provider || !model) return null;
  const reasoningEffort = normalizedReasoningEffort7(record.reasoningEffort);
  return { provider, model, ...reasoningEffort ? { reasoningEffort } : {} };
}
function configScope6(value, fallback = "project") {
  return value === "global" ? "global" : value === "project" ? "project" : fallback;
}
function configMutationMetadata6(scope) {
  return {
    scope,
    expectedRevision: state.configRevisions[scope] || void 0,
    expectedCredentialsRevision: state.configRevisions.credentials || void 0
  };
}
function isConfigRevisionConflict8(result) {
  return result?.code === "CONFIG_REVISION_CONFLICT";
}
function configRevisionConflictMessage8() {
  return "配置已在另一个窗口更新。当前草稿已保留，再次保存会基于最新版本应用这份草稿。";
}
async function refreshConfigRevisionsAfterConflict8() {
  const result = await getJson(statusUrl()).catch(() => null);
  if (result?.ok) updateConfigRevisions(result);
}
function normalizeGatewayConfig(value) {
  const record = isPlainObject(value) ? value : {};
  const transport = isPlainObject(record.transport) ? record.transport : {};
  const sources = isPlainObject(record.sources) ? record.sources : {};
  return {
    gatewayUrl: String(record.gatewayUrl ?? transport.baseURL ?? ""),
    gatewayHealthUrl: String(record.gatewayHealthUrl ?? transport.healthURL ?? ""),
    gatewayProtocol: String(record.gatewayProtocol ?? transport.protocol ?? "openai-chat"),
    apiKeyConfigured: record.apiKeyConfigured === true,
    activeProfileId: String(record.activeProfileId ?? record.providerId ?? ""),
    globalSettingsPath: String(record.globalSettingsPath ?? ""),
    projectSettingsPath: String(record.projectSettingsPath ?? ""),
    globalConfigPath: String(record.globalConfigPath ?? ""),
    projectConfigPath: String(record.projectConfigPath ?? ""),
    sources: {
      gatewayUrl: normalizeConfigSource8(sources.gatewayUrl),
      gatewayHealthUrl: normalizeConfigSource8(sources.gatewayHealthUrl),
      gatewayProtocol: normalizeConfigSource8(sources.gatewayProtocol),
      apiKey: normalizeConfigSource8(sources.apiKey)
    }
  };
}
function normalizeDashboardSettings3(value) {
  const record = isPlainObject(value) ? value : {};
  const transcript = isPlainObject(record.transcript) ? record.transcript : {};
  const network = isPlainObject(record.network) ? record.network : {};
  const agents = isPlainObject(record.agents) ? record.agents : {};
  const reliability = isPlainObject(record.reliability) ? record.reliability : {};
  const managed = isPlainObject(record.managed) ? record.managed : {};
  return {
    transcript: {
      enabled: transcript.enabled !== false,
      retentionDays: transcript.retentionDays === null || transcript.retentionDays === void 0 ? null : Number.isInteger(Number(transcript.retentionDays)) ? Number(transcript.retentionDays) : null,
      encryption: transcript.encryption === "off" || transcript.encryption === "optional" || transcript.encryption === "required" ? transcript.encryption : "off",
      encryptionKeyConfigured: transcript.encryptionKeyConfigured === true
    },
    network: {
      mode: network.mode === "offline" || network.mode === "lab-only" || network.mode === "approved-web" || network.mode === "open-dev" ? network.mode : "approved-web",
      allowedModes: Array.isArray(network.allowedModes) ? network.allowedModes.map(String).filter((mode) => mode === "offline" || mode === "lab-only" || mode === "approved-web" || mode === "open-dev") : ["offline", "lab-only", "approved-web", "open-dev"],
      allowedHosts: Array.isArray(network.allowedHosts) ? network.allowedHosts.map(String) : [],
      managedAllowedHosts: Array.isArray(network.managedAllowedHosts) ? network.managedAllowedHosts.map(String) : []
    },
    agents: {
      maxParallelReadonlyAgentRuns: Math.min(8, Math.max(1, Number(agents.maxParallelReadonlyAgentRuns) || 3)),
      backgroundWakeupEnabled: agents.backgroundWakeupEnabled !== false,
      backgroundByDefault: agents.backgroundByDefault === true,
      reviewGateEnabled: agents.reviewGateEnabled !== false,
      syncModelTiersOnSwitch: agents.syncModelTiersOnSwitch !== false,
      goalMaxAutoContinues: Math.min(100, Math.max(1, Number(agents.goalMaxAutoContinues) || 12))
    },
    reliability: {
      maxRetries: Math.min(5, Math.max(0, Number(reliability.maxRetries) || 0)),
      timeoutMs: Math.min(9e5, Math.max(1e3, Number(reliability.timeoutMs) || 9e5)),
      idleTimeoutMs: Math.min(3e5, Math.max(1e3, Number(reliability.idleTimeoutMs) || 3e5))
    },
    managed: {
      transcriptEnabled: managed.transcriptEnabled === true,
      transcriptRetentionDays: managed.transcriptRetentionDays === true,
      transcriptEncryption: managed.transcriptEncryption === true,
      networkMode: managed.networkMode === true,
      gatewayMaxRetries: managed.gatewayMaxRetries === true,
      gatewayTimeoutMs: managed.gatewayTimeoutMs === true,
      gatewayIdleTimeoutMs: managed.gatewayIdleTimeoutMs === true
    }
  };
}
function mergeGatewayConfig8(value) {
  if (!value || typeof value !== "object") {
    return;
  }
  state.gatewayConfig = normalizeGatewayConfig(value);
}
function normalizeGatewayProfiles(value) {
  return Array.isArray(value) ? value.map((profileValue) => {
    const profile = isPlainObject(profileValue) ? profileValue : {};
    const transport = isPlainObject(profile.transport) ? profile.transport : {};
    return {
      id: String(profile.id ?? profile.providerId ?? ""),
      connectionGroupId: String(profile.connectionGroupId ?? profile.id ?? profile.providerId ?? ""),
      activeCredentialProfileId: String(profile.activeCredentialProfileId ?? ""),
      credentialSelectionRequired: profile.credentialSelectionRequired === true,
      label: String(profile.label ?? profile.displayName ?? profile.id ?? profile.providerId ?? ""),
      gatewayUrl: String(profile.gatewayUrl ?? transport.baseURL ?? ""),
      gatewayHealthUrl: String(profile.gatewayHealthUrl ?? transport.healthURL ?? ""),
      gatewayProtocol: String(profile.gatewayProtocol ?? transport.protocol ?? "openai-chat"),
      apiKeyConfigured: profile.apiKeyConfigured === true || profile.credentialConfigured === true,
      modelAlias: String(profile.modelAlias ?? ""),
      modelCount: Number.isFinite(Number(profile.modelCount)) ? Number(profile.modelCount) : 0,
      ready: profile.ready !== false,
      ownerScope: String(profile.ownerScope ?? profile.scope ?? ""),
      editable: profile.editable !== false,
      saveTarget: configScope6(profile.saveTarget ?? profile.scope, ""),
      agentModelTiers: normalizeAgentModelTiers(profile.agentModelTiers),
      visionAgent: normalizeVisionAgent(profile.visionAgent),
      models: normalizeModels(profile.models).map((model) => ({
        ...model,
        source: typeof model.source === "object" && model.source?.profileId ? model.source : {
          id: String(profile.id ?? profile.providerId ?? ""),
          label: String(profile.label ?? profile.displayName ?? profile.id ?? profile.providerId ?? ""),
          profileId: String(profile.id ?? profile.providerId ?? ""),
          ownerScope: "",
          saveTarget: "",
          editable: true
        }
      })),
      current: profile.current === true
    };
  }).filter((profile) => profile.id) : [];
}
function normalizeConfigSource8(value) {
  const record = isPlainObject(value) ? value : {};
  return {
    type: String(record.type ?? "default"),
    label: String(record.label ?? record.type ?? "default")
  };
}
function positiveContextTokens(value) {
  if (value === void 0 || value === null || value === "") return null;
  const tokens = Number(value);
  return Number.isInteger(tokens) && tokens > 0 ? tokens : null;
}
function normalizeModels(models) {
  return Array.isArray(models) ? models.map((modelValue) => {
    const model = isPlainObject(modelValue) ? modelValue : {};
    const reasoning = isPlainObject(model.reasoning) ? model.reasoning : {};
    const sources = isPlainObject(model.sources) ? model.sources : {};
    const modalities = model.modalities ?? model.inputModalities;
    return {
      id: String(model.id ?? ""),
      label: String(model.label ?? model.displayName ?? model.id ?? ""),
      description: String(model.description ?? ""),
      thinking: model.thinking === true,
      modalities: Array.isArray(modalities) ? modalities.map(String) : ["text"],
      contextTokens: positiveContextTokens(model.contextTokens ?? model.contextWindow),
      reasoningEfforts: normalizeReasoningEfforts6(model.reasoningEfforts ?? reasoning.efforts),
      defaultReasoningEffort: normalizedReasoningEffort7(model.defaultReasoningEffort ?? reasoning.default),
      reasoningEffort: normalizedReasoningEffort7(model.reasoningEffort),
      agentModelTiers: normalizeAgentModelTiers(model.agentModelTiers),
      source: normalizeModelSource8(model.source),
      sources: {
        modelAlias: normalizeConfigSource8(sources.modelAlias),
        models: normalizeConfigSource8(sources.models)
      },
      current: model.current === true,
      default: model.default === true
    };
  }).filter((model) => model.id) : [];
}
function normalizeModelSource8(value) {
  if (typeof value === "string") {
    return { id: value, label: value, profileId: "", ownerScope: "", saveTarget: "", editable: true };
  }
  const record = isPlainObject(value) ? value : {};
  return {
    id: String(record.id ?? record.profileId ?? record.providerId ?? ""),
    label: String(record.label ?? record.name ?? record.displayName ?? record.id ?? record.providerId ?? ""),
    profileId: String(record.profileId ?? record.providerId ?? record.id ?? ""),
    ownerScope: String(record.ownerScope ?? record.scope ?? ""),
    saveTarget: configScope6(record.saveTarget ?? record.scope, ""),
    editable: record.editable !== false
  };
}
function normalizeReasoningEfforts6(value) {
  if (!Array.isArray(value)) return [];
  const seen = /* @__PURE__ */ new Set();
  return value.map((effort) => {
    if (typeof effort === "string") {
      return { id: effort, label: reasoningEffortFallbackLabel8(effort), description: "" };
    }
    const record = isPlainObject(effort) ? effort : {};
    const id = String(record.id ?? record.value ?? "").trim().toLowerCase();
    const label = String(record.label ?? record.name ?? "").trim();
    return {
      id,
      label: localizedReasoningEffortLabel8(id, label),
      description: String(record.description ?? "")
    };
  }).filter((effort) => {
    if (!effort.id) return false;
    const key = isDisabledReasoningEffort7(effort.id) ? "disabled" : effort.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function normalizedReasoningEffort7(value) {
  const effort = String(value ?? "").trim().toLowerCase();
  return effort === "default" ? "" : effort;
}
function isDisabledReasoningEffort7(value) {
  return ["none", "off"].includes(normalizedReasoningEffort7(value));
}
function configuredReasoningEffort5(value, efforts) {
  const requested = normalizedReasoningEffort7(value);
  if (!isDisabledReasoningEffort7(requested)) return requested;
  return normalizeReasoningEfforts6(efforts).find((effort) => isDisabledReasoningEffort7(effort.id))?.id ?? requested;
}
function reasoningEffortFallbackLabel8(effort) {
  const labels = {
    none: "关闭",
    off: "关闭",
    minimal: "最低",
    low: "低",
    medium: "中",
    high: "高",
    xhigh: "极高",
    max: "最高",
    ultra: "极致"
  };
  return labels[String(effort ?? "").toLowerCase()] || String(effort ?? "");
}
function localizedReasoningEffortLabel8(id, label) {
  const defaultEnglishLabels = {
    none: "off",
    off: "off",
    minimal: "minimal",
    low: "low",
    medium: "medium",
    high: "high",
    xhigh: "extra high",
    max: "max",
    ultra: "ultra"
  };
  const normalizedLabel = String(label ?? "").trim();
  if (!normalizedLabel || normalizedLabel.toLowerCase() === defaultEnglishLabels[id]) {
    return reasoningEffortFallbackLabel8(id);
  }
  return normalizedLabel;
}
function reasoningEffortCatalog6(configured = []) {
  const normalizedConfigured = normalizeReasoningEfforts6(configured);
  const disabledId = normalizedConfigured.find((effort) => isDisabledReasoningEffort7(effort.id))?.id ?? "off";
  const catalog = [disabledId, "low", "medium", "high", "xhigh", "max", "ultra"].map((id) => ({ id, label: reasoningEffortFallbackLabel8(id), description: "" }));
  for (const effort of normalizedConfigured) {
    const index = catalog.findIndex((item) => item.id === effort.id);
    if (index >= 0) catalog[index] = effort;
    else catalog.push(effort);
  }
  return catalog;
}
function reasoningEffortLabel8(value) {
  const id = normalizedReasoningEffort7(value);
  return normalizeReasoningEfforts6(currentModelInfo5(state.sessionStatus?.model)?.reasoningEfforts).find((effort) => effort.id === id)?.label || reasoningEffortFallbackLabel8(id);
}
function resolveAtomicModelSelection8(options = {}) {
  const profiles = Array.isArray(options.profiles) ? options.profiles : [];
  const providerId = String(options.providerId ?? "").trim();
  const modelId = String(options.modelId ?? "").trim();
  const authoritativeUnresolved = options.selectionResolved === false;
  if (!authoritativeUnresolved && providerId) {
    const profile = profiles.find((candidate) => candidate.id === providerId) ?? null;
    const model = Array.isArray(profile?.models) ? profile.models.find((candidate) => candidate.id === modelId) ?? null : null;
    if (profile && model) return { profile, model, resolved: true, issue: null };
  }
  if (!authoritativeUnresolved && !providerId && modelId) {
    const matches = profiles.flatMap((profile) => {
      const model = Array.isArray(profile.models) ? profile.models.find((candidate) => candidate.id === modelId) ?? null : null;
      return model ? [{ profile, model }] : [];
    });
    if (matches.length === 1) return { ...matches[0], resolved: true, issue: null };
  }
  return options.allowFallback === true ? fallbackSelection() : unresolvedSelection();
  function fallbackSelection() {
    const fallbackProviderId = String(options.fallbackProviderId ?? "").trim();
    const fallbackModelId = String(options.fallbackModelId ?? "").trim();
    const profile = profiles.find((candidate) => candidate.id === fallbackProviderId) ?? profiles.find((candidate) => candidate.current === true) ?? (profiles.length === 1 ? profiles[0] : null);
    if (!profile || !Array.isArray(profile.models)) return unresolvedSelection();
    const model = profile.models.find((candidate) => candidate.id === fallbackModelId) ?? profile.models.find((candidate) => candidate.id === profile.modelAlias) ?? profile.models.find((candidate) => candidate.current === true) ?? profile.models[0] ?? null;
    return model ? { profile, model, resolved: true, issue: null } : unresolvedSelection();
  }
  function unresolvedSelection() {
    return {
      profile: null,
      model: null,
      resolved: false,
      issue: typeof options.selectionIssue === "string" ? options.selectionIssue : authoritativeUnresolved ? "unresolved" : "model-not-uniquely-resolved"
    };
  }
}
function currentModelSelection5() {
  const status = state.sessionStatus ?? emptySessionStatus;
  const fallback = state.newTaskModelState;
  return resolveAtomicModelSelection8({
    profiles: state.gatewayProfiles,
    providerId: status.providerId ?? status.provider ?? status.profileId ?? status.gatewayProfileId,
    modelId: status.model,
    fallbackProviderId: fallback?.gatewayConfig?.activeProfileId ?? state.gatewayConfig?.activeProfileId,
    fallbackModelId: fallback?.sessionStatus?.model ?? state.gatewayConfig?.modelAlias,
    allowFallback: !state.currentSessionId,
    selectionResolved: status.selectionResolved,
    selectionIssue: status.selectionIssue
  });
}
function currentSessionNeedsModelSelection() {
  return Boolean(state.currentSessionId) && currentModelSelection5().resolved === false;
}
function currentGatewayProfile6() {
  return currentModelSelection5().profile;
}
function gatewayProfileById5(profileId) {
  const id = String(profileId ?? "").trim();
  return id ? (state.gatewayProfiles ?? []).find((profile) => profile.id === id) ?? null : null;
}
function settingsInspectedGatewayProfile6() {
  const profiles = state.gatewayProfiles ?? [];
  return gatewayProfileById5(state.settingsProviderId) ?? gatewayProfileById5(state.gatewayConfig?.activeProfileId) ?? profiles.find((profile) => profile.current) ?? profiles[0] ?? null;
}
function modelSourceLabel5(model) {
  const source = typeof model === "object" && model && typeof model.source === "object" ? model.source : null;
  const explicit = String(source?.label ?? "").trim();
  if (explicit) return explicit;
  const profile = currentGatewayProfile6();
  if (profile?.label) return profile.label;
  const gatewayUrl = String(state.gatewayConfig?.gatewayUrl ?? "");
  try {
    return new URL(gatewayUrl).hostname || "未配置来源";
  } catch {
    return gatewayUrl || "未配置来源";
  }
}
function markCurrentModel(models, currentModel) {
  const current = String(currentModel ?? "");
  return normalizeModels(models).map((model) => ({
    ...model,
    current: model.id === current
  }));
}
function currentModelInfo5(modelId) {
  const id = String(modelId ?? "").trim();
  if (!id) return null;
  const selected = currentModelSelection5();
  if (selected.model?.id === id) return selected.model;
  const matches = (state.gatewayProfiles ?? []).flatMap((profile) => {
    const model = Array.isArray(profile.models) ? profile.models.find((candidate) => candidate.id === id) ?? null : null;
    return model ? [model] : [];
  });
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) return null;
  return (state.models ?? []).find((model) => model.id === id) ?? null;
}
function modelDisplayName8(modelId, fallback = "") {
  const id = String(modelId ?? "").trim();
  const fallbackLabel = String(fallback ?? "").trim();
  const model = currentModelInfo5(id);
  return model?.label || fallbackLabel || id || "当前模型";
}
function normalizeAgentRouting(value) {
  const record = isPlainObject(value) ? value : {};
  const route = (item) => {
    if (!isPlainObject(item)) return null;
    const provider = String(item.provider ?? "").trim();
    const model = String(item.model ?? "").trim();
    return provider && model ? { provider, model } : null;
  };
  return {
    cheap: route(record.cheap),
    default: route(record.default),
    strong: route(record.strong),
    vision: route(record.vision)
  };
}
function normalizeAgentModelTiers(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return Object.fromEntries(Object.entries(value).map(([tier, model]) => [String(tier ?? "").trim(), String(model ?? "").trim()]).filter(([tier, model]) => tier && model));
}
function normalizeVisionAgent(value) {
  if (!isPlainObject(value)) {
    return { enabled: true, model: "", autoUseWhenMainModelTextOnly: true };
  }
  return {
    enabled: value.enabled !== false,
    model: String(value.model ?? "").trim(),
    autoUseWhenMainModelTextOnly: value.autoUseWhenMainModelTextOnly !== false
  };
}
function firstVisionModelId6() {
  return (state.models ?? []).find((model) => Array.isArray(model.modalities) && model.modalities.includes("image"))?.id ?? "";
}
function hasAgentModelTiers8(model) {
  return Object.keys(normalizeAgentModelTiers(model?.agentModelTiers)).length > 0;
}
function agentModelTiersSummary8(value) {
  const tiers = normalizeAgentModelTiers(value);
  const ordered = ["cheap", "default", "strong"].filter((tier) => tiers[tier]).map((tier) => `${tier}: ${tiers[tier]}`);
  return ordered.join(" · ");
}
function gatewaySummary8() {
  const gateway = state.gatewayConfig;
  const url = gateway?.gatewayUrl || "未配置网关";
  const key = gateway?.apiKeyConfigured ? `Key ${sourceBadge8(gateway.sources?.apiKey)}` : "未配置 Key";
  const source = sourceBadge8(gateway?.sources?.gatewayUrl || gateway?.sources?.gatewayProtocol);
  return `${url} · ${key} · ${source}`;
}
function modelSaveTargetLabel8(target) {
  return String(target) === "global" ? "全局默认" : "当前项目默认";
}
function gatewaySourceNote6(gateway) {
  const urlSource = sourceLabel6(gateway?.sources?.gatewayUrl);
  const protocolSource = sourceLabel6(gateway?.sources?.gatewayProtocol);
  const keySource = gateway?.apiKeyConfigured ? sourceLabel6(gateway.sources?.apiKey) : "未配置";
  return `当前生效：网关来自${urlSource}，协议来自${protocolSource}，API Key 来自${keySource}。`;
}
function environmentGatewayDefaultNote6(gateway) {
  const sources = gateway?.sources;
  const envFields = [];
  if (sources?.gatewayUrl?.type === "environment") envFields.push("网关 URL");
  if (sources?.gatewayProtocol?.type === "environment") envFields.push("协议");
  if (sources?.apiKey?.type === "environment") envFields.push("API Key");
  const globalFields = [];
  if (sources?.gatewayUrl?.type === "global") globalFields.push("网关 URL");
  if (sources?.gatewayProtocol?.type === "global") globalFields.push("协议");
  if (sources?.apiKey?.type === "global") globalFields.push("API Key");
  if (envFields.length === 0 && globalFields.length === 0) {
    return "";
  }
  const parts = [];
  if (globalFields.length > 0) {
    parts.push(`全局默认配置正在提供：${globalFields.join("、")}`);
  }
  if (envFields.length > 0) {
    parts.push(`环境变量正在提供：${envFields.join("、")}`);
  }
  return `${parts.join("；")}。保存为当前项目默认后，本项目会优先生效。`;
}
function sourceBadge8(source) {
  const type = typeof source === "string" ? source : String(source?.type ?? "");
  if (type === "project") return "项目";
  if (type === "environment") return "全局默认（环境变量）";
  if (type === "global") return "全局配置";
  if (type === "bundled") return "内置";
  return "默认";
}

// src/tools/labels.ts
var TOOL_LABELS = Object.freeze({
  tool_result_read: "读取工具证据",
  read_file: "读取文件",
  read_image: "查看图片",
  list_files: "列出文件",
  glob: "查找文件",
  grep: "搜索文本",
  rg_search: "搜索代码",
  rg_files: "按名查找文件",
  rg_files_with_matches: "查找含匹配的文件",
  rg_count: "统计匹配",
  ts_symbols: "查看 TypeScript 符号",
  ts_diagnostics: "查看 TypeScript 诊断",
  ts_find_definition: "查找 TypeScript 定义",
  ts_find_references: "查找 TypeScript 引用",
  git_status: "检查 Git 状态",
  git_diff: "查看 Git 差异",
  git_log: "查看 Git 记录",
  git_show: "查看 Git 对象",
  git_branch_list: "列出 Git 分支",
  git_stash_list: "列出 Git 暂存",
  git_tag_list: "列出 Git 标签",
  git_add: "暂存 Git 改动",
  git_commit: "提交 Git 改动",
  git_branch: "管理 Git 分支",
  git_stash: "管理 Git 暂存",
  git_tag: "管理 Git 标签",
  write_file: "写入文件",
  edit_file: "编辑文件",
  powershell: "运行 PowerShell",
  bash: "运行 Shell",
  background_shell: "启动后台终端",
  background_terminal_list: "列出后台终端",
  background_terminal_cancel: "停止后台终端",
  mcp_list: "列出 MCP 能力",
  mcp_call: "调用 MCP 工具",
  web_fetch: "访问网页",
  web_search: "搜索网页",
  document_intake: "读取文档",
  skill_list: "列出技能",
  skill_read: "读取技能",
  skill_run: "运行技能",
  agent_run: "启动子智能体",
  todo_read: "读取任务清单",
  todo_write: "更新任务清单",
  plan_update: "更新计划",
  ask_user: "询问用户",
  schedule_list: "列出定时任务",
  schedule_create: "创建定时任务"
});
function toolLabel(name) {
  const key = String(name ?? "").trim();
  if (!key) {
    return "工具";
  }
  return TOOL_LABELS[key] ?? key;
}

// src/dashboard/public/app-ui8.ts
function sourceLabel6(source) {
  const type = typeof source === "string" ? source : String(source?.type ?? "");
  if (type === "project") return "当前项目";
  if (type === "environment") return "全局默认（环境变量）";
  if (type === "global") return "LAB_AGENT_CONFIG";
  if (type === "bundled") return "内置配置";
  return "默认配置";
}
function formatContextUsage5(context) {
  if (!context || typeof context !== "object") {
    return "-- / --";
  }
  const used = firstFiniteNumber9(
    context.livePromptTokens,
    context.promptTokens,
    context.promptMessageTokens,
    context.messageTokens,
    context.providerPromptTokens
  );
  const limit = firstFiniteNumber9(context.maxTokens, context.modelMaxTokens);
  const percent = typeof used === "number" && typeof limit === "number" && Number.isFinite(used) && Number.isFinite(limit) && limit > 0 ? ` · ${Math.min(999, Math.round(used / limit * 100))}%` : "";
  const cached = firstFiniteNumber9(
    context.providerCachedPromptTokens,
    context.cachedPromptTokens
  );
  const promptForCache = firstFiniteNumber9(
    context.providerPromptTokens,
    context.promptTokens
  );
  const cacheHit = typeof cached === "number" && typeof promptForCache === "number" && promptForCache > 0 ? ` · 缓存命中 ${Math.min(100, Math.max(0, Math.round(cached / promptForCache * 100)))}%` : " · 缓存命中 --";
  return `${formatTokenCount9(used)} / ${formatTokenCount9(limit)}${percent}${cacheHit}`;
}
function firstFiniteNumber9(...values) {
  for (const value of values) {
    if (value == null || typeof value === "string" && !value.trim()) continue;
    const number = Number(value);
    if (Number.isFinite(number)) {
      return number;
    }
  }
  return null;
}
function formatTokenCount9(value) {
  const number = firstFiniteNumber9(value);
  if (number === null) {
    return "--";
  }
  if (number >= 1e6) {
    return `${trimNumber9(number / 1e6)}M`;
  }
  if (number >= 1e3) {
    return `${trimNumber9(number / 1e3)}k`;
  }
  return String(Math.round(number));
}
function trimNumber9(value) {
  return value >= 10 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, "");
}
function nonNegativeInteger5(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : 0;
}
function collapseCompletedActivities4() {
  if (state.completedActivities.length === 0) {
    return;
  }
  const node = document.createElement("details");
  node.className = "activity-summary";
  node.setAttribute("aria-live", "off");
  node.innerHTML = `
    <summary>过程记录 · ${state.completedActivities.length} 项</summary>
    <div class="activity-summary-list"></div>
  `;
  const list = node.querySelector(".activity-summary-list");
  if (list) {
    for (const activity of state.completedActivities.slice(-12)) {
      const item = document.createElement("div");
      item.className = `summary-row ${activity.severity ?? "info"}`;
      item.innerHTML = `
        <span class="status-dot"></span>
        <span>${escapeHtml(activity.title)}</span>
      `;
      list.append(item);
    }
  }
  appendTranscriptNode4(node);
  state.completedActivities = [];
  scrollTranscript({ onlyIfNearBottom: true });
}
function clearAssistantDrafts4() {
  for (const draft of state.assistantDrafts.values()) {
    cancelScheduledAnimationFrame2(draft, "renderFrame");
    draft.node?.remove();
  }
  state.assistantDrafts.clear();
}
function collapseAssistantDrafts4(finalText = "", sourceAppendix = "") {
  const capturedDrafts = Array.from(state.assistantDrafts.values()).map(snapshotDraft).filter((draft) => draft.text.trim().length > 0);
  const capturedTools = Array.from(state.toolActivityCards?.values() ?? []).map(snapshotToolCard);
  clearAssistantDrafts4();
  state.toolActivityCards?.clear();
  if (capturedDrafts.length === 0 && capturedTools.length === 0 && !sourceAppendix) {
    return;
  }
  const visibleItems = [...capturedDrafts, ...capturedTools].filter((item) => item.kind === "tool" || !isDuplicateDraftText9(item.text, finalText)).sort((left, right) => left.order - right.order);
  const node = createThinkingProcessDetails(visibleItems.length + Number(Boolean(sourceAppendix)));
  const list = node.querySelector(".draft-summary-list");
  for (const item of visibleItems) {
    if (item.kind === "tool" && item.node) {
      item.node.classList.add("folded-process-card");
      list?.append(item.node);
      continue;
    }
    list?.append(createThinkingProcessItem(item.title, item.text));
  }
  if (sourceAppendix) list?.append(createThinkingProcessItem("引用来源", sourceAppendix, true));
  appendTranscriptNode4(node);
  scrollTranscript({ onlyIfNearBottom: true });
}
function snapshotDraft(draft) {
  const round = Number(draft.round);
  return {
    kind: "draft",
    order: Number(draft.order ?? 0),
    title: Number.isFinite(round) ? `思考 · 第 ${round} 轮` : "思考",
    text: String(draft.text ?? ""),
    node: void 0
  };
}
function snapshotToolCard(card) {
  return {
    kind: "tool",
    order: Number(card.order ?? 0),
    title: card.node?.querySelector(".activity-title")?.textContent ?? "工具",
    text: card.node?.querySelector(".activity-detail")?.textContent ?? "",
    node: card.node
  };
}
var GUIDED_DRAFT_MARKER = "[引导接管前的草稿，非最终回复]";
var INTERRUPTED_DRAFT_MARKER = "[中断草稿，非最终回复]";
function isSteerDraftReason(reason) {
  return String(reason ?? "").trim() === "guided";
}
function keepInterruptedAssistantDrafts(options = {}) {
  const steered = options.steered === true;
  for (const draft of state.assistantDrafts.values()) {
    cancelScheduledAnimationFrame2(draft, "renderFrame");
    renderAssistantDraft5(draft, { force: true });
    const node = draft.node;
    if (node instanceof HTMLElement) {
      markInterruptedDraftNode(node, Number.isFinite(draft.round) ? Number(draft.round) : null, { steered });
    }
  }
  state.assistantDrafts.clear();
}
function markInterruptedDraftNode(node, round = null, options = {}) {
  const steered = options.steered === true;
  node.classList.toggle("interrupted", !steered);
  node.classList.toggle("guided", steered);
  const label = node.querySelector(".message-label");
  if (label) {
    label.textContent = interruptedDraftLabel(round, steered);
  }
}
function interruptedDraftLabel(round, steered) {
  const prefix = Number.isInteger(round) ? `思考 · 第 ${round} 轮` : "思考";
  return steered ? `${prefix} · 引导已接管` : `${prefix} · 已中断 · 非最终回复`;
}
function isThinkingProcessMessage(message) {
  return isPlainObject(message) && message.thinkingProcess === true && visibleTranscriptRole(String(message.role ?? "")) === "assistant";
}
function createThinkingProcessNode(message, options = {}) {
  const record = isPlainObject(message) ? message : {};
  const finalText = options.finalText ?? "";
  const stored = thinkingProcessItems(record.processItems, finalText);
  const items = stored.length > 0 ? stored : fallbackThinkingProcessItems(record, options.precedingTools ?? [], finalText);
  const node = createThinkingProcessDetails(items.length + Number(Boolean(options.sourceAppendix)));
  const list = node.querySelector(".draft-summary-list");
  for (const item of items) {
    list?.append(item.kind === "tool" ? createFoldedToolCard(item.title, item.text, item.status) : createThinkingProcessItem(item.title, item.text));
  }
  if (options.sourceAppendix) list?.append(createThinkingProcessItem("引用来源", options.sourceAppendix, true));
  return node;
}
function createThinkingProcessDetails(itemCount) {
  const node = document.createElement("details");
  node.className = `draft-summary${itemCount === 0 ? " compact" : ""}`;
  node.setAttribute("aria-live", "off");
  const meta = itemCount > 0 ? `已收起 · ${itemCount} 项` : "已收起 · 已汇入最终回复";
  node.innerHTML = `
    <summary>
      <span class="status-dot"></span>
      <span>思考过程</span>
      <span class="draft-summary-meta">${meta}</span>
    </summary>
    <div class="draft-summary-list">
      ${itemCount === 0 ? `<div class="draft-summary-note">本轮流式草稿已合并到最终回复，没有额外过程内容。</div>` : ""}
    </div>
  `;
  return node;
}
function createThinkingProcessItem(label, text, markdown = false) {
  const section = document.createElement("section");
  section.className = "draft-summary-item";
  const title = document.createElement("div");
  title.className = "draft-summary-title";
  title.textContent = label;
  section.append(title);
  if (text.trim()) {
    const body = document.createElement("div");
    if (markdown) {
      body.className = "message-body markdown-body";
      body.innerHTML = renderMarkdown(text, { toc: false });
    } else {
      body.className = "message-body draft-plain-text";
      body.textContent = text;
    }
    section.append(body);
  }
  return section;
}
function toolActivityCoveredByProcess(messages, index) {
  const list = Array.isArray(messages) ? messages : [];
  const message = list[index];
  if (!isPlainObject(message) || message.toolActivity !== true) return false;
  for (let cursor = index + 1; cursor < list.length; cursor += 1) {
    const next = list[cursor];
    if (!isPlainObject(next)) continue;
    if (next.toolActivity === true || next.role === "tool") continue;
    return next.thinkingProcess === true;
  }
  return false;
}
function followingAssistantText(messages, index) {
  const list = Array.isArray(messages) ? messages : [];
  for (let cursor = index + 1; cursor < list.length; cursor += 1) {
    const message = list[cursor];
    if (!isPlainObject(message)) continue;
    if (message.toolActivity === true || message.thinkingProcess === true || message.role === "tool") continue;
    if (visibleTranscriptRole(String(message.role ?? "")) === "assistant") {
      return messageDisplayText2(message.content);
    }
    return "";
  }
  return "";
}
function precedingToolActivities(messages, index) {
  const list = Array.isArray(messages) ? messages : [];
  const tools = [];
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const message = list[cursor];
    if (!isPlainObject(message)) continue;
    if (message.toolActivity === true) {
      tools.unshift(message);
      continue;
    }
    if (message.role === "tool") continue;
    break;
  }
  return tools;
}
function thinkingProcessItems(value, finalText) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isPlainObject(entry)) return [];
    const kind = entry.kind === "tool" ? "tool" : entry.kind === "draft" ? "draft" : "";
    if (!kind) return [];
    const text = String(entry.text ?? "");
    if (kind === "draft" && (!text.trim() || isDuplicateDraftText9(text, finalText))) return [];
    return [{
      kind,
      title: String(entry.title ?? (kind === "tool" ? "工具" : "思考")),
      text,
      status: kind === "tool" ? String(entry.status ?? "") : ""
    }];
  });
}
function fallbackThinkingProcessItems(record, precedingTools, finalText) {
  const items = precedingTools.flatMap((message) => {
    if (!isPlainObject(message)) return [];
    return [{
      kind: "tool",
      title: String(messageDisplayText2(message.content) ?? "工具"),
      text: String(message.toolDetail ?? ""),
      status: String(message.toolStatus ?? "")
    }];
  });
  const body = String(messageDisplayText2(record.content) ?? "").trim();
  if (body && !isDuplicateDraftText9(body, finalText)) {
    items.push({ kind: "draft", title: "思考", text: body, status: "" });
  }
  return items;
}
function foldedToolStatus(status, title) {
  const value = String(status ?? "").trim();
  if (value === "failed" || value === "blocked" || value === "running" || value === "completed") return value;
  if (/未成功|失败/.test(title)) return "failed";
  if (/被阻止/.test(title)) return "blocked";
  if (title.startsWith("正在")) return "running";
  return "completed";
}
function foldedToolTone(status) {
  if (status === "failed") return "tool-failed";
  if (status === "blocked") return "tool-blocked";
  if (status === "running") return "tool-running";
  return "tool-ok";
}
function foldedToolMark(status) {
  if (status === "failed") return "×";
  if (status === "blocked") return "!";
  if (status === "running") return "•";
  return "✓";
}
function createFoldedToolCard(title, detail, status) {
  const resolved = foldedToolStatus(status, title);
  const node = document.createElement("div");
  node.className = `activity-card tool-bar ${foldedToolTone(resolved)} folded-process-card`;
  node.innerHTML = `
    <button class="activity-head" type="button" aria-expanded="false">
      <span class="tool-mark" aria-hidden="true">${foldedToolMark(resolved)}</span>
      <div class="activity-title">${escapeHtml(title)}</div>
      <span class="chevron">⌄</span>
    </button>
    <div class="activity-detail">${escapeHtml(detail)}</div>
  `;
  const toggle = node.querySelector(".activity-head");
  toggle?.addEventListener("click", () => {
    node.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(node.classList.contains("open")));
  });
  return node;
}
function isInterruptedDraftMessage(message) {
  if (!isPlainObject(message) || visibleTranscriptRole(String(message.role ?? "")) !== "assistant") {
    return false;
  }
  if (message.interruptedDraft === true) {
    return true;
  }
  const text = messageDisplayText2(message.content);
  return text.startsWith(INTERRUPTED_DRAFT_MARKER) || text.startsWith(GUIDED_DRAFT_MARKER);
}
function isSteerDraftMessage(message) {
  if (!isPlainObject(message)) {
    return false;
  }
  return String(messageDisplayText2(message.content) ?? "").includes(GUIDED_DRAFT_MARKER);
}
function interruptedDraftDisplayText(content) {
  return String(messageDisplayText2(content) ?? "").replace(/^\[引导接管前的草稿，非最终回复\]\s*/u, "").replace(/^\[中断草稿，非最终回复\]\s*/u, "").replace(/^原因：[^\n]*\s*/u, "").replace(/^本轮在给出可见正文前被引导接管。\s*/u, "").replace(/^本轮在给出可见正文前被上游断开。\s*/u, "").trim();
}
function createInterruptedDraftNode(message) {
  const record = isPlainObject(message) ? message : {};
  const steered = isSteerDraftMessage(record);
  const body = interruptedDraftDisplayText(record.content);
  const node = document.createElement("article");
  node.className = steered ? "message assistant draft-message guided" : "message assistant draft-message interrupted";
  node.setAttribute("aria-live", "off");
  node.innerHTML = `
    <div class="message-label">${interruptedDraftLabel(null, steered)}</div>
    <div class="message-body draft-plain-text"></div>
  `;
  const bodyNode = node.querySelector(".message-body");
  if (bodyNode) {
    bodyNode.textContent = body || (steered ? "本轮在给出可见正文前被引导接管。" : "本轮在给出可见正文前被上游断开。模型内部思考没有作为最终回复展示。");
  }
  return node;
}
function isMeaningfulCompletedActivity5(activity) {
  if (activity.toolName === "agent_run") {
    return true;
  }
  return activity.toolName === "write_file" || activity.toolName === "edit_file" || activity.toolName === "powershell" || activity.toolName === "bash" || activity.toolName === "web_fetch" || activity.toolName === "web_search" || activity.toolName === "document_intake";
}
function isDuplicateDraftText9(draftText, finalText) {
  const draft = normalizeComparableText4(draftText);
  const final = normalizeComparableText4(finalText);
  if (!draft || !final) {
    return false;
  }
  if (draft === final) {
    return true;
  }
  const minLength = Math.min(draft.length, final.length);
  const maxLength = Math.max(draft.length, final.length);
  if (minLength < 120 || minLength / maxLength < 0.82) {
    return false;
  }
  return draft.includes(final) || final.includes(draft);
}
function normalizeComparableText4(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}
function showApproval4(approval) {
  if (!approval) return;
  if (state.pendingApproval?.id && approval.id && state.pendingApproval.id === approval.id) {
    renderApprovalPanel(approval);
    return;
  }
  if (state.pendingApproval) {
    if (approval.id && !state.approvalQueue.some((item) => item.id === approval.id)) {
      state.approvalQueue.push(approval);
    }
    refreshApprovalQueueLabel();
    updateLiveStatus4();
    return;
  }
  renderApprovalPanel(approval);
}
function renderApprovalPanel(approval) {
  state.pendingApproval = approval;
  state.approvalSubmitting = false;
  mountApprovalPanelOverlay();
  els.approvalPanel.classList.remove("hidden");
  els.approvalPanel.setAttribute("tabindex", "-1");
  els.approvalPanel.setAttribute("role", "dialog");
  els.approvalPanel.setAttribute("aria-modal", "true");
  els.approvalPanel.setAttribute("aria-labelledby", "approval-title");
  const queued = state.approvalQueue.length;
  els.approvalPanel.innerHTML = `
    <div class="approval-title" id="approval-title">需要权限确认 · ${escapeHtml(toolLabel(approval.toolName))}${queued > 0 ? ` · 还有 ${queued} 个排队` : ""}</div>
    <div class="approval-preview">${escapeHtml([
    approval.reason,
    queued > 0 ? `还有 ${queued} 个权限请求排队。` : "",
    approval.sensitive ? "敏感信息强确认：批准后相关内容可能进入模型上下文。" : "",
    approval.outsideWorkspace ? "目标位于工作区外，需要明确确认。" : "",
    ...Array.isArray(approval.preview) ? approval.preview : []
  ].filter(Boolean).join("\n"))}</div>
    <div class="approval-actions">
      <button type="button" data-action="allow-once">允许一次</button>
      <button type="button" data-action="allow-session">本会话允许</button>
      <button type="button" data-action="deny" class="danger">拒绝</button>
      <button type="button" data-action="cancel">取消</button>
    </div>
  `;
  els.approvalPanel.querySelectorAll("button[data-action]").forEach((button) => {
    button.addEventListener("click", () => resolveApproval(button.dataset.action));
  });
  activateModal(els.approvalPanel, { initialFocus: "button[data-action='allow-once']" });
  revealInteractionPanel9(els.approvalPanel, "button[data-action]");
  updateLiveStatus4();
  announceStatus(`需要确认 ${toolLabel(approval.toolName)} 权限`);
}
async function resolveApproval(action) {
  const approval = state.pendingApproval;
  if (!approval || state.approvalSubmitting) return;
  state.approvalSubmitting = true;
  const buttons = (
    /** @type {HTMLButtonElement[]} */
    Array.from(els.approvalPanel.querySelectorAll("button[data-action]"))
  );
  for (const button of buttons) button.disabled = true;
  const result = await postJson(`/api/approvals/${encodeURIComponent(approval.id ?? "")}`, { action }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  if (state.pendingApproval?.id !== approval.id) return;
  if (!result.ok) {
    state.approvalSubmitting = false;
    for (const button of buttons) button.disabled = false;
    showError(result.error ?? "权限确认提交失败");
    return;
  }
  hideApproval({ approvalId: approval.id });
  els.runStatus.textContent = state.pendingApproval ? "等待确认" : state.running ? "运行中" : "处理中";
}
function hideApproval(options = {}) {
  const approvalId = options.approvalId == null || options.approvalId === "" ? "" : String(options.approvalId);
  if (approvalId) {
    if (state.pendingApproval?.id && state.pendingApproval.id !== approvalId) {
      state.approvalQueue = state.approvalQueue.filter((item) => item.id !== approvalId);
      return;
    }
  } else {
    state.approvalQueue = [];
  }
  deactivateModal(els.approvalPanel);
  state.pendingApproval = null;
  state.approvalSubmitting = false;
  const next = state.approvalQueue.shift();
  if (next) {
    renderApprovalPanel(next);
    return;
  }
  restoreApprovalPanelHome();
  els.approvalPanel.classList.add("hidden");
  els.approvalPanel.innerHTML = "";
  updateLiveStatus4();
}
function refreshApprovalQueueLabel() {
  const title = els.approvalPanel?.querySelector("#approval-title");
  if (!title || !state.pendingApproval) {
    return;
  }
  const queued = state.approvalQueue.length;
  title.textContent = `需要权限确认 · ${toolLabel(state.pendingApproval.toolName)}${queued > 0 ? ` · 还有 ${queued} 个排队` : ""}`;
}
function mountApprovalPanelOverlay() {
  if (!els.approvalPanel || !document.body) {
    return;
  }
  if (els.approvalPanel.parentElement !== document.body) {
    document.body.appendChild(els.approvalPanel);
  }
}
function restoreApprovalPanelHome() {
  if (!els.approvalPanel || !els.liveStatus?.parentNode) {
    return;
  }
  if (els.approvalPanel.previousElementSibling !== els.liveStatus) {
    els.liveStatus.after(els.approvalPanel);
  }
}
function clearPermissionWaitActivity() {
  for (const [key, activity] of Array.from(state.liveActivities.entries())) {
    if (activity.source === "permission" || activity.title === "等待权限确认") {
      state.liveActivities.delete(key);
    }
  }
  if (state.liveTitle === "等待权限确认") {
    state.liveTitle = state.running ? "运行中" : "";
  }
  updateLiveStatus4();
}
function showQuestion4(question) {
  if (!question) return;
  deactivateQuestionReviewBackground9();
  state.questionReviewMode = false;
  state.questionSubmitting = false;
  state.pendingQuestion = {
    ...question,
    selectedChoices: new Set((question.choices ?? []).filter((choice) => choice.selected).map((choice) => choice.value ?? choice.label)),
    customDraft: ""
  };
  renderQuestionPanel9();
  activateModal(els.questionPanel, {
    initialFocus: ".question-input, button[data-choice], button[data-action='submit']"
  });
  revealInteractionPanel9(els.questionPanel, ".question-input, button[data-choice], button[data-action='submit']");
  announceStatus("需要核对任务需求");
}
function revealInteractionPanel9(panel, focusSelector) {
  if (!panel || panel.classList.contains("hidden")) {
    return;
  }
  panel.scrollIntoView?.({ block: panel === els.approvalPanel ? "center" : "nearest", inline: "nearest" });
  const target = focusSelector ? panel.querySelector(focusSelector) : null;
  const focusTarget = target ?? panel;
  if (typeof focusTarget.focus === "function") {
    focusTarget.focus({ preventScroll: true });
  }
}
function renderQuestionPanel9() {
  const question = state.pendingQuestion;
  const panel = els.questionPanel;
  if (!question || !panel) return;
  panel.classList.remove("hidden");
  panel.classList.toggle("question-reviewing", state.questionReviewMode);
  if (state.questionReviewMode) {
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "需求确认待处理");
    panel.removeAttribute("aria-modal");
    panel.removeAttribute("aria-labelledby");
    panel.removeAttribute("aria-describedby");
    panel.setAttribute("tabindex", "-1");
    panel.innerHTML = `
      <div class="question-review-bar">
        <div class="question-review-copy">
          <div class="question-review-title">需求确认待处理</div>
          <div class="question-review-summary">${escapeHtml(question.header ?? question.question ?? "返回后继续确认")}</div>
        </div>
        <button type="button" data-action="return-to-question">返回确认</button>
      </div>
    `;
    panel.querySelector("button[data-action='return-to-question']")?.addEventListener("click", returnToQuestion);
    return;
  }
  panel.removeAttribute("aria-label");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "question-title");
  panel.setAttribute("aria-describedby", "question-copy");
  panel.setAttribute("tabindex", "-1");
  const choices = question.choices ?? [];
  panel.innerHTML = `
    <div class="question-read-pane">
      <div class="question-title" id="question-title">${escapeHtml(question.header ?? "需求核对")}</div>
      <div class="question-copy" id="question-copy">${escapeHtml(question.question ?? "请确认需求")}</div>
      ${choices.length ? `<div class="question-choices">${choices.map((choice) => questionChoiceButton9(choice, question)).join("")}</div>` : ""}
      ${question.allowCustom ? `<label class="visually-hidden" for="question-response">补充回答</label><textarea class="question-input" id="question-response" rows="2" aria-describedby="question-copy" placeholder="${choices.length ? "补充其他要求，可留空" : "输入你的回答"}"></textarea>` : ""}
    </div>
    <div class="question-actions">
      <div class="question-prompt-summary">${escapeHtml(question.header ?? "需求核对")}</div>
      <div class="question-action-buttons">
        <button type="button" data-action="review-conversation">查看对话</button>
        <button type="button" data-action="submit">${escapeHtml(question.confirmLabel ?? "确认")}</button>
        <button type="button" data-action="cancel">取消</button>
      </div>
    </div>
  `;
  panel.querySelectorAll("button[data-choice]").forEach((button) => {
    button.addEventListener("click", () => toggleQuestionChoice9(button.dataset.choice));
  });
  panel.querySelector("button[data-action='review-conversation']")?.addEventListener("click", reviewQuestionConversation9);
  panel.querySelector("button[data-action='submit']")?.addEventListener("click", submitQuestion9);
  panel.querySelector("button[data-action='cancel']")?.addEventListener("click", cancelQuestion);
  const input = (
    /** @type {HTMLTextAreaElement | null} */
    panel.querySelector(".question-input")
  );
  if (input) {
    input.value = question.customDraft ?? "";
    input.addEventListener("input", () => {
      question.customDraft = input.value;
    });
    if (choices.length === 0) {
      input.focus();
    }
  }
}
function reviewQuestionConversation9() {
  if (!state.pendingQuestion || state.questionReviewMode) return;
  rememberQuestionDraft9();
  deactivateModal(els.questionPanel, { restoreFocus: false });
  state.questionReviewMode = true;
  renderQuestionPanel9();
  activateQuestionReviewBackground9();
  els.transcript?.focus?.({ preventScroll: true });
  announceStatus("需求确认已收起，可以查看对话；按 Esc 返回确认");
}
function returnToQuestion() {
  if (!state.pendingQuestion || !state.questionReviewMode) return;
  deactivateQuestionReviewBackground9();
  state.questionReviewMode = false;
  renderQuestionPanel9();
  activateModal(els.questionPanel, {
    initialFocus: ".question-input, button[data-choice], button[data-action='submit']"
  });
  revealInteractionPanel9(els.questionPanel, ".question-input, button[data-choice], button[data-action='submit']");
  announceStatus("已返回需求确认");
}
function activateQuestionReviewBackground9() {
  deactivateQuestionReviewBackground9();
  const transcript = els.transcript;
  const panel = els.questionPanel;
  if (!transcript || !panel) return;
  const transcriptStage = transcript.closest?.(".transcript-stage") ?? transcript;
  const entries = collectModalBackground(panel).filter((entry) => entry.node !== transcriptStage && !entry.node.contains?.(transcriptStage));
  state.questionReviewInertEntries = entries;
  for (const entry of entries) entry.node.inert = true;
}
function deactivateQuestionReviewBackground9() {
  for (const entry of state.questionReviewInertEntries) entry.node.inert = entry.inert;
  state.questionReviewInertEntries = [];
}
function questionChoiceButton9(choice, question) {
  const value = String(choice.value ?? choice.label);
  const selected = question.selectedChoices?.has(value) === true;
  return `
    <button type="button" class="question-choice${selected ? " selected" : ""}" data-choice="${escapeHtml(value)}" aria-pressed="${selected ? "true" : "false"}">
      <span>${escapeHtml(choice.label ?? value)}</span>
      ${choice.description ? `<small>${escapeHtml(choice.description)}</small>` : ""}
    </button>
  `;
}
function toggleQuestionChoice9(value) {
  const question = state.pendingQuestion;
  if (!question) return;
  rememberQuestionDraft9();
  const selectedChoices = question.selectedChoices ?? /* @__PURE__ */ new Set();
  if (question.multiple) {
    if (selectedChoices.has(value)) {
      selectedChoices.delete(value);
    } else {
      selectedChoices.add(value);
    }
    question.selectedChoices = selectedChoices;
  } else {
    question.selectedChoices = /* @__PURE__ */ new Set([value]);
  }
  renderQuestionPanel9();
  Array.from(els.questionPanel.querySelectorAll("button[data-choice]")).find((button) => button.dataset.choice === value)?.focus({ preventScroll: true });
}
async function submitQuestion9() {
  const question = state.pendingQuestion;
  if (!question || state.questionSubmitting) return;
  rememberQuestionDraft9();
  const selectedChoices = Array.from(question.selectedChoices ?? []);
  const customAnswer = (question.customDraft ?? "").trim();
  state.questionSubmitting = true;
  const buttons = (
    /** @type {HTMLButtonElement[]} */
    Array.from(els.questionPanel.querySelectorAll("button[data-action]"))
  );
  for (const button of buttons) button.disabled = true;
  const result = await postJson(`/api/questions/${encodeURIComponent(question.id ?? "")}`, {
    selectedChoices,
    customAnswer,
    answer: customAnswer,
    cancelled: false
  }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  finishQuestionSubmission9(question, buttons, result);
}
async function cancelQuestion() {
  const question = state.pendingQuestion;
  if (!question || state.questionSubmitting) return;
  state.questionSubmitting = true;
  const buttons = (
    /** @type {HTMLButtonElement[]} */
    Array.from(els.questionPanel.querySelectorAll("button[data-action]"))
  );
  for (const button of buttons) button.disabled = true;
  const result = await postJson(`/api/questions/${encodeURIComponent(question.id ?? "")}`, {
    cancelled: true,
    answer: "",
    selectedChoices: []
  }).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  finishQuestionSubmission9(question, buttons, result);
}
function finishQuestionSubmission9(question, buttons, result) {
  if (state.pendingQuestion?.id !== question.id) return;
  if (!result.ok) {
    state.questionSubmitting = false;
    for (const button of buttons) button.disabled = false;
    showError(result.error ?? "需求确认提交失败");
    return;
  }
  hideQuestion();
  els.runStatus.textContent = state.running ? "运行中" : "处理中";
}
function hideQuestion() {
  deactivateModal(els.questionPanel);
  deactivateQuestionReviewBackground9();
  state.questionReviewMode = false;
  state.questionSubmitting = false;
  state.pendingQuestion = null;
  els.questionPanel.classList.remove("question-reviewing");
  els.questionPanel.classList.add("hidden");
  els.questionPanel.innerHTML = "";
}
function showTrustPanel() {
  renderTrustPanel();
}
function renderTrustPanel() {
  if (!state.trust || state.trust.trusted) {
    els.trustPanel.classList.add("hidden");
    els.trustPanel.innerHTML = "";
    return;
  }
  els.trustPanel.classList.remove("hidden");
  const perProcess = state.trust.requiresPerProcessConfirmation ? "当前为高敏模式，本次确认只授权当前 Dashboard 进程。" : "确认后会记录这个工作区，下次从同一路径启动可继续使用。";
  els.trustPanel.innerHTML = `
    <div>
      <div class="trust-title">信任此工作区？</div>
      <div class="trust-copy">${escapeHtml(state.trust.displayPath ?? state.cwd)}</div>
      <div class="trust-copy">${escapeHtml(perProcess)}</div>
    </div>
    <div class="trust-actions">
      <button type="button" data-action="trust">信任并继续</button>
    </div>
  `;
  els.trustPanel.querySelector("button[data-action='trust']").addEventListener("click", confirmTrust9);
}
async function confirmTrust9() {
  const button = els.trustPanel.querySelector("button[data-action='trust']");
  if (button) {
    button.disabled = true;
    button.textContent = "保存中";
  }
  const result = await postJson("/api/trust", {}).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  if (!result.ok) {
    showError(result.error ?? "工作区信任保存失败");
    renderTrustPanel();
    return;
  }
  state.trust = result.trust ?? null;
  renderTrustPanel();
  updateSendButton();
  els.promptInput.focus();
}
function renderQueuePanel() {
  const visible = state.running || state.queue.length > 0 || state.pendingGuide;
  els.queuePanel.classList.toggle("hidden", !visible);
  if (!visible) {
    els.queuePanel.innerHTML = "";
    return;
  }
  const guideFeedback = state.pendingGuide ? renderGuideFeedback9(state.pendingGuide) : "";
  const queueItems = state.queue.slice(0, 6).map((item, index) => renderQueueItem9(item, index)).join("");
  const hiddenQueueCount = Math.max(0, state.queue.length - 6);
  els.queuePanel.innerHTML = `
    <div class="queue-head">
      <div class="queue-summary">
        <div class="queue-title">${state.queue.length > 0 ? `${state.queue.length} 条排队中` : "当前任务运行中"}</div>
        <div class="queue-copy">输入新内容回车会进入队列，未开始的队列可以取消。</div>
      </div>
      <button type="button" id="guide-button" class="${guideButtonVisible9() ? "" : "hidden"}" ${guideButtonDisabled9() ? "disabled" : ""}>${guideButtonText9()}</button>
    </div>
    ${guideFeedback}
    ${queueItems ? `<div class="queue-list">${queueItems}${hiddenQueueCount ? `<div class="queue-more">还有 ${hiddenQueueCount} 条排队内容未展开</div>` : ""}</div>` : ""}
  `;
  els.queuePanel.querySelector("#guide-button")?.addEventListener("click", () => guideTurn());
  els.queuePanel.querySelectorAll("[data-guide-queue-id]").forEach((button) => {
    button.addEventListener("click", () => guideTurnFromQueue9(button.dataset.guideQueueId));
  });
  els.queuePanel.querySelectorAll("[data-cancel-queue-id]").forEach((button) => {
    button.addEventListener("click", () => cancelQueuedTurn(button.dataset.cancelQueueId));
  });
  syncGuideButton();
}
function renderQueueItem9(item, index) {
  const isCancelling = state.queueCancelling.has(item.id);
  return `
    <div class="queue-item${item.kind === "guide" ? " guide" : ""}">
      <span>${index + 1}</span>
      <strong>${item.kind === "guide" ? "引导" : item.kind === "wakeup" ? "接续" : item.kind === "goal-continue" ? "Goal 续跑" : item.quickMode ? "快速" : "排队"}</strong>
      <em>${escapeHtml(item.preview ?? "")}</em>
      <div class="queue-actions">
        ${item.kind === "guide" || item.kind === "wakeup" || item.kind === "goal-continue" ? "" : `<button type="button" class="queue-guide-button" data-guide-queue-id="${escapeHtml(item.id)}" ${isCancelling ? "disabled" : ""}>引导</button>`}
        <button type="button" class="queue-cancel-button" data-cancel-queue-id="${escapeHtml(item.id)}" ${isCancelling ? "disabled" : ""}>${isCancelling ? "取消中" : "取消"}</button>
      </div>
    </div>
  `;
}
function setPendingGuide(guide) {
  state.pendingGuide = {
    ...state.pendingGuide ?? {},
    ...guide,
    preview: previewText9(guide.preview ?? state.pendingGuide?.preview ?? "")
  };
  renderQueuePanel();
  updateLiveStatus4();
}
function clearPendingGuide() {
  state.pendingGuide = null;
  renderQueuePanel();
}
function syncPendingGuideFromQueue4() {
  if (state.pendingGuide) {
    const stillQueued = state.queue.some((item) => item.kind === "guide");
    if (!stillQueued && !state.running && state.pendingGuide.phase === "registered") {
      clearPendingGuide();
      return;
    }
    renderQueuePanel();
    return;
  }
  const queuedGuide = state.queue.find((item) => item.kind === "guide");
  if (queuedGuide) {
    setPendingGuide({
      sessionId: state.currentSessionId,
      phase: "registered",
      preview: queuedGuide.preview ?? ""
    });
    return;
  }
  renderQueuePanel();
}
function renderGuideFeedback9(guide) {
  const copy = guideCopy9(guide.phase);
  const preview = guide.preview ? `<div class="guide-preview">${escapeHtml(guide.preview)}</div>` : "";
  return `
    <div class="guide-feedback ${escapeHtml(guide.phase ?? "registered")}">
      <span class="chip-pulse" aria-hidden="true"></span>
      <div class="guide-feedback-body">
        <strong>${escapeHtml(copy.title)}</strong>
        <small>${escapeHtml(copy.detail)}</small>
        ${preview}
      </div>
    </div>
  `;
}
function guideCopy9(phase) {
  if (phase === "registering") {
    return {
      title: "正在登记引导",
      detail: "点击已生效，正在把这条要求放到下一轮优先处理。"
    };
  }
  if (phase === "interrupting") {
    return {
      title: "引导已接管",
      detail: "正在等待当前轮次收束，随后会优先按这条引导继续。"
    };
  }
  if (phase === "continuing") {
    return {
      title: "正在按引导继续",
      detail: "当前回复已经切到引导后的续跑。"
    };
  }
  if (phase === "stopped") {
    return {
      title: "已收到停止引导",
      detail: "正在停止当前轮次，不会再创建新的引导续跑。"
    };
  }
  return {
    title: "引导已登记",
    detail: "下一轮会优先按这条引导继续。"
  };
}
function guideSource(queueItemId = "") {
  const queuedItem = queueItemId ? state.queue.find((item) => item.id === queueItemId && item.kind === "prompt" && !state.queueCancelling.has(item.id)) : null;
  if (queueItemId && !queuedItem) {
    return null;
  }
  if (queuedItem) {
    return {
      guidance: queuedItem.preview ?? "",
      queueItemId: queuedItem.id,
      preview: queuedItem.preview ?? ""
    };
  }
  const guidance = els.promptInput.value.trim();
  if (guidance) {
    return { guidance, queueItemId: "", preview: guidance };
  }
  return null;
}
function guideTurnFromQueue9(queueItemId) {
  if (!queueItemId || state.guideSubmitting) {
    return;
  }
  guideTurn(queueItemId);
}
function guideButtonText9() {
  if (state.guideSubmitting || state.pendingGuide?.phase === "registering") return "登记中";
  if (els.promptInput.value.trim()) return "引导对话";
  if (state.pendingGuide?.phase === "interrupting") return "接管中";
  if (state.pendingGuide?.phase === "continuing") return "引导中";
  return "引导对话";
}
function guideButtonDisabled9() {
  return !state.running || state.guideSubmitting || !guideSource();
}
function guideButtonVisible9() {
  return state.running && (Boolean(els.promptInput.value.trim()) || state.guideSubmitting || state.pendingGuide?.phase === "registering");
}
function syncGuideButton() {
  const button = els.queuePanel.querySelector("#guide-button");
  if (!button) return;
  button.classList.toggle("hidden", !guideButtonVisible9());
  button.disabled = guideButtonDisabled9();
  button.textContent = guideButtonText9();
}
function shouldKeepGuideFeedback4() {
  return state.pendingGuide?.phase === "registering" || state.pendingGuide?.phase === "registered" || state.pendingGuide?.phase === "interrupting";
}
function isInterruptError4(message) {
  return /aborted|abort|interrupted|中断|取消/i.test(String(message ?? ""));
}
function updateSendButton() {
  updateContextActions2();
  els.sendButton.setAttribute("aria-busy", String(state.turnSubmitting));
  if (state.turnSubmitting) {
    els.sendButton.textContent = "提交中";
    els.sendButton.title = "正在提交任务";
    els.sendButton.disabled = true;
    return;
  }
  if (!state.trust?.trusted) {
    els.sendButton.textContent = "待信任";
    els.sendButton.disabled = false;
    return;
  }
  if (!state.running && currentSessionNeedsModelSelection()) {
    els.sendButton.textContent = "选择模型";
    els.sendButton.title = "请先重新选择模型来源和模型";
    els.sendButton.disabled = true;
    return;
  }
  if (state.running) {
    if (composerHasOutboundContent()) {
      els.sendButton.textContent = "加入队列";
      els.sendButton.title = "将当前输入加入队列，不中断正在运行的任务";
    } else {
      els.sendButton.textContent = "中断";
      els.sendButton.title = "点击中断当前任务";
    }
  } else {
    els.sendButton.textContent = "发送";
    els.sendButton.title = "发送";
  }
  els.sendButton.disabled = false;
}
function showContextConfirm3(action) {
  const isClear = action === "clear";
  const panel = els.contextPanel;
  if (!panel) return;
  if (els.contextClear.disabled || els.contextCompact.disabled) return;
  panel.classList.remove("hidden");
  panel.innerHTML = `
    <div>
      <div class="context-title" id="context-confirm-title">${isClear ? "清空上下文？" : "压缩上下文？"}</div>
      <div class="context-copy">${isClear ? "这会清除当前会话的模型上下文，历史记录仍可在左侧查看。" : "这会整理较早上下文，保留近期对话并写入压缩摘要。"}</div>
    </div>
    <div class="context-confirm-actions">
      <button type="button" data-action="cancel">取消</button>
      <button type="button" data-action="${action}" class="${isClear ? "danger" : ""}">${isClear ? "确认清空" : "确认压缩"}</button>
    </div>
  `;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "context-confirm-title");
  panel.setAttribute("tabindex", "-1");
  panel.querySelector("button[data-action='cancel']")?.addEventListener("click", () => hideContextConfirm());
  panel.querySelector(`button[data-action='${action}']`)?.addEventListener("click", () => runContextAction9(action));
  activateModal(panel, { initialFocus: "button[data-action='cancel']" });
}
function hideContextConfirm() {
  const panel = els.contextPanel;
  if (!panel) return;
  deactivateModal(panel);
  panel.classList.add("hidden");
  panel.innerHTML = "";
}
async function runContextAction9(action) {
  const endpoint = action === "clear" ? "/api/context/clear" : "/api/context/compact";
  const button = els.contextPanel.querySelector(`button[data-action='${action}']`);
  if (button) {
    button.disabled = true;
    button.textContent = action === "clear" ? "清空中" : "压缩中";
  }
  const result = await postJson(endpoint, {
    sessionId: state.currentSessionId,
    permissionMode: state.permissionMode
  }, contextActionRequestOptions9(action)).catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  if (!result.ok) {
    showError(result.error ?? "上下文操作失败");
    hideContextConfirm();
    return;
  }
  state.currentSessionId = result.sessionId ?? state.currentSessionId;
  hideContextConfirm();
  appendActivity({
    title: action === "clear" ? "上下文已清空" : "上下文已压缩",
    detail: action === "clear" ? contextSummaryLine4(result.after) : compactResultLine9(result.result),
    severity: "success",
    collapsed: true
  });
  updateSessionStatus(result.sessionStatus);
}
function contextActionRequestOptions9(action) {
  return action === "compact" ? { timeoutMs: null } : {};
}
function contextSummaryLine4(summary) {
  const record = isPlainObject(summary) ? summary : null;
  return record ? `${record.messages ?? 0} 条上下文消息，摘要 ${record.summaryBytes ?? 0} 字节` : "";
}
function compactResultLine9(result) {
  const record = isPlainObject(result) ? result : null;
  if (!record) return "";
  return record.compacted ? `${record.beforeMessages ?? "-"} -> ${record.afterMessages ?? "-"}，摘要 ${record.summaryBytes ?? 0} 字节` : `未压缩：${record.reason ?? "无需压缩"}`;
}
function rememberQuestionDraft9() {
  const question = state.pendingQuestion;
  if (!question) return;
  const input = els.questionPanel.querySelector(".question-input");
  if (input) {
    question.customDraft = input.value;
  }
}
function questionResolutionText4(event) {
  if (event.cancelled) {
    return "已取消需求核对";
  }
  const parts = [];
  for (const choice of event.selectedChoices ?? []) {
    if (choice && !parts.includes(choice)) {
      parts.push(choice);
    }
  }
  if (event.answer && !parts.includes(event.answer)) {
    parts.push(event.answer);
  }
  return parts.length > 0 ? `需求核对：${parts.join("；")}` : "已确认需求核对";
}
async function showShutdownPanel3() {
  const version = ++state.shutdownStatusVersion;
  cancelScopedRequest("shutdown");
  const request = beginScopedRequest("shutdown");
  state.shutdownActivity = null;
  els.shutdownCopy.textContent = "正在检查主任务、队列和后台任务，请稍候。";
  els.shutdownConfirm.disabled = true;
  els.shutdownConfirm.textContent = "检查中";
  els.shutdownPanel.classList.remove("hidden");
  activateModal(els.shutdownPanel, { initialFocus: "#shutdown-cancel" });
  announceStatus("需要确认是否关闭 Dashboard");
  const result = await getJson("/api/lifecycle/status", {
    signal: request.signal,
    timeoutMs: DASHBOARD_LIFECYCLE_TIMEOUT_MS
  }).catch((error) => ({
    ok: false,
    error: errorMessageOf(error),
    code: isPlainObject(error) && typeof error.code === "string" ? error.code : void 0,
    timedOut: isPlainObject(error) && error.code === "DASHBOARD_REQUEST_TIMEOUT"
  }));
  if (!isCurrentScopedRequest(request) || version !== state.shutdownStatusVersion || els.shutdownPanel.classList.contains("hidden")) return;
  finishScopedRequest(request);
  if (!result.ok) {
    Object.assign(state, {
      shutdownActivity: normalizeLifecycleActivity2({ sessions: 1, total: 1, uncertain: true })
    });
    const detail = result.timedOut ? "活动检查超时" : errorMessageOf(result.error) || "未知错误";
    els.shutdownCopy.textContent = `无法确认当前活动状态：${detail}。可以取消任务并强制关闭，或返回继续处理。`;
    els.shutdownConfirm.disabled = false;
    els.shutdownConfirm.textContent = "强制关闭";
    announceStatus("Dashboard 活动检查超时，可强制关闭");
    return;
  }
  state.shutdownActivity = normalizeLifecycleActivity2(result.activity);
  renderShutdownActivity2();
}
function hideShutdownPanel() {
  state.shutdownStatusVersion += 1;
  cancelScopedRequest("shutdown");
  deactivateModal(els.shutdownPanel);
  els.shutdownPanel.classList.add("hidden");
  els.shutdownConfirm.disabled = false;
  els.shutdownConfirm.textContent = "确认关闭";
}
async function shutdownDashboard3() {
  if (!state.shutdownActivity) return;
  cancelScopedRequest("shutdown");
  const request = beginScopedRequest("shutdown");
  els.shutdownConfirm.disabled = true;
  els.shutdownConfirm.textContent = "正在关闭";
  const result = await postJson("/api/shutdown", shutdownRequestBody2(state.shutdownActivity), {
    signal: request.signal,
    timeoutMs: DASHBOARD_SHUTDOWN_TIMEOUT_MS
  }).catch((error) => ({
    ok: false,
    error: errorMessageOf(error),
    code: isPlainObject(error) && typeof error.code === "string" ? error.code : void 0
  }));
  if (!isCurrentScopedRequest(request)) return;
  finishScopedRequest(request);
  if (!shutdownResultIsClosed2(result)) {
    const requestTimedOut = result?.code === "DASHBOARD_REQUEST_TIMEOUT";
    state.shutdownActivity = normalizeLifecycleActivity2({
      ...result?.activity ?? state.shutdownActivity ?? {},
      uncertain: requestTimedOut || result?.activity?.uncertain === true || state.shutdownActivity?.uncertain === true
    });
    els.shutdownCopy.textContent = `${errorMessageOf(result?.error) || "关闭失败"} ${lifecycleActivitySummary2(state.shutdownActivity)}。你可以返回继续处理，或重试取消任务并关闭。`;
    els.shutdownConfirm.disabled = false;
    els.shutdownConfirm.textContent = state.shutdownActivity.uncertain ? "强制关闭" : state.shutdownActivity.total > 0 ? "重试取消并关闭" : "重试关闭";
    els.runStatus.textContent = "关闭失败";
    announceStatus("Dashboard 关闭失败，页面仍可继续使用");
    els.shutdownConfirm.focus({ preventScroll: true });
    return;
  }
  disconnectEvents();
  deactivateModal(els.shutdownPanel, { restoreFocus: false });
  els.shutdownPanel.classList.add("hidden");
  hideSettingsWorkspace({ restoreFocus: false });
  state.responsiveView = "conversation";
  syncResponsiveNavigation();
  document.body.classList.add("dashboard-closed");
  els.runStatus.textContent = "已关闭";
  cancelTranscriptAnimationFrames2();
  resetTranscriptWindow2();
  els.transcript.innerHTML = `
    <div class="empty-state">
      <div class="empty-kicker">Ant Code Dashboard</div>
      <div class="empty-title">Dashboard 已关闭</div>
      <div class="empty-copy">本机 WebUI 服务已经停止，可以关闭这个页面。再次使用时重新运行 ant-code dashboard。</div>
    </div>
  `;
  lockClosedDashboard2();
  announceStatus("Dashboard 已关闭");
}

// src/dashboard/public/structured-data.ts
var INITIAL_TREE_DEPTH = 2;
var MAX_TREE_DEPTH = 12;
var MAX_TREE_ITEMS = 80;
var MAX_TREE_NODES = 400;
var MAX_TABLE_ROWS = 200;
var MAX_TABLE_COLUMNS = 50;
var MAX_CELL_CHARS = 160;
var MAX_COPY_BYTES = 256 * 1024;
function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function asRecord(value) {
  return isRecord(value) ? value : {};
}
function renderStructuredData(kind, source, vendor = {}) {
  const normalized = String(kind ?? "").toLowerCase();
  if (normalized === "json") {
    return renderJson(source);
  }
  if (normalized === "yaml" || normalized === "yml") {
    return renderYaml(source, vendor);
  }
  if (normalized === "csv" || normalized === "tsv") {
    return renderDelimited(source, normalized === "tsv" ? "	" : ",", normalized.toUpperCase());
  }
  return failure("暂不支持这种数据格式");
}
function renderJson(source) {
  try {
    const value = JSON.parse(String(source ?? ""));
    const tree = createTreeRenderer(value);
    return success(`${summaryForValue(value)} · JSON`, tree.html, {
      expandTreeNode: tree.expand
    });
  } catch (error) {
    return failure(`JSON 解析失败：${errorMessage(error)}`);
  }
}
function renderYaml(source, vendor) {
  try {
    const parseYaml = vendor.parseYaml;
    if (typeof parseYaml !== "function") {
      return failure("YAML 渲染器尚未加载");
    }
    const value = parseYaml(String(source ?? ""));
    const tree = createTreeRenderer(value);
    return success(`${summaryForValue(value)} · YAML`, tree.html, {
      expandTreeNode: tree.expand
    });
  } catch (error) {
    return failure(`YAML 解析失败：${errorMessage(error)}`);
  }
}
function renderDelimited(source, delimiter, label) {
  const parsed = parseDelimited(source, delimiter);
  if (!parsed.ok) {
    return failure(`${label} 解析失败：${parsed.error}`);
  }
  const rows = parsed.rows;
  if (rows.length === 0) {
    return success(`0 行 · ${label}`, `<div class="data-empty">没有可预览的数据</div>`);
  }
  const allHeaders = rows[0].map((cell, index) => cell || `列 ${index + 1}`);
  const headers = allHeaders.slice(0, MAX_TABLE_COLUMNS);
  const bodyRows = rows.slice(1, MAX_TABLE_ROWS + 1);
  const rowsTruncated = rows.length - 1 > bodyRows.length;
  const columnsTruncated = allHeaders.length > headers.length;
  const copy = boundedTsv([headers, ...bodyRows.map((row) => row.slice(0, headers.length))]);
  const table = [
    `<div class="data-table-wrap"><table class="data-table"><thead><tr>${headers.map((header) => `<th>${escapeHtml4(truncateCell(header))}</th>`).join("")}</tr></thead><tbody>`,
    bodyRows.map((row) => `<tr>${headers.map((_, index) => `<td>${escapeHtml4(truncateCell(row[index] ?? ""))}</td>`).join("")}</tr>`).join(""),
    `</tbody></table></div>`,
    rowsTruncated ? `<div class="data-note">已显示前 ${bodyRows.length} 行，共 ${rows.length - 1} 行数据。</div>` : "",
    columnsTruncated ? `<div class="data-note">已显示前 ${headers.length} 列，共 ${allHeaders.length} 列。</div>` : "",
    copy.truncated ? `<div class="data-note">复制内容已限制为 ${formatBytes10(MAX_COPY_BYTES)}。</div>` : ""
  ].join("");
  return success(`${rows.length - 1} 行 · ${allHeaders.length} 列 · ${label}`, table, { tsv: copy.text });
}
function createTreeRenderer(root) {
  const deferred = /* @__PURE__ */ new Map();
  let nextDeferredId = 1;
  let renderedNodes = 0;
  function renderValue(value, depth, eagerUntil, ancestors = /* @__PURE__ */ new Set()) {
    if (renderedNodes >= MAX_TREE_NODES) {
      return nodeBudgetNote();
    }
    renderedNodes += 1;
    if (value === null || typeof value !== "object") {
      return `<span class="data-scalar ${scalarClass(value)}">${escapeHtml4(formatScalar(value))}</span>`;
    }
    if (ancestors.has(value)) {
      return `<span class="data-note data-cycle">检测到循环引用，已停止展开。</span>`;
    }
    if (depth >= MAX_TREE_DEPTH) {
      return `<span class="data-note data-depth-limit">已达到 ${MAX_TREE_DEPTH} 层预览上限（${escapeHtml4(summaryForValue(value))}）。</span>`;
    }
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(value);
    if (depth >= eagerUntil) {
      const id = `tree-${nextDeferredId}`;
      nextDeferredId += 1;
      deferred.set(id, { value, depth, ancestors: nextAncestors });
      return `<details class="data-node data-node-deferred" data-tree-node="${id}"><summary>${escapeHtml4(summaryForValue(value))}</summary><div class="data-tree data-tree-placeholder"><span class="data-note">展开后加载下一层。</span></div></details>`;
    }
    return renderNode(value, depth, eagerUntil, nextAncestors, true);
  }
  function renderNode(value, depth, eagerUntil, ancestors, open) {
    const isArray = Array.isArray(value);
    const entries = isArray ? value.map((item, index) => [String(index), item]) : Object.entries(asRecord(value));
    const visible = entries.slice(0, MAX_TREE_ITEMS);
    const rows = [];
    for (const [key, item] of visible) {
      if (renderedNodes >= MAX_TREE_NODES) {
        rows.push(nodeBudgetNote());
        break;
      }
      rows.push(`
        <div class="data-tree-row">
          <span class="data-key">${escapeHtml4(isArray ? `[${key}]` : key)}</span>
          <span class="data-value">${renderValue(item, depth + 1, eagerUntil, ancestors)}</span>
        </div>
      `);
    }
    const overflow = entries.length > visible.length ? `<div class="data-note">还有 ${entries.length - visible.length} 项未渲染。</div>` : "";
    return `<details class="data-node"${open ? " open" : ""}><summary>${escapeHtml4(summaryForValue(value))}</summary><div class="data-tree">${rows.join("")}${overflow}</div></details>`;
  }
  function expand(id) {
    const entry = deferred.get(String(id ?? ""));
    if (!entry) {
      return `<span class="data-note">该数据层已加载或不可用。</span>`;
    }
    deferred.delete(String(id));
    if (renderedNodes >= MAX_TREE_NODES) {
      return nodeBudgetNote();
    }
    const wrapper = renderNode(entry.value, entry.depth, entry.depth + 1, entry.ancestors, false);
    const match = wrapper.match(/<div class="data-tree">([\s\S]*)<\/div><\/details>$/);
    return match ? match[1] : nodeBudgetNote();
  }
  return {
    html: renderValue(root, 0, INITIAL_TREE_DEPTH),
    expand
  };
}
function nodeBudgetNote() {
  return `<span class="data-note data-node-limit">已达到 ${MAX_TREE_NODES} 个节点的预览上限。</span>`;
}
function summaryForValue(value) {
  if (Array.isArray(value)) {
    return `数组 · ${value.length} 项`;
  }
  if (value && typeof value === "object") {
    return `对象 · ${Object.keys(value).length} 字段`;
  }
  return `值 · ${typeof value}`;
}
function scalarClass(value) {
  if (value === null) return "is-null";
  if (typeof value === "number") return "is-number";
  if (typeof value === "boolean") return "is-boolean";
  return "is-string";
}
function formatScalar(value) {
  if (typeof value === "string") {
    return value.length > MAX_CELL_CHARS ? `${value.slice(0, MAX_CELL_CHARS)}...` : `"${value}"`;
  }
  return String(value);
}
function parseDelimited(source, delimiter) {
  const text = String(source ?? "").replace(/\r\n?/g, "\n");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === delimiter) {
      row.push(cell);
      cell = "";
      continue;
    }
    if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += char;
  }
  if (quoted) {
    return { ok: false, error: "引号没有闭合" };
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return { ok: true, rows: rows.filter((item) => item.some((cellValue) => String(cellValue).trim())) };
}
function boundedTsv(rows) {
  const lines = [];
  let bytes = 0;
  let truncated = false;
  for (const row of rows) {
    const line = row.map((cell) => truncateCell(cell).replace(/\t/g, " ").replace(/\r?\n/g, " ")).join("	");
    const separatorBytes = lines.length > 0 ? 1 : 0;
    const lineBytes = utf8Bytes(line);
    if (bytes + separatorBytes + lineBytes > MAX_COPY_BYTES) {
      truncated = true;
      break;
    }
    lines.push(line);
    bytes += separatorBytes + lineBytes;
  }
  return { text: lines.join("\n"), truncated };
}
function utf8Bytes(value) {
  return new TextEncoder().encode(String(value ?? "")).byteLength;
}
function formatBytes10(value) {
  return `${Math.round(value / 1024)} KiB`;
}
function truncateCell(value) {
  const text = String(value ?? "");
  return text.length > MAX_CELL_CHARS ? `${text.slice(0, MAX_CELL_CHARS)}...` : text;
}
function success(summary, html, extra = {}) {
  return { ok: true, summary, html, ...extra };
}
function failure(error) {
  return { ok: false, error, html: `<div class="data-error">${escapeHtml4(error)}</div>` };
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
function escapeHtml4(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// src/dashboard/public/rich-renderers.ts
var vendorPromise = null;
var mermaidCounter = 0;
async function hydrateRichContent(root) {
  hydrateRawToggles(root);
  hydrateImageGalleries(root);
  await hydrateMath(root);
  await hydrateData(root);
  await hydrateMermaid(root);
  hydrateToc(root);
}
function hydrateImageGalleries(root) {
  const parents = new Set(Array.from(root.querySelectorAll(".md-image-button")).map((button) => button.parentElement).filter(Boolean));
  for (const parent of parents) {
    const images = parent.querySelectorAll(":scope > .md-image-button");
    parent.classList.toggle("md-image-gallery", images.length > 1);
  }
}
function hydrateRawToggles(root) {
  root.querySelectorAll(".md-toggle-raw").forEach((button) => {
    if (button.dataset.bound === "true") {
      return;
    }
    button.dataset.bound = "true";
    button.addEventListener("click", () => {
      const frame = button.closest(".md-mermaid-frame, .md-data-frame");
      const raw = frame?.querySelector(".md-raw-source");
      const rendered = frame?.querySelector(".md-mermaid-output, .md-data-output");
      if (!raw || !rendered) {
        return;
      }
      const showingRaw = raw.classList.toggle("hidden");
      rendered.classList.toggle("hidden", !showingRaw);
      button.textContent = showingRaw ? "查看原文" : "查看预览";
    });
  });
}
async function hydrateMath(root) {
  const targets = Array.from(root.querySelectorAll("[data-math-source]")).filter((node) => node.dataset.rendered !== "true");
  if (targets.length === 0) {
    return;
  }
  const vendor = await loadVendor().catch(() => null);
  for (const node of targets) {
    const source = node.dataset.mathSource ?? "";
    const displayMode = node.dataset.mathDisplay === "true";
    const output = displayMode ? node.querySelector(".md-math-output") ?? node : node;
    if (!vendor?.renderMath) {
      markMathFailure(output, source);
      continue;
    }
    try {
      output.innerHTML = vendor.renderMath(source, { displayMode });
      node.dataset.rendered = "true";
    } catch {
      markMathFailure(output, source);
    }
  }
}
async function hydrateData(root) {
  const frames = Array.from(root.querySelectorAll(".md-data-frame")).filter((node) => node.dataset.rendered !== "true");
  if (frames.length === 0) {
    return;
  }
  const vendor = await loadVendor().catch(() => ({}));
  for (const frame of frames) {
    const kind = frame.dataset.dataKind ?? "";
    const raw = frame.querySelector(".md-raw-source code")?.textContent ?? "";
    const output = frame.querySelector(".md-data-output");
    if (!output) {
      continue;
    }
    const result = renderStructuredData(kind, raw, vendor);
    output.innerHTML = result.ok ? `<div class="data-summary">${escapeHtml5(result.summary)}</div>${result.html}${result.tsv ? `<button type="button" class="data-copy" data-copy-tsv="${escapeAttribute6(result.tsv)}">复制为 TSV</button>` : ""}` : result.html;
    bindDeferredTree(output, result.ok ? result.expandTreeNode : void 0);
    frame.dataset.rendered = "true";
    output.querySelectorAll(".data-copy").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(button.dataset.copyTsv ?? "");
          button.textContent = "已复制";
          setTimeout(() => {
            button.textContent = "复制为 TSV";
          }, 1200);
        } catch {
          button.textContent = "复制失败";
          setTimeout(() => {
            button.textContent = "复制为 TSV";
          }, 1400);
        }
      });
    });
  }
}
function bindDeferredTree(root, expandTreeNode) {
  if (typeof expandTreeNode !== "function") {
    return;
  }
  const expand = expandTreeNode;
  root.addEventListener("toggle", (event) => {
    const node = event.target;
    if (!node?.open || !node.classList?.contains("data-node-deferred")) {
      return;
    }
    const placeholder = node.querySelector(":scope > .data-tree-placeholder");
    if (!placeholder) {
      return;
    }
    placeholder.innerHTML = expand(node.dataset.treeNode);
    placeholder.classList.remove("data-tree-placeholder");
    node.classList.remove("data-node-deferred");
    delete node.dataset.treeNode;
  }, true);
}
async function hydrateMermaid(root) {
  const frames = Array.from(root.querySelectorAll(".md-mermaid-output")).filter((node) => node.dataset.rendered !== "true");
  if (frames.length === 0) {
    return;
  }
  const vendor = await loadVendor().catch(() => null);
  for (const output of frames) {
    const source = output.dataset.mermaidSource ?? "";
    if (!vendor?.renderMermaid) {
      markMermaidFailure(output);
      continue;
    }
    try {
      const rendered = await vendor.renderMermaid(source, `dashboard-mermaid-${++mermaidCounter}`);
      output.innerHTML = rendered.svg;
      output.dataset.rendered = "true";
    } catch {
      markMermaidFailure(output);
    }
  }
}
function hydrateToc(root) {
  root.querySelectorAll(".md-toc a").forEach((link) => {
    if (link.dataset.bound === "true") {
      return;
    }
    link.dataset.bound = "true";
    link.addEventListener("click", (event) => {
      const href = link.getAttribute("href") ?? "";
      if (!href.startsWith("#")) {
        return;
      }
      const escapeSelector = globalThis.CSS?.escape;
      const target = root.querySelector(escapeSelector ? `#${escapeSelector(href.slice(1))}` : href);
      if (!target) {
        return;
      }
      event.preventDefault();
      target.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  });
}
function markMathFailure(output, source) {
  output.innerHTML = `<code>${escapeHtml5(source)}</code><span class="rich-error">公式无法渲染</span>`;
}
function markMermaidFailure(output) {
  output.textContent = "流程图无法渲染，可查看原文。";
  output.classList.add("rich-error");
  output.dataset.rendered = "true";
}
function loadVendor() {
  if (!vendorPromise) {
    vendorPromise = import("./vendor/rich-renderers.js");
  }
  return vendorPromise;
}
function escapeHtml5(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function escapeAttribute6(value) {
  return escapeHtml5(value).replace(/`/g, "&#96;");
}

// src/dashboard/public/app-ui10.ts
function bindRichContent2(node, options = {}) {
  node.querySelectorAll("[data-file]").forEach((link) => {
    if (!(link instanceof HTMLElement)) {
      return;
    }
    link.addEventListener("click", () => openFile2(link.dataset.file ?? ""));
  });
  node.querySelectorAll("[data-image-src]").forEach((button) => {
    const rawUrl = imagePreviewUrl10(button.dataset.imageSrc ?? "");
    if (rawUrl) {
      button.dataset.imageRawUrl = rawUrl;
      const image = button.querySelector("img");
      if (image) {
        image.src = rawUrl;
      }
    }
    button.addEventListener("click", () => {
      const imageButtons = Array.from(node.querySelectorAll("[data-image-src]"));
      const items = imageButtons.map((item) => ({
        name: item.dataset.imageAlt || "图片预览",
        rawUrl: item.dataset.imageRawUrl || imagePreviewUrl10(item.dataset.imageSrc ?? "")
      })).filter((item) => item.rawUrl);
      const index = Math.max(0, imageButtons.indexOf(button));
      showImageLightbox2({
        name: button.dataset.imageAlt || "图片预览",
        rawUrl: button.dataset.imageRawUrl || imagePreviewUrl10(button.dataset.imageSrc ?? "")
      }, items, index);
    });
  });
  node.querySelectorAll(".md-copy-code").forEach((button) => {
    button.addEventListener("click", () => copyCodeBlock10(button));
  });
  if (!options.lightweight) {
    hydrateRichContent(node);
  }
}
function linkifyFileTextNodes2(root, basePath = "") {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest("a, button, code, pre")) {
        return NodeFilter.FILTER_REJECT;
      }
      FILE_REFERENCE_PATTERN.lastIndex = 0;
      return FILE_REFERENCE_PATTERN.test(node.nodeValue ?? "") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });
  const nodes = [];
  while (walker.nextNode()) {
    if (walker.currentNode instanceof CharacterData) nodes.push(walker.currentNode);
  }
  for (const textNode of nodes) {
    replaceFileReferences10(textNode, basePath);
  }
}
function replaceFileReferences10(textNode, basePath = "") {
  const text = textNode.nodeValue ?? "";
  const fragment = document.createDocumentFragment();
  let lastIndex = 0;
  FILE_REFERENCE_PATTERN.lastIndex = 0;
  for (const match of text.matchAll(FILE_REFERENCE_PATTERN)) {
    const value = match[0];
    const index = match.index ?? 0;
    if (!isLikelyLocalFileReference10(value)) {
      continue;
    }
    if (index > lastIndex) {
      fragment.append(document.createTextNode(text.slice(lastIndex, index)));
    }
    const button = document.createElement("button");
    button.className = "file-link";
    button.type = "button";
    button.dataset.file = resolveDisplayFilePath10(value, basePath);
    button.textContent = value;
    fragment.append(button);
    lastIndex = index + value.length;
  }
  if (lastIndex < text.length) {
    fragment.append(document.createTextNode(text.slice(lastIndex)));
  }
  textNode.replaceWith(fragment);
}
function isLikelyLocalFileReference10(value) {
  const withoutLine = normalizeFileReferencePath10(value);
  const extension = withoutLine.split(".").pop()?.toLowerCase() ?? "";
  return LOCAL_FILE_EXTENSIONS.has(extension);
}
function resolveDisplayFilePath10(value, basePath = "") {
  const path = String(value ?? "").trim().replace(/\\/g, "/");
  const base = String(basePath ?? "").trim().replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/\/+$/, "");
  if (!path || !base || path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("../")) {
    return path;
  }
  const normalizedPath = path.replace(/^\.\/+/, "");
  if (isWorkspaceRelativeToBase11(normalizedPath, base)) {
    return normalizeRelativePath11(normalizedPath);
  }
  return normalizeRelativePath11(`${base}/${normalizedPath}`);
}
function normalizeFileReferencePath10(value) {
  return String(value ?? "").replace(/:\d+$/, "");
}
function parentDirectory2(filePath) {
  const normalized = String(filePath ?? "").replace(/\\/g, "/");
  const index = normalized.lastIndexOf("/");
  if (index <= 0) {
    return "";
  }
  return normalized.slice(0, index);
}
function filePreviewUrl2(filePath) {
  return apiFileUrl10("/api/files", filePath);
}
function rawFileUrl2(filePath) {
  return apiFileUrl10("/api/files/raw", filePath);
}
function apiFileUrl10(endpoint, filePath) {
  const params = new URLSearchParams();
  params.set("path", normalizeFileReferencePath10(filePath));
  if (state.currentSessionId) {
    params.set("sessionId", state.currentSessionId);
  }
  return `${endpoint}?${params.toString()}`;
}
function imagePreviewUrl10(src) {
  const value = String(src ?? "").trim();
  if (!value) {
    return "";
  }
  if (/^data:/i.test(value)) {
    return isSafeInlineBitmapUrl10(value) ? value : "";
  }
  if (/^https?:\/\//i.test(value)) {
    return "";
  }
  if (value.startsWith("/api/files/raw?")) {
    return value;
  }
  if (value.startsWith("/")) {
    return "";
  }
  return rawFileUrl2(value.replace(/^\.\//, ""));
}
function isSafeInlineBitmapUrl10(value) {
  const match = String(value ?? "").match(/^data:image\/(png|jpeg|gif|webp);base64,([a-z0-9+/]+={0,2})$/i);
  if (!match || match[2].length % 4 !== 0) {
    return false;
  }
  const padding = match[2].endsWith("==") ? 2 : match[2].endsWith("=") ? 1 : 0;
  const decodedBytes = match[2].length / 4 * 3 - padding;
  return decodedBytes > 0 && decodedBytes <= 2 * 1024 * 1024;
}
function normalizeRelativePath11(value) {
  const stack = [];
  for (const part of String(value ?? "").split("/")) {
    if (!part || part === ".") {
      continue;
    }
    if (part === "..") {
      if (stack.length > 0 && stack[stack.length - 1] !== "..") {
        stack.pop();
      } else {
        stack.push(part);
      }
      continue;
    }
    stack.push(part);
  }
  return stack.join("/");
}
function isWorkspaceRelativeToBase11(value, basePath = "") {
  const firstBaseSegment = String(basePath ?? "").split("/").filter(Boolean)[0];
  return Boolean(firstBaseSegment) && String(value ?? "").startsWith(`${firstBaseSegment}/`);
}
async function copyCodeBlock10(button) {
  const frame = button.closest(".md-code-frame");
  const text = frame?.querySelector("code")?.textContent ?? "";
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "已复制";
    setTimeout(() => {
      button.textContent = "复制";
    }, 1200);
  } catch {
    button.textContent = "复制失败";
    setTimeout(() => {
      button.textContent = "复制";
    }, 1400);
  }
}
function previewText9(value, max = 120) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  const limit = Number(max);
  const maxLength = Number.isFinite(limit) && limit > 0 ? limit : 120;
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 3)}...`;
}
function formatNumber2(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "0";
  return number.toLocaleString();
}
function formatBytes2(value) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function escapeAttribute(value) {
  return escapeHtml(value);
}
function formatTime(value) {
  if (!value) return "";
  const date = new Date(typeof value === "number" || value instanceof Date ? value : String(value));
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString();
}
function formatRelativeTime5(value) {
  if (!value) {
    return "";
  }
  const time = new Date(typeof value === "number" || value instanceof Date ? value : String(value)).getTime();
  if (!Number.isFinite(time)) {
    return "";
  }
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1e3));
  if (seconds < 60) {
    return `${seconds}s 前`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m 前`;
  }
  const hours = Math.floor(minutes / 60);
  return `${hours}h 前`;
}

// src/dashboard/public/app.ts
await init3();
export {
  CURRENT_SESSION_STORAGE_KEY,
  DASHBOARD_API_VERSION,
  DASHBOARD_CLIENT_STORAGE_KEY,
  DASHBOARD_INTERRUPT_TIMEOUT_MS,
  DASHBOARD_LIFECYCLE_TIMEOUT_MS,
  DASHBOARD_REQUEST_TIMEOUT_MS,
  DASHBOARD_SHUTDOWN_TIMEOUT_MS,
  DASHBOARD_TURN_START_TIMEOUT_MS,
  DOCUMENT_EXTENSIONS,
  EVENT_CONNECT_TIMEOUT_MS,
  EVENT_RECONNECT_MAX_ATTEMPTS,
  EVENT_STALE_AFTER_MS,
  FILE_REFERENCE_PATTERN,
  FOCUSABLE_SELECTOR,
  IMAGE_EXTENSIONS,
  LOCAL_FILE_EXTENSIONS,
  MANUAL_AGENT_MODEL_VALUE,
  MAX_DOCUMENT_ATTACHMENTS,
  MAX_DOCUMENT_ATTACHMENT_BYTES,
  MAX_IMAGE_ATTACHMENTS,
  MAX_IMAGE_ATTACHMENT_BYTES,
  MODE_DESCRIPTIONS,
  PREVIEW_WIDTH_DEFAULT,
  PREVIEW_WIDTH_MAX,
  PREVIEW_WIDTH_MIN,
  PREVIEW_WIDTH_STORAGE_KEY,
  PREVIEW_WORKSPACE_MIN,
  TRANSCRIPT_DOM_LIMIT,
  activateModal,
  activateQuestionReviewBackground9 as activateQuestionReviewBackground,
  addAttachmentFiles,
  adoptGoalRunResult3 as adoptGoalRunResult,
  agentModelPickerHtml6 as agentModelPickerHtml,
  agentModelTiersSummary8 as agentModelTiersSummary,
  agentSettingsHtml6 as agentSettingsHtml,
  announceStatus,
  apiFileUrl10 as apiFileUrl,
  appendActivity,
  appendAgentModelOptions7 as appendAgentModelOptions,
  appendAssistantDraft4 as appendAssistantDraft,
  appendContextBoundary4 as appendContextBoundary,
  appendMessage4 as appendMessage,
  appendMessageAttachmentChips,
  appendPlainDraftDelta3 as appendPlainDraftDelta,
  appendTranscriptNode4 as appendTranscriptNode,
  applyGatewayDiscoveredModel7 as applyGatewayDiscoveredModel,
  applyGoalSnapshot,
  applyIdleRunStatus,
  applyPendingReasoningCapabilities6 as applyPendingReasoningCapabilities,
  applyProbedModel6 as applyProbedModel,
  applyReasoningCapabilityCandidate7 as applyReasoningCapabilityCandidate,
  applySessionFiles,
  applySuggestedGatewayUrl6 as applySuggestedGatewayUrl,
  armEventConnectTimer4 as armEventConnectTimer,
  armEventStaleTimer4 as armEventStaleTimer,
  attachmentPayload,
  attachmentSignature,
  backgroundCancelKey4 as backgroundCancelKey,
  backgroundSubagentCancellable5 as backgroundSubagentCancellable,
  backgroundSubagentCompactLabel5 as backgroundSubagentCompactLabel,
  backgroundSubagentCounts5 as backgroundSubagentCounts,
  backgroundSubagentDisplayStatus5 as backgroundSubagentDisplayStatus,
  backgroundSubagentMeta5 as backgroundSubagentMeta,
  backgroundSubagentTitle5 as backgroundSubagentTitle,
  backgroundSubagentVisible5 as backgroundSubagentVisible,
  beginEventTurn4 as beginEventTurn,
  beginPreviewResize3 as beginPreviewResize,
  beginScopedRequest,
  bindEvents3 as bindEvents,
  bindRichContent2 as bindRichContent,
  bindTableLightboxControls2 as bindTableLightboxControls,
  bindThreadScrollbar,
  bootstrapDashboard2 as bootstrapDashboard,
  bootstrapFailurePresentation2 as bootstrapFailurePresentation,
  cancelBackgroundSubagent3 as cancelBackgroundSubagent,
  cancelQuestion,
  cancelQueuedTurn,
  cancelScheduledAnimationFrame2 as cancelScheduledAnimationFrame,
  cancelScopedRequest,
  cancelTranscriptAnimationFrames2 as cancelTranscriptAnimationFrames,
  canonicalSettingsField6 as canonicalSettingsField,
  captureTranscriptViewportAnchor4 as captureTranscriptViewportAnchor,
  changedSettingsFields6 as changedSettingsFields,
  clampedPreviewWidth3 as clampedPreviewWidth,
  classifyComposerFile,
  clearAssistantDraftTimers2 as clearAssistantDraftTimers,
  clearAssistantDrafts4 as clearAssistantDrafts,
  clearAttachments,
  clearBackgroundSubagentStatus4 as clearBackgroundSubagentStatus,
  clearBootstrapStatus2 as clearBootstrapStatus,
  clearContentSearch,
  clearEventConnectTimer4 as clearEventConnectTimer,
  clearEventReconnectTimer4 as clearEventReconnectTimer,
  clearEventStaleTimer4 as clearEventStaleTimer,
  clearModelConfigFailure7 as clearModelConfigFailure,
  clearPendingGuide,
  clearPermissionWaitActivity,
  clearReasoningCapabilityControls7 as clearReasoningCapabilityControls,
  clearTranscript,
  closeActiveModal,
  closeEventSource4 as closeEventSource,
  collapseAssistantDrafts4 as collapseAssistantDrafts,
  collapseCompletedActivities4 as collapseCompletedActivities,
  collectModalBackground,
  columnLabel2 as columnLabel,
  commitModelContextInput,
  compactResultLine9 as compactResultLine,
  composerHasOutboundContent,
  composerHeightFor3 as composerHeightFor,
  configMutationMetadata6 as configMutationMetadata,
  configRevisionConflictMessage8 as configRevisionConflictMessage,
  configScope6 as configScope,
  configuredReasoningEffort5 as configuredReasoningEffort,
  confirmTrust9 as confirmTrust,
  connectEvents4 as connectEvents,
  contextActionRequestOptions9 as contextActionRequestOptions,
  contextBoundaryText5 as contextBoundaryText,
  contextSummaryLine4 as contextSummaryLine,
  copyCodeBlock10 as copyCodeBlock,
  copyProjectPath,
  copySessionId,
  createActivityCardNode,
  createInterruptedDraftNode,
  createMessageNode4 as createMessageNode,
  createThinkingProcessNode,
  currentGatewayCatalogModels7 as currentGatewayCatalogModels,
  currentGatewayProbeResult7 as currentGatewayProbeResult,
  currentGatewayProfile6 as currentGatewayProfile,
  currentImageFiles2 as currentImageFiles,
  currentModelInfo5 as currentModelInfo,
  currentModelSelection5 as currentModelSelection,
  currentSessionNeedsModelSelection,
  currentWorkflowItem4 as currentWorkflowItem,
  dashboardClientId,
  dashboardCsrfToken2 as dashboardCsrfToken,
  dashboardFetch2 as dashboardFetch,
  dashboardJsonHeaders2 as dashboardJsonHeaders,
  dashboardPayloadError2 as dashboardPayloadError,
  dashboardRequestId,
  dataLanguageForExtension2 as dataLanguageForExtension,
  deactivateModal,
  deactivateQuestionReviewBackground9 as deactivateQuestionReviewBackground,
  defaultGoalMaxAutoContinues3 as defaultGoalMaxAutoContinues,
  deleteGatewayProfile6 as deleteGatewayProfile,
  deleteJson,
  deleteModel6 as deleteModel,
  deleteSession,
  disconnectEvents,
  documentAttachmentLine,
  documentChipLabel,
  els,
  emptyBackgroundSubagent,
  emptyGoalSnapshot3 as emptyGoalSnapshot,
  emptySessionStatus,
  emptyStateCopy,
  enableGoalWithObjective3 as enableGoalWithObjective,
  ensureEventsConnected,
  ensureReasoningEffortOptions7 as ensureReasoningEffortOptions,
  environmentGatewayDefaultNote6 as environmentGatewayDefaultNote,
  errorMessageOf,
  escapeAttribute,
  escapeHtml,
  eventElement,
  eventTargetOf,
  fencedDataForFile2 as fencedDataForFile,
  filePreviewUrl2 as filePreviewUrl,
  finishPreviewResize3 as finishPreviewResize,
  finishQuestionSubmission9 as finishQuestionSubmission,
  finishScopedRequest,
  firstFiniteNumber9 as firstFiniteNumber,
  firstVisionModelId6 as firstVisionModelId,
  focusModalInitialTarget,
  focusTrapTarget,
  followTranscript2 as followTranscript,
  followingAssistantText,
  formatBytes2 as formatBytes,
  formatContextUsage5 as formatContextUsage,
  formatNumber2 as formatNumber,
  formatRelativeTime5 as formatRelativeTime,
  formatTime,
  formatTokenCount9 as formatTokenCount,
  gatewayCredentialAction7 as gatewayCredentialAction,
  gatewayProfileById5 as gatewayProfileById,
  gatewayProfileReadonlyLabel6 as gatewayProfileReadonlyLabel,
  gatewayRetryChipText5 as gatewayRetryChipText,
  gatewaySourceNote6 as gatewaySourceNote,
  gatewaySummary8 as gatewaySummary,
  gatewayUrlHint6 as gatewayUrlHint,
  gatewayUrlPlaceholder6 as gatewayUrlPlaceholder,
  getJson,
  guideButtonDisabled9 as guideButtonDisabled,
  guideButtonText9 as guideButtonText,
  guideButtonVisible9 as guideButtonVisible,
  guideCopy9 as guideCopy,
  guideSource,
  guideTurn,
  guideTurnFromQueue9 as guideTurnFromQueue,
  handleActivity4 as handleActivity,
  handleAgentModelSelection6 as handleAgentModelSelection,
  handleBackgroundSubagentActivity4 as handleBackgroundSubagentActivity,
  handleDashboardEvent4 as handleDashboardEvent,
  handleGlobalKeydown,
  handleLocalFileOpenClick,
  handleModelConfigChange3 as handleModelConfigChange,
  handleModelConfigInput3 as handleModelConfigInput,
  handleModelConfigModelIdChanged6 as handleModelConfigModelIdChanged,
  handleModelConfigPanelClick3 as handleModelConfigPanelClick,
  handleModelContextKeydown,
  handleModelPanelChange3 as handleModelPanelChange,
  handleModelPanelClick3 as handleModelPanelClick,
  handleModelStatusActivate3 as handleModelStatusActivate,
  handleModelStatusKeydown3 as handleModelStatusKeydown,
  handlePermissionModeKeydown3 as handlePermissionModeKeydown,
  handlePreviewResizeKeydown3 as handlePreviewResizeKeydown,
  handleReasoningEffortChange3 as handleReasoningEffortChange,
  handleResponsiveFileNavigation3 as handleResponsiveFileNavigation,
  handleScheduleAction,
  handleSessionAction,
  handleSettingsClick3 as handleSettingsClick,
  handleSettingsFormChange3 as handleSettingsFormChange,
  handleSettingsRailClick3 as handleSettingsRailClick,
  handleTranscriptScroll3 as handleTranscriptScroll,
  hasAgentModelTiers8 as hasAgentModelTiers,
  hideApproval,
  hideContextConfirm,
  hideEmptyState2 as hideEmptyState,
  hideGoalConfirm,
  hideGoalTextPanel,
  hideLightbox,
  hideModelConfigPanel,
  hideModelPanel,
  hidePermissionConfirm,
  hideQuestion,
  hideSettingsWorkspace,
  hideShutdownPanel,
  idleRunStatus4 as idleRunStatus,
  imageAttachmentLine2 as imageAttachmentLine,
  imageMimeFromName,
  imagePreviewUrl10 as imagePreviewUrl,
  importModelSource,
  init3 as init,
  initialSessionId,
  initializeAgentModelPickerSnapshot6 as initializeAgentModelPickerSnapshot,
  initializeSettingsFormTracking6 as initializeSettingsFormTracking,
  interruptTurn,
  interruptedDraftDisplayText,
  interruptedDraftLabel,
  isAbortError,
  isBackgroundSubagentActivity4 as isBackgroundSubagentActivity,
  isConfigRevisionConflict8 as isConfigRevisionConflict,
  isCurrentModelConfigRequest7 as isCurrentModelConfigRequest,
  isCurrentScopedRequest,
  isDisabledReasoningEffort7 as isDisabledReasoningEffort,
  isDuplicateDraftText9 as isDuplicateDraftText,
  isExhibitFile,
  isInterruptError4 as isInterruptError,
  isInterruptedDraftMessage,
  isLikelyLocalFileReference10 as isLikelyLocalFileReference,
  isMeaningfulCompletedActivity5 as isMeaningfulCompletedActivity,
  isPlainObject,
  isProtectedTranscriptNode4 as isProtectedTranscriptNode,
  isRecoverableToolFailure,
  isSafeInlineBitmapUrl10 as isSafeInlineBitmapUrl,
  isSteerDraftMessage,
  isSteerDraftReason,
  isThinkingProcessMessage,
  isTranscriptNearBottom2 as isTranscriptNearBottom,
  isWorkspaceRelativeToBase11 as isWorkspaceRelativeToBase,
  keepInterruptedAssistantDrafts,
  latestBackgroundSessionId,
  lifecycleActivitySummary2 as lifecycleActivitySummary,
  linkifyFileTextNodes2 as linkifyFileTextNodes,
  liveStatusTitle5 as liveStatusTitle,
  loadOlderTranscript,
  loadSchedules,
  loadSessions,
  loadTrust,
  localOpenButtonHtml,
  localizedReasoningEffortLabel8 as localizedReasoningEffortLabel,
  lockClosedDashboard2 as lockClosedDashboard,
  managedFieldHtml6 as managedFieldHtml,
  manualAgentModelIds7 as manualAgentModelIds,
  markCurrentModel,
  markEventConnectionAlive4 as markEventConnectionAlive,
  markInterruptedDraftNode,
  markModelConfigCredentialChanged6 as markModelConfigCredentialChanged,
  markModelConfigEndpointChanged6 as markModelConfigEndpointChanged,
  markReasoningCapabilityManual6 as markReasoningCapabilityManual,
  maxVisibleColumns2 as maxVisibleColumns,
  mergeGatewayConfig8 as mergeGatewayConfig,
  messageDisplayText2 as messageDisplayText,
  messageText2 as messageText,
  modalFocusableElements,
  modelCapabilityLabels6 as modelCapabilityLabels,
  modelConfigAgentModelsSnapshot6 as modelConfigAgentModelsSnapshot,
  modelConfigEndpointChanged7 as modelConfigEndpointChanged,
  modelConfigGatewayProfile7 as modelConfigGatewayProfile,
  modelDisplayName8 as modelDisplayName,
  modelSaveTargetLabel8 as modelSaveTargetLabel,
  modelSettingsHtml6 as modelSettingsHtml,
  modelSourceLabel5 as modelSourceLabel,
  modelSourceOf,
  modelStatusHtml5 as modelStatusHtml,
  moveLightbox,
  networkModeOptionHtml6 as networkModeOptionHtml,
  networkSettingsHtml6 as networkSettingsHtml,
  newTask,
  nonNegativeInteger5 as nonNegativeInteger,
  normalizeAgentModelTiers,
  normalizeAgentRouting,
  normalizeAttachmentMetadata2 as normalizeAttachmentMetadata,
  normalizeChangeStats5 as normalizeChangeStats,
  normalizeComparableText4 as normalizeComparableText,
  normalizeConfigSource8 as normalizeConfigSource,
  normalizeDashboardSettings3 as normalizeDashboardSettings,
  normalizeFileReferencePath10 as normalizeFileReferencePath,
  normalizeGatewayConfig,
  normalizeGatewayProbeModels7 as normalizeGatewayProbeModels,
  normalizeGatewayProfiles,
  normalizeLifecycleActivity2 as normalizeLifecycleActivity,
  normalizeModelSource8 as normalizeModelSource,
  normalizeModels,
  normalizeReasoningDiscovery7 as normalizeReasoningDiscovery,
  normalizeReasoningEfforts6 as normalizeReasoningEfforts,
  normalizeRelativePath11 as normalizeRelativePath,
  normalizeScopedDefaultSelection8 as normalizeScopedDefaultSelection,
  normalizeTablePreview2 as normalizeTablePreview,
  normalizeVisionAgent,
  normalizeWorkflowStatus4 as normalizeWorkflowStatus,
  normalizedReasoningEffort7 as normalizedReasoningEffort,
  normalizedResponsiveView3 as normalizedResponsiveView,
  observeRunStatus3 as observeRunStatus,
  officePreviewBodyHtml2 as officePreviewBodyHtml,
  officePreviewMeta2 as officePreviewMeta,
  openContentSearchHit,
  openFile2 as openFile,
  openLocalFile,
  openSession,
  parentDirectory2 as parentDirectory,
  permissionIndexForKey3 as permissionIndexForKey,
  pickExhibitFile,
  postJson,
  precedingToolActivities,
  previewText9 as previewText,
  previewWidthBounds3 as previewWidthBounds,
  primaryLiveActivity5 as primaryLiveActivity,
  probeGateway6 as probeGateway,
  probeModelCapabilities6 as probeModelCapabilities,
  probeUncertainVisionCapability,
  protocolDisplayName6 as protocolDisplayName,
  providerModelKey6 as providerModelKey,
  questionChoiceButton9 as questionChoiceButton,
  questionResolutionText4 as questionResolutionText,
  rawFileUrl2 as rawFileUrl,
  readDocumentAttachment,
  readHighPerformanceMode,
  readImageAttachment,
  reasoningCapabilityCandidate7 as reasoningCapabilityCandidate,
  reasoningCapabilityIsActionable7 as reasoningCapabilityIsActionable,
  reasoningCapabilityStatusText7 as reasoningCapabilityStatusText,
  reasoningDiscoveryStatusText7 as reasoningDiscoveryStatusText,
  reasoningEffortCatalog6 as reasoningEffortCatalog,
  reasoningEffortFallbackLabel8 as reasoningEffortFallbackLabel,
  reasoningEffortLabel8 as reasoningEffortLabel,
  reconcileBackgroundSubagentSnapshot,
  reconnectEventsManually3 as reconnectEventsManually,
  recoverableToolFailureTitle,
  refreshConfigRevisionsAfterConflict8 as refreshConfigRevisionsAfterConflict,
  refreshNewTaskModelState,
  refreshSettingsConfiguration5 as refreshSettingsConfiguration,
  reliabilitySettingsHtml6 as reliabilitySettingsHtml,
  rememberCurrentSession,
  rememberEventCursor,
  rememberNewTaskModelState,
  rememberQuestionDraft9 as rememberQuestionDraft,
  removeLiveActivity5 as removeLiveActivity,
  removeTranscriptHistoryStatus4 as removeTranscriptHistoryStatus,
  renderAgentModelPickers6 as renderAgentModelPickers,
  renderApprovalPanel,
  renderAssistantDraft5 as renderAssistantDraft,
  renderAttachmentStrip,
  renderBackgroundSubagentStatus5 as renderBackgroundSubagentStatus,
  renderBootstrapFailure2 as renderBootstrapFailure,
  renderBootstrapLoading2 as renderBootstrapLoading,
  renderCompactTableHtml2 as renderCompactTableHtml,
  renderComposerStatus3 as renderComposerStatus,
  renderContentSearchResults,
  renderExpandedTableHtml2 as renderExpandedTableHtml,
  renderFiles,
  renderFinalAssistantBody3 as renderFinalAssistantBody,
  renderGatewayProbeResult6 as renderGatewayProbeResult,
  renderGoalControls2 as renderGoalControls,
  renderGoalStatusBar3 as renderGoalStatusBar,
  renderGuideFeedback9 as renderGuideFeedback,
  renderLightboxImage2 as renderLightboxImage,
  renderLinkedText2 as renderLinkedText,
  renderMessageText2 as renderMessageText,
  renderModelConfigFailure7 as renderModelConfigFailure,
  renderModelConfigPanel5 as renderModelConfigPanel,
  renderModelPanel5 as renderModelPanel,
  renderOfficePreview2 as renderOfficePreview,
  renderQuestionPanel9 as renderQuestionPanel,
  renderQueueItem9 as renderQueueItem,
  renderQueuePanel,
  renderReasoningCapabilityStatus6 as renderReasoningCapabilityStatus,
  renderSessionFailure,
  renderSessions,
  renderSettingsFeedbackInPlace6 as renderSettingsFeedbackInPlace,
  renderSettingsView3 as renderSettingsView,
  renderSheetCellHtml2 as renderSheetCellHtml,
  renderSheetPreviewHtml2 as renderSheetPreviewHtml,
  renderShutdownActivity2 as renderShutdownActivity,
  renderTableHtml2 as renderTableHtml,
  renderTablePreview2 as renderTablePreview,
  renderTranscriptHistoryStatus4 as renderTranscriptHistoryStatus,
  renderTranscriptMessages,
  renderTranscriptWindowMarker4 as renderTranscriptWindowMarker,
  renderTrustPanel,
  renderWorkflowPanel4 as renderWorkflowPanel,
  renderWorkflowStrip2 as renderWorkflowStrip,
  replaceFileReferences10 as replaceFileReferences,
  requestGoalMode3 as requestGoalMode,
  requestPermissionMode3 as requestPermissionMode,
  resetEventReplayState,
  resetLiveStatus,
  resetPreview,
  resetTranscriptWindow2 as resetTranscriptWindow,
  resetTurnChangeStats,
  resizePromptInput,
  resolveApproval,
  resolveAtomicModelSelection8 as resolveAtomicModelSelection,
  resolveAttachedFilePath,
  resolveDisplayFilePath10 as resolveDisplayFilePath,
  responseJson2 as responseJson,
  responsiveLayoutMode3 as responsiveLayoutMode,
  restoreBackgroundSnapshot,
  restoreInitialSession,
  restoreModalAttribute,
  restoreNewTaskModelState,
  restorePreviewWidth3 as restorePreviewWidth,
  restoreTranscriptNodeAnchor4 as restoreTranscriptNodeAnchor,
  restoreTranscriptViewportAnchor4 as restoreTranscriptViewportAnchor,
  returnToQuestion,
  revealContentSearchHit,
  revealInteractionPanel9 as revealInteractionPanel,
  reviewQuestionConversation9 as reviewQuestionConversation,
  runContextAction9 as runContextAction,
  saveAgentRoutingForm,
  saveDefaultModelSelection6 as saveDefaultModelSelection,
  saveDraftHighPerformanceMode,
  saveHighPerformanceMode,
  saveModelConfig3 as saveModelConfig,
  saveScheduleForm,
  saveSettingsConfig3 as saveSettingsConfig,
  saveSourceAgentForm,
  scheduleAnimationFrameOnce2 as scheduleAnimationFrameOnce,
  scheduleDraftRender5 as scheduleDraftRender,
  scheduleEventReconnect4 as scheduleEventReconnect,
  scheduleSessionsRefresh,
  scheduleSettingsHtml,
  scheduleThinkingCapabilityProbe,
  scheduleUncertainVisionProbe,
  scopedDefaultModelLabel6 as scopedDefaultModelLabel,
  scrollTranscript,
  searchSessionContent,
  selectTranscriptNodesToRemove3 as selectTranscriptNodesToRemove,
  sendPrompt,
  sessionMatchesQuery,
  sessionMeta,
  sessionStatusView,
  sessionsNeedRefresh,
  setConnectionState2 as setConnectionState,
  setFormControlsSaving6 as setFormControlsSaving,
  setLiveTitle,
  setModelConfigFormSaving7 as setModelConfigFormSaving,
  setPendingGuide,
  setPermissionMode2 as setPermissionMode,
  setPreviewWidth,
  setProjectPath,
  setResponsiveSurfaceInert3 as setResponsiveSurfaceInert,
  setResponsiveView,
  setSessionsRefreshState,
  setSettingsFormSaving6 as setSettingsFormSaving,
  setSidebarCollapsed,
  setTranscriptPaging,
  setVisionCapabilityState,
  settingsControlValue6 as settingsControlValue,
  settingsDisabled6 as settingsDisabled,
  settingsFeedbackHtml6 as settingsFeedbackHtml,
  settingsFormActions6 as settingsFormActions,
  settingsGatewayProfileHtml6 as settingsGatewayProfileHtml,
  settingsInspectedGatewayProfile6 as settingsInspectedGatewayProfile,
  settingsModelHtml6 as settingsModelHtml,
  settingsSectionHeading6 as settingsSectionHeading,
  settingsToggleHtml6 as settingsToggleHtml,
  shouldFollowTranscript2 as shouldFollowTranscript,
  shouldKeepGuideFeedback4 as shouldKeepGuideFeedback,
  shouldSkipDashboardEvent4 as shouldSkipDashboardEvent,
  showApproval4 as showApproval,
  showContextConfirm3 as showContextConfirm,
  showError,
  showGoalConfirm3 as showGoalConfirm,
  showGoalTextPanel3 as showGoalTextPanel,
  showImageLightbox2 as showImageLightbox,
  showModelConfigPanel5 as showModelConfigPanel,
  showNotice2 as showNotice,
  showPermissionConfirm3 as showPermissionConfirm,
  showQuestion4 as showQuestion,
  showSettingsWorkspace3 as showSettingsWorkspace,
  showShutdownPanel3 as showShutdownPanel,
  showTableLightbox2 as showTableLightbox,
  showTrustPanel,
  shutdownDashboard3 as shutdownDashboard,
  shutdownRequestBody2 as shutdownRequestBody,
  shutdownResultIsClosed2 as shutdownResultIsClosed,
  sourceBadge8 as sourceBadge,
  sourceLabel6 as sourceLabel,
  stableTurnRequest,
  state,
  statusUrl,
  submitGoalAction3 as submitGoalAction,
  submitQuestion9 as submitQuestion,
  summarizeWorkflow4 as summarizeWorkflow,
  switchModel6 as switchModel,
  switchReasoningEffort8 as switchReasoningEffort,
  syncAgentModelPickersForEndpoint7 as syncAgentModelPickersForEndpoint,
  syncEmptyStateCopy,
  syncFileListSelection,
  syncGatewayUrlHint6 as syncGatewayUrlHint,
  syncGuideButton,
  syncPendingGuideFromQueue4 as syncPendingGuideFromQueue,
  syncPreviewResizeHandle3 as syncPreviewResizeHandle,
  syncReasoningDefaultOptions6 as syncReasoningDefaultOptions,
  syncResponsiveNavigation,
  syncSettingsRail6 as syncSettingsRail,
  syncThreadScrollbar,
  syncTranscriptFollowState2 as syncTranscriptFollowState,
  syncVisionCheckboxForModel,
  syncVisualViewport3 as syncVisualViewport,
  tablePreviewMeta2 as tablePreviewMeta,
  tableTruncationNote2 as tableTruncationNote,
  testCatalogModel,
  toggleLiveStatusDetails3 as toggleLiveStatusDetails,
  toggleModelPanel5 as toggleModelPanel,
  toggleQuestionChoice9 as toggleQuestionChoice,
  toggleSidebar,
  toolActivityCoveredByProcess,
  toolBarMark,
  toolBarTone,
  transcriptFirstContentNode4 as transcriptFirstContentNode,
  transcriptMessageAttachments,
  transcriptNodeTop4 as transcriptNodeTop,
  transcriptRetentionOptionsHtml6 as transcriptRetentionOptionsHtml,
  transcriptSettingsHtml6 as transcriptSettingsHtml,
  trimNumber9 as trimNumber,
  trimTranscriptWindow4 as trimTranscriptWindow,
  uniqueAgentModelCandidates7 as uniqueAgentModelCandidates,
  unresolvedModelStatusHtml5 as unresolvedModelStatusHtml,
  updateActivityCardNode,
  updateAgentModelPickerManualStatus6 as updateAgentModelPickerManualStatus,
  updateConfigRevisions,
  updateContextActions2 as updateContextActions,
  updateLiveActivity5 as updateLiveActivity,
  updateLiveStatus4 as updateLiveStatus,
  updatePreviewResize3 as updatePreviewResize,
  updateRunStatusForBackground5 as updateRunStatusForBackground,
  updateRunStatusTone3 as updateRunStatusTone,
  updateSendButton,
  updateSessionStatus,
  updateTranscriptJump,
  updateTurnChangeStats,
  upsertToolActivityCard,
  userMessageDisplayText2 as userMessageDisplayText,
  userTranscriptDisplayText,
  visibleActivityFiles,
  workflowItem4 as workflowItem,
  workflowSection4 as workflowSection
};
