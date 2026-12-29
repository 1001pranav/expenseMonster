import { addDays, diffDays, formatDay, isoToYMD, monthKey, parts, relativeDay, type YMD } from './dates';
import type { Paise } from './money';
import { costOf, expenseParts, isLive } from './transactions';
import type { Group, Transaction } from './types';

/**
 * Groups & travel (docs/GROUPS_AND_SPLITS_PLAN.md, phase 1). A group gathers entries that belong
 * together. There is one kind of group: a **trip** is simply a group with dates. While a group with
 * dates is on and **collects** (`collect`), new entries on the phones of the household members **in
 * it** (`people`) are put in it, visibly, one tap to take out. A group without dates, or one that
 * doesn't collect (a renovation over months), is only ever chosen by hand, or it would swallow every
 * entry. None of this changes how an entry counts: its spending is in the month and its category
 * budget like any other (decision 1); the group shows the same spending gathered.
 *
 * An entry can belong to a trip outside its dates: flights and hotels are booked weeks ahead. Those
 * count as spent "before" the trip, still in it.
 */

export const TRIP_ICON = 'airplane';
/** Icons a group can have; any group can have any of them. "Add a trip" starts on the plane. */
export const GROUP_ICONS = [TRIP_ICON, 'people', 'home', 'construct', 'gift', 'medkit', 'school', 'car', 'heart', 'briefcase', 'sparkles'] as const;

export const isTrip = (g: Pick<Group, 'startDate' | 'endDate'>): boolean => Boolean(g.startDate && g.endDate);
/** Offered in pickers and put on entries: not deleted, not finished. */
export const isOpen = (g: Pick<Group, 'deletedAt' | 'settledAt'>): boolean => !g.deletedAt && !g.settledAt;

export type GroupState = 'upcoming' | 'on' | 'over' | 'open' | 'finished';

/**
 * upcoming / on / over: a trip before, during and after its dates, not yet finished. open: a group
 * without dates, not finished. finished: settled by hand (settledAt).
 */
export function groupState(g: Pick<Group, 'startDate' | 'endDate' | 'settledAt'>, today: YMD): GroupState {
  if (g.settledAt) return 'finished';
  if (!g.startDate || !g.endDate) return 'open';
  if (today < g.startDate) return 'upcoming';
  if (today > g.endDate) return 'over';
  return 'on';
}

/**
 * Who's in a group: member ids, or null for the whole household (a group from before this was
 * recorded, or one with everyone ticked, so members who join later are in it). Unreadable or empty
 * means the whole household too: someone is always in a group.
 */
export function peopleOf(g: Pick<Group, 'people'>): string[] | null {
  if (!g.people) return null;
  let v: unknown;
  try {
    v = JSON.parse(g.people);
  } catch {
    return null;
  }
  if (!Array.isArray(v)) return null;
  const ids = [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0))];
  return ids.length ? ids : null;
}

/** What to store for who's in it: null when it's the whole household (or nobody was picked). */
export function peopleValue(ids: readonly string[], household: readonly string[]): string | null {
  const unique = [...new Set(ids.filter(Boolean))];
  const everyone = household.length > 0 && household.every((h) => unique.includes(h)) && unique.every((id) => household.includes(id));
  return !unique.length || everyone ? null : JSON.stringify(unique);
}

/**
 * Whether new entries on this phone go into the group by themselves while it's on: it has dates,
 * collects, and this phone's member is in it. `memberId` is this phone's member; without one (a
 * phone not set up as anyone yet) who's in it can't apply, so dates and `collect` decide.
 */
export function collectsFor(g: Pick<Group, 'startDate' | 'endDate' | 'collect' | 'people'>, memberId?: string | null): boolean {
  if (!isTrip(g) || g.collect === 0) return false;
  const people = peopleOf(g);
  return !people || !memberId || people.includes(memberId);
}

