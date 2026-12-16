/**
 * One-time dues and adding a category from a form (data/actions.ts), against an in-memory stand-in
 * for db/repo (as in investments.test.ts).
 */
import { oneOffDue } from '@/domain/dues';
import { viewOneOff } from '@/domain/oneOffs';
import { monthTotals } from '@/domain/transactions';
import { DEFAULT_SETTINGS, EMPTY_TABLES, getState } from '@/db/store';

const mockAll = new Map<string, Record<string, unknown>>();
let mockN = 0;
jest.mock('@/db/repo', () => {
  const { getState: state } = jest.requireActual('@/db/store');
  const put = (table: string, row: Record<string, unknown>) => {
    mockAll.set(`${table}:${row.id}`, row);
    state().putRow(table, row);
    return row;
  };
  return {
    insert: async (table: string, data: Record<string, unknown>) =>
      put(table, { scope: 'household', ...data, id: data.id ?? `${table}-${++mockN}`, createdAt: 'x', updatedAt: String(++mockN), deletedAt: null, deviceId: 'me' }),
    insertMany: async () => [],
    update: async (table: string, id: string, patch: Record<string, unknown>) => put(table, { ...mockAll.get(`${table}:${id}`)!, ...patch, updatedAt: String(++mockN) }),
    remove: async (table: string, id: string) => void put(table, { ...mockAll.get(`${table}:${id}`)!, deletedAt: 'now' }),
    restore: async (table: string, id: string) => put(table, { ...mockAll.get(`${table}:${id}`)!, deletedAt: null }),
    findById: (table: string, id: string) => (id ? mockAll.get(`${table}:${id}`) : undefined),
  };
});

// Imported after the mock.
/* eslint-disable import/first */
import { update } from '@/db/repo';
import { addCategory, deleteOneOff, markDuePaid, saveOneOff } from '../actions';
/* eslint-enable import/first */

const tables = () => getState().tables;
const today = '2026-09-20';
const lent = { kind: 'collect' as const, name: 'Goa trip share', person: 'Ravi', amount: 2_000_00, dueDate: '2026-09-27', remindDays: 1, categoryId: null, upiId: null, note: null, scope: 'household' as const };
const pay = { amount: 0, date: today, method: 'upi' as const, accountId: null, cardId: null };

beforeEach(() => {
  mockAll.clear();
  mockN = 0;
  getState().setAll(EMPTY_TABLES, { deviceId: 'me', deviceName: 'Me', householdId: 'h', householdName: 'Home', selfMemberId: '', onboarded: true }, DEFAULT_SETTINGS);
});

describe('money lent', () => {
  it('records the money given as moved, and what comes back as moved too: spending and income stay untouched', async () => {
    const o = await saveOneOff(lent, undefined, { date: today, method: 'upi', accountId: null });
    const given = tables().transactions.find((t) => t.id === o.startTxnId)!;
    expect(given).toMatchObject({ type: 'transfer', amount: 2_000_00, linkType: 'oneoff', linkId: o.id, payee: 'Ravi' });

    const due = oneOffDue(o, tables().transactions, today)!;
    expect(due.amount).toBe(2_000_00);
    await markDuePaid(due, { ...pay, amount: 500_00 });
    expect(viewOneOff(o, tables().transactions, today)).toMatchObject({ paid: 500_00, remaining: 1_500_00 });

    await markDuePaid(oneOffDue(o, tables().transactions, today)!, { ...pay, amount: 1_500_00 });
    expect(oneOffDue(o, tables().transactions, today)).toBeNull();
    expect(monthTotals(tables().transactions, '2026-09')).toMatchObject({ income: 0, expense: 0 });
  });

  it('deleting it takes the money-given entry with it', async () => {
    const o = await saveOneOff(lent, undefined, { date: today, method: 'cash', accountId: null });
    await deleteOneOff(o.id);
    expect(tables().one_offs).toHaveLength(0);
    expect(tables().transactions).toHaveLength(0);
  });
});

describe('a one-time payment', () => {
  it('is spending in its category when paid', async () => {
    const o = await saveOneOff({ ...lent, kind: 'pay', name: 'Plumber', person: null, categoryId: 'cat_home', amount: 1_500_00 }, undefined, { date: today, method: 'upi', accountId: null });
    // Nothing changes hands at the start of a payment.
    expect(o.startTxnId).toBeNull();
    const t = await markDuePaid(oneOffDue(o, tables().transactions, today)!, { ...pay, amount: 1_500_00 });
    expect(t).toMatchObject({ type: 'expense', categoryId: 'cat_home', linkType: 'oneoff', linkId: o.id, payee: 'Plumber' });
  });
});

describe('addCategory', () => {
  it('adds a category after the others of its kind', async () => {
    const { category, existed } = await addCategory({ name: '  Pet  care ', icon: 'paw', kind: 'expense' });
    expect(existed).toBe(false);
    expect(category).toMatchObject({ name: 'Pet care', icon: 'paw', kind: 'expense', hidden: 0, parentId: null });
  });

  it('reuses one with the same name instead of making a twin, and shows it again if hidden', async () => {
    const first = await addCategory({ name: 'Gifts', kind: 'expense' });
    await update('categories', first.category.id, { hidden: 1 });
    const again = await addCategory({ name: 'gifts', kind: 'expense' });
    expect(again).toMatchObject({ existed: true, category: { id: first.category.id, hidden: 0 } });
    // The same name as money in is a different category.
    expect((await addCategory({ name: 'Gifts', kind: 'income' })).existed).toBe(false);
  });

  it('needs a name', async () => {
    await expect(addCategory({ name: '   ', kind: 'expense' })).rejects.toThrow('Give it a name');
  });
});
