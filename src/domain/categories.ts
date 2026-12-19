import { LEGACY_INVEST_CATEGORY, isInvestment, isInvestmentSale } from './investments';
import { parseSplits } from './transactions';
import type { Biller, Budget, Category, CategoryRule, RecurringIncome, Transaction } from './types';

/** How Quick Add and the forms order category chips (Settings: Categories). */
export type CategoryOrder = 'usage' | 'manual';

const live = (c: Category) => !c.deletedAt;

/** Top-level categories by their order, each followed by its sub-categories. */
export function categoryTree(cats: readonly Category[], kind: Category['kind']): Category[] {
  const mine = cats.filter((c) => live(c) && c.kind === kind).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const ids = new Set(mine.map((c) => c.id));
  // A sub-category whose parent is gone is shown as top-level rather than lost.
  const top = mine.filter((c) => !c.parentId || !ids.has(c.parentId));
  return top.flatMap((p) => [p, ...mine.filter((c) => c.parentId === p.id)]);
}

/** How many of the latest entries "Most used first" counts, so habits that changed months ago fade out. */
export const RECENT_ENTRIES = 400;

/**
 * How often each category was used lately, which "Most used first" ranks by: its share of the
 * latest RECENT_ENTRIES entries, newest first as the store keeps them. Rejected captures are
 * left out: turning one down isn't using its category.
 *
 * An investment bought counts as a use of Investments, though it's saved with no category (it's a
 * transfer, not spending): that tile is the way into the investment form from an expense, so it
 * should rank with how often investments are added.
 */
export function categoryUsage(txns: readonly Transaction[]): Map<string, number> {
  const usage = new Map<string, number>();
  let seen = 0;
  for (const t of txns) {
    if (seen === RECENT_ENTRIES) break;
    if (t.status === 'rejected') continue;
    seen++;
    const id = t.categoryId ?? (isInvestment(t) && !isInvestmentSale(t) ? LEGACY_INVEST_CATEGORY : null);
    if (id) usage.set(id, (usage.get(id) ?? 0) + 1);
  }
  return usage;
}

/**
 * Categories offered in pickers: hidden ones left out (unless it's the one already picked, so an
 * entry filed under a hidden category still shows it), ordered by use or by the user's order.
 */
export function pickerCategories(
  cats: readonly Category[],
  kind: Category['kind'],
  order: CategoryOrder,
  usage: ReadonlyMap<string, number>,
  include?: string | null,
): Category[] {
  const shown = categoryTree(cats, kind).filter((c) => !c.hidden || c.id === include);
  if (order === 'manual') return shown;
  // Stable: equal use keeps the user's order.
  return shown.map((c, i) => ({ c, i })).sort((a, b) => (usage.get(b.c.id) ?? 0) - (usage.get(a.c.id) ?? 0) || a.i - b.i).map((x) => x.c);
}

/** The group a category is ordered within: its parent's id, or null for the top level, as categoryTree places it. */
const groupOf = (c: Category, ids: ReadonlySet<string>) => (c.parentId && ids.has(c.parentId) ? c.parentId : null);

/** A top-level category and the sub-categories under it that pickers still offer. */
export interface CategoryBlock {
  head: Category;
  children: Category[];
}

/**
 * The Categories screen's list, in order: each top-level category with its shown sub-categories.
 * A hidden top-level category is listed only while some of its sub-categories still show, since its
 * place decides where they come in pickers; otherwise it waits under Hidden with the rest.
 */
export function categoryBlocks(cats: readonly Category[], kind: Category['kind']): CategoryBlock[] {
  const tree = categoryTree(cats, kind);
  const ids = new Set(tree.map((c) => c.id));
  const blocks: CategoryBlock[] = [];
  for (const c of tree) {
    if (groupOf(c, ids) !== null) continue;
    const children = tree.filter((k) => groupOf(k, ids) === c.id && !k.hidden);
    if (!c.hidden || children.length) blocks.push({ head: c, children });
  }
  return blocks;
}

/**
 * Categories of one group (the top level, or one parent's sub-categories) put in the order of
 * `ids`, as dragged on the Categories screen. Siblings not in `ids`, the hidden ones, keep their
 * places between them, so a move past one is never a step that shows nothing. Returns the new
 * sortOrder of every sibling whose order changed, renumbered in steps of 10.
 */
export function reorderCategories(cats: readonly Category[], ids: readonly string[]): { id: string; sortOrder: number }[] {
  const first = cats.find((c) => c.id === ids[0] && live(c));
  if (!first) return [];
  const tree = categoryTree(cats, first.kind);
  const known = new Set(tree.map((c) => c.id));
  const group = groupOf(first, known);
  const siblings = tree.filter((c) => groupOf(c, known) === group);
  const inGroup = new Set(siblings.map((c) => c.id));
  const listed = [...new Set(ids)].filter((id) => inGroup.has(id));
  const placed = new Set(listed);
  let k = 0;
  const next = siblings.map((c) => (placed.has(c.id) ? listed[k++] : c.id));
  const was = new Map(siblings.map((c) => [c.id, c.sortOrder]));
  return next.map((id, i) => ({ id, sortOrder: (i + 1) * 10 })).filter((x) => was.get(x.id) !== x.sortOrder);
}

export interface CategoryRefs {
  transactions: number;
  budgets: number;
  rules: number;
  incomes: number;
  billers: number;
  children: number;
}

/** What points at a category: deleting it would leave these filed under nothing. */
export function categoryRefs(
  id: string,
  t: { transactions: readonly Transaction[]; budgets: readonly Budget[]; rules: readonly CategoryRule[]; incomes: readonly RecurringIncome[]; billers: readonly Biller[]; categories: readonly Category[] },
): CategoryRefs {
  const count = <T extends { deletedAt: string | null }>(rows: readonly T[], hit: (r: T) => boolean) => rows.filter((r) => !r.deletedAt && hit(r)).length;
  return {
    transactions: count(t.transactions, (x) => x.categoryId === id || parseSplits(x.splits).some((s) => s.categoryId === id)),
    budgets: count(t.budgets, (x) => x.categoryId === id),
    rules: count(t.rules, (x) => x.categoryId === id),
    incomes: count(t.incomes, (x) => x.categoryId === id),
    billers: count(t.billers, (x) => x.categoryId === id),
    children: count(t.categories, (x) => x.parentId === id),
  };
}

export const isEmpty = (r: CategoryRefs) => Object.values(r).every((n) => n === 0);

/** A transaction's splits with one category replaced by another (null if nothing changed). */
export function resplit(json: string | null, from: string, to: string): string | null {
  const splits = parseSplits(json);
  if (!splits.some((s) => s.categoryId === from)) return null;
  // Two parts that end up in the same category become one.
  const merged = new Map<string, number>();
  for (const s of splits) {
    const k = s.categoryId === from ? to : s.categoryId;
    merged.set(k, (merged.get(k) ?? 0) + s.amount);
  }
  return JSON.stringify([...merged].map(([categoryId, amount]) => ({ categoryId, amount })));
}
