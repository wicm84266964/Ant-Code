import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { atomicWriteFile } from "../../storage/durable-file.ts";
import { resolvePackageRoot } from "../../version.ts";

export async function saveDiagramPreview(source: string, directory = path.join(os.tmpdir(), "ant-code-diagrams")) {
  const assetPath = path.join(resolvePackageRoot(), "src", "dashboard", "public", "vendor", "rich-renderers.js");
  const renderer = await fs.readFile(assetPath, "base64");
  const hash = createHash("sha256").update(renderer).update(source).digest("hex").slice(0, 24);
  const filename = path.resolve(directory, "mermaid-" + hash + ".html");
  const data = JSON.stringify({ source, renderer }).replace(/</g, "\\u003c");
  const script = "(" + mountDiagram.toString() + ")()";
  const nonce = createHash("sha256").update(script).digest("base64");
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await atomicWriteFile(filename, [
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'sha256-' + nonce + '\' blob:; style-src \'unsafe-inline\'; img-src blob: data:">',
    '<title>Mermaid · Ant Code</title><style>',
    'body{margin:0;background:#161616;color:#ecefec;font:15px system-ui}header{position:sticky;top:0;left:0;display:flex;gap:12px;align-items:center;background:#202020;padding:12px 16px}',
    'button{padding:6px 10px;color:inherit;background:#333;border:1px solid #666;border-radius:4px}button:disabled{opacity:.55}',
    'main{padding:20px;overflow:auto;min-height:60vh}svg{display:block}pre{padding:16px;white-space:pre-wrap}',
    '</style><header><strong>Mermaid</strong><label>缩放 <select id="zoom"><option value="0.5">50%</option><option value="1" selected>100%</option><option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option></select></label>',
    '<button id="save" disabled>↓ SVG</button><span id="status" role="status">正在渲染…</span></header><main id="diagram"></main><pre id="source" hidden></pre>',
    '<script type="application/json" id="diagram-data">' + data + '</script>',
    '<script type="module">' + script + '</script></html>',
  ].join("\n"));
  return filename;
}

export async function openDiagramPreview(filename: string) {
  const windows = process.platform === "win32";
  const command = windows ? "powershell.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  const args = windows ? ["-NoProfile", "-NonInteractive", "-Command", "Start-Process -FilePath $env:ANT_CODE_DIAGRAM_PREVIEW"] : [filename];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      env: windows ? { ...process.env, ANT_CODE_DIAGRAM_PREVIEW: filename } : undefined,
      detached: !windows, windowsHide: true, stdio: "ignore",
    });
    child.once("error", reject);
    child.once("close", (status) => status === 0 ? resolve() : reject(new Error("系统未能打开图表预览。")));
  });
}

async function mountDiagram() {
  const data = JSON.parse(document.getElementById("diagram-data")!.textContent!);
  const status = document.getElementById("status")!;
  const output = document.getElementById("diagram")!;
  const save = document.getElementById("save") as HTMLButtonElement;
  const zoom = document.getElementById("zoom") as HTMLSelectElement;
  const code = Uint8Array.from(atob(data.renderer), (char) => char.charCodeAt(0));
  const moduleUrl = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  try {
    const { renderMermaid } = await import(moduleUrl);
    const { svg } = await renderMermaid(data.source, "ant-code-mermaid");
    output.innerHTML = svg;
    const element = output.querySelector<SVGSVGElement>("svg");
    if (!element) throw new Error("图表没有生成内容。");
    const original = element.viewBox.baseVal.width || element.getBoundingClientRect().width || 640;
    const applyZoom = () => {
      element.style.maxWidth = "none";
      element.style.width = original * Number(zoom.value) + "px";
      element.style.height = "auto";
    };
    applyZoom();
    zoom.addEventListener("change", applyZoom);
    save.disabled = false;
    save.addEventListener("click", () => {
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "ant-code-mermaid.svg";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    status.textContent = "";
  } catch {
    status.textContent = "无法渲染此 Mermaid 图。";
    const source = document.getElementById("source")!;
    source.textContent = data.source;
    source.hidden = false;
  } finally {
    URL.revokeObjectURL(moduleUrl);
  }
}
