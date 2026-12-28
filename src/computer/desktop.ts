import { spawn } from "node:child_process";
import { windowsDriver } from "./drivers/windows.ts";
import { macDriver } from "./drivers/mac.ts";
import { digest, failure } from "./coordinator.ts";
import { object, required, timeout, type Args, type Host, type Outcome, type Step } from "./types.ts";

export function desktopCommand(platform = process.platform) {
  if (platform === "win32") return { file: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(windowsDriver, "utf16le").toString("base64")] };
  if (platform === "darwin") return process.env.ANT_CODE_MAC_HELPER ? { file: process.env.ANT_CODE_MAC_HELPER, args: [] }
    : { file: "/usr/bin/swift", args: ["-e", macDriver] };
  throw failure("COMPUTER_PLATFORM", "桌面驱动支持 Windows 和 macOS。可使用独立浏览器。");
}
export function shortcut(key: string, platform = process.platform) {
  const aliases: Record<string,string> = { mod: platform === "darwin" ? "Command" : "Control", ctrl: "Control",
    cmd: platform === "darwin" ? "Command" : "LWin", meta: platform === "darwin" ? "Command" : "LWin",
    arrowup: "Up", arrowdown: "Down", arrowleft: "Left", arrowright: "Right", esc: "Escape" };
  return key.split("+").map(k => aliases[k.toLowerCase()] ?? k).join("+");
}
export async function desktopRequest(a: Step, signal: AbortSignal): Promise<Args> {
  const { file, args } = desktopCommand();
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const proc = spawn(file, args, { windowsHide: true, stdio: "pipe" });
    const chunks: Buffer[] = [];
    let bytes = 0, errorText = "";
    // A short drag must reach its matching button-up even during cancellation.
    const abort = () => { if (a.action !== "drag") proc.kill(); };
    const timer = setTimeout(() => proc.kill(), timeout(a));
    signal.addEventListener("abort", abort, { once: true });
    proc.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 32 * 1024 * 1024) proc.kill(); else chunks.push(chunk);
    });
    proc.stderr.on("data", chunk => { if (errorText.length < 4000) errorText += chunk; });
    proc.stdin.on("error", () => {});
    proc.once("error", () => reject(failure("COMPUTER_DRIVER", "未找到平台辅助程序。请检查 Windows PowerShell 或 macOS Swift 工具链。")));
    proc.once("close", code => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (signal.aborted) return reject(signal.reason);
      const detail = errorText.replace(/<[^>]*>/g, "").replace(/#< CLIXML|_x000[AD]_/gi," ").trim().slice(0,320);
      if (code === 2) {
        try { return reject(failure("COMPUTER_DRIVER", String(JSON.parse(Buffer.concat(chunks).toString("utf8")).driverError).slice(0,320))); }
        catch { /* fallback to stderr */ }
      }
      if (code !== 0) return reject(failure("COMPUTER_DRIVER", detail || "平台辅助程序中断或超时，请核对窗口。"));
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/, ""))); }
      catch { reject(failure("COMPUTER_DRIVER", "辅助程序返回无效数据。")); }
    });
    proc.stdin.end(JSON.stringify(a));
  });
}
export class DesktopDriver {
  private windows = new Map<string, Args>();
  private current = "";
  private views = new Map<string, Args>();
  target(a: Step) { return String(a.targetId ?? this.current); }
  name(id: string) { return String(this.windows.get(id)?.app ?? ""); }
  async run(host: Host, a: Step, signal: AbortSignal): Promise<Outcome> {
    const allowed = host.config?.computer?.applications;
    const visible = (app: unknown) => !allowed || allowed.includes(String(app));
    if (a.action === "windows") {
      const result = await desktopRequest({ action: "windows" }, signal);
      const windows = Array.isArray(result.windows) ? result.windows.map(object).filter(w => visible(w.app)) : [];
      this.windows.clear();
      for (const w of windows) this.windows.set(String(w.targetId), w);
      return { data: { windows } };
    }
    if (a.action === "launch") {
      const app = required(a.app, "app");
      if (!visible(app)) throw failure("COMPUTER_SCOPE", "应用不在允许列表中。");
      return { data: await desktopRequest({ action: "launch", app }, signal) };
    }
    const target = this.target(a);
    const app = this.name(target);
    if (!app || !visible(app)) throw failure("COMPUTER_TARGET", "先用 windows 选择获准的窗口。");
    const view = this.views.get(target);
    const step: Step = { ...a, targetId: target, app, title: view?.title, rect: view?.rect };
    if (["focus","observe","screenshot"].includes(a.action)) { delete step.title; delete step.rect; }
    if (a.action === "key") step.key = shortcut(required(a.key, "key"));
    if (["click","double_click","move","drag","scroll"].includes(a.action)) {
      const origin = Array.isArray(view?.origin) ? view.origin : [0,0];
      const rect = Array.isArray(view?.rect) ? view.rect : [];
      const size = Array.isArray(view?.size) ? view.size : rect.slice(2);
      for (const k of a.action === "drag" ? ["x","y","x2","y2"] : ["x","y"]) {
        const axis = k.startsWith("x") ? 0 : 1;
        const n = Number(a[k]);
        if (!Number.isInteger(n) || n < 0 || !(n < size[axis])) throw new Error("坐标超出观察区域。");
        step[k] = n + Number(origin[axis]);
      }
    }
    const result = await desktopRequest(step, signal);
    this.current = target;
    const { pixels, ...data } = result;
    this.views.set(target, data);
    return { target, data, revision: digest(JSON.stringify(data)), pixels: typeof pixels === "string" ? Buffer.from(pixels, "base64") : undefined };
  }
}
