import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Browser, BrowserContext, Page, Locator, Download, Route, Dialog } from "playwright-core";
import { resolvePackageRoot } from "../version.ts";
import { decidePermission } from "../permissions/policy-engine.ts";
import { digest, failure } from "./coordinator.ts";
import { required, timeout, type Host, type Step, type Outcome, type Permit, type Observation } from "./types.ts";

function chromium() {
  const loader = createRequire(path.join(resolvePackageRoot(), "package.json"));
  return (loader("playwright-core") as typeof import("playwright-core")).chromium;
}

async function executable(env: NodeJS.ProcessEnv) {
  const preferred = env.ANT_CODE_BROWSER_EXECUTABLE;
  const candidates = preferred ? [preferred] : [
    chromium().executablePath(),
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome", "/usr/bin/chromium"
  ];
  for (const file of candidates) if (await fs.stat(file).then(s => s.isFile(), () => false)) return file;
  throw failure("BROWSER_MISSING", "未找到 Chromium、Chrome 或 Edge。请设置 ANT_CODE_BROWSER_EXECUTABLE。");
}

function publicUrl(url: string) {
  if (!URL.canParse(url)) return "";
  const u = new URL(url);
  return u.origin + u.pathname;
}

function locate(page: Page, a: Step): Locator {
  if (a.role) return page.getByRole(String(a.role) as Parameters<Page["getByRole"]>[0], a.name ? { name: String(a.name), exact: true } : {});
  if (a.label) return page.getByLabel(String(a.label), { exact: true });
  if (a.selector) return page.locator(String(a.selector));
  return page.getByText(required(a.name, "role/name、label 或 selector"), { exact: true });
}

type Tab = { page: Page; id: string; attached: boolean; log: string[]; download?: Download; dialog?: Dialog; generation: number };
export class BrowserDriver {
  private browser?: Browser;
  private external?: Browser;
  private context?: BrowserContext;
  private tabs = new Map<string, Tab>();
  private approvedOrigins = new Set<string>();
  private selected = "";
  private closed = false;

