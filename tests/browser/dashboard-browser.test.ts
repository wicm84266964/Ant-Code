import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import os from "node:os";
import { saveDiagramPreview } from "../../src/cli/tui/diagram-preview.ts";
import test, { after, before } from "node:test";
import { createDashboardServer } from "../../src/dashboard/server.ts";
import { visualPdf } from "../fixtures/pdf-vision.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BROWSER_PATH = process.env.ANT_CODE_BROWSER_EXECUTABLE ?? {
  win32: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  linux: "/usr/bin/google-chrome",
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
}[process.platform];
const require = createRequire(import.meta.url);
const dependencyRoot = path.resolve(process.env.ANT_CODE_BROWSER_DEPENDENCY_ROOT ?? ROOT);
const { chromium } = require(resolveDependency("playwright-core"));
const axeSource = await fs.readFile(resolveDependency("axe-core"), "utf8");

let browser;
let dashboardServer;
let dashboardUrl;
let embedServer;
let embedUrl;
let mediaServer;
let mediaUrl;
let mediaRequests = 0;
let runtime;

before(async () => {
  await fs.access(BROWSER_PATH);

  mediaServer = await listen(http.createServer((req, res) => {
    if (req.url?.startsWith("/pixel.png")) {
      mediaRequests += 1;
    }
    res.writeHead(200, {
      "content-type": "image/png",
      "cache-control": "no-store"
    });
    res.end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
  }));
  mediaUrl = serverUrl(mediaServer);

  runtime = createBrowserRuntime(`${mediaUrl}/pixel.png`);
  dashboardServer = createDashboardServer({
    cwd: ROOT,
    host: "127.0.0.1",
    runtime,
    onShutdown() {}
  });
  await listen(dashboardServer);
  dashboardUrl = serverUrl(dashboardServer);

  embedServer = await listen(http.createServer((req, res) => {
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store"
    });
    res.end(`<!doctype html><html><body><iframe id="dashboard-frame" src="${dashboardUrl}/"></iframe></body></html>`);
  }));
  embedUrl = serverUrl(embedServer);

  browser = await chromium.launch({
    executablePath: BROWSER_PATH,
    headless: true,
    args: [
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-default-apps",
      "--no-first-run"
    ]
  });
});

after(async () => {
  await browser?.close().catch(() => null);
  await Promise.all([
    closeServer(dashboardServer),
    closeServer(embedServer),
    closeServer(mediaServer)
  ]);
});

test("composer accepts PNG without MIME and sends PDF page ranges on desktop and mobile", async () => {
  for (const width of [390, 1280]) {
    await withDashboardPage({ width, height: 900 }, async (page) => {
      let sent;
      await page.route("**/api/turns", async (route) => {
        sent = route.request().postDataJSON();
        await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ ok: false, error: "test capture" }) });
      });
      await page.locator("#attachment-input").setInputFiles({ name: "paper.pdf", mimeType: "application/pdf", buffer: visualPdf() });
      await page.getByRole("spinbutton", { name: "paper.pdf 起始页" }).fill("3");
      await page.getByRole("spinbutton", { name: "paper.pdf 结束页" }).fill("5");
      await page.evaluate(() => {
        const clipboardData = new DataTransfer();
        const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="), (value) => value.charCodeAt(0));
        clipboardData.items.add(new File([bytes], "pasted.png", { type: "" }));
        document.querySelector("#prompt-input").dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
      });
      await page.locator('.attachment-chip:has-text("pasted.png")').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await fs.mkdir(path.join(ROOT, ".tmp_validation"), { recursive: true });
      await page.screenshot({ path: path.join(ROOT, ".tmp_validation", `pdf-composer-${width}.png`) });
      await page.locator("#prompt-input").fill("Read the selected PDF pages and image");
      await Promise.all([
        page.waitForResponse((response) => response.url().endsWith("/api/turns")),
        page.locator("#send-button").click()
      ]);
      assert.equal(sent.attachments[0].pageStart, 3);
      assert.equal(sent.attachments[0].pageEnd, 5);
      assert.equal(sent.attachments[1].mimeType, "image/png");
    });
  }
});

test("composer remembers high performance separately for each session on desktop and mobile", async () => {
  for (const width of [320, 1280]) {
    await withDashboardPage({ width, height: 900 }, async (page) => {
      const sent = [];
      let createdSessionId = "";
      await page.route("**/api/turns", async (route) => {
        sent.push(route.request().postDataJSON());
        if (createdSessionId) {
          const sessionId = createdSessionId;
          createdSessionId = "";
          await route.fulfill({ json: { ok: true, sessionId, running: false } });
        } else {
          await route.fulfill({ status: 400, json: { ok: false, error: "test capture" } });
        }
      });
      const highPerformance = page.getByRole("button", { name: "高性能模式", exact: true });
      const showSessions = async () => {
        if (width < 1200) await page.locator('#responsive-navigation [data-dashboard-view="sessions"]').click();
      };
      const selectSession = async (title) => {
        await showSessions();
        await page.locator(".thread-open", { hasText: title }).click();
        await page.locator(".thread-item.active .thread-title", { hasText: title }).waitFor({ state: "attached" });
      };
      const newTask = async () => {
        await showSessions();
        await page.locator("#new-task").click();
      };
      const send = async (quickMode, sessionId, goalMode = false) => {
        await page.locator("#prompt-input").fill("检查发送模式");
        await Promise.all([
          page.waitForResponse((response) => response.url().endsWith("/api/turns")),
          page.locator("#send-button").click()
        ]);
        assert.equal(sent.at(-1).quickMode, quickMode);
        assert.equal(sent.at(-1).sessionId, sessionId);
        assert.equal(sent.at(-1).goalMode, goalMode);
      };
      const reload = async (title) => {
        await page.reload({ waitUntil: "domcontentloaded" });
        if (title) {
          await page.locator(".thread-item.active .thread-title", { hasText: title }).waitFor({ state: "attached" });
        } else {
          await page.locator(".thread-open", { hasText: "Session A" }).waitFor({ state: "attached" });
        }
      };

      await page.evaluate(() => localStorage.setItem("ant-code-dashboard-high-performance-mode", "true"));
      await reload();
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "false");
      await send(true, null);
      await highPerformance.click();
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "true");
      await send(false, null);
      assert.notEqual(sent[0].requestId, sent[1].requestId);
      await assertNoPageOverflow(page, `high performance at ${width}px`);
      assert.ok(await highPerformance.evaluate((button) => (
        button.getBoundingClientRect().right <= button.closest(".mode-cluster").getBoundingClientRect().right
      )));

      await reload();
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "true");
      createdSessionId = "session-a";
      await send(false, null);
      await page.locator(".thread-item.active .thread-title", { hasText: "Session A" }).waitFor({ state: "attached" });
      await reload("Session A");
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "true");
      await selectSession("Session B");
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "false");
      await send(true, "session-b");
      await selectSession("Session A");
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "true");
      await send(false, "session-a");
      await newTask();
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "false");
      await reload();
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "false");
      await send(true, null);

      await page.route("**/api/sessions/session-b", async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        data.session.goal = { enabled: true, text: "Goal fixture", status: "paused" };
        await route.fulfill({ response, json: data });
      });
      await selectSession("Session B");
      assert.equal(await highPerformance.isDisabled(), true);
      await send(false, "session-b", true);
      await selectSession("Session A");
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "true");
      assert.equal(await highPerformance.isEnabled(), true);
      await highPerformance.click();
      await reload("Session A");
      assert.equal(await highPerformance.getAttribute("aria-pressed"), "false");
    });
  }
});

test("dashboard has no page overflow and keeps core navigation reachable from 320 to 1440", async () => {
  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    await withDashboardPage({ width, height: width < 768 ? 844 : 900 }, async (page) => {
      if (width === 390 || width === 1280) {
        const connection = await page.evaluate(() => {
          const button = document.querySelector("#connection-status");
          const actions = document.querySelector(".header-actions");
          const header = document.querySelector(".workspace-header");
          return {
            label: button?.querySelector(".connection-label")?.textContent ?? "",
            inHeader: Boolean(header?.contains(button)),
            inActions: Boolean(actions?.contains(button)),
            hasLegacy: Boolean(document.querySelector(".workspace-local"))
          };
        });
        assert.equal(connection.hasLegacy, false, `legacy local identity still present at ${width}px`);
        assert.equal(connection.inHeader, true, `connection status missing from header at ${width}px`);
        assert.equal(connection.inActions, false, `connection status still in header actions at ${width}px`);
        assert.equal(connection.label, "本地服务就绪");
        assert.equal(await page.locator("#run-status").textContent(), "空闲");
      }
      await assertNoPageOverflow(page, `initial ${width}px`);

      if (width < 1200) {
        const navigation = page.locator("#responsive-navigation");
        assert.equal(await navigation.isVisible(), true, `responsive navigation hidden at ${width}px`);
        for (const [view, selector] of [
          ["sessions", "#session-panel"],
          ["conversation", ".workspace"],
          ["files", "#file-panel"]
        ]) {
          const button = navigation.locator(`button[data-dashboard-view='${view}']`);
          assert.equal(await button.isVisible(), true, `${view} navigation hidden at ${width}px`);
          await button.click();
          await page.waitForFunction((expected) => document.body.dataset.dashboardView === expected, view);
          assert.equal(await page.locator(selector).evaluate((node) => node.inert), false);
          assert.equal(await page.locator(selector).isVisible(), true, `${view} surface hidden at ${width}px`);
          await assertNoPageOverflow(page, `${view} ${width}px`);
        }
      } else {
        assert.equal(await page.locator("#responsive-navigation").isVisible(), false);
        for (const selector of ["#session-panel", ".workspace", "#file-panel"]) {
          assert.equal(await page.locator(selector).isVisible(), true, `${selector} hidden at ${width}px`);
          assert.equal(await page.locator(selector).evaluate((node) => node.inert), false);
        }
      }
    });
  }
});

test("mobile navigation exposes exactly one reachable sessions, conversation, or files view", async () => {
  await withDashboardPage({ width: 390, height: 844 }, async (page) => {
    const surfaces = {
      sessions: "#session-panel",
      conversation: ".workspace",
      files: "#file-panel"
    };
    for (const [view, selector] of Object.entries(surfaces)) {
      await page.locator(`#responsive-navigation button[data-dashboard-view='${view}']`).click();
      await page.waitForFunction((expected) => document.body.dataset.dashboardView === expected, view);
      const state = await page.evaluate(({ activeView, activeSelector }) => ({
        active: document.querySelector(activeSelector)?.inert === false,
        inactive: Object.entries({
          sessions: "#session-panel",
          conversation: ".workspace",
          files: "#file-panel"
        }).filter(([name]) => name !== activeView).every(([, item]) => document.querySelector(item)?.inert === true),
        current: document.querySelector(`#responsive-navigation button[data-dashboard-view='${activeView}']`)?.getAttribute("aria-current")
      }), { activeView: view, activeSelector: selector });
      assert.deepEqual(state, { active: true, inactive: true, current: "page" });
    }
  });
});

test("mobile settings expose every category without horizontal scrolling", async () => {
  await withDashboardPage({ width: 390, height: 844 }, async (page) => {
    await page.locator("#responsive-navigation button[data-dashboard-view='settings']").click();
    await page.waitForFunction(() => document.body.dataset.dashboardView === "settings");
    const layout = await page.locator("#settings-rail").evaluate((rail) => ({
      clientWidth: rail.clientWidth,
      scrollWidth: rail.scrollWidth,
      buttons: Array.from(rail.querySelectorAll("button")).map((button) => {
        const bounds = button.getBoundingClientRect();
        return { left: bounds.left, right: bounds.right, width: bounds.width };
      })
    }));
    assert.equal(layout.scrollWidth, layout.clientWidth);
    assert.equal(layout.buttons.length, 6);
    assert.equal(layout.buttons.every((button) => button.left >= 0 && button.right <= 390 && button.width >= 44), true);
    await assertNoPageOverflow(page, "mobile settings");
  });
});

test("model controls keep switching compact while settings owns configuration", async () => {
  runtime.reasoningEffortCalls.length = 0;
  runtime.settingsConfigCalls.length = 0;
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    const modelStatus = page.locator("#model-status");
    await modelStatus.waitFor();
    assert.match(await modelStatus.textContent(), /Test source\s*·\s*Test model/);
    assert.deepEqual(await page.locator("#reasoning-effort-select option").allTextContents(), ["默认", "低", "中", "高", "极高"]);
    assert.equal(await page.locator("#reasoning-effort-select option[value='max']").count(), 0);
    const compactControlTypography = await page.evaluate(() => ({
      settings: getComputedStyle(document.querySelector("#settings-button")).fontSize,
      model: getComputedStyle(document.querySelector("#model-status-toggle")).fontSize,
      reasoning: getComputedStyle(document.querySelector(".reasoning-effort-control")).fontSize
    }));
    assert.deepEqual(compactControlTypography, { settings: "14px", model: "13px", reasoning: "13px" });

    await page.locator("#settings-button").click();
    await page.waitForFunction(() => document.body.classList.contains("settings-open"));
    assert.equal(await page.locator("#settings-view").isVisible(), true);
    assert.equal(await page.locator(".transcript-stage").isVisible(), false);
    assert.equal(await page.locator("#settings-add-source").isVisible(), true);
    assert.equal(await page.locator("#settings-add-model").count(), 0);
    assert.equal(await page.locator("[data-action='use-model']").count(), 1);
    assert.equal(await page.locator("[data-action='edit-model'], [data-action='delete-model']").count(), 0);
    assert.equal(await page.locator("#settings-rail button[data-settings-section]").count(), 6);
    const backControl = await page.locator("#settings-back").evaluate((button) => {
      const icon = button.querySelector(".settings-back-icon");
      const buttonBounds = button.getBoundingClientRect();
      const iconBounds = icon?.getBoundingClientRect();
      return {
        buttonSize: [buttonBounds.width, buttonBounds.height],
        iconSize: [iconBounds?.width ?? 0, iconBounds?.height ?? 0],
        iconStrokeWidth: icon ? getComputedStyle(icon).strokeWidth : ""
      };
    });
    assert.deepEqual(backControl, {
      buttonSize: [34, 34],
      iconSize: [18, 18],
      iconStrokeWidth: "2.25px"
    });
    await page.locator("#settings-rail button[data-settings-section='transcript']").click();
    const compactSettings = await page.locator("form[data-settings-form='transcript']").evaluate((form) => {
      const select = form.querySelector("select[name='encryption']");
      const option = select?.querySelector("option");
      const content = document.querySelector("#settings-content");
      return {
        contentWidth: content?.getBoundingClientRect().width ?? 0,
        formWidth: form.getBoundingClientRect().width,
        selectColorScheme: select ? getComputedStyle(select).colorScheme : "",
        optionBackground: option ? getComputedStyle(option).backgroundColor : ""
      };
    });
    assert.ok(compactSettings.contentWidth <= 760, `settings content too wide: ${compactSettings.contentWidth}px`);
    assert.ok(compactSettings.formWidth <= 680, `settings form too wide: ${compactSettings.formWidth}px`);
    assert.equal(compactSettings.selectColorScheme, "dark");
    assert.notEqual(compactSettings.optionBackground, "rgb(255, 255, 255)");
    for (const section of ["transcript", "network", "agents", "schedules", "reliability", "models"]) {
      await page.locator(`#settings-rail button[data-settings-section='${section}']`).click();
      await page.waitForFunction((active) => document.querySelector("#settings-rail button.active")?.dataset.settingsSection === active, section);
      assert.equal(await page.locator(`#settings-rail button[data-settings-section='${section}']`).getAttribute("aria-current"), "page");
    }
    await page.locator("#settings-rail button[data-settings-section='agents']").click();
    await page.locator("input[name='maxParallelReadonlyAgentRuns']").fill("4");
    await page.locator("form[data-settings-form='agents'] button[type='submit']").click();
    await waitUntil(() => runtime.settingsConfigCalls.length === 1);
    assert.deepEqual(runtime.settingsConfigCalls[0], {
      section: "agents",
      saveTarget: "project",
      sessionId: null,
      settings: {
        maxParallelReadonlyAgentRuns: 4,
        backgroundWakeupEnabled: true,
        backgroundByDefault: false,
        reviewGateEnabled: true,
        syncModelTiersOnSwitch: false,
        goalMaxAutoContinues: 12
      },
      changedFields: ["maxParallelReadonlyAgentRuns"]
    });
    await page.locator("#settings-rail button[data-settings-section='models']").click();
    const incomplete = page.locator(".settings-profile-row").filter({ hasText: "Repair source" });
    await incomplete.locator("[data-action='inspect-profile']").click();
    assert.match(await incomplete.innerText(), /配置不完整/);
    assert.equal(await incomplete.locator(".settings-source-indicator").textContent(), "›");
    assert.equal(await incomplete.locator("[data-action='use-profile']").isDisabled(), true);
    await assertNoPageOverflow(page, "desktop settings");

    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.body.classList.contains("settings-open"));
    assert.equal(await page.locator("#settings-view").isVisible(), false);
    await page.waitForFunction(() => document.activeElement?.id === "settings-button");

    await page.locator("#model-status-toggle").click();
    const modelPanel = page.locator("#model-panel");
    assert.equal(await modelPanel.isVisible(), true);
    assert.equal(await modelPanel.locator("button[data-action='pick-model']").count(), 1);
    assert.equal(await modelPanel.locator("select[data-action='switch-source'], select[data-action='switch-model']").count(), 0);
    assert.equal(await modelPanel.locator("[data-action='add-model'], [data-action='edit-model'], [data-action='delete-model']").count(), 0);
    assert.equal(await modelPanel.locator("h3").textContent(), "Test source");

    await page.keyboard.press("Escape");
    await page.locator("#reasoning-effort-select").selectOption("xhigh");
    await waitUntil(() => runtime.reasoningEffortCalls.length === 1);
    assert.equal(runtime.reasoningEffortCalls[0].reasoningEffort, "xhigh");
    assert.equal(runtime.reasoningEffortCalls[0].providerId, "test-source");
    assert.equal(runtime.reasoningEffortCalls[0].modelId, "test-model");
    assert.equal(runtime.reasoningEffortCalls[0].sessionId, null);
    assert.match(runtime.reasoningEffortCalls[0].clientId, /^dashboard-/);
    await page.waitForFunction(() => document.querySelector("#reasoning-effort-select")?.value === "xhigh");
    assert.equal(await page.locator("#reasoning-effort-select").inputValue(), "xhigh");
  });

  await withDashboardPage({ width: 390, height: 844 }, async (page) => {
    await page.locator("#responsive-navigation button[data-dashboard-view='settings']").click();
    await page.waitForFunction(() => document.body.dataset.dashboardView === "settings");
    assert.equal(await page.locator("#settings-view").isVisible(), true);
    assert.equal(await page.locator("#settings-rail").isVisible(), true);
    await page.locator("#settings-rail button[data-settings-section='network']").click();
    assert.equal(await page.locator("form[data-settings-form='network']").isVisible(), true);
    const settingsTargetHeights = await page.locator("#settings-back, #settings-rail button").evaluateAll((nodes) => (
      nodes.map((node) => node.getBoundingClientRect().height)
    ));
    assert.ok(settingsTargetHeights.every((height) => height >= 44), `mobile settings targets too short: ${settingsTargetHeights.join(", ")}`);
    await assertNoPageOverflow(page, "mobile settings");
    await page.locator("#settings-back").click();
    await page.waitForFunction(() => document.body.dataset.dashboardView === "conversation");
    assert.equal(await page.locator(".transcript-stage").isVisible(), true);
  });
});

