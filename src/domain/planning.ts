import { parts, type YMD } from './dates';
import type { Paise } from './money';

/**
 * The arithmetic behind goals and retirement (docs/PLANNING_PLAN.md §3). Rates are percent a year as
 * people say them ("6" for 6%). Amounts are paise held as floats *inside* a projection and rounded once,
 * by the caller, at the end: a projection is an estimate, and rounding every month would add error.
 */

/** The monthly rate that compounds to `ratePa` over a year (yearly compounding, as Indian products quote it). */
export const monthlyRate = (ratePa: number): number => Math.pow(1 + ratePa / 100, 1 / 12) - 1;

/** What `amount` becomes after `years` of `ratePa` inflation: today's price in future rupees. */
export const inflate = (amount: number, ratePa: number, years: number): number => amount * Math.pow(1 + ratePa / 100, years);

/** The reverse: what a future amount is worth in today's rupees. */
export const deflate = (amount: number, ratePa: number, years: number): number => amount / Math.pow(1 + ratePa / 100, years);

/**
 * Whole months from `from` to `to` (a part month is not counted); negative when `to` has passed.
 * 2026-12-01 → 2027-12-01 is 12; → 2027-11-30 is 11.
 */
export function monthsUntil(from: YMD, to: YMD): number {
  const a = parts(from);
  const b = parts(to);
  return (b.y - a.y) * 12 + (b.m - a.m) - (b.d < a.d ? 1 : 0);
}

/**
 * Round a monthly figure up to a whole rupee, so saving it really does reach the target. The `|| 0`
 * turns the -0 that ceil gives for tiny values into 0: -0 would fail equality checks and serialise oddly.
 */
export const roundUpRupee = (paise: number): Paise => Math.ceil(paise / 100 - 1e-9) * 100 || 0;

export interface Saving {
  /** What is already set aside. */
  start: number;
  /** Put aside each month (at month end), in the first year. */
  monthly: number;
  /** The monthly saving rises by this much every 12 months (percent). Default 0. */
  stepUpPa?: number;
  ratePa: number;
  months: number;
}

/** What `start` plus `monthly` savings grow to after `months`, month by month. */
export function growSavings({ start, monthly, stepUpPa = 0, ratePa, months }: Saving): number {
  const j = monthlyRate(ratePa);
  const step = 1 + stepUpPa / 100;
  let balance = start;
  let saving = monthly;
  for (let m = 0; m < months; m++) {
    if (m > 0 && m % 12 === 0) saving *= step;
    balance = balance * (1 + j) + saving;
  }
  return balance;
}

/**
 * The first-year monthly saving that grows `start` to `target`. The balance is linear in that saving
 * (same step-up, same rate), so this is exact: what's missing divided by what ₹1 a month would grow to.
 * 0 when `start` alone gets there; null when the time has run out (months ≤ 0) and it doesn't.
 */
export function requiredMonthly({ target, ...saving }: Omit<Saving, 'monthly'> & { target: number }): number | null {
  const alone = growSavings({ ...saving, monthly: 0 });
  if (alone >= target) return 0;
  if (saving.months <= 0) return null;
  const perRupee = growSavings({ ...saving, start: 0, monthly: 1 });
  return (target - alone) / perRupee;
}

// ── reading what the user typed ───────────────────────────────────────────────

/**
 * A percentage typed into a field: "6.5", "6,5" or "6.5%". Blank is null (use the default); anything
 * that isn't a number up to `max` is undefined, so a typo is flagged rather than turned into a figure.
 */
export function parsePercent(text: string, max = 100): number | null | undefined {
  const t = text.trim().replace(/%$/, '').trim().replace(',', '.');
  if (!t) return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return undefined;
  const v = Number(t);
  return v <= max ? v : undefined;
}

/** A whole number such as an age: blank is null, a decimal or a value outside [min, max] is undefined. */
export function parseWhole(text: string, min: number, max: number): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d{1,3}$/.test(t)) return undefined;
  const v = Number(t);
  return v >= min && v <= max ? v : undefined;
}
