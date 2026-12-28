import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import { decidePermission } from "../permissions/policy-engine.ts";
import { coordinate, control, failure, digest, requestTakeover } from "./coordinator.ts";
import { BrowserDriver } from "./browser.ts";
import { DesktopDriver } from "./desktop.ts";
import { Interpreters } from "./repl.ts";
import { object, required, timeout, type Args, type Host, type Observation, type Outcome, type Permit, type Step } from "./types.ts";

const common = ["observe","screenshot","click","double_click","move","drag","scroll","type","key","fill","wait"];
const actions = {
  computer: ["windows","launch","focus","resize","invoke","release", ...common],
  browser: ["tabs","available","attach","open","navigate","read","select","upload","download","dialog","diagnostics","close", ...common]
};
type Surface = keyof typeof actions;
const readonly = new Set(["windows","tabs","available","observe","screenshot","wait","read","diagnostics","release"]);
const coords = new Set(["click","double_click","move","drag","scroll"]);
const foreground = new Set([...coords,"type","key","focus","screenshot","launch","resize"]);
function permission(host: Host, name: Surface): Permit {
  return async (action, target, risk = "browser", details = {}) => {
    const local = name === "computer" && risk === "browser";
    const decision = local && !host.policy?.fullAccess ? { decision: "ask", reason: "访问本机窗口" }
      : decidePermission({ toolName: name, risk, cwd: host.cwd, summary: action,
        ...(risk === "network" ? { networkHosts: [target] } : {}),
        ...(risk === "read" || risk === "write" ? { targetPaths: [target] } : {})
      }, { workspace: host.cwd, ...host.policy });
    if (decision.decision === "allow") return;
    const reason = [action, target, decision.reason].join(" · ");
    if (decision.decision === "ask" && await host.approve?.({
      toolName: name, input: { action, target, ...details }, decision: { ...decision, reason },
      definition: { name, risk, description: reason }
    })) return;
    throw failure("COMPUTER_DENIED", reason);
  };
}
function help(host: Host, name: Surface) {
  const settings = host.config?.computer;
  return { actions: actions[name], platform: process.platform,
    enabled: (name === "browser" ? settings?.browser : settings?.desktop) !== false,
    images: !!host.imageCapable && settings?.sendImages !== false && settings?.screenshots !== false,
    usage: name === "computer"
      ? "windows → observe {targetId} → invoke/fill {elementId,text}. For pointer or keyboard focus first, screenshot, then use observationId and window-local x,y. launch {app}, resize {x,y,width,height}. region {x,y,width,height} crops pixels."
      : "open {url} → observe → click/fill via {role,name}, {label} or {selector}. read for rendered text. available → attach {targetId} for an approved user tab. tabs lists owned pages. upload/download {selector,path}, select {value}, dialog {accept}.",
    parameters: "Pass action and args. type {text}, key {key:'Mod+A'}, drag {x,y,x2,y2} or browser {selector,to}, scroll {dx,dy}, wait {ms} or browser {selector}. screenshot {path?}. batch {actions:[{action,...}]}. Use takeover for login. Never replay uncertain actions.",
    repl: settings?.repl && name === "computer" ? "repl {language:'js'|'python',code}. emit({action,...}) queues a checked desktop step. reset clears variables." : undefined };
}
export class Operations {
  readonly id = randomUUID();
  private browser = new BrowserDriver();
  private desktop = new DesktopDriver();
  private interpreters = new Interpreters();
  private observations = new Map<string, Observation>();
  private revisions = new Map<string, string>();
  private native = new Map<string, Promise<Args>>();
  private lifetime = new AbortController();
  private sequence = 0;
  private epoch?: number;
  private owner: string;
  constructor(owner: string) { this.owner = owner; }

  currentPage() { return this.browser.current(); }
  restorePage(id: string) { this.browser.restore(id); }

