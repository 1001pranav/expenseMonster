/** Saving, finishing and deleting groups (data/groups.ts), against an in-memory stand-in for db/repo. */
import { groupOf, groupSummary, withoutGroups } from '@/domain/groups';
import { monthTotals } from '@/domain/transactions';
import { DEFAULT_SETTINGS, EMPTY_TABLES, getState } from '@/db/store';
import { at, txn } from '../../domain/__tests__/fixtures';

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
      put(table, { scope: 'household', ...data, id: data.id ?? `${table}-${++mockN}`, createdAt: `2026-12-0${(++mockN % 9) + 1}T00:00:00.000Z`, updatedAt: String(++mockN), deletedAt: null, deviceId: 'me' }),
    update: async (table: string, id: string, patch: Record<string, unknown>) => put(table, { ...mockAll.get(`${table}:${id}`)!, ...patch, updatedAt: String(++mockN) }),
    remove: async (table: string, id: string) => void put(table, { ...mockAll.get(`${table}:${id}`)!, deletedAt: 'now' }),
    restore: async (table: string, id: string) => put(table, { ...mockAll.get(`${table}:${id}`)!, deletedAt: null }),
    findById: (table: string, id: string) => (id ? mockAll.get(`${table}:${id}`) : undefined),
  };
});

/* eslint-disable import/first */
import { deleteGroup, finishGroup, moveEntries, reopenGroup, restoreGroup, saveGroup, setEntriesGroup } from '../groups';
/* eslint-enable import/first */

const tables = () => getState().tables;
const trip = { name: '  Goa trip ', icon: 'airplane', startDate: '2026-12-20', endDate: '2026-12-24', budget: 40_000_00, note: '  ', people: null, collect: 1 as const, scope: 'household' as const };
/** An entry already saved, as the store holds it. */
const saved = (over: Parameters<typeof txn>[0]) => {
  const t = txn(over);
  mockAll.set(`transactions:${t.id}`, t as unknown as Record<string, unknown>);
  getState().putRow('transactions', t);
  return t;
};

beforeEach(() => {
  mockAll.clear();
  getState().setAll(EMPTY_TABLES, { deviceId: 'me', deviceName: 'Me', householdId: 'h', householdName: 'Home', selfMemberId: '', onboarded: true }, DEFAULT_SETTINGS);
});

describe('saving a group', () => {
  it('trims the name, drops an empty note, and starts unfinished', async () => {
    const g = await saveGroup(trip);
    expect(g).toMatchObject({ name: 'Goa trip', note: null, settledAt: null, budget: 40_000_00 });
    expect(tables().groups).toHaveLength(1);
  });

  it('refuses what it cannot save, and saves nothing', async () => {
    await expect(saveGroup({ ...trip, name: ' ' })).rejects.toThrow('Give it a name');
    await expect(saveGroup({ ...trip, endDate: '2026-12-01' })).rejects.toThrow('It ends before it starts');
    await expect(saveGroup({ ...trip, endDate: null })).rejects.toThrow('It needs both dates, or none');
    await expect(saveGroup({ ...trip, budget: 0 })).rejects.toThrow('The budget must be more than zero');
    expect(tables().groups).toHaveLength(0);
  });

  it('edits in place, keeping whether it was finished', async () => {
    const g = await saveGroup(trip);
    await finishGroup(g.id, '2026-12-26');
    const edited = await saveGroup({ ...trip, name: 'Goa', budget: null }, g.id);
    expect(edited).toMatchObject({ id: g.id, name: 'Goa', budget: null, settledAt: '2026-12-26' });
    expect(tables().groups).toHaveLength(1);
  });

  it('will not edit a group that is gone', async () => {
    await expect(saveGroup(trip, 'nope')).rejects.toThrow('That group no longer exists');
  });
});

