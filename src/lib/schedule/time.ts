/** Asia/Kolkata helpers for cron + next_fire_at (no external tz lib). */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toZonedParts(date: Date, timeZone = "Asia/Kolkata") {
  if (timeZone !== "Asia/Kolkata") {
    // v1 only supports IST; fall through to IST math.
  }
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth(),
    day: ist.getUTCDate(),
    hour: ist.getUTCHours(),
    minute: ist.getUTCMinutes(),
    /** 0=Sun … 6=Sat */
    dow: ist.getUTCDay(),
    dateKey: `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`,
  };
}

export function parseHm(hm: string): { hour: number; minute: number } {
  const [h, m] = hm.split(":").map((p) => Number(p));
  return { hour: h || 0, minute: m || 0 };
}

/** Build a UTC Date for a local IST wall-clock on a calendar day. */
export function istLocalToUtc(
  year: number,
  monthIndex: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  return new Date(
    Date.UTC(year, monthIndex, day, hour, minute, 0, 0) - IST_OFFSET_MS,
  );
}

export function minutesOfDay(hour: number, minute: number) {
  return hour * 60 + minute;
}

export function inQuietHours(now: Date, timeZone = "Asia/Kolkata") {
  const p = toZonedParts(now, timeZone);
  const mins = minutesOfDay(p.hour, p.minute);
  return mins >= 22 * 60 || mins < 8 * 60;
}

/** Next IST 08:00 after quiet hours. */
export function nextQuietHoursEnd(now: Date, timeZone = "Asia/Kolkata"): Date {
  const p = toZonedParts(now, timeZone);
  let y = p.year;
  let m = p.month;
  let d = p.day;
  if (p.hour >= 8) {
    const next = new Date(Date.UTC(y, m, d) + 24 * 60 * 60 * 1000);
    y = next.getUTCFullYear();
    m = next.getUTCMonth();
    d = next.getUTCDate();
  }
  return istLocalToUtc(y, m, d, 8, 0);
}

export function formatWhenLabel(parts: {
  monthlyDay?: number | null;
  weeklyDow?: number | null;
  recurrence: "monthly" | "weekly";
  remindAtLocal: string;
}) {
  if (parts.recurrence === "weekly") {
    const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const dow = parts.weeklyDow ?? 1;
    return `${names[dow] ?? "Day"} ${parts.remindAtLocal}`;
  }
  const day = parts.monthlyDay ?? 1;
  return `${day}${ordinal(day)} · ${parts.remindAtLocal}`;
}

function ordinal(n: number) {
  const j = n % 10;
  const k = n % 100;
  if (j === 1 && k !== 11) return "st";
  if (j === 2 && k !== 12) return "nd";
  if (j === 3 && k !== 13) return "rd";
  return "th";
}

/**
 * Next fire for monthly commitment on `monthlyDay` at `remindAtLocal` IST.
 * If today is that day and time has not passed, use today.
 */
export function nextMonthlyFire(
  now: Date,
  monthlyDay: number,
  remindAtLocal: string,
): Date {
  const { hour, minute } = parseHm(remindAtLocal);
  const p = toZonedParts(now);
  const day = Math.min(Math.max(monthlyDay, 1), 28);

  const tryDate = (y: number, m: number, d: number) =>
    istLocalToUtc(y, m, d, hour, minute);

  let candidate = tryDate(p.year, p.month, day);
  if (candidate.getTime() <= now.getTime()) {
    const nextMonth = p.month + 1;
    const y = nextMonth > 11 ? p.year + 1 : p.year;
    const m = nextMonth % 12;
    candidate = tryDate(y, m, day);
  }
  return candidate;
}

export function nextWeeklyFire(
  now: Date,
  weeklyDow: number,
  remindAtLocal: string,
): Date {
  const { hour, minute } = parseHm(remindAtLocal);
  const p = toZonedParts(now);
  const target = ((weeklyDow % 7) + 7) % 7;
  let add = (target - p.dow + 7) % 7;
  let candidate = istLocalToUtc(p.year, p.month, p.day + add, hour, minute);
  // day+add via UTC date constructor can overflow month — rebuild from ms
  if (add === 0 && candidate.getTime() <= now.getTime()) {
    add = 7;
  }
  if (add > 0) {
    const base = istLocalToUtc(p.year, p.month, p.day, hour, minute);
    candidate = new Date(base.getTime() + add * 24 * 60 * 60 * 1000);
  }
  if (candidate.getTime() <= now.getTime()) {
    candidate = new Date(candidate.getTime() + 7 * 24 * 60 * 60 * 1000);
  }
  return candidate;
}

/** Next habit fire at localStart on a matching dow. */
export function nextHabitFire(
  now: Date,
  dowMask: number,
  localStart: string,
): Date {
  const { hour, minute } = parseHm(localStart);
  const p = toZonedParts(now);
  for (let add = 0; add <= 14; add += 1) {
    const base = istLocalToUtc(p.year, p.month, p.day, 12, 0);
    const dayMs = new Date(base.getTime() + add * 24 * 60 * 60 * 1000);
    const parts = toZonedParts(dayMs);
    const bit = 1 << parts.dow;
    if ((dowMask & bit) === 0) continue;
    const candidate = istLocalToUtc(
      parts.year,
      parts.month,
      parts.day,
      hour,
      minute,
    );
    if (candidate.getTime() > now.getTime()) return candidate;
  }
  // fallback +1 day start
  return new Date(now.getTime() + 24 * 60 * 60 * 1000);
}

/** Bitmask: Sun=1, Mon=2, … Sat=64. Weekdays Mon–Fri = 62. */
export const WEEKDAY_MASK = 2 + 4 + 8 + 16 + 32;

export function dowBit(dow: number) {
  return 1 << dow;
}
