import { useMemo } from 'react';
import { buildCardLedger } from '@/domain/creditCard';
import { categoryUsage, pickerCategories } from '@/domain/categories';
import { cycleFor } from '@/domain/cycle';
import { todayYMD } from '@/domain/dates';
import { computeDues } from '@/domain/dues';
import { summarizeHoldings } from '@/domain/investments';
import type { Category, TableMap, TableName } from '@/domain/types';
import { paydayOf, useStore } from '@/db/store';

export const useTable = <K extends TableName>(name: K): TableMap[K][] => useStore((s) => s.tables[name] as TableMap[K][]);

/** Recomputed when the app comes back to the foreground on a new day (see root layout). */
export const useToday = () => {
  useStore((s) => s.version);
  return todayYMD();
};

/** The budget period holding today: from payday to the day before the next one (domain/cycle.ts). */
export function useCycle() {
  const today = useToday();
  const payday = usePayday();
  return useMemo(() => cycleFor(today, payday), [today, payday]);
}

/** The start day budgets use: 1 for calendar months, else the chosen payday (Settings › Budget period). */
export const usePayday = () => useStore((s) => paydayOf(s.settings));

export function useCategoryMap(): Map<string, Category> {
  const cats = useTable('categories');
  return useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats]);
}

/** How often each category was used lately: what "Most used first" ranks by (domain/categories.ts). */
export function useCategoryUsage(): Map<string, number> {
  const txns = useTable('transactions');
  return useMemo(() => categoryUsage(txns), [txns]);
}

/**
 * Categories for pickers: hidden ones left out (except `include`, the one already picked), ordered
 * most-used first or as arranged in Categories (Settings: categoryOrder).
 */
export function useSortedCategories(kind: Category['kind'], include?: string | null) {
  const cats = useTable('categories');
  const usage = useCategoryUsage();
  const order = useStore((s) => s.settings.categoryOrder);
  return useMemo(() => pickerCategories(cats, kind, order, usage, include), [cats, usage, kind, order, include]);
}

export function useConfirmed() {
  const txns = useTable('transactions');
  return useMemo(() => txns.filter((t) => t.status === 'confirmed'), [txns]);
}

export function usePending() {
  const txns = useTable('transactions');
  const bills = useTable('bills');
  return useMemo(() => ({ transactions: txns.filter((t) => t.status === 'pending'), bills: bills.filter((b) => b.status === 'draft') }), [txns, bills]);
}

export function useDues(horizonDays = 45) {
  const tables = useStore((s) => s.tables);
  const today = useToday();
  return useMemo(
    () =>
      computeDues(
        {
          loans: tables.loans,
          cards: tables.cards,
          cardOverrides: tables.card_overrides,
          billers: tables.billers,
          bills: tables.bills,
          policies: tables.policies,
          incomes: tables.incomes,
          transactions: tables.transactions,
          oneOffs: tables.one_offs,
        },
        today,
        horizonDays,
      ),
    [tables, today, horizonDays],
  );
}

export function useCardLedger(cardId: string | undefined) {
  const cards = useTable('cards');
  const txns = useTable('transactions');
  const overrides = useTable('card_overrides');
  const loans = useTable('loans');
  const today = useToday();
  return useMemo(() => {
    const card = cards.find((c) => c.id === cardId);
    return card ? { card, ledger: buildCardLedger(card, txns, overrides, today, undefined, loans) } : null;
  }, [cards, txns, overrides, loans, today, cardId]);
}

/** Every holding with its quantity, cost and value, worked out from its trades. */
export function useHoldingSummaries() {
  const holdings = useTable('holdings');
  const trades = useTable('trades');
  const txns = useTable('transactions');
  return useMemo(() => summarizeHoldings(holdings, trades, txns), [holdings, trades, txns]);
}

export const useMembers = () => useTable('members');
export const useSelfId = () => useStore((s) => s.identity.selfMemberId);
