export const EXIT_CONFIRM_WINDOW_MS = 2200;
export const INTERRUPT_CONFIRM_WINDOW_MS = 2200;

const POPOVER_PRIORITY = Object.freeze([
  "slash",
  "file",
  "model",
  "command",
  "question",
  "approval"
] as const);

export type PopoverKind = typeof POPOVER_PRIORITY[number];

export type PopoverItem = {
  kind: PopoverKind;
  label: string;
};

export type InteractionPopoverState = {
  slashPalette?: unknown;
  fileMention?: unknown;
  modelPickerOpen?: unknown;
  commandPanel?: unknown;
  mode?: unknown;
  pendingQuestion?: unknown;
  pendingApproval?: unknown;
};

type DraftEditOperation = {
  type: string;
  text?: string;
};

/**
 * @param {Record<string, any>} state
 */
export function getPopoverStack(state: InteractionPopoverState = {}) {
  const stack: PopoverItem[] = [];
  if (state.slashPalette) {
    stack.push({ kind: "slash", label: "slash command palette" });
  }
  if (state.fileMention) {
    stack.push({ kind: "file", label: "file mention palette" });
  }
  if (state.modelPickerOpen) {
    stack.push({ kind: "model", label: "model picker" });
  }
  if (state.commandPanel) {
    stack.push({ kind: "command", label: "command panel" });
  }
  if (state.mode === "question" || state.pendingQuestion) {
    stack.push({ kind: "question", label: "question prompt" });
  }
  if (state.mode === "approval" || state.pendingApproval) {
    stack.push({ kind: "approval", label: "permission modal" });
  }
  return stack.sort((left, right) => POPOVER_PRIORITY.indexOf(left.kind) - POPOVER_PRIORITY.indexOf(right.kind));
}

/**
 * @param {Record<string, any>} state
 */
export function topPopover(state: InteractionPopoverState = {}) {
  const stack = getPopoverStack(state);
  return stack[stack.length - 1] ?? null;
}

/**
 * @param {Record<string, any>} state
 */
export function hasOpenPopover(state: InteractionPopoverState = {}) {
  return Boolean(topPopover(state));
}

/**
 * @param {{ confirmationUntil?: number; now?: number; windowMs?: number }} options
 */
export function resolveCtrlCExit(options: { confirmationUntil?: number; now?: number; windowMs?: number } = {}) {
  const now = typeof options.now === "number" && Number.isFinite(options.now) ? options.now : Date.now();
  const confirmationUntil = typeof options.confirmationUntil === "number" && Number.isFinite(options.confirmationUntil) ? options.confirmationUntil : 0;
  if (confirmationUntil >= now) {
    return {
      confirmed: true,
      nextConfirmationUntil: 0,
      message: "已确认退出"
    };
  }
  return {
    confirmed: false,
    nextConfirmationUntil: now + (options.windowMs ?? EXIT_CONFIRM_WINDOW_MS),
    message: "再次按 Ctrl+C 退出"
  };
}

/**
 * @param {{ confirmationUntil?: number; now?: number; windowMs?: number }} options
 */
export function resolveEscInterrupt(options: { confirmationUntil?: number; now?: number; windowMs?: number } = {}) {
  const now = typeof options.now === "number" && Number.isFinite(options.now) ? options.now : Date.now();
  const confirmationUntil = typeof options.confirmationUntil === "number" && Number.isFinite(options.confirmationUntil) ? options.confirmationUntil : 0;
  if (confirmationUntil >= now) {
    return {
      confirmed: true,
      nextConfirmationUntil: 0,
      message: "已确认中断"
    };
  }
  return {
    confirmed: false,
    nextConfirmationUntil: now + (options.windowMs ?? INTERRUPT_CONFIRM_WINDOW_MS),
    message: "再次按 Esc 中断当前轮次"
  };
}

export function mouseWheelDirection(inputValue: unknown) {
  return mouseWheelDirections(inputValue)[0] ?? 0;
}

export function mouseWheelDirections(inputValue: unknown) {
  return mouseWheelEvents(inputValue).map((event) => event.direction);
}

