import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { control, coordinate } from "../../src/computer/coordinator.ts";
import { askQuestion, cancelPendingInteractions } from "../../src/dashboard/runtime/approvals.ts";
import { borrowOperations, disposeOperations } from "../../src/computer/runtime.ts";
import { desktopCommand, shortcut } from "../../src/computer/desktop.ts";
import { createToolRuntime } from "../../src/tools/runtime.ts";
import { getWorkerToolDefinitions } from "../../src/tools/definitions.ts";
import { createOpenAIResponsesRequest, normalizeOpenAIResponsesResponse, parseOpenAIResponsesStream } from "../../src/model-gateway/openai-responses.ts";

async function workspace(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),"ant-operation-"));
  t.after(() => fs.rm(dir,{recursive:true,force:true,maxRetries:3}));
  return dir;
}
test("two processes serialize desktop actions while isolated targets remain available", async t => {
  const dir = await workspace(t);
  const child = spawn(process.execPath, ["--input-type=module","-e",
    'import {coordinate} from "./src/computer/coordinator.ts"; await coordinate({owner:"tui",keys:["desktop"],dir:process.argv[1],action:"type"},async()=>{console.log("locked"); await new Promise(r=>process.stdin.once("data",r))})',dir], { windowsHide:true });
  t.after(()=>child.kill());
  await once(child.stdout,"data");
  let start = false;
  const queued = coordinate({owner:"dash",keys:["desktop"],action:"key",dir}, async()=>{ start=true; });
  await coordinate({owner:"worker",keys:["browser:other"],action:"read",dir},async()=>{assert.equal(start,false)});
  assert.equal((await control("status",dir)).waiting,1);
  child.stdin.end("release");
  await queued;
  assert.equal(start,true);
  assert.deepEqual((await control("status",dir)).running,[]);
});
test("takeover aborts active work, invalidates queued observations and stops input until resume", async t => {
  const dir = await workspace(t);
  const ticket = {dir,owner:"A",action:"click",keys:["desktop"]};
  const epoch = (await control("status",dir)).epoch;
  await assert.rejects(coordinate(ticket,async signal => {
    await control("takeover",dir);
    await delay(1000,null,{signal});
  }));
  await assert.rejects(coordinate(ticket,async()=>assert.fail()),{code:"COMPUTER_PAUSED"});
  await control("resume",dir);
  await assert.rejects(coordinate({...ticket,epoch},async()=>assert.fail()),{code:"COMPUTER_PAUSED"});
  await coordinate(ticket,async()=>{});
});
test("resuming or stopping elsewhere dismisses only the pending Dashboard takeover", { timeout: 6000 }, async t => {
  const cwd = await workspace(t);
  const state = { session: {}, pendingQuestions: new Map(), pendingApprovals: new Map(), eventSequence: 0,
    events: [], listeners: new Set(), listenerDisposers: new Map() };
  const other = askQuestion(state, { question: "是否导出" });
  const [otherId] = state.pendingQuestions.keys();
  const rt = createToolRuntime({ cwd, controlDirectory: cwd, askUser: (input, signal) => askQuestion(state, input, signal) });
  t.after(() => { cancelPendingInteractions(state, "close"); return rt.close(); });
  for (const action of ["resume", "stop"]) {
    const waiting = rt.execute("computer", { action: "takeover" });
    for (let i = 0; i < 50 && state.pendingQuestions.size < 2; i++) await delay(20);
    assert.equal(state.pendingQuestions.size, 2);
    await control(action, cwd);
    const response = await waiting;
    assert.equal(response.result.mode, action === "resume" ? "ready" : "stop");
    assert.deepEqual([...state.pendingQuestions.keys()], [otherId]);
  }
  assert.equal((await rt.execute("computer", { action: "takeover" })).blocked, true);
  assert.equal((await control("status", cwd)).mode, "stop");
  cancelPendingInteractions(state, "close");
  assert.equal((await other).cancelled, true);
});

test("a stale answer cannot release a later takeover and a repeated resume preserves current observations", async t => {
  const cwd = await workspace(t);
  const rt = createToolRuntime({cwd, controlDirectory: cwd, askUser: async () => {
    await control("resume", cwd);
    await control("takeover", cwd);
    return {answer: "交还控制权"};
  }});
  t.after(() => rt.close());
  await rt.execute("computer", {action: "takeover"});
  assert.equal((await control("status", cwd)).mode, "takeover");
  const resumed = await control("resume", cwd);
  assert.equal((await control("resume", cwd)).epoch, resumed.epoch);
});

