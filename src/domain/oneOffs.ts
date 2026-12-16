import { diffDays, type YMD } from './dates';
import { formatINR, type Paise } from './money';
import type { OneOff, OneOffKind, Transaction } from './types';

/**
 * One-time dues: a payment to make once, money borrowed to give back, money lent to get back.
 *
 * Paying (or receiving) one is a transaction with linkType 'oneoff', linkId = the due. Part payments
 * add up; the due is settled when they reach its amount, or when closed by hand.
 *
 * How the money counts: a one-time payment is spending (an expense in its category). Borrowed and lent
 * money only moves between people, so both the money that changes hands at the start and the money
 * that comes back are transfers: never spending, never income.
 */

export const ONE_OFF_KINDS: { kind: OneOffKind; label: string; hint: string; icon: string; incoming: boolean }[] = [
  { kind: 'pay', label: 'A payment', hint: 'Something to pay once, like the plumber or a deposit', icon: 'receipt-outline', incoming: false },
  { kind: 'collect', label: 'Money I lent', hint: 'Someone owes you: get reminded to collect it', icon: 'arrow-down-circle-outline', incoming: true },
  { kind: 'repay', label: 'Money I borrowed', hint: 'You owe someone: get reminded to pay it back', icon: 'arrow-up-circle-outline', incoming: false },
];
export const oneOffMeta = (kind: OneOffKind) => ONE_OFF_KINDS.find((k) => k.kind === kind) ?? ONE_OFF_KINDS[0];

/** Choices for "Remind me": days before the due date. A reminder on the day always comes too. */
export const REMIND_OPTIONS: { days: number; label: string }[] = [
  { days: 0, label: 'On the day' },
  { days: 1, label: '1 day before' },
  { days: 3, label: '3 days before' },
  { days: 7, label: 'A week before' },
];

/**
 * Once late, remind again this many days after the first late reminder, until settled: money lent is
 * easy to forget when the app isn't opened (the schedule is rebuilt each time it is).
 */
export const LATE_REPEAT_DAYS = [0, 3, 7, 14];

/** Payments made against a due (live, confirmed), the money given at the start excluded. */
export function oneOffPayments(o: Pick<OneOff, 'id' | 'startTxnId'>, transactions: readonly Transaction[]): Transaction[] {
  return transactions.filter((t) => !t.deletedAt && t.status === 'confirmed' && t.linkType === 'oneoff' && t.linkId === o.id && t.id !== o.startTxnId);
}

export type OneOffState = 'settled' | 'overdue' | 'due' | 'upcoming';

export interface OneOffView {
  item: OneOff;
  paid: Paise;
  remaining: Paise;
  state: OneOffState;
  /** Days until due (negative when late). */
  daysToDue: number;
  incoming: boolean;
}

export function viewOneOff(o: OneOff, transactions: readonly Transaction[], today: YMD): OneOffView {
  const paid = oneOffPayments(o, transactions).reduce((a, t) => a + t.amount, 0);
  const remaining = Math.max(0, o.amount - paid);
  const daysToDue = diffDays(o.dueDate, today);
  const state: OneOffState = o.closed || remaining <= 0 ? 'settled' : daysToDue < 0 ? 'overdue' : daysToDue <= 7 ? 'due' : 'upcoming';
  return { item: o, paid, remaining, state, daysToDue, incoming: o.kind === 'collect' };
}

/** Title shown on Plan and in reminders. */
export function oneOffTitle(o: Pick<OneOff, 'kind' | 'name' | 'person'>): string {
  const person = o.person?.trim();
  const name = o.name.trim();
  if (o.kind === 'collect') return person ? `Collect from ${person}` : `Collect: ${name}`;
  if (o.kind === 'repay') return person ? `Pay back ${person}` : `Pay back: ${name}`;
  return person && person.toLowerCase() !== name.toLowerCase() ? `${name} · ${person}` : name;
}

/** One line under the title: what it's for and how much is already settled. */
export function oneOffSubtitle(v: OneOffView): string {
  const o = v.item;
  const what = o.kind === 'pay' ? 'One-time payment' : o.person?.trim() ? o.name.trim() : o.kind === 'collect' ? 'Money lent' : 'Money borrowed';
  if (!v.paid) return what;
  return `${what} · ${o.kind === 'collect' ? 'got' : 'paid'} ${formatPart(v.paid)} of ${formatPart(o.amount)}`;
}

const formatPart = (p: Paise) => formatINR(p, { decimals: 'auto' });

/** How a payment against the due is booked: type and category. */
export function settlementShape(o: Pick<OneOff, 'kind' | 'categoryId'>, fallbackCategory: string): { type: Transaction['type']; categoryId: string | null } {
  if (o.kind === 'pay') return { type: 'expense', categoryId: o.categoryId ?? fallbackCategory };
  return { type: 'transfer', categoryId: null };
}
