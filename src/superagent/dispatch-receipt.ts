import { stripVTControlCharacters } from "node:util";
import type { ChatMessage, DispatchReceipt } from "./local-protocol.ts";

export function dispatchStatusText(receipt: DispatchReceipt) {
  const name = `「${receipt.title}」`;
  if (receipt.status === "confirmation_required") return name + "待确认并发";
  if (receipt.status === "queued") return name + "已排队" + (receipt.queueReason ? " · " + receipt.queueReason : "");
  return "已派发" + name;
}

export function dispatchReceiptText(receipt: DispatchReceipt) {
  const status = receipt.status === "starting"
    ? `「${receipt.title}」已交给${receipt.cloneName ?? "分身"}处理。` : dispatchStatusText(receipt);
  return `${status} · 任务 ${receipt.taskId}`;
}

// Only change the model's view. Keep the original transcript and task references for the UI.
export function dispatchHistoryRow(row: ChatMessage): ChatMessage {
  if (row.role !== "assistant" || row.taskId || !row.content.includes("· 任务 ")) return row;
  const content = row.content.replace(/^「(.+)」已交给(.+)处理。 · 任务 ([0-9a-f-]{36})$/gimu,
    (_, title, worker, id) => row.timelineLabel
      ? `【历史派发记录】${title}（${worker}，任务 ID ${id}）`
      : `【历史消息，派发未经确认】${title}`);
  return { ...row, content };
}

function plain(text: string) {
  return stripVTControlCharacters(text).normalize("NFKC").replace(/[*_`\u200b-\u200d\ufeff]/gu, "");
}

// Both live drafts and final answers must be backed by receipts from this turn.
export function unverifiedDispatch(text: string, receipts: readonly DispatchReceipt[]) {
  const value = plain(text);
  // The controller owns the receipt format. Check the full line, including named clones and IDs.
  for (const line of value.split("\n")) {
    if (/·\s*任务\s+[a-z0-9]/iu.test(line) &&
        !receipts.some(receipt => line.trim() === plain(dispatchReceiptText(receipt)))) return true;
  }
  if (receipts.length) {
    for (const [, id] of value.matchAll(/(?:任务\s*(?:ID|编号)?|编号|task\s*ID)\s*[:#]?\s*([0-9a-f-]{36})/giu)) {
      if (!receipts.some(receipt => receipt.taskId === id.toLowerCase())) return true;
    }
  }
  return value.split(/[\n。！？!?]|\.\s/u).some(sentence => {
    const start = sentence.trim().replace(/^(?:[-+]|#+|\d+[.)、]|✅)\s*/u, "")
      .replace(/^(?:好的?|收到|没问题)[,、:]\s*/u, "");
    const heading = /^[「“"](.+)[」”"]\s*(?=已|待确认并发)/u.exec(start);
    const chinese = start.slice(heading?.[0].length ?? 0)
      .replace(/^(?:我(?:们)?|主控|(?:(?:本次|这项)?(?:影分身|克隆体|分身))?任务)\s*/u, "");
    const status = claimedStatus(start, chinese, Boolean(heading));
    const title = heading?.[1] ?? /^已经?(?:派发|分派|指派)\s*「(.+)」/u.exec(chinese)?.[1];
    return status !== undefined && !receipts.some(receipt =>
      receipt.status === status && (!title || plain(receipt.title) === title));
  });
}

function claimedStatus(start: string, chinese: string, titled: boolean): DispatchReceipt["status"] | undefined {
  const english = /^(?:I(?:['’]ve| have)?|we(?:['’]ve| have)?|(?:the )?task (?:has been|was))\s+(dispatched|queued|assigned)\b/iu.exec(start);
  if (english) return english[1].toLowerCase() === "queued" ? "queued" : "starting";
  if (titled && /^待确认并发/u.test(chinese)) return "confirmation_required";
  if (/^(?:影分身|分身|克隆体)\s*已经?\s*排队/u.test(chinese)) return "queued";
  if (/^(?:我的)?(?:影分身|分身|克隆体)(?:「[^」]+」)?\s*已经?\s*(?:去做|在做|在处理|派发|启动)/u.test(start)
      || /^我(?:们)?让(?:影分身|分身|克隆体)/u.test(start)
      || /^任务\s*已经?\s*(?:启动|开始执行|在运行)/u.test(start)) return "starting";

  const action = /^(?:已经?|刚刚|成功)\s*(?:成功\s*)?(?:(?:为(?:了)?你|帮你)\s*)?(.+)$/u.exec(chinese)?.[1];
  if (!action) return;
  if (/^(?:排队|加入队列|进入队列)/u.test(action)) return "queued";
  if (/^(?:派发|派出|分派|指派|派给|将任务交给)/u.test(action)
      || /^(?:安排|启动|让)了?(?:一个|一项)?(?:影分身|克隆体|分身|任务)/u.test(action)
      || /^(?:(?:把|将).+?)?(?:交给|交由|派给)了?(?:通用|项目默认|影)?(?:分身|克隆体)/u.test(action)
      || (titled && /^(?:交给|交由|启动|开始执行|在运行)/u.test(action))) return "starting";
}
