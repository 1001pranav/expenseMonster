import { averageMonthlyIncome, isLegacyInvestment, safetyNet, type SafetyMetric } from './checkup';
import type { YMD } from './dates';
import { diffDays, isoToYMD, monthKey } from './dates';
import { computeDues, type DuesInput, type DueKind } from './dues';
import { EQUITY_FALL, equityShare, exposure, shocked } from './exposure';
import { GOAL_STATUS, countedForGoal, goalWorth, planGoal, retirementInputOf } from './goals';
import { financialHealth, isEarning, monthlyEmi, trackedMonths, type HealthMetric, type HealthStatus } from './health';
import type { HoldingSummary } from './investments';
import type { LessonId } from './lessons';
import { formatINR, type FormatOptions, type Paise } from './money';
import { monthsUntil } from './planning';
import { planRetirement } from './retirement';
import { isLive, monthTotals } from './transactions';
import type { Budget, Goal, Member } from './types';

/**
 * The risk check (docs/PLANNING_PLAN.md §10): what could hurt the household's finances, found from what
 * the app already holds, with the numbers it was based on and what to do. It gathers the health and
 * safety-net measures and adds the ones that were missing: how much hangs on one income or one share,
 * what a fall in shares would do, money needed soon that sits in shares, payments gone overdue, and
 * insurance that the loans and bills imply but nobody recorded.
 *
 * There is deliberately no single risk score: it would be a precise-looking number resting on guesses.
 * Every finding says what it saw, why it matters, and what it can't see is listed at the end.
 */

export type RiskArea = 'income' | 'spending' | 'debt' | 'investments' | 'insurance' | 'plans';
/** high / medium / low: a risk found. ok: checked and fine. unknown: needs something the app doesn't have yet. */
export type RiskLevel = 'high' | 'medium' | 'low' | 'ok' | 'unknown';

export interface Risk {
  id: string;
  area: RiskArea;
  /** A neutral name, so it reads the same whether the result is good or bad. */
  title: string;
  level: RiskLevel;
  /** What was seen, with the figures. */
  found: string;
  /** Why it matters, one sentence. */
  why: string;
  action?: { label: string; href: string };
  lesson?: LessonId;
}

export interface RiskInput extends DuesInput {
  budgets: Budget[];
  /** Budget period start day (1 = calendar months). */
  payday?: number;
  goals: Goal[];
  summaries: HoldingSummary[];
  members: Pick<Member, 'id' | 'name'>[];
}

export interface RiskReport {
  /** Most serious first. */
  risks: Risk[];
  counts: Record<RiskLevel, number>;
  /** What this check cannot see: so a clean result isn't read as "no risk". */
  blind: string[];
}

type Money = (paise: Paise, opts?: FormatOptions) => string;

export const AREA_LABEL: Record<RiskArea, string> = {
  income: 'Income',
  spending: 'Spending',
  debt: 'Debt',
  investments: 'Investments',
  insurance: 'Insurance',
  plans: 'Your plans',
};
/** The words for how a risk stands, so the screen and the assistant say the same thing. */
export const LEVEL_WORD: Record<RiskLevel, string> = {
  high: 'Needs attention',
  medium: 'Worth a look',
  low: 'Worth knowing',
  ok: 'Looks fine',
  unknown: 'Can’t check yet',
};
const AREA_ORDER: RiskArea[] = ['income', 'spending', 'debt', 'investments', 'insurance', 'plans'];
const RANK: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2, unknown: 3, ok: 4 };

export const BLIND_SPOTS = [
  'Bank balances: the app does not track them, so cash on hand is not counted.',
  'Property, vehicles, and jewellery you wear: only investments you recorded are counted.',
  'Whether a loan has a floating or a fixed rate.',
  'Insurance from an employer, who depends on you, nominees on bank accounts and investments, and whether you have a will.',
  'Anything you have not entered.',
];