export function mouseWheelEvents(inputValue: unknown) {
  const value = String(inputValue ?? "");
  const events = [];

  for (const match of value.matchAll(/\u001b?\[<(\d+);(\d+);(\d+)[mM]/g)) {
    const direction = wheelButtonDirection(Number(match[1]));
    if (direction !== 0) {
      events.push({
        direction,
        x: Number(match[2]),
        y: Number(match[3]),
        encoding: "sgr"
      });
    }
  }

  for (const match of value.matchAll(/\u001b\[M([\s\S])([\s\S])([\s\S])/g)) {
    const direction = wheelButtonDirection(match[1].charCodeAt(0) - 32);
    if (direction !== 0) {
      events.push({
        direction,
        x: Math.max(1, match[2].charCodeAt(0) - 32),
        y: Math.max(1, match[3].charCodeAt(0) - 32),
        encoding: "x10"
      });
    }
  }

  for (const match of value.matchAll(/\u001b?\[(\d+);(\d+);(\d+)M/g)) {
    const direction = wheelButtonDirection(Number(match[1]));
    if (direction !== 0) {
      events.push({
        direction,
        x: Number(match[2]),
        y: Number(match[3]),
        encoding: "urxvt"
      });
    }
  }

  return events;
}

export function mousePointerEvents(inputValue: unknown) {
  const value = String(inputValue ?? "");
  const events = [];

  for (const match of value.matchAll(/\u001b?\[<(\d+);(\d+);(\d+)([mM])/g)) {
    const code = Number(match[1]);
    const kind = mouseButtonKind(code, match[4]);
    if (kind) {
      events.push({
        kind,
        button: code & 3,
        x: Number(match[2]),
        y: Number(match[3]),
        encoding: "sgr"
      });
    }
  }

  for (const match of value.matchAll(/\u001b\[M([\s\S])([\s\S])([\s\S])/g)) {
    const code = match[1].charCodeAt(0) - 32;
    const kind = mouseButtonKind(code, "M");
    if (kind) {
      events.push({
        kind,
        button: code & 3,
        x: Math.max(1, match[2].charCodeAt(0) - 32),
        y: Math.max(1, match[3].charCodeAt(0) - 32),
        encoding: "x10"
      });
    }
  }

  for (const match of value.matchAll(/\u001b?\[(\d+);(\d+);(\d+)M/g)) {
    const code = Number(match[1]);
    const kind = mouseButtonKind(code, "M");
    if (kind) {
      events.push({
        kind,
        button: code & 3,
        x: Number(match[2]),
        y: Number(match[3]),
        encoding: "urxvt"
      });
    }
  }

  return events;
}

export function rawScrollEvents(inputValue: unknown) {
  const value = String(inputValue ?? "");
  const wheelEvents = mouseWheelEvents(value);
  return {
    wheelEvents,
    wheelDirections: wheelEvents.map((event) => event.direction),
    pageDirections: pageScrollDirections(value),
    remainder: trailingIncompleteScrollInput(value)
  };
}

export function hasMouseSequence(inputValue: unknown) {
  const value = String(inputValue ?? "");
  return /\u001b?\[<\d+;\d+;\d+[mM]/.test(value)
    || /\u001b?\[\d+;\d+;\d+M/.test(value)
    || /\u001b\[M[\s\S]{3}/.test(value);
}

export function pageScrollDirections(inputValue: unknown) {
  const value = String(inputValue ?? "");
  const directions = [];

  for (const match of value.matchAll(/\u001b?\[(5|6)(?:;[\d:]+)?~/g)) {
    if (isTerminalKeyRelease(match[0])) {
      continue;
    }
    directions.push(match[1] === "5" ? 1 : -1);
  }

  return directions;
}

export function rawCtrlCPresses(inputValue: unknown) {
  return Array.from(String(inputValue ?? "").matchAll(/\x03/g)).length;
}

export function rawCtrlOPresses(inputValue: unknown) {
  return Array.from(String(inputValue ?? "").matchAll(/\x0f/g)).length;
}

export function rawShiftTabPresses(inputValue: unknown) {
  const value = String(inputValue ?? "");
  return Array.from(value.matchAll(/\u001b\[Z/g)).length
    + Array.from(value.matchAll(/\u001b\[1;2Z/g)).length
    + Array.from(value.matchAll(/\u001b\[1;2\t/g)).length
    + Array.from(value.matchAll(/\u001b\[9;2u/g)).length
    + Array.from(value.matchAll(/\u001b\[9;2~/g)).length
    + Array.from(value.matchAll(/\u001b\[\t/g)).length;
}

export function rawBackspacePresses(inputValue: unknown) {
  return (rawDraftEditOperations(inputValue) ?? [])
    .filter((operation) => operation.type === "backward" || operation.type === "backward-word")
    .length;
}

export function rawDeletePresses(inputValue: unknown) {
  return (rawDraftEditOperations(inputValue) ?? [])
    .filter((operation) => operation.type === "forward" || operation.type === "forward-word")
    .length;
}

export function rawDeletionEvents(inputValue: unknown) {
  const operations = rawDraftEditOperations(inputValue);
  if (!operations) {
    return null;
  }
  return operations
    .filter((operation) => operation.type !== "insert")
    .map((operation) => operation.type);
}

export function rawDraftEditOperations(inputValue: unknown) {
  const value = String(inputValue ?? "");
  const operations: DraftEditOperation[] = [];
  const pattern = /\u001b[\x08\x7f]|[\x08\x7f]|\u001b\[(?:8|127)(?:;[\d:]+)?u|\u001b\[3(?:;[\d:]+)?~/g;
  let consumed = 0;
  for (const match of value.matchAll(pattern)) {
    const text = value.slice(consumed, match.index);
    if (text) {
      if (!isSafeRawDraftText(text)) {
        return null;
      }
      operations.push({ type: "insert", text });
    }
    operations.push({ type: rawDeletionOperation(match[0]) });
    consumed = match.index + match[0].length;
  }
  if (operations.length === 0) {
    return null;
  }
  const trailingText = value.slice(consumed);
  if (trailingText) {
    if (!isSafeRawDraftText(trailingText)) {
      return null;
    }
    operations.push({ type: "insert", text: trailingText });
  }
  return operations;
}

function rawDeletionOperation(sequence: string) {
  if (isTerminalKeyRelease(sequence)) {
    return "ignore";
  }
  const backward = !sequence.endsWith("~");
  const word = /^\u001b[\x08\x7f]$/.test(sequence) || hasWordModifier(sequence);
  return `${backward ? "backward" : "forward"}${word ? "-word" : ""}`;
}

function hasWordModifier(sequence: string) {
  const match = /^\u001b\[(?:8|127|3);(\d+)/.exec(sequence);
  if (!match) {
    return false;
  }
  const modifiers = Math.max(0, Number(match[1]) - 1);
  return (modifiers & (2 | 4 | 32)) !== 0;
}

function isTerminalKeyRelease(sequence: string) {
  return /^\u001b\[\d+;\d+:3(?:;[\d:]+)?u$/.test(sequence)
    || /^\u001b\[\d+;\d+:3[A-Za-z~]$/.test(sequence);
}

function isSafeRawDraftText(value: unknown) {
  return !/[\u001b\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(String(value ?? ""));
}

export function shouldUseScrollbackMode(rows: unknown, options: Record<string, unknown> = {}) {
  if (options.nativeScrollback !== true || options.pinnedSidePanel || options.streamActive) {
    return false;
  }
  return Number(rows) > 0;
}

function wheelButtonDirection(code: number) {
  if (code >= 64) {
    const button = code & 3;
    if (button === 0) {
      return 1;
    }
    if (button === 1) {
      return -1;
    }
    return 0;
  }
  const base = code & ~28;
  if (base === 64) {
    return 1;
  }
  if (base === 65) {
    return -1;
  }
  return 0;
}

function mouseButtonKind(code: number, finalByte: string) {
  if (!Number.isFinite(code)) {
    return null;
  }
  if (code >= 64) {
    return null;
  }
  const button = code & 3;
  if ((code & 32) !== 0 && finalByte === "M") {
    return button === 0 ? "drag" : button === 3 ? "move" : null;
  }
  return button === 0 || button === 2 ? (finalByte === "m" ? "release" : "press") : null;
}

function trailingIncompleteScrollInput(value: unknown) {
  const text = String(value ?? "");
  const maxTailLength = 48;
  for (let index = Math.max(0, text.length - maxTailLength); index < text.length; index += 1) {
    const tail = text.slice(index);
    if (isIncompleteScrollSequence(tail)) {
      return tail;
    }
  }
  return "";
}

function isIncompleteScrollSequence(value: string) {
  if (!value) {
    return false;
  }
  if (value === "\u001b" || value === "\u001b[" || value === "[") {
    return true;
  }
  if (/^\u001b?\[<\d*(?:;\d*){0,2}$/.test(value)) {
    return true;
  }
  if (/^\u001b?\[\d*(?:;\d*){0,2}$/.test(value) && !/^\u001b?\[\d+;\d+;\d+M$/.test(value)) {
    return true;
  }
  if (/^\u001b?\[M[\s\S]{0,2}$/.test(value) && value.length < (value.startsWith("\u001b") ? 6 : 5)) {
    return true;
  }
  if (/^\u001b?\[(5|6)(?:;[\d:]+)?$/.test(value)) {
    return true;
  }
  return false;
}