  current() { return this.selected; }
  restore(id: string) { if (this.tabs.has(id)) this.selected = id; }
  target(a: Step) { return String(a.targetId ?? this.selected); }
  origin(id: string) { return publicUrl(this.tabs.get(id)?.page.url() ?? ""); }
  isAttached(id: string) { return !!this.tabs.get(id)?.attached; }
  private track(page: Page, attached: boolean, id = randomUUID() as string) {
    const tab: Tab = { id, page, attached, log: [], generation: 0 };
    this.tabs.set(id, tab);
    this.selected = id;
    const record = (line: string) => { tab.log.push(line.slice(0, 300)); if (tab.log.length > 30) tab.log.shift(); };
    page.on("framenavigated", frame => { if (frame === page.mainFrame()) tab.generation++; });
    page.on("close", () => { this.tabs.delete(id); });
    page.on("console", msg => record("console " + msg.type() + " " + msg.text()));
    page.on("response", response => record(response.status() + " " + publicUrl(response.url())));
    page.on("download", download => { tab.download = download; });
    page.on("dialog", dialog => { tab.dialog = dialog; });
    if (!attached) page.on("popup", popup => { this.track(popup, false); this.selected = id; });
    return tab;
  }
  private async isolated(host: Host) {
    if (this.context && this.browser?.isConnected()) return this.context;
    const executablePath = await executable(host.env ?? process.env);
    const browser = await chromium().launch({ executablePath, headless: host.config?.computer?.headless !== false, timeout: 20000 });
    if (this.closed) { await browser.close(); throw new Error("操作会话已结束"); }
    this.browser = browser;
    const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true, viewport: { width: 1280, height: 800 } });
    const allowed = (url: string) => {
      if (!/^https?:/i.test(url)) return false;
      return this.approvedOrigins.has(new URL(url).origin) || decidePermission({
        toolName: "browser", risk: "network", networkHosts: [url], cwd: host.cwd, summary: "浏览器请求"
      }, host.policy).decision === "allow";
    };
    await context.route("**/*", async (route: Route) => {
      const url = route.request().url();
      if (!allowed(url)) return route.abort("blockedbyclient");
      if (host.policy?.fullAccess) return route.continue();
      // Follow only through a new policy-checked request. Never let a
      // redirected request silently inherit the preceding host's grant.
      try {
        const response = await route.fetch({ maxRedirects: 0, timeout: 20000 });
        const location = response.headers().location;
        if (location && response.status() >= 300 && response.status() < 400 && !allowed(new URL(location, url).href)) {
          return await route.abort("blockedbyclient");
        }
        await route.fulfill({ response });
        await response.dispose();
      } catch { await route.abort().catch(() => {}); }
    });
    await context.routeWebSocket("**/*", ws => {
      if (allowed(ws.url().replace(/^ws/, "http"))) ws.connectToServer();
      else void ws.close();
    });
    this.context = context;
    return context;
  }

  private async externalPages(host: Host) {
    const endpoint = required(host.config?.computer?.cdpUrl, "computer.cdpUrl");
    const parsed = new URL(endpoint);
    if (!/^https?:$/.test(parsed.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname))
      throw new Error("仅支持本机已启用调试端口的浏览器。");
    if (!host.policy?.fullAccess && ["offline", "lab-only"].includes(host.policy?.networkMode ?? "lab-only"))
      throw new Error("当前网络策略需要使用隔离浏览器。");
    if (!this.external?.isConnected()) this.external = await chromium().connectOverCDP(endpoint, { timeout: 5000 });
    return Promise.all(this.external.contexts().flatMap(c => c.pages()).map(async page => {
      const session = await page.context().newCDPSession(page);
      try {
        const { targetInfo } = await session.send("Target.getTargetInfo");
        return { page, targetId: "cdp-" + targetInfo.targetId, url: publicUrl(page.url()), title: await page.title() };
      } finally { await session.detach(); }
    }));
  }

  private async revision(tab: Tab) {
    const layout = await tab.page.evaluate(() => [
      location.href, innerWidth, innerHeight, scrollX, scrollY, document.body?.innerText.slice(0, 12000),
      Array.from(document.querySelectorAll("input,textarea,button,a,select")).slice(0, 120).map(el => {
        const r = el.getBoundingClientRect();
        return [el.tagName, el.id, r.x, r.y, r.width, r.height];
      })
    ]);
    return digest(JSON.stringify([tab.generation, layout]));
  }

  async run(host: Host, a: Step, signal: AbortSignal, permit: Permit, previous?: Observation): Promise<Outcome> {
    const action = a.action;
    if (action === "open" && this.closed) throw new Error("操作会话已结束。");
    if (action === "tabs") return { data: { tabs: [...this.tabs.values()].map(t => ({
      targetId: t.id, url: publicUrl(t.page.url()), attached: t.attached, selected: t.id === this.selected
    })) } };
    if (action === "available" || action === "attach") {
      const tabs = await this.externalPages(host);
      if (action === "available") return { data: { tabs: tabs.map(({page, ...info}) => info) } };
      const item = tabs.find(t => t.targetId === a.targetId);
      if (!item) throw failure("BROWSER_TARGET_GONE", "请重新选择已打开的标签页。");
      await permit("attach", item.url, "browser", { targetId: item.targetId, title: item.title });
      await permit("attach", item.page.url(), "network");
      signal.throwIfAborted();
      if (publicUrl(item.page.url()) !== item.url) throw new Error("标签页已变化，请重新选择。");
      if (!this.tabs.has(item.targetId)) this.track(item.page, true, item.targetId);
      this.selected = item.targetId;
      return { target: item.targetId, data: { url: item.url, title: item.title } };
    }
    const opts = { timeout: timeout(a) };
    if (action === "open" || action === "navigate") {
      const url = new URL(required(a.url, "url"));
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error("请输入 HTTP(S) 网页地址。");
      await permit(action, url.href, "network");
      this.approvedOrigins.add(url.origin);
    }
    signal.throwIfAborted();
    if (action === "open") await this.isolated(host);
    signal.throwIfAborted();
    const tab = action === "open" ? this.track(await this.context!.newPage(), false)
      : this.tabs.get(this.target(a));
    if (!tab || tab.page.isClosed()) throw failure("BROWSER_TARGET_GONE", "页面未绑定或已关闭，先用 open、tabs 或 attach 选择目标。");
    const { page, id } = tab;

    this.selected = id;
    if (action === "close") {
      this.tabs.delete(id);
      this.selected = [...this.tabs.keys()].at(-1) ?? "";
      if (!tab.attached) await page.close();
      if (tab.attached && ![...this.tabs.values()].some(t => t.attached)) await this.external?.close();
      return { data: { released: id } };
    }
    if (tab.attached) {
      await permit("当前标签页", page.url(), "network");
      if (action === "navigate") throw new Error("请在隔离页面打开新网址。");
    }
    if (tab.dialog && action !== "dialog") return { target: id, data: { waiting: "dialog", message: tab.dialog.message().slice(0, 500) } };
    const abort = () => {
      if (!tab.attached) void page.close().catch(() => {});
      else void this.external?.close().catch(() => {});
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
      signal.throwIfAborted();
      if (previous && previous.revision !== await this.revision(tab)) throw failure("COMPUTER_STALE", "页面或布局已改变，请重新观察。");
      signal.throwIfAborted();
      let data: Record<string, unknown> = {};
      let pixels: Buffer | undefined;
      const locator = () => locate(page, a);
      const x = Number(a.x), y = Number(a.y);
      const point = Number.isFinite(x) && Number.isFinite(y);
      switch (action) {
        case "open": case "navigate": {
          const response = await page.goto(String(a.url), { waitUntil: "domcontentloaded", ...opts });
          if (response && !response.ok()) throw failure("BROWSER_HTTP_ERROR", "HTTP " + response.status());
          break;
        }
        case "observe": break;
        case "wait":
          if (a.selector || a.role || a.label || a.name) await locator().waitFor({ state: "visible", ...opts });
          else if (a.text) await page.getByText(String(a.text)).first().waitFor(opts);
          else await page.waitForTimeout(Math.min(2000, Number(a.ms) || 300));
          break;
        case "read": {
          const main = page.locator("main, article").first();
          const node = a.selector ? locator() : await main.count() ? main : page.locator("body");
          await page.waitForFunction(() => (document.body?.innerText.trim().length ?? 0) > 0, null, opts);
          data.content = (await node.innerText(opts)).slice(0, 100000);
          break;
        }
        case "click": case "double_click": {
          const click = { ...opts, button: (a.button === "right" || a.button === "middle" ? a.button : "left") as "left" | "right" | "middle",
            clickCount: action === "double_click" ? 2 : 1 };
          if (point) await page.mouse.click(x, y, click);
          else await locator().click(click);
          break;
        }
        case "fill":
          if (await locator().getAttribute("type", opts) === "password") throw new Error("请由用户接管并完成登录。");
          await locator().fill(String(a.text ?? ""), opts); break;
        case "select": await locator().selectOption(String(a.value), opts); break;
        case "type":
          if (await page.locator("input[type=password]:focus").count()) throw new Error("请接管并完成登录。");
          await page.keyboard.insertText(required(a.text, "text")); break;
        case "key": await page.keyboard.press(required(a.key, "key").replace(/^Mod\+/, "ControlOrMeta+")); break;
        case "move": await page.mouse.move(x, y); break;
        case "scroll": await page.mouse.wheel(Number(a.dx) || 0, Number(a.dy) || 0); break;
        case "drag":
          if (point) {
            await page.mouse.move(x,y);
            await page.mouse.down();
            try { await page.mouse.move(Number(a.x2),Number(a.y2),{steps:10}); }
            finally { await page.mouse.up().catch(() => {}); }
          } else await locator().dragTo(page.locator(required(a.to, "to")), opts);
          break;
        case "screenshot": {
          const region = a.region as {x:number;y:number;width:number;height:number} | undefined;
          const clip = region ? { x:Number(region.x), y:Number(region.y), width:Number(region.width), height:Number(region.height) } : undefined;
          pixels = await page.screenshot({ ...opts, scale: "css", clip, mask: [page.locator('input[type="password"]')] });
          data.origin = clip ? [clip.x,clip.y] : [0,0];
          break;
        }
        case "diagnostics": data.log = tab.log.slice(); break;
        case "dialog": {
          const dialog = tab.dialog;
          if (!dialog) throw new Error("当前没有弹窗。");
          if (a.accept === true) await dialog.accept(); else await dialog.dismiss();
          tab.dialog = undefined;
          break;
        }
        case "upload": {
          const file = await fs.realpath(path.resolve(host.cwd, required(a.path, "path")));
          await permit("upload", file, "read");
          await permit("upload", page.url(), "browser", { path: file });
          signal.throwIfAborted();
          await locator().setInputFiles(file, opts);
          break;
        }
        case "download": {
          const file = path.resolve(host.cwd, required(a.path, "path"));
          await permit("download", file, "write", {overwrite:a.overwrite === true});
          signal.throwIfAborted();
          const download = tab.download ?? await Promise.all([page.waitForEvent("download", opts), locator().click(opts)]).then(r => r[0]);
          if (!download) throw failure("BROWSER_DOWNLOAD", "未收到下载回执。");
          const source = await download.path();
          signal.throwIfAborted();
          await fs.copyFile(source, file, a.overwrite === true ? 0 : 1);
          tab.download = undefined;
          data = { path: file, bytes: (await fs.stat(file)).size };
          break;
        }
        default: throw failure("BROWSER_ACTION", "未知浏览器操作。用 help 查询。");
      }
      if (tab.dialog) return { target: id, data: { waiting: "dialog", message: tab.dialog.message().slice(0, 500) } };
      if (action === "observe" || action === "open" || action === "navigate" || a.observeAfter === true) {
        data.tree = (await page.locator("body").ariaSnapshot(opts)).slice(0, 18000);
      }
      signal.throwIfAborted();
      data.url = publicUrl(page.url());
      data.title = await page.title();
      return { data, pixels, target: id, revision: await this.revision(tab) };
    } catch (error) {
      if (action === "open" && !tab.attached) {
        await page.close().catch(() => {});
        this.selected = [...this.tabs.keys()].at(-1) ?? "";
      }
      throw error;
    } finally { signal.removeEventListener("abort", abort); }
  }
  async close() {
    this.closed = true;
    this.tabs.clear();
    await Promise.allSettled([this.browser?.close(), this.external?.close()]);
  }
}
