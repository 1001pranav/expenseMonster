/**
 * Captures during a trip (data/actions.ts addCapture, domain/groups.ts captureGroup): a bank SMS for
 * a payment made while a trip is on waits in Review already in the trip, as an entry typed in then
 * would be. Only spending: money in to the bank, and anything outside the dates, stays out.
 */
import { DEFAULT_SETTINGS, EMPTY_TABLES, getState } from '@/db/store';
import type { Group } from '@/domain/types';

let mockN = 0;
jest.mock('@/db/repo', () => {
  const { getState: state } = jest.requireActual('@/db/store');
  const put = (table: string, row: Record<string, unknown>) => {
    state().putRow(table, row);
    return row;
  };
  return {
    insert: async (table: string, data: Record<string, unknown>) =>
      put(table, { scope: 'household', ...data, id: data.id ?? `${table}-${++mockN}`, createdAt: '2026-10-01T00:00:00Z', updatedAt: String(++mockN), deletedAt: null, deviceId: 'me' }),
    update: async () => undefined,
    findById: (table: string, id: string) => (state().tables[table] as { id: string }[]).find((r) => r.id === id),
    insertMany: async () => [],
    saveCaptureText: async () => undefined,
  };
});
jest.mock('../files', () => ({ saveAttachment: async () => null }));
jest.mock('../ocr', () => ({ recognizeText: async () => ({ text: '', prominent: [] }) }));
jest.mock('../diagnostics', () => ({ logFailure: () => undefined, logInfo: () => undefined }));

/* eslint-disable import/first */
import { captureText } from '../capture';
/* eslint-enable import/first */

const base = { createdAt: '2026-09-01T00:00:00Z', updatedAt: '', deletedAt: null, deviceId: 'me', scope: 'household' as const };
const group = (over: Partial<Group>): Group => ({ ...base, id: 'goa', name: 'Goa', icon: 'airplane', startDate: '2026-10-10', endDate: '2026-10-14', budget: null, settledAt: null, note: null, people: null, collect: 1, ...over });

function setup(groups: Group[]) {
  getState().setAll(
    { ...EMPTY_TABLES, groups },
    { deviceId: 'me', deviceName: 'Me', householdId: 'h', householdName: 'Home', selfMemberId: '', onboarded: true },
    DEFAULT_SETTINGS,
  );
}
const added = () => getState().tables.transactions.at(-1)!;
let ref = 425612345600;
/** A UPI debit on a given day (DD-MM-YY), each with its own reference so none is a duplicate. */
const debit = (day: string) => `Rs.500.00 debited for UPI to SWIGGY on ${day}. Ref ${++ref}`;

describe('a capture during a trip', () => {
  it('goes in the trip by the day it was paid', async () => {
    setup([group({})]);
    await captureText(debit('12-10-26'), 'VM-HDFCBK');
    expect(added()).toMatchObject({ status: 'pending', type: 'expense', groupId: 'goa' });
  });

  it('includes the first and last days', async () => {
    setup([group({})]);
    await captureText(debit('10-10-26'), 'VM-HDFCBK');
    expect(added().groupId).toBe('goa');
    await captureText(debit('14-10-26'), 'VM-HDFCBK');
    expect(added().groupId).toBe('goa');
  });

  it('stays out when paid before or after the trip', async () => {
    setup([group({})]);
    await captureText(debit('09-10-26'), 'VM-HDFCBK');
    expect(added().groupId).toBeNull();
    await captureText(debit('15-10-26'), 'VM-HDFCBK');
    expect(added().groupId).toBeNull();
  });

  it('never goes in a finished trip, a deleted one, or a group without dates', async () => {
    setup([group({ settledAt: '2026-10-11' }), group({ id: 'gone', deletedAt: 'x' }), group({ id: 'flat', startDate: null, endDate: null })]);
    await captureText(debit('12-10-26'), 'VM-HDFCBK');
    expect(added().groupId).toBeNull();
  });

  it('leaves money in to the bank out of the trip', async () => {
    setup([group({})]);
    await captureText(`Rs.25,000.00 credited to your A/c XX4321 on 12-10-26 by NEFT from ACME LTD. Ref ${++ref}`, 'VM-HDFCBK');
    expect(added()).toMatchObject({ type: 'income', groupId: null });
  });

  it('with no groups at all, nothing changes', async () => {
    setup([]);
    await captureText(debit('12-10-26'), 'VM-HDFCBK');
    expect(added().groupId).toBeNull();
  });
});