  async close() {
    this.lifetime.abort();
    await Promise.all([this.interpreters.close(), this.browser.close()]);
  }
  async run(host: Host, name: Surface, input: Args): Promise<Args> {
    if (input.action === "native") {
      const id = required(input.callId, "callId");
      const previous = this.native.get(id);
      if (previous) return previous;
      const request = this.execute(host, name, input);
      this.native.set(id, request);
      return request;
    }
    return this.execute(host, name, input);
  }
  private async execute(host: Host, name: Surface, input: Args): Promise<Args> {
    const completed: Args[] = [];
    let executing = false;
    let current = "";
    try {
      const action = required(input.action, "action");
      const args: Step = { ...input, ...object(input.args), action };
      const settings = host.config?.computer;
      if (action === "help") return { ok: true, result: help(host, name) };
      if (action === "status") return { ok: true, result: await control("status", host.controlDirectory) };
      if (action === "takeover") {
        const ask = host.askUser;
        if (!ask) throw failure("COMPUTER_TAKEOVER", "请在主控接管后继续。");
        host.signal?.throwIfAborted();
        const state = await requestTakeover(host.controlDirectory, async changed => {
          const answer = await ask({ question: "电脑操作已暂停。完成登录或核对后，确认交还控制权。",
            choices: ["交还控制权", "保持暂停"], allowCustom: false }, changed);
          return !answer.cancelled && [answer.answer, answer.selectedChoice].includes("交还控制权");
        });
        return { ok: true, result: { status: state.mode === "ready" ? "重新观察后继续" : state.message, ...state } };
      }
      if ((name === "browser" ? settings?.browser : settings?.desktop) === false)
        throw failure("COMPUTER_DENIED", "当前配置已关闭此能力。");
      const permit = permission(host, name);
      const signal = host.signal ? AbortSignal.any([host.signal, this.lifetime.signal]) : this.lifetime.signal;
      const state = await control("status", host.controlDirectory);
      if (state.mode !== "ready") throw failure("COMPUTER_PAUSED", state.message);
      if (this.epoch !== state.epoch) { this.observations.clear(); this.epoch = state.epoch; }
      const steps: Step[] = [];
      if (action === "native") {
        if (!settings?.nativeModel || settings.nativeModel !== host.config?.modelAlias || settings.nativeGateway !== host.config?.lab?.gatewayUrl ||
            host.config?.lab?.gatewayProtocol !== "openai-responses" || !host.imageCapable || settings.screenshots === false || settings.sendImages === false) throw failure("COMPUTER_NATIVE", "当前模型未启用原生电脑操作。");
        if (Array.isArray(input.checks) && input.checks.length && !await host.approve?.({
          toolName: name, input: { action: "safety", checks: input.checks }, decision: { decision: "ask", reason: "模型请求安全确认" },
          definition: { risk: "browser", description: "核对原生电脑操作" }
        })) throw failure("COMPUTER_DENIED", "安全检查未确认。");
        for (const raw of Array.isArray(input.actions) ? input.actions : []) {
          const step = object(raw);
          const type = String(step.type);
          if (type === "screenshot") continue;
          const points = Array.isArray(step.path) ? step.path : [];
          steps.push({ ...step, action: type === "keypress" ? "key" : type,
            ...(type === "keypress" ? { key: Array.isArray(step.keys) ? step.keys.join("+") : "" } : {}),
            ...(type === "scroll" ? { dx: step.scroll_x, dy: step.scroll_y } : {}),
            ...(points.length ? { ...object(points[0]), x2: object(points.at(-1)).x, y2: object(points.at(-1)).y } : {}) });
        }
        steps.push({ action: "screenshot" });
      } else if (action === "repl" || action === "reset") {
        if (name !== "computer" || !settings?.repl || host.policy?.readonly || host.policy?.networkMode === "offline")
          throw failure("COMPUTER_DENIED", "未启用终端权限的持久化解释器。");
        if (action === "reset") { await this.interpreters.close(); return { ok: true, result: { reset: true } }; }
        const code = required(args.code, "code");
        const language = required(args.language, "language");
        if (!["js","python"].includes(language)) throw new Error("支持 js、python。");
        await permit("repl", language, "execute", { code });
        executing = true;
        const value = await coordinate({ owner: this.owner, keys: ["desktop"], action, signal, dir: host.controlDirectory, epoch: state.epoch },
          active => this.interpreters.run(language, code, host.cwd, active, timeout(args)));
        executing = false;
        completed.push({ output: value.output });
        for (const item of Array.isArray(value.actions) ? value.actions : []) {
          const step = object(item);
          steps.push({ ...step, action: required(step.action, "action") });
        }
      } else if (action === "batch") {
        if (!Array.isArray(args.actions) || !args.actions.length) throw new Error("需要非空 actions 数组。");
        for (const item of args.actions) {
          const step = object(item);
          steps.push({ ...step, action: required(step.action, "action") });
        }
      } else steps.push(args);
      for (const step of steps) {
        signal.throwIfAborted();
        current = step.action;
        if (!actions[name].includes(current)) throw failure("COMPUTER_ACTION", "不支持该操作。请用 help 查询。");
        const desktop = name === "computer";
        const driver = desktop ? this.desktop : this.browser;
        const target = driver.target(step);
        if (action === "native" && !target) throw failure("COMPUTER_TARGET", "先使用 computer windows、focus 和 observe 绑定窗口。");
        const writing = !readonly.has(current);
        if (writing && host.policy?.readonly && !["open","close"].includes(current))
          throw failure("COMPUTER_DENIED", "只读会话无法操作该目标。");
        if (settings?.keyboard === false && (coords.has(current) || ["key","type","fill","invoke"].includes(current)))
          throw failure("COMPUTER_DENIED", "输入控制已关闭。");
        const shot = current === "screenshot";
        if (shot && (settings?.screenshots === false || (!step.path && (!host.imageCapable || settings?.sendImages === false))))
          throw failure("COMPUTER_IMAGE", "截图不可用或模型无法接收画面，请用 observe 读取结构。");
        const localName = desktop ? this.desktop.name(target) : this.browser.origin(target);
        const label = String(current === "launch" ? step.app : ["open","navigate"].includes(current) ? step.url : localName || target || name);
        const prior = this.observations.get(target);
        const point = coords.has(current) && (desktop || step.x !== undefined);
        const needsView = point || desktop && ["type","key","invoke","fill"].includes(current);
        if ((needsView || step.observationId) && (!prior || (step.observationId && step.observationId !== prior.id) ||
          point && action !== "native" && !step.observationId)) throw failure("COMPUTER_STALE", "先重新观察，坐标操作请提供对应 observationId。");
        if (current === "launch") {
          const app = required(step.app, "app");
          if (!/^([\p{L}\d ._-]+)(?:\.exe)?$/u.test(app) || /\.([a-z]+)$/i.test(app) && !/\.(exe|app)$/i.test(app))
            throw new Error("使用应用程序名称，不能传入参数。");
          await permit(current, app, "execute");
        }
        if (current === "release") { this.observations.delete(target); this.desktop = new DesktopDriver(); completed.push({ released: target }); continue; }
        const meta = { targetId: target, elementId: step.elementId, role: step.role, name: step.name, selector: step.selector,
          path: step.path, overwrite: step.overwrite === true, key: step.key, x: step.x, y: step.y };
        if (!["tabs","close"].includes(current)) await permit(current, label, "browser", meta);
        let save = "";
        if (shot && step.path) {
          save = path.resolve(host.cwd, required(step.path, "path"));
          await permit("保存截图", save, "write");
        } else if (shot) await permit("发送画面到当前模型", String(host.config?.modelAlias ?? "当前模型"), "browser", { targetId: target });
        const keys = [name + ":" + (current === "open" || !target ? this.id : target)];
        if (current === "open" && settings?.headless === false) keys.push("desktop");
        if (desktop && ["invoke","fill"].includes(current)) keys.push("desktop");
        if (desktop && foreground.has(current)) keys.push("desktop");
        if (step.path && typeof step.path === "string") keys.push("file:" + path.resolve(host.cwd, step.path).toLowerCase());
        const sequence = ++this.sequence;
        host.onComputerEvent?.({type:"computer_action", name, action:current, sequence, status:"running"});
        const outcome: Outcome = await coordinate({ owner: this.owner, keys, action: current, signal, dir: host.controlDirectory, epoch: state.epoch,
          ...(target && (desktop || this.browser.isAttached(target)) && current !== "windows" ? {
            revision: needsView || step.observationId ? this.revisions.get(target) : undefined,
            updateTarget: (revision: string) => this.revisions.set(target, revision)
          } : {}),
          waiting: owner => host.onComputerEvent?.({type:"computer_action",name,action:current,sequence,status:"waiting",owner})
        }, async active => {
          if ((needsView || step.observationId) && prior !== this.observations.get(target))
            throw failure("COMPUTER_STALE", "目标状态已改变，请重新观察。");
          if (!desktop && point && prior?.rect) {
            step.x = Number(step.x) + prior.rect[0];
            step.y = Number(step.y) + prior.rect[1];
            if (current === "drag") {
              step.x2 = Number(step.x2) + prior.rect[0];
              step.y2 = Number(step.y2) + prior.rect[1];
            }
          }
          executing = writing;
          if (desktop && current === "wait") {
            const { setTimeout } = await import("node:timers/promises");
            await setTimeout(Math.min(5000, Math.max(1, Number(step.ms) || 300)), undefined, { signal: active });
            return { data: {} };
          }
          return desktop ? this.desktop.run(host, step, active) : this.browser.run(host, step, active, permit, step.observationId ? prior : undefined);
        });
        const result: Args = { sequence, action:current, targetId:outcome.target, ...outcome.data };
        if (outcome.pixels) {
          if (save) {
            await fs.writeFile(save, outcome.pixels, {flag: step.overwrite === true ? "w" : "wx"});
            result.path = save;
          } else {
            const imageName = "observation-" + sequence + ".png";
            if (!host.onToolImage?.({ name:imageName, mimeType:"image/png", size:outcome.pixels.length,
              data:outcome.pixels.toString("base64"), path:imageName, question:"核对当前操作目标。", computer:true,
              ...(action === "native" ? {nativeCallId:String(input.callId)} : {}) }))
              throw failure("COMPUTER_IMAGE", "画面超出当前图像预算，请缩小观察区域。");
            result.image = imageName;
          }
        }
        if (outcome.target && outcome.revision) {
          const id = randomUUID();
          this.observations.set(outcome.target, { id, target:outcome.target, revision:outcome.revision, epoch:state.epoch, rect:Array.isArray(result.origin) ? result.origin.map(Number) : undefined });
          result.observationId = id;
        }
        completed.push(result);
        executing = false;
        if (result.waiting) return {ok:false, result:{status:"partial",completed},error:{code:"COMPUTER_DIALOG",message:"弹窗等待处理。批次已停止。"}};
      }
      return { ok:true, result:{ sessionId:this.id, status:"completed", ...(completed.length === 1 ? completed[0] : {completed}) } };
    } catch (error) {
      const message = error instanceof Error ? error.message.split("\n")[0].slice(0,500) : "操作未完成";
      const code = String(object(error).code ?? "COMPUTER_ACTION");
      const blocked = code === "COMPUTER_DENIED" || code === "COMPUTER_PAUSED";
      const interrupted = !!host.signal?.aborted;
      return { ok:false, blocked, interrupted, result:{sessionId:this.id, completed, action:current,
        status:executing ? "unknown" : interrupted ? "cancelled" : completed.length ? "partial" : "blocked"},
        error:{code,message: message + (executing ? " 操作可能已发生，先核对结果，勿重复执行。" : "")} };
    }
  }
}