/** Fixed amounts in today's thresholds, in paise. Below these a percentage means little. */
const MIN_INVESTED = 50_000_00;
const MIN_FOR_GOAL = 10_000_00;
const MIN_LONG_TERM = 1_00_000_00;
const SOON_MONTHS = 36;
const RETIRING_SOON_YEARS = 5;
const LONG_MONTHS = 120;
const LONG_RETIRE_YEARS = 15;
/** Income fall used to test whether the EMIs could still be paid. */
const INCOME_FALL = 0.3;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const clip = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 40);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
/** "1 year", "3 years", or months when it isn't a whole number of years: "14 months". */
const years = (months: number) => (months % 12 === 0 ? `${months / 12} ${plural(months / 12, 'year', 'years')}` : `${months} ${plural(months, 'month', 'months')}`);

// ── what the health and safety-net checks already say ─────────────────────────

interface Reused {
  key: string;
  area: RiskArea;
  title: string;
  why: string;
  levels: Partial<Record<HealthStatus, RiskLevel>>;
  action: { label: string; href: string };
  lesson: LessonId;
}

const REUSED: Reused[] = [
  { key: 'savings_rate', area: 'spending', title: 'Savings left each month', why: 'With little left over, a surprise bill or a gap in income has nothing to fall back on.', levels: { risk: 'high', watch: 'low', good: 'ok' }, action: { label: 'Set a budget', href: '/dues?view=budgets' }, lesson: 'pay-yourself-first' },
  { key: 'emi_to_income', area: 'debt', title: 'Loan payments against income', why: 'Loan payments are fixed whatever happens to your income.', levels: { risk: 'high', watch: 'medium', good: 'ok' }, action: { label: 'See what is due', href: '/dues' }, lesson: 'emis' },
  { key: 'card_utilisation', area: 'debt', title: 'Credit card use', why: 'Running close to the limit can lower your credit score and leaves no room for a surprise.', levels: { risk: 'medium', watch: 'low', good: 'ok' }, action: { label: 'See what is due', href: '/dues' }, lesson: 'credit-cards' },
  { key: 'emergency_fund', area: 'income', title: 'Emergency cushion', why: 'It is what pays the bills if income stops or a big expense lands.', levels: { risk: 'high', watch: 'low', good: 'ok' }, action: { label: 'Add an emergency fund goal', href: '/goals/new?kind=emergency' }, lesson: 'emergency-fund' },
  { key: 'life_cover', area: 'insurance', title: 'Life cover', why: 'It is what keeps the household going if the person who earns is gone.', levels: { risk: 'high', watch: 'medium', good: 'ok' }, action: { label: 'Add a policy', href: '/policy/new' }, lesson: 'term-insurance' },
  { key: 'health_cover', area: 'insurance', title: 'Health cover', why: 'One hospital stay can use up years of savings.', levels: { risk: 'high', watch: 'medium', good: 'ok' }, action: { label: 'Add a policy', href: '/policy/new' }, lesson: 'health-insurance' },
];

function reused(health: HealthMetric[], safety: SafetyMetric[]): Risk[] {
  const all = new Map<string, HealthMetric | SafetyMetric>([...health, ...safety].map((m) => [m.key, m]));
  return REUSED.flatMap((r) => {
    const m = all.get(r.key);
    if (!m) return [];
    const level = r.levels[m.status] ?? 'unknown';
    const found = m.status === 'unknown' || m.value === '—' ? m.reason : `${m.value}. ${m.reason}`;
    return [{ id: r.key, area: r.area, title: r.title, level, found, why: r.why, action: level === 'ok' ? undefined : r.action, lesson: r.lesson }];
  });
}

// ── income and spending ──────────────────────────────────────────────────────

