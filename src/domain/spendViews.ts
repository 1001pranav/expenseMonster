import { spendInRange } from './budget';
import { shiftCycle, type Cycle } from './cycle';
import { addDays, diffDays, formatDay, isoToYMD, parts, type YMD } from './dates';
import type { Paise } from './money';
import { isLive } from './transactions';
import type { Transaction } from './types';

/**
 * The graphs on Home's Spending card (This week, This month, Categories). The week and the month
 * count spending the way the hero and the month card's "Spent" do (rangeTotals): expenses, less
 * refunds paid back to a card, so the graph agrees with the figures above it. Categories count
 * each expense, splits per category, as Insights and budgets do: a card refund belongs to no
 * category. Transfers and settlements never count.
 */
function spendOf(t: Transaction): Paise {
  if (t.type === 'expense') return t.amount;
  if (t.type === 'income' && t.method === 'card') return -t.amount;
  return 0;
}

/** The Monday of the week holding `day`. */
export function weekStart(day: YMD): YMD {
  const { y, m, d } = parts(day);
  return addDays(day, -((new Date(y, m - 1, d).getDay() + 6) % 7));
}

export interface WeekDay {
  date: YMD;
  /** Spent that day; null for days of this week still to come. */
  thisWeek: Paise | null;
  /** Spent on the same weekday last week. */
  lastWeek: Paise;
}

export interface WeekView {
  /** Monday to Sunday. */
  days: WeekDay[];
  /** Monday to today. */
  spent: Paise;
  /** The same weekdays last week (Monday to last week's today): the fair comparison. */
  sameDaysLastWeek: Paise;
  /** All of last week, Monday to Sunday. */
  lastWeekTotal: Paise;
}

/** This week's spending day by day, beside last week's. */
export function weekByDay(txns: readonly Transaction[], today: YMD): WeekView {
  const monday = weekStart(today);
  const from = addDays(monday, -7);
  const to = addDays(monday, 6);
  const byDay = new Map<YMD, Paise>();
  for (const t of txns) {
    if (!isLive(t)) continue;
    const amount = spendOf(t);
    if (!amount) continue;
    const d = isoToYMD(t.occurredAt);
    if (d < from || d > to) continue;
    byDay.set(d, (byDay.get(d) ?? 0) + amount);
  }
  const days = Array.from({ length: 7 }, (_, i): WeekDay => {
    const date = addDays(monday, i);
    return { date, thisWeek: date > today ? null : (byDay.get(date) ?? 0), lastWeek: byDay.get(addDays(date, -7)) ?? 0 };
  });
  const elapsed = diffDays(today, monday);
  return {
    days,
    spent: days.reduce((a, d) => a + (d.thisWeek ?? 0), 0),
    sameDaysLastWeek: days.slice(0, elapsed + 1).reduce((a, d) => a + d.lastWeek, 0),
    lastWeekTotal: days.reduce((a, d) => a + d.lastWeek, 0),
  };
}

/**
 * The stretch of the previous budget period that matches how far into this one `today` is: the
 * fair comparison for a period in progress (1–8 Nov against 1–8 Dec; 31 Mar against all of Feb).
 */
export function samePointLastPeriod(cycle: Cycle, today: YMD, payday: number): { from: YMD; to: YMD } {
  const prev = shiftCycle(cycle.start, payday, -1);
  const reach = addDays(prev.start, Math.max(0, diffDays(today, cycle.start)));
  return { from: prev.start, to: reach < prev.end ? reach : prev.end };
}

export interface MonthPace {
  /** This period added up day by day: index 0 is its first day, the last is today. */
  now: Paise[];
  /** Every day of the previous period, added up the same way; empty when nothing was logged in it. */
  before: Paise[];
  /** Spent from the period's first day to today. */
  spent: Paise;
  /** Spent by the same point of the previous period (samePointLastPeriod); null when nothing was logged in it. */
  sameDayBefore: Paise | null;
}

/**
 * How fast this period's money is going: spending added up day by day, beside the previous period.
 * Day i of one lines up with day i of the other (the 9th with the 9th), as "by this day" compares.
 * Entries dated after today wait for their day.
 */
