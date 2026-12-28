import type { ToolRuntimeOptions } from "../tools/runtime.ts";
export type ComputerSettings = {
  desktop?: boolean;
  browser?: boolean;
  keyboard?: boolean;
  screenshots?: boolean;
  sendImages?: boolean;
  applications?: string[];
  headless?: boolean;
  cdpUrl?: string;
  nativeModel?: string;
  nativeGateway?: string;
  hostedSearchModel?: string;
  repl?: boolean;
};
export type Args = Record<string, unknown>;
export type Step = Args & { action: string };
export type Host = Pick<ToolRuntimeOptions, "config" | "cwd" | "signal" | "policy" | "approve" | "onToolImage" | "askUser" | "parentSessionId" | "env"> & {
  imageCapable?: boolean;
  onComputerEvent?: (event: Record<string, unknown>) => void;
  controlDirectory?: string;
};
export type Permit = (action: string, target: string, risk?: "read" | "write" | "network" | "execute" | "browser", details?: Args) => Promise<void>;
export type Observation = { id: string; epoch: number; target: string; revision: string; rect?: number[] };
export type Outcome = { data: Args; pixels?: Buffer; revision?: string; rect?: number[]; target?: string };
export function object(value: unknown): Args {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Args : {};
}
export function required(value: unknown, key: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error("缺少参数 " + key);
  return value;
}
export function timeout(args: Args) {
  return Math.max(100, Math.min(60000, Number(args.timeoutMs) || 12000));
}
