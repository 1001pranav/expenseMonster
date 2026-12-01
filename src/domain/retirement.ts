import type { FormatOptions, Paise } from './money';
import { deflate, growSavings, inflate, monthlyRate, requiredMonthly, roundUpRupee } from './planning';

/**
 * Retirement planner (docs/PLANNING_PLAN.md §2–3). No rule of thumb: the corpus is the money that pays
 * for every month of retirement, spending rising with inflation while what is left keeps earning.
 * Every output is an estimate under the inputs the user can see and change.
 */

export interface RetirementInput {
  currentAge: number;
  retireAge: number;
  /** The age the money must last to. */
  planToAge: number;
  /** Spending wanted each month in retirement, in today's rupees. */
  monthlyNeed: Paise;
  /** Pension or rent expected each month, today's rupees; assumed to keep pace with inflation. */
  pensionMonthly: Paise;
  inflationPa: number;
  /** Return while saving. */
  returnPrePa: number;
  /** Return once retired (lower: the money is moved towards safety). */
  returnPostPa: number;
  /** Already set aside for retirement. */
  saved: Paise;
  /** What is planned to go in each month now; null = nothing planned. */
  monthlySaving: Paise | null;
  /** The monthly saving rises by this much every year (percent). */
  stepUpPa: number;
}

export const RETIREMENT_DEFAULTS = {
  planToAge: 90,
  inflationPa: 6,
  returnPrePa: 9,
  returnPostPa: 7,
  stepUpPa: 0,
} as const;

/** The ages the "by retirement age" table offers, besides the chosen one. */
export const RETIREMENT_AGES = [45, 50, 55, 58, 60, 62, 65, 70];

/** Why these inputs can't be planned, in words for the screen; null when they can. */
export function checkRetirement(i: RetirementInput): string | null {
  const whole = (n: number) => Number.isInteger(n);
  if (!whole(i.currentAge) || i.currentAge < 18 || i.currentAge > 90) return 'Enter your age now, between 18 and 90.';
  if (!whole(i.retireAge) || i.retireAge < i.currentAge) return 'The retirement age can’t be before your age now.';
  if (!whole(i.planToAge) || i.planToAge <= i.retireAge) return 'Plan to an age after the retirement age.';
  if (i.planToAge > 110) return 'Plan to an age of 110 or less.';
  if (!(i.monthlyNeed > 0)) return 'Enter what you expect to spend each month in retirement.';
  if (i.inflationPa < 0 || i.inflationPa > 20) return 'Inflation should be between 0% and 20%.';
  if (i.returnPrePa < 0 || i.returnPrePa > 30 || i.returnPostPa < 0 || i.returnPostPa > 30) return 'Returns should be between 0% and 30%.';
  if (i.stepUpPa < 0 || i.stepUpPa > 30) return 'The yearly increase should be between 0% and 30%.';
  return null;
}

export interface RetirementPlan {
  yearsToRetire: number;
  /** How many years the money must last. */
  yearsInRetirement: number;
  /** The first month's spending after retiring, in the rupees of that day (the pension already taken off). */
  firstMonthSpend: Paise;
  /** The money needed on the day of retirement. */
  corpus: Paise;
  /** The same, in today's rupees: what it would buy now. */
  corpusToday: Paise;
  /** First year's spending as a share of the corpus (0.04 = 4%); null when no corpus is needed. */
  withdrawalRate: number | null;
  /** What the savings so far grow to if nothing more is added. */
  savedGrown: Paise;
  /** What savings so far plus the planned monthly saving grow to. */
  projected: Paise;
  /** `projected` in today's rupees. */
  projectedToday: Paise;
  /** Short of the corpus by this much, at the plan so far. 0 when on track. */
  gap: Paise;
  onTrack: boolean;
  /** The monthly saving (first year, rounded up to a rupee) that reaches the corpus; 0 if already there, null if time has run out. */
  requiredMonthly: Paise | null;
  /** With `projected`, the age the money runs out; null when it lasts to the age planned for. */
  runsOutAtAge: number | null;
}

/** Money needed on the day of retirement to pay `first` in month 0 and then more each month, over `months`. */
function corpusFor(first: number, inflationPa: number, returnPostPa: number, months: number): number {
  if (first <= 0 || months <= 0) return 0;
  const d = (1 + monthlyRate(inflationPa)) / (1 + monthlyRate(returnPostPa));
  const sum = Math.abs(d - 1) < 1e-12 ? months : (1 - Math.pow(d, months)) / (1 - d);
  return first * sum;
}