function incomeSource(input: RiskInput, today: YMD, money: Money): Risk[] {
  const base = { id: 'income-source', area: 'income' as const, title: 'How many sources your income has', lesson: 'emergency-fund' as const };
  const { months } = trackedMonths(input.transactions, today);
  const inWindow = new Set(months);
  const earned = input.transactions.filter((t) => isLive(t) && t.type === 'income' && isEarning(t) && inWindow.has(monthKey(isoToYMD(t.occurredAt))));
  const total = earned.reduce((a, t) => a + t.amount, 0);
  if (total <= 0) {
    return [{ ...base, level: 'unknown', found: 'No income is recorded in the last full months.', why: 'Without it, the app cannot tell how much hangs on one source.', action: { label: 'Add regular income', href: '/income/new' } }];
  }
  const by = new Map<string, { amount: Paise; label: string }>();
  for (const t of earned) {
    const key = t.payee?.trim().toLowerCase() || t.categoryId || 'other';
    const cur = by.get(key) ?? { amount: 0, label: t.payee?.trim() || 'one source' };
    cur.amount += t.amount;
    by.set(key, cur);
  }
  const top = [...by.values()].sort((a, b) => b.amount - a.amount)[0];
  const share = top.amount / total;
  if (share < 0.9) return [{ ...base, level: 'ok', found: `The largest source, ${clip(top.label)}, is ${pct(share)} of the income recorded in the last ${months.length} ${plural(months.length, 'month', 'months')}.`, why: 'More than one source means one stopping is not the end of all income.' }];
  return [
    {
      ...base,
      level: 'low',
      found: `${pct(share)} of the income recorded in the last ${months.length} ${plural(months.length, 'month', 'months')} (${money(top.amount, { compact: true })}) came from ${clip(top.label)}.`,
      why: 'If it stops, nothing else is coming in. An emergency fund is what covers the gap.',
      action: { label: 'Add an emergency fund goal', href: '/goals/new?kind=emergency' },
    },
  ];
}

const pool = (input: RiskInput) => input.transactions.filter((t) => isLive(t) && isEarning(t) && !isLegacyInvestment(t));

function incomeSwings(input: RiskInput, today: YMD, money: Money): Risk[] {
  const { months } = trackedMonths(input.transactions, today, 6);
  if (months.length < 4) return [];
  const p = pool(input);
  const incomes = months.map((m) => monthTotals(p, m).income);
  const max = Math.max(...incomes);
  const min = Math.min(...incomes);
  if (max <= 0) return [];
  const ratio = min / max;
  const level: RiskLevel = ratio < 0.5 ? 'medium' : ratio < 0.7 ? 'low' : 'ok';
  return [
    {
      id: 'income-swings',
      area: 'income',
      title: 'Income from month to month',
      level,
      found: `Over the last ${months.length} months your best month brought in ${money(max, { compact: true })} and your lowest ${money(min, { compact: true })}.`,
      why: level === 'ok' ? 'Steady income is easier to plan around.' : 'Uneven income is harder to plan around. Budget on your lowest months and keep a bigger cushion, 9 to 12 months of spending.',
      action: level === 'ok' ? undefined : { label: 'Add an emergency fund goal', href: '/goals/new?kind=emergency' },
      lesson: 'emergency-fund',
    },
  ];
}

function deficitMonths(input: RiskInput, today: YMD): Risk[] {
  const { months } = trackedMonths(input.transactions, today, 6);
  if (months.length < 3) return [];
  const p = pool(input);
  const totals = months.map((m) => monthTotals(p, m));
  if (totals.every((t) => t.income <= 0)) return [];
  const over = totals.filter((t) => t.expense > t.income).length;
  const level: RiskLevel = over >= 3 ? 'high' : over === 2 ? 'medium' : 'ok';
  return [
    {
      id: 'deficit-months',
      area: 'spending',
      title: 'Months you spent more than came in',
      level,
      found: over ? `In ${over} of the last ${months.length} months you spent more than came in.` : `In none of the last ${months.length} months did you spend more than came in.`,
      why: 'Spending more than comes in has to be paid for by savings or borrowing, and it compounds.',
      action: level === 'ok' ? undefined : { label: 'Set a budget', href: '/dues?view=budgets' },
      lesson: 'pay-yourself-first',
    },
  ];
}

// ── debt ─────────────────────────────────────────────────────────────────────