test("reasoning controls render only the configured disabled effort alias", async () => {
  const originalStatus = runtime.status;
  const model = {
    ...browserModel(),
    reasoningEfforts: [
      { id: "none", label: "Off" },
      { id: "off", label: "Off" },
      { id: "high", label: "High" }
    ],
    defaultReasoningEffort: "off"
  };
  runtime.status = async () => {
    const status = await originalStatus();
    return {
      ...status,
      sessionStatus: { ...status.sessionStatus, model: model.id, reasoningEffort: null },
      models: [model],
      gatewayProfiles: status.gatewayProfiles.map((profile) => profile.id === "test-source"
        ? { ...profile, models: [model] }
        : profile)
    };
  };

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      assert.deepEqual(
        await page.locator("#reasoning-effort-select option").evaluateAll((options) => options.map((option) => ({
          value: option.value,
          label: option.textContent
        }))),
        [
          { value: "", label: "默认" },
          { value: "none", label: "关闭" },
          { value: "high", label: "高" }
        ]
      );

      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
      assert.equal(await page.locator("button[data-action='edit-model']").count(), 0);
      assert.equal(await page.locator(".settings-model-row", { hasText: "Test model" }).locator("button[data-action='use-model']").count(), 1);
    });
  } finally {
    runtime.status = originalStatus;
  }
});

test("model list saves a context window without reopening model edit", async () => {
  runtime.modelContextCalls.length = 0;
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.locator("#settings-button").click();
    await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
    assert.equal(await page.locator("[data-action='edit-model']").count(), 0);
    const input = page.locator(".settings-model-row input[name='contextTokens']");
    assert.equal(await input.inputValue(), "200000");
    await input.fill("400000");
    await input.blur();
    await waitUntil(() => runtime.modelContextCalls.length === 1);
    assert.equal(runtime.modelContextCalls[0].modelId, "test-model");
    assert.equal(runtime.modelContextCalls[0].providerId, "test-source");
    assert.equal(runtime.modelContextCalls[0].contextTokens, "400000");
    await page.waitForFunction(() => document.querySelector(".settings-feedback")?.textContent?.includes("400000"));
    assert.equal(await page.locator(".settings-model-row input[name='contextTokens']").inputValue(), "400000");
  });
});

test("settings adds a named source and reads its catalog instead of registering one model", async () => {
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.locator("#settings-button").click();
    await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
    assert.equal(await page.locator("#settings-add-model").count(), 0);
    assert.equal(await page.locator("[data-action='edit-model']").count(), 0);

    await page.locator("#settings-add-source").click();
    const sourceForm = page.locator("#model-config-form");
    await sourceForm.waitFor();
    assert.equal(await sourceForm.locator("#model-config-title").textContent(), "添加模型来源");
    for (const [left, right] of [["gatewayUrl", "gatewayProtocol"], ["gatewayApiKey", "gatewayHealthUrl"]]) {
      const a = await sourceForm.locator(`[name="${left}"]`).boundingBox();
      const b = await sourceForm.locator(`[name="${right}"]`).boundingBox();
      assert.equal(a.y, b.y, `${left} and ${right} should align`);
      assert.equal(a.height, b.height);
    }
    const sourceFormTypography = await sourceForm.evaluate((form) => {
      const protocol = form.querySelector("select[name='gatewayProtocol']");
      const agentModel = form.querySelector("select[data-agent-model-select]");
      return {
        protocol: protocol ? getComputedStyle(protocol).fontSize : "",
        agentModel: agentModel ? getComputedStyle(agentModel).fontSize : "",
        protocolColorScheme: protocol ? getComputedStyle(protocol).colorScheme : "",
        protocolBackground: protocol ? getComputedStyle(protocol).backgroundColor : ""
      };
    });
    assert.deepEqual(sourceFormTypography, {
      protocol: "13px",
      agentModel: "13px",
      protocolColorScheme: "dark",
      protocolBackground: "rgba(255, 255, 255, 0.055)"
    });
    assert.equal(await sourceForm.locator("input[name='routeName']").inputValue(), "");
    assert.equal(await sourceForm.locator("input[name='gatewayUrl']").inputValue(), "");
    assert.equal(await sourceForm.locator("input[name='modelId']").count(), 0);
    assert.equal(await sourceForm.locator("input[name='reasoningEfforts']").count(), 0);
    assert.match(await sourceForm.locator("button[data-action='probe-gateway']").textContent(), /读取全部模型/);
    assert.equal(await sourceForm.locator("input[name='agentCheapModel']").inputValue(), "");
    assert.equal(await sourceForm.locator("input[name='visionAgentModel']").inputValue(), "");
  });
});

test("successful source import refreshes settings and the new-task model snapshot", async () => {
  const originalStatus = runtime.status;
  runtime.sourceImportCalls.length = 0;
  runtime.sourceImportResponses.length = 0;
  const savedModel = {
    ...browserModel(),
    id: "test-model-2",
    label: "Test model 2",
    current: true,
    source: { id: "work", profileId: "work", label: "work" }
  };
  const savedResponse = {
    ...browserModelRuntimeResponse({ reasoningEffort: "high", model: savedModel }),
    modelId: savedModel.id,
    modelCount: 1,
    models: [savedModel],
    gatewayConfig: {
      gatewayUrl: "https://models.test/v1/responses",
      gatewayProtocol: "openai-responses",
      apiKeyConfigured: true,
      activeProfileId: "work"
    },
    gatewayProfiles: [{
      id: "work",
      label: "work",
      gatewayUrl: "https://models.test/v1/responses",
      gatewayProtocol: "openai-responses",
      apiKeyConfigured: true,
      modelAlias: savedModel.id,
      modelCount: 1,
      saveTarget: "project",
      current: true,
      models: [savedModel]
    }]
  };
  runtime.sourceImportResponses.push({ result: savedResponse });

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
      await page.locator("#settings-add-source").click();
      const form = page.locator("#model-config-form");
      await form.locator("input[name='routeName']").fill("work");
      await form.locator("input[name='gatewayUrl']").fill("https://models.test/v1/responses");
      await form.locator("input[name='gatewayApiKey']").fill("test-key");
      await form.locator("button[type='submit']").click();
      await waitUntil(() => runtime.sourceImportCalls.length === 1);
      await form.waitFor({ state: "detached" });

      const savedRow = page.locator(".settings-model-row", { hasText: savedModel.label });
      await savedRow.waitFor({ state: "visible" });
      assert.match(await savedRow.textContent(), /test-model-2/);
      assert.equal(runtime.sourceImportCalls[0].kind, "custom");
      assert.equal(runtime.sourceImportCalls[0].routeName, "work");
      assert.equal(Object.prototype.hasOwnProperty.call(runtime.sourceImportCalls[0], "catalogModels"), false);

      runtime.status = async () => {
        await delay(250);
        return {
          ...savedResponse,
          configV2: {
            enabled: true,
            paths: { global: "C:\\settings\\global.json", project: "C:\\project\\.lab-agent\\settings.json" },
            revisions: { global: "global-r1", project: "project-r2", credentials: "credentials-r1" }
          },
          settings: browserSettings()
        };
      };
      await page.locator("#settings-back").click();
      await page.locator("#new-task").click();
      assert.match(await page.locator("#model-status-toggle").textContent(), /Test model 2/);
    });
  } finally {
    runtime.status = originalStatus;
    runtime.sourceImportCalls.length = 0;
    runtime.sourceImportResponses.length = 0;
  }
});

test("gateway discovery offers exact agent model ids and passes only its opaque proof in the save payload", async () => {
  runtime.gatewayProbeCalls.length = 0;
  runtime.gatewayProbeResponses.length = 0;
  runtime.gatewayProbeSettledCalls.length = 0;
  runtime.sourceImportCalls.length = 0;
  runtime.sourceImportResponses.length = 0;
  runtime.gatewayProbeResponses.push({
    result: {
      ok: true,
      message: "discovered models",
      discoveryToken: "discovery-proof-exact",
      models: [{
        id: "grok-4.6",
        displayName: "Grok 4.6",
        contextWindow: 131072,
        inputModalities: ["text", "image"],
        reasoning: {
          efforts: ["low", "medium", "high", "xhigh"],
          default: "high"
        }
      }, {
        id: "gpt-5.6-luna",
        displayName: "GPT-5.6 Luna"
      }, {
        id: "deepseek-v4-pro",
        displayName: "DeepSeek V4 Pro"
      }, {
        id: "claude-opus-4-1",
        displayName: "Claude Opus 4.1"
      }, {
        id: "gemini-2.5-pro-vision",
        displayName: "Gemini 2.5 Pro Vision",
        inputModalities: ["text", "image"]
      }]
    }
  });
  runtime.sourceImportResponses.push({
    result: { ok: false, status: 422, error: "stop after payload capture" }
  });
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.locator("#settings-add-source").click();
      const form = page.locator("#model-config-form");
      await form.locator("input[name='routeName']").fill("work");
      await form.locator("input[name='gatewayUrl']").fill("https://models.test/v1/responses");
      await form.locator("input[name='gatewayApiKey']").fill("test-key");
      await form.locator("button[data-action='probe-gateway']").click();
      await waitUntil(() => runtime.gatewayProbeCalls.length === 1);

      const cheapSelect = form.locator("select[data-agent-model-select='agentCheapModel']");
      const defaultSelect = form.locator("select[data-agent-model-select='agentDefaultModel']");
      const strongSelect = form.locator("select[data-agent-model-select='agentStrongModel']");
      const visionSelect = form.locator("select[data-agent-model-select='visionAgentModel']");
      const lunaOption = cheapSelect.locator("option[value='gpt-5.6-luna']");
      await lunaOption.waitFor({ state: "attached" });
      assert.equal(await lunaOption.count(), 1);
      assert.match(await lunaOption.textContent(), /^gpt-5\.6-luna\s*·\s*GPT-5\.6 Luna$/);
      assert.equal(await defaultSelect.locator("option[value='deepseek-v4-pro']").count(), 1);
      assert.equal(await strongSelect.locator("option[value='claude-opus-4-1']").count(), 1);
      assert.equal(await visionSelect.locator("option[value='gemini-2.5-pro-vision']").count(), 1);
      assert.equal(await form.locator("input[name='modelId']").count(), 0);
      assert.equal(await form.locator("input[name='reasoningEfforts']").count(), 0);

      await cheapSelect.selectOption("gpt-5.6-luna");
      await defaultSelect.selectOption("deepseek-v4-pro");
      await strongSelect.selectOption("claude-opus-4-1");
      await visionSelect.selectOption("gemini-2.5-pro-vision");
      assert.equal(await form.locator("input[name='agentCheapModel']").inputValue(), "gpt-5.6-luna");
      assert.equal(await form.locator("input[name='agentDefaultModel']").inputValue(), "deepseek-v4-pro");
      assert.equal(await form.locator("input[name='agentStrongModel']").inputValue(), "claude-opus-4-1");
      assert.equal(await form.locator("input[name='visionAgentModel']").inputValue(), "gemini-2.5-pro-vision");
      await form.locator("button[type='submit']").click();
      await waitUntil(() => runtime.sourceImportCalls.length === 1);
      await form.locator(".model-config-feedback").waitFor({ state: "visible" });
      assert.equal(runtime.sourceImportCalls[0].kind, "custom");
      assert.equal(runtime.sourceImportCalls[0].routeName, "work");
      assert.equal(runtime.sourceImportCalls[0].agentCheapModel, "gpt-5.6-luna");
      assert.equal(runtime.sourceImportCalls[0].agentDefaultModel, "deepseek-v4-pro");
      assert.equal(runtime.sourceImportCalls[0].agentStrongModel, "claude-opus-4-1");
      assert.equal(runtime.sourceImportCalls[0].visionAgentModel, "gemini-2.5-pro-vision");
      assert.equal(Object.prototype.hasOwnProperty.call(runtime.sourceImportCalls[0], "catalogModelIds"), false);
      assert.equal(Object.prototype.hasOwnProperty.call(runtime.sourceImportCalls[0], "catalogModels"), false);
      assert.equal(Object.prototype.hasOwnProperty.call(runtime.sourceImportCalls[0], "models"), false);
    });
  } finally {
    runtime.gatewayProbeCalls.length = 0;
    runtime.gatewayProbeResponses.length = 0;
    runtime.gatewayProbeSettledCalls.length = 0;
    runtime.sourceImportCalls.length = 0;
    runtime.sourceImportResponses.length = 0;
  }
});

test("agent model pickers retain catalog-missing saved ids and keep manual input available", async () => {
  const originalStatus = runtime.status;
  runtime.gatewayProbeCalls.length = 0;
  runtime.gatewayProbeResponses.length = 0;
  runtime.gatewayProbeSettledCalls.length = 0;
  runtime.sourceImportCalls.length = 0;
  runtime.sourceImportResponses.length = 0;
  runtime.status = async () => {
    const status = await originalStatus();
    status.gatewayProfiles[0] = {
      ...status.gatewayProfiles[0],
      agentModelTiers: { cheap: "legacy-cheap-exact" },
      visionAgent: { enabled: true, model: "legacy-vision-exact", autoUseWhenMainModelTextOnly: true }
    };
    return status;
  };
  runtime.gatewayProbeResponses.push({
    result: {
      ok: true,
      message: "current catalog",
      discoveryToken: "discovery-proof-manual",
      models: [
        { id: "catalog-main-exact", displayName: "Catalog Main" },
        { id: "catalog-worker-exact", displayName: "Catalog Worker" }
      ]
    }
  }, {
    result: { ok: false, status: 502, error: "temporary catalog failure" }
  });
  runtime.sourceImportResponses.push({
    result: { ok: false, status: 422, error: "stop after payload capture" }
  });

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
      await page.locator(".settings-profile-row", { hasText: "Test source" }).locator("button[data-action='edit-gateway-profile']").click();
      const form = page.locator("#model-config-form");
      await form.locator("input[name='routeName']").fill("test-source");
      await form.locator("button[data-action='probe-gateway']").click();
      await waitUntil(() => runtime.gatewayProbeSettledCalls.length === 1);
      await form.locator("select[data-agent-model-select] option[value='catalog-worker-exact']").first().waitFor({ state: "attached" });

      const cheapPicker = form.locator("[data-agent-model-picker]:has(select[data-agent-model-select='agentCheapModel'])");
      const cheapSelect = form.locator("select[data-agent-model-select='agentCheapModel']");
      const visionPicker = form.locator("[data-agent-model-picker]:has(select[data-agent-model-select='visionAgentModel'])");
      const visionSelect = form.locator("select[data-agent-model-select='visionAgentModel']");
      assert.equal(await cheapSelect.inputValue(), "legacy-cheap-exact");
      assert.match(await cheapSelect.locator("option[value='legacy-cheap-exact']").textContent(), /已保存\s*·\s*目录未发现/);
      assert.match(await cheapPicker.locator(".agent-model-picker-status").textContent(), /已保存，但当前目录未发现/);
      assert.equal(await form.locator("input[name='agentCheapModel']").inputValue(), "legacy-cheap-exact");
      assert.equal(await visionSelect.inputValue(), "legacy-vision-exact");
      assert.match(await visionSelect.locator("option[value='legacy-vision-exact']").textContent(), /已保存\s*·\s*目录未发现/);
      assert.match(await visionPicker.locator(".agent-model-picker-status").textContent(), /已保存，但当前目录未发现/);

      const defaultSelect = form.locator("select[data-agent-model-select='agentDefaultModel']");
      await defaultSelect.selectOption("__manual_agent_model_id__");
      const manualDefault = form.locator("input[name='agentDefaultModel']");
      await manualDefault.waitFor({ state: "visible" });
      await manualDefault.fill("manual/default-exact");
      await form.locator("select[data-agent-model-select='agentStrongModel']").selectOption("catalog-worker-exact");

      await form.locator("button[type='submit']").click();
      await waitUntil(() => runtime.sourceImportCalls.length === 1);
      await form.locator(".model-config-feedback").waitFor({ state: "visible" });
      assert.equal(runtime.sourceImportCalls[0].kind, "refresh");
      assert.equal(runtime.sourceImportCalls[0].agentCheapModel, "legacy-cheap-exact");
      assert.equal(runtime.sourceImportCalls[0].agentDefaultModel, "manual/default-exact");
      assert.equal(runtime.sourceImportCalls[0].agentStrongModel, "catalog-worker-exact");
      assert.equal(runtime.sourceImportCalls[0].visionAgentModel, "legacy-vision-exact");
      assert.equal(Object.prototype.hasOwnProperty.call(runtime.sourceImportCalls[0], "catalogModelIds"), false);
      assert.equal(Object.prototype.hasOwnProperty.call(runtime.sourceImportCalls[0], "catalogModels"), false);

      await form.locator("button[data-action='probe-gateway']").click();
      await waitUntil(() => runtime.gatewayProbeSettledCalls.length === 2);
      await form.locator("#gateway-probe-result.error").waitFor({ state: "visible" });
      assert.equal(await form.locator("input[name='agentCheapModel']").inputValue(), "legacy-cheap-exact");
      assert.equal(await form.locator("input[name='agentDefaultModel']").inputValue(), "manual/default-exact");
      assert.equal(await form.locator("input[name='agentStrongModel']").inputValue(), "catalog-worker-exact");
      assert.equal(await form.locator("input[name='visionAgentModel']").inputValue(), "legacy-vision-exact");
    });
  } finally {
    runtime.status = originalStatus;
    runtime.gatewayProbeCalls.length = 0;
    runtime.gatewayProbeResponses.length = 0;
    runtime.gatewayProbeSettledCalls.length = 0;
    runtime.sourceImportCalls.length = 0;
    runtime.sourceImportResponses.length = 0;
  }
});

