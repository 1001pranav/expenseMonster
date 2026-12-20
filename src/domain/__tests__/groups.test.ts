/** Groups & travel (domain/groups.ts): when a trip is on, what it cost, and how groups are listed. */
import {
  activeTrip,
  autoPick,
  canJoinTrip,
  captureGroup,
  entriesToAdd,
  groupLists,
  groupOf,
  groupProblem,
  groupState,
  groupSubtitle,
  groupSummary,
  isOpen,
  isTrip,
  pickedGroup,
  pickerGroups,
  repick,
  startPick,
  tripDates,
  tripDays,
  tripProgress,
  withoutGroups,
  type GroupDraft,
} from '../groups';
import type { Group } from '../types';
import { at, base, txn } from './fixtures';

const group = (over: Partial<Group> = {}): Group => ({
  ...base(),
  name: 'Goa trip',
  icon: 'airplane',
  startDate: '2026-12-20',
  endDate: '2026-12-24',
  budget: null,
  settledAt: null,
  note: null,
  ...over,
});
const flat = (over: Partial<Group> = {}) => group({ name: 'Flat 4B', icon: 'home', startDate: null, endDate: null, ...over });
const shares = (mine: number, theirs: number) => JSON.stringify({ mode: 'exact', parts: [{ who: 'me', kind: 'member', amount: mine }, { who: 'r', kind: 'person', amount: theirs }] });

describe('kinds and states', () => {
  it('a trip has both dates; one date alone is not a trip', () => {
    expect(isTrip(group())).toBe(true);
    expect(isTrip(flat())).toBe(false);
    expect(isTrip(group({ endDate: null }))).toBe(false);
    expect(isTrip(group({ startDate: null }))).toBe(false);
  });

  it('is open until finished or deleted', () => {
    expect(isOpen(group())).toBe(true);
    expect(isOpen(group({ settledAt: '2026-12-26' }))).toBe(false);
    expect(isOpen(group({ deletedAt: 'x' }))).toBe(false);
  });

  it.each([
    ['2026-12-19', 'upcoming'],
    ['2026-12-20', 'on'],
    ['2026-12-22', 'on'],
    ['2026-12-24', 'on'],
    ['2026-12-25', 'over'],
  ] as const)('a 20–24 Dec trip on %s is %s', (today, state) => {
    expect(groupState(group(), today)).toBe(state);
  });

  it('finished beats dates; a group without dates is open', () => {
    expect(groupState(group({ settledAt: '2026-12-21' }), '2026-12-22')).toBe('finished');
    expect(groupState(flat(), '2026-12-22')).toBe('open');
    expect(groupState(flat({ settledAt: '2027-01-01' }), '2026-12-22')).toBe('finished');
  });

  it('trip length counts both ends, across months and leap days', () => {
    expect(tripDays(group())).toBe(5);
    expect(tripDays(group({ startDate: '2026-12-20', endDate: '2026-12-20' }))).toBe(1);
    expect(tripDays(group({ startDate: '2026-12-30', endDate: '2027-01-02' }))).toBe(4);
    expect(tripDays(group({ startDate: '2028-02-28', endDate: '2028-03-01' }))).toBe(3);
    expect(tripDays(flat())).toBeNull();
  });
});

describe('activeTrip: the trip new entries go into', () => {
  it('only a trip whose dates include the day, ends included', () => {
    const trip = group();
    expect(activeTrip([trip], '2026-12-20')).toBe(trip);
    expect(activeTrip([trip], '2026-12-24')).toBe(trip);
    expect(activeTrip([trip], '2026-12-19')).toBeNull();
    expect(activeTrip([trip], '2026-12-25')).toBeNull();
    expect(activeTrip([], '2026-12-22')).toBeNull();
  });

  it('never a group without dates, a finished trip or a deleted one', () => {
    expect(activeTrip([flat()], '2026-12-22')).toBeNull();
    expect(activeTrip([group({ settledAt: '2026-12-21' })], '2026-12-22')).toBeNull();
    expect(activeTrip([group({ deletedAt: 'x' })], '2026-12-22')).toBeNull();
  });

  it('of overlapping trips, the one that started latest, then the one added last', () => {
    const holiday = group({ id: 'holiday', startDate: '2026-12-15', endDate: '2026-12-31' });
    const work = group({ id: 'work', startDate: '2026-12-21', endDate: '2026-12-22' });
    expect(activeTrip([holiday, work], '2026-12-21')?.id).toBe('work');
    expect(activeTrip([work, holiday], '2026-12-21')?.id).toBe('work');
    expect(activeTrip([holiday, work], '2026-12-25')?.id).toBe('holiday');
    const twin = group({ id: 'twin', startDate: '2026-12-21', endDate: '2026-12-23', createdAt: '2026-12-01T00:00:00.000Z' });
    const older = group({ id: 'older', startDate: '2026-12-21', endDate: '2026-12-23', createdAt: '2026-11-01T00:00:00.000Z' });
    expect(activeTrip([twin, older], '2026-12-22')?.id).toBe('twin');
    expect(activeTrip([older, twin], '2026-12-22')?.id).toBe('twin');
  });
});

