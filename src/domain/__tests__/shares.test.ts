/**
 * The household's share of an entry shared with people outside it (docs/GROUPS_AND_SPLITS_PLAN.md
 * phase 0): what spending counts, and proof that every figure of spending counts it the same way.
 */
import { financeTools } from '../assistant/tools';
import { budgetUsage, spendByCategory, spendInRange } from '../budget';
import { cycleFor } from '../cycle';
import { formatINR } from '../money';
import { categorySpend, memberSpend, monthPace, periodSeries, weekByDay } from '../spendViews';
import { costOf, dailySpend, dayTotals, expenseParts, monthlySeries, monthTotals, parseShares, rangeTotals, type Shares } from '../transactions';
import type { Budget } from '../types';
import { widgetSnapshot } from '../widgets';
import { at, base, txn } from './fixtures';

const shares = (s: Shares) => JSON.stringify(s);
// ₹3,000 for me, Rahul and Amit: ₹1,000 is the household's.
const dinner: Shares = {
  mode: 'equal',
  parts: [
    { who: 'me', kind: 'member', amount: 1_000_00 },
    { who: 'rahul', kind: 'person', amount: 1_000_00 },
    { who: 'amit', kind: 'person', amount: 1_000_00 },
  ],
};

describe('shares', () => {
  it('are trusted only when every part is whole paise and they add up to the amount', () => {
    expect(parseShares(shares(dinner), 3_000_00)).toEqual(dinner);
    expect(parseShares(shares(dinner), 2_999_00)).toBeNull(); // don't add up
    expect(parseShares(shares({ ...dinner, parts: [] }), 0)).toBeNull();
    expect(parseShares(JSON.stringify({ parts: [{ who: 'me', kind: 'friend', amount: 1 }] }), 1)).toBeNull();
    expect(parseShares(JSON.stringify({ parts: [{ who: 'me', kind: 'member', amount: 0.5 }] }), 0.5)).toBeNull();
    expect(parseShares('not json', 1)).toBeNull();
    expect(parseShares(null, 1)).toBeNull();
    // An unknown mode still counts: the mode only reopens the form.
    expect(parseShares(JSON.stringify({ mode: 'later', parts: dinner.parts }), 3_000_00)?.mode).toBe('exact');
  });

  it("cost: the household members' parts, or the whole amount when there is nothing to trust", () => {
    expect(costOf({ amount: 3_000_00, shares: shares(dinner) })).toBe(1_000_00);
    expect(costOf({ amount: 3_000_00 })).toBe(3_000_00);
    expect(costOf({ amount: 3_000_00, shares: shares(dinner).replace('100000', '99999') })).toBe(3_000_00);
    // Two of us and two friends: both household parts count.
    const four: Shares = { mode: 'equal', parts: [...dinner.parts, { who: 'wife', kind: 'member', amount: 1_000_00 }] };
    expect(costOf({ amount: 4_000_00, shares: shares(four) })).toBe(2_000_00);
    // Office pays it all back: none of it is the household's.
    expect(costOf({ amount: 8_000_00, shares: shares({ mode: 'exact', parts: [{ who: 'office', kind: 'person', amount: 8_000_00 }] }) })).toBe(0);
  });

  it('category parts scale to the share, exact to the paisa', () => {
    const t = { amount: 3_000_00, categoryId: 'food', splits: JSON.stringify([{ categoryId: 'food', amount: 2_000_00 }, { categoryId: 'drinks', amount: 1_000_00 }]), shares: shares(dinner) };
    expect(expenseParts(t)).toEqual([
      { categoryId: 'food', amount: 666_67 },
      { categoryId: 'drinks', amount: 333_33 },
    ]);
    expect(expenseParts({ ...t, shares: null })).toEqual([
      { categoryId: 'food', amount: 2_000_00 },
      { categoryId: 'drinks', amount: 1_000_00 },
    ]);
    expect(expenseParts({ amount: 3_000_00, categoryId: null, splits: null, shares: shares(dinner) })).toEqual([{ categoryId: 'uncategorised', amount: 1_000_00 }]);
  });
});

