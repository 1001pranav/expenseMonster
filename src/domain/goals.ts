import { parts, type YMD } from './dates';
import type { HoldingSummary } from './investments';
import type { Paise } from './money';
import { growSavings, inflate, monthsUntil, requiredMonthly, roundUpRupee } from './planning';
import { RETIREMENT_DEFAULTS, type RetirementInput } from './retirement';
import type { Goal, GoalKind, Holding } from './types';

/** Goals (docs/PLANNING_PLAN.md): what is being saved for, how much of it is there, and what it takes to get there. */

export interface GoalMeta {
  label: string;
  /** Ionicons name (checked by a test). */
  icon: string;
  /** Percent a year the price of this tends to rise: a starting point the user can change. */
  inflationPa: number;
  /** False: no date to hit (an emergency fund is built up and kept). */
  deadline: boolean;
  /** One line for the picker. */
  hint: string;
}

export const GOAL_KINDS: Record<GoalKind, GoalMeta> = {
  retirement: { label: 'Retirement', icon: 'sunny', inflationPa: RETIREMENT_DEFAULTS.inflationPa, deadline: true, hint: 'Money to live on once you stop earning' },
  emergency: { label: 'Emergency fund', icon: 'shield-checkmark', inflationPa: 0, deadline: false, hint: 'Months of spending, kept for a rainy day' },
  education: { label: 'Education', icon: 'school', inflationPa: 8, deadline: true, hint: 'Fees for a child, or for yourself' },
  home: { label: 'Home', icon: 'home', inflationPa: 6, deadline: true, hint: 'A down payment, or a renovation' },
  vehicle: { label: 'Vehicle', icon: 'car', inflationPa: 5, deadline: true, hint: 'A car or bike, without a loan' },
  wedding: { label: 'Wedding', icon: 'heart', inflationPa: 7, deadline: true, hint: 'A wedding in the family' },
  travel: { label: 'Travel', icon: 'airplane', inflationPa: 6, deadline: true, hint: 'A trip worth saving for' },
  custom: { label: 'Something else', icon: 'flag', inflationPa: 6, deadline: true, hint: 'Anything with a cost and a date' },
};

/** The kinds offered when adding a goal. Retirement has its own screen. */
export const ADDABLE_KINDS: GoalKind[] = ['emergency', 'education', 'home', 'vehicle', 'wedding', 'travel', 'custom'];

/** A kind from a newer app version shows as "something else" rather than failing. */
export const goalMeta = (kind: string): GoalMeta => GOAL_KINDS[kind as GoalKind] ?? GOAL_KINDS.custom;

/**
 * The return to assume by default, by how soon the money is needed. Money needed within a few years
 * shouldn't be counted on to earn what shares do over decades: a bad year near the date can't be waited out.
 */
export function suggestedReturn(years: number): number {
  if (years < 3) return 6;
  if (years < 7) return 7.5;
  return 9;
}

// ── what a goal has ─────────────────────────────────────────────────────────

export interface GoalWorth {
  /** Typed in on the goal. */
  typed: Paise;
  /** Investments counting towards it, at their current value (or at cost where no price is set). */
  fromHoldings: Paise;
  worth: Paise;
  holdings: number;
  /** Holdings counted at what was paid because they have no price: their gains are not in `worth`. */
  atCost: number;
  /** Holdings with a purchase saved without its amount: `worth` is short by that much. */
  incomplete: number;
}

/** One investment's part in a goal: the whole holding's summary and the percent of it that counts. */
export interface Counted {
  summary: HoldingSummary;
  percent: number;
}

/** What investments are worth towards a goal, each by the percent of it that counts; separate from goalWorth so a form can value a draft. */
export function holdingsWorth(counted: Counted[]): Pick<GoalWorth, 'fromHoldings' | 'holdings' | 'atCost' | 'incomplete'> {
  let fromHoldings = 0;
  let atCost = 0;
  let incomplete = 0;
  for (const { summary: s, percent } of counted) {
    const whole = s.value ?? s.invested;
    fromHoldings += Math.round((whole * percent) / 100);
    if (s.value === null) atCost++;
    if (!s.costComplete) incomplete++;
  }
  return { fromHoldings, holdings: counted.length, atCost, incomplete };
}

