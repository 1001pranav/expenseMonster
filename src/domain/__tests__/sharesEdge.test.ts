/**
 * Edge cases for the household's share of an entry (phase 0 of docs/GROUPS_AND_SPLITS_PLAN.md):
 * malformed records, rounding, entries that aren't spending, and every total that reads it.
 */
import { budgetUsage, spendByCategory } from '../budget';
import { cycleFor } from '../cycle';
import { categorySpend, memberSpend, weekByDay } from '../spendViews';
import {
  costOf,
  dailySpend,
  dayTotals,
  expenseParts,
  groupByDay,
  monthDailySpend,
  monthlySeries,
  monthTotals,
  parseShares,
  rangeTotals,
  type SharePart,
  type Shares,
} from '../transactions';
import type { Budget, Transaction } from '../types';
import { at, base, txn } from './fixtures';

const json = (v: unknown) => JSON.stringify(v);
const member = (who: string, amount: number): SharePart => ({ who, kind: 'member', amount });
const person = (who: string, amount: number): SharePart => ({ who, kind: 'person', amount });
const shared = (parts: SharePart[], mode: Shares['mode'] = 'exact') => json({ mode, parts });

describe('parseShares rejects what it cannot trust', () => {
  const ok = [member('me', 60), person('r', 40)];

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an empty string', ''],
    ['broken JSON', '{"parts": ['],
    ['JSON null', 'null'],
    ['a number', '42'],
    ['a string', '"parts"'],
    ['an array', json(ok)],
    ['no parts', json({ mode: 'equal' })],
    ['parts not a list', json({ parts: { a: 1 } })],
    ['no parts at all', json({ parts: [] })],
    ['a part that is null', json({ parts: [null, ...ok] })],
    ['a part with no one', json({ parts: [{ kind: 'member', amount: 100 }] })],
    ['a part with an empty name', json({ parts: [{ who: '', kind: 'member', amount: 100 }] })],
    ['a part with an unknown kind', json({ parts: [{ who: 'me', kind: 'friend', amount: 100 }] })],
    ['a part with no kind', json({ parts: [{ who: 'me', amount: 100 }] })],
    ['an amount as text', json({ parts: [{ who: 'me', kind: 'member', amount: '100' }] })],
    ['a fraction of a paisa', json({ parts: [member('me', 99.5), person('r', 0.5)] })],
    ['a negative part', json({ parts: [member('me', 150), person('r', -50)] })],
    ['an infinite amount', '{"parts":[{"who":"me","kind":"member","amount":1e400}]}'],
  ])('%s', (_label, value) => {
    expect(parseShares(value as string | null | undefined, 100)).toBeNull();
  });

  it('parts that are a paisa off either way', () => {
    expect(parseShares(shared(ok), 99)).toBeNull();
    expect(parseShares(shared(ok), 101)).toBeNull();
    expect(parseShares(shared(ok), 100)).not.toBeNull();
  });

  it('a negative amount can never match parts that are all zero or more', () => {
    expect(parseShares(shared([member('me', 0)]), -100)).toBeNull();
  });
});

describe('parseShares keeps what it can', () => {
  it('a zero amount split into zero parts', () => {
    expect(parseShares(shared([member('me', 0), person('r', 0)]), 0)?.parts).toHaveLength(2);
  });

  it('the mode, and "exact" for a missing or unknown one', () => {
    expect(parseShares(shared([member('me', 1)], 'shares'), 1)?.mode).toBe('shares');
    expect(parseShares(json({ parts: [member('me', 1)] }), 1)?.mode).toBe('exact');
    expect(parseShares(json({ mode: 'thirds', parts: [member('me', 1)] }), 1)?.mode).toBe('exact');
  });

  it('weights and fields it does not read, untouched', () => {
    const parts = [{ ...member('me', 200), weight: 2 }, { ...person('r', 100), weight: 1, note: 'x' }];
    expect(parseShares(shared(parts, 'shares'), 300)?.parts).toEqual(parts);
  });

  it('the same person twice: both parts count (a form bug, not worth losing spending over)', () => {
    expect(costOf({ amount: 300, shares: shared([member('me', 100), member('me', 100), person('r', 100)]) })).toBe(200);
  });

  it('large amounts, exactly', () => {
    const crore = 1_00_00_000_00; // ₹1 crore in paise
    expect(costOf({ amount: crore * 3, shares: shared([member('me', crore), person('a', crore), person('b', crore)]) })).toBe(crore);
  });
});

