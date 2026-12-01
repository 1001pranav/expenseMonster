/**
 * Saving goals and how investments are split across them (data/goals.ts), against an in-memory
 * stand-in for db/repo (see investments.test.ts). `mockWrites` logs every holding the code writes.
 */
import { goalWorth, sharesOf } from '@/domain/goals';
import { summarizeHoldings } from '@/domain/investments';
import { DEFAULT_SETTINGS, EMPTY_TABLES, getState } from '@/db/store';
import { goal, goalHolding } from '../../domain/__tests__/fixtures';

const mockAll = new Map<string, Record<string, unknown>>();
const mockWrites: string[] = [];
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
    update: async (table: string, id: string, patch: Record<string, unknown>) => {
      if (table === 'holdings') mockWrites.push(id);
      return put(table, { ...mockAll.get(`${table}:${id}`)!, ...patch, updatedAt: String(++mockN) });
    },
  };
});

// Imported after the mock.
/* eslint-disable import/first */
import { linkHoldings, saveGoal } from '../goals';
/* eslint-enable import/first */

const tables = () => getState().tables;
const holding = (id: string) => tables().holdings.find((h) => h.id === id)!;
const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, deviceId: _dev, scope: _s, ...fields } = goal();
const newGoal = (over: Partial<typeof fields> = {}) => ({ ...fields, ...over });

function put(table: 'holdings' | 'goals', row: { id: string }) {
  mockAll.set(`${table}:${row.id}`, row as never);
  getState().putRow(table, row as never);
}

beforeEach(() => {
  mockAll.clear();
  mockWrites.length = 0;
  mockN = 0;
  getState().setAll(EMPTY_TABLES, { deviceId: 'me', deviceName: 'Me', householdId: 'h', householdName: 'Home', selfMemberId: '', onboarded: true }, DEFAULT_SETTINGS);
  put('holdings', goalHolding({ id: 'h1', goalId: null }));
  put('holdings', goalHolding({ id: 'h2', goalId: null }));
});

describe('saveGoal', () => {
  it('saves the goal and gives it part of a holding', async () => {
    const g = await saveGoal(newGoal(), { h1: 60 });
    expect(tables().goals.map((x) => x.id)).toEqual([g.id]);
    expect(sharesOf(holding('h1'))).toEqual({ [g.id]: 60 });
    expect(holding('h1').goalId).toBeNull();
    // A holding it wasn't given is left alone, and not rewritten.
    expect(holding('h2').goalShares).toBeNull();
    expect(mockWrites).toEqual(['h1']);
  });

  it('keeps goalId for a holding that counts in full, for a phone from before shares', async () => {
    const g = await saveGoal(newGoal(), { h1: 100 });
    expect(holding('h1').goalId).toBe(g.id);
    expect(sharesOf(holding('h1'))).toEqual({ [g.id]: 100 });
  });

  it('changes an existing goal and its split', async () => {
    const g = await saveGoal(newGoal(), { h1: 50, h2: 100 });
    mockWrites.length = 0;
    await saveGoal(newGoal({ name: 'Renamed' }), { h1: 50 }, g.id);
    expect(tables().goals[0].name).toBe('Renamed');
    expect(sharesOf(holding('h1'))).toEqual({ [g.id]: 50 });
    // h2 was let go; h1 didn't change, so only h2 was written.
    expect(sharesOf(holding('h2'))).toEqual({});
    expect(mockWrites).toEqual(['h2']);
  });
});

describe('splitting a holding across goals', () => {
  it('lets two goals share one holding', async () => {
    const a = await saveGoal(newGoal({ name: 'A' }), { h1: 60 });
    const b = await saveGoal(newGoal({ name: 'B' }), { h1: 40 });
    expect(sharesOf(holding('h1'))).toEqual({ [a.id]: 60, [b.id]: 40 });
  });

  it('takes the difference from the other goal when a goal asks for more than is free', async () => {
    const a = await saveGoal(newGoal({ name: 'A' }), { h1: 60 });
    const b = await saveGoal(newGoal({ name: 'B' }), { h1: 70 });
    expect(sharesOf(holding('h1'))).toEqual({ [a.id]: 30, [b.id]: 70 });
  });

  it('moves a whole holding from one goal to another at 100%', async () => {
    const a = await saveGoal(newGoal({ name: 'A' }), { h1: 100 });
    const b = await saveGoal(newGoal({ name: 'B' }), { h1: 100 });
    expect(sharesOf(holding('h1'))).toEqual({ [b.id]: 100 });
    expect(holding('h1').goalId).toBe(b.id);
    expect(sharesOf(holding('h1'))[a.id]).toBeUndefined();
  });

  it('lets a goal give its part back without touching the other', async () => {
    const a = await saveGoal(newGoal({ name: 'A' }), { h1: 60 });
    const b = await saveGoal(newGoal({ name: 'B' }), { h1: 40 });
    await saveGoal(newGoal({ name: 'B' }), {}, b.id);
    expect(sharesOf(holding('h1'))).toEqual({ [a.id]: 60 });
  });

  it('lets go of a share held by a goal that was deleted', async () => {
    put('holdings', goalHolding({ id: 'h3', goalId: null, goalShares: '{"gone":80}' }));
    const g = await saveGoal(newGoal(), { h3: 30 });
    expect(sharesOf(holding('h3'))).toEqual({ [g.id]: 30 });
  });

  it('never gives out more than a whole holding', async () => {
    const ids: string[] = [];
    for (const p of [70, 50, 90, 30]) ids.push((await saveGoal(newGoal(), { h1: p })).id);
    expect(Object.values(sharesOf(holding('h1'))).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);
    expect(sharesOf(holding('h1'))[ids[3]]).toBe(30);
  });
});

describe('what each goal then has', () => {
  it('counts each goal’s part of the holding’s value, adding up to the holding', async () => {
    // Priced: 100 units at ₹1,200 = ₹1,20,000. 60% and 40%.
    put('holdings', goalHolding({ id: 'priced', goalId: null, priceNow: 1_200_00, unit: 'unit' }));
    const a = await saveGoal(newGoal({ name: 'A' }), { priced: 60 });
    const b = await saveGoal(newGoal({ name: 'B' }), { priced: 40 });
    const trade = { id: 't1', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: 'x', deletedAt: null, deviceId: 'me', scope: 'household', holdingId: 'priced', side: 'buy', tradeDate: '2026-01-02', amount: 1_00_000_00, amountUnknown: 0, quantity: 100_000, unitPrice: 1_000_00, charges: 0, taxes: 0, refRate: null, refSource: null, txnId: null } as never;
    const summaries = summarizeHoldings(tables().holdings.filter((h) => h.id === 'priced'), [trade], []);
    expect(goalWorth(a, summaries).fromHoldings).toBe(72_000_00);
    expect(goalWorth(b, summaries).fromHoldings).toBe(48_000_00);
  });
});

describe('linkHoldings', () => {
  it('does nothing when nothing changes', async () => {
    const g = await saveGoal(newGoal(), { h1: 40 });
    mockWrites.length = 0;
    await linkHoldings(g.id, { h1: 40 });
    expect(mockWrites).toEqual([]);
  });
});