test("agent model pickers prefer prefixed ids and hide covered bare names", async () => {
  const originalStatus = runtime.status;
  runtime.gatewayProbeCalls.length = 0;
  runtime.gatewayProbeResponses.length = 0;
  runtime.gatewayProbeSettledCalls.length = 0;
  runtime.status = async () => {
    const status = await originalStatus();
    status.gatewayProfiles[0] = {
      ...status.gatewayProfiles[0],
      models: [
        { id: "hy3", label: "Bare HY3" },
        { id: "workbuddy/hy3", label: "Prefixed HY3" },
        { id: "registered-only", label: "Registered Only" }
      ],
      agentModelTiers: { cheap: "legacy-cheap-exact" }
    };
    return status;
  };
  runtime.gatewayProbeResponses.push({
    result: {
      ok: true,
      message: "prefixed catalog",
      models: [
        { id: "hy3", displayName: "Bare HY3" },
        { id: "workbuddy/hy3", displayName: "Prefixed HY3" },
        { id: "glm-5.3", displayName: "Bare GLM" },
        { id: "traework/glm-5.3", displayName: "Prefixed GLM" },
        { id: "unique-bare", displayName: "Unique Bare" }
      ]
    }
  });

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
      await page.locator(".settings-profile-row", { hasText: "Test source" }).locator("button[data-action='edit-gateway-profile']").click();
      const form = page.locator("#model-config-form");
      await form.locator("input[name='routeName']").fill("test-source");
      const cheapSelect = form.locator("select[data-agent-model-select='agentCheapModel']");
      await cheapSelect.locator("option[value='workbuddy/hy3']").waitFor({ state: "attached" });
      assert.equal(await cheapSelect.locator("option[value='hy3']").count(), 0);
      assert.equal(await cheapSelect.locator("option[value='registered-only']").count(), 1);
      assert.equal(await cheapSelect.inputValue(), "legacy-cheap-exact");

      await form.locator("button[data-action='probe-gateway']").click();
      await waitUntil(() => runtime.gatewayProbeSettledCalls.length === 1);
      await cheapSelect.locator("option[value='unique-bare']").waitFor({ state: "attached" });
      assert.equal(await cheapSelect.locator("option[value='hy3']").count(), 0);
      assert.equal(await cheapSelect.locator("option[value='glm-5.3']").count(), 0);
      assert.equal(await cheapSelect.locator("option[value='workbuddy/hy3']").count(), 1);
      assert.equal(await cheapSelect.locator("option[value='traework/glm-5.3']").count(), 1);
      assert.equal(await cheapSelect.locator("option[value='unique-bare']").count(), 1);
      assert.equal(await cheapSelect.locator("option[value='registered-only']").count(), 1);
      assert.equal(await form.locator("select[data-agent-model-select='agentStrongModel'] option[value='hy3']").count(), 0);
      assert.match(await form.locator("#agent-model-catalog-status").textContent(), /已发现 3 个/);
      assert.equal(await cheapSelect.inputValue(), "legacy-cheap-exact");
    });
  } finally {
    runtime.status = originalStatus;
    runtime.gatewayProbeCalls.length = 0;
    runtime.gatewayProbeResponses.length = 0;
    runtime.gatewayProbeSettledCalls.length = 0;
  }
});

test("changed endpoints cannot submit a stale discovered model catalog", async () => {
  const originalStatus = runtime.status;
  runtime.gatewayProbeCalls.length = 0;
  runtime.gatewayProbeResponses.length = 0;
  runtime.gatewayProbeSettledCalls.length = 0;
  runtime.sourceImportCalls.length = 0;
  runtime.sourceImportResponses.length = 0;
  runtime.gatewayProbeResponses.push({
    delayMs: 160,
    result: {
      ok: true,
      models: [{ id: "stale-catalog-model", displayName: "Stale Catalog Model" }]
    }
  });
  runtime.sourceImportResponses.push({
    result: { ok: false, status: 422, error: "stop after payload capture" }
  });
  runtime.status = async () => {
    const status = await originalStatus();
    return {
      ...status,
      agentModelTiers: {
        cheap: "old-cheap-model",
        default: "old-default-model",
        strong: "old-strong-model"
      },
      gatewayProfiles: status.gatewayProfiles.map((profile) => profile.id === "test-source" ? {
        ...profile,
        agentModelTiers: {
          cheap: "old-cheap-model",
          default: "old-default-model",
          strong: "old-strong-model"
        },
        visionAgent: {
          enabled: true,
          model: "old-vision-model",
          autoUseWhenMainModelTextOnly: true
        }
      } : profile)
    };
  };

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.locator(".settings-profile-row", { hasText: "Test source" }).locator("button[data-action='edit-gateway-profile']").click();
      const form = page.locator("#model-config-form");
      await form.locator("input[name='routeName']").fill("test-source");
      assert.equal(await form.locator("input[name='agentCheapModel']").inputValue(), "old-cheap-model");
      assert.equal(await form.locator("input[name='agentDefaultModel']").inputValue(), "old-default-model");
      assert.equal(await form.locator("input[name='agentStrongModel']").inputValue(), "old-strong-model");
      assert.equal(await form.locator("input[name='visionAgentModel']").inputValue(), "old-vision-model");
      await form.locator("button[data-action='probe-gateway']").click();
      await waitUntil(() => runtime.gatewayProbeCalls.length === 1);
      await form.locator("input[name='gatewayUrl']").fill("https://new-endpoint.test/v1/responses");
      await waitUntil(() => runtime.gatewayProbeSettledCalls.length === 1);

      assert.equal(await form.locator("select[data-agent-model-select] option[value='stale-catalog-model']").count(), 0);
      assert.equal(await form.locator("select[data-agent-model-select] option[value^='old-']").count(), 0);
      assert.deepEqual(await form.locator("input[name='agentCheapModel'], input[name='agentDefaultModel'], input[name='agentStrongModel'], input[name='visionAgentModel']").evaluateAll((inputs) => inputs.map((input) => input.value)), ["", "", "", ""]);
      assert.equal(await form.locator("input[name='gatewayApiKey']").getAttribute("placeholder"), "地址或协议已变化，请重新输入 Key");

      await form.locator("input[name='gatewayUrl']").fill("https://models.test/v1/responses");
      assert.deepEqual(await form.locator("input[name='agentCheapModel'], input[name='agentDefaultModel'], input[name='agentStrongModel'], input[name='visionAgentModel']").evaluateAll((inputs) => inputs.map((input) => input.value)), [
        "old-cheap-model",
        "old-default-model",
        "old-strong-model",
        "old-vision-model"
      ]);
      assert.match(await form.locator("input[name='gatewayApiKey']").getAttribute("placeholder"), /留空则保留/);
      await form.locator("input[name='gatewayUrl']").fill("https://new-endpoint.test/v1/responses");
      const cheapSelect = form.locator("select[data-agent-model-select='agentCheapModel']");
      await cheapSelect.selectOption("__manual_agent_model_id__");
      await form.locator("input[name='agentCheapModel']").fill("manual-new-endpoint-worker");
      await form.locator("button[type='submit']").click();
      await waitUntil(() => runtime.sourceImportCalls.length === 1);
      await form.locator(".model-config-feedback").waitFor({ state: "visible" });
      assert.equal(Object.prototype.hasOwnProperty.call(runtime.sourceImportCalls[0], "catalogModels"), false);
      assert.equal(runtime.sourceImportCalls[0].kind, "refresh");
      assert.equal(runtime.sourceImportCalls[0].gatewayUrl, "https://new-endpoint.test/v1/responses");
      assert.equal(runtime.sourceImportCalls[0].gatewayApiKey, "");
      assert.equal(runtime.sourceImportCalls[0].agentCheapModel, "manual-new-endpoint-worker");
      assert.equal(runtime.sourceImportCalls[0].agentDefaultModel, "");
      assert.equal(runtime.sourceImportCalls[0].agentStrongModel, "");
      assert.equal(runtime.sourceImportCalls[0].visionAgentModel, "");
    });
  } finally {
    runtime.status = originalStatus;
    runtime.gatewayProbeCalls.length = 0;
    runtime.gatewayProbeResponses.length = 0;
    runtime.gatewayProbeSettledCalls.length = 0;
    runtime.sourceImportCalls.length = 0;
    runtime.sourceImportResponses.length = 0;
  }
});

test("agent model selections follow endpoint changes while key rotation preserves them", async () => {
  const originalStatus = runtime.status;
  runtime.gatewayProbeCalls.length = 0;
  runtime.gatewayProbeResponses.length = 0;
  runtime.gatewayProbeSettledCalls.length = 0;
  const discoveredModels = [
    { id: "snapshot-cheap", displayName: "Snapshot Cheap" },
    { id: "snapshot-default", displayName: "Snapshot Default" },
    { id: "snapshot-strong", displayName: "Snapshot Strong" },
    { id: "snapshot-vision", displayName: "Snapshot Vision", inputModalities: ["text", "image"] }
  ];
  runtime.gatewayProbeResponses.push(
    { result: { ok: true, models: discoveredModels } },
    { result: { ok: true, models: discoveredModels } }
  );
  runtime.status = async () => {
    const status = await originalStatus();
    return {
      ...status,
      agentModelTiers: {
        cheap: "saved-cheap",
        default: "saved-default",
        strong: "saved-strong"
      },
      gatewayProfiles: status.gatewayProfiles.map((profile) => profile.id === "test-source" ? {
        ...profile,
        agentModelTiers: {
          cheap: "saved-cheap",
          default: "saved-default",
          strong: "saved-strong"
        },
        visionAgent: {
          enabled: true,
          model: "saved-vision",
          autoUseWhenMainModelTextOnly: true
        }
      } : profile)
    };
  };

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.locator(".settings-profile-row", { hasText: "Test source" }).locator("button[data-action='edit-gateway-profile']").click();
      const form = page.locator("#model-config-form");
      const gatewayUrl = form.locator("input[name='gatewayUrl']");
      const pickerInputs = form.locator("input[name='agentCheapModel'], input[name='agentDefaultModel'], input[name='agentStrongModel'], input[name='visionAgentModel']");
      const pickerSelects = form.locator("select[data-agent-model-select]");
      const savedValues = ["saved-cheap", "saved-default", "saved-strong", "saved-vision"];
      const discoveredValues = ["snapshot-cheap", "snapshot-default", "snapshot-strong", "snapshot-vision"];

      assert.deepEqual(await pickerInputs.evaluateAll((inputs) => inputs.map((input) => input.value)), savedValues);
      await gatewayUrl.fill("https://snapshot-b.test/v1/responses");
      assert.deepEqual(await pickerInputs.evaluateAll((inputs) => inputs.map((input) => input.value)), ["", "", "", ""]);

      await form.locator("button[data-action='probe-gateway']").click();
      await waitUntil(() => runtime.gatewayProbeSettledCalls.length === 1);
      await pickerSelects.first().locator("option[value='snapshot-cheap']").waitFor({ state: "attached" });
      for (let index = 0; index < discoveredValues.length; index += 1) {
        await pickerSelects.nth(index).selectOption(discoveredValues[index]);
      }
      assert.deepEqual(await pickerInputs.evaluateAll((inputs) => inputs.map((input) => input.value)), discoveredValues);

      await form.locator("input[name='gatewayApiKey']").fill("replacement-key");
      assert.deepEqual(await pickerInputs.evaluateAll((inputs) => inputs.map((input) => input.value)), discoveredValues);
      assert.deepEqual(await pickerSelects.evaluateAll((selects) => selects.map((select) => select.value)), discoveredValues);
      assert.equal(await form.locator(".agent-model-manual-input:not(.hidden)").count(), 0);

      await form.locator("button[data-action='probe-gateway']").click();
      await waitUntil(() => runtime.gatewayProbeSettledCalls.length === 2);
      await pickerSelects.first().locator("option[value='snapshot-cheap']").waitFor({ state: "attached" });
      for (let index = 0; index < discoveredValues.length; index += 1) {
        await pickerSelects.nth(index).selectOption(discoveredValues[index]);
      }
      assert.deepEqual(await pickerInputs.evaluateAll((inputs) => inputs.map((input) => input.value)), discoveredValues);

      await gatewayUrl.fill("https://snapshot-c.test/v1/responses");
      assert.deepEqual(await pickerInputs.evaluateAll((inputs) => inputs.map((input) => input.value)), ["", "", "", ""]);
      assert.deepEqual(await pickerSelects.evaluateAll((selects) => selects.map((select) => select.value)), ["", "", "", ""]);
      assert.equal(await form.locator(".agent-model-manual-input:not(.hidden)").count(), 0);

      await gatewayUrl.fill("https://models.test/v1/responses");
      assert.deepEqual(await pickerInputs.evaluateAll((inputs) => inputs.map((input) => input.value)), savedValues);
    });
  } finally {
    runtime.status = originalStatus;
    runtime.gatewayProbeCalls.length = 0;
    runtime.gatewayProbeResponses.length = 0;
    runtime.gatewayProbeSettledCalls.length = 0;
  }
});

test("changed gateway protocols do not send the previous key with a source refresh", async () => {
  runtime.sourceImportCalls.length = 0;
  runtime.sourceImportResponses.length = 0;
  runtime.sourceImportResponses.push({
    result: { ok: false, status: 422, error: "stop after payload capture" }
  });

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.locator(".settings-profile-row", { hasText: "Test source" }).locator("button[data-action='edit-gateway-profile']").click();
      const form = page.locator("#model-config-form");
      await form.locator("input[name='routeName']").fill("test-source");
      await form.locator("select[name='gatewayProtocol']").selectOption("openai-chat");
      assert.equal(await form.locator("input[name='gatewayApiKey']").getAttribute("placeholder"), "地址或协议已变化，请重新输入 Key");
      await form.locator("button[type='submit']").click();
      await waitUntil(() => runtime.sourceImportCalls.length === 1);
      await form.locator(".model-config-feedback").waitFor({ state: "visible" });

      assert.equal(runtime.sourceImportCalls[0].kind, "refresh");
      assert.equal(runtime.sourceImportCalls[0].gatewayUrl, "https://models.test/v1/responses");
      assert.equal(runtime.sourceImportCalls[0].gatewayProtocol, "openai-chat");
      assert.equal(runtime.sourceImportCalls[0].gatewayApiKey, "");
    });
  } finally {
    runtime.sourceImportCalls.length = 0;
    runtime.sourceImportResponses.length = 0;
  }
});

test("source editing rotates the key without a per-model reasoning editor", async () => {
  runtime.sourceImportCalls.length = 0;
  runtime.sourceImportResponses.length = 0;
  runtime.sourceImportResponses.push({
    result: { ok: false, status: 422, error: "stop after key-only payload capture" }
  });

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
      await page.locator(".settings-profile-row", { hasText: "Test source" }).locator("button[data-action='edit-gateway-profile']").click();
      const form = page.locator("#model-config-form");
      assert.equal(await form.locator("input[name='reasoningEfforts']").count(), 0);
      assert.equal(await form.locator("button[data-action='detect-reasoning-capabilities']").count(), 0);
      await form.locator("input[name='routeName']").fill("test-source");
      await form.locator("input[name='gatewayApiKey']").fill("rotated-key-only");
      await form.locator("button[type='submit']").click();
      await waitUntil(() => runtime.sourceImportCalls.length === 1);
      await form.locator(".model-config-feedback").waitFor({ state: "visible" });
      assert.equal(runtime.sourceImportCalls[0].kind, "refresh");
      assert.equal(runtime.sourceImportCalls[0].gatewayApiKey, "rotated-key-only");
      assert.equal(runtime.sourceImportCalls[0].gatewayUrl, "https://models.test/v1/responses");
    });
  } finally {
    runtime.sourceImportCalls.length = 0;
    runtime.sourceImportResponses.length = 0;
  }
});

test("closed source dialogs ignore a delayed catalog probe", async () => {
  runtime.gatewayProbeCalls.length = 0;
  runtime.gatewayProbeResponses.length = 0;
  runtime.gatewayProbeSettledCalls.length = 0;
  runtime.gatewayProbeResponses.push({
    delayMs: 180,
    result: {
      ok: true,
      models: [{ id: "stale-close-model", displayName: "Stale close" }]
    }
  });
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.locator("#settings-add-source").click();
      let form = page.locator("#model-config-form");
      await form.locator("input[name='gatewayUrl']").fill("https://old-dialog.test/v1/responses");
      await form.locator("button[data-action='probe-gateway']").click();
      await waitUntil(() => runtime.gatewayProbeCalls.length === 1);
      await form.locator("button[data-action='close-model-config']").first().click();

      await page.locator("#settings-add-source").click();
      form = page.locator("#model-config-form");
      await form.locator("input[name='gatewayUrl']").fill("https://new-dialog.test/v1/responses");
      await waitUntil(() => runtime.gatewayProbeSettledCalls.length === 1);
      assert.equal(await form.locator("option[value='stale-close-model']").count(), 0);
      assert.equal(await form.locator("input[name='reasoningEfforts']").count(), 0);
    });
  } finally {
    runtime.gatewayProbeCalls.length = 0;
    runtime.gatewayProbeResponses.length = 0;
    runtime.gatewayProbeSettledCalls.length = 0;
  }
});