describe('groupOf', () => {
  const g = group({ id: 'g1' });
  it('the live group, or null for none, a deleted one or an unknown id', () => {
    expect(groupOf({ groupId: 'g1' }, [g])).toBe(g);
    expect(groupOf({ groupId: null }, [g])).toBeNull();
    expect(groupOf({ groupId: 'g1' }, [group({ id: 'g1', deletedAt: 'x' })])).toBeNull();
    expect(groupOf({ groupId: 'nope' }, [g])).toBeNull();
  });
});

describe('pickerGroups', () => {
  const on = group({ id: 'on', startDate: '2026-12-20', endDate: '2026-12-24' });
  const soon = group({ id: 'soon', startDate: '2027-01-10', endDate: '2027-01-12' });
  const later = group({ id: 'later', startDate: '2027-03-01', endDate: '2027-03-05' });
  const past = group({ id: 'past', startDate: '2026-11-01', endDate: '2026-11-03' });
  const flatOld = flat({ id: 'flatOld', createdAt: '2026-01-01T00:00:00.000Z' });
  const flatNew = flat({ id: 'flatNew', createdAt: '2026-06-01T00:00:00.000Z' });
  const done = group({ id: 'done', settledAt: '2026-11-05' });
  const gone = group({ id: 'gone', deletedAt: 'x' });
  const all = [flatOld, later, done, past, gone, soon, flatNew, on];

  it('the trip on that day first, then trips by how close, then groups without dates, newest first', () => {
    expect(pickerGroups(all, '2026-12-22').map((g) => g.id)).toEqual(['on', 'soon', 'past', 'later', 'flatNew', 'flatOld']);
  });

  it('a past date puts the trip nearest it first', () => {
    expect(pickerGroups(all, '2026-11-02').map((g) => g.id)[0]).toBe('past');
  });

  it('keeps the entry’s own group even when finished, but never a deleted one', () => {
    expect(pickerGroups(all, '2026-12-22', 'done').map((g) => g.id)).toContain('done');
    expect(pickerGroups(all, '2026-12-22', 'gone').map((g) => g.id)).not.toContain('gone');
    expect(pickerGroups(all, '2026-12-22', 'unknown')).toHaveLength(6);
  });

  it('does not reorder the list it was given', () => {
    const copy = [...all];
    pickerGroups(all, '2026-12-22');
    expect(all).toEqual(copy);
  });
});

describe('groupLists', () => {
  it('sorts groups into current, upcoming and past, leaving deleted ones out', () => {
    const today = '2026-12-22';
    const on = group({ id: 'on' });
    const over = group({ id: 'over', startDate: '2026-12-01', endDate: '2026-12-05' });
    const open = flat({ id: 'open' });
    const soon = group({ id: 'soon', startDate: '2027-01-10', endDate: '2027-01-12' });
    const sooner = group({ id: 'sooner', startDate: '2026-12-28', endDate: '2026-12-29' });
    const doneA = group({ id: 'doneA', settledAt: '2026-11-10' });
    const doneB = flat({ id: 'doneB', settledAt: '2026-12-01' });
    const gone = group({ id: 'gone', deletedAt: 'x' });
    const lists = groupLists([doneA, open, soon, gone, over, sooner, doneB, on], today);
    expect(lists.current.map((g) => g.id)).toEqual(['on', 'over', 'open']);
    expect(lists.upcoming.map((g) => g.id)).toEqual(['sooner', 'soon']);
    expect(lists.past.map((g) => g.id)).toEqual(['doneB', 'doneA']);
    expect(groupLists([], today)).toEqual({ current: [], upcoming: [], past: [] });
  });
});

