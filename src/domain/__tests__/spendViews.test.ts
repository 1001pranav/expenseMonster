import { cycleFor } from '../cycle';
import { budgetUsage, OVERALL_BUDGET } from '../budget';
import {
  budgetCaption,
  categoryCaption,
  categorySpend,
  closestBudgets,
  familyCaption,
  keptCaption,
  memberSpend,
  monthCaption,
  monthPace,
  periodSeries,
  samePointLastPeriod,
  weekByDay,
  weekCaption,
  weekSpan,
  weekStart,
} from '../spendViews';
import { formatINR } from '../money';
import { dayTotals, rangeTotals } from '../transactions';
import { base, txn } from './fixtures';

/** Midday local time on a day, so the day doesn't shift with the machine's time zone. */
const at = (day: string) => new Date(`${day}T12:00:00`).toISOString();

describe('weekStart', () => {
  it('is the Monday of the week', () => {
    expect(weekStart('2026-12-08')).toBe('2026-12-07'); // Tuesday
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // Monday itself
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // Sunday ends the week
    expect(weekStart('2027-01-01')).toBe('2026-12-28'); // across the year
  });
});

describe('weekByDay', () => {
  const today = '2026-12-08'; // Tuesday
  const txns = [
    txn({ amount: 500_00, occurredAt: at('2026-12-07') }),
    txn({ type: 'income', method: 'card', amount: 100_00, occurredAt: at('2026-12-07') }), // card refund
    txn({ type: 'income', method: 'upi', amount: 9_000_00, occurredAt: at('2026-12-07') }), // salary: not spending
    txn({ amount: 300_00, occurredAt: at('2026-12-08') }),
    txn({ type: 'transfer', amount: 1_000_00, occurredAt: at('2026-12-08') }),
    txn({ amount: 77_00, occurredAt: at('2026-12-08'), status: 'pending' }),
    txn({ amount: 66_00, occurredAt: at('2026-12-08'), deletedAt: '2026-12-08T13:00:00.000Z' }),
    txn({ amount: 999_00, occurredAt: at('2026-12-09') }), // dated ahead
    txn({ amount: 200_00, occurredAt: at('2026-11-30') }),
    txn({ amount: 250_00, occurredAt: at('2026-12-01') }),
    txn({ amount: 700_00, occurredAt: at('2026-12-03') }),
    txn({ amount: 900_00, occurredAt: at('2026-12-06') }),
    txn({ amount: 5_000_00, occurredAt: at('2026-11-29') }), // the week before last
  ];

  it('gives Monday to Sunday, with days still to come left empty', () => {
    const { days } = weekByDay(txns, today);
    expect(days.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(days[0]).toEqual({ date: '2026-12-07', thisWeek: 400_00, lastWeek: 200_00 });
    expect(days[1]).toEqual({ date: '2026-12-08', thisWeek: 300_00, lastWeek: 250_00 });
    expect(days[2]).toEqual({ date: '2026-12-09', thisWeek: null, lastWeek: 0 });
    expect(days[3].lastWeek).toBe(700_00);
    expect(days[6]).toEqual({ date: '2026-12-13', thisWeek: null, lastWeek: 900_00 });
  });

  it('compares the week so far with the same days last week', () => {
    const w = weekByDay(txns, today);
    expect(w.spent).toBe(700_00);
    expect(w.sameDaysLastWeek).toBe(450_00);
    expect(w.lastWeekTotal).toBe(2_050_00);
  });

  it('counts a day the way the hero’s “spent today” does', () => {
    const w = weekByDay(txns, today);
    expect(w.days[0].thisWeek).toBe(dayTotals(txns, '2026-12-07').expense);
    expect(w.days[1].thisWeek).toBe(dayTotals(txns, '2026-12-08').expense);
  });

  it('has the whole week on a Sunday', () => {
    const w = weekByDay(txns, '2026-12-13');
    expect(w.days.every((d) => d.thisWeek !== null)).toBe(true);
    expect(w.days[2].thisWeek).toBe(999_00);
    expect(w.sameDaysLastWeek).toBe(w.lastWeekTotal);
  });
});

describe('samePointLastPeriod', () => {
  it('matches the days gone in a calendar month', () => {
    expect(samePointLastPeriod(cycleFor('2026-12-08', 1), '2026-12-08', 1)).toEqual({ from: '2026-11-01', to: '2026-11-08' });
    expect(samePointLastPeriod(cycleFor('2026-12-01', 1), '2026-12-01', 1)).toEqual({ from: '2026-11-01', to: '2026-11-01' });
  });

  it('stops at the end of a shorter month', () => {
    expect(samePointLastPeriod(cycleFor('2026-03-31', 1), '2026-03-31', 1)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });

  it('counts days from payday in a payday period', () => {
    // 25 Nov – 24 Dec, 13 days in: 25 Oct + 13 days.
    expect(samePointLastPeriod(cycleFor('2026-12-08', 25), '2026-12-08', 25)).toEqual({ from: '2026-10-25', to: '2026-11-07' });
  });
});

describe('categorySpend', () => {
  const cycle = cycleFor('2026-12-08', 1);
  const txns = [
    txn({ categoryId: 'food', amount: 300_00, occurredAt: at('2026-12-02') }),
    txn({
      categoryId: 'food',
      amount: 1_000_00,
      occurredAt: at('2026-12-05'),
      splits: JSON.stringify([
        { categoryId: 'food', amount: 400_00 },
        { categoryId: 'travel', amount: 600_00 },
      ]),
    }),
    txn({ categoryId: 'travel', amount: 200_00, occurredAt: at('2026-12-08') }),
    txn({ categoryId: 'food', amount: 100_00, occurredAt: at('2026-11-03') }),
    txn({ categoryId: 'food', amount: 999_00, occurredAt: at('2026-11-20') }), // later in November than today
    txn({ categoryId: 'rent', amount: 20_000_00, occurredAt: at('2026-11-02') }), // nothing this month
  ];

  it('ranks this period’s categories, each beside the same point last period', () => {
    expect(categorySpend(txns, cycle, '2026-12-08', 1)).toEqual([
      { categoryId: 'travel', spent: 800_00, before: 0 },
      { categoryId: 'food', spent: 700_00, before: 100_00 },
    ]);
  });

  it('is empty when nothing was spent', () => {
    expect(categorySpend([], cycle, '2026-12-08', 1)).toEqual([]);
  });
});

describe('monthPace', () => {
  const cycle = cycleFor('2026-12-09', 1);
  const txns = [
    txn({ amount: 1_000_00, occurredAt: at('2026-12-01') }),
    txn({ amount: 500_00, occurredAt: at('2026-12-03') }),
    txn({ type: 'income', method: 'card', amount: 200_00, occurredAt: at('2026-12-03') }), // card refund
    txn({ type: 'income', method: 'upi', amount: 90_000_00, occurredAt: at('2026-12-01') }), // salary: not spending
    txn({ type: 'transfer', amount: 5_000_00, occurredAt: at('2026-12-05') }),
    txn({ amount: 77_00, occurredAt: at('2026-12-04'), status: 'pending' }),
    txn({ amount: 400_00, occurredAt: at('2026-12-09') }),
    txn({ amount: 999_00, occurredAt: at('2026-12-10') }), // dated ahead
    txn({ amount: 2_000_00, occurredAt: at('2026-11-01') }),
    txn({ amount: 300_00, occurredAt: at('2026-11-09') }),
    txn({ amount: 700_00, occurredAt: at('2026-11-30') }),
    txn({ amount: 9_999_00, occurredAt: at('2026-10-31') }), // before last month
  ];

  it('adds this period up day by day to today, entries dated ahead waiting for their day', () => {
    const p = monthPace(txns, cycle, '2026-12-09', 1);
    expect(p.now).toEqual([1_000_00, 1_000_00, 1_300_00, 1_300_00, 1_300_00, 1_300_00, 1_300_00, 1_300_00, 1_700_00]);
    expect(p.spent).toBe(1_700_00);
    expect(p.spent).toBe(rangeTotals(txns, '2026-12-01', '2026-12-09').expense);
  });

  it('adds up all of last month beside it, compared at the same day', () => {
    const p = monthPace(txns, cycle, '2026-12-09', 1);
    expect(p.before).toHaveLength(30);
    expect([p.before[0], p.before[8], p.before[29]]).toEqual([2_000_00, 2_300_00, 3_000_00]);
    const { from, to } = samePointLastPeriod(cycle, '2026-12-09', 1);
    expect(p.sameDayBefore).toBe(rangeTotals(txns, from, to).expense);
  });

  it('compares the 31st with all of a shorter month', () => {
    const march = [txn({ amount: 100_00, occurredAt: at('2026-02-03') }), txn({ amount: 50_00, occurredAt: at('2026-02-28') })];
    const p = monthPace(march, cycleFor('2026-03-31', 1), '2026-03-31', 1);
    expect(p.now).toHaveLength(31);
    expect(p.before).toHaveLength(28);
    expect(p.sameDayBefore).toBe(150_00);
  });

  it('follows a payday period', () => {
    // 25 Nov – 24 Dec against 25 Oct – 24 Nov.
    const p = monthPace(txns, cycleFor('2026-12-09', 25), '2026-12-09', 25);
    expect(p.now).toHaveLength(15);
    expect(p.before).toHaveLength(31);
    expect(p.spent).toBe(rangeTotals(txns, '2026-11-25', '2026-12-09').expense);
  });

  it('leaves last month out when nothing was logged in it', () => {
    const p = monthPace(txns.filter((t) => t.occurredAt >= at('2026-12-01')), cycle, '2026-12-09', 1);
    expect(p.before).toEqual([]);
    expect(p.sameDayBefore).toBeNull();
  });
});

describe('the line under each graph’s figure', () => {
  const fmt = (p: number) => formatINR(p, { decimals: 'never' });

  it('compares the week so far fairly, whatever the day', () => {
    expect(weekCaption({ spent: 3_140_00, sameDaysLastWeek: 3_800_00 }, 2, fmt)).toBe('since Monday · ₹660 less than the same days last week');
    expect(weekCaption({ spent: 1_900_00, sameDaysLastWeek: 1_600_00 }, 0, fmt)).toBe('today · ₹300 more than last Monday');
    expect(weekCaption({ spent: 14_200_00, sameDaysLastWeek: 14_860_00 }, 6, fmt)).toBe('this week · ₹660 less than last week');
    expect(weekCaption({ spent: 3_000_00, sameDaysLastWeek: 3_010_00 }, 3, fmt)).toBe('since Monday · close to the same days last week');
    expect(weekCaption({ spent: 3_000_00, sameDaysLastWeek: 0 }, 3, fmt)).toBe('since Monday · nothing logged on the same days last week');
    expect(weekCaption({ spent: 0, sameDaysLastWeek: 660_00 }, 2, fmt)).toBe('since Monday · ₹660 less than the same days last week');
    expect(weekCaption({ spent: 0, sameDaysLastWeek: 0 }, 0, fmt)).toBe('today · nothing logged last Monday');
  });

  it('never counts a negative week when refunds outweigh spending', () => {
    expect(weekCaption({ spent: -500_00, sameDaysLastWeek: 300_00 }, 2, fmt)).toBe('since Monday · ₹300 less than the same days last week');
  });

  it('compares the month with the same day of the last one', () => {
    expect(monthCaption({ spent: 13_740_00, sameDayBefore: 14_900_00 }, '2026-12-09', 'November', fmt)).toBe('by 9 Dec · ₹1,160 less than by this day in November');
    expect(monthCaption({ spent: 5_000_00, sameDayBefore: 4_000_00 }, '2026-12-09', null, fmt)).toBe('by 9 Dec · ₹1,000 more than by this point last period');
    expect(monthCaption({ spent: 10_050_00, sameDayBefore: 10_000_00 }, '2026-12-09', 'November', fmt)).toBe('by 9 Dec · about where it was by this day in November');
    expect(monthCaption({ spent: 500_00, sameDayBefore: 0 }, '2026-12-09', 'November', fmt)).toBe('by 9 Dec · nothing logged by this day in November');
    expect(monthCaption({ spent: 500_00, sameDayBefore: null }, '2026-12-09', 'November', fmt)).toBe('by 9 Dec');
  });

  it('names the biggest category, its amount and how it compares', () => {
    const food = { label: 'Food & dining', spent: 4_180_00, before: 3_620_00 };
    expect(categoryCaption(food, 'November', fmt)).toEqual({ strong: 'Food & dining', rest: ' is your biggest at ₹4,180 · ₹560 more than by this day in November' });
    expect(categoryCaption(food, null, fmt)?.rest).toBe(' is your biggest at ₹4,180 · ₹560 more than by this point last period');
    expect(categoryCaption({ ...food, before: 4_150_00 }, 'November', fmt)?.rest).toBe(' is your biggest at ₹4,180 · about where it was by this day in November');
    expect(categoryCaption({ ...food, before: 0 }, 'November', fmt)?.rest).toBe(' is your biggest at ₹4,180');
    expect(categoryCaption(undefined, 'November', fmt)).toBeNull();
  });

  it('says how close the nearest budget is to its limit', () => {
    const shopping = { label: 'Shopping', limit: 2_000_00 };
    expect(budgetCaption({ ...shopping, spent: 1_980_00 }, fmt)).toEqual({ strong: 'Shopping', rest: ' is nearly used up: ₹20 left of ₹2,000' });
    expect(budgetCaption({ ...shopping, spent: 2_000_00 }, fmt)).toEqual({ strong: 'Shopping', rest: ' is used up' });
    expect(budgetCaption({ ...shopping, spent: 2_450_00 }, fmt)).toEqual({ strong: 'Shopping', rest: ' is over by ₹450' });
    expect(budgetCaption({ ...shopping, spent: 900_00 }, fmt)).toEqual({ before: 'All on track · ', strong: 'Shopping', rest: ' has ₹1,100 left of ₹2,000' });
    expect(budgetCaption(undefined, fmt)).toBeNull();
  });

  it('says what was kept last month, beside the month before', () => {
    const months = [
      { key: '2026-10', income: 92_000_00, expense: 61_800_00 },
      { key: '2026-11', income: 92_000_00, expense: 52_400_00 },
      { key: '2026-12', income: 92_000_00, expense: 13_740_00 },
    ];
    expect(keptCaption(months, true, fmt)).toEqual({ before: 'You kept ', strong: '₹39,600', rest: ' in November · ₹9,400 more than in October' });
    expect(keptCaption(months, false, fmt)).toEqual({ before: 'You kept ', strong: '₹39,600', rest: ' last period · ₹9,400 more than the period before' });
    expect(keptCaption(months.slice(1), true, fmt)).toEqual({ before: 'You kept ', strong: '₹39,600', rest: ' in November' });
  });

  it('says how much more went out than came in', () => {
    const months = [
      { key: '2026-11', income: 50_000_00, expense: 58_000_00 },
      { key: '2026-12', income: 0, expense: 0 },
    ];
    expect(keptCaption(months, true, fmt)).toEqual({ before: 'In November you spent ', strong: '₹8,000', rest: ' more than came in' });
    expect(keptCaption(months, false, fmt)).toEqual({ before: 'Last period you spent ', strong: '₹8,000', rest: ' more than came in' });
  });

  it('falls back to what went out when no income was logged', () => {
    const months = [
      { key: '2026-10', income: 0, expense: 40_000_00 },
      { key: '2026-11', income: 0, expense: 30_000_00 },
      { key: '2026-12', income: 0, expense: 5_000_00 },
    ];
    expect(keptCaption(months, true, fmt)).toEqual({ before: 'You spent ', strong: '₹30,000', rest: ' in November · ₹10,000 less than in October' });
    expect(keptCaption([{ key: '2026-11', income: 0, expense: 0 }, months[2]], true, fmt)).toBeNull();
    expect(keptCaption([months[2]], true, fmt)).toBeNull();
  });

  it('names who spent the most', () => {
    const name = (id: string | null) => (id === 'me' ? 'You' : id === 'meera' ? 'Meera' : 'Not set');
    expect(
      familyCaption(
        [
          { memberId: 'me', spent: 7_900_00 },
          { memberId: 'meera', spent: 4_100_00 },
          { memberId: null, spent: 1_740_00 },
        ],
        name,
        fmt,
      ),
    ).toEqual({ strong: 'You', rest: ' spent ₹7,900 of the family’s ₹13,740' });
    expect(familyCaption([{ memberId: 'meera', spent: 500_00 }], name, fmt)).toEqual({ strong: 'Meera', rest: ' paid for all of it: ₹500' });
    expect(familyCaption([], name, fmt)).toBeNull();
  });
});

describe('weekSpan', () => {
  it('names the week, shortening it inside one month', () => {
    expect(weekSpan('2026-12-09')).toBe('7–13 Dec');
    expect(weekSpan('2026-12-30')).toBe('28 Dec – 3 Jan');
  });
});

describe('closestBudgets', () => {
  const budget = (categoryId: string, amount: number) => ({ ...base(), categoryId, month: '*', amount });
  const txns = [
    txn({ categoryId: 'shopping', amount: 1_980_00, occurredAt: at('2026-12-03') }),
    txn({ categoryId: 'food', amount: 4_180_00, occurredAt: at('2026-12-04') }),
    txn({ categoryId: 'travel', amount: 2_140_00, occurredAt: at('2026-12-05') }),
    txn({ categoryId: 'rent', amount: 100_00, occurredAt: at('2026-12-05') }),
  ];
  const usage = budgetUsage(
    [budget('food', 6_000_00), budget('shopping', 2_000_00), budget('travel', 4_000_00), budget('rent', 30_000_00), budget('gifts', 0), budget(OVERALL_BUDGET, 60_000_00)],
    txns,
    '2026-12',
  );

  it('puts the budget nearest its limit first and leaves out the whole-month budget', () => {
    expect(closestBudgets(usage).map((u) => [u.categoryId, u.spent, u.limit])).toEqual([
      ['shopping', 1_980_00, 2_000_00],
      ['food', 4_180_00, 6_000_00],
      ['travel', 2_140_00, 4_000_00],
    ]);
  });

  it('leaves out a budget with no limit, and stops at the count asked for', () => {
    expect(closestBudgets(usage, 10).map((u) => u.categoryId)).toEqual(['shopping', 'food', 'travel', 'rent']);
    expect(closestBudgets(usage, 1)).toHaveLength(1);
  });

  it('leaves the usage list as it was', () => {
    const before = usage.map((u) => u.categoryId);
    closestBudgets(usage);
    expect(usage.map((u) => u.categoryId)).toEqual(before);
  });
});

describe('periodSeries', () => {
  const txns = [
    txn({ type: 'income', amount: 92_000_00, occurredAt: at('2026-11-01') }),
    txn({ amount: 50_000_00, occurredAt: at('2026-11-15') }),
    txn({ type: 'income', method: 'card', amount: 1_000_00, occurredAt: at('2026-11-20') }), // card refund: less spent
    txn({ type: 'income', amount: 92_000_00, occurredAt: at('2026-12-01') }),
    txn({ amount: 13_740_00, occurredAt: at('2026-12-09') }),
    txn({ amount: 5_000_00, occurredAt: at('2026-06-30') }), // seven months back: outside
    txn({ amount: 4_000_00, occurredAt: at('2026-07-01') }),
  ];

  it('gives the last six months, oldest first, ending with this one', () => {
    const s = periodSeries(txns, cycleFor('2026-12-09', 1), 1, 6);
    expect(s.map((p) => p.key)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(s[0]).toEqual({ key: '2026-07', income: 0, expense: 4_000_00 });
    expect(s[4]).toEqual({ key: '2026-11', income: 92_000_00, expense: 49_000_00 });
    expect(s[5]).toEqual({ key: '2026-12', income: 92_000_00, expense: 13_740_00 });
  });

  it('counts each month as the month card does', () => {
    const s = periodSeries(txns, cycleFor('2026-12-09', 1), 1, 6);
    const nov = rangeTotals(txns, '2026-11-01', '2026-11-30');
    expect([s[4].income, s[4].expense]).toEqual([nov.income, nov.expense]);
  });

  it('follows payday periods', () => {
    // Payday the 25th: the "December" period is 25 Nov – 24 Dec.
    const s = periodSeries(txns, cycleFor('2026-12-09', 25), 25, 2);
    expect(s.map((p) => p.key)).toEqual(['2026-11', '2026-12']);
    expect(s[1].expense).toBe(rangeTotals(txns, '2026-11-25', '2026-12-24').expense);
  });
});

describe('memberSpend', () => {
  const cycle = cycleFor('2026-12-09', 1);
  const txns = [
    txn({ memberId: 'me', amount: 6_000_00, occurredAt: at('2026-12-02') }),
    txn({ memberId: 'me', amount: 2_000_00, occurredAt: at('2026-12-05') }),
    txn({ memberId: 'me', type: 'income', method: 'card', amount: 100_00, occurredAt: at('2026-12-06') }), // card refund
    txn({ memberId: 'meera', amount: 4_100_00, occurredAt: at('2026-12-03') }),
    txn({ memberId: null, amount: 1_740_00, occurredAt: at('2026-12-04') }),
    txn({ memberId: 'arjun', type: 'settlement', toMemberId: 'me', amount: 900_00, occurredAt: at('2026-12-04') }),
    txn({ memberId: 'arjun', amount: 300_00, occurredAt: at('2026-11-30') }), // last month
    txn({ memberId: 'meera', amount: 50_00, occurredAt: at('2026-12-04'), status: 'pending' }),
  ];

  it('adds up this period’s spending by who paid, biggest first', () => {
    expect(memberSpend(txns, cycle)).toEqual([
      { memberId: 'me', spent: 7_900_00 },
      { memberId: 'meera', spent: 4_100_00 },
      { memberId: null, spent: 1_740_00 },
    ]);
  });

  it('adds up to the month card’s “Spent”', () => {
    const total = memberSpend(txns, cycle).reduce((a, r) => a + r.spent, 0);
    expect(total).toBe(rangeTotals(txns, cycle.start, cycle.end).expense);
  });
});