export function monthPace(txns: readonly Transaction[], cycle: Cycle, today: YMD, payday: number): MonthPace {
  const prev = shiftCycle(cycle.start, payday, -1);
  const last = today < cycle.end ? today : cycle.end;
  const byDay = new Map<YMD, Paise>();
  let logged = false;
  for (const t of txns) {
    if (!isLive(t)) continue;
    const amount = spendOf(t);
    if (!amount) continue;
    const d = isoToYMD(t.occurredAt);
    if (d < prev.start || d > last) continue;
    if (d <= prev.end) logged = true;
    byDay.set(d, (byDay.get(d) ?? 0) + amount);
  }
  const addUp = (from: YMD, count: number) => {
    let total = 0;
    return Array.from({ length: count }, (_, i) => (total += byDay.get(addDays(from, i)) ?? 0));
  };
  const elapsed = Math.max(0, diffDays(last, cycle.start));
  const now = addUp(cycle.start, elapsed + 1);
  const before = logged ? addUp(prev.start, prev.days) : [];
  return { now, before, spent: now[elapsed], sameDayBefore: logged ? before[Math.min(elapsed, before.length - 1)] : null };
}

export interface CategorySpend {
  categoryId: string;
  spent: Paise;
  /** Spent in this category by the same point of the previous period. */
  before: Paise;
}

/**
 * Spending per category this period, biggest first, each with what it was by the same point last
 * period. Split entries count towards each of their categories (as in Insights and budgets).
 */
export function categorySpend(txns: Transaction[], cycle: Cycle, today: YMD, payday: number): CategorySpend[] {
  const now = spendInRange(txns, cycle.start, cycle.end);
  const { from, to } = samePointLastPeriod(cycle, today, payday);
  const then = spendInRange(txns, from, to);
  return [...now.entries()]
    .filter(([, spent]) => spent > 0)
    .map(([categoryId, spent]) => ({ categoryId, spent, before: then.get(categoryId) ?? 0 }))
    .sort((a, b) => b.spent - a.spent);
}

// ── The line under each graph's figure ─────────────────────────────────────
// The figure says how much; the line says over what stretch and how that compares, in words, so the
// point doesn't need the chart. `month` and `prevMonth` are month names for calendar months, null
// for a payday period ("this period", "last period").

type Fmt = (amount: Paise) => string;

/** A difference too small to call more or less (2%). */
const level = (now: Paise, then: Paise) => Math.abs(now - then) < then * 0.02;

const byThisDay = (prevMonth: string | null) => (prevMonth ? `by this day in ${prevMonth}` : 'by this point last period');

/** "₹1,160 less than by this day in November", or "about where it was …" within 2%. */
function against(now: Paise, then: Paise, when: string, fmt: Fmt): string {
  if (level(now, then)) return `about where it was ${when}`;
  return `${fmt(Math.abs(now - then))} ${now > then ? 'more' : 'less'} than ${when}`;
}

/** "since Monday · ₹660 less than the same days last week". `dayIndex`: 0 Monday … 6 Sunday. */
export function weekCaption(w: Pick<WeekView, 'spent' | 'sameDaysLastWeek'>, dayIndex: number, fmt: Fmt): string {
  const spent = Math.max(0, w.spent);
  const before = Math.max(0, w.sameDaysLastWeek);
  const span = dayIndex === 0 ? 'today' : dayIndex === 6 ? 'this week' : 'since Monday';
  const then = dayIndex === 0 ? 'last Monday' : dayIndex === 6 ? 'last week' : 'the same days last week';
  if (!before) return `${span} · nothing logged ${dayIndex === 0 || dayIndex === 6 ? then : `on ${then}`}`;
  if (level(spent, before)) return `${span} · close to ${then}`;
  return `${span} · ${fmt(Math.abs(spent - before))} ${spent > before ? 'more' : 'less'} than ${then}`;
}

/** "by 9 Dec · ₹1,160 less than by this day in November". */
export function monthCaption(p: Pick<MonthPace, 'spent' | 'sameDayBefore'>, today: YMD, prevMonth: string | null, fmt: Fmt): string {
  const lead = `by ${formatDay(today)}`;
  if (p.sameDayBefore === null) return lead;
  const before = Math.max(0, p.sameDayBefore);
  if (!before) return `${lead} · nothing logged ${byThisDay(prevMonth)}`;
  return `${lead} · ${against(Math.max(0, p.spent), before, byThisDay(prevMonth), fmt)}`;
}

/** "Food & dining, 30% of the total · ₹560 more than by this day in November". */
export function categoryCaption(top: { label: string; spent: Paise; before: Paise } | undefined, total: Paise, month: string | null, prevMonth: string | null, fmt: Fmt): string {
  if (!top || total <= 0) return month ? `Nothing spent in ${month} yet` : 'Nothing spent this period yet';
  const lead = `${top.label}, ${Math.round((top.spent / total) * 100)}% of the total`;
  if (!top.before) return lead;
  return `${lead} · ${against(top.spent, top.before, byThisDay(prevMonth), fmt)}`;
}