function emiShock(input: RiskInput, today: YMD): Risk[] {
  const base = { id: 'emi-shock', area: 'debt' as const, title: 'Loan payments if income fell', lesson: 'emis' as const };
  const emi = monthlyEmi(input.loans, input.transactions, today);
  if (!emi) return [{ ...base, level: 'ok', found: 'No open loan EMIs.', why: 'Without loan payments, a fall in income is easier to ride out.' }];
  const income = averageMonthlyIncome(input.transactions, today);
  if (!income) return [{ ...base, level: 'unknown', found: `EMIs of ${formatINR(emi, { compact: true })} a month, but no income is recorded to compare them with.`, why: 'A fall in income is when fixed loan payments hurt most.', action: { label: 'Add regular income', href: '/income/new' } }];
  const now = emi / income.amount;
  const stressed = emi / (income.amount * (1 - INCOME_FALL));
  const level: RiskLevel = stressed > 0.6 ? 'high' : stressed > 0.5 ? 'medium' : 'ok';
  return [
    {
      ...base,
      level,
      found: `EMIs take ${pct(now)} of your income now. If your income fell by ${pct(INCOME_FALL)}, they would take ${pct(stressed)}.`,
      why: 'Lenders treat above 50% as overstretched, and a fall in income is when fixed payments hurt most.',
      action: level === 'ok' ? undefined : { label: 'See what is due', href: '/dues' },
    },
  ];
}

const PAYABLE: DueKind[] = ['emi', 'card', 'bill', 'prepaid', 'lpg', 'policy'];

function overdue(input: RiskInput, today: YMD): Risk[] {
  const late = computeDues(input, today, 1).filter((d) => d.state === 'overdue' && !d.incoming && PAYABLE.includes(d.kind));
  const base = { id: 'overdue', area: 'debt' as const, title: 'Overdue payments', lesson: 'credit-cards' as const };
  if (!late.length) return [{ ...base, level: 'ok', found: 'Nothing is overdue.', why: 'Paying on time avoids fees and protects your credit score.' }];
  const serious = late.some((d) => d.kind === 'emi' || d.kind === 'card' || d.kind === 'policy');
  const lines = late.slice(0, 3).map((d) => {
    const days = diffDays(today, d.date);
    return `${clip(d.title)} (${days} ${plural(days, 'day', 'days')})`;
  });
  return [
    {
      ...base,
      level: serious ? 'high' : 'medium',
      found: `${late.length} overdue: ${lines.join('; ')}${late.length > 3 ? `; and ${late.length - 3} more` : ''}.`,
      why: `Late payments add fees and hurt your credit score${late.some((d) => d.kind === 'policy') ? ', and an unpaid premium can end your cover' : ''}.`,
      action: { label: 'See what is due', href: '/dues' },
    },
  ];
}

// ── investments ──────────────────────────────────────────────────────────────

function concentrationShare(input: RiskInput, money: Money): Risk[] {
  const e = exposure(input.summaries);
  if (e.total < MIN_INVESTED) return [];
  const shares = input.summaries.filter((s) => s.holding.assetClass === 'equity' && !s.soldOut && !s.holding.closed);
  if (!shares.length) return [];
  const worth = (s: HoldingSummary) => s.value ?? s.invested;
  const top = [...shares].sort((a, b) => worth(b) - worth(a))[0];
  const share = worth(top) / e.total;
  const level: RiskLevel = share >= 0.4 ? 'high' : share >= 0.25 ? 'medium' : 'ok';
  return [
    {
      id: 'concentration-share',
      area: 'investments',
      title: 'How much rides on one share',
      level,
      found: level === 'ok' ? `No single share is more than a quarter of what you have recorded. The largest, ${clip(top.holding.name)}, is ${pct(share)}.` : `${clip(top.holding.name)} is ${pct(share)} of what you have recorded as investments (${money(worth(top), { compact: true })}).`,
      why: 'One company can fall by half, or fail, whatever the market does. Funds spread that risk; a single share does not.',
      action: level === 'ok' ? undefined : { label: 'See your investments', href: '/investments' },
      lesson: 'asset-classes',
    },
  ];
}

const BUCKET_LABEL = { shares: 'shares and equity funds', debt: 'deposits and debt', gold: 'gold and silver', other: 'other things' } as const;

