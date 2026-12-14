/** UK clock helpers. All business timing (send windows, reports) follows Europe/London. */

const PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});

export interface UkParts {
  ymd: string;
  weekday: number;
  hour: number;
  minute: number;
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** The UK calendar date, weekday (1 = Monday) and time of an instant. */
export function ukParts(at: Date): UkParts {
  const p = Object.fromEntries(PARTS.formatToParts(at).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, weekday: WEEKDAYS[p.weekday!]!, hour: Number(p.hour), minute: Number(p.minute) };
}

/** The instant a UK date (YYYY-MM-DD) reaches the given UK hour, in winter or summer time. */
export function ukTime(ymd: string, hour: number, minute = 0): Date {
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  const summer = new Date(`${ymd}T${hh}:${mm}:00+01:00`);
  const p = ukParts(summer);
  return p.ymd === ymd && p.hour === hour ? summer : new Date(`${ymd}T${hh}:${mm}:00Z`);
}

/** Midnight at the start of the UK day containing `at`. */
export function ukDayStart(at: Date): Date {
  return ukTime(ukParts(at).ymd, 0);
}

/** The UK date `days` after a UK date. */
export function addUkDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Midnight at the start of the UK week (Monday) containing `at`. */
export function ukWeekStart(at: Date): Date {
  const p = ukParts(at);
  return ukTime(addUkDays(p.ymd, 1 - p.weekday), 0);
}

/** Midnight at the start of the UK month containing `at`. */
export function ukMonthStart(at: Date): Date {
  return ukTime(`${ukParts(at).ymd.slice(0, 8)}01`, 0);
}

export const REPLY_HOURS = { start: 8, end: 18 } as const;

/**
 * When an answer to a prospect may go: at least `delayMinutes` after their message, on a weekday
 * between 08:00 and 18:00 UK time, the hours a one-person business answers email.
 */
export function nextReplySlot(now: Date, delayMinutes = 15): Date {
  const earliest = new Date(now.getTime() + delayMinutes * 60_000);
  const p = ukParts(earliest);
  const minutes = p.hour * 60 + p.minute;
  if (p.weekday <= 5 && minutes >= REPLY_HOURS.start * 60 && minutes < REPLY_HOURS.end * 60) return earliest;
  // Otherwise the next weekday morning at 08:00 (today's, if it's a weekday before 08:00).
  let ymd = p.ymd;
  let weekday = p.weekday;
  if (weekday > 5 || minutes >= REPLY_HOURS.end * 60) {
    do {
      ymd = addUkDays(ymd, 1);
      weekday = (weekday % 7) + 1;
    } while (weekday > 5);
  }
  return ukTime(ymd, REPLY_HOURS.start);
}
