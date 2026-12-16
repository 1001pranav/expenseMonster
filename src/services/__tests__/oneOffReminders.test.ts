/**
 * The notification schedule the phone actually gets (services/notifications.ts rescheduleAll) for
 * one-time dues, with expo-notifications replaced by a recorder.
 */
import { DEFAULT_SETTINGS, EMPTY_TABLES, getState } from '@/db/store';
import { base, txn } from '../../domain/__tests__/fixtures';
import type { OneOff } from '@/domain/types';

const mockScheduled: { identifier?: string; content: { title: string; body: string; data: Record<string, string> }; trigger: { date: Date; channelId: string } }[] = [];
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: async () => ({ granted: true }),
  cancelAllScheduledNotificationsAsync: async () => void (mockScheduled.length = 0),
  scheduleNotificationAsync: async (r: never) => void mockScheduled.push(r),
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));
jest.mock('../diagnostics', () => ({ logFailure: () => {} }));
// The node preset maps react-native to react-native-web, which this app doesn't install.
jest.mock('react-native-web/dist/exports/Platform', () => ({ __esModule: true, default: { OS: 'android' } }), { virtual: true });

// Imported after the mocks.
/* eslint-disable import/first */
import { rescheduleAll } from '../notifications';
/* eslint-enable import/first */

const oneOff = (over: Partial<OneOff>): OneOff => ({
  ...base(),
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

function load(oneOffs: OneOff[], transactions = [txn({ amount: 1, occurredAt: '2026-01-01T00:00:00.000Z' })]) {
  getState().setAll({ ...EMPTY_TABLES, one_offs: oneOffs, transactions }, { deviceId: 'me', deviceName: 'Me', householdId: 'h', householdName: 'Home', selfMemberId: '', onboarded: true }, { ...DEFAULT_SETTINGS, reviewNudge: false });
}
const local = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.getHours()}:00`;
};

beforeEach(() => {
  mockScheduled.length = 0;
  jest.useFakeTimers({ now: new Date(2026, 8, 20, 8, 0) }); // 20 Sep 2026, 8 am local
});
afterEach(() => jest.useRealTimers());

it('schedules a lent-money reminder the day before and on the day, with Mark received / Snooze buttons', async () => {
  load([oneOff({ id: 'o1' })]);
  await rescheduleAll();
  expect(mockScheduled.map((r) => [r.identifier, local(r.trigger.date.toISOString()), r.content.title])).toEqual([
    ['oneoff:o1:1', '2026-09-24 9:00', 'Collect from Ravi expected tomorrow'],
    ['oneoff:o1:0', '2026-09-25 9:00', 'Collect from Ravi expected today'],
  ]);
  expect(mockScheduled[0].content).toMatchObject({ body: '₹2,000 · Goa trip share', data: { href: '/reminder/o1', dueKey: 'oneoff:o1' }, categoryIdentifier: 'due-in' });
  expect(mockScheduled[0].trigger.channelId).toBe('dues');
});

it('reminds about what is left after a part payment, and nothing once settled or closed', async () => {
  const paid = (amount: number) => txn({ type: 'transfer', amount, linkType: 'oneoff', linkId: 'o1' });
  load([oneOff({ id: 'o1' })], [paid(500_00)]);
  await rescheduleAll();
  expect(mockScheduled[0].content.body).toBe('₹1,500 · Goa trip share · got ₹500 of ₹2,000');

  load([oneOff({ id: 'o1' })], [paid(2_000_00)]);
  await rescheduleAll();
  expect(mockScheduled).toHaveLength(0);

  load([oneOff({ id: 'o1', closed: 1 })]);
  await rescheduleAll();
  expect(mockScheduled).toHaveLength(0);
});

it('keeps nagging about an overdue one: tonight, then 3, 7 and 14 days later', async () => {
  load([oneOff({ id: 'o1', kind: 'repay', person: 'Asha', name: 'Rent help', dueDate: '2026-09-10', upiId: 'asha@okbank' })]);
  await rescheduleAll();
  expect(mockScheduled.map((r) => local(r.trigger.date.toISOString()))).toEqual(['2026-09-20 19:00', '2026-09-23 19:00', '2026-09-27 19:00', '2026-10-04 19:00']);
  expect(mockScheduled[0].content.title).toBe('Overdue: Pay back Asha');
  // Money going out keeps Pay now / Mark paid.
  expect(mockScheduled[0].content).toMatchObject({ categoryIdentifier: 'due' });
});

it('schedules one far ahead only once it comes within two months', async () => {
  load([oneOff({ id: 'o1', dueDate: '2027-02-01' })]);
  await rescheduleAll();
  expect(mockScheduled).toHaveLength(0);
});
