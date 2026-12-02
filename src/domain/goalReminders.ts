import { addDays, clampedDate, isoToYMD, parts, type YMD } from './dates';
import type { Reminder } from './dues';
import { describeGoal, goalWorth, planGoal, retirementInputOf } from './goals';
import type { HoldingSummary } from './investments';
import { formatINR, type FormatOptions, type Paise } from './money';
import { monthsUntil } from './planning';
import { planRetirement } from './retirement';
import type { Goal } from './types';

/**
 * Reminders for goals (docs/PLANNING_PLAN.md §7). Opt-in, one goal at a time: only a goal with a
 * `remindDay` is ever mentioned. A reminder is a prompt to act, so a goal that needs nothing (already
 * funded, reached, or on track with nothing planned) gets none. Same shape as the dues reminders so
 * services/notifications.ts schedules both the same way.
 */

export const GOAL_REMINDER_HOUR = 9;
/** How far ahead they are scheduled, like the dues. */
const HORIZON_DAYS = 60;
/** Days before a goal's date to say "this is coming and you're short". */
const HEADS_UP_DAYS = [90, 30];
const MAX = 30;

type Money = (paise: Paise, opts?: FormatOptions) => string;

/** The dates in the next `horizon` days that fall on `day` of a month (short months use their last day), skipping 9 am today once it has passed. */
export function remindDates(day: number, today: YMD, nowHour: number, horizon = HORIZON_DAYS): YMD[] {
  const start = parts(today);
  const last = addDays(today, horizon);
  const out: YMD[] = [];
  for (let i = 0; i <= Math.ceil(horizon / 28) + 1; i++) {
    const total = start.y * 12 + (start.m - 1) + i;
    const date = clampedDate(Math.floor(total / 12), (total % 12) + 1, day);
    if (date < today || date > last || (date === today && nowHour >= GOAL_REMINDER_HOUR)) continue;
    out.push(date);
  }
  return out;
}

const name = (g: Goal) => g.name.replace(/\s+/g, ' ').trim().slice(0, 40) || 'your goal';

export interface GoalReminderInput {
  goals: Goal[];
  summaries: HoldingSummary[];
  today: YMD;
  nowHour: number;
  money?: Money;
}

/** What to say for one goal, or null when it needs nothing now. */
function message(g: Goal, input: GoalReminderInput, money: Money): { title: string; body: string; href: string } | null {
  const w = goalWorth(g, input.summaries).worth;

  if (g.kind === 'retirement') {
    const i = retirementInputOf(g, w, input.today);
    const p = i ? planRetirement(i) : null;
    if (!i || !p) return null;
    const amount = g.monthlySaving && g.monthlySaving > 0 ? g.monthlySaving : p.onTrack ? 0 : (p.requiredMonthly ?? 0);
    if (amount <= 0) return null;
    // A plan sits on guesses about prices and returns: say when it hasn't been looked at for a year.
    const old = monthsUntil(isoToYMD(g.updatedAt), input.today) >= 12 ? ' Your plan is over a year old: worth a review.' : '';
    const status = p.onTrack ? 'On track.' : `Still short by ${money(p.gap, { compact: true })}.`;
    return { title: `Put aside ${money(amount)} for retirement`, body: `${status}${old}`, href: `/retirement?id=${g.id}` };
  }

  const plan = planGoal(g, w, input.today);
  if (!plan) return null;
  const href = `/goals/${g.id}`;
  const body = describeGoal(plan, g.monthlySaving, money);
  switch (plan.status) {
    case 'funded':
    case 'reached':
      return null;
    case 'open':
      return { title: `Top up ${name(g)}`, body, href };
    case 'late':
      return { title: `Check on ${name(g)}`, body, href };
    default: {
      const amount = g.monthlySaving && g.monthlySaving > 0 ? g.monthlySaving : (plan.requiredMonthly ?? 0);
      return amount > 0 ? { title: `Put aside ${money(amount)} for ${name(g)}`, body, href } : null;
    }
  }
}

/** Every goal reminder due in the next 60 days, soonest first. */
export function computeGoalReminders(input: GoalReminderInput): Reminder[] {
  const money = input.money ?? formatINR;
  const out: Reminder[] = [];
  for (const g of input.goals) {
    if (g.deletedAt || g.closed || !g.remindDay || g.remindDay < 1 || g.remindDay > 31) continue;
    const m = message(g, input, money);
    if (!m) continue;
    for (const date of remindDates(g.remindDay, input.today, input.nowHour)) {
      out.push({ id: `goal:${g.id}:${date}`, title: m.title, body: m.body, date, hour: GOAL_REMINDER_HOUR, href: m.href, dueKey: `goal:${g.id}` });
    }

    // A dated goal that is short: also say so as the date gets close.
    const plan = g.kind === 'retirement' ? null : planGoal(g, goalWorth(g, input.summaries).worth, input.today);
    if (!plan || !g.targetDate || (plan.status !== 'behind' && plan.status !== 'unplanned')) continue;
    for (const days of HEADS_UP_DAYS) {
      const date = addDays(g.targetDate, -days);
      if (date < input.today || date > addDays(input.today, HORIZON_DAYS) || (date === input.today && input.nowHour >= GOAL_REMINDER_HOUR)) continue;
      out.push({ id: `goal:${g.id}:ahead:${days}`, title: `${name(g)}: ${days === 90 ? 'about 3 months' : '1 month'} to go`, body: m.body, date, hour: GOAL_REMINDER_HOUR, href: m.href, dueKey: `goal:${g.id}` });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).slice(0, MAX);
}