const pools = new WeakMap<object, Map<string,{ ops: Operations; timer?: NodeJS.Timeout; users:number }>>();
export function borrowOperations(owner: object | undefined, id: string, host: Host) {
  const key = digest(JSON.stringify([id,host.cwd,host.policy,host.config?.computer,host.config?.lab?.gatewayUrl,host.config?.modelAlias]));
  const pool = owner ? pools.get(owner) ?? new Map<string,{ ops: Operations; timer?: NodeJS.Timeout; users:number }>() : undefined;
  if (owner && pool) pools.set(owner,pool);
  const entry: {ops:Operations; timer?:NodeJS.Timeout; users:number} = pool?.get(key) ?? { ops:new Operations(id), users:0 };
  pool?.set(key,entry);
  clearTimeout(entry.timer);
  entry.users++;
  return { ops:entry.ops, release() {
    if (--entry.users) return;
    if (!pool) return void entry.ops.close();
    if (pool.get(key) !== entry) return;
    entry.timer = setTimeout(() => { pool.delete(key); void entry.ops.close(); }, 10*60_000);
    entry.timer.unref();
  } };
}
export function disposeOperations(owner: object) {
  const pool = pools.get(owner);
  if (!pool) return;
  for (const entry of pool.values()) { clearTimeout(entry.timer); void entry.ops.close(); }
  pool.clear();
  pools.delete(owner);
}