describe('dates and subtitles', () => {
  it.each([
    [{ startDate: '2026-12-20', endDate: '2026-12-24' }, '20–24 Dec'],
    [{ startDate: '2026-12-20', endDate: '2026-12-20' }, '20 Dec'],
    [{ startDate: '2026-11-28', endDate: '2026-12-02' }, '28 Nov – 2 Dec'],
    [{ startDate: '2026-12-28', endDate: '2027-01-02' }, '28 Dec 2026 – 2 Jan 2027'],
    [{ startDate: '2025-05-01', endDate: '2025-05-04' }, '1–4 May 2025'],
    [{ startDate: null, endDate: null }, null],
  ])('%o reads %s', (dates, text) => {
    expect(tripDates(dates, '2026-12-22')).toBe(text);
  });

  it('says where each group stands', () => {
    expect(groupSubtitle(group(), '2026-12-22')).toBe('20–24 Dec · day 3 of 5');
    expect(groupSubtitle(group(), '2026-12-18')).toBe('20–24 Dec · starts in 2 days');
    expect(groupSubtitle(group(), '2026-12-19')).toBe('20–24 Dec · starts tomorrow');
    expect(groupSubtitle(group(), '2026-12-25')).toBe('20–24 Dec · ended yesterday');
    expect(groupSubtitle(group({ settledAt: '2026-12-26' }), '2027-01-03')).toBe('20–24 Dec 2026 · finished 26 Dec 2026');
    expect(groupSubtitle(flat(), '2026-12-22')).toBe('Ongoing');
    expect(groupSubtitle(flat({ settledAt: '2026-12-01' }), '2026-12-22')).toBe('finished 1 Dec');
  });
});

describe('groupProblem', () => {
  const ok: GroupDraft = { name: 'Goa trip', icon: 'airplane', startDate: '2026-12-20', endDate: '2026-12-24', budget: 40_000_00, note: null };

  it('accepts a trip, a one-day trip, and a group without dates or budget', () => {
    expect(groupProblem(ok)).toBeNull();
    expect(groupProblem({ ...ok, endDate: '2026-12-20' })).toBeNull();
    expect(groupProblem({ ...ok, startDate: null, endDate: null, budget: null })).toBeNull();
  });

  it.each([
    [{ name: '' }, 'Give it a name'],
    [{ name: '   ' }, 'Give it a name'],
    [{ endDate: null }, 'A trip needs both dates'],
    [{ startDate: null }, 'A trip needs both dates'],
    [{ endDate: '2026-12-19' }, 'The trip ends before it starts'],
    [{ budget: 0 }, 'The budget must be more than zero'],
    [{ budget: -100 }, 'The budget must be more than zero'],
    [{ budget: 10.5 }, 'The budget must be more than zero'],
  ] as const)('%o: %s', (change, problem) => {
    expect(groupProblem({ ...ok, ...change })).toBe(problem);
  });
});

