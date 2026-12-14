const DELIVERY_ROUTES = {
  coordinated: { mode: "high", label: "协作", reason: "多阶段协作与汇总" },
  code: { mode: "high", label: "代码", reason: "交付代码改动，需要验证" },
  public_content: { mode: "high", label: "对外成稿", reason: "交付论文或其他对外发布的成稿" },
  subagent_test: { mode: "high", label: "子智能体测试", reason: "需要实际启动并验证子智能体" },
  routine: { mode: "quick", label: "日常任务", reason: "日常检索、文档或本机信息处理" }
} as const;

export function resolveCloneRoute() {
  return { delivery: "routine" as const, mode: "quick" as const, label: "克隆体维护", reason: "克隆体维护任务" };
}

export const DELIVERY_TYPES = Object.keys(DELIVERY_ROUTES);
export type DeliveryType = keyof typeof DELIVERY_ROUTES;

export function resolveDeliveryRoute(delivery: unknown, objective = "") {
  if (delivery === "routine" && /(?:测试(?:一下)?|验证|试跑|启动)\s*(?:一个|一次)?\s*子智能体|子智能体(?:运行)?测试|(?:test|smoke-test)\s+(?:a\s+|the\s+)?subagents?\b/iu.test(objective)) {
    delivery = "subagent_test";
  }
  if (typeof delivery !== "string" || !Object.hasOwn(DELIVERY_ROUTES, delivery)) {
    throw new Error("派发时需要识别任务的交付类型。");
  }
  const type = delivery as DeliveryType;
  return { delivery: type, ...DELIVERY_ROUTES[type] };
}

export function executionModeLabel(mode: "quick" | "high") {
  return mode === "high" ? "克隆体任务" : "快速";
}