/** Holdings that can count towards a goal: still held, not closed, not deleted. */
export const countable = (s: HoldingSummary) => !s.soldOut && !s.holding.closed && !s.holding.deletedAt;

/** The investments (and percents) counting towards a goal from a percent-per-holding map, as a form holds it before saving. */
export function countedFrom(summaries: HoldingSummary[], shares: Record<string, number>): Counted[] {
  return summaries.filter(countable).flatMap((summary) => {
    const percent = shares[summary.holding.id] ?? 0;
    return percent > 0 ? [{ summary, percent }] : [];
  });
}

/** What a goal already has, as that map: holding id → percent, for the holdings still countable. */
export function sharesFor(goalId: string, summaries: HoldingSummary[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of summaries) if (countable(s)) if (shareOf(s.holding, goalId) > 0) out[s.holding.id] = shareOf(s.holding, goalId);
  return out;
}

/** The investments counting towards a goal, each with the percent of it that does. */
export function countedForGoal(goalId: string, summaries: HoldingSummary[]): Counted[] {
  return summaries.filter(countable).flatMap((summary) => {
    const percent = shareOf(summary.holding, goalId);
    return percent > 0 ? [{ summary, percent }] : [];
  });
}

export function goalWorth(goal: Pick<Goal, 'id' | 'savedSoFar'>, summaries: HoldingSummary[]): GoalWorth {
  const h = holdingsWorth(countedForGoal(goal.id, summaries));
  return { typed: goal.savedSoFar, ...h, worth: goal.savedSoFar + h.fromHoldings };
}

// ── splitting a holding across goals ─────────────────────────────────────────

/** goalId → the whole percent (1–100) of a holding that counts towards that goal. */
export type Shares = Record<string, number>;

/** Parse stored shares; null when it isn't a shares object at all. Bad entries are dropped. */
function parseShares(json: string): Shares | null {
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out: Shares = {};
  for (const [g, p] of Object.entries(v)) if (g && Number.isInteger(p) && (p as number) >= 1 && (p as number) <= 100) out[g] = p as number;
  return out;
}

/**
 * How a holding is split across goals. `goalShares` when it has one; otherwise the whole holding
 * counts towards `goalId` (rows from before shares existed); otherwise nothing. Two phones can each
 * give a holding a share and together pass 100%: then every share is scaled down to fit, never counted twice.
 */
export function sharesOf(h: Pick<Holding, 'goalId' | 'goalShares'>): Shares {
  const parsed = h.goalShares === null ? null : parseShares(h.goalShares);
  if (!parsed) return h.goalId ? { [h.goalId]: 100 } : {};
  const total = Object.values(parsed).reduce((a, p) => a + p, 0);
  if (total <= 100) return parsed;
  const scaled: Shares = {};
  for (const [g, p] of Object.entries(parsed)) {
    const v = Math.floor((p * 100) / total);
    if (v > 0) scaled[g] = v;
  }
  return scaled;
}

export const shareOf = (h: Pick<Holding, 'goalId' | 'goalShares'>, goalId: string): number => sharesOf(h)[goalId] ?? 0;

/**
 * The holding fields that store these shares. `goalId` mirrors the case of one goal holding all of it,
 * so a phone on the version before shares still sees that link. Keys are sorted so the same split is always
 * the same text (otherwise two phones saving the same split would look like a conflict).
 */
