export type CloneSchedule = { time: string; weekday?: number };

export function normalizeCloneSchedule(value: unknown): CloneSchedule {
  if (!value || typeof value !== "object" || !("time" in value) ||
      typeof value.time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.time)) {
    throw new Error("请填写有效的时间（HH:MM）。");
  }
  const weekday = "weekday" in value ? value.weekday : undefined;
  if (weekday !== undefined && (typeof weekday !== "number" || !Number.isInteger(weekday) || weekday < 0 || weekday > 6)) {
    throw new Error("星期应为 0 至 6（0 为周日）。");
  }
  return { time: value.time, weekday };
}

export function nextCloneRun(schedule: CloneSchedule, now = new Date()) {
  const [hour, minute] = schedule.time.split(":").map(Number);
  const next = new Date(now);
  next.setHours(hour, minute, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  if (schedule.weekday !== undefined) next.setDate(next.getDate() + (schedule.weekday - next.getDay() + 7) % 7);
  return next.toISOString();
}
