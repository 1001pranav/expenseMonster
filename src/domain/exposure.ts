import type { Paise } from './money';
import { countable, type Counted } from './goals';
import type { HoldingSummary } from './investments';
import type { Holding } from './types';

/**
 * What a set of investments is exposed to (docs/PLANNING_PLAN.md §10): how much is in shares, debt, gold,
 * and what a fall in shares would do to it. A fund counts by what it holds: an equity fund as shares, a
 * balanced fund as half, a debt or gold fund as neither. Worth is the current value where a price is set,
 * else what was paid, the same as everywhere else in the app.
 */

/** How far shares are tested against: Indian indices fell by more than a third in 2008 and again in early 2020. */
export const EQUITY_FALL = 0.35;

export type Bucket = 'shares' | 'debt' | 'gold' | 'other';
const NONE: Record<Bucket, number> = { shares: 0, debt: 0, gold: 0, other: 0 };

/** How a holding splits across shares, debt, gold and other; the parts add up to 1. */
export function bucketsOf(h: Pick<Holding, 'assetClass' | 'fundType'>): Record<Bucket, number> {
  switch (h.assetClass) {
    case 'equity':
      return { ...NONE, shares: 1 };
    case 'mf':
      if (h.fundType === 'debt') return { ...NONE, debt: 1 };
      if (h.fundType === 'gold') return { ...NONE, gold: 1 };
      if (h.fundType === 'hybrid') return { ...NONE, shares: 0.5, debt: 0.5 };
      // Equity, international, or not said: counted as shares, the cautious reading.
      return { ...NONE, shares: 1 };
    case 'gold':
    case 'silver':
      return { ...NONE, gold: 1 };
    case 'bond':
    case 'fixed':
      return { ...NONE, debt: 1 };
    default:
      return { ...NONE, other: 1 };
  }
}

/** The part of a holding that moves with shares, 0 to 1. */
export const equityWeight = (h: Pick<Holding, 'assetClass' | 'fundType'>): number => bucketsOf(h).shares;

export const worthOf = (s: HoldingSummary): Paise => s.value ?? s.invested;

export interface Exposure {
  total: Paise;
  byBucket: Record<Bucket, Paise>;
  /** Funds with no type set, counted as shares: the answer depends on it. */
  unsetFunds: number;
  holdings: number;
}

export function exposure(summaries: HoldingSummary[]): Exposure {
  const out: Exposure = { total: 0, byBucket: { ...NONE }, unsetFunds: 0, holdings: 0 };
  for (const s of summaries.filter(countable)) {
    const worth = worthOf(s);
    if (worth <= 0) continue;
    out.holdings++;
    out.total += worth;
    if (s.holding.assetClass === 'mf' && s.holding.fundType === null) out.unsetFunds++;
    const b = bucketsOf(s.holding);
    for (const k of Object.keys(b) as Bucket[]) out.byBucket[k] += worth * b[k];
  }
  for (const k of Object.keys(out.byBucket) as Bucket[]) out.byBucket[k] = Math.round(out.byBucket[k]);
  return out;
}

/** The same holdings after shares fall by `drop`: each loses that share of its part in shares. */
export function shocked(summaries: HoldingSummary[], drop: number = EQUITY_FALL): HoldingSummary[] {
  return summaries.map((s) => {
    const keep = 1 - drop * equityWeight(s.holding);
    return keep === 1 ? s : { ...s, invested: Math.round(s.invested * keep), value: s.value === null ? null : Math.round(s.value * keep) };
  });
}

/**
 * The part of what counts towards a goal that is in shares (0 to 1), by value; null when nothing counts.
 * `counted` is what goalWorth uses: each holding with the percent of it that counts.
 */
export function equityShare(counted: Counted[]): { share: number; amount: Paise } | null {
  let total = 0;
  let shares = 0;
  for (const { summary, percent } of counted) {
    const part = (worthOf(summary) * percent) / 100;
    total += part;
    shares += part * equityWeight(summary.holding);
  }
  return total > 0 ? { share: shares / total, amount: Math.round(total) } : null;
}