test("max reasoning effort is selectable only when the current model declares it", async () => {
  const originalStatus = runtime.status;
  const originalSwitchReasoningEffort = runtime.switchReasoningEffort;
  const maxModel = {
    ...browserModel(),
    reasoningEfforts: [...browserModel().reasoningEfforts, { id: "max", label: "Max" }]
  };
  runtime.reasoningEffortCalls.length = 0;
  runtime.status = async () => {
    const status = await originalStatus();
    status.models = [maxModel];
    status.gatewayProfiles[0].models = [maxModel];
    return status;
  };
  runtime.switchReasoningEffort = async (body) => {
    runtime.reasoningEffortCalls.push(body);
    return browserModelRuntimeResponse({ reasoningEffort: body.reasoningEffort ?? null, model: maxModel });
  };

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      const select = page.locator("#reasoning-effort-select");
      await select.waitFor();
      assert.equal(await select.isEnabled(), true);
      assert.deepEqual(await select.locator("option").allTextContents(), ["默认", "低", "中", "高", "极高", "最高"]);
      assert.equal(await select.locator("option[value='max']").count(), 1);

      await select.selectOption("max");
      await waitUntil(() => runtime.reasoningEffortCalls.length === 1);
      assert.equal(runtime.reasoningEffortCalls[0].reasoningEffort, "max");
      assert.equal(runtime.reasoningEffortCalls[0].providerId, "test-source");
      assert.equal(runtime.reasoningEffortCalls[0].modelId, "test-model");
      assert.equal(runtime.reasoningEffortCalls[0].sessionId, null);
      assert.match(runtime.reasoningEffortCalls[0].clientId, /^dashboard-/);
      await page.waitForFunction(() => document.querySelector("#reasoning-effort-select")?.value === "max");

      await select.selectOption("");
      await waitUntil(() => runtime.reasoningEffortCalls.length === 2);
      assert.equal(runtime.reasoningEffortCalls[1].reasoningEffort, null);
      assert.equal(runtime.reasoningEffortCalls[1].providerId, "test-source");
      assert.equal(runtime.reasoningEffortCalls[1].modelId, "test-model");
      assert.equal(runtime.reasoningEffortCalls[1].sessionId, null);
      assert.match(runtime.reasoningEffortCalls[1].clientId, /^dashboard-/);
      await page.waitForFunction(() => document.querySelector("#reasoning-effort-select")?.value === "");
      assert.equal(await select.inputValue(), "");
    });
  } finally {
    runtime.status = originalStatus;
    runtime.switchReasoningEffort = originalSwitchReasoningEffort;
    runtime.reasoningEffortCalls.length = 0;
  }
});

test("dashboard menus, form controls and computer toggles share the same desktop and mobile styles", async () => {
  for (const width of [390, 1360]) {
    await withDashboardPage({ width, height: 860 }, async page => {
      const radii = await page.evaluate(() => {
        const radius = selector => getComputedStyle(document.querySelector(selector)).borderTopLeftRadius;
        return { panel: radius("#computer-menu"), item: radius("#computer-menu button"),
          model: radius("#model-panel"), primary: radius("#new-task"), copy: radius("#copy-project-path") };
      });
      assert.equal(radii.model, radii.panel);
      assert.equal(radii.primary, radii.copy);
      if (width < 1200) await page.locator('#responsive-navigation [data-dashboard-view="settings"]').click();
      else await page.locator("#settings-button").click();
      await page.locator('[data-settings-section="network"]').click();
      const form = page.locator("form[data-settings-form='network']");
      const fields = form.locator("select, textarea");
      assert.deepEqual(await fields.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).borderTopLeftRadius)),
        [radii.item, radii.item, radii.item]);
      const mode = form.locator("select[name=mode]");
      if (await page.evaluate(() => CSS.supports("appearance: base-select") && CSS.supports("selector(select::picker(select))"))) {
        assert.equal(await mode.evaluate(el => getComputedStyle(el).appearance), "base-select");
        await mode.click();
        await page.keyboard.press("Escape");
        assert.equal(await form.isVisible(), true);
        assert.equal(await mode.inputValue(), "approved-web");
      }
      const controls = form.getByRole("group", { name: "后台主机电脑操控" });
      assert.equal(await controls.getByRole("checkbox").count(), 6);
      const capture = controls.getByRole("checkbox", { name: "允许截图" });
      await capture.press("Space");
      assert.equal(await capture.isChecked(), false);
      await controls.getByText("允许截图", { exact: true }).click();
      assert.equal(await capture.isChecked(), true);
      await assertNoPageOverflow(page, "network settings");
    });
  }
});

test("settings saves only changed fields and preserves a failed draft in place", async () => {
  runtime.settingsConfigCalls.length = 0;
  runtime.settingsConfigResponses.length = 0;
  runtime.settingsConfigResponses.push({
    delayMs: 500,
    result: { ok: false, status: 409, error: "测试设置保存失败" }
  });
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();

      for (const [section, names] of [
        ["agents", ["maxParallelReadonlyAgentRuns", "goalMaxAutoContinues"]],
        ["reliability", ["maxRetries", "timeoutSeconds", "idleTimeoutSeconds"]]
      ]) {
        await page.locator(`#settings-rail button[data-settings-section='${section}']`).click();
        for (const name of names) {
          assert.equal(await page.locator(`input[name='${name}']`).getAttribute("required"), "");
        }
      }

      await page.locator("#settings-rail button[data-settings-section='transcript']").click();
      const retention = page.locator("select[name='retentionDays']");
      assert.equal(await retention.getAttribute("required"), "");
      assert.equal(await retention.locator("option[value='3650']").textContent(), "10 年（期限上限）");
      assert.equal(await retention.locator("option[value='forever']").textContent(), "永久保留");

      await page.locator("#settings-rail button[data-settings-section='network']").click();
      const form = page.locator("form[data-settings-form='network']");
      assert.equal(await form.locator("option[value='open-dev']").getAttribute("disabled"), "");
      assert.equal(await form.locator("option[value='lab-only']").getAttribute("disabled"), null);
      await form.locator("select[name='mode']").selectOption("lab-only");
      await form.locator("textarea[name='allowedHosts']").fill("models.test\nrepair.test");
      await form.locator("select[name='saveTarget']").selectOption("global");
      await form.locator("button[type='submit']").click();

      await page.waitForFunction(() => document.querySelector("form[data-settings-form='network']")?.getAttribute("aria-busy") === "true");
      assert.equal(await form.locator("select[name='mode']").isDisabled(), true);
      assert.equal(await form.locator("textarea[name='allowedHosts']").isDisabled(), true);
      assert.equal(await form.locator("button[type='submit']").textContent(), "保存中");

      const feedback = page.locator("#settings-content > .settings-feedback.error");
      await feedback.waitFor();
      assert.match(await feedback.textContent(), /测试设置保存失败/);
      assert.equal(await form.locator("select[name='mode']").inputValue(), "lab-only");
      assert.equal(await form.locator("textarea[name='allowedHosts']").inputValue(), "models.test\nrepair.test");
      assert.equal(await form.locator("select[name='saveTarget']").inputValue(), "global");
      assert.equal(await form.locator("select[name='mode']").isEnabled(), true);
      assert.deepEqual(runtime.settingsConfigCalls[0], {
        section: "network",
        saveTarget: "global",
        sessionId: null,
        settings: { mode: "lab-only", allowedHosts: "models.test\nrepair.test" },
        changedFields: ["mode", "allowedHosts"]
      });

      await page.locator("#settings-rail button[data-settings-section='reliability']").click();
      const reliability = page.locator("form[data-settings-form='reliability']");
      await reliability.locator("input[name='timeoutSeconds']").fill("120");
      await reliability.locator("input[name='idleTimeoutSeconds']").fill("90");
      await reliability.locator("button[type='submit']").click();
      await waitUntil(() => runtime.settingsConfigCalls.length === 2);
      await page.locator("#settings-content > .settings-feedback.success").waitFor();
      assert.deepEqual(runtime.settingsConfigCalls[1].changedFields, ["timeoutMs", "idleTimeoutMs"]);
    });
  } finally {
    runtime.settingsConfigResponses.length = 0;
  }
});

test("transcript settings save permanent retention as an explicit null policy", async () => {
  runtime.settingsConfigCalls.length = 0;
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.locator("#settings-button").click();
    await page.locator("#settings-rail button[data-settings-section='transcript']").click();
    const form = page.locator("form[data-settings-form='transcript']");
    await form.locator("select[name='retentionDays']").selectOption("forever");
    await form.locator("button[type='submit']").click();
    await waitUntil(() => runtime.settingsConfigCalls.length === 1);
    await page.locator("#settings-content > .settings-feedback.success").waitFor();

    assert.deepEqual(runtime.settingsConfigCalls[0], {
      section: "transcript",
      saveTarget: "project",
      sessionId: null,
      settings: { enabled: true, retentionDays: null, encryption: "off" },
      changedFields: ["retentionDays"]
    });
    assert.equal(await form.locator("select[name='retentionDays']").inputValue(), "forever");
  });
});

test("gateway profile edit prefills its own endpoint and keeps the draft after failure", async () => {
  runtime.sourceImportCalls.length = 0;
  runtime.sourceImportResponses.length = 0;
  runtime.sourceImportResponses.push({
    delayMs: 500,
    result: { ok: false, status: 409, code: "SESSION_RUNNING", error: "测试模型保存失败" }
  });
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      const managedProfile = page.locator(".settings-profile-row", { hasText: "Managed source" });
      assert.equal(await managedProfile.locator("button[data-action='edit-gateway-profile']").isDisabled(), true);
      assert.equal(await managedProfile.locator("button[data-action='edit-gateway-profile']").textContent(), "只读");
      assert.equal(await managedProfile.locator("button[data-action='delete-gateway-profile']").isDisabled(), true);
      const profile = page.locator(".settings-profile-row", { hasText: "Repair source" });
      await profile.locator("button[data-action='edit-gateway-profile']").click();
      const form = page.locator("#model-config-form");
      await form.waitFor();

      assert.equal(await form.locator("input[name='gatewayUrl']").inputValue(), "https://repair.test/v1/responses");
      assert.equal(await form.locator("select[name='gatewayProtocol']").inputValue(), "openai-responses");
      assert.equal(await form.locator("input[name='modelId']").count(), 0);
      assert.equal(await form.locator("input[name='reasoningEfforts']").count(), 0);
      assert.equal(await form.locator("input[name='saveTarget'][value='global']").isChecked(), true);
      assert.equal(await form.locator("input[name='saveTarget'][value='global']").isEnabled(), true);
      assert.equal(await form.locator("input[name='saveTarget'][value='project']").isDisabled(), true);
      assert.match(await form.getByText("已有档案需保存回所属的全局配置。").textContent(), /全局配置/);

      await form.locator("input[name='routeName']").fill("repair");
      await form.locator("input[name='gatewayUrl']").fill("https://repaired.test/v1/responses");
      await form.locator("input[name='gatewayApiKey']").fill("sk-browser-draft-only");
      await form.locator("button[type='submit']").click();

      await waitUntil(() => runtime.sourceImportCalls.length === 1);
      await page.waitForFunction(() => document.querySelector("#model-config-form")?.getAttribute("aria-busy") === "true");
      assert.equal(await form.locator("input[name='gatewayUrl']").isDisabled(), true);
      assert.equal(await form.locator("input[name='gatewayApiKey']").isDisabled(), true);
      await form.locator(".model-config-feedback").waitFor({ state: "visible" });
      assert.match(await form.locator(".model-config-feedback").textContent(), /测试模型保存失败/);
      assert.doesNotMatch(await form.locator(".model-config-feedback").textContent(), /另一个窗口更新/);
      assert.equal(await form.locator("input[name='gatewayUrl']").inputValue(), "https://repaired.test/v1/responses");
      assert.equal(await form.locator("input[name='routeName']").inputValue(), "repair");
      assert.equal(await form.locator("input[name='gatewayApiKey']").inputValue(), "sk-browser-draft-only");
      assert.equal(await form.locator("input[name='gatewayApiKey']").isEnabled(), true);
      assert.equal(runtime.sourceImportCalls[0].kind, "refresh");
      assert.equal(runtime.sourceImportCalls[0].profileId, "repair-source");
      assert.equal(runtime.sourceImportCalls[0].saveTarget, "global");
      assert.equal(runtime.sourceImportCalls[0].gatewayApiKey, "sk-browser-draft-only");
    });
  } finally {
    runtime.sourceImportResponses.length = 0;
  }
});

test("stale source settings keep the draft and send scoped config revisions", async () => {
  runtime.sourceImportCalls.length = 0;
  runtime.sourceImportResponses.length = 0;
  runtime.sourceImportResponses.push({
    result: {
      ok: false,
      status: 409,
      code: "CONFIG_REVISION_CONFLICT",
      error: "stale settings"
    }
  });
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
      await page.locator(".settings-profile-row", { hasText: "Repair source" })
        .locator("button[data-action='edit-gateway-profile']").click();
      const form = page.locator("#model-config-form");
      await form.locator("input[name='routeName']").fill("repair");
      await form.locator("input[name='gatewayUrl']").fill("https://draft.test/v1/responses");
      await form.locator("input[name='gatewayApiKey']").fill("sk-draft-only");
      await form.locator("button[type='submit']").click();

      await form.locator(".model-config-feedback").waitFor({ state: "visible" });
      assert.match(await form.locator(".model-config-feedback").textContent(), /另一个窗口更新/);
      assert.equal(await form.locator("input[name='gatewayUrl']").inputValue(), "https://draft.test/v1/responses");
      assert.equal(await form.locator("input[name='routeName']").inputValue(), "repair");
      assert.equal(await form.locator("input[name='gatewayApiKey']").inputValue(), "sk-draft-only");

      const call = runtime.sourceImportCalls[0];
      assert.equal(call.kind, "refresh");
      assert.equal(call.scope, "global");
      assert.equal(call.providerId, "repair-source");
      assert.equal(call.expectedRevision, "global-r1");
      assert.equal(call.expectedCredentialsRevision, "credentials-r1");
    });
  } finally {
    runtime.sourceImportResponses.length = 0;
  }
});

test("settings saves a scoped default while the bottom selector stays tab-local", async () => {
  runtime.defaultModelCalls.length = 0;
  runtime.modelSwitchCalls.length = 0;
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.locator("#settings-button").click();
    await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
    await page.locator(".settings-model-row button[data-action='use-model']").click();
    await waitUntil(() => runtime.defaultModelCalls.length === 1);

    assert.deepEqual(runtime.defaultModelCalls[0], {
      scope: "project",
      providerId: "test-source",
      modelId: "test-model",
      reasoningEffort: "medium",
      expectedRevision: "project-r1"
    });
    assert.equal(runtime.modelSwitchCalls.length, 0);
    await page.locator("#settings-content > .settings-feedback.success").waitFor();
  });
});

test("model settings show each scope default and switch scope without saving", async () => {
  runtime.defaultModelCalls.length = 0;
  const originalStatus = runtime.status;
  const globalModel = {
    ...browserModel(),
    id: "global-model",
    label: "Global model",
    current: false,
    source: { id: "global-source", profileId: "global-source", label: "Global source" }
  };
  runtime.status = async () => {
    const status = await originalStatus();
    return {
      ...status,
      gatewayProfiles: [
        status.gatewayProfiles[0],
        {
          id: "global-source",
          label: "Global source",
          gatewayUrl: "https://global.test/v1/responses",
          gatewayProtocol: "openai-responses",
          apiKeyConfigured: true,
          modelAlias: globalModel.id,
          modelCount: 1,
          saveTarget: "global",
          current: false,
          models: [globalModel]
        }
      ],
      models: [browserModel(), globalModel],
      configV2: {
        ...status.configV2,
        defaultSelections: {
          project: { provider: "test-source", model: "test-model", reasoningEffort: "medium" },
          global: { provider: "global-source", model: "global-model", reasoningEffort: "high" }
        }
      }
    };
  };

  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");

      const summary = page.locator(".settings-default-summary");
      assert.match((await summary.textContent()).replace(/\s+/g, " "), /当前项目默认.*Test source.*Test model.*test-model/);
      assert.match((await page.locator(".settings-model-row.scope-default").textContent()).replace(/\s+/g, " "), /Test model.*此范围默认/);

      await page.locator("button[data-action='select-default-scope'][data-scope='global']").click();
      assert.equal(runtime.defaultModelCalls.length, 0);
      assert.match((await summary.textContent()).replace(/\s+/g, " "), /全局默认.*Global source.*Global model.*global-model/);

      await page.locator(".settings-profile-row", { hasText: "Global source" })
        .locator("button[data-action='inspect-profile']").click();
      assert.match((await page.locator(".settings-model-row.scope-default").textContent()).replace(/\s+/g, " "), /Global model.*此范围默认/);

      await page.locator(".settings-profile-row", { hasText: "Test source" })
        .locator("button[data-action='inspect-profile']").click();
      await page.locator(".settings-model-row button[data-action='use-model']").click();
      await waitUntil(() => runtime.defaultModelCalls.length === 1);
      assert.equal(runtime.defaultModelCalls[0].scope, "global");
      assert.equal(runtime.defaultModelCalls[0].providerId, "test-source");
      assert.equal(runtime.defaultModelCalls[0].modelId, "test-model");
    });
  } finally {
    runtime.status = originalStatus;
    runtime.defaultModelCalls.length = 0;
  }
});