const joinNames = (xs: readonly string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * The line under "Collect entries on these dates" in the group form: what will go in by itself, and
 * from whose phones. `members` are the household's live members; `selfId` this phone's; `people`
 * as peopleOf() reads it (null = everyone); `during` the dates as shown ("18–22 Dec").
 */
export function collectLine(o: { name: string; collect: boolean; people: readonly string[] | null; during: string }, members: readonly { id: string; name: string }[], selfId: string): string {
  if (!o.collect) return `Nothing goes in by itself. Pick ${o.name.trim() || 'it'} on an entry to add it.`;
  const never = 'Bills, EMIs and transfers never do.';
  if (members.length < 2) return `New entries during ${o.during} go in by themselves. ${never}`;
  const ordered = [...members].sort((a, b) => (a.id === selfId ? -1 : b.id === selfId ? 1 : 0));
  const isIn = (m: { id: string }) => !o.people || o.people.includes(m.id);
  const inIt = ordered.filter(isIn);
  const out = ordered.filter((m) => !isIn(m));
  if (!inIt.length) return 'Nobody in your family is in it, so nothing goes in by itself.';
  if (!out.length) return `New entries on any family phone during ${o.during} go in by themselves. ${never}`;
  const whose = joinNames(inIt.map((m) => (m.id === selfId ? 'your' : `${m.name}’s`)));
  const phones = inIt.length > 1 ? 'phones' : 'phone';
  const left =
    out.length > 1
      ? `${joinNames(out.map((m) => (m.id === selfId ? 'You' : m.name)))} aren’t in it, so those phones don’t.`
      : out[0].id === selfId
        ? 'You aren’t in it, so your phone doesn’t.'
        : `${out[0].name} isn’t in it, so ${out[0].name}’s phone doesn’t.`;
  return `New entries on ${whose} ${phones} during ${o.during} go in by themselves. ${left}`;
}

/** Days a trip lasts, both ends included; null for a group without dates. */
export function tripDays(g: Pick<Group, 'startDate' | 'endDate'>): number | null {
  return g.startDate && g.endDate ? diffDays(g.endDate, g.startDate) + 1 : null;
}

function latestTrip(groups: readonly Group[], date: YMD, ok: (g: Group) => boolean): Group | null {
  let best: Group | null = null;
  for (const g of groups) {
    if (!isOpen(g) || !isTrip(g) || date < g.startDate! || date > g.endDate! || !ok(g)) continue;
    if (!best || g.startDate! > best.startDate! || (g.startDate === best.startDate && g.createdAt > best.createdAt)) best = g;
  }
  return best;
}

/**
 * An open group whose dates include `date`, whether or not it collects: listed first when picking a
 * group by hand. Overlapping trips (a work trip inside a holiday): the one that started latest,
 * being the more specific; then the one created last.
 */
export const tripOn = (groups: readonly Group[], date: YMD): Group | null => latestTrip(groups, date, () => true);

/**
 * The trip a new entry on `date`, logged on the phone of `memberId`, is put in: the latest one on
 * that day that collects for this phone (collectsFor). A trip that doesn't collect for it is skipped,
 * so a holiday still collects around a work trip that doesn't. Groups without dates never do.
 */
export const activeTrip = (groups: readonly Group[], date: YMD, memberId?: string | null): Group | null => latestTrip(groups, date, (g) => collectsFor(g, memberId));

/**
 * What can be put in a trip by itself (while it's on, or when the trip is added afterwards):
 * spending and card refunds. Never bill, loan, card or investment payments: rent paid while away
 * isn't part of the trip. By hand, anything can be put in a group.
 */
export function canJoinTrip(t: Pick<Transaction, 'type' | 'method' | 'linkType'>): boolean {
  if (t.linkType) return false;
  return t.type === 'expense' || (t.type === 'income' && t.method === 'card');
}

/**
 * The group chip on an entry. `auto`: put there because the entry is dated during a trip, so it
 * follows the date. Picked, or taken out, by hand (`auto` false): it stays, whatever the date; a
 * flight booked weeks ahead still belongs to the trip.
 */
export interface GroupPick {
  id: string | null;
  auto: boolean;
}

/** `memberId`: this phone's member (activeTrip). */
export const autoPick = (groups: readonly Group[], date: YMD, memberId?: string | null): GroupPick => ({ id: activeTrip(groups, date, memberId)?.id ?? null, auto: true });

/** After the entry's date changes. */
export const repick = (pick: GroupPick, groups: readonly Group[], date: YMD, memberId?: string | null): GroupPick => (pick.auto ? autoPick(groups, date, memberId) : pick);

/**
 * Where a new entry's chip starts. `carried` comes from Quick Add's "more details": undefined = it
 * was automatic there (so it still follows the date), '' = taken out by hand, an id = picked.
 */
export function startPick(groups: readonly Group[], date: YMD, carried?: string, memberId?: string | null): GroupPick {
  if (carried === undefined) return autoPick(groups, date, memberId);
  return { id: carried ? (groupOf({ groupId: carried }, groups)?.id ?? null) : null, auto: false };
}

/** The group a pick puts on the entry being saved: an automatic one only for what can join a trip. */
export const pickedGroup = (pick: GroupPick, t: Pick<Transaction, 'type' | 'method' | 'linkType'>): string | null => (pick.auto && !canJoinTrip(t) ? null : pick.id);

/** A capture (SMS, screenshot) on this phone, dated during a trip that collects for it, goes in it, the same as one typed in. */
export function captureGroup(t: Pick<Transaction, 'type' | 'method' | 'linkType' | 'occurredAt'>, groups: readonly Group[], memberId?: string | null): string | null {
  return canJoinTrip(t) ? (activeTrip(groups, isoToYMD(t.occurredAt), memberId)?.id ?? null) : null;
}

/** The live group an entry belongs to, or null (none, or its group was deleted). */
export function groupOf(t: Pick<Transaction, 'groupId'>, groups: readonly Group[]): Group | null {
  if (!t.groupId) return null;
  return groups.find((g) => g.id === t.groupId && !g.deletedAt) ?? null;
}

/**
 * Groups to offer on an entry dated `date`: open ones, the trip that's on first, then trips by how
 * close they are to the date, then groups without dates, newest first. `include` keeps the entry's
 * own group listed even once finished, so editing an old entry doesn't drop it.
 */
export function pickerGroups(groups: readonly Group[], date: YMD, include?: string | null): Group[] {
  const active = tripOn(groups, date);
  const shown = groups.filter((g) => !g.deletedAt && (isOpen(g) || g.id === include));
  const distance = (g: Group) => (!isTrip(g) ? Infinity : date < g.startDate! ? diffDays(g.startDate!, date) : date > g.endDate! ? diffDays(date, g.endDate!) : 0);
  return shown.sort((a, b) => {
    if (a.id === active?.id) return -1;
    if (b.id === active?.id) return 1;
    return distance(a) - distance(b) || b.createdAt.localeCompare(a.createdAt);
  });
}

export interface GroupLists {
  /** Trips on now, trips that ended but aren't finished, groups without dates. */
  current: Group[];
  /** Trips still to come, soonest first. */
  upcoming: Group[];
  /** Finished, most recently finished first. */
  past: Group[];
}

/** The Groups & travel screen's sections. */
export function groupLists(groups: readonly Group[], today: YMD): GroupLists {
  const live = groups.filter((g) => !g.deletedAt);
  const rank: Record<GroupState, number> = { on: 0, over: 1, open: 2, upcoming: 3, finished: 4 };
  const current = live
    .filter((g) => ['on', 'over', 'open'].includes(groupState(g, today)))
    .sort((a, b) => rank[groupState(a, today)] - rank[groupState(b, today)] || (b.startDate ?? '').localeCompare(a.startDate ?? '') || b.createdAt.localeCompare(a.createdAt));
  const upcoming = live.filter((g) => groupState(g, today) === 'upcoming').sort((a, b) => a.startDate!.localeCompare(b.startDate!));
  const past = live.filter((g) => g.settledAt).sort((a, b) => b.settledAt!.localeCompare(a.settledAt!) || b.createdAt.localeCompare(a.createdAt));
  return { current, upcoming, past };
}

/** "20–24 Dec", "28 Dec – 2 Jan", "28 Dec 2026 – 2 Jan 2027" across years; null without dates. */
export function tripDates(g: Pick<Group, 'startDate' | 'endDate'>, today?: YMD): string | null {
  if (!g.startDate || !g.endDate) return null;
  const a = parts(g.startDate);
  const b = parts(g.endDate);
  const thisYear = today ? parts(today).y : a.y;
  if (a.y !== b.y) return `${formatDay(g.startDate, { year: true })} – ${formatDay(g.endDate, { year: true })}`;
  const year = a.y !== thisYear;
  if (g.startDate === g.endDate) return formatDay(g.startDate, { year });
  if (a.m === b.m) return `${a.d}–${formatDay(g.endDate, { year })}`;
  return `${formatDay(g.startDate)} – ${formatDay(g.endDate, { year })}`;
}

/** "day 3 of 5" while a trip is on (finished or not), else null. */
export function tripProgress(g: Pick<Group, 'startDate' | 'endDate'>, today: YMD): string | null {
  if (!g.startDate || !g.endDate || today < g.startDate || today > g.endDate) return null;
  return `day ${diffDays(today, g.startDate) + 1} of ${tripDays(g)}`;
}

/** The line under a group's name: when it is, and where it stands. */
export function groupSubtitle(g: Group, today: YMD): string {
  const dates = tripDates(g, today);
  switch (groupState(g, today)) {
    case 'on':
      return `${dates} · ${tripProgress(g, today)}`;
    case 'upcoming':
      return `${dates} · starts ${relativeDay(g.startDate!, today).toLowerCase()}`;
    case 'over':
      return `${dates} · ended ${relativeDay(g.endDate!, today).toLowerCase()}`;
    case 'finished':
      return [dates, `finished ${formatDay(g.settledAt!, { year: parts(g.settledAt!).y !== parts(today).y })}`].filter(Boolean).join(' · ');
    default:
      return 'Ongoing';
  }
}

export interface GroupDraft {
  name: string;
  icon: string;
  startDate: YMD | null;
  endDate: YMD | null;
  budget: Paise | null;
  note: string | null;
  /** Stored as peopleValue() gives it. */
  people: string | null;
  collect: 0 | 1;
}

/** Why a group can't be saved as it is, or null. */
export function groupProblem(d: GroupDraft): string | null {
  if (!d.name.trim()) return 'Give it a name';
  if (Boolean(d.startDate) !== Boolean(d.endDate)) return 'It needs both dates, or none';
  if (d.startDate && d.endDate && d.endDate < d.startDate) return 'It ends before it starts';
  if (d.budget !== null && (!Number.isSafeInteger(d.budget) || d.budget <= 0)) return 'The budget must be more than zero';
  return null;
}

export interface GroupBudget {
  limit: Paise;
  spent: Paise;
  ratio: number;
  level: 'ok' | 'warn' | 'over';
}

export interface GroupSummary {
  /** Live entries in it, newest first: drafts and deleted ones left out. */
  entries: Transaction[];
  /** The household's share of its expenses, less card refunds in it: counted as Home counts spending. */
  spent: Paise;
  /** Money in that isn't a card refund (a cashback, something sold): shown, never netted off. */
  moneyIn: Paise;
  /** By category, biggest first, zeros left out. */
  byCategory: { categoryId: string; amount: Paise }[];
  /** Trips: every day of the trip, zeros included. Empty for a group without dates. */
  byDay: { date: YMD; amount: Paise }[];
  /** Trips: spent before the first day (bookings) and after the last. */
  before: Paise;
  after: Paise;
  /** By month, oldest first: for groups without dates and long trips. */
  byMonth: { month: string; amount: Paise }[];
  /** Trips: spent on the trip's days divided by its length. */
  perDay: Paise | null;
  budget: GroupBudget | null;
  /** Captures in it still waiting in Review: not counted until approved. */
  waiting: number;
}

/** What a group cost, and how. */
export function groupSummary(g: Group, txns: readonly Transaction[]): GroupSummary {
  const mine = txns.filter((t) => t.groupId === g.id && !t.deletedAt);
  const entries = mine.filter((t) => t.status === 'confirmed').sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const waiting = mine.filter((t) => t.status === 'pending').length;
  const trip = isTrip(g);
  const days = trip ? Array.from({ length: tripDays(g)! }, (_, i) => ({ date: addDays(g.startDate!, i), amount: 0 })) : [];
  const byCat = new Map<string, Paise>();
  const byMonth = new Map<string, Paise>();
  let spent = 0;
  let moneyIn = 0;
  let before = 0;
  let after = 0;
  for (const t of entries) {
    if (!isLive(t)) continue;
    const d = isoToYMD(t.occurredAt);
    let amount = 0;
    if (t.type === 'expense') {
      amount = costOf(t);
      for (const p of expenseParts(t)) byCat.set(p.categoryId, (byCat.get(p.categoryId) ?? 0) + p.amount);
    } else if (t.type === 'income' && t.method === 'card') {
      amount = -t.amount;
    } else if (t.type === 'income') {
      moneyIn += t.amount;
      continue;
    } else {
      continue;
    }
    spent += amount;
    byMonth.set(monthKey(d), (byMonth.get(monthKey(d)) ?? 0) + amount);
    if (trip) {
      if (d < g.startDate!) before += amount;
      else if (d > g.endDate!) after += amount;
      else days[diffDays(d, g.startDate!)].amount += amount;
    }
  }
  const onTrip = days.reduce((a, x) => a + x.amount, 0);
  const ratio = g.budget ? spent / g.budget : 0;
  return {
    entries,
    spent,
    moneyIn,
    byCategory: [...byCat].filter(([, a]) => a > 0).map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount),
    byDay: days,
    before,
    after,
    byMonth: [...byMonth].sort(([a], [b]) => a.localeCompare(b)).map(([month, amount]) => ({ month, amount })),
    perDay: trip ? Math.round(onTrip / days.length) : null,
    budget: g.budget ? { limit: g.budget, spent, ratio, level: ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok' } : null,
    waiting,
  };
}

/**
 * Entries dated within a trip that aren't in any live group: offered when a trip is added after the
 * fact ("Add 12 entries from these dates"). Only what it would have collected by itself: it must
 * collect, the entry must be paid by someone in it (or by nobody in particular), and only spending
 * and card refunds, never bill, loan or card payments (rent paid while away isn't part of the trip).
 */
export function entriesToAdd(g: Group, txns: readonly Transaction[], groups: readonly Group[]): Transaction[] {
  if (!isTrip(g) || g.collect === 0) return [];
  const live = new Set(groups.filter((x) => !x.deletedAt).map((x) => x.id));
  const people = peopleOf(g);
  return txns.filter((t) => {
    if (!isLive(t) || (t.groupId && live.has(t.groupId)) || !canJoinTrip(t)) return false;
    if (people && t.memberId && !people.includes(t.memberId)) return false;
    const d = isoToYMD(t.occurredAt);
    return d >= g.startDate! && d <= g.endDate!;
  });
}

/** Entries in no live group: what Insights compares when groups are left out. */
export function withoutGroups<T extends Pick<Transaction, 'groupId'>>(txns: readonly T[], groups: readonly Group[]): T[] {
  const live = new Set(groups.filter((g) => !g.deletedAt).map((g) => g.id));
  return txns.filter((t) => !t.groupId || !live.has(t.groupId));
}