describe('costOf', () => {
  it('is the whole amount without shares', () => {
    expect(costOf({ amount: 500 })).toBe(500);
    expect(costOf({ amount: 500, shares: null })).toBe(500);
    expect(costOf({ amount: 500, shares: '' })).toBe(500);
  });

  it('is the whole amount when every part is a household member', () => {
    expect(costOf({ amount: 500, shares: shared([member('me', 250), member('wife', 250)]) })).toBe(500);
  });

  it('is zero when every part is someone else (paid for a friend, or to be claimed back)', () => {
    expect(costOf({ amount: 500, shares: shared([person('r', 500)]) })).toBe(0);
    expect(costOf({ amount: 500, shares: shared([member('me', 0), person('r', 500)]) })).toBe(0);
  });

  it('falls back to the whole amount for anything untrustworthy: never less spending than paid', () => {
    expect(costOf({ amount: 500, shares: shared([member('me', 100), person('r', 300)]) })).toBe(500);
    expect(costOf({ amount: 500, shares: 'garbage' })).toBe(500);
  });
});

describe('expenseParts', () => {
  const threeWay = shared([member('me', 1_000_00), person('a', 1_000_00), person('b', 1_000_00)], 'equal');
  const entry = (over: Partial<Pick<Transaction, 'amount' | 'categoryId' | 'splits' | 'shares'>>) => ({ amount: 3_000_00, categoryId: 'food', splits: null, shares: null, ...over });

  it('one category, or "uncategorised" without one', () => {
    expect(expenseParts(entry({}))).toEqual([{ categoryId: 'food', amount: 3_000_00 }]);
    expect(expenseParts(entry({ categoryId: null }))).toEqual([{ categoryId: 'uncategorised', amount: 3_000_00 }]);
    expect(expenseParts(entry({ shares: threeWay }))).toEqual([{ categoryId: 'food', amount: 1_000_00 }]);
  });

  it('ignores category splits it cannot read, as budgets always did', () => {
    expect(expenseParts(entry({ splits: 'nope', shares: threeWay }))).toEqual([{ categoryId: 'food', amount: 1_000_00 }]);
    expect(expenseParts(entry({ splits: json([{ categoryId: 'x', amount: 1.5 }]) }))).toEqual([{ categoryId: 'food', amount: 3_000_00 }]);
  });

  it('a share of nothing: every category at zero, none dropped', () => {
    const splits = json([{ categoryId: 'food', amount: 2_000_00 }, { categoryId: 'drinks', amount: 1_000_00 }]);
    expect(expenseParts(entry({ splits, shares: shared([person('office', 3_000_00)]) }))).toEqual([
      { categoryId: 'food', amount: 0 },
      { categoryId: 'drinks', amount: 0 },
    ]);
  });

  it('a spare paisa goes to the largest remainder, and on a tie to the first', () => {
    // ₹1 as 33 + 33 + 34 paise, half the household's: 16.5, 16.5, 17 → the spare paisa to the first tied half.
    const splits = json([{ categoryId: 'a', amount: 33 }, { categoryId: 'b', amount: 33 }, { categoryId: 'c', amount: 34 }]);
    const half = shared([member('me', 50), person('r', 50)]);
    const out = expenseParts({ amount: 100, categoryId: null, splits, shares: half });
    expect(out.map((p) => p.amount)).toEqual([17, 16, 17]);
    expect(out.reduce((a, p) => a + p.amount, 0)).toBe(50);
  });

  it('the spare paisa goes to the largest remainder even when it is not first', () => {
    // 10 + 20 + 70 paise, 33 of 100 the household's: 3.3, 6.6, 23.1 → 3, 7, 23.
    const splits = json([{ categoryId: 'a', amount: 10 }, { categoryId: 'b', amount: 20 }, { categoryId: 'c', amount: 70 }]);
    const out = expenseParts({ amount: 100, categoryId: null, splits, shares: shared([member('me', 33), person('r', 67)]) });
    expect(out.map((p) => p.amount)).toEqual([3, 7, 23]);
  });

  it('category splits that cover only part of the amount scale by the same share', () => {
    // Splits cover ₹2,500 of ₹3,000; a third is the household's: ₹833.33 of them.
    const splits = json([{ categoryId: 'food', amount: 2_500_00 }]);
    expect(expenseParts(entry({ splits, shares: threeWay }))).toEqual([{ categoryId: 'food', amount: 833_33 }]);
  });

  it('a zero amount is returned as it is (no dividing by zero)', () => {
    expect(expenseParts({ amount: 0, categoryId: 'food', splits: null, shares: shared([member('me', 0)]) })).toEqual([{ categoryId: 'food', amount: 0 }]);
  });

  it('holds for any amount, splits and shares (500 random cases)', () => {
    let seed = 20261220;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let i = 0; i < 500; i++) {
      const amount = 1 + rand(10_00_000_00);
      // Category splits that add up to the amount.
      const cuts = Array.from({ length: rand(5) }, () => rand(amount + 1)).sort((a, b) => a - b);
      const edges = [0, ...cuts, amount];
      const splits = edges.slice(1).map((e, k) => ({ categoryId: `c${k}`, amount: e - edges[k] }));
      // Shares: a random household part, the rest a friend's.
      const mine = rand(amount + 1);
      const shares = shared([member('me', mine), person('r', amount - mine)]);
      const parts = expenseParts({ amount, categoryId: null, splits: json(splits), shares });
      expect(parts.reduce((a, p) => a + p.amount, 0)).toBe(mine);
      expect(parts.map((p) => p.categoryId)).toEqual(splits.map((s) => s.categoryId));
      parts.forEach((p, k) => {
        expect(Number.isInteger(p.amount)).toBe(true);
        expect(p.amount).toBeGreaterThanOrEqual(0);
        expect(p.amount).toBeLessThanOrEqual(splits[k].amount);
      });
    }
  });
});