test("desktop file preview width is adjustable, bounded, and persisted", async () => {
  await withDashboardPage({ width: 1440, height: 900 }, async (page) => {
    const preview = page.locator("#file-panel");
    const workspace = page.locator(".workspace");
    const handle = page.locator("#preview-resize-handle");
    assert.equal(await handle.isVisible(), true);
    assert.equal(await handle.getAttribute("role"), "separator");
    assert.equal(await handle.getAttribute("aria-valuemax"), "600");

    const initialWidth = (await preview.boundingBox()).width;
    assert.ok(Math.abs(initialWidth - 360) <= 1);
    const handleBounds = await handle.boundingBox();
    await page.mouse.move(handleBounds.x + 4, handleBounds.y + 120);
    await page.mouse.down();
    await page.mouse.move(handleBounds.x - 116, handleBounds.y + 120, { steps: 6 });
    await page.mouse.up();
    await waitForPreviewWidth(page, 480);
    const draggedWidth = (await preview.boundingBox()).width;
    assert.ok(Math.abs(draggedWidth - 480) <= 2, `unexpected dragged width ${draggedWidth}`);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelectorAll("#thread-list .thread-item").length === 2);
    await waitForPreviewWidth(page, draggedWidth);
    const reloadedWidth = (await preview.boundingBox()).width;
    const storedWidth = await page.evaluate(() => window.localStorage.getItem("ant-code-dashboard-preview-width"));
    assert.ok(
      Math.abs(reloadedWidth - draggedWidth) <= 2,
      `preview width was not persisted: dragged=${draggedWidth}, reloaded=${reloadedWidth}, stored=${storedWidth}`
    );

    await handle.focus();
    await page.keyboard.press("End");
    await waitForPreviewWidth(page, 600);
    const maximumWidth = (await preview.boundingBox()).width;
    assert.ok(Math.abs(maximumWidth - 600) <= 1, `expected maximum width 600, got ${maximumWidth}`);
    assert.ok((await workspace.boundingBox()).width >= 520);
    await page.keyboard.press("ArrowRight");
    await waitForPreviewWidth(page, 584);
    assert.ok(Math.abs((await preview.boundingBox()).width - 584) <= 1);

    await page.setViewportSize({ width: 1024, height: 900 });
    assert.equal(await handle.isVisible(), false);
    await page.setViewportSize({ width: 1440, height: 900 });
    await waitForPreviewWidth(page, 584);
    assert.ok(Math.abs((await preview.boundingBox()).width - 584) <= 1);

    await handle.dblclick();
    await waitForPreviewWidth(page, 360);
    assert.ok(Math.abs((await preview.boundingBox()).width - 360) <= 1);
    await page.locator("#collapse-preview").click();
    assert.equal(await handle.isVisible(), false);
    await assertNoPageOverflow(page, "resized preview");
  });
});

test("session activity uses one quiet status treatment per sidebar mode", async () => {
  Object.assign(runtime.sessions[0], { active: true, running: true, status: "running" });
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      const runningItem = page.locator(".thread-item[data-tone='running']");
      const dot = runningItem.locator(".thread-status-dot");
      await runningItem.waitFor();
      assert.equal(await runningItem.locator(".thread-status-badge").count(), 0);
      assert.notEqual(await dot.evaluate((node) => getComputedStyle(node).display), "none");
      assert.match(await runningItem.locator(".thread-open").getAttribute("aria-label"), /运行中/);
      assert.equal(await page.locator(".thread-item[data-tone='done'] .thread-status-badge").count(), 0);

      await page.locator("#collapse-sidebar").click();
      assert.notEqual(await dot.evaluate((node) => getComputedStyle(node).display), "none");
      assert.equal(await runningItem.locator(".thread-main").evaluate((node) => getComputedStyle(node).display), "none");
    });
  } finally {
    Object.assign(runtime.sessions[0], { active: false, running: false, status: "completed" });
  }
});

test("archived gateway failures show the upstream reason after reopening", async () => {
  const failure = {
    kind: "gateway",
    code: "GATEWAY_HTTP_ERROR",
    message: "Gateway returned HTTP 502",
    httpStatus: 502,
    upstreamMessage: "Upstream service temporarily unavailable",
    attempts: 6
  };
  runtime.sessionFailures.set("session-b", failure);
  Object.assign(runtime.sessions[1], { status: "gateway_error" });
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      const failedThread = page.locator(".thread-item[data-tone='error']", { hasText: "Session B" });
      await failedThread.waitFor();
      assert.equal(await failedThread.locator(".thread-status-badge").count(), 0);
      assert.match(await failedThread.locator(".thread-open").getAttribute("aria-label"), /失败/);
      await page.locator(".thread-open", { hasText: "Session B" }).click();
      const card = page.locator(".activity-card.danger", { hasText: "模型请求失败" });
      await card.waitFor();
      assert.match(await card.textContent(), /Upstream service temporarily unavailable/);
      assert.match(await card.textContent(), /HTTP 502/);
      assert.match(await card.textContent(), /已尝试 6 次/);
      assert.match(await card.textContent(), /GATEWAY_HTTP_ERROR/);
      assert.equal(await card.locator(".activity-head").getAttribute("aria-expanded"), "true");
    });
  } finally {
    runtime.sessionFailures.delete("session-b");
    Object.assign(runtime.sessions[1], { status: "completed" });
  }
});

test("model picker groups connections and switches the original provider on desktop and mobile", async () => {
  const originalStatus = runtime.status;
  const originalSwitch = runtime.switchModel;
  const originalSettings = runtime.settingsConfig;
  const originalSave = runtime.saveSettingsConfig;
  const base = await originalStatus();
  let current = "local-a";
  const profiles = ["local-a", "local-b", "local-c"].map((id, index) => ({
    id, label: "127.0.0.1", connectionGroupId: index < 2 ? "local-a" : "local-c",
    gatewayUrl: index < 2 ? "http://127.0.0.1:9000/v1" : "http://127.0.0.1:9001/v1", gatewayProtocol: "openai-chat", ready: true,
    activeCredentialProfileId: index < 2 ? "local-a" : "local-c",
    modelAlias: `model-${index}`, models: [{ ...browserModel(), id: `model-${index}`, label: `Model ${index}`, source: { id, profileId: id, label: "127.0.0.1" } }]
  }));
  const status = () => {
    const profile = profiles.find((item) => item.id === current);
    return { ...base, sessionStatus: { ...base.sessionStatus, model: profile.modelAlias, providerId: current, selectionResolved: true },
      gatewayConfig: { ...base.gatewayConfig, activeProfileId: current },
      gatewayProfiles: profiles.map((item) => ({ ...item, current: item.id === current })), models: profile.models };
  };
  runtime.status = async () => status();
  let credential = "local-a";
  runtime.settingsConfig = async () => ({ ...(await originalSettings.call(runtime)), gatewayProfiles: status().gatewayProfiles.map((p) => ({ ...p, activeCredentialProfileId: p.id === "local-c" ? "local-c" : credential })) });
  runtime.saveSettingsConfig = async (body) => {
    assert.equal(body.section, "source-credential");
    assert.equal(body.settings.profileId, "local-b");
    assert.equal(body.saveTarget, "project");
    credential = "local-b";
    return { ok: true };
  };
  runtime.switchModel = async (body) => {
    assert.equal(body.providerId, "local-b");
    assert.equal(body.modelId, "model-1");
    current = body.providerId;
    return { ok: true, ...status() };
  };
  try {
    for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      current = "local-a";
      credential = "local-a";
      await withDashboardPage(viewport, async (page) => {
        await page.locator("#model-status-toggle").click();
        const panel = page.locator("#model-panel");
        assert.equal(await panel.locator("select").count(), 0);
        assert.deepEqual(
          await panel.locator("button[data-action='pick-model']").evaluateAll((buttons) => buttons.map((button) => button.dataset.modelId)),
          ["model-0", "model-1", "model-2"]
        );
        await panel.locator("button[data-action='pick-model'][data-profile-id='local-b'][data-model-id='model-1']").click();
        await waitUntil(() => current === "local-b");
        await page.waitForFunction(() => document.querySelector("#model-status")?.textContent?.includes("Model 1"));
        await page.locator("#settings-button").click();
        await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
        assert.equal(await page.locator("input[data-action='select-source-credential']").count(), 0);
      });
    }
  } finally {
    runtime.status = originalStatus;
    runtime.switchModel = originalSwitch;
    runtime.settingsConfig = originalSettings;
    runtime.saveSettingsConfig = originalSave;
  }
});

test("legacy sessions keep provider, model list, and reasoning effort atomic", async () => {
  const originalStatus = runtime.status;
  const originalSwitchModel = runtime.switchModel;
  const originalSwitchReasoningEffort = runtime.switchReasoningEffort;
  const baseStatus = await originalStatus();
  const grokModel = {
    ...browserModel(),
    id: "grok-4.6",
    label: "Grok 4.6",
    source: { id: "grok", profileId: "grok", label: "Grok" }
  };
  const sharedGrokModel = {
    ...grokModel,
    id: "shared-model",
    label: "Shared model"
  };
  const deepseekPro = {
    ...browserModel(),
    id: "deepseek-v4-pro",
    label: "DeepSeek V4 Pro",
    source: { id: "deepseek", profileId: "deepseek", label: "DeepSeek" },
    reasoningEfforts: [{ id: "off", label: "Off" }, { id: "high", label: "High" }, { id: "max", label: "Max" }]
  };
  const glmModel = {
    ...deepseekPro,
    id: "glm-5.2",
    label: "GLM 5.2"
  };
  const sharedDeepSeekModel = {
    ...deepseekPro,
    id: "shared-model",
    label: "Shared model"
  };
  const gatewayProfiles = [{
    id: "grok",
    label: "Grok",
    gatewayUrl: "https://grok.test/v1/responses",
    gatewayProtocol: "openai-responses",
    apiKeyConfigured: true,
    modelAlias: grokModel.id,
    modelCount: 2,
    current: true,
    models: [grokModel, sharedGrokModel]
  }, {
    id: "deepseek",
    label: "DeepSeek",
    gatewayUrl: "https://deepseek.test/v1/chat/completions",
    gatewayProtocol: "openai-chat",
    apiKeyConfigured: true,
    modelAlias: deepseekPro.id,
    modelCount: 3,
    current: false,
    models: [deepseekPro, glmModel, sharedDeepSeekModel]
  }];
  runtime.status = async () => ({
    ...baseStatus,
    sessionStatus: { ...baseStatus.sessionStatus, model: grokModel.id },
    gatewayConfig: { ...baseStatus.gatewayConfig, activeProfileId: "grok" },
    gatewayProfiles,
    models: [grokModel]
  });
  runtime.switchModel = async (body) => {
    runtime.modelSwitchCalls.push(body);
    const profile = gatewayProfiles.find((candidate) => candidate.id === body.providerId);
    const model = profile?.models.find((candidate) => candidate.id === body.modelId);
    assert.ok(profile && model, "browser model switch must use one configured provider/model pair");
    return {
      ok: true,
      sessionStatus: {
        model: model.id,
        providerId: profile.id,
        reasoningEffort: null,
        selectionResolved: true,
        selectionIssue: null,
        context: { usedTokens: 0, totalTokens: 200000, inputTokens: 0 }
      },
      gatewayConfig: { ...baseStatus.gatewayConfig, activeProfileId: profile.id },
      gatewayProfiles: gatewayProfiles.map((candidate) => ({ ...candidate, current: candidate.id === profile.id })),
      models: profile.models,
      agentModelTiers: {},
      visionAgent: { enabled: true, model: "", autoUseWhenMainModelTextOnly: true }
    };
  };
  runtime.switchReasoningEffort = async (body) => {
    runtime.reasoningEffortCalls.push(body);
    const profile = gatewayProfiles.find((candidate) => candidate.id === body.providerId);
    const model = profile?.models.find((candidate) => candidate.id === body.modelId);
    assert.ok(profile && model, "reasoning switch must keep the configured provider/model pair");
    return {
      ok: true,
      sessionStatus: {
        model: model.id,
        providerId: profile.id,
        reasoningEffort: body.reasoningEffort,
        selectionResolved: true,
        selectionIssue: null,
        context: { usedTokens: 0, totalTokens: 200000, inputTokens: 0 }
      },
      gatewayConfig: { ...baseStatus.gatewayConfig, activeProfileId: profile.id },
      gatewayProfiles: gatewayProfiles.map((candidate) => ({ ...candidate, current: candidate.id === profile.id })),
      models: profile.models
    };
  };
  runtime.modelSwitchCalls.length = 0;
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.waitForFunction(() => /Grok\s*·\s*Grok 4\.6/.test(document.querySelector("#model-status")?.textContent ?? ""));
      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
      assert.equal(await page.locator(".settings-profile-row", { hasText: "Grok" }).count(), 1);
      assert.equal(await page.locator(".settings-profile-row", { hasText: "DeepSeek" }).count(), 1);
      await page.locator("#settings-back").click();

      await page.locator("#model-status-toggle").click();
      const panel = page.locator("#model-panel");
      assert.deepEqual(await panel.locator("h3").allTextContents(), ["Grok", "DeepSeek"]);
      await panel.locator("button[data-action='pick-model'][data-profile-id='deepseek'][data-model-id='deepseek-v4-pro']").click();
      await page.waitForFunction(() => /DeepSeek\s*·\s*DeepSeek V4 Pro/.test(document.querySelector("#model-status")?.textContent ?? ""));
      assert.equal(await page.locator("#reasoning-effort-select option[value='max']").count(), 1);

      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
      assert.equal(await page.locator(".settings-profile-row", { hasText: "Grok" }).count(), 1);
      assert.equal(await page.locator(".settings-profile-row", { hasText: "DeepSeek" }).count(), 1);
    });

    runtime.sessionModelOverrides.set("session-b", "glm-5.2");
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator(".thread-open", { hasText: "Session B" }).click();
      await page.waitForFunction(() => /DeepSeek\s*·\s*GLM 5\.2/.test(document.querySelector("#model-status")?.textContent ?? ""));
      assert.match(await page.locator("#model-status").textContent(), /DeepSeek\s*·\s*GLM 5\.2/);
      assert.deepEqual(await page.locator("#reasoning-effort-select option").allTextContents(), ["默认", "关闭", "高", "最高"]);

      await page.locator("#model-status-toggle").click();
      const panel = page.locator("#model-panel");
      assert.equal(await panel.locator("button[data-action='pick-model'][data-profile-id='deepseek'][data-model-id='glm-5.2']").getAttribute("aria-current"), "true");
      assert.deepEqual(
        await panel.locator("section").nth(1).locator("button").allTextContents(),
        ["deepseek-v4-pro (DeepSeek V4 Pro)", "glm-5.2 (GLM 5.2)", "shared-model (Shared model)"]
      );

      runtime.reasoningEffortCalls.length = 0;
      await page.keyboard.press("Escape");
      await page.locator("#reasoning-effort-select").selectOption("max");
      await waitUntil(() => runtime.reasoningEffortCalls.length === 1);
      assert.deepEqual(
        {
          providerId: runtime.reasoningEffortCalls[0].providerId,
          modelId: runtime.reasoningEffortCalls[0].modelId,
          reasoningEffort: runtime.reasoningEffortCalls[0].reasoningEffort,
          sessionId: runtime.reasoningEffortCalls[0].sessionId,
          clientId: runtime.reasoningEffortCalls[0].clientId
        },
        {
          providerId: "deepseek",
          modelId: "glm-5.2",
          reasoningEffort: "max",
          sessionId: "session-b",
          clientId: undefined
        }
      );

      const modelSwitchCount = runtime.modelSwitchCalls.length;
      await page.locator("#settings-button").click();
      const inspectedSource = page.locator(".settings-current-source");
      await page.locator("button[data-action='inspect-profile'][data-profile-id='grok']").click();
      await page.waitForFunction(() => (
        document.querySelector(".settings-current-source")?.textContent?.includes("Grok")
        && document.querySelectorAll(".settings-model-list .settings-model-row strong").length === 2
      ));
      assert.match(await inspectedSource.textContent(), /Grok/);
      assert.match(await inspectedSource.textContent(), /grok\.test/);
      assert.deepEqual(
        await page.locator(".settings-model-list .settings-model-row strong").allTextContents(),
        ["Grok 4.6", "Shared model"]
      );
      await page.locator("button[data-action='inspect-profile'][data-profile-id='deepseek']").click();
      await page.waitForFunction(() => (
        document.querySelector(".settings-current-source")?.textContent?.includes("DeepSeek")
        && document.querySelectorAll(".settings-model-list .settings-model-row strong").length === 3
      ));
      assert.match(await inspectedSource.textContent(), /DeepSeek/);
      assert.match(await inspectedSource.textContent(), /deepseek\.test/);
      assert.deepEqual(
        await page.locator(".settings-model-list .settings-model-row strong").allTextContents(),
        ["DeepSeek V4 Pro", "GLM 5.2", "Shared model"]
      );
      assert.equal(runtime.modelSwitchCalls.length, modelSwitchCount);
      assert.match(await page.locator("#model-status").textContent(), /DeepSeek\s*·\s*GLM 5\.2/);
      await page.locator("#settings-back").click();

      await page.locator("#new-task").click();
      await page.waitForFunction(() => /Grok\s*·\s*Grok 4\.6/.test(document.querySelector("#model-status")?.textContent ?? ""));
      assert.match(await page.locator("#model-status").textContent(), /Grok\s*·\s*Grok 4\.6/);
    });

    runtime.sessionModelOverrides.set("session-b", "shared-model");
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator(".thread-open", { hasText: "Session B" }).click();
      await page.waitForFunction(() => document.querySelector("#model-status")?.textContent?.includes("需要重新选择模型"));
      assert.match(await page.locator("#model-status").textContent(), /需要重新选择模型/);
      assert.doesNotMatch(await page.locator("#model-status").textContent(), /Grok|DeepSeek|shared-model/i);
      assert.equal(await page.locator("#send-button").textContent(), "选择模型");
      assert.equal(await page.locator("#send-button").isDisabled(), true);
      assert.deepEqual(await page.locator("#reasoning-effort-select option").allTextContents(), ["不可用"]);

      await page.locator("#model-status-toggle").click();
      const panel = page.locator("#model-panel");
      assert.equal(await panel.locator("button[data-action='pick-model'][aria-current='true']").count(), 0);
      assert.equal(await panel.locator("button[data-action='pick-model'][data-profile-id='grok'][data-model-id='shared-model']").count(), 1);
      assert.equal(await panel.locator("button[data-action='pick-model'][data-profile-id='deepseek'][data-model-id='shared-model']").count(), 1);

      await panel.locator("button[data-action='pick-model'][data-profile-id='grok'][data-model-id='grok-4.6']").click();
      await page.waitForFunction(() => /Grok\s*·\s*Grok 4\.6/.test(document.querySelector("#model-status")?.textContent ?? ""));
      assert.deepEqual(
        { providerId: runtime.modelSwitchCalls.at(-1).providerId, modelId: runtime.modelSwitchCalls.at(-1).modelId },
        { providerId: "grok", modelId: "grok-4.6" }
      );
      assert.equal(await page.locator("#send-button").isEnabled(), true);
    });
  } finally {
    runtime.status = originalStatus;
    runtime.switchModel = originalSwitchModel;
    runtime.switchReasoningEffort = originalSwitchReasoningEffort;
    runtime.sessionModelOverrides.delete("session-b");
    runtime.reasoningEffortCalls.length = 0;
  }
});

