import { randomUUID } from "node:crypto";
import path from "node:path";
import { createInterface } from "node:readline";
import { stripVTControlCharacters } from "node:util";
import { redactText } from "../core/events.ts";
import { connectSuperagent } from "../superagent/local-client.ts";
import type { ChatHistoryPage } from "../superagent/local-protocol.ts";
import { projectOpenedText, sendSuperagentInput } from "./superagent-commands.ts";
import { runTui } from "./tui.ts";
import type { ProjectRegistration } from "../superagent/state.ts";

export async function runSuperagentCli(options: {
  cwd: string;
  env: NodeJS.ProcessEnv;
  project?: string | null;
  readonly?: boolean;
  approveWorkspace?: boolean;
}) {
  const connection = await connectSuperagent(options.env);
  const openingProject = options.project
    ? await connection.call<ProjectRegistration>({ action: "register", value: path.resolve(options.cwd, options.project) }) : undefined;
  const permissions = { readonly: options.readonly, approveWorkspace: options.approveWorkspace };
  if (process.stdin.isTTY && process.stdout.isTTY) {
    await runTui({ ...options, superagent: { connection, permissions, openingProject, initial: await connection.snapshot(AbortSignal.timeout(2000)) } });
    return;
  }

  const history = await connection.call<ChatHistoryPage>({ action: "history-page" });
  console.log("Ant Code SuperAgent（实验）  /help");
  if (openingProject) console.log(stripVTControlCharacters(projectOpenedText(openingProject, permissions.readonly)));
  for (const message of history.messages) {
    console.log(stripVTControlCharacters(`${message.role === "user" ? "你" : "主控"}：${message.content}`));
  }
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      const input = line.trim();
      if (/^\/(?:exit|quit)$/iu.test(input)) break;
      if (!input) continue;
      try {
        const id = randomUUID();
        const text = await sendSuperagentInput(connection, input, { ...options, permissions, id });
        if (text) console.log(stripVTControlCharacters(text));
        if (!input.startsWith("/")) {
          const { projectOpening, approvals } = await connection.snapshot(AbortSignal.timeout(2000));
          if (approvals?.some(item => item.kind === "general-access")) {
            console.log("通用任务首次授权 · 完全访问 /authorize general  ·  仅工作区 /authorize general workspace");
          }
          if (projectOpening?.turnId === id) console.log(stripVTControlCharacters(projectOpenedText(projectOpening.project)));
        }
      } catch (error) {
        console.error(redactText(error instanceof Error ? error.message : String(error)));
      }
    }
  } finally {
    rl.close();
  }
}