function concentrationMix(input: RiskInput): Risk[] {
  const e = exposure(input.summaries);
  if (e.total < MIN_INVESTED) return [];
  const share = (k: keyof typeof BUCKET_LABEL) => e.byBucket[k] / e.total;
  const flags: { text: string; level: RiskLevel }[] = [];
  if (share('shares') >= 0.8) flags.push({ text: `${pct(share('shares'))} is in ${BUCKET_LABEL.shares}`, level: 'medium' });
  if (share('gold') >= 0.5) flags.push({ text: `${pct(share('gold'))} is in ${BUCKET_LABEL.gold}`, level: 'low' });
  if (share('other') >= 0.5) flags.push({ text: `${pct(share('other'))} is in ${BUCKET_LABEL.other}, which can be hard to sell`, level: 'low' });
  const why = 'Kinds of investment that move together all fall together. Spreading across them limits the damage from any one.';
  if (!flags.length) {
    const biggest = (Object.keys(BUCKET_LABEL) as (keyof typeof BUCKET_LABEL)[]).sort((a, b) => share(b) - share(a))[0];
    return [{ id: 'concentration-mix', area: 'investments', title: 'How your investments are spread', level: 'ok', found: `The largest part is ${BUCKET_LABEL[biggest]}, at ${pct(share(biggest))} of what you have recorded.`, why, lesson: 'asset-classes' }];
  }
  return [
    {
      id: 'concentration-mix',
      area: 'investments',
      title: 'How your investments are spread',
      level: flags.some((f) => f.level === 'medium') ? 'medium' : 'low',
      found: `${flags.map((f) => f.text).join('. ')}.`,
      why,
      action: { label: 'See your investments', href: '/investments' },
      lesson: 'asset-classes',
    },
  ];
}

function marketFall(input: RiskInput, today: YMD, money: Money): Risk[] {
  const before = exposure(input.summaries);
  if (before.total < MIN_INVESTED || before.byBucket.shares <= 0) return [];
  const hit = shocked(input.summaries);
  const after = exposure(hit);
  const loss = before.total - after.total;
  const lossShare = loss / before.total;
  const parts = [`If shares fell ${pct(EQUITY_FALL)}, what you have recorded would drop from ${money(before.total, { compact: true })} to ${money(after.total, { compact: true })}, a loss of ${money(loss, { compact: true })}.`];
  const retire = input.goals.find((g) => g.kind === 'retirement' && !g.closed && !g.deletedAt);
  if (retire) {
    const run = (s: HoldingSummary[]) => {
      const i = retirementInputOf(retire, goalWorth(retire, s).worth, today);
      return i ? planRetirement(i) : null;
    };
    const a = run(input.summaries);
    const b = run(hit);
    if (a && b) {
      if (a.onTrack && b.onTrack) parts.push('Your retirement plan would still be on track.');
      else if (a.onTrack) parts.push(`Your retirement plan would go from on track to short by ${money(b.gap, { compact: true })}.`);
      else if (b.gap !== a.gap) parts.push(`Your retirement plan would be short by ${money(b.gap, { compact: true })} instead of ${money(a.gap, { compact: true })}.`);
    }
  }
  if (before.unsetFunds) parts.push(`${before.unsetFunds} ${plural(before.unsetFunds, 'fund has', 'funds have')} no type set and ${plural(before.unsetFunds, 'is', 'are')} counted as shares.`);
  return [
    {
      id: 'market-fall',
      area: 'investments',
      title: `If shares fell ${pct(EQUITY_FALL)}`,
      level: lossShare >= 0.15 ? 'low' : 'ok',
      found: parts.join(' '),
      why: 'Indian share indices fell by more than a third in 2008 and again in early 2020. This shows what that would mean for you.',
      lesson: 'sip-and-falls',
    },
  ];
}