describe('groupSummary', () => {
  const g = group({ id: 'goa', budget: 10_000_00 });
  const inGoa = (over: Parameters<typeof txn>[0]) => txn({ groupId: 'goa', categoryId: 'food', ...over });

  it('an empty trip: every day at zero, nothing spent', () => {
    const s = groupSummary(g, []);
    expect(s).toMatchObject({ entries: [], spent: 0, moneyIn: 0, before: 0, after: 0, perDay: 0, waiting: 0, byCategory: [], byMonth: [] });
    expect(s.byDay).toHaveLength(5);
    expect(s.byDay.every((d) => d.amount === 0)).toBe(true);
    expect(s.budget).toEqual({ limit: 10_000_00, spent: 0, ratio: 0, level: 'ok' });
  });

  it('counts only its own live entries; captures waiting are counted apart', () => {
    const s = groupSummary(g, [
      inGoa({ amount: 1_000_00, occurredAt: at('2026-12-21') }),
      txn({ amount: 9_000_00, occurredAt: at('2026-12-21') }), // no group
      txn({ amount: 9_000_00, groupId: 'other', occurredAt: at('2026-12-21') }),
      inGoa({ amount: 5_000_00, status: 'pending', occurredAt: at('2026-12-21') }),
      inGoa({ amount: 5_000_00, status: 'rejected', occurredAt: at('2026-12-21') }),
      inGoa({ amount: 5_000_00, deletedAt: 'x', occurredAt: at('2026-12-21') }),
    ]);
    expect(s.spent).toBe(1_000_00);
    expect(s.entries).toHaveLength(1);
    expect(s.waiting).toBe(1);
  });

  it('counts the household share, takes card refunds off, shows other money in apart, ignores transfers', () => {
    const s = groupSummary(g, [
      inGoa({ amount: 3_000_00, shares: shares(1_000_00, 2_000_00), occurredAt: at('2026-12-21') }),
      inGoa({ type: 'income', method: 'card', amount: 200_00, occurredAt: at('2026-12-22') }),
      inGoa({ type: 'income', method: 'bank', amount: 500_00, occurredAt: at('2026-12-22') }),
      inGoa({ type: 'transfer', amount: 4_000_00, occurredAt: at('2026-12-20') }),
    ]);
    expect(s.spent).toBe(800_00);
    expect(s.moneyIn).toBe(500_00);
    expect(s.entries).toHaveLength(4);
    expect(s.byDay.map((d) => d.amount)).toEqual([0, 1_000_00, -200_00, 0, 0]);
    // A refund belongs to no category.
    expect(s.byCategory).toEqual([{ categoryId: 'food', amount: 1_000_00 }]);
  });

  it('bookings before the trip and costs after it are in it, apart from its days', () => {
    const s = groupSummary(g, [
      inGoa({ amount: 12_000_00, categoryId: 'travel', occurredAt: at('2026-11-15') }), // flights
      inGoa({ amount: 2_000_00, occurredAt: at('2026-12-20') }),
      inGoa({ amount: 3_000_00, occurredAt: at('2026-12-24') }),
      inGoa({ amount: 500_00, occurredAt: at('2026-12-26') }),
    ]);
    expect(s).toMatchObject({ spent: 17_500_00, before: 12_000_00, after: 500_00 });
    expect(s.byDay[0].amount).toBe(2_000_00);
    expect(s.byDay[4].amount).toBe(3_000_00);
    // Per day counts the trip's own days only.
    expect(s.perDay).toBe(1_000_00);
    expect(s.byMonth).toEqual([
      { month: '2026-11', amount: 12_000_00 },
      { month: '2026-12', amount: 5_500_00 },
    ]);
    expect(s.byCategory).toEqual([
      { categoryId: 'travel', amount: 12_000_00 },
      { categoryId: 'food', amount: 5_500_00 },
    ]);
  });

  it('category splits, newest entries first', () => {
    const s = groupSummary(g, [
      inGoa({ id: 'old', amount: 1_000_00, occurredAt: at('2026-12-20') }),
      inGoa({ id: 'new', amount: 3_000_00, splits: JSON.stringify([{ categoryId: 'food', amount: 1_000_00 }, { categoryId: 'stay', amount: 2_000_00 }]), occurredAt: at('2026-12-22') }),
    ]);
    expect(s.entries.map((t) => t.id)).toEqual(['new', 'old']);
    expect(s.byCategory).toEqual([
      { categoryId: 'food', amount: 2_000_00 },
      { categoryId: 'stay', amount: 2_000_00 },
    ]);
  });

  it.each([
    [7_999_00, 'ok'],
    [8_000_00, 'warn'],
    [9_999_00, 'warn'],
    [10_000_00, 'over'],
    [15_000_00, 'over'],
  ] as const)('budget at %i paise spent is %s', (amount, level) => {
    expect(groupSummary(g, [inGoa({ amount, occurredAt: at('2026-12-21') })]).budget?.level).toBe(level);
  });

  it('more refunded than spent: negative, and under budget', () => {
    const s = groupSummary(g, [inGoa({ type: 'income', method: 'card', amount: 300_00, occurredAt: at('2026-12-21') })]);
    expect(s.spent).toBe(-300_00);
    expect(s.budget?.level).toBe('ok');
  });

  it('a group without dates: by month only, no days, no per-day figure', () => {
    const s = groupSummary(flat({ id: 'goa' }), [inGoa({ amount: 500_00, occurredAt: at('2026-10-01') }), inGoa({ amount: 700_00, occurredAt: at('2026-12-01') })]);
    expect(s).toMatchObject({ spent: 1_200_00, byDay: [], perDay: null, before: 0, after: 0, budget: null });
    expect(s.byMonth.map((m) => m.month)).toEqual(['2026-10', '2026-12']);
  });
});

