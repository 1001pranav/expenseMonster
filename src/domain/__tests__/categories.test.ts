import { RECENT_ENTRIES, categoryBlocks, categoryRefs, categoryTree, categoryUsage, isEmpty, pickerCategories, reorderCategories, resplit } from '../categories';
import type { Category, Transaction } from '../types';

const cat = (id: string, sortOrder: number, p: Partial<Category> = {}): Category =>
  ({ id, name: id, icon: 'x', color: '#000', kind: 'expense', parentId: null, sortOrder, hidden: 0, deletedAt: null, ...p }) as Category;

const cats = [cat('food', 10), cat('fuel', 20), cat('swiggy', 5, { parentId: 'food' }), cat('travel', 30), cat('old', 40, { hidden: 1 }), cat('salary', 10, { kind: 'income' }), cat('gone', 50, { deletedAt: 'x' })];

describe('categoryTree', () => {
  it('orders top level by sortOrder with sub-categories under their parent', () => {
    expect(categoryTree(cats, 'expense').map((c) => c.id)).toEqual(['food', 'swiggy', 'fuel', 'travel', 'old']);
  });
});

describe('categoryUsage', () => {
  const entry = (categoryId: string | null, status: Transaction['status'] = 'confirmed') => ({ categoryId, status, deletedAt: null }) as Transaction;

  it('counts each category among the latest entries, captures waiting for a look included', () => {
    const usage = categoryUsage([entry('food'), entry('fuel', 'pending'), entry('food'), entry(null)]);
    expect([...usage]).toEqual([['food', 2], ['fuel', 1]]);
  });

  it(`stops after the latest ${RECENT_ENTRIES}, so old habits fade`, () => {
    const usage = categoryUsage([...Array.from({ length: RECENT_ENTRIES }, () => entry('food')), entry('fuel')]);
    expect(usage.get('food')).toBe(RECENT_ENTRIES);
    expect(usage.has('fuel')).toBe(false);
  });

  it('counts an investment bought as a use of Investments, a sale not at all', () => {
    const invest = (flags: string | null) => ({ type: 'transfer', linkType: 'investment', flags, categoryId: null, status: 'confirmed', deletedAt: null }) as Transaction;
    const usage = categoryUsage([invest(null), invest(null), invest('sale'), { ...entry(null), type: 'transfer' } as Transaction]);
    expect([...usage]).toEqual([['cat_invest', 2]]);
  });

  it("doesn't count a rejected capture, nor let it use up a place", () => {
    const usage = categoryUsage([entry('shopping', 'rejected'), ...Array.from({ length: RECENT_ENTRIES }, () => entry('food')), entry('fuel')]);
    expect(usage.has('shopping')).toBe(false);
    expect(usage.get('food')).toBe(RECENT_ENTRIES);
    expect(usage.has('fuel')).toBe(false);
  });
});

describe('pickerCategories', () => {
  const usage = new Map([['travel', 9], ['fuel', 3]]);

  it('leaves out hidden ones and sorts by use, keeping your order for ties', () => {
    expect(pickerCategories(cats, 'expense', 'usage', usage).map((c) => c.id)).toEqual(['travel', 'fuel', 'food', 'swiggy']);
  });

  it('keeps your order when you chose it', () => {
    expect(pickerCategories(cats, 'expense', 'manual', usage).map((c) => c.id)).toEqual(['food', 'swiggy', 'fuel', 'travel']);
  });

  it("still shows a hidden category an entry is already filed under", () => {
    expect(pickerCategories(cats, 'expense', 'manual', usage, 'old').map((c) => c.id)).toContain('old');
  });
});

describe('reorderCategories', () => {
  it('renumbers the group in its new order and returns only what changed', () => {
    expect(reorderCategories(cats, ['fuel', 'food', 'travel'])).toEqual([
      { id: 'fuel', sortOrder: 10 },
      { id: 'food', sortOrder: 20 },
    ]);
  });

  it('keeps a hidden sibling in its place, so moving past it is never a step that shows nothing', () => {
    const list = [cat('a', 10), cat('h', 20, { hidden: 1 }), cat('b', 30)];
    expect(reorderCategories(list, ['b', 'a'])).toEqual([
      { id: 'b', sortOrder: 10 },
      { id: 'a', sortOrder: 30 },
    ]);
  });

  it("orders sub-categories only among their parent's children", () => {
    const list = [cat('food', 10), cat('swiggy', 10, { parentId: 'food' }), cat('zomato', 20, { parentId: 'food' }), cat('fuel', 20)];
    expect(reorderCategories(list, ['zomato', 'swiggy', 'fuel'])).toEqual([
      { id: 'zomato', sortOrder: 10 },
      { id: 'swiggy', sortOrder: 20 },
    ]);
  });

  it('orders a sub-category whose parent was deleted with the top level, where the list shows it', () => {
    const list = [cat('a', 10), cat('orphan', 5, { parentId: 'gone' }), cat('gone', 1, { deletedAt: 'x' })];
    expect(reorderCategories(list, ['a', 'orphan'])).toEqual([{ id: 'orphan', sortOrder: 20 }]);
  });

  it('does nothing for ids it does not know', () => {
    expect(reorderCategories(cats, [])).toEqual([]);
    expect(reorderCategories(cats, ['nope', 'food'])).toEqual([]);
  });
});

describe('categoryBlocks', () => {
  it('lists each top-level category with its shown sub-categories, and a hidden one only while some of them show', () => {
    const list = [cat('food', 10, { hidden: 1 }), cat('swiggy', 5, { parentId: 'food' }), cat('fuel', 20), cat('old', 30, { hidden: 1 }), cat('kid', 1, { parentId: 'fuel', hidden: 1 })];
    expect(categoryBlocks(list, 'expense').map((b) => [b.head.id, b.children.map((c) => c.id)])).toEqual([
      ['food', ['swiggy']],
      ['fuel', []],
    ]);
  });
});

describe('categoryRefs and resplit', () => {
  const t = (p: Partial<Transaction>) => ({ deletedAt: null, categoryId: null, splits: null, ...p }) as Transaction;

  it('counts entries filed under it, including in splits, and what else points at it', () => {
    const refs = categoryRefs('food', {
      transactions: [t({ categoryId: 'food' }), t({ splits: JSON.stringify([{ categoryId: 'food', amount: 5 }, { categoryId: 'fuel', amount: 5 }]) }), t({ categoryId: 'food', deletedAt: 'x' })],
      budgets: [],
      rules: [],
      incomes: [],
      billers: [],
      categories: cats,
    });
    expect(refs).toMatchObject({ transactions: 2, children: 1 });
    expect(isEmpty(refs)).toBe(false);
  });

  it('moves split parts and merges parts that land in the same category', () => {
    const json = JSON.stringify([{ categoryId: 'swiggy', amount: 300 }, { categoryId: 'food', amount: 200 }]);
    expect(JSON.parse(resplit(json, 'swiggy', 'food')!)).toEqual([{ categoryId: 'food', amount: 500 }]);
    expect(resplit(json, 'fuel', 'food')).toBeNull();
  });
});