function horizonMismatch(input: RiskInput, today: YMD, money: Money): Risk[] {
  interface Flag { text: string; level: RiskLevel; href: string }
  const flags: Flag[] = [];
  let checked = 0;
  for (const g of input.goals) {
    if (g.deletedAt || g.closed) continue;
    const counted = countedForGoal(g.id, input.summaries);
    const eq = equityShare(counted);
    if (!eq || eq.amount < MIN_FOR_GOAL) continue;
    let soon: string | null = null;
    let high = 0.8;
    let medium = 0.5;
    let href = `/goals/${g.id}`;
    if (g.kind === 'retirement') {
      const i = retirementInputOf(g, 0, today);
      if (!i || i.retireAge - i.currentAge > RETIRING_SOON_YEARS) continue;
      soon = i.retireAge - i.currentAge <= 0 ? 'now' : `in ${years((i.retireAge - i.currentAge) * 12)}`;
      medium = 0.6;
      href = `/retirement?id=${g.id}`;
    } else if (g.targetDate) {
      const m = monthsUntil(today, g.targetDate);
      if (m > SOON_MONTHS) continue;
      soon = m <= 0 ? 'now' : `in ${years(m)}`;
    } else continue;
    checked++;
    const level: RiskLevel = eq.share >= high ? 'high' : eq.share >= medium ? 'medium' : 'ok';
    if (level !== 'ok') flags.push({ level, href, text: `${clip(g.name)}: ${pct(eq.share)} of the ${money(eq.amount, { compact: true })} set aside is in shares, and you need it ${soon}.` });
  }
  if (!checked) return [];
  const base = { id: 'horizon', area: 'investments' as const, title: 'Money needed soon, and shares', lesson: 'sip-and-falls' as const };
  if (!flags.length) return [{ ...base, level: 'ok', found: 'The money set aside for goals due within 3 years, or retirement within 5, is not mostly in shares.', why: 'Money needed soon cannot wait out a fall.' }];
  const worst = flags.some((f) => f.level === 'high') ? 'high' : 'medium';
  return [
    {
      ...base,
      level: worst,
      found: flags.slice(0, 3).map((f) => f.text).join(' '),
      why: 'Money needed soon cannot wait out a fall: a bad year just before the date is a loss you keep.',
      action: { label: 'Review it', href: flags.find((f) => f.level === worst)!.href },
    },
  ];
}

function tooCautious(input: RiskInput, today: YMD, money: Money): Risk[] {
  const flags: string[] = [];
  for (const g of input.goals) {
    if (g.deletedAt || g.closed) continue;
    const eq = equityShare(countedForGoal(g.id, input.summaries));
    if (!eq || eq.amount < MIN_LONG_TERM || eq.share >= 0.15) continue;
    let left: number | null = null;
    if (g.kind === 'retirement') {
      const i = retirementInputOf(g, 0, today);
      if (i && i.retireAge - i.currentAge >= LONG_RETIRE_YEARS) left = (i.retireAge - i.currentAge) * 12;
    } else if (g.targetDate) {
      const m = monthsUntil(today, g.targetDate);
      if (m >= LONG_MONTHS) left = m;
    }
    if (left !== null) flags.push(`${clip(g.name)}: ${pct(eq.share)} of the ${money(eq.amount, { compact: true })} set aside is in shares, with ${years(left)} to go.`);
  }
  if (!flags.length) return [];
  return [
    {
      id: 'too-cautious',
      area: 'investments',
      title: 'Long-term money kept very safe',
      level: 'low',
      found: flags.slice(0, 3).join(' '),
      why: 'Prices rise year after year. Money kept very safe for decades can end up buying less than it does today.',
      lesson: 'inflation',
    },
  ];
}

// ── insurance the rest of the data implies ───────────────────────────────────

const activePolicies = (input: RiskInput) => input.policies.filter((p) => !p.deletedAt && p.active === 1);

function vehicleCover(input: RiskInput): Risk[] {
  const car = input.loans.some((l) => !l.deletedAt && !l.closed && l.direction === 'borrowed' && l.kind === 'car');
  const fastag = input.billers.some((b) => !b.deletedAt && b.active === 1 && b.type === 'fastag');
  if (!car && !fastag) return [];
  const has = activePolicies(input).some((p) => p.type === 'vehicle');
  const signal = car ? 'a car loan' : 'a FASTag';
  const base = { id: 'vehicle-cover', area: 'insurance' as const, title: 'Vehicle insurance', lesson: 'health-insurance' as const };
  if (has) return [{ ...base, level: 'ok', found: 'A vehicle policy is recorded.', why: 'Motor insurance is required by law, and covers repair and what you owe to others.' }];
  return [
    {
      ...base,
      level: 'high',
      found: `You have ${signal}, but no vehicle insurance is recorded.`,
      why: 'Motor insurance is required by law, and without it an accident can mean paying repairs and what you owe others yourself.',
      action: { label: 'Add a policy', href: '/policy/new' },
    },
  ];
}