test("late session A response cannot replace the last selected session B", async () => {
  runtime.readCalls.length = 0;
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.locator(".thread-open", { hasText: "Session A" }).click();
    await waitUntil(() => runtime.readCalls.includes("session-a"));
    await page.locator(".thread-open", { hasText: "Session B" }).click();

    await page.locator(".message.assistant .message-body").filter({ hasText: "SESSION_B_FINAL" }).waitFor();
    await page.waitForTimeout(260);

    assert.deepEqual(runtime.readCalls.slice(0, 2), ["session-a", "session-b"]);
    assert.equal(await page.locator(".message.assistant .message-body", { hasText: "SESSION_A_STALE" }).count(), 0);
    assert.match(await page.locator(".thread-item.active .thread-title").textContent(), /Session B/);
  });
});

test("quick mode sources fold into the same thinking process live and after reload", async () => {
  const sessionId = "session-b";
  const passage = "The original passage only describes adults.";
  const answer = "结果见正文［1］。 [模型正文链接](https://example.org/related)";
  const sourceAppendix = `［1］网页正文 · [出处](https://example.org/trial)\n\n\`\`\`quote\n${passage}\n\`\`\``;
  const text = `${answer}\n\n${sourceAppendix}`;
  runtime.activeSessionIds.add(sessionId);
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator(".thread-open", { hasText: "Session B" }).click();
      await page.waitForFunction(() => globalThis.__dashboardEventSources?.length > 0);
      await page.evaluate(({ text, sourceAppendix }) => {
        const source = globalThis.__dashboardEventSources.at(-1);
        source.emit("dashboard", { type: "assistant_final", sequence: 1, text, sourceAppendix });
      }, { text, sourceAppendix });

      const body = page.locator(".message.assistant .message-body", { hasText: "结果见正文" });
      const process = page.locator("details.draft-summary");
      const sourceLink = process.getByRole("link", { name: "出处" });
      const verify = async () => {
        await body.waitFor();
        assert.match(await body.textContent(), /结果见正文［1］/);
        assert.equal(await body.getByRole("link", { name: "模型正文链接" }).getAttribute("href"), "https://example.org/related");
        assert.equal(await body.locator("blockquote").count(), 0);
        assert.equal(await process.count(), 1);
        assert.equal(await process.getAttribute("open"), null);
        assert.equal(await process.getByText(passage).isVisible(), false);
        await process.locator("summary", { hasText: "思考过程" }).click();
        assert.equal(await sourceLink.getAttribute("href"), "https://example.org/trial");
        assert.equal(await process.getByText("引用来源").isVisible(), true);
        assert.equal(await process.locator("blockquote").textContent(), passage);
      };
      await verify();

      runtime.transcriptOverrides.set(sessionId, [
        { role: "assistant", thinkingProcess: true, content: "查阅网页原文。" },
        { role: "assistant", content: text, sourceAppendix }
      ]);
      await page.reload();
      await verify();
      assert.equal(await process.getByText("查阅网页原文。").isVisible(), true);

      const previousReply = [
        "结论见正文［1］［2］。 [正文中的参考链接](https://example.org/background)",
        "> 正文引用应保留",
        "［1］网页正文 · [出处](https://example.org/first)\n\n```quote\n第一段网页正文\n```",
        "［2］网页正文 · [出处](https://example.org/second)\n\n```quote\n第二段网页正文\n```"
      ].join("\r\n\r\n");
      runtime.transcriptOverrides.set(sessionId, [
        { role: "assistant", thinkingProcess: true, content: "历史工具活动。" },
        { role: "assistant", content: previousReply }
      ]);
      await page.reload();
      const historicalBody = page.locator(".message.assistant .message-body", { hasText: "结论见正文" });
      await historicalBody.waitFor();
      assert.equal(await historicalBody.locator("blockquote").count(), 1);
      assert.equal(await historicalBody.getByRole("link", { name: "出处" }).count(), 0);
      assert.equal(await historicalBody.getByRole("link", { name: "正文中的参考链接" }).count(), 1);
      assert.equal(await process.count(), 1);
      assert.equal(await process.getAttribute("open"), null);
      await process.locator("summary", { hasText: "思考过程" }).click();
      assert.deepEqual(await process.locator("blockquote").allTextContents(), ["第一段网页正文", "第二段网页正文"]);
      assert.equal(await process.getByText("历史工具活动。").isVisible(), true);
    }, { fakeEventSource: true });
  } finally {
    runtime.transcriptOverrides.delete(sessionId);
    runtime.activeSessionIds.delete(sessionId);
  }
});

test("computer controls open upwards, dismiss without acting and submit only the selected action", async () => {
  for (const width of [1280, 390]) {
    await withDashboardPage({ width, height: 780 }, async page => {
      const actions = [];
      await page.route("**/api/computer/control", async route => {
        const { action } = route.request().postDataJSON();
        actions.push(action);
        await route.fulfill({ json: { ok: true, mode: "pause", message: "已暂停" } });
      });
      if (width < 1200) await page.locator('#responsive-navigation [data-dashboard-view="sessions"]').click();
      const trigger = page.locator("#computer-control");
      const menu = page.locator("#computer-menu");
      await trigger.click();
      const panel = await menu.boundingBox();
      const button = await trigger.boundingBox();
      assert.ok(panel.y >= 0 && panel.y + panel.height < button.y);
      assert.equal(button.height, (await page.locator("#shutdown-button").boundingBox()).height);
      assert.deepEqual(await menu.getByRole("menuitem").evaluateAll(items => items.map(item => item.value)),
        ["status", "pause", "takeover", "resume", "stop"]);
      await page.keyboard.press("Escape");
      assert.ok(await menu.isHidden());
      assert.equal(await page.evaluate(() => document.activeElement.id), "computer-control");
      await trigger.click();
      await page.locator(".brand-name").click();
      assert.equal(await trigger.getAttribute("aria-expanded"), "false");
      assert.deepEqual(actions, []);
      await trigger.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      assert.equal(await page.evaluate(() => document.activeElement.value), "pause");
      await page.keyboard.press("Enter");
      await trigger.filter({ hasText: "操控已暂停" }).waitFor();
      assert.ok(await menu.isHidden());
      assert.deepEqual(actions, ["pause"]);
    });
  }
});

test("shutdown dialog traps focus, closes on Escape, and restores its trigger", async () => {
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    const trigger = page.locator("#shutdown-button:visible, #header-shutdown-button:visible").first();
    const triggerId = await trigger.getAttribute("id");
    await trigger.focus();
    await trigger.click();
    await page.locator("#shutdown-confirm:not([disabled])").waitFor();

    assert.equal(await page.locator("#shutdown-panel").getAttribute("aria-modal"), "true");
    assert.equal(await page.locator("#session-panel").evaluate((node) => node.inert), true);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "shutdown-cancel");

    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "shutdown-confirm");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "shutdown-cancel");

    await page.keyboard.press("Escape");
    await page.locator("#shutdown-panel").waitFor({ state: "hidden" });
    await page.waitForFunction((expected) => document.activeElement?.id === expected, triggerId);
    assert.equal(await page.locator("#session-panel").evaluate((node) => node.inert), false);
  });
});

test("shutdown dialog recovers when lifecycle inspection never responds", async () => {
  runtime.stallLifecycleStatus = true;
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      const trigger = page.locator("#shutdown-button:visible, #header-shutdown-button:visible").first();
      await trigger.click();
      const confirm = page.locator("#shutdown-confirm");
      assert.equal(await confirm.isDisabled(), true);
      assert.equal(await confirm.textContent(), "检查中");

      await page.locator("#shutdown-cancel").click();
      await page.locator("#shutdown-panel").waitFor({ state: "hidden" });
      assert.equal(await trigger.isEnabled(), true);

      await trigger.click();
      assert.equal(await confirm.textContent(), "检查中");
      await page.reload({ waitUntil: "domcontentloaded", timeout: 5000 });
      await page.waitForFunction(() => document.querySelectorAll("#thread-list .thread-item").length === 2);
      assert.equal(await page.locator("#shutdown-panel").isHidden(), true);

      const refreshedTrigger = page.locator("#shutdown-button:visible, #header-shutdown-button:visible").first();
      await refreshedTrigger.click();

      await page.waitForFunction(() => {
        const button = document.querySelector("#shutdown-confirm");
        return button && !button.disabled && button.textContent === "强制关闭";
      }, null, { timeout: 8000 });
      assert.match(await page.locator("#shutdown-copy").textContent(), /活动检查超时/);
      await page.locator("#shutdown-cancel").click();
      await page.locator("#shutdown-panel").waitFor({ state: "hidden" });
      assert.equal(await refreshedTrigger.isEnabled(), true);
    });
  } finally {
    runtime.stallLifecycleStatus = false;
  }
});

test("permission radiogroup supports arrow, Home, and End keyboard behavior", async () => {
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    const plan = page.locator("#permission-mode button[data-mode='plan']");
    const workspace = page.locator("#permission-mode button[data-mode='workspace']");
    const fullAccess = page.locator("#permission-mode button[data-mode='fullAccess']");

    await plan.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await workspace.getAttribute("aria-checked"), "true");
    assert.equal(await workspace.getAttribute("tabindex"), "0");
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.mode), "workspace");

    await page.keyboard.press("Home");
    assert.equal(await plan.getAttribute("aria-checked"), "true");
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.mode), "plan");

    await page.keyboard.press("End");
    await page.locator("#permission-confirm-panel:not(.hidden)").waitFor();
    await page.waitForFunction(() => document.activeElement?.dataset.action === "cancel");
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.action), "cancel");
    assert.equal(await fullAccess.getAttribute("aria-checked"), "false");
    await page.keyboard.press("Escape");
    await page.locator("#permission-confirm-panel").waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.dataset.mode === "fullAccess");
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.mode), "fullAccess");
  });
});

test("question review preserves the draft while allowing transcript-only inspection", async () => {
  runtime.activeSessionIds.add("session-b");
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.locator(".thread-open", { hasText: "Session B" }).click();
    await page.waitForFunction(() => globalThis.__dashboardEventSources?.length > 0);
    await page.evaluate(() => {
      const transcript = document.querySelector("#transcript");
      for (let index = 0; index < 80; index += 1) {
        const message = document.createElement("div");
        message.className = "message assistant";
        message.textContent = `用于回看滚动的历史消息 ${index + 1}`;
        transcript.append(message);
      }
      globalThis.__dashboardEventSources.at(-1).emit("dashboard", {
        sequence: 1,
        type: "question_required",
        question: {
          id: "question-review-test",
          header: "确认实现范围",
          question: "请结合上方长对话核对实现边界、验收标准和风险说明，再决定是否继续。",
          allowCustom: true,
          confirmLabel: "确认继续",
          choices: [
            { value: "complete", label: "范围完整", description: "按当前方案继续执行" },
            { value: "adjust", label: "需要调整", description: "补充修改意见后再继续" }
          ]
        }
      });
    });

    const panel = page.locator("#question-panel");
    await panel.locator("button[data-action='review-conversation']").waitFor();
    const bounds = await panel.boundingBox();
    assert.ok(bounds.width >= 780, `question panel is too narrow: ${JSON.stringify(bounds)}`);
    assert.ok(bounds.height >= 560, `question panel is too short: ${JSON.stringify(bounds)}`);
    assert.equal(await page.locator(".transcript-stage").evaluate((node) => node.inert), true);

    await panel.locator(".question-input").fill("先回看前文，再保留这段补充说明");
    await panel.locator("button[data-choice='adjust']").click();
    await panel.locator("button[data-action='review-conversation']").click();

    assert.equal(await panel.evaluate((node) => node.classList.contains("question-reviewing")), true);
    assert.equal(await page.locator(".transcript-stage").evaluate((node) => node.inert), false);
    assert.equal(await page.locator("#session-panel").evaluate((node) => node.inert), true);
    assert.equal(await page.locator(".composer").evaluate((node) => node.inert), true);
    const scrollResult = await page.locator("#transcript").evaluate((node) => {
      node.scrollTop = Math.max(1, Math.floor(node.scrollHeight / 2));
      return { scrollTop: node.scrollTop, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight };
    });
    assert.ok(scrollResult.scrollHeight > scrollResult.clientHeight);
    assert.ok(scrollResult.scrollTop > 0);

    await panel.locator("button[data-action='return-to-question']").click();
    assert.equal(await panel.getAttribute("aria-modal"), "true");
    assert.equal(await panel.locator(".question-input").inputValue(), "先回看前文，再保留这段补充说明");
    assert.equal(await panel.locator("button[data-choice='adjust']").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".transcript-stage").evaluate((node) => node.inert), true);

    await panel.locator("button[data-action='review-conversation']").click();
    await page.keyboard.press("Escape");
    assert.equal(await panel.getAttribute("aria-modal"), "true");

    await page.evaluate(() => {
      const source = globalThis.__dashboardEventSources.at(-1);
      source.emit("dashboard", {
        sequence: 2,
        type: "question_resolved",
        answer: "测试完成",
        selectedChoices: ["adjust"]
      });
    });
    await panel.waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.body.dataset.dashboardView === "conversation");
    await page.evaluate(() => {
      globalThis.__dashboardEventSources.at(-1).emit("dashboard", {
        sequence: 3,
        type: "question_required",
        question: {
          id: "question-review-mobile-test",
          header: "手机端确认",
          question: "在手机尺寸下核对需求信息，并确认可以回看聊天记录。",
          allowCustom: true,
          choices: [{ value: "ok", label: "确认", description: "移动端布局正确" }]
        }
      });
    });
    await panel.locator("button[data-action='review-conversation']").waitFor();
    const mobileBounds = await panel.boundingBox();
    assert.ok(mobileBounds.x >= 0 && mobileBounds.y >= 0);
    assert.ok(mobileBounds.x + mobileBounds.width <= 390);
    assert.ok(mobileBounds.y + mobileBounds.height <= 844);
    await assertNoPageOverflow(page, "mobile question modal");

    await panel.locator("button[data-action='review-conversation']").click();
    const mobileReviewBounds = await panel.boundingBox();
    assert.ok(mobileReviewBounds.y + mobileReviewBounds.height < 844 - 48, "review bar overlaps mobile navigation");
    assert.equal(await page.locator(".transcript-stage").evaluate((node) => node.inert), false);
    await assertNoPageOverflow(page, "mobile question review");
    }, { fakeEventSource: true });
  } finally {
    runtime.activeSessionIds.delete("session-b");
  }
});

test("reconnection restores interactions and keeps retrying loopback when the browser reports offline", async () => {
  runtime.activeSessionIds.add("session-b");
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator(".thread-open", { hasText: "Session B" }).click();
      await page.waitForFunction(() => globalThis.__dashboardEventSources?.length > 0);
      await page.clock.install();
      await page.evaluate(() => {
        Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
        globalThis.__dashboardEventSources.at(-1).emit("error");
      });
      for (let attempt = 0; attempt < 9; attempt++) {
        await page.clock.runFor(16_000);
        await page.evaluate(() => globalThis.__dashboardEventSources.at(-1).emit("error"));
      }
      assert.ok(await page.evaluate(() => globalThis.__dashboardEventSources.length) > 6);
      await page.clock.runFor(16_000);
      await page.evaluate(() => {
        const source = globalThis.__dashboardEventSources.at(-1);
        source.emit("open");
        source.emit("heartbeat");
        source.emit("dashboard", {
          type: "session_sync", sequence: 1000, replayGap: true,
          running: true, turnId: "sync-turn", queue: [], questions: [],
          approvals: [{ id: "sync-approval", toolName: "write_file", reason: "恢复权限确认", input: { path: "notes.txt" } }]
        });
      });
      assert.equal(await page.locator("#connection-status").getAttribute("data-state"), "connected");
      assert.equal(await page.locator("#approval-panel").isVisible(), true);
      await page.evaluate(() => globalThis.__dashboardEventSources.at(-1).emit("dashboard", {
        type: "session_sync", sequence: 1001, running: true, turnId: "sync-turn", queue: [], approvals: [],
        questions: [{ id: "sync-question", question: "恢复需求确认", allowCustom: true, choices: [] }]
      }));
      assert.equal(await page.locator("#approval-panel").isHidden(), true);
      await page.locator("#question-panel .question-input").fill("保留我的草稿");
      await page.evaluate(() => globalThis.__dashboardEventSources.at(-1).emit("dashboard", {
        type: "session_sync", sequence: 1001, running: true, turnId: "sync-turn", queue: [], approvals: [],
        questions: [{ id: "sync-question", question: "恢复需求确认", allowCustom: true, choices: [] }]
      }));
      assert.equal(await page.locator("#question-panel .question-input").inputValue(), "保留我的草稿");
      await page.evaluate(() => globalThis.__dashboardEventSources.at(-1).emit("dashboard", {
        type: "session_sync", sequence: 1002, running: false, queue: [], approvals: [], questions: []
      }));
      assert.equal(await page.locator("#question-panel").isHidden(), true);
      assert.doesNotMatch(await page.locator("#run-status").textContent(), /任务状态未知/);
    }, { fakeEventSource: true });
  } finally {
    runtime.activeSessionIds.delete("session-b");
  }
});

