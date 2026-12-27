const DELIVERY_LABELS = {
  coordinated: "协作", code: "代码", public_content: "对外成稿", subagent_test: "子智能体测试", routine: "日常任务"
};
const WORK_REASONS = {
  bounded: "范围明确，可直接验证", investigate: "需要定位原因", extended: "需要完整工作流", impact: "需核验关键行为与兼容性"
};
const DELEGATION_REASONS = {
  parallel: "分头核对独立证据", review: "需要独立复核", specialist: "需要专项能力",
  requested: "用户指定子智能体", forbid: "用户要求独立完成"
};
export const DELIVERY_TYPES = Object.keys(DELIVERY_LABELS);
export type DeliveryType = keyof typeof DELIVERY_LABELS;
export type TaskRoute = {
  work?: keyof typeof WORK_REASONS;
  delegation?: keyof typeof DELEGATION_REASONS;
  summarize: boolean;
  continuity: boolean;
};
type RoutedTask = { mode: "quick" | "high"; route?: TaskRoute; delivery?: DeliveryType; cloneId?: string };
export const ROUTING_FIELDS = {
  work: { type: "string", enum: Object.keys(WORK_REASONS), description: "按本次工作选择。范围明确且能直接核对用 bounded，原因待查 investigate，完整流程 extended，改变权限、数据或对外契约 impact。" },
  delegation: { type: "string", enum: Object.keys(DELEGATION_REASONS), description: "默认省略。禁止委派用 forbid。仅独立并行取证 parallel、独立复核 review、专项能力 specialist 或用户明确要求子智能体 requested 时分工。" },
  assignment: { type: "string", description: "协作时写另一方应交付的具体证据及用途。普通读改测无需分工。" },
  summarize: { type: "boolean", description: "需要汇报模型另行整理长材料才填 true。直接交付、原文和代码省略。" }
};

export function resolveCloneRoute() {
  return { delivery: "routine" as const, mode: "quick" as const, label: "克隆体维护", reason: "克隆体维护任务", route: undefined };
}

function keyOf<T extends Record<string, string>>(values: T, value: unknown) {
  return typeof value === "string" && Object.hasOwn(values, value) ? value as keyof T : undefined;
}

function unquoted(value: string) {
  return value.replace(/“[^”]*”|「[^」]*」|‘[^’]*’|"[^"]*"|\x60[^\x60]*\x60/gu, "");
}

export function forbidsDelegation(text: string) {
  return /(?:不要|不必|不用|不准|禁止|别|无需|不得|不允许)\s*(?:(?:再|实际|去|用|使用|派|调用|启动|运行|测试|验证|派发|创建|任何|一个)\s*)*(?:子智能体|子代理|委派|分派)|(?:do not|don't|never|without|no)\s+(?:(?:use|using|launch|run|start|test|any|a)\s+)*(?:sub-?agents?\b|delegat)/iu.test(unquoted(text));
}

export function resolveDeliveryRoute(delivery: unknown, objective = "", input: Record<string, unknown> = {},
  options: { named?: boolean; previous?: RoutedTask; userText?: string } = {}) {
  let type = keyOf(DELIVERY_LABELS, delivery);
  if (!type) throw new Error("派发时需要识别任务的交付类型。");
  const work = keyOf(WORK_REASONS, input.work);
  const forbid = input.delegation === "forbid" || forbidsDelegation(objective) ||
    (options.userText && forbidsDelegation(options.userText));
  const probe = /(?:测试(?:一下)?|验证|试跑|启动)\s*(?:一个|一次)?\s*子智能体|子智能体(?:运行)?测试|(?:test|smoke-test)\s+(?:a\s+|the\s+)?subagents?\b/iu;
  const quotedProbe = options.userText && probe.test(options.userText) && !probe.test(unquoted(options.userText));
  if (type === "routine" && !work && !forbid && !quotedProbe && probe.test(unquoted(objective))) type = "subagent_test";
  if (quotedProbe && type === "subagent_test") type = "routine";
  if (forbid && type === "subagent_test") type = "routine";
  let delegation = keyOf(DELEGATION_REASONS, input.delegation);
  if (forbid) delegation = "forbid";
  else if (type === "subagent_test") delegation = "requested";
  else if (delegation !== "requested" && !(typeof input.assignment === "string" && input.assignment.trim())) {
    delegation = !work && type === "coordinated" ? "parallel" : undefined;
  }
  const collaborate = Boolean(delegation && delegation !== "forbid");
  const quick = !options.named && !collaborate && (work === "bounded" || (!work && type === "routine"));
  const mode = quick ? "quick" as const : "high" as const;
  const reason = type === "subagent_test" ? "需要实际启动并验证子智能体"
    : delegation ? DELEGATION_REASONS[delegation] : options.named ? "指定克隆体独立执行"
    : work ? WORK_REASONS[work] : quick ? "日常检索、文档或本机信息处理" : "独立完成并验证";
  const route: TaskRoute = {
    work, delegation, summarize: input.summarize === true || (input.summarize === undefined && !work && quick),
    continuity: !quick || type === "code" || type === "public_content" ||
      options.previous?.mode === "high" || options.previous?.route?.continuity === true
  };
  return { delivery: type, mode, label: DELIVERY_LABELS[type], reason, route };
}

export function allowsDelegation(task: RoutedTask) {
  return task.mode === "high" && (!task.route || Boolean(task.route.delegation && task.route.delegation !== "forbid"));
}

export function canResumeTask(task: RoutedTask & { scope?: string; sessionId?: string }) {
  return Boolean(task.sessionId && (task.mode === "high" || task.scope === "general" || task.route?.continuity));
}

export function executionModeLabel(task: RoutedTask) {
  if (task.mode === "quick") return "快速";
  return !task.route ? "克隆体任务" : allowsDelegation(task) ? "协作" : "独立";
}

export function escalationRoute(task: RoutedTask, input: Record<string, unknown>) {
  if (!task.route || allowsDelegation(task)) throw new Error("当前任务无需升级。");
  if (typeof input.evidence !== "string" || !input.evidence.trim()) throw new Error("请提供本轮发现的具体依据。");
  const work = keyOf(WORK_REASONS, input.work);
  const delegation = keyOf(DELEGATION_REASONS, input.delegation);
  if (input.delegation && (!delegation || delegation === "requested" || delegation === "forbid" ||
      task.route.delegation === "forbid" || typeof input.assignment !== "string" || !input.assignment.trim())) {
    throw new Error("当前不能委派，或缺少独立的交付目标。");
  }
  if (!delegation && (task.mode !== "quick" || !work || work === "bounded")) throw new Error("请继续当前工作，或说明需要的完整能力。");
  const route = { ...task.route, continuity: true, work: work ?? task.route.work, delegation: delegation ?? task.route.delegation };
  const reason = delegation ? DELEGATION_REASONS[delegation] : WORK_REASONS[work!];
  return { mode: "high" as const, route, reason, cloneTask: true };
}