describe('every figure of spending counts the household share', () => {
  const today = '2026-12-17';
  const txns = [
    txn({ amount: 500_00, categoryId: 'food', occurredAt: at(today), memberId: 'me' }),
    // Paid by card: the card was charged ₹3,000, the household spent ₹1,000.
    txn({
      amount: 3_000_00,
      method: 'card',
      cardId: 'c1',
      categoryId: 'food',
      memberId: 'me',
      splits: JSON.stringify([{ categoryId: 'food', amount: 2_000_00 }, { categoryId: 'drinks', amount: 1_000_00 }]),
      shares: shares(dinner),
      occurredAt: at(today),
    }),
  ];
  const spent = 1_500_00;
  const cycle = cycleFor(today, 1);
  const total = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

  it('totals, by day and by month', () => {
    expect(monthTotals(txns, '2026-12').expense).toBe(spent);
    expect(rangeTotals(txns, '2026-12-01', '2026-12-31').expense).toBe(spent);
    expect(dayTotals(txns, today).expense).toBe(spent);
    expect(dailySpend(txns, today, 7).reduce((a, d) => a + d.amount, 0)).toBe(spent);
    expect(monthlySeries(txns, '2026-12', 1)[0].expense).toBe(spent);
    // What went on cards stays what the card was charged.
    expect(monthTotals(txns, '2026-12').cardSpend).toBe(3_000_00);
  });

  it('budgets and categories', () => {
    expect(total(spendByCategory(txns, '2026-12'))).toBe(spent);
    expect(total(spendInRange(txns, cycle.start, cycle.end))).toBe(spent);
    expect(spendByCategory(txns, '2026-12').get('food')).toBe(500_00 + 666_67);
    const budgets = [{ ...base(), categoryId: 'food', month: '*', amount: 2_000_00 } as Budget];
    expect(budgetUsage(budgets, txns, '2026-12')[0].spent).toBe(1_166_67);
  });

  it("Home's graphs and the widget", () => {
    expect(weekByDay(txns, today).spent).toBe(spent);
    expect(monthPace(txns, cycle, today, 1).spent).toBe(spent);
    expect(categorySpend(txns, cycle, today, 1).reduce((a, c) => a + c.spent, 0)).toBe(spent);
    expect(periodSeries(txns, cycle, 1, 1).at(-1)?.expense).toBe(spent);
    expect(memberSpend(txns, cycle)).toEqual([{ memberId: 'me', spent }]);
    const w = widgetSnapshot({ transactions: txns, budgets: [], dues: [], today, hideAmounts: false, scheme: 'x' });
    expect(w.today.spent).toBe(formatINR(spent, { decimals: 'never' }));
    expect(w.monthly.spent).toBe(formatINR(spent, { decimals: 'never' }));
  });
});

describe('the assistant counts the household share too', () => {
  const today = '2026-12-17';
  const tools = financeTools(
    {
      transactions: [
        txn({ amount: 500_00, categoryId: 'food', payee: 'Cafe', occurredAt: at(today) }),
        txn({ amount: 3_000_00, method: 'card', categoryId: 'food', payee: 'Dinner', shares: shares(dinner), occurredAt: at(today) }),
      ],
      loans: [],
      cards: [],
      cardOverrides: [],
      billers: [],
      bills: [],
      policies: [],
      incomes: [],
      categories: [{ ...base({ id: 'food' }), name: 'Food', icon: 'x', color: '#000', kind: 'expense', parentId: null, sortOrder: 0, hidden: 0 }],
      budgets: [],
    },
    today,
  );

  it('in the month, by category, and when searching, where it shows both figures', () => {
    expect(tools.month_summary.run({})).toMatchObject({ spending: '₹1,500', credit_card_spending: '₹3,000' });
    expect(tools.spending_by_category.run({})).toMatchObject({ total_spending: '₹1,500' });
    const found = tools.find_transactions.run({ query: 'dinner' }) as { total: string; transactions: { amount: string; household_share?: string }[] };
    expect(found.total).toBe('₹1,000');
    expect(found.transactions[0]).toMatchObject({ amount: '₹3,000', household_share: '₹1,000' });
  });
});