export function withShares(shares: Shares): Pick<Holding, 'goalId' | 'goalShares'> {
  const entries = Object.entries(shares)
    .filter(([g, p]) => g && Number.isInteger(p) && p > 0)
    .map(([g, p]): [string, number] => [g, Math.min(100, p)])
    .sort(([a], [b]) => (a < b ? -1 : 1));
  if (!entries.length) return { goalId: null, goalShares: null };
  return { goalId: entries.length === 1 && entries[0][1] === 100 ? entries[0][0] : null, goalShares: JSON.stringify(Object.fromEntries(entries)) };
}

export const sameShares = (a: Shares, b: Shares): boolean => withShares(a).goalShares === withShares(b).goalShares;

/**
 * Give `goalId` `percent` of a holding. This goal wins: the other goals' shares shrink to fit what is left
 * (all the way to nothing at 100%), in proportion. Goals that no longer exist are dropped.
 */
export function applyShare(current: Shares, goalId: string, percent: number, live: ReadonlySet<string>): Shares {
  const mine = Math.min(100, Math.max(0, Math.round(percent)));
  const others = Object.entries(current).filter(([g, p]) => g !== goalId && live.has(g) && p > 0);
  const total = others.reduce((a, [, p]) => a + p, 0);
  const room = 100 - mine;
  const next: Shares = {};
  for (const [g, p] of others) {
    const v = total <= room ? p : Math.floor((p * room) / total);
    if (v > 0) next[g] = v;
  }
  if (mine > 0) next[goalId] = mine;
  return next;
}

// ── what it takes ───────────────────────────────────────────────────────────

export type GoalStatus =
  /** No deadline, and the amount is there. */
  | 'reached'
  /** No deadline: building it up. */
  | 'open'
  /** What is saved already grows to the target by the date, with nothing more. */
  | 'funded'
  /** The planned monthly saving gets there. */
  | 'ontrack'
  /** A monthly saving is planned, but not enough. */
  | 'behind'
  /** No monthly saving planned yet, and one is needed. */
  | 'unplanned'
  /** The date has passed and it isn't there. */
  | 'late';

export interface GoalPlan {
  status: GoalStatus;
  /** What it costs today. */
  target: Paise;
  /** What it will cost on the day, after inflation. */
  futureTarget: Paise;
  /** Whole months to the date; null when there is none. */
  months: number | null;
  worth: Paise;
  /** How much of today's cost is there, 0 to 1. */
  progress: number;
  /** The rates used, after defaults. */
  inflationPa: number;
  returnPa: number;
  stepUpPa: number;
  /** The first-year monthly saving that gets there (rounded up to a rupee); 0 if nothing is needed; null if the date has passed. */
  requiredMonthly: Paise | null;
  /** What `worth` and the planned saving become by the date; null with no date. */
  projected: Paise | null;
  /** Monthly saving needed on top of the plan. */
  extraNeeded: Paise;
}

/** The plan for a goal, or null for one that has no cost to plan against (retirement has its own planner). */
/** The parts of a goal the plan reads: a form can plan a draft that isn't saved yet. */
export type GoalInputs = Pick<Goal, 'kind' | 'targetAmount' | 'targetDate' | 'inflationPa' | 'returnPa' | 'stepUpPa' | 'monthlySaving'>;

export function planGoal(goal: GoalInputs, worth: Paise, today: YMD): GoalPlan | null {
  const target = goal.targetAmount;
  if (!target || target <= 0) return null;
  const meta = goalMeta(goal.kind);
  const months = goal.targetDate ? monthsUntil(today, goal.targetDate) : null;
  const left = Math.max(0, months ?? 0);
  const inflationPa = goal.inflationPa ?? meta.inflationPa;
  const returnPa = goal.returnPa ?? suggestedReturn(left / 12);
  const stepUpPa = goal.stepUpPa ?? 0;
  const futureTarget = Math.round(inflate(target, inflationPa, left / 12));
  const progress = Math.min(1, Math.max(0, worth / target));
  const common = { target, futureTarget, months, worth, progress, inflationPa, returnPa, stepUpPa };

  if (months === null) {
    return { ...common, status: worth >= target ? 'reached' : 'open', requiredMonthly: null, projected: null, extraNeeded: 0 };
  }
  const saving = { start: worth, stepUpPa, ratePa: returnPa, months: left };
  const required = requiredMonthly({ ...saving, target: futureTarget });
  const planned = goal.monthlySaving ?? 0;
  const projected = Math.round(growSavings({ ...saving, monthly: planned }));
  const need = required === null ? null : roundUpRupee(required);
  const status: GoalStatus = need === 0 ? 'funded' : need === null ? 'late' : planned <= 0 ? 'unplanned' : projected >= futureTarget - 1 ? 'ontrack' : 'behind';
  return { ...common, status, requiredMonthly: need, projected, extraNeeded: need === null ? 0 : Math.max(0, need - planned) };
}