test("desktop and browser definitions stay compact and scope is enforced before driver startup",async t=>{
  const cwd=await workspace(t);
  const tools=getWorkerToolDefinitions().filter(tool=>["computer","browser"].includes(tool.name));
  assert.equal(tools.length,2);
  assert.ok(JSON.stringify(tools).length<1000);
  const rt=createToolRuntime({cwd,controlDirectory:cwd,policy:{readonly:true,networkMode:"offline"}});
  assert.ok((await rt.execute("computer",{action:"help"})).result.actions.includes("invoke"));
  assert.equal((await rt.execute("computer",{action:"type",args:{text:"hello"}})).blocked,true);
  assert.equal((await rt.execute("browser",{action:"open",args:{url:"https://example.com/"}})).blocked,true);
  const r=await rt.execute("computer",{action:"screenshot"});
  assert.equal(r.error.code,"COMPUTER_IMAGE");
  assert.equal(shortcut("Mod+A","win32"),"Control+A");
  assert.equal(shortcut("Mod+A","darwin"),"Command+A");
  assert.throws(()=>desktopCommand("linux"),{code:"COMPUTER_PLATFORM"});
  assert.ok(desktopCommand("win32").args.at(-1).length<32000);
});
test("operation leases survive strategy changes and isolate sessions, workspaces and identities",async t=>{
  const cwd=await workspace(t);
  const owner={};
  const a=borrowOperations(owner,"a",{cwd});
  a.release();
  assert.equal(borrowOperations(owner,"a",{cwd}).ops,a.ops);
  assert.notEqual(borrowOperations(owner,"b",{cwd}).ops,a.ops);
  assert.notEqual(borrowOperations(owner,"a",{cwd,policy:{readonly:true}}).ops,a.ops);
  assert.notEqual(borrowOperations(owner,"a",{cwd:cwd+"/child"}).ops,a.ops);
  disposeOperations(owner);
});
test("persistent JavaScript retains state only in its own session and checks emitted actions",async t=>{
  const cwd=await workspace(t);
  const rt=createToolRuntime({cwd,controlDirectory:cwd,config:{computer:{repl:true}},policy:{fullAccess:true}});
  t.after(()=>rt.close());
  const run=code=>rt.execute("computer",{action:"repl",args:{language:"js",code}});
  assert.equal((await run("let count=41")).ok,true);
  assert.match((await run("count+1")).result.output,/42/);
  const x=await run('emit({action:"click",x:10,y:5})');
  assert.equal(x.error.code,"COMPUTER_STALE");
  assert.equal((await rt.execute("computer",{action:"reset"})).ok,true);
});
test("native Responses replay keeps mixed tools, citations, safety checks and one screenshot for one call",async()=>{
  const item={type:"computer_call",id:"item",call_id:"native",actions:[{type:"screenshot"}],pending_safety_checks:[{id:"check"}]};
  const raw={status:"completed",output:[
    {type:"reasoning",id:"reason",summary:[]},item,
    {type:"function_call",call_id:"f",name:"read_file",arguments:'{"path":"a"}'},
    {type:"message",content:[{type:"output_text",text:"Found",annotations:[{type:"url_citation",url:"https://example.com/"}]}]}
  ]};
  const normalized=normalizeOpenAIResponsesResponse(raw);
  assert.match(normalized.text,/example.com/);
  const records=[{type:"response.output_item.added",item:{...item,actions:[]}}, {type:"response.output_item.done",item},
    {type:"response.output_item.done",item}, {type:"response.completed",response:raw}];
  const stream=await parseOpenAIResponsesStream(new Response(records.map(x=>"data: "+JSON.stringify(x)+"\n\n").join("")).body);
  assert.deepEqual(stream.toolCalls,normalized.toolCalls);
  const messages=[{role:"assistant",responseItems:stream.responseItems,toolCalls:stream.toolCalls},
    {role:"tool",toolCallId:"native",content:"ok"},{role:"tool",toolCallId:"f",content:"ok"}];
  const options={model:"test",messages,tools:[{name:"computer"},{name:"web_search"}]};
  const fallback=createOpenAIResponsesRequest(options);
  assert.equal(fallback.input.filter(i=>i.type==="computer_call").length,0);
  const request=createOpenAIResponsesRequest({...options,nativeComputer:true,hostedSearch:true,messages:[...messages,
    {role:"user",content:[{type:"image",data:"aGVsbG8=",mimeType:"image/png",nativeCallId:"native"}]}]});
  assert.deepEqual(request.tools.map(x=>x.type),["function","function","computer","web_search"]);
  const output=request.input.find(x=>x.type==="computer_call_output");
  assert.equal(output.call_id,"native");
  assert.equal(output.acknowledged_safety_checks[0].id,"check");
  assert.equal(JSON.stringify(request).match(/aGVsbG8=/g).length,1);
});

test("dashboard control changes retain the user's browser connection and other switches", async () => {
  const { buildDashboardSettingsConfig } = await import("../../src/dashboard/runtime/settings.ts");
  const saved = buildDashboardSettingsConfig({computer:{cdpUrl:"http://localhost:9222",desktop:false}},
    {section:"network",changedFields:["sendImages"],values:{sendImages:false,desktop:true}});
  assert.deepEqual(saved.computer,{cdpUrl:"http://localhost:9222",desktop:false,sendImages:false});
});

test("a different client changing a bound window invalidates queued input",async t=>{
  const dir=await workspace(t);
  let revision;
  const ticket={dir,keys:["window:1"],owner:"one",action:"observe"};
  await coordinate({...ticket,updateTarget:id=>{revision=id}},async()=>{});
  await coordinate({...ticket,owner:"two",action:"fill",updateTarget:()=>{}},async()=>{});
  await assert.rejects(coordinate({...ticket,revision,action:"type"},async()=>assert.fail()),{code:"COMPUTER_STALE"});
});
