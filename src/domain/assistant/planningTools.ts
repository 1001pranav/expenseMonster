import type { YMD } from '../dates';
import { safetyNet } from '../checkup';
import { GOAL_STATUS, goalMeta, goalWorth, planGoal, retirementInputOf } from '../goals';
import { formatINR, type Paise } from '../money';
import { checkRetirement, planRetirement } from '../retirement';
import { AREA_LABEL, LEVEL_WORD, assessRisks, describeRisks } from '../risks';
import type { FinanceSnapshot, FinanceTool } from './tools';

/**
 * Read-only assistant tools for retirement, goals and the safety net. Like the others, every figure is
 * worked out here by the domain code the screens use and returned already formatted, so the model only
 * copies. A "what if" (a different retirement age) is computed here too: the model never does the sum.
 */

const money = (p: Paise) => formatINR(p);
const MAX_TEXT = 40;
const clip = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);

function intArg(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function planningTools(snap: FinanceSnapshot, today: YMD): Record<string, FinanceTool> {
  const goals = (snap.goals ?? []).filter((g) => !g.deletedAt && !g.closed);
  const summaries = snap.summaries ?? [];
  const members = snap.members ?? [];
  const whose = (memberId: string | null) => (memberId ? clip(members.find((m) => m.id === memberId)?.name ?? 'Someone') : 'Household');

  return {
    retirement: {
      description:
        'Retirement plan: how much money is needed at the chosen age (also in today’s money), what is set aside, how far short it is and the monthly saving that closes the gap. Pass retire_age to answer "what if I retire at 55?".',
      parameters: { type: 'object', properties: { retire_age: { type: 'integer', description: 'A different retirement age to try (30-80). Omit to use the saved plan.' } } },
      run: (args) => {
        const plans = goals.filter((g) => g.kind === 'retirement');
        if (!plans.length) return { plans: 0, note: 'No retirement plan is saved yet. It can be set up under Goals and retirement.' };
        // Only a real number is a what-if: anything else the model sends (text, null) means the saved plan.
        const tryAge = typeof args.retire_age === 'number' && Number.isFinite(args.retire_age) ? intArg(args.retire_age, 60, 30, 80) : null;
        return {
          plans: plans.length,
          ...(tryAge ? { what_if_retire_age: tryAge } : {}),
          retirement: plans.slice(0, 3).map((g) => {
            const person = whose(g.memberId);
            const worth = goalWorth(g, summaries).worth;
            const input = retirementInputOf(g, worth, today);
            if (!input) return { person, note: 'The plan is missing details: age now, retirement age or monthly spending.' };
            const i = tryAge ? { ...input, retireAge: tryAge } : input;
            const problem = checkRetirement(i);
            if (problem) return { person, retire_age: i.retireAge, problem };
            const p = planRetirement(i)!;
            return {
              person,
              age_now: i.currentAge,
              retire_age: i.retireAge,
              plan_until_age: i.planToAge,
              monthly_spending_wanted_in_todays_money: money(i.monthlyNeed),
              money_needed_at_retirement: money(p.corpus),
              money_needed_in_todays_money: money(p.corpusToday),
              set_aside_so_far: money(worth),
              expected_at_retirement_with_current_plan: money(p.projected),
              on_track: p.onTrack ? 'yes' : 'no',
              ...(p.onTrack ? {} : { short_by: money(p.gap) }),
              monthly_saving_needed: p.requiredMonthly === null ? 'no time left to save for this age' : money(p.requiredMonthly),
              planned_monthly_saving: i.monthlySaving ? money(i.monthlySaving) : 'none planned',
              // Only when there is money that could run out: with none set aside it would just say "until retirement".
              ...(p.runsOutAtAge !== null && p.projected > 0 ? { money_would_last_until_age: Math.floor(p.runsOutAtAge) } : {}),
              ...(p.withdrawalRate !== null ? { first_year_withdrawal: `${(p.withdrawalRate * 100).toFixed(1)}%` } : {}),
              assumptions: `inflation ${i.inflationPa}% a year, returns ${i.returnPrePa}% before retiring and ${i.returnPostPa}% after`,
            };
          }),
        };
      },
    },

    goals: {
      description: 'Savings goals other than retirement (emergency fund, education, home, a trip…): how much is saved, what it costs, how it is going and the monthly saving needed.',
      parameters: { type: 'object', properties: {} },
      run: () => {
        const rows = goals
          .filter((g) => g.kind !== 'retirement')
          .flatMap((g) => {
            const plan = planGoal(g, goalWorth(g, summaries).worth, today);
            return plan ? [{ g, plan }] : [];
          });
        return {
          goal_count: rows.length,
          goals: rows.slice(0, 10).map(({ g, plan }) => ({
            name: clip(g.name),
            for: goalMeta(g.kind).label,
            who: whose(g.memberId),
            saved_so_far: money(plan.worth),
            cost_in_todays_money: money(plan.target),
            progress: `${Math.round(plan.progress * 100)}%`,
            status: GOAL_STATUS[plan.status].label,
            ...(g.targetDate
              ? {
                  needed_by: g.targetDate,
                  cost_on_that_day: money(plan.futureTarget),
                  monthly_saving_needed: plan.requiredMonthly === null ? 'the date has passed' : money(plan.requiredMonthly),
                  planned_monthly_saving: g.monthlySaving ? money(g.monthlySaving) : 'none planned',
                }
              : {}),
          })),
        };
      },
    },

    risks: {
      description:
        'Risk check: what could hurt the household’s finances (income, spending, debt, investments, insurance, plans), most serious first, each with what was found and why it matters. Use for "what are my biggest risks?".',
      parameters: { type: 'object', properties: {} },
      run: () => {
        const report = assessRisks({ ...snap, goals: snap.goals ?? [], summaries, members }, today, money);
        const found = report.risks.filter((r) => r.level === 'high' || r.level === 'medium' || r.level === 'low');
        return {
          summary: describeRisks(report),
          risks: found.slice(0, 8).map((r) => ({ name: r.title, area: AREA_LABEL[r.area], how_serious: LEVEL_WORD[r.level], found: r.found, why: r.why })),
          more_not_shown: Math.max(0, found.length - 8),
          could_not_check: report.risks.filter((r) => r.level === 'unknown').map((r) => r.title),
          limits: 'Only what has been entered is checked: not bank balances, property, employer insurance, nominees on investments or a will.',
        };
      },
    },

    safety_net: {
      description: 'Safety net: the emergency fund in months of spending, life insurance cover against income, and health insurance cover for the household, each rated good, watch or risk.',
      parameters: { type: 'object', properties: {} },
      run: () => ({
        today,
        checks: safetyNet({ transactions: snap.transactions, goals, summaries, policies: snap.policies, members }, today).map((m) => ({
          name: m.label,
          value: m.value,
          status: m.status,
          why: m.reason,
        })),
      }),
    },
  };
}