describe('totals count the share only of live expenses', () => {
  const day = '2026-12-17';
  const dinner = shared([member('me', 1_000_00), person('r', 2_000_00)]);
  const live = txn({ amount: 3_000_00, shares: dinner, occurredAt: at(day), categoryId: 'food', memberId: 'me' });

  it('pending, rejected and deleted shared entries count nowhere', () => {
    const others = [
      txn({ amount: 9_000_00, shares: shared([member('me', 4_000_00), person('r', 5_000_00)]), status: 'pending', occurredAt: at(day) }),
      txn({ amount: 3_000_00, shares: dinner, status: 'rejected', occurredAt: at(day) }),
      txn({ amount: 3_000_00, shares: dinner, deletedAt: 'x', occurredAt: at(day) }),
    ];
    const all = [live, ...others];
    expect(monthTotals(all, '2026-12').expense).toBe(1_000_00);
    expect(dayTotals(all, day)).toMatchObject({ expense: 1_000_00, payments: 1 });
    expect(dailySpend(all, day, 1)[0].amount).toBe(1_000_00);
    expect(spendByCategory(all, '2026-12').get('food')).toBe(1_000_00);
    expect(monthDailySpend(all, '2026-12')[16].amount).toBe(1_000_00);
  });

  it('income, refunds, transfers and investments keep their amounts, shares or not', () => {
    const all = [
      live,
      txn({ type: 'income', method: 'bank', amount: 50_000_00, shares: dinner, occurredAt: at(day) }),
      txn({ type: 'income', method: 'card', amount: 500_00, occurredAt: at(day) }), // card refund
      txn({ type: 'transfer', amount: 7_000_00, shares: dinner, occurredAt: at(day) }),
      txn({ type: 'transfer', linkType: 'investment', amount: 2_000_00, occurredAt: at(day) }),
    ];
    expect(monthTotals(all, '2026-12')).toMatchObject({ income: 50_000_00, expense: 1_000_00 - 500_00, invested: 2_000_00 });
  });

  it('an entry that is all someone else’s is still a payment made, of nothing spent', () => {
    const claim = txn({ amount: 8_000_00, shares: shared([person('office', 8_000_00)]), occurredAt: at(day), categoryId: 'travel', memberId: 'me' });
    expect(dayTotals([claim], day)).toMatchObject({ expense: 0, payments: 1 });
    const cycle = cycleFor(day, 1);
    // Graphs leave out what is zero.
    expect(memberSpend([claim], cycle)).toEqual([]);
    expect(categorySpend([claim], cycle, day, 1)).toEqual([]);
    // A budget for the category sees nothing spent.
    expect(budgetUsage([{ ...base(), categoryId: 'travel', month: '*', amount: 5_000_00 } as Budget], [claim], '2026-12')[0].spent).toBe(0);
  });

  it('on the right day and in the right month', () => {
    const lateNight = txn({ amount: 300, shares: shared([member('me', 100), person('r', 200)]), occurredAt: at('2026-11-30') });
    const all = [live, lateNight];
    expect(rangeTotals(all, '2026-11-30', '2026-11-30').expense).toBe(100);
    expect(monthlySeries(all, '2026-12', 2).map((m) => m.expense)).toEqual([100, 1_000_00]);
    expect(weekByDay(all, day).spent).toBe(1_000_00);
  });
});

