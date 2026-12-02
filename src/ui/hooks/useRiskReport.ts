import { useMemo } from 'react';
import { formatINR, type FormatOptions, type Paise } from '@/domain/money';
import { assessRisks, type RiskReport } from '@/domain/risks';
import { useStore } from '@/db/store';
import { useHoldingSummaries, useMembers, usePayday, useTable, useToday } from '@/data/hooks';

/** The risk check on the household's current data (domain/risks.ts). Honours "Hide amounts". */
export function useRiskReport(): RiskReport {
  const today = useToday();
  const payday = usePayday();
  const hidden = useStore((s) => s.settings.hideAmounts);
  const transactions = useTable('transactions');
  const loans = useTable('loans');
  const cards = useTable('cards');
  const cardOverrides = useTable('card_overrides');
  const billers = useTable('billers');
  const bills = useTable('bills');
  const policies = useTable('policies');
  const incomes = useTable('incomes');
  const budgets = useTable('budgets');
  const goals = useTable('goals');
  const members = useMembers();
  const summaries = useHoldingSummaries();

  return useMemo(() => {
    const money = (p: Paise, opts?: FormatOptions) => (hidden ? '₹ ••••' : formatINR(p, opts));
    return assessRisks({ transactions, loans, cards, cardOverrides, billers, bills, policies, incomes, budgets, payday, goals, summaries, members }, today, money);
  }, [hidden, transactions, loans, cards, cardOverrides, billers, bills, policies, incomes, budgets, payday, goals, summaries, members, today]);
}
