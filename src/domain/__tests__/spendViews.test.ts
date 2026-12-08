import { cycleFor } from '../cycle';
import { categoryLine, categorySpend, familyLine, samePointLastPeriod, spendByMember, weekByDay, weekLine, weekStart } from '../spendViews';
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

describe('spendByMember', () => {
  const txns = [
    txn({ memberId: null, amount: 500_00, occurredAt: at('2026-12-02') }),
    txn({ memberId: 'm-me', amount: 200_00, occurredAt: at('2026-12-03') }),
    txn({ memberId: 'm-priya', amount: 900_00, occurredAt: at('2026-12-04') }),
    txn({ memberId: 'm-amma', amount: 100_00, occurredAt: at('2026-12-05') }),
    txn({ memberId: 'm-amma', type: 'income', method: 'card', amount: 100_00, occurredAt: at('2026-12-06') }),
    txn({ memberId: 'm-priya', type: 'settlement', toMemberId: 'm-me', amount: 5_000_00, occurredAt: at('2026-12-06') }),
    txn({ memberId: 'm-priya', amount: 4_000_00, occurredAt: at('2026-11-30') }),
  ];

  it('totals who paid, counting entries without a payer as this phone’s owner', () => {
    expect(spendByMember(txns, '2026-12-01', '2026-12-31', 'm-me')).toEqual([
      { memberId: 'm-priya', spent: 900_00 },
      { memberId: 'm-me', spent: 700_00 },
    ]);
  });

  it('adds up to the month’s spent', () => {
    const total = spendByMember(txns, '2026-12-01', '2026-12-31', 'm-me').reduce((a, m) => a + m.spent, 0);
    expect(total).toBe(rangeTotals(txns, '2026-12-01', '2026-12-31').expense);
  });
});

describe('the sentence each view opens with', () => {
  const fmt = (p: number) => formatINR(p, { decimals: 'never' });

  it('names the biggest category and how it compares', () => {
    expect(categoryLine({ label: 'Food', spent: 9_860_00, before: 7_560_00 }, 'December', 'November', fmt)).toBe('Food leads at ₹9,860, ₹2,300 more than by this day in November.');
    expect(categoryLine({ label: 'Food', spent: 5_000_00, before: 6_000_00 }, '25 Nov – 24 Dec', null, fmt)).toBe('Food leads at ₹5,000, ₹1,000 less than by this point last period.');
    expect(categoryLine({ label: 'Food', spent: 5_050_00, before: 5_000_00 }, 'December', 'November', fmt)).toBe('Food leads at ₹5,050, about where it was by this day in November.');
    expect(categoryLine({ label: 'Food', spent: 5_000_00, before: 0 }, 'December', 'November', fmt)).toBe('Food leads at ₹5,000.');
    expect(categoryLine(undefined, 'December', 'November', fmt)).toBe('Nothing spent in December yet.');
  });

  it('compares the week so far fairly, whatever the day', () => {
    expect(weekLine({ spent: 3_140_00, sameDaysLastWeek: 3_800_00 }, 1, fmt)).toBe('₹3,140 since Monday, ₹660 less than the same days last week.');
    expect(weekLine({ spent: 1_900_00, sameDaysLastWeek: 1_600_00 }, 0, fmt)).toBe('₹1,900 spent today, ₹300 more than last Monday.');
    expect(weekLine({ spent: 14_200_00, sameDaysLastWeek: 14_860_00 }, 6, fmt)).toBe('₹14,200 this week, ₹660 less than last week.');
    expect(weekLine({ spent: 3_000_00, sameDaysLastWeek: 3_010_00 }, 3, fmt)).toBe('₹3,000 since Monday, close to the same days last week.');
    expect(weekLine({ spent: 3_000_00, sameDaysLastWeek: 0 }, 3, fmt)).toBe('₹3,000 since Monday; nothing logged on the same days last week.');
    expect(weekLine({ spent: 0, sameDaysLastWeek: 660_00 }, 2, fmt)).toBe('Nothing spent since Monday, against ₹660 on the same days last week.');
    expect(weekLine({ spent: 0, sameDaysLastWeek: 300_00 }, 0, fmt)).toBe('Nothing spent today, against ₹300 last Monday.');
    expect(weekLine({ spent: 0, sameDaysLastWeek: 0 }, 4, fmt)).toBe('Nothing spent this week yet.');
  });

  it('never shows a negative week when refunds outweigh spending', () => {
    expect(weekLine({ spent: -500_00, sameDaysLastWeek: 0 }, 2, fmt)).toBe('Nothing spent this week yet.');
  });

  it('says what you paid of the family’s spending', () => {
    expect(familyLine(22_400_00, 52_300_00, 'December', fmt)).toBe('You paid ₹22,400 of the ₹52,300 spent in December.');
    expect(familyLine(52_300_00, 52_300_00, 'December', fmt)).toBe('You paid all ₹52,300 spent in December.');
    expect(familyLine(0, 52_300_00, 'December', fmt)).toBe('Others paid all ₹52,300 spent in December.');
    expect(familyLine(0, 0, 'December', fmt)).toBe('Nothing spent in December yet.');
  });
});