describe('monthDailySpend', () => {
  it('has a row for every day of the month, leap years included', () => {
    expect(monthDailySpend([], '2028-02')).toHaveLength(29);
    expect(monthDailySpend([], '2026-02')).toHaveLength(28);
    expect(monthDailySpend([], '2026-12').map((d) => d.date).slice(0, 2)).toEqual(['2026-12-01', '2026-12-02']);
  });

  it('counts only that month, and only spending', () => {
    const all = [
      txn({ amount: 100, occurredAt: at('2026-11-30') }),
      txn({ amount: 200, occurredAt: at('2026-12-01') }),
      txn({ amount: 300, occurredAt: at('2026-12-31') }),
      txn({ amount: 999, type: 'income', occurredAt: at('2026-12-01') }),
      txn({ amount: 400, occurredAt: at('2027-01-01') }),
    ];
    const days = monthDailySpend(all, '2026-12');
    expect(days[0].amount).toBe(200);
    expect(days[30].amount).toBe(300);
    expect(days.reduce((a, d) => a + d.amount, 0)).toBe(500);
  });
});

describe("groupByDay (Activity's day headers)", () => {
  it('counts the share as spent, money in in full, and lists drafts without counting them', () => {
    const groups = groupByDay([
      txn({ amount: 3_000_00, shares: shared([member('me', 1_000_00), person('r', 2_000_00)]), occurredAt: at('2026-12-17') }),
      txn({ amount: 500_00, status: 'pending', occurredAt: at('2026-12-17') }),
      txn({ type: 'income', amount: 2_000_00, occurredAt: at('2026-12-17') }),
      txn({ type: 'transfer', amount: 7_000_00, occurredAt: at('2026-12-17') }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ date: '2026-12-17', out: 1_000_00, in: 2_000_00 });
    expect(groups[0].items).toHaveLength(4);
  });

  it('starts a new group whenever the day changes, in the order given', () => {
    const groups = groupByDay([txn({ occurredAt: at('2026-12-17') }), txn({ occurredAt: at('2026-12-16') }), txn({ occurredAt: at('2026-12-16') })]);
    expect(groups.map((g) => [g.date, g.items.length])).toEqual([
      ['2026-12-17', 1],
      ['2026-12-16', 2],
    ]);
    expect(groupByDay([])).toEqual([]);
  });
});