describe('entriesToAdd: entries from a trip’s dates, for a trip added afterwards', () => {
  const g = group({ id: 'goa' });
  const other = group({ id: 'other', startDate: '2026-12-01', endDate: '2026-12-31' });
  const deleted = group({ id: 'deleted', deletedAt: 'x' });

  it('spending and card refunds within the dates, in no live group', () => {
    const picked = entriesToAdd(
      g,
      [
        txn({ id: 'meal', occurredAt: at('2026-12-21') }),
        txn({ id: 'firstDay', occurredAt: at('2026-12-20') }),
        txn({ id: 'lastDay', occurredAt: at('2026-12-24') }),
        txn({ id: 'refund', type: 'income', method: 'card', occurredAt: at('2026-12-22') }),
        txn({ id: 'orphan', groupId: 'deleted', occurredAt: at('2026-12-21') }),
        txn({ id: 'elsewhere', groupId: 'other', occurredAt: at('2026-12-21') }),
        txn({ id: 'before', occurredAt: at('2026-12-19') }),
        txn({ id: 'after', occurredAt: at('2026-12-25') }),
        txn({ id: 'salary', type: 'income', method: 'bank', occurredAt: at('2026-12-21') }),
        txn({ id: 'move', type: 'transfer', occurredAt: at('2026-12-21') }),
        txn({ id: 'rent', linkType: 'bill', linkId: 'b', occurredAt: at('2026-12-21') }),
        txn({ id: 'draft', status: 'pending', occurredAt: at('2026-12-21') }),
      ],
      [g, other, deleted],
    );
    expect(picked.map((t) => t.id)).toEqual(['meal', 'firstDay', 'lastDay', 'refund', 'orphan']);
  });

  it('nothing for a group without dates', () => {
    expect(entriesToAdd(flat(), [txn({ occurredAt: at('2026-12-21') })], [])).toEqual([]);
  });
});

describe('withoutGroups', () => {
  it('keeps entries in no live group: none, a deleted one, or one never received', () => {
    const groups = [group({ id: 'live' }), group({ id: 'gone', deletedAt: 'x' })];
    const kept = withoutGroups([{ groupId: null }, { groupId: 'live' }, { groupId: 'gone' }, { groupId: 'unknown' }], groups);
    expect(kept).toEqual([{ groupId: null }, { groupId: 'gone' }, { groupId: 'unknown' }]);
  });
});

describe('canJoinTrip: what goes in a trip by itself', () => {
  it.each([
    ['spending', { type: 'expense', method: 'upi', linkType: null }, true],
    ['spending on a card', { type: 'expense', method: 'card', linkType: null }, true],
    ['a card refund', { type: 'income', method: 'card', linkType: null }, true],
    ['money in to the bank (salary, a cashback)', { type: 'income', method: 'bank', linkType: null }, false],
    ['a transfer', { type: 'transfer', method: 'bank', linkType: null }, false],
    ['a settlement between family', { type: 'settlement', method: 'upi', linkType: null }, false],
    ['a bill paid', { type: 'expense', method: 'upi', linkType: 'bill' }, false],
    ['a loan EMI', { type: 'expense', method: 'bank', linkType: 'loan' }, false],
    ['an investment', { type: 'transfer', method: 'upi', linkType: 'investment' }, false],
  ] as const)('%s → %s', (_, t, expected) => {
    expect(canJoinTrip(t)).toBe(expected);
  });
});