function homeCover(input: RiskInput): Risk[] {
  const loan = input.loans.some((l) => !l.deletedAt && !l.closed && l.direction === 'borrowed' && l.kind === 'home');
  if (!loan) return [];
  const has = activePolicies(input).some((p) => p.type === 'home');
  const base = { id: 'home-cover', area: 'insurance' as const, title: 'Home insurance' };
  if (has) return [{ ...base, level: 'ok', found: 'A home policy is recorded.', why: 'Fire, floods and other damage to the home would otherwise be yours to repair.' }];
  return [
    {
      ...base,
      level: 'medium',
      found: 'You have a home loan, but no home insurance is recorded.',
      why: 'You would still owe the loan if the home were damaged, and repairing it would be on top. Lenders often ask for cover.',
      action: { label: 'Add a policy', href: '/policy/new' },
    },
  ];
}

function nominees(input: RiskInput): Risk[] {
  const life = activePolicies(input).filter((p) => p.type === 'life' || p.type === 'term');
  if (!life.length) return [];
  const missing = life.filter((p) => !p.nominee?.trim());
  const base = { id: 'nominee', area: 'insurance' as const, title: 'Nominees on life policies' };
  if (!missing.length) return [{ ...base, level: 'ok', found: `All ${life.length} life ${plural(life.length, 'policy has', 'policies have')} a nominee.`, why: 'A nominee is who the money goes to without delay.' }];
  const names = missing.slice(0, 3).map((p) => clip(p.name)).join(', ');
  return [
    {
      ...base,
      level: 'medium',
      found: `${names}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''} ${plural(missing.length, 'has', 'have')} no nominee recorded.`,
      why: 'Without a named nominee the money goes through legal heirs, which can take months.',
      action: { label: 'Open the policy', href: `/policy/${missing[0].id}` },
    },
  ];
}

// ── your plans ───────────────────────────────────────────────────────────────

function retirementGap(input: RiskInput, today: YMD, money: Money): Risk[] {
  const plans = input.goals.filter((g) => g.kind === 'retirement' && !g.closed && !g.deletedAt);
  const base = { area: 'plans' as const, lesson: 'how-much-is-enough' as const };
  if (!plans.length) {
    return [{ ...base, id: 'retirement-gap', title: 'Retirement savings', level: 'unknown', found: 'No retirement plan yet.', why: 'Without a plan there is no way to tell whether what you save is enough.', action: { label: 'Plan your retirement', href: '/retirement' } }];
  }
  return plans.map((g) => {
    const who = input.members.length > 1 && g.memberId ? ` · ${clip(input.members.find((m) => m.id === g.memberId)?.name ?? 'Someone')}` : '';
    const common = { ...base, id: `retirement-${g.id}`, title: `Retirement savings${who}` };
    const i = retirementInputOf(g, goalWorth(g, input.summaries).worth, today);
    const p = i ? planRetirement(i) : null;
    if (!i || !p) return { ...common, level: 'unknown' as const, found: 'The plan is missing details: age now, retirement age or monthly spending.', why: 'It cannot be measured until they are filled in.', action: { label: 'Finish the plan', href: `/retirement?id=${g.id}` } };
    if (p.onTrack) return { ...common, level: 'ok' as const, found: `Retiring at ${i.retireAge}: on track.`, why: 'The plan reaches the money needed, under the assumptions you set.' };
    const done = p.corpus > 0 ? p.projected / p.corpus : 0;
    return {
      ...common,
      level: done < 0.5 ? ('high' as const) : ('medium' as const),
      found: `Retiring at ${i.retireAge}: ${pct(done)} of the ${money(p.corpus, { compact: true })} needed is on its way, short by ${money(p.gap, { compact: true })}${p.requiredMonthly ? `; ${money(p.requiredMonthly, { compact: true })} a month would close it` : ''}.`,
      why: 'The gap is easier to close the earlier it is seen: each year of delay needs more saving.',
      action: { label: 'Open the plan', href: `/retirement?id=${g.id}` },
    };
  });
}

