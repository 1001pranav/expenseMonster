import type { YMD } from './dates';
import { goalWorth } from './goals';
import { isEarning, trackedMonths, type HealthStatus } from './health';
import { LEGACY_INVEST_CATEGORY, type HoldingSummary } from './investments';
import { formatINR, type Paise } from './money';
import { isLive, monthTotals } from './transactions';
import type { Goal, Member, Policy, Transaction } from './types';

/**
 * The safety net (docs/PLANNING_PLAN.md §5): is there money for an emergency, cover if someone who
 * earns is gone, and health insurance for everyone. Plain arithmetic with conventional thresholds,
 * the same shape as "Am I in good shape?". Each result says what it is based on and what it can't see.
 */

export interface MonthlyAverage {
  amount: Paise;
  /** How many complete months it is averaged over (up to 3, and only since tracking began). */
  months: number;
}

const isLoanPayment = (t: Transaction) => t.type === 'expense' && t.linkType === 'loan';
/** Older entries filed as spending under Investments: savings, not what living costs. */
export const isLegacyInvestment = (t: Transaction) => t.type === 'expense' && t.categoryId === LEGACY_INVEST_CATEGORY;

/**
 * What a month of living costs, averaged over the last complete months. `withEmis: false` leaves out
 * loan EMIs: what retirement will cost (the loans will be done). `withEmis: true` keeps them: what an
 * emergency must still cover (the EMI is due whatever happens). Null with no complete month yet.
 */
export function averageMonthlySpend(transactions: Transaction[], today: YMD, { withEmis }: { withEmis: boolean }): MonthlyAverage | null {
  const { months } = trackedMonths(transactions, today);
  if (!months.length) return null;
  const pool = transactions.filter((t) => isLive(t) && !isLegacyInvestment(t) && (withEmis || !isLoanPayment(t)));
  const total = months.reduce((a, m) => a + monthTotals(pool, m).expense, 0);
  return { amount: Math.round(total / months.length), months: months.length };
}

/** What comes in each month, averaged the same way. Repayments of money you lent are not earnings. Null if nothing came in. */
export function averageMonthlyIncome(transactions: Transaction[], today: YMD): MonthlyAverage | null {
  const { months } = trackedMonths(transactions, today);
  if (!months.length) return null;
  const pool = transactions.filter((t) => isLive(t) && isEarning(t));
  const total = months.reduce((a, m) => a + monthTotals(pool, m).income, 0);
  return total > 0 ? { amount: Math.round(total / months.length), months: months.length } : null;
}

export type SafetyKey = 'emergency_fund' | 'life_cover' | 'health_cover';

export interface SafetyMetric {
  key: SafetyKey;
  label: string;
  value: string;
  status: HealthStatus;
  reason: string;
}

export interface SafetyInput {
  transactions: Transaction[];
  goals: Goal[];
  summaries: HoldingSummary[];
  policies: Policy[];
  members: Pick<Member, 'id' | 'name'>[];
}

const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function parseIds(json: string | null): string[] {
  try {
    const v = json ? JSON.parse(json) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const active = (p: Policy) => !p.deletedAt && p.active === 1;

export function safetyNet(input: SafetyInput, today: YMD, money: (p: Paise) => string = formatINR): SafetyMetric[] {
  return [emergencyFund(input, today, money), lifeCover(input, today, money), healthCover(input)];
}

function emergencyFund({ transactions, goals, summaries }: SafetyInput, today: YMD, money: (p: Paise) => string): SafetyMetric {
  const label = 'Emergency fund';
  const mine = goals.filter((g) => g.kind === 'emergency' && !g.closed && !g.deletedAt);
  if (!mine.length) return { key: 'emergency_fund', label, value: '—', status: 'unknown', reason: 'No emergency fund goal yet. Add one to see how many months of spending it covers.' };
  const spend = averageMonthlySpend(transactions, today, { withEmis: true });
  if (!spend || spend.amount <= 0) return { key: 'emergency_fund', label, value: '—', status: 'unknown', reason: 'Your spending needs one full month of entries before the fund can be measured against it.' };
  const worth = mine.reduce((a, g) => a + goalWorth(g, summaries).worth, 0);
  const months = worth / spend.amount;
  const status: HealthStatus = months >= 6 ? 'good' : months >= 3 ? 'watch' : 'risk';
  return {
    key: 'emergency_fund',
    label,
    value: `${oneDecimal(months)} ${months === 1 ? 'month' : 'months'}`,
    status,
    reason: `${money(worth)} set aside covers about ${oneDecimal(months)} months of your usual ${money(spend.amount)} a month, loan EMIs included. ${months >= 6 ? 'That is the 6 months most planners suggest, or more.' : 'Most planners suggest 6 months; 3 is the least.'}`,
  };
}

function lifeCover({ transactions, policies }: SafetyInput, today: YMD, money: (p: Paise) => string): SafetyMetric {
  const label = 'Life cover';
  const life = policies.filter((p) => active(p) && (p.type === 'term' || p.type === 'life'));
  if (!life.length) {
    return { key: 'life_cover', label, value: 'None', status: 'watch', reason: 'No life or term insurance recorded. If anyone depends on your income, term cover is worth a look.' };
  }
  const cover = life.reduce((a, p) => a + (p.sumAssured ?? 0), 0);
  if (cover <= 0) return { key: 'life_cover', label, value: '—', status: 'unknown', reason: 'A life policy is recorded without its sum assured, so the cover can’t be measured.' };
  const income = averageMonthlyIncome(transactions, today);
  if (!income) return { key: 'life_cover', label, value: '—', status: 'unknown', reason: `${money(cover)} of cover recorded. Your income needs one full month of entries before it can be compared.` };
  const yearly = income.amount * 12;
  const times = cover / yearly;
  return {
    key: 'life_cover',
    label,
    value: `${oneDecimal(times)}× income`,
    status: times >= 10 ? 'good' : times >= 5 ? 'watch' : 'risk',
    reason: `${money(cover)} of cover against yearly income of ${money(yearly)}. Planners often suggest 10 to 15 times income when a family depends on it.`,
  };
}

function healthCover({ policies, members }: SafetyInput): SafetyMetric {
  const label = 'Health cover';
  const health = policies.filter((p) => active(p) && p.type === 'health');
  if (!health.length) {
    return { key: 'health_cover', label, value: 'None', status: 'risk', reason: 'No health insurance recorded. A single hospital stay can use up years of savings.' };
  }
  const covered = new Set(health.flatMap((p) => parseIds(p.coveredMemberIds)));
  const policiesText = plural(health.length, 'health policy is', 'health policies are');
  if (!covered.size) {
    return { key: 'health_cover', label, value: plural(health.length, 'policy', 'policies'), status: 'good', reason: `${policiesText} recorded. Add who each one covers to check that everyone is.` };
  }
  const missing = members.filter((m) => !covered.has(m.id));
  if (!missing.length) return { key: 'health_cover', label, value: 'Everyone', status: 'good', reason: 'Every household member is on a health policy.' };
  return {
    key: 'health_cover',
    label,
    value: `${members.length - missing.length} of ${members.length} covered`,
    status: 'watch',
    reason: `Not on any health policy: ${missing.map((m) => m.name).join(', ')}.`,
  };
}
