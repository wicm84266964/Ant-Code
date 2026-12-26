import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createUsageLedger } from "../../src/superagent/usage.ts";
import { createSuperagent } from "../../src/superagent/controller.ts";

test("controller cache totals weight comparable inputs and separate unreported usage", () => {
  const ledger = createUsageLedger();
  const first = ledger.record("main", "openai-chat", { prompt_tokens: 1000, prompt_tokens_details: { cached_tokens: 0 } });
  assert.equal(first.cachePercent, 0);
  ledger.record("main", "openai-chat", { prompt_tokens: 3000 });
  const last = ledger.record("main", "anthropic-messages", { input_tokens: 0, cache_read_input_tokens: 9000 });
  assert.equal(last.cumulativePercent, 90);
  assert.match(ledger.format(), /主控 3 次.*缓存上报 2 · 缺失 1/);
  assert.equal(ledger.record("report", "anthropic-messages", {
    input_tokens: 100, cache_creation_input_tokens: 100, cache_read_input_tokens: 800
  }).cachePercent, 80);
});

test("preferences survive restart, isolate channels and do not overwrite Dashboard settings", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ant-prefs-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const options = { directory: path.join(root, "superagent"), env: { LAB_AGENT_HOME: root }, notify() {} };
  const provider = (id: string) => ({ displayName: id, transport: { protocol: "openai-chat",
    baseURL: "http://127.0.0.1:1234/" + id + "/v1/chat/completions" }, auth: { mode: "none" },
    models: [{ id: "shared", contextWindow: 64000 }] });
  const settings = JSON.stringify({ settingsVersion: 2, namespaces: {
    "model-providers": { providers: { first: provider("first"), second: provider("second") } },
    "default-model": { selection: { provider: "first", model: "shared" } }
  } });
  const file = path.join(root, "settings.json");
  await fs.writeFile(file, settings);
  const agent = await createSuperagent(options);
  await assert.rejects(agent.preference("startup", "shared"), /多个渠道/);
  await assert.rejects(agent.preference("context", "8k", true), /只读/);
  await agent.selectModel("shared", "second");
  await agent.preference("startup", "current");
  await agent.preference("default-effort", "low");
  await agent.preference("context", "32k");
  await agent.preference("role", "report --channel first shared --effort high");
  await agent.selectModel("shared", "first");
  assert.equal(agent.usage.contextTokens, 64000);
  await agent.close();
  const restored = await createSuperagent(options);
  assert.equal(restored.modelProviderId, "second");
  assert.equal(restored.reasoningEffort, "low");
  assert.equal(restored.usage.contextTokens, 32000);
  assert.match(await restored.preference("role", ""), /report  汇报任务结果 · first · shared · high/);
  assert.deepEqual((await restored.modelCatalog(true)).roleModels?.report, {
    provider: "first", model: "shared", effort: "high"
  });
  assert.equal(await fs.readFile(file, "utf8"), settings);
  await restored.close();
});
