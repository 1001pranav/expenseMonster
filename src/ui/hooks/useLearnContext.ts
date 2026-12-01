import { useMemo } from 'react';
import { averageMonthlySpend, safetyNet } from '@/domain/checkup';
import { goalWorth, retirementInputOf } from '@/domain/goals';
import { financialHealth } from '@/domain/health';
import { buildLearnContext, type LearnContext } from '@/domain/lessons';
import { formatINR, type FormatOptions, type Paise } from '@/domain/money';
import { describeRetirement, planRetirement } from '@/domain/retirement';
import { describeRisks } from '@/domain/risks';
import { useStore } from '@/db/store';
import { useHoldingSummaries, useMembers, usePayday, useTable, useToday } from '@/data/hooks';
import { useRiskReport } from './useRiskReport';

/**
 * What a lesson needs to speak in the reader's own numbers: the same health and safety-net checks the
 * screens show, usual spending, and the retirement plan if there is one. Honours "Hide amounts".
 */
export function useLearnContext(): LearnContext {
  const today = useToday();
  const payday = usePayday();
  const hidden = useStore((s) => s.settings.hideAmounts);
  const transactions = useTable('transactions');
  const loans = useTable('loans');
  const cards = useTable('cards');
  const cardOverrides = useTable('card_overrides');
  const budgets = useTable('budgets');
  const goals = useTable('goals');
  const policies = useTable('policies');
  const members = useMembers();
  const summaries = useHoldingSummaries();
  const report = useRiskReport();

  return useMemo(() => {
    const money = (p: Paise, opts?: FormatOptions) => (hidden ? '₹ ••••' : formatINR(p, opts));
    const health = financialHealth({ transactions, loans, cards, cardOverrides, budgets, payday }, today, money);
    const safety = safetyNet({ transactions, goals, summaries, policies, members }, today, money);
    const spend = averageMonthlySpend(transactions, today, { withEmis: true })?.amount ?? null;
    const goal = goals.find((g) => g.kind === 'retirement' && !g.closed);
    const input = goal ? retirementInputOf(goal, goalWorth(goal, summaries).worth, today) : null;
    const plan = input ? planRetirement(input) : null;
    return buildLearnContext(health, safety, spend, input && plan ? describeRetirement(input, plan, money) : null, money, describeRisks(report));
  }, [hidden, transactions, loans, cards, cardOverrides, budgets, payday, goals, policies, members, summaries, today, report]);
}