function goalsBehind(input: RiskInput, today: YMD): Risk[] {
  const rows = input.goals
    .filter((g) => g.kind !== 'retirement' && !g.closed && !g.deletedAt)
    .flatMap((g) => {
      const plan = planGoal(g, goalWorth(g, input.summaries).worth, today);
      return plan ? [{ g, status: plan.status }] : [];
    });
  if (!rows.length) return [];
  const base = { id: 'goals-behind', area: 'plans' as const, title: 'Goals on track', action: { label: 'See goals', href: '/goals' } };
  const behind = rows.filter((r) => r.status === 'behind' || r.status === 'late');
  const unplanned = rows.filter((r) => r.status === 'unplanned');
  const list = (xs: typeof rows) => xs.slice(0, 3).map((r) => `${clip(r.g.name)} (${GOAL_STATUS[r.status].label.toLowerCase()})`).join(', ');
  if (behind.length) return [{ ...base, level: 'medium', found: `${behind.length} ${plural(behind.length, 'goal is', 'goals are')} behind: ${list(behind)}.`, why: 'A goal that falls behind needs more each month the longer it waits.' }];
  if (unplanned.length) return [{ ...base, level: 'low', found: `${unplanned.length} ${plural(unplanned.length, 'goal has', 'goals have')} no monthly saving planned: ${list(unplanned)}.`, why: 'A goal with a cost and a date but no saving behind it is a wish.' }];
  return [{ ...base, level: 'ok', found: `All ${rows.length} ${plural(rows.length, 'goal is', 'goals are')} on track or funded.`, why: 'Each has enough, or enough planned, to get there.', action: undefined }];
}

// ── the report ───────────────────────────────────────────────────────────────

export function assessRisks(input: RiskInput, today: YMD, money: Money = formatINR): RiskReport {
  const health = financialHealth({ transactions: input.transactions, loans: input.loans, cards: input.cards, cardOverrides: input.cardOverrides, budgets: input.budgets, payday: input.payday }, today, money);
  const safety = safetyNet({ transactions: input.transactions, goals: input.goals, summaries: input.summaries, policies: input.policies, members: input.members }, today, money);
  const risks = [
    ...reused(health, safety),
    ...incomeSource(input, today, money),
    ...incomeSwings(input, today, money),
    ...deficitMonths(input, today),
    ...emiShock(input, today),
    ...overdue(input, today),
    ...concentrationShare(input, money),
    ...concentrationMix(input),
    ...marketFall(input, today, money),
    ...horizonMismatch(input, today, money),
    ...tooCautious(input, today, money),
    ...vehicleCover(input),
    ...homeCover(input),
    ...nominees(input),
    ...retirementGap(input, today, money),
    ...goalsBehind(input, today),
  ];
  risks.sort((a, b) => RANK[a.level] - RANK[b.level] || AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area));
  const counts: Record<RiskLevel, number> = { high: 0, medium: 0, low: 0, ok: 0, unknown: 0 };
  for (const r of risks) counts[r.level]++;
  return { risks, counts, blind: BLIND_SPOTS };
}

/** The report in a sentence or two, for a summary line: what needs attention, what is worth a look, and what could not be checked. */
export function describeRisks(report: RiskReport): string {
  const { high, medium, low, unknown } = report.counts;
  const parts: string[] = [];
  if (high) parts.push(`${high} ${plural(high, 'needs', 'need')} attention`);
  if (medium) parts.push(`${medium} ${plural(medium, 'is', 'are')} worth a look`);
  if (low) parts.push(`${low} ${plural(low, 'is', 'are')} worth knowing`);
  const head = parts.length ? `${parts.join(', ')}.` : 'No risks found in what you have entered.';
  const top = report.risks.find((r) => r.level === 'high' || r.level === 'medium');
  const tail = [top ? `Most serious: ${top.title}.` : null, unknown ? `${unknown} could not be checked yet.` : null].filter(Boolean);
  return [head, ...tail].join(' ');
}