describe('finishing and deleting', () => {
  it('finish and reopen', async () => {
    const g = await saveGroup(trip);
    expect((await finishGroup(g.id, '2026-12-26')).settledAt).toBe('2026-12-26');
    expect((await reopenGroup(g.id)).settledAt).toBeNull();
  });

  it('deleting leaves its entries alone, counted as in no group; undo brings it all back', async () => {
    const g = await saveGroup(trip);
    const meal = saved({ amount: 1_000_00, groupId: g.id, occurredAt: at('2026-12-21') });
    await deleteGroup(g.id);
    const t = tables().transactions.find((x) => x.id === meal.id)!;
    expect(t.groupId).toBe(g.id);
    expect(groupOf(t, tables().groups)).toBeNull();
    expect(withoutGroups(tables().transactions, tables().groups)).toHaveLength(1);
    // The month's spending never changed.
    expect(monthTotals(tables().transactions, '2026-12').expense).toBe(1_000_00);

    await restoreGroup(g.id);
    expect(groupOf(t, tables().groups)?.id).toBe(g.id);
    expect(groupSummary(tables().groups[0], tables().transactions).spent).toBe(1_000_00);
  });
});

describe('putting entries in a group', () => {
  it('moves only what needs moving, and counts it', async () => {
    const g = await saveGroup(trip);
    const a = saved({ occurredAt: at('2026-12-21') });
    const b = saved({ occurredAt: at('2026-12-22'), groupId: g.id });
    const gone = saved({ occurredAt: at('2026-12-22'), deletedAt: 'x' });
    expect(await setEntriesGroup([a.id, b.id, gone.id, 'missing'], g.id)).toBe(1);
    expect(tables().transactions.filter((t) => t.groupId === g.id).map((t) => t.id).sort()).toEqual([a.id, b.id].sort());
  });

  it('takes entries out with null', async () => {
    const g = await saveGroup(trip);
    const a = saved({ groupId: g.id });
    expect(await setEntriesGroup([a.id], null)).toBe(1);
    expect(tables().transactions[0].groupId).toBeNull();
  });

  it('refuses a group that does not exist, changing nothing', async () => {
    const a = saved({});
    await expect(setEntriesGroup([a.id], 'nope')).rejects.toThrow('That group no longer exists');
    expect(tables().transactions[0].groupId).toBeNull();
  });

  it('never changes an amount', async () => {
    const g = await saveGroup(trip);
    const a = saved({ amount: 777_00 });
    await setEntriesGroup([a.id], g.id);
    expect(tables().transactions[0]).toMatchObject({ amount: 777_00, groupId: g.id });
  });
});

describe('moveEntries', () => {
  const groupOfEntry = (id: string) => tables().transactions.find((t) => t.id === id)?.groupId;

  it('undo puts each entry back where it was: another group, a deleted one, or none', async () => {
    const goa = await saveGroup(trip);
    const coorg = await saveGroup({ ...trip, name: 'Coorg' });
    const old = await saveGroup({ ...trip, name: 'Old' });
    await deleteGroup(old.id);
    const fromGoa = saved({ groupId: goa.id });
    const fromOld = saved({ groupId: old.id });
    const loose = saved({});
    const already = saved({ groupId: coorg.id });
    const move = await moveEntries([fromGoa.id, fromOld.id, loose.id, already.id, 'missing'], coorg.id);
    expect(move.changed).toBe(3);
    expect([fromGoa, fromOld, loose, already].map((t) => groupOfEntry(t.id))).toEqual([coorg.id, coorg.id, coorg.id, coorg.id]);
    expect(await move.undo()).toBe(3);
    expect([fromGoa, fromOld, loose, already].map((t) => groupOfEntry(t.id))).toEqual([goa.id, old.id, null, coorg.id]);
  });

  it('taking out and undoing puts them back in the group', async () => {
    const goa = await saveGroup(trip);
    const a = saved({ groupId: goa.id });
    const move = await moveEntries([a.id], null);
    expect(groupOfEntry(a.id)).toBeNull();
    await move.undo();
    expect(groupOfEntry(a.id)).toBe(goa.id);
  });

  it('undo leaves an entry that was changed again since', async () => {
    const goa = await saveGroup(trip);
    const coorg = await saveGroup({ ...trip, name: 'Coorg' });
    const a = saved({});
    const move = await moveEntries([a.id], goa.id);
    await setEntriesGroup([a.id], coorg.id);
    expect(await move.undo()).toBe(0);
    expect(groupOfEntry(a.id)).toBe(coorg.id);
  });

  it('refuses a group that does not exist, changing nothing', async () => {
    const a = saved({});
    await expect(moveEntries([a.id], 'nope')).rejects.toThrow('That group no longer exists');
    expect(groupOfEntry(a.id)).toBeNull();
  });
});
