import { computeDues, computeReminders } from '../dues';
import { oneOffTitle, settlementShape, viewOneOff } from '../oneOffs';
import type { OneOff } from '../types';
import { base, txn } from './fixtures';

const oneOff = (over: Partial<OneOff> = {}): OneOff => ({
  ...base({ id: 'o1' }),
  kind: 'collect',
  name: 'Goa trip share',
  person: 'Ravi',
  amount: 2_000_00,
  dueDate: '2026-09-25',
  remindDays: 1,
  categoryId: null,
  upiId: null,
  note: null,
  closed: 0,
  startTxnId: null,
  ...over,
});
const empty = { loans: [], cards: [], cardOverrides: [], billers: [], bills: [], policies: [], incomes: [] };
const paidBack = (amount: number, over = {}) => txn({ type: 'transfer', amount, linkType: 'oneoff', linkId: 'o1', ...over });

describe('viewOneOff', () => {
  it('adds up part payments and settles when they reach the amount', () => {
    const o = oneOff();
    expect(viewOneOff(o, [paidBack(500_00)], '2026-09-20')).toMatchObject({ paid: 500_00, remaining: 1_500_00, state: 'due', incoming: true });
    expect(viewOneOff(o, [paidBack(500_00), paidBack(1_500_00)], '2026-09-20').state).toBe('settled');
  });

  it('does not count the money given at the start as paid back', () => {
    const start = paidBack(2_000_00, { id: 'start' });
    expect(viewOneOff(oneOff({ startTxnId: 'start' }), [start], '2026-09-20')).toMatchObject({ paid: 0, remaining: 2_000_00 });
  });

  it('ignores deleted and unconfirmed payments, and payments for other dues', () => {
    const t = [paidBack(1_000_00, { deletedAt: 'x' }), paidBack(1_000_00, { status: 'pending' }), paidBack(1_000_00, { linkId: 'other' })];
    expect(viewOneOff(oneOff(), t, '2026-09-20').paid).toBe(0);
  });

  it('is late after the due date, upcoming more than a week ahead, settled when closed by hand', () => {
    expect(viewOneOff(oneOff(), [], '2026-09-26').state).toBe('overdue');
    expect(viewOneOff(oneOff(), [], '2026-09-01').state).toBe('upcoming');
    expect(viewOneOff(oneOff({ closed: 1 }), [], '2026-09-26').state).toBe('settled');
  });
});

describe('one-time dues on Plan', () => {
  it('lists open ones with what is left, and leaves out settled ones and ones beyond the horizon', () => {
    const dues = computeDues(
      {
        ...empty,
        transactions: [paidBack(500_00)],
        oneOffs: [oneOff(), oneOff({ id: 'o2', kind: 'pay', name: 'Plumber', person: null, amount: 1_500_00, dueDate: '2026-09-22', closed: 1 }), oneOff({ id: 'o3', dueDate: '2027-03-01' })],
      },
      '2026-09-20',
    );
    expect(dues).toHaveLength(1);
    expect(dues[0]).toMatchObject({ key: 'oneoff:o1', kind: 'oneoff', title: 'Collect from Ravi', amount: 1_500_00, incoming: true, link: { type: 'oneoff', id: 'o1' }, href: '/reminder/o1' });
  });

  it('reminds the chosen days before and on the day', () => {
    const dues = computeDues({ ...empty, transactions: [], oneOffs: [oneOff({ remindDays: 3 })] }, '2026-09-20');
    const r = computeReminders(dues, '2026-09-20', 8);
    expect(r.map((x) => [x.date, x.hour])).toEqual([
      ['2026-09-22', 9],
      ['2026-09-25', 9],
    ]);
    expect(r[0].title).toBe('Collect from Ravi expected in 3 days');
  });

  it('keeps reminding once late: this evening, then 3, 7 and 14 days on', () => {
    const dues = computeDues({ ...empty, transactions: [], oneOffs: [oneOff()] }, '2026-09-27');
    const r = computeReminders(dues, '2026-09-27', 10);
    expect(r.map((x) => x.date)).toEqual(['2026-09-27', '2026-09-30', '2026-10-04', '2026-10-11']);
    expect(r.every((x) => x.hour === 19)).toBe(true);
    expect(r[0].title).toBe('Overdue: Collect from Ravi');
    // After 7 pm the first one moves to tomorrow.
    expect(computeReminders(dues, '2026-09-27', 20)[0].date).toBe('2026-09-28');
  });

  it('added on its due day after the morning reminder: one this evening instead of none', () => {
    const dues = computeDues({ ...empty, transactions: [], oneOffs: [oneOff({ kind: 'pay', dueDate: '2026-09-20' })] }, '2026-09-20');
    const r = computeReminders(dues, '2026-09-20', 11);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ date: '2026-09-20', hour: 19 });
  });
});

describe('how a one-time due is named and booked', () => {
  it('names it from the person, or from what it is for', () => {
    expect(oneOffTitle({ kind: 'collect', name: 'Trip', person: 'Ravi' })).toBe('Collect from Ravi');
    expect(oneOffTitle({ kind: 'repay', name: 'Rent help', person: ' Asha ' })).toBe('Pay back Asha');
    expect(oneOffTitle({ kind: 'pay', name: 'Plumber', person: null })).toBe('Plumber');
    expect(oneOffTitle({ kind: 'pay', name: 'Deposit', person: 'Landlord' })).toBe('Deposit · Landlord');
  });

  it('books a payment as spending, and borrowed or lent money as moved, never as spending or income', () => {
    expect(settlementShape({ kind: 'pay', categoryId: 'cat_home' }, 'cat_other')).toEqual({ type: 'expense', categoryId: 'cat_home' });
    expect(settlementShape({ kind: 'pay', categoryId: null }, 'cat_other')).toEqual({ type: 'expense', categoryId: 'cat_other' });
    expect(settlementShape({ kind: 'collect', categoryId: 'x' }, 'cat_other')).toEqual({ type: 'transfer', categoryId: null });
    expect(settlementShape({ kind: 'repay', categoryId: null }, 'cat_other')).toEqual({ type: 'transfer', categoryId: null });
  });
});
