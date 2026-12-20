import { addDays, daysInMonth, fromParts, isoToYMD, monthKey, parts, type YMD } from './dates';
import type { Paise } from './money';
import type { CategoryRule, Transaction } from './types';

export interface Split {
  categoryId: string;
  amount: Paise;
}

export function parseSplits(json: string | null): Split[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((s) => s && typeof s.categoryId === 'string' && Number.isInteger(s.amount)) : [];
  } catch {
    return [];
  }
}

export const isLive = (t: Transaction) => !t.deletedAt && t.status === 'confirmed';

// ── the household's share: what spending counts ──────────────────────────────

/** One person's part of an entry's cost (docs/GROUPS_AND_SPLITS_PLAN.md §3). */
export interface SharePart {
  /** A household member's id, or a person's: someone outside the household. */
  who: string;
  kind: 'member' | 'person';
  amount: Paise;
  /** In "shares" mode, how many: kept to reopen the form as entered. The maths reads `amount` only. */
  weight?: number;
}

export interface Shares {
  mode: 'equal' | 'exact' | 'shares';
  parts: SharePart[];
}

const SHARE_MODES: Shares['mode'][] = ['equal', 'exact', 'shares'];

/**
 * An entry's shares, if they can be trusted: at least one part, each a whole number of paise, and
 * together exactly the entry's amount. Anything else is null, and the whole amount counts as the
 * household's: spending is never made smaller by a broken record.
 */
export function parseShares(json: string | null | undefined, amount: Paise): Shares | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json);
    const parts: unknown = v?.parts;
    if (!Array.isArray(parts) || !parts.length) return null;
    const ok = parts.every((p) => p && typeof p.who === 'string' && p.who !== '' && (p.kind === 'member' || p.kind === 'person') && Number.isInteger(p.amount) && p.amount >= 0);
    if (!ok || parts.reduce((a: number, p: SharePart) => a + p.amount, 0) !== amount) return null;
    return { mode: SHARE_MODES.includes(v.mode) ? v.mode : 'exact', parts: parts as SharePart[] };
  } catch {
    return null;
  }
}

/**
 * What an entry cost the household: the parts of its household members when it was shared with
 * people outside it, else its whole amount. Spending, budgets and every graph count this; card
 * statements, balances and duplicate checks keep the amount that actually moved.
 */
export function costOf(t: Pick<Transaction, 'amount' | 'shares'>): Paise {
  const s = parseShares(t.shares, t.amount);
  return s ? s.parts.reduce((a, p) => a + (p.kind === 'member' ? p.amount : 0), 0) : t.amount;
}

/**
 * An expense's cost by category: its category splits (or its one category), scaled to the
 * household's share and still exact to the paisa (largest remainder). What budgets, Insights and
 * category graphs add up.
 */
export function expenseParts(t: Pick<Transaction, 'amount' | 'categoryId' | 'splits' | 'shares'>): Split[] {
  const splits = parseSplits(t.splits);
  const parts = splits.length ? splits : [{ categoryId: t.categoryId ?? 'uncategorised', amount: t.amount }];
  const cost = costOf(t);
  if (cost === t.amount || !t.amount) return parts;
  const exact = parts.map((p) => (p.amount * cost) / t.amount);
  const out = exact.map(Math.floor);
  let left = Math.round(exact.reduce((a, x) => a + x, 0)) - out.reduce((a, x) => a + x, 0);
  const byRemainder = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of byRemainder) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return parts.map((p, i) => ({ categoryId: p.categoryId, amount: out[i] }));
}

export interface MonthTotals {
  income: Paise;
  expense: Paise;
  /** income − expense: what wasn't spent (whatever was invested counts as saved). */
  net: Paise;
  cardSpend: Paise;
  /** Put into investments minus taken out by selling (negative when more was taken out). */
  invested: Paise;
}

/**
 * Income and expense for a month. Transfers (incl. credit-card bill payments) and
 * settlements are excluded: they move money between your own pockets / people.
 * Card refunds (income on a card) reduce expense instead of counting as income.
 * Investments are transfers too (into something you still own): counted separately as invested,
 * and a sale's proceeds as taken out, never as income.
 */