test("permission approval dialog stays on screen and does not leave a stuck wait bar", async () => {
  runtime.activeSessionIds.add("session-b");
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator(".thread-open", { hasText: "Session B" }).click();
      await page.waitForFunction(() => globalThis.__dashboardEventSources?.length > 0);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForFunction(() => document.body.dataset.dashboardView === "conversation");
      await page.evaluate(() => {
        const source = globalThis.__dashboardEventSources.at(-1);
        source.emit("dashboard", {
          sequence: 1,
          id: "approval-1",
          type: "approval_required",
          approval: {
            id: "approval-1",
            toolName: "web_search",
            reason: "子智能体需要搜索 GitHub 项目",
            preview: ["q=ant-code"]
          },
          activity: {
            id: "activity-approval-1",
            title: "等待权限确认",
            detail: "web_search",
            status: "waiting",
            source: "permission"
          }
        });
        source.emit("dashboard", {
          sequence: 2,
          id: "approval-2",
          type: "approval_required",
          approval: {
            id: "approval-2",
            toolName: "web_fetch",
            reason: "子智能体需要打开搜索结果",
            preview: ["https://github.com/example"]
          },
          activity: {
            id: "activity-approval-2",
            title: "等待权限确认",
            detail: "web_fetch",
            status: "waiting",
            source: "permission"
          }
        });
      });

      const panel = page.locator("#approval-panel");
      await panel.locator("button[data-action='allow-once']").waitFor();
      const first = await panel.evaluate((node) => {
        const bounds = node.getBoundingClientRect();
        return {
          parent: node.parentElement?.tagName,
          hidden: node.classList.contains("hidden"),
          modal: node.classList.contains("modal-interaction"),
          title: node.querySelector("#approval-title")?.textContent ?? "",
          left: bounds.left,
          top: bounds.top,
          right: bounds.right,
          bottom: bounds.bottom
        };
      });
      assert.equal(first.parent, "BODY");
      assert.equal(first.hidden, false);
      assert.equal(first.modal, true);
      assert.match(first.title, /搜索网页/);
      assert.match(first.title, /还有 1 个排队/);
      assert.ok(first.left >= 0 && first.top >= 0, `approval dialog clipped at origin: ${JSON.stringify(first)}`);
      assert.ok(first.right <= 390 && first.bottom <= 844, `approval dialog outside mobile viewport: ${JSON.stringify(first)}`);
      assert.equal(await page.locator("#live-title").textContent(), "等待权限确认 · 还有 1 个排队");

      await page.evaluate(() => {
        globalThis.__dashboardEventSources.at(-1).emit("dashboard", {
          sequence: 3,
          id: "approval-resolved-1",
          type: "approval_resolved",
          approvalId: "approval-1",
          allowed: true
        });
      });
      await page.waitForFunction(() => document.querySelector("#approval-title")?.textContent?.includes("访问网页"));
      assert.match(await panel.locator("#approval-title").textContent(), /访问网页/);
      assert.equal(await page.locator("#live-title").textContent(), "等待权限确认");

      await page.evaluate(() => {
        globalThis.__dashboardEventSources.at(-1).emit("dashboard", {
          sequence: 4,
          id: "approval-resolved-2",
          type: "approval_resolved",
          approvalId: "approval-2",
          allowed: true
        });
      });
      await panel.waitFor({ state: "hidden" });
      const after = await page.evaluate(() => {
        const panel = document.querySelector("#approval-panel");
        return {
          parentClass: panel?.parentElement?.className ?? "",
          previousId: panel?.previousElementSibling?.id ?? "",
          liveTitle: document.querySelector("#live-title")?.textContent ?? "",
          waiting: document.querySelector("#live-status")?.classList.contains("has-pending-approval")
        };
      });
      assert.match(after.parentClass, /composer-shell/);
      assert.equal(after.previousId, "live-status");
      assert.equal(after.waiting, false);
      assert.notEqual(after.liveTitle, "等待权限确认");
      await assertNoPageOverflow(page, "mobile approval dialog");
    }, { fakeEventSource: true });
  } finally {
    runtime.activeSessionIds.delete("session-b");
  }
});

test("prompt rail grows on hover and jumps back to that prompt", async () => {
  const longReply = `尾部说明\n\n${"补充行\n".repeat(80)}`;
  runtime.transcriptOverrides.set("session-b", [
    { role: "user", content: "先整理实验记录" },
    { role: "assistant", content: "已整理第一批记录。" },
    { role: "user", content: "再核对分类标签" },
    { role: "assistant", content: "标签已核对。" },
    { role: "user", content: "最后生成简报" },
    { role: "assistant", content: longReply }
  ]);
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator(".thread-open", { hasText: "Session B" }).click();
      const rail = page.locator("#prompt-rail");
      await rail.waitFor({ state: "visible" });
      const marks = page.locator("#prompt-rail-marks button");
      assert.equal(await marks.count(), 3);
      assert.equal(await page.locator("#prompt-input").inputValue(), "");
      await marks.nth(1).hover();
      assert.equal(await page.locator("#prompt-rail-preview").getAttribute("hidden"), "");
      await page.waitForFunction(() => {
        const preview = document.querySelector("#prompt-rail-preview");
        return preview instanceof HTMLElement
          && !preview.hidden
          && preview.textContent?.includes("再核对分类标签")
          && preview.textContent.includes("标签已核对");
      });
      const placement = await page.evaluate(() => {
        const rail = document.querySelector("#prompt-rail");
        const handle = document.querySelector("#preview-resize-handle");
        const preview = document.querySelector("#prompt-rail-preview");
        const stage = document.querySelector(".transcript-stage");
        if (!(rail instanceof HTMLElement) || !(handle instanceof HTMLElement) || !(preview instanceof HTMLElement) || !(stage instanceof HTMLElement)) return null;
        const railBox = rail.getBoundingClientRect();
        const handleBox = handle.getBoundingClientRect();
        const previewBox = preview.getBoundingClientRect();
        const stageBox = stage.getBoundingClientRect();
        return {
          railInset: railBox.left - stageBox.left,
          railRight: railBox.right,
          handleLeft: handleBox.left,
          previewLeft: previewBox.left,
          index: preview.querySelector(".prompt-rail-index")?.textContent ?? ""
        };
      });
      assert.ok(placement, "prompt rail placement was not measurable");
      assert.ok(placement.railInset < 24, `rail should sit on the conversation's left edge, inset=${placement.railInset}`);
      assert.ok(placement.railRight < placement.handleLeft - 24, "rail should stay clear of the file-panel drag handle");
      assert.ok(placement.previewLeft > placement.railRight - 4, "specimen tag should open into the conversation");
      assert.equal(placement.index, "02");
      assert.equal(await marks.nth(1).evaluate((node) => node.style.getPropertyValue("--prompt-width")), "40px");
      assert.equal(await marks.nth(0).evaluate((node) => node.style.getPropertyValue("--prompt-width")), "30px");
      assert.equal(await marks.nth(2).evaluate((node) => node.style.getPropertyValue("--prompt-width")), "30px");
      await page.waitForFunction(() => {
        const transcript = document.querySelector("#transcript");
        const first = document.querySelector(".message.user");
        if (!(transcript instanceof HTMLElement) || !(first instanceof HTMLElement)) return false;
        return first.getBoundingClientRect().top < transcript.getBoundingClientRect().top - 40;
      });
      await marks.nth(0).click();
      await page.waitForFunction(() => document.querySelector(".message.user.prompt-jump-target")?.textContent?.includes("先整理实验记录"));
      const jump = await page.evaluate(() => {
        const transcript = document.querySelector("#transcript");
        const target = document.querySelector(".message.user.prompt-jump-target");
        if (!(transcript instanceof HTMLElement) || !(target instanceof HTMLElement)) return null;
        return {
          delta: target.getBoundingClientRect().top - transcript.getBoundingClientRect().top,
          scrollTop: transcript.scrollTop
        };
      });
      assert.ok(jump, "clicked prompt did not highlight a transcript message");
      assert.ok(jump.delta >= -2 && jump.delta < 48, `prompt should sit near the top, delta=${jump.delta}`);
      assert.equal(await page.locator("#prompt-input").inputValue(), "");
      await assertNoPageOverflow(page, "prompt rail");
      await page.evaluate(axeSource);
      const violations = await page.evaluate(async () => globalThis.axe.run(document.querySelector("#prompt-rail"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
        resultTypes: ["violations"]
      }));
      const blocking = violations.violations.filter((violation) => ["serious", "critical"].includes(violation.impact));
      assert.deepEqual(blocking.map((violation) => violation.id), []);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForFunction(() => getComputedStyle(document.querySelector("#prompt-rail")).display === "none");
      await assertNoPageOverflow(page, "prompt rail mobile");
    });
  } finally {
    runtime.transcriptOverrides.delete("session-b");
  }
});

test("session list drag bar reaches threads below the fold", async () => {
  const extra = Array.from({ length: 24 }, (_, index) => sessionRecord(`session-extra-${index}`, `Extra session ${index + 1}`));
  try {
    await withDashboardPage({ width: 1440, height: 800 }, async (page) => {
      runtime.sessions.push(...extra);
      await page.locator("#refresh-sessions").click();
      await page.waitForFunction(() => document.querySelectorAll("#thread-list .thread-item").length >= 20);
      const before = await page.evaluate(() => {
        const list = document.querySelector("#thread-list");
        const bar = document.querySelector("#thread-scrollbar");
        const last = list?.querySelector(".thread-item:last-child");
        if (!(list instanceof HTMLElement) || !(bar instanceof HTMLElement) || !(last instanceof HTMLElement)) return null;
        const listBox = list.getBoundingClientRect();
        return {
          overflow: getComputedStyle(list).overflowY,
          hidden: bar.hidden,
          lastBelow: last.getBoundingClientRect().top > listBox.bottom + 8
        };
      });
      assert.ok(before, "session list scrollbar was not measurable");
      assert.equal(before.overflow, "auto");
      assert.equal(before.hidden, false);
      assert.equal(before.lastBelow, true);
      const thumb = page.locator("#thread-scrollbar-thumb");
      const track = page.locator("#thread-scrollbar");
      const thumbBox = await thumb.boundingBox();
      const trackBox = await track.boundingBox();
      assert.ok(thumbBox && trackBox, "drag bar was not visible");
      await page.mouse.move(thumbBox.x + thumbBox.width / 2, thumbBox.y + thumbBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(trackBox.x + trackBox.width / 2, trackBox.y + trackBox.height - 8, { steps: 8 });
      await page.mouse.up();
      const after = await page.evaluate(() => {
        const list = document.querySelector("#thread-list");
        const last = list?.querySelector(".thread-item:last-child");
        if (!(list instanceof HTMLElement) || !(last instanceof HTMLElement)) return null;
        const listBox = list.getBoundingClientRect();
        const lastBox = last.getBoundingClientRect();
        return {
          scrollTop: list.scrollTop,
          lastInside: lastBox.top < listBox.bottom && lastBox.bottom <= listBox.bottom + 2
        };
      });
      assert.ok(after, "session list did not remain measurable after dragging");
      assert.ok(after.scrollTop > 40, `drag bar did not move the list, scrollTop=${after.scrollTop}`);
      assert.equal(after.lastInside, true);
    });
  } finally {
    runtime.sessions.splice(2);
  }
});

test("project path copy button writes the current project path", async () => {
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const button = page.locator("#copy-project-path");
    await button.waitFor();
    assert.equal(await button.isDisabled(), false);
    assert.equal(await page.locator("#project-path").textContent(), ROOT);
    await button.click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), ROOT);
    await page.waitForFunction(() => document.querySelector("#copy-project-path")?.textContent === "已复制");
    await assertNoPageOverflow(page, "project path copy");
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoPageOverflow(page, "project path copy mobile");
  });
});

test("dashboard has no serious or critical axe violations", async () => {
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.evaluate(axeSource);
    const results = await page.evaluate(async () => globalThis.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
      },
      resultTypes: ["violations"]
    }));
    const blocking = results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact));
    assert.deepEqual(blocking.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target)
    })), []);
  });
});

test("Dashboard renders math and Mermaid while keeping untrusted math links inactive", async () => {
  const original = runtime.readSession;
  const markdown = [
    "$x^2 + y^2$",
    "$\\href{https://example.org/}{label}$",
    "```mermaid\nflowchart TD\nA[Start] --> B[Finish]\n```"
  ].join("\n\n");
  runtime.readSession = async (id) => sessionResponse(id, markdown);
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator(".thread-open", { hasText: "Session B" }).click();
      await page.locator(".md-mermaid-output svg").first().waitFor({ timeout: 10000 });
      assert.match(await page.locator(".md-mermaid-output").first().textContent(), /Finish/);
      const formulas = page.locator("[data-math-source] .katex");
      assert.equal(await formulas.count(), 2);
      assert.match(await formulas.first().textContent(), /x/);
      assert.equal(await formulas.locator("a").count(), 0);
    });
  } finally {
    runtime.readSession = original;
  }
});

test("TUI standalone Mermaid preview renders offline and enables SVG export", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ant-code-diagram-test-"));
  const page = await browser.newPage({ offline: true });
  try {
    const filename = await saveDiagramPreview("sequenceDiagram\nAlice->>Bob: Hello", dir);
    await page.goto(pathToFileURL(filename).href);
    await page.locator("#diagram svg").first().waitFor({ timeout: 10000 });
    assert.match(await page.locator("#diagram").textContent(), /Hello/);
    assert.equal(await page.locator("#save").isEnabled(), true);
  } finally {
    await page.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("remote Markdown images never load as Dashboard subresources", async () => {
  mediaRequests = 0;
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.locator(".thread-open", { hasText: "Session B" }).click();
    const remoteMedia = page.locator(".md-remote-media");
    await remoteMedia.waitFor();
    await page.waitForTimeout(120);

    assert.equal(mediaRequests, 0);
    assert.equal(await remoteMedia.locator("img").count(), 0);
    const link = remoteMedia.locator("a");
    assert.equal(await link.getAttribute("href"), `${mediaUrl}/pixel.png`);
    assert.equal(await link.getAttribute("target"), "_blank");

    // Keep the explicit external navigation in this context, then probe the CSP boundary.
    await link.evaluate((node) => node.addEventListener("click", (event) => event.preventDefault(), { once: true }));
    await link.click();
    await page.evaluate((url) => {
      const probe = new Image();
      probe.alt = "remote CSP probe";
      probe.src = url;
      document.body.append(probe);
    }, `${mediaUrl}/pixel.png`);
    await page.waitForTimeout(180);

    assert.equal(mediaRequests, 0);
    assert.equal(await page.locator("img[alt='remote CSP probe']").evaluate((node) => node.complete && node.naturalWidth > 0), false);
  });
});

test("third-party iframe cannot embed the Dashboard", async () => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const page = await context.newPage();
  try {
    const iframeResponse = page.waitForResponse((response) => (
      response.url() === `${dashboardUrl}/` && response.request().resourceType() === "document"
    ));
    await page.goto(embedUrl, { waitUntil: "domcontentloaded" });
    const response = await iframeResponse;
    const headers = await response.allHeaders();

    assert.equal(response.status(), 200);
    assert.equal(headers["x-frame-options"], "DENY");
    assert.match(headers["content-security-policy"], /frame-ancestors 'none'/);
    await page.waitForTimeout(150);
    assert.equal(await page.locator("#dashboard-frame").contentFrame().locator(".brand-name").count(), 0);
  } finally {
    await context.close();
  }
});