/** The month (0-based) the money first can't pay that month's spending in full; null when it lasts. */
function runsOutMonth(corpus: number, first: number, inflationPa: number, returnPostPa: number, months: number): number | null {
  const ji = monthlyRate(inflationPa);
  const jr = monthlyRate(returnPostPa);
  let balance = corpus;
  let spend = first;
  for (let k = 0; k < months; k++) {
    // A paisa of slack: the corpus is exact, and float error must not read as running out.
    if (balance < spend - 1) return k;
    balance = (balance - spend) * (1 + jr);
    spend *= 1 + ji;
  }
  return null;
}

/** The plan for these inputs, or null when they can't be planned (see checkRetirement). */
export function planRetirement(i: RetirementInput): RetirementPlan | null {
  if (checkRetirement(i)) return null;
  const yearsToRetire = i.retireAge - i.currentAge;
  const yearsInRetirement = i.planToAge - i.retireAge;
  const months = yearsToRetire * 12;
  const retiredMonths = yearsInRetirement * 12;

  const firstMonthSpend = Math.round(inflate(Math.max(0, i.monthlyNeed - i.pensionMonthly), i.inflationPa, yearsToRetire));
  const corpus = Math.round(corpusFor(firstMonthSpend, i.inflationPa, i.returnPostPa, retiredMonths));
  const saving = { stepUpPa: i.stepUpPa, ratePa: i.returnPrePa, months };
  const savedGrown = Math.round(growSavings({ ...saving, start: i.saved, monthly: 0 }));
  const projected = Math.round(growSavings({ ...saving, start: i.saved, monthly: i.monthlySaving ?? 0 }));
  const required = requiredMonthly({ ...saving, target: corpus, start: i.saved });
  // Whole-rupee rounding can leave a paisa of float error; allow one.
  const onTrack = projected >= corpus - 1;
  const out = onTrack ? null : runsOutMonth(projected, firstMonthSpend, i.inflationPa, i.returnPostPa, retiredMonths);

  return {
    yearsToRetire,
    yearsInRetirement,
    firstMonthSpend,
    corpus,
    corpusToday: Math.round(deflate(corpus, i.inflationPa, yearsToRetire)),
    withdrawalRate: corpus > 0 ? (firstMonthSpend * 12) / corpus : null,
    savedGrown,
    projected,
    projectedToday: Math.round(deflate(projected, i.inflationPa, yearsToRetire)),
    gap: onTrack ? 0 : corpus - projected,
    onTrack,
    requiredMonthly: required === null ? null : roundUpRupee(required),
    runsOutAtAge: out === null ? null : i.retireAge + out / 12,
  };
}

export interface AgeRow {
  retireAge: number;
  corpus: Paise;
  corpusToday: Paise;
  requiredMonthly: Paise | null;
  chosen: boolean;
}

/**
 * "Retirement amount needed for age": the corpus, and the saving it takes, for each age in the list and
 * the chosen one. Ages before today, and ones leaving under 5 years of retirement, are left out.
 */
export function retirementByAge(i: RetirementInput, ages: number[] = RETIREMENT_AGES): AgeRow[] {
  const all = [...new Set([...ages, i.retireAge])].filter((a) => a >= i.currentAge && a <= i.planToAge - 5).sort((a, b) => a - b);
  const rows: AgeRow[] = [];
  for (const retireAge of all) {
    const p = planRetirement({ ...i, retireAge });
    if (p) rows.push({ retireAge, corpus: p.corpus, corpusToday: p.corpusToday, requiredMonthly: p.requiredMonthly, chosen: retireAge === i.retireAge });
  }
  return rows;
}

export interface Scenario {
  label: string;
  /** Percentage points added to both returns. */
  shift: number;
  plan: RetirementPlan;
}

/** The same plan with returns 2 points lower, as set, and 1 point higher: the range, not one number. */
export function retirementScenarios(i: RetirementInput): Scenario[] {
  const rows: [string, number][] = [
    ['Returns 2 points lower', -2],
    ['As you set them', 0],
    ['Returns 1 point higher', 1],
  ];
  const out: Scenario[] = [];
  for (const [label, shift] of rows) {
    const plan = planRetirement({ ...i, returnPrePa: i.returnPrePa + shift, returnPostPa: i.returnPostPa + shift });
    if (plan) out.push({ label, shift, plan });
  }
  return out;
}

/** The plan in two sentences, for places that mention it (a lesson, a summary). */
export function describeRetirement(i: RetirementInput, p: RetirementPlan, money: (paise: Paise, opts?: FormatOptions) => string): string {
  const c = { compact: true } as const;
  const head = `Your plan: retire at ${i.retireAge}, needing ${money(p.corpus, c)} by then (${money(p.corpusToday, c)} in today’s money).`;
  if (p.onTrack) return `${head} You are on track.`;
  const short = `You are short by ${money(p.gap, c)}`;
  return p.requiredMonthly === null ? `${head} ${short}.` : `${head} ${short}; saving ${money(p.requiredMonthly, c)} a month would close it.`;
}