export function monthTotals(transactions: Transaction[], month: string, uptoDay = 31): MonthTotals {
  const { income, expense, net, cardSpend, invested } = totalsWhere(transactions, (d) => monthKey(d) === month && Number(d.slice(8)) <= uptoDay);
  return { income, expense, net, cardSpend, invested };
}

/** The same totals between two days, both included (a payday budget period). */
export function rangeTotals(transactions: Transaction[], from: YMD, to: YMD): MonthTotals {
  const { income, expense, net, cardSpend, invested } = totalsWhere(transactions, (d) => d >= from && d <= to);
  return { income, expense, net, cardSpend, invested };
}

/** The same totals for one day (the Home "Spent today"), plus how many payments made it up. */
export function dayTotals(transactions: Transaction[], day: YMD): MonthTotals & { payments: number } {
  return totalsWhere(transactions, (d) => d === day);
}

function totalsWhere(transactions: Transaction[], within: (day: YMD) => boolean): MonthTotals & { payments: number } {
  let income = 0;
  let expense = 0;
  let cardSpend = 0;
  let invested = 0;
  let payments = 0;
  for (const t of transactions) {
    if (!isLive(t) || !within(isoToYMD(t.occurredAt))) continue;
    if (t.type === 'expense') {
      payments++;
      expense += costOf(t);
      // What went on cards is what the cards were charged: the statement shows the whole amount.
      if (t.method === 'card') cardSpend += t.amount;
    } else if (t.type === 'income') {
      if (t.method === 'card') expense -= t.amount;
      else income += t.amount;
    } else if (t.type === 'transfer' && t.linkType === 'investment') {
      invested += flagsOf(t).includes('sale') ? -t.amount : t.amount;
    }
  }
  return { income, expense, net: income - expense, cardSpend, invested, payments };
}

/** Expense per day for the last `days` days ending `today` (oldest first). */
export function dailySpend(transactions: Transaction[], today: YMD, days: number): { date: YMD; amount: Paise }[] {
  const start = addDays(today, -(days - 1));
  const map = new Map<YMD, Paise>();
  for (const t of transactions) {
    if (!isLive(t) || t.type !== 'expense') continue;
    const d = isoToYMD(t.occurredAt);
    if (d < start || d > today) continue;
    map.set(d, (map.get(d) ?? 0) + costOf(t));
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(start, i);
    return { date, amount: map.get(date) ?? 0 };
  });
}

/** Spending on each day of `month` (the Insights heat map), first day first: expenses, household share, as dailySpend. */
export function monthDailySpend(transactions: readonly Transaction[], month: string): { date: YMD; amount: Paise }[] {
  const { y, m } = parts(`${month}-01`);
  const days = Array.from({ length: daysInMonth(y, m) }, (_, i) => ({ date: fromParts(y, m, i + 1), amount: 0 }));
  for (const t of transactions) {
    if (!isLive(t) || t.type !== 'expense') continue;
    const d = isoToYMD(t.occurredAt);
    if (monthKey(d) === month) days[Number(d.slice(8)) - 1].amount += costOf(t);
  }
  return days;
}

export interface DayGroup {
  date: YMD;
  items: Transaction[];
  /** Spent that day, as Home counts it: the household's share of an entry shared with others. */
  out: Paise;
  in: Paise;
}

/** Entries grouped by local day for the Activity list, in the order given (a new group whenever the day changes). */
export function groupByDay(txns: readonly Transaction[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const t of txns) {
    const d = isoToYMD(t.occurredAt);
    let g = groups[groups.length - 1];
    if (!g || g.date !== d) {
      g = { date: d, items: [], out: 0, in: 0 };
      groups.push(g);
    }
    g.items.push(t);
    if (t.status === 'confirmed' && t.type === 'expense') g.out += costOf(t);
    if (t.status === 'confirmed' && t.type === 'income') g.in += t.amount;
  }
  return groups;
}

/** Totals for each of the last `count` months ending at `month` (oldest first). */
export function monthlySeries(transactions: Transaction[], month: string, count: number): ({ month: string } & MonthTotals)[] {
  const [y, m] = month.split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const total = y * 12 + (m - 1) - (count - 1 - i);
    const key = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
    return { month: key, ...monthTotals(transactions, key) };
  });
}