function createBrowserRuntime(remoteImageUrl) {
  const sessions = [
    sessionRecord("session-a", "Session A"),
    sessionRecord("session-b", "Session B")
  ];
  return {
    sessions,
    readCalls: [],
    sessionFailures: new Map(),
    sessionModelOverrides: new Map(),
    reasoningEffortCalls: [],
    settingsConfigCalls: [],
    settingsConfigResponses: [],
    modelConfigCalls: [],
    modelConfigResponses: [],
    sourceImportCalls: [],
    sourceImportResponses: [],
    modelContextCalls: [],
    gatewayProbeCalls: [],
    gatewayProbeResponses: [],
    gatewayProbeSettledCalls: [],
    modelCapabilityProbeCalls: [],
    modelCapabilityProbeResponses: [],
    modelCapabilityProbeSettledCalls: [],
    transcriptOverrides: new Map(),
    modelSwitchCalls: [],
    defaultModelCalls: [],
    activeSessionIds: new Set(),
    stallLifecycleStatus: false,
    status: async () => ({
      ok: true,
      sessionStatus: {
        model: "test-model",
        reasoningEffort: null,
        context: { usedTokens: 0, totalTokens: 200000, inputTokens: 0 }
      },
      gatewayConfig: {
        gatewayUrl: "https://models.test/v1/responses",
        gatewayProtocol: "openai-responses",
        apiKeyConfigured: true,
        activeProfileId: "test-source"
      },
      gatewayProfiles: [{
        id: "test-source",
        label: "Test source",
        gatewayUrl: "https://models.test/v1/responses",
        gatewayProtocol: "openai-responses",
        apiKeyConfigured: true,
        modelAlias: "test-model",
        modelCount: 1,
        saveTarget: "project",
        current: true,
        models: [browserModel()]
      }, {
        id: "repair-source",
        label: "Repair source",
        gatewayUrl: "https://repair.test/v1/responses",
        gatewayHealthUrl: "",
        gatewayProtocol: "openai-responses",
        apiKeyConfigured: true,
        modelAlias: "",
        modelCount: 0,
        saveTarget: "global",
        ready: false,
        current: false,
        models: []
      }, {
        id: "managed-source",
        label: "Managed source",
        gatewayUrl: "https://managed.test/v1/chat/completions",
        gatewayHealthUrl: "",
        gatewayProtocol: "openai-chat",
        apiKeyConfigured: true,
        modelAlias: "",
        modelCount: 0,
        ownerScope: "environment",
        editable: false,
        ready: false,
        current: false,
        models: []
      }],
      models: [browserModel()],
      configV2: {
        enabled: true,
        paths: { global: "C:\\settings\\global.json", project: "C:\\project\\.lab-agent\\settings.json" },
        revisions: { global: "global-r1", project: "project-r1", credentials: "credentials-r1" }
      },
      settings: browserSettings(),
      cwd: ROOT
    }),
    trustStatus: async () => ({ ok: true, trust: { trusted: true } }),
    trustWorkspace: async () => ({ ok: true, trust: { trusted: true } }),
    listSessionRecords: async () => sessions,
    listSchedules: async () => ({ ok: true, schedules: [] }),
    pauseSchedule: async () => ({ ok: true, schedule: null }),
    resumeSchedule: async () => ({ ok: true, schedule: null }),
    deleteSchedule: async () => ({ ok: true }),
    async readSession(id) {
      this.readCalls.push(id);
      await delay(id === "session-a" ? 180 : 15);
      if (id === "session-a") {
        return sessionResponse(id, "SESSION_A_STALE", this.activeSessionIds.has(id));
      }
      if (id === "session-b") {
        const response = sessionResponse(id, `SESSION_B_FINAL\n\n![remote pixel](${remoteImageUrl})`, this.activeSessionIds.has(id));
        const failure = this.sessionFailures.get(id);
        if (failure) {
          response.session.status = "gateway_error";
          response.session.transcript = [];
          response.session.transcriptPage = { cursor: null, hasMore: false, total: 0 };
          response.session.failure = failure;
        }
        const model = this.sessionModelOverrides.get(id);
        if (model) {
          response.session.model = model;
          response.session.sessionStatus.model = model;
        }
        const transcript = this.transcriptOverrides.get(id);
        if (Array.isArray(transcript)) {
          response.session.transcript = transcript;
          response.session.transcriptPage = { cursor: null, hasMore: false, total: transcript.length };
          delete response.session.failure;
        }
        return response;
      }
      return { ok: false, status: 404, error: "not found" };
    },
    readTranscriptPage: async () => ({ ok: true, transcript: [], transcriptPage: { cursor: null, hasMore: false, total: 0 } }),
    async lifecycleStatus() {
      if (this.stallLifecycleStatus) {
        await new Promise(() => {});
      }
      return {
        ok: true,
        activity: {
          total: 0,
          sessions: 0,
          activeTurns: 0,
          quarantinedTurns: 0,
          queuedTurns: 0,
          backgroundTasks: 0,
          pendingInteractions: 0
        }
      };
    },
    startTurn: async () => ({ ok: false }),
    interruptTurn: async () => ({ ok: false }),
    cancelQueuedTurn: () => ({ ok: false }),
    cancelBackgroundSubagent: async () => ({ ok: false }),
    cancelBackgroundTerminal: async () => ({ ok: false }),
    guideTurn: async () => ({ ok: false }),
    async switchModel(body) {
      this.modelSwitchCalls.push(body);
      return browserModelRuntimeResponse({ reasoningEffort: body.reasoningEffort ?? null });
    },
    async switchReasoningEffort(body) {
      this.reasoningEffortCalls.push(body);
      return browserModelRuntimeResponse({ reasoningEffort: body.reasoningEffort ?? null });
    },
    async saveDefaultModelSelection(body) {
      this.defaultModelCalls.push(body);
      return {
        ...browserModelRuntimeResponse(),
        configV2: {
          enabled: true,
          paths: { global: "C:\\settings\\global.json", project: "C:\\project\\.lab-agent\\settings.json" },
          revisions: { global: "global-r1", project: "project-r2", credentials: "credentials-r1" }
        }
      };
    },
    async saveSettingsConfig(body) {
      this.settingsConfigCalls.push(body);
      const queued = this.settingsConfigResponses.shift();
      if (queued?.delayMs) await delay(queued.delayMs);
      if (queued?.result) return queued.result;
      const settings = browserSettings();
      if (body.section === "transcript") settings.transcript = { ...settings.transcript, ...body.settings };
      if (body.section === "network") settings.network = {
        ...settings.network,
        ...body.settings,
        allowedHosts: String(body.settings.allowedHosts ?? "").split(/\r?\n/).map((host) => host.trim()).filter(Boolean)
      };
      if (body.section === "agents") settings.agents = { ...settings.agents, ...body.settings };
      if (body.section === "reliability") settings.reliability = { ...settings.reliability, ...body.settings };
      return { ok: true, settings };
    },
    async probeGateway(body) {
      this.gatewayProbeCalls.push(body);
      const queued = this.gatewayProbeResponses.shift();
      if (queued?.delayMs) await delay(queued.delayMs);
      this.gatewayProbeSettledCalls.push(body);
      return queued?.result ?? {
        ok: true,
        models: [browserModel()],
        suggestedGatewayUrl: "https://models.test/v1/responses"
      };
    },
    async probeModelCapabilities(body) {
      this.modelCapabilityProbeCalls.push(body);
      const queued = this.modelCapabilityProbeResponses.shift();
      if (queued?.delayMs) await delay(queued.delayMs);
      this.modelCapabilityProbeSettledCalls.push(body);
      return queued?.result ?? {
        ok: true,
        modelId: body.modelId,
        reasoningEfforts: [],
        defaultReasoningEffort: null,
        reasoningDiscovery: {
          source: "explicit-probe",
          supportsReasoning: null,
          probeAvailable: true,
          warnings: []
        }
      };
    },
    async probeVisionCapability(body) {
      return {
        ok: true,
        modelId: body?.modelId,
        supported: null,
        reason: "skipped"
      };
    },
    async saveModelConfig(body) {
      this.modelConfigCalls.push(body);
      const queued = this.modelConfigResponses.shift();
      if (queued?.delayMs) await delay(queued.delayMs);
      return queued?.result ?? { ok: false, status: 422, error: "mock model save failure" };
    },
    async importModelSource(body) {
      this.sourceImportCalls.push(body);
      const queued = this.sourceImportResponses.shift();
      if (queued?.delayMs) await delay(queued.delayMs);
      return queued?.result ?? { ok: false, status: 422, error: "mock source import failure" };
    },
    async saveModelContext(body) {
      this.modelContextCalls.push(body);
      const tokens = String(body.contextTokens ?? "").trim();
      const model = { ...browserModel(), contextTokens: tokens ? Number(tokens) : null };
      return {
        ...browserModelRuntimeResponse({ model }),
        scope: body.saveTarget || "project",
        contextTokens: model.contextTokens,
        revisions: { project: "project-r-context", global: "global-r1", credentials: "credentials-r1" }
      };
    },
    deleteSession: async () => ({ ok: false }),
    deleteGatewayProfile: async () => ({ ok: false }),
    deleteModelConfig: async () => ({ ok: false }),
    clearContext: async () => ({ ok: false }),
    compactContext: async () => ({ ok: false }),
    sessionCwd: async () => ({ ok: false }),
    resolveApproval: () => ({ ok: false }),
    resolveQuestion: () => ({ ok: false }),
    subscribe: () => null
  };
}

function sessionRecord(id, title) {
  return {
    id,
    title,
    status: "completed",
    active: false,
    running: false,
    queueLength: 0,
    model: "test-model",
    modifiedAt: "2026-07-11T00:00:00.000Z"
  };
}

function sessionResponse(id, assistantText, active = false) {
  return {
    ok: true,
    session: {
      id,
      active,
      running: active,
      status: active ? "running" : "completed",
      model: "test-model",
      permission: { mode: "plan" },
      sessionStatus: {
        model: "test-model",
        reasoningEffort: null,
        context: { usedTokens: 100, totalTokens: 200000, inputTokens: 40 }
      },
      files: [],
      transcript: [{ role: "assistant", content: assistantText }],
      transcriptPage: { cursor: null, hasMore: false, total: 1 },
      backgroundSnapshot: { groups: [] }
    }
  };
}

function browserModel() {
  return {
    id: "test-model",
    label: "Test model",
    contextTokens: 200000,
    source: { id: "test-source", profileId: "test-source", label: "Test source" },
    reasoningEfforts: [
      { id: "low", label: "Low" },
      { id: "medium", label: "Medium" },
      { id: "high", label: "High" },
      { id: "xhigh", label: "Extra high" }
    ],
    defaultReasoningEffort: "medium",
    current: true
  };
}

function browserSettings() {
  return {
    transcript: { enabled: true, retentionDays: 30, encryption: "off", encryptionKeyConfigured: false },
    network: {
      mode: "approved-web",
      allowedModes: ["offline", "lab-only", "approved-web"],
      allowedHosts: ["models.test"],
      managedAllowedHosts: []
    },
    agents: {
      maxParallelReadonlyAgentRuns: 3,
      backgroundWakeupEnabled: true,
      backgroundByDefault: false,
      reviewGateEnabled: true,
      syncModelTiersOnSwitch: true,
      goalMaxAutoContinues: 12
    },
    reliability: { maxRetries: 5, timeoutMs: 900000, idleTimeoutMs: 300000 },
    managed: {}
  };
}

function browserModelRuntimeResponse({ reasoningEffort = null, model = browserModel() } = {}) {
  return {
    ok: true,
    sessionStatus: {
      model: model.id,
      reasoningEffort,
      context: { usedTokens: 0, totalTokens: 200000, inputTokens: 0 }
    },
    gatewayConfig: {
      gatewayUrl: "https://models.test/v1/responses",
      gatewayProtocol: "openai-responses",
      apiKeyConfigured: true,
      activeProfileId: "test-source"
    },
    gatewayProfiles: [{
      id: "test-source",
      label: "Test source",
      gatewayUrl: "https://models.test/v1/responses",
      gatewayProtocol: "openai-responses",
      apiKeyConfigured: true,
      modelAlias: model.id,
      modelCount: 1,
      current: true,
      models: [model]
    }],
    models: [model],
    agentModelTiers: {},
    visionAgent: { enabled: true, model: "", autoUseWhenMainModelTextOnly: true }
  };
}

async function withDashboardPage(viewport, callback, options = {}) {
  const context = await browser.newContext({
    viewport,
    locale: "zh-CN",
    reducedMotion: "reduce"
  });
  if (options.fakeEventSource) {
    await context.addInitScript(() => {
      globalThis.__dashboardEventSources = [];
      globalThis.EventSource = class FakeDashboardEventSource {
        constructor() {
          this.listeners = new Map();
          globalThis.__dashboardEventSources.push(this);
        }

        addEventListener(type, listener) {
          const listeners = this.listeners.get(type) ?? [];
          listeners.push(listener);
          this.listeners.set(type, listeners);
        }

        emit(type, payload = {}) {
          const event = type === "dashboard" ? { data: JSON.stringify(payload) } : payload;
          for (const listener of this.listeners.get(type) ?? []) listener(event);
        }

        close() {}
      };
    });
  }
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  try {
    const response = await page.goto(`${dashboardUrl}/`, { waitUntil: "domcontentloaded" });
    assert.equal(response?.status(), 200);
    await page.waitForFunction(() => (
      document.querySelector("#project-path")?.textContent !== "加载中"
      && document.querySelectorAll("#thread-list .thread-item").length === 2
    ));
    await callback(page);
    assert.deepEqual(pageErrors, []);
  } finally {
    await context.close();
  }
}

async function assertNoPageOverflow(page, label) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth
  }));
  assert.ok(dimensions.scrollWidth <= dimensions.clientWidth + 1, `${label}: document overflow ${JSON.stringify(dimensions)}`);
  assert.ok(dimensions.bodyScrollWidth <= dimensions.clientWidth + 1, `${label}: body overflow ${JSON.stringify(dimensions)}`);
}

async function waitForPreviewWidth(page, expectedWidth) {
  await page.waitForFunction((width) => {
    const panel = document.querySelector("#file-panel");
    const separator = document.querySelector("#preview-resize-handle");
    return panel && separator
      && Number(separator.getAttribute("aria-valuenow")) === width
      && Math.abs(panel.getBoundingClientRect().width - width) <= 2;
  }, expectedWidth);
}

function resolveDependency(name) {
  return require.resolve(name, { paths: [dependencyRoot] });
}

function listen(server) {
  if (server.listening) {
    return Promise.resolve(server);
  }
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve(server);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(0, "127.0.0.1");
  });
}

async function closeServer(server) {
  if (!server?.listening) return;
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

function serverUrl(server) {
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Server is not listening on a TCP port");
  }
  return `http://127.0.0.1:${address.port}`;
}

async function waitUntil(predicate, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await delay(10);
  }
  throw new Error("Timed out waiting for browser runtime state");
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}


test("catalog model test refreshes composer with confirmed reasoning levels", async () => {
  const originalStatus = runtime.status, originalTest = runtime.testCatalogModel;
  let tested = false;
  runtime.testCatalogModel = async () => { tested = true; return { ok: true, saved: true, summary: "测试完成" }; };
  runtime.status = async () => {
    const status = await originalStatus();
    if (!tested) return status;
    const model = { ...browserModel(), reasoningEfforts: [{ id: "off" }, { id: "high" }, { id: "max" }] };
    return { ...status, models: [model], gatewayProfiles: status.gatewayProfiles.map((profile) =>
      profile.id === "test-source" ? { ...profile, models: [model] } : profile) };
  };
  try {
    await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
      await page.locator("#settings-button").click();
      await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
      await page.locator("button[data-action='test-model']").first().click();
      await page.waitForFunction(() => document.querySelector("#reasoning-effort-select option[value='max']"));
      assert.deepEqual(await page.locator("#reasoning-effort-select option").evaluateAll((options) => options.map((option) => option.value)), ["", "off", "high", "max"]);
    });
  } finally { runtime.status = originalStatus; runtime.testCatalogModel = originalTest; }
});


test("delayed modal autofocus preserves a field already chosen for editing", async () => {
  await withDashboardPage({ width: 1280, height: 900 }, async (page) => {
    await page.locator("#settings-button").click();
    await page.waitForFunction(() => document.querySelector("#settings-content")?.getAttribute("aria-busy") !== "true");
    const selected = await page.evaluate(() => {
      const original = window.requestAnimationFrame;
      const pending = [];
      window.requestAnimationFrame = (callback) => { pending.push(callback); return pending.length; };
      try {
        document.querySelector("button[data-action='edit-gateway-profile']").click();
        const input = document.querySelector("#model-config-form input[name='routeName']");
        input.focus();
        for (const callback of pending) callback(performance.now());
        return document.activeElement === input;
      } finally { window.requestAnimationFrame = original; }
    });
    assert.equal(selected, true);
  });
});


test("file activity tabs follow revisions, pause on selection, and keep delivery separate", async () => {
  runtime.activeSessionIds.add("session-b");
  try {
    await withDashboardPage({ width: 1440, height: 900 }, async (page) => {
      await page.route("**/api/files?**", async (route) => {
        const name = new URL(route.request().url()).searchParams.get("path");
        await route.fulfill({ json: { ok: true, file: { kind: "text", relativePath: name, name, content: `preview ${name}` } } });
      });
      await page.locator(".thread-open", { hasText: "Session B" }).click();
      await page.waitForFunction(() => globalThis.__dashboardEventSources?.length > 0);
      const files = [
        { name: "draft.txt", relativePath: "draft.txt", kind: "text", source: "edited", inProcess: true, revision: "1", activityAt: "1" },
        { name: "result.txt", relativePath: "result.txt", kind: "text", inProcess: true, delivered: true, revision: "1", activityAt: "2" }
      ];
      async function emit(sequence, items) {
        await page.evaluate(({ sequence, files }) => globalThis.__dashboardEventSources.at(-1).emit("dashboard", { type: "artifacts_updated", sequence, files }), { sequence, files: items });
      }
      await emit(1, files);
      await page.locator('#file-list .file-item[data-file="result.txt"].active').waitFor();
      await page.locator('#file-list .file-item[data-file="draft.txt"]').click();
      await page.locator('#preview-body:has-text("preview draft.txt")').waitFor();
      await emit(2, [...files, { name: "new.txt", relativePath: "new.txt", kind: "text", inProcess: true, revision: "1", activityAt: "3" }]);
      assert.equal(await page.locator('#file-list .file-item.active').getAttribute("data-file"), "draft.txt");
      await page.getByRole("button", { name: "跟随最新", exact: true }).click();
      await page.locator('#file-list .file-item[data-file="new.txt"].active').waitFor();
      let previews = 0;
      page.on("request", (request) => { if (request.url().includes("/api/files?")) previews++; });
      await emit(3, [...files, { name: "new.txt", relativePath: "new.txt", kind: "text", inProcess: true, revision: "2", activityAt: "4" }]);
      await page.waitForFunction(() => document.querySelector("#preview-body")?.textContent.includes("preview new.txt"));
      await waitUntil(() => previews > 0);
      await page.getByRole("button", { name: /交付文件/ }).click();
      assert.equal(await page.locator("#file-list .file-item").count(), 1);
      assert.equal(await page.locator("#file-list .file-name").textContent(), "result.txt");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator("[data-dashboard-view='files']").click();
      await assertNoPageOverflow(page, "file activity mobile");
    }, { fakeEventSource: true });
  } finally { runtime.activeSessionIds.delete("session-b"); }
});