describe('the group chip on an entry', () => {
  const goa = group({ id: 'goa' });
  const groups = [goa, flat({ id: 'flat' })];

  it('starts on the trip that is on, automatically', () => {
    expect(autoPick(groups, '2026-12-22')).toEqual({ id: 'goa', auto: true });
    expect(autoPick(groups, '2026-12-25')).toEqual({ id: null, auto: true });
    expect(autoPick([], '2026-12-22')).toEqual({ id: null, auto: true });
  });

  it('an automatic pick follows the date: out of the trip and back in', () => {
    const out = repick(autoPick(groups, '2026-12-22'), groups, '2026-12-25');
    expect(out).toEqual({ id: null, auto: true });
    expect(repick(out, groups, '2026-12-21')).toEqual({ id: 'goa', auto: true });
  });

  it('a pick by hand stays whatever the date: a flight booked weeks ahead is still the trip', () => {
    expect(repick({ id: 'goa', auto: false }, groups, '2026-11-02')).toEqual({ id: 'goa', auto: false });
    expect(repick({ id: 'flat', auto: false }, groups, '2026-12-22')).toEqual({ id: 'flat', auto: false });
  });

  it('taken out by hand stays out, even on a trip day', () => {
    expect(repick({ id: null, auto: false }, groups, '2026-12-22')).toEqual({ id: null, auto: false });
  });

  it('carried from Quick Add: automatic, taken out, or picked', () => {
    expect(startPick(groups, '2026-12-22')).toEqual({ id: 'goa', auto: true });
    expect(startPick(groups, '2026-12-22', '')).toEqual({ id: null, auto: false });
    expect(startPick(groups, '2026-12-25', 'goa')).toEqual({ id: 'goa', auto: false });
  });

  it('a carried group that has since been deleted, or never existed, is dropped', () => {
    expect(startPick([group({ id: 'goa', deletedAt: 'x' })], '2026-12-22', 'goa')).toEqual({ id: null, auto: false });
    expect(startPick(groups, '2026-12-22', 'nope')).toEqual({ id: null, auto: false });
  });

  it('saves an automatic trip only on what can join one; a pick by hand on anything', () => {
    const auto = { id: 'goa', auto: true };
    expect(pickedGroup(auto, { type: 'expense', method: 'upi', linkType: null })).toBe('goa');
    expect(pickedGroup(auto, { type: 'expense', method: 'upi', linkType: 'bill' })).toBeNull();
    expect(pickedGroup(auto, { type: 'income', method: 'bank', linkType: null })).toBeNull();
    expect(pickedGroup({ id: 'goa', auto: false }, { type: 'income', method: 'bank', linkType: null })).toBe('goa');
    expect(pickedGroup({ id: null, auto: false }, { type: 'expense', method: 'upi', linkType: null })).toBeNull();
  });
});

describe('captureGroup: a capture during a trip goes in it', () => {
  const groups = [group({ id: 'goa' })];
  it('by the date the payment was made, not when it was read', () => {
    expect(captureGroup(txn({ occurredAt: at('2026-12-22') }), groups)).toBe('goa');
    expect(captureGroup(txn({ occurredAt: at('2026-12-19') }), groups)).toBeNull();
    // Local days: the last night of the trip is in it, the early hours after it are not.
    expect(captureGroup(txn({ occurredAt: new Date(2026, 11, 24, 23, 30).toISOString() }), groups)).toBe('goa');
    expect(captureGroup(txn({ occurredAt: new Date(2026, 11, 25, 0, 30).toISOString() }), groups)).toBeNull();
  });

  it('never a bill, a loan payment, money in to the bank or a finished trip', () => {
    expect(captureGroup(txn({ occurredAt: at('2026-12-22'), linkType: 'bill', linkId: 'b' }), groups)).toBeNull();
    expect(captureGroup(txn({ occurredAt: at('2026-12-22'), type: 'income', method: 'bank' }), groups)).toBeNull();
    expect(captureGroup(txn({ occurredAt: at('2026-12-22'), type: 'income', method: 'card' }), groups)).toBe('goa');
    expect(captureGroup(txn({ occurredAt: at('2026-12-22') }), [group({ id: 'goa', settledAt: '2026-12-21' })])).toBeNull();
  });
});

describe('tripProgress', () => {
  it('counts the day while the trip is on, both ends included', () => {
    const g = group();
    expect(tripProgress(g, '2026-12-20')).toBe('day 1 of 5');
    expect(tripProgress(g, '2026-12-24')).toBe('day 5 of 5');
    expect(tripProgress(g, '2026-12-19')).toBeNull();
    expect(tripProgress(g, '2026-12-25')).toBeNull();
    expect(tripProgress(flat(), '2026-12-22')).toBeNull();
    expect(tripProgress(group({ startDate: '2026-12-22', endDate: '2026-12-22' }), '2026-12-22')).toBe('day 1 of 1');
  });
});