/** Suggest a category from learned merchant/VPA rules (longest matching pattern wins). */
export function suggestCategory(text: string, rules: CategoryRule[]): string | null {
  const t = text.toLowerCase();
  const hit = rules
    .filter((r) => !r.deletedAt && r.pattern && r.categoryId && t.includes(r.pattern))
    .sort((a, b) => b.pattern.length - a.pattern.length)[0];
  return hit?.categoryId ?? null;
}

/**
 * Keys that identify the same payee across name spellings and UPI IDs: "MC DONALDS", "McDonald's"
 * and "mcdonalds.27312402@hdfcbank" all share "mcdonalds".
 */
export function payeeKeys(payee: string | null, vpa: string | null): string[] {
  const keys = new Set<string>();
  const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  const name = letters(payee ?? '');
  if (name.length >= 4) keys.add(`n:${name}`);
  if (vpa) {
    const v = vpa.toLowerCase();
    keys.add(`v:${v}`);
    // The readable part of a merchant VPA ("mcdonalds" in "mcdonalds.27312402@hdfcbank"), not a phone number.
    const local = letters(v.split('@')[0].split(/[.\-_]/)[0]);
    if (local.length >= 4 && !['paytm', 'phonepe', 'gpay', 'upi', 'bhim'].includes(local)) keys.add(`n:${local}`);
  }
  return [...keys];
}

export interface CategoryChoice {
  categoryId: string;
  /** Approved transactions with this payee filed under this category. */
  count: number;
  lastAt: string;
}

/**
 * The categories this payee was filed under before, most used first (most recent on a tie). Two or
 * more entries means the user has filed them differently, so both are offered.
 */
export function categoryHistory(payee: string | null, vpa: string | null, type: Transaction['type'], txns: Transaction[], excludeId?: string): CategoryChoice[] {
  const keys = new Set(payeeKeys(payee, vpa));
  if (!keys.size) return [];
  const byCategory = new Map<string, CategoryChoice>();
  for (const t of txns) {
    if (t.id === excludeId || t.deletedAt || t.status !== 'confirmed' || t.type !== type || !t.categoryId) continue;
    if (!payeeKeys(t.payee, t.vpa).some((k) => keys.has(k))) continue;
    const c = byCategory.get(t.categoryId) ?? { categoryId: t.categoryId, count: 0, lastAt: '' };
    c.count++;
    if (t.occurredAt > c.lastAt) c.lastAt = t.occurredAt;
    byCategory.set(t.categoryId, c);
  }
  return [...byCategory.values()].sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt));
}

/** Key used to learn a rule from a payee/VPA: "swiggy" from "Swiggy Ltd", "zomato" from "zomato@hdfcbank". */
export function ruleKey(payee: string | null, vpa: string | null): string | null {
  const source = (vpa?.split('@')[0] || payee || '').toLowerCase();
  const word = source
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .find((w) => w.length >= 4 && !/^\d+$/.test(w) && !['paytm', 'upi', 'pay', 'payment', 'ltd', 'private', 'limited'].includes(w));
  return word ?? null;
}

export const flagsOf = (t: Pick<Transaction, 'flags'>): string[] => (t.flags ? t.flags.split(',').filter(Boolean) : []);

/**
 * Fair month-over-month change: a month in progress is compared with the same number of
 * days of the previous month (1–10 Oct vs 1–10 Sep), not with all of September.
 */
export function comparableChange(current: Paise, previous: Paise): number | null {
  if (!previous) return null;
  return (current - previous) / previous;
}

/**
 * A capture clear enough to save without asking: the amount was read with its ₹ sign (or typed),
 * the payee was found and already has a category, a card payment knows which card, it isn't a
 * possible duplicate, and the payment wasn't pending. Anything else waits in Review.
 */
export function isClearCapture(t: Pick<Transaction, 'status' | 'confidence' | 'payee' | 'categoryId' | 'flags' | 'amount'> & Partial<Pick<Transaction, 'method' | 'cardId'>>): boolean {
  if (t.status !== 'pending' || !t.amount || !t.payee?.trim() || !t.categoryId) return false;
  if (t.method === 'card' && !t.cardId) return false;
  if ((t.confidence ?? 0) < 0.8) return false;
  const flags = (t.flags ?? '').split(',');
  return !flags.some((f) => f.startsWith('duplicate') || f === 'amount-unsure' || f === 'payment-pending' || f.startsWith('card-hint:'));
}
