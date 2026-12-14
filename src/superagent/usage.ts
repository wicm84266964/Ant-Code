import { summarizeProviderUsage } from "../core/provider-usage.ts";

const labels = { main: "主控", worker: "分身", report: "汇报", compact: "压缩" };
type Group = keyof typeof labels;
function empty() {
  return { calls: 0, reported: 0, input: 0, output: 0, cached: 0, comparable: 0 };
}
export function createUsageLedger() {
  const groups = { main: empty(), worker: empty(), report: empty(), compact: empty() };
  return {
    record(group: Group, protocol: string, usage: unknown) {
      const totals = groups[group];
      const { promptTokens, completionTokens, cachedPromptTokens } = summarizeProviderUsage(usage);
      const writes = (usage as { cache_creation_input_tokens?: number } | null)?.cache_creation_input_tokens;
      const input = promptTokens === undefined ? undefined : promptTokens + (protocol === "anthropic-messages"
        ? (cachedPromptTokens ?? 0) + (typeof writes === "number" ? writes : 0) : 0);
      totals.calls++;
      totals.input += input ?? 0;
      totals.output += completionTokens ?? 0;
      if (input !== undefined && cachedPromptTokens !== undefined) {
        totals.reported++;
        totals.comparable += input;
        totals.cached += cachedPromptTokens;
      }
      return { cachedPromptTokens, providerInputTokens: input,
        cachePercent: input !== undefined && input > 0 && cachedPromptTokens !== undefined ? 100 * cachedPromptTokens / input : undefined,
        cumulativePercent: totals.comparable ? 100 * totals.cached / totals.comparable : undefined };
    },
    format() {
      return ["当前对话 · 本次后台启动以来（Token，仅累计已上报数据）",
        ...(Object.keys(groups) as Group[]).map(key => {
          const g = groups[key];
          const hit = g.comparable ? (100 * g.cached / g.comparable).toFixed(1) + "%" : "未知";
          return labels[key] + " " + g.calls + " 次 · 输入 " + g.input + " · 输出 " + g.output +
            " · 命中 " + g.cached + " (" + hit + ") · 缓存上报 " + g.reported + " · 缺失 " + (g.calls - g.reported);
        })].join("\n");
    }
  };
}
