import { Temporal as Polyfill } from '@js-temporal/polyfill';
import type { ClockSettings, DayWindow } from './model';

const Temporal = (globalThis as { Temporal?: typeof Polyfill }).Temporal ?? Polyfill;

export function datePlus(date: string, days: number) {
  return Temporal.PlainDate.from(date).add({ days }).toString();
}

export function boundary(date: string, { zone, cutoff }: ClockSettings) {
  const local = Temporal.PlainDate.from(date).toPlainDateTime(Temporal.PlainTime.from(cutoff));
  const earlier = local.toZonedDateTime(zone, { disambiguation: 'earlier' });
  if (earlier.toPlainDateTime().equals(local)) return earlier.epochMilliseconds;
  // A spring-forward gap ends at the transition, even when the requested minute is skipped.
  return earlier.getTimeZoneTransition('next')?.epochMilliseconds ??
    local.toZonedDateTime(zone, { disambiguation: 'later' }).epochMilliseconds;
}

export function windowForDate(date: string, clock: ClockSettings): DayWindow {
  return { date, opensAt: boundary(date, clock), closesAt: boundary(datePlus(date, 1), clock) };
}

export function windowAt(now: number, clock: ClockSettings): DayWindow {
  const localDate = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(clock.zone).toPlainDate().toString();
  return windowForDate(now >= boundary(localDate, clock) ? localDate : datePlus(localDate, -1), clock);
}

export function nextWindow(previous: DayWindow, clock: ClockSettings): DayWindow {
  const candidate = windowAt(previous.closesAt, clock);
  const first = candidate.date <= previous.date ? windowForDate(datePlus(previous.date, 1), clock) : candidate;
  return { ...first, opensAt: Math.max(first.opensAt, previous.closesAt) };
}

export function advanceWindow(now: number, previous: DayWindow, clock: ClockSettings): DayWindow {
  const next = nextWindow(previous, clock);
  return now < next.closesAt ? next : windowAt(now, clock);
}

export function validZone(zone: string) {
  try { new Intl.DateTimeFormat('en', { timeZone: zone }).format(0); return true; }
  catch { return false; }
}
