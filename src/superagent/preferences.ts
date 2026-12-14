import path from "node:path";
import { createFileRepository } from "../config-v2/file-repository.ts";
import { applyRuntimeModelSelection } from "../config-v2/runtime-selection.ts";
import type { LabAgentConfig } from "../config/load-config.ts";
import { activeGatewayProfileId, gatewayProfilesFromConfig } from "../dashboard/runtime/gateway-profile.ts";
import { configWithModelSelection } from "../dashboard/runtime/session-model.ts";
import { listConfiguredModels } from "../model-gateway/models.ts";
import { selectableReasoningEffortIds } from "../model-gateway/reasoning-capabilities.ts";

export type Target = { provider?: string; model: string; effort?: string };
export type Preferences = {
  startup?: Target;
  roles?: Record<string, Target>;
  models?: Record<string, { effort?: string; limit?: number; threshold?: number }>;
};

export function targetOf(config: LabAgentConfig): Target {
  return { provider: config.configV2?.enabled ? activeGatewayProfileId(config) : undefined,
    model: config.modelAlias, effort: config.reasoningEffort ?? undefined };
}

export const targetKey = (target: Target) => JSON.stringify([target.provider, target.model]);
export const describeTarget = (target: Target) => [target.provider, target.model, target.effort].filter(Boolean).join(" · ");

export function resolveTarget(settings: LabAgentConfig, target: Target, notify?: (message: string) => void) {
  let source = settings;
  if (settings.configV2?.enabled) {
    const selected = applyRuntimeModelSelection(settings, { provider: target.provider, model: target.model });
    if (selected.status !== "resolved") throw new Error("渠道或模型不可用，请用 /model 重新选择。");
    source = selected.config as LabAgentConfig;
  } else if (target.provider) throw new Error("当前配置缺少指定渠道。");
  const profile = source.lab.gatewayProfiles?.find(item => item.id === target.provider);
  if (profile && ["ambient", "credential"].includes(String(profile.gatewayCredentialMode)) && !profile.gatewayApiKey) {
    throw new Error("渠道没有可用密钥，请在 Dashboard 检查凭据。");
  }
  const model = listConfiguredModels(source).find(item => item.id === target.model);
  if (!model) throw new Error("模型不可用，请用 /model 重新选择。");
  if (source.lab.sourceCredentialSelectionRequired) throw new Error("请在 Dashboard 检查渠道凭据。");
  const levels = selectableReasoningEffortIds(model.id, model.reasoningEfforts);
  let effort = target.effort;
  if (effort && !levels.includes(effort)) {
    if (!notify) throw new Error("不可用的思考档位 " + effort);
    notify("原思考档位已失效，已恢复模型默认值。");
    effort = undefined;
  }
  return configWithModelSelection(source, target.model, effort ?? model.defaultReasoningEffort ?? null, { explicitReasoningEffort: true });
}

export function preferenceStore(directory: string) {
  const repo = createFileRepository({ filePath: path.join(directory, "preferences.json") });
  return {
    async read() {
      const snapshot = await repo.read();
      return { prefs: (snapshot.data ?? {}) as Preferences, revision: snapshot.revision };
    },
    async write(prefs: Preferences, expectedRevision: string) {
      await repo.replace(prefs, { expectedRevision });
    }
  };
}

export function parseTarget(settings: LabAgentConfig, text: string, current: Target): Target {
  const match = /^(?:--channel\s+(\S+)\s+)?(.+?)(?:\s+--effort\s+(\S+))?$/u.exec(text);
  if (!match) throw new Error("请指定模型名。");
  const [, channel, model, effort] = match;
  const profiles = settings.configV2?.enabled ? gatewayProfilesFromConfig(settings) : [];
  const matches = profiles.filter(p => listConfiguredModels(p).some(m => m.id === model));
  if (!channel && matches.length > 1) throw new Error("多个渠道有此模型，请指定 --channel <渠道 ID>。");
  const target = { provider: channel ?? matches[0]?.id ?? current.provider, model, effort };
  resolveTarget(settings, target);
  return target;
}

export function changeContext(prefs: Preferences, key: string, text: string) {
  const entry = (prefs.models ??= {})[key] ??= {};
  if (text === "auto") delete entry.limit;
  else if (text === "threshold auto") delete entry.threshold;
  else if (/^threshold\s+([1-9]\d?|100)%$/.test(text)) entry.threshold = parseInt(text.split(/\s+/)[1], 10);
  else if (/^\d+k?$/i.test(text)) {
    const tokens = parseInt(text, 10) * (/k$/i.test(text) ? 1000 : 1);
    if (!Number.isSafeInteger(tokens) || tokens <= 0) throw new Error("窗口必须为正整数。");
    entry.limit = tokens;
  } else throw new Error("用法 /context 128k、/context auto 或 /context threshold 85%。");
}