export const GOAL_STATUS: Record<GoalStatus, { label: string; tone: 'good' | 'warn' | 'expense' | 'muted' }> = {
  reached: { label: 'Reached', tone: 'good' },
  funded: { label: 'Funded', tone: 'good' },
  ontrack: { label: 'On track', tone: 'good' },
  behind: { label: 'Behind', tone: 'warn' },
  unplanned: { label: 'Needs a plan', tone: 'muted' },
  late: { label: 'Overdue', tone: 'expense' },
  open: { label: 'Building', tone: 'muted' },
};

/** One plain sentence on where a goal stands: the same words on the list and in the form. `planned` is the monthly saving set on the goal. */
export function describeGoal(plan: GoalPlan, planned: Paise | null, money: (p: Paise) => string): string {
  const cost = `It will cost about ${money(plan.futureTarget)} by then.`;
  const need = plan.requiredMonthly ?? 0;
  switch (plan.status) {
    case 'reached':
      return `You have the ${money(plan.target)} you wanted.`;
    case 'open':
      return `${money(plan.worth)} of ${money(plan.target)} so far (${Math.round(plan.progress * 100)}%).`;
    case 'funded':
      return `What you have now should grow to the ${money(plan.futureTarget)} it will cost by then. Nothing more is needed.`;
    case 'unplanned':
      return `${cost} Saving ${money(need)} a month gets you there.`;
    case 'ontrack':
      return `${cost} ${money(planned ?? 0)} a month is enough.`;
    case 'behind':
      return `${cost} ${money(planned ?? 0)} a month is short: ${money(need)} would do it.`;
    case 'late':
      return `The date has passed and ${money(Math.max(0, plan.target - plan.worth))} is still missing.`;
  }
}

// ── retirement, as a goal ────────────────────────────────────────────────────

/** Age now from the stored birth year (asked for as an age, stored as a year so it never goes stale). */
export const ageOf = (birthYear: number, today: YMD): number => parts(today).y - birthYear;
export const birthYearFor = (age: number, today: YMD): number => parts(today).y - age;

/** A retirement goal as planner inputs; null until it has the few things that can't be guessed. */
export function retirementInputOf(goal: Goal, worth: Paise, today: YMD): RetirementInput | null {
  if (goal.kind !== 'retirement' || goal.birthYear === null || goal.retireAge === null || !goal.monthlyNeed) return null;
  return {
    currentAge: ageOf(goal.birthYear, today),
    retireAge: goal.retireAge,
    planToAge: goal.planToAge ?? RETIREMENT_DEFAULTS.planToAge,
    monthlyNeed: goal.monthlyNeed,
    pensionMonthly: goal.pensionMonthly ?? 0,
    inflationPa: goal.inflationPa ?? RETIREMENT_DEFAULTS.inflationPa,
    returnPrePa: goal.returnPa ?? RETIREMENT_DEFAULTS.returnPrePa,
    returnPostPa: goal.returnPostPa ?? RETIREMENT_DEFAULTS.returnPostPa,
    saved: worth,
    monthlySaving: goal.monthlySaving,
    stepUpPa: goal.stepUpPa ?? RETIREMENT_DEFAULTS.stepUpPa,
  };
}
