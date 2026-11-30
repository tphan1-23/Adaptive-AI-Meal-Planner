import { AsyncLocalStorage } from "node:async_hooks";

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD -> Date at UTC midnight (what Prisma's @db.Date columns expect). */
export function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/** Date -> YYYY-MM-DD (UTC). */
export function isoOf(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, n: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return isoOf(d);
}

/** The Monday of the week containing this date. Plans always start on a Monday. */
export function mondayOf(iso: string): string {
  const d = toDate(iso);
  const sinceMonday = (d.getUTCDay() + 6) % 7; // Sunday = 0 -> 6
  return addDays(iso, -sinceMonday);
}

/**
 * "Today" for the request being handled. The server runs on UTC, but a user's day does not: in the Americas it is
 * still Sunday evening when UTC already says Monday. So the apps send their local date (see `withClientDay`), and
 * that is what "today" means while their request runs. Without it (or with `now`), the UTC date is used.
 */
export function todayIso(now?: Date): string {
  if (now) return isoOf(now);
  return clientDay.getStore() ?? isoOf(new Date());
}

const clientDay = new AsyncLocalStorage<string>();

/**
 * The client's date if it is believable: a real date no more than one day from the UTC date, which covers every
 * time zone. Anything else is ignored, so a request cannot pretend to be on another week.
 */
export function acceptClientDay(value: string | null | undefined, now: Date = new Date()): string | null {
  if (!value || !isValidIsoDate(value)) return null;
  const utc = isoOf(now);
  return value >= addDays(utc, -1) && value <= addDays(utc, 1) ? value : null;
}

/** Runs `fn` with the client's local date as "today". */
export function withClientDay<T>(value: string | null | undefined, fn: () => T): T {
  const day = acceptClientDay(value);
  return day ? clientDay.run(day, fn) : fn();
}

/** True for a real calendar date, not just something shaped like one ("2026-02-31"). */
export function isValidIsoDate(iso: string): boolean {
  return ISO_DATE.test(iso) && isoOf(toDate(iso)) === iso;
}
