import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { scrubEnvironment } from "../tools/env-scrubber.ts";
import { failure } from "./coordinator.ts";
import type { Args } from "./types.ts";

// Code has terminal-level access. Both interpreters can emit steps, but the
// parent validates and runs each step through the regular computer tools.
const python = String.raw`
import sys,json,contextlib,io,traceback
scope={}
for line in sys.stdin:
    out=io.StringIO()
    steps=[]
    scope['emit']=steps.append
    try:
        with contextlib.redirect_stdout(out):
            exec(json.loads(line),scope)
        print(json.dumps(dict(output=out.getvalue()[:12000],actions=steps)))
    except BaseException as e: print(json.dumps(dict(error=str(e)[:500])))
`;
const javascript = String.raw`
const vm=require("node:vm"), util=require("node:util");
const input=require("node:readline").createInterface({input:process.stdin});
const scope=vm.createContext({require,Buffer,setTimeout,clearTimeout});
input.on("line",line=>{
  let output="",actions=[];
  scope.emit=x=>{actions.push(x)};
  scope.console={log:(...args)=>{ output+=(util.format(...args)+"\n").slice(0,12000) }};
  try {
    const result=vm.runInContext(JSON.parse(line),scope);
    if(result!==undefined) output+=util.inspect(result,{depth:3});
    console.log(JSON.stringify({output:output.slice(0,12000),actions}));
  } catch(e){console.log(JSON.stringify({error:String(e.message).slice(0,500)}))}
});
`;
export class Interpreters {
  private workers = new Map<string,ChildProcessWithoutNullStreams>();
  async close() {
    const workers = Array.from(this.workers.values());
    this.workers.clear();
    await Promise.all(workers.map(proc => new Promise<void>(resolve => {
      if (proc.exitCode !== null || proc.signalCode !== null) return resolve();
      proc.once("close", () => resolve());
      proc.kill();
    })));
  }
  run(language: string, code: string, cwd: string, signal: AbortSignal, ms: number) {
    signal.throwIfAborted();
    const py = language === "python";
    const proc = this.workers.get(language) ?? spawn(py ? "python" : process.execPath.endsWith("ant-code.exe") ? "node" : process.execPath,
      py ? ["-u","-X","utf8","-c",python] : ["-e",javascript],
      { cwd, windowsHide: true, stdio: "pipe", env: scrubEnvironment(process.env).env });
    this.workers.set(language,proc);
    proc.stderr.resume();
    return new Promise<Args>((resolve, reject) => {
      const lines = createInterface({ input: proc.stdout });
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        proc.off("error", abort);
        proc.off("exit", abort);
        proc.stdin.off("error", abort);
        lines.close();
      };
      const abort = () => {
        cleanup();
        proc.kill();
        this.workers.delete(language);
        reject(failure("COMPUTER_REPL", "解释器不可用、超时或已停止，变量已清除。"));
      };
      const timer = setTimeout(abort, ms);
      proc.once("exit", abort);
      proc.once("error", abort);
      proc.stdin.once("error", abort);
      signal.addEventListener("abort", abort, {once:true});
      lines.once("line", line => {
        cleanup();
        try {
          const data = JSON.parse(line);
          if (data.error) throw new Error(data.error);
          resolve(data);
        } catch (e) { reject(e); }
      });
      proc.stdin.write(JSON.stringify(code)+"\n");
    });
  }
}
