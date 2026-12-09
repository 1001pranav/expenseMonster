import { cycleFor } from '../cycle';
import { categoryCaption, categorySpend, monthCaption, monthPace, samePointLastPeriod, weekByDay, weekCaption, weekStart } from '../spendViews';
import { formatINR } from '../money';
import { dayTotals, rangeTotals } from '../transactions';
import { txn } from './fixtures';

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

  it('names the biggest category, its share and how it compares', () => {
    const food = { label: 'Food & dining', spent: 4_180_00, before: 3_620_00 };
    expect(categoryCaption(food, 13_740_00, 'December', 'November', fmt)).toBe('Food & dining, 30% of the total · ₹560 more than by this day in November');
    expect(categoryCaption(food, 13_740_00, null, null, fmt)).toBe('Food & dining, 30% of the total · ₹560 more than by this point last period');
    expect(categoryCaption({ ...food, before: 4_150_00 }, 13_740_00, 'December', 'November', fmt)).toBe('Food & dining, 30% of the total · about where it was by this day in November');
    expect(categoryCaption({ ...food, before: 0 }, 13_740_00, 'December', 'November', fmt)).toBe('Food & dining, 30% of the total');
    expect(categoryCaption(undefined, 0, 'December', 'November', fmt)).toBe('Nothing spent in December yet');
    expect(categoryCaption(undefined, 0, null, null, fmt)).toBe('Nothing spent this period yet');
  });
});
