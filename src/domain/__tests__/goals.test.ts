import glyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';
import { ADDABLE_KINDS, GOAL_KINDS, GOAL_STATUS, ageOf, birthYearFor, goalMeta, describeGoal, goalWorth, planGoal, retirementInputOf, suggestedReturn } from '../goals';
import { growSavings } from '../planning';
import { RETIREMENT_DEFAULTS, planRetirement } from '../retirement';
import type { Goal } from '../types';
import { goal, goalSummary as summary } from './fixtures';

const TODAY = '2026-12-01';

describe('goal kinds', () => {
  it('has a label, icon and sensible default for every kind', () => {
    for (const [kind, m] of Object.entries(GOAL_KINDS)) {
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.inflationPa).toBeGreaterThanOrEqual(0);
      expect(goalMeta(kind)).toBe(m);
    }
  });

  it('offers every kind but retirement when adding, and an emergency fund has no deadline', () => {
    expect(ADDABLE_KINDS).not.toContain('retirement');
    expect(new Set(ADDABLE_KINDS).size).toBe(ADDABLE_KINDS.length);
    expect(GOAL_KINDS.emergency.deadline).toBe(false);
    expect(ADDABLE_KINDS.filter((k) => k !== 'emergency').every((k) => GOAL_KINDS[k].deadline)).toBe(true);
  });

  it('shows a kind from a newer app version as "something else"', () => {
    expect(goalMeta('pilgrimage')).toBe(GOAL_KINDS.custom);
  });

  it('only uses icons that exist, because a wrong name draws a question mark on the phone', () => {
    const known = glyphs as Record<string, number>;
    for (const m of Object.values(GOAL_KINDS)) expect(known[m.icon]).toBeDefined();
    // The check can fail: a name that isn't an icon is not found.
    expect(known['not-an-icon']).toBeUndefined();
  });
});

describe('suggestedReturn', () => {
  it('assumes less for money needed sooner', () => {
    expect(suggestedReturn(1)).toBe(6);
    expect(suggestedReturn(2.9)).toBe(6);
    expect(suggestedReturn(3)).toBe(7.5);
    expect(suggestedReturn(6.9)).toBe(7.5);
    expect(suggestedReturn(7)).toBe(9);
    expect(suggestedReturn(30)).toBe(9);
  });
});

describe('goalWorth', () => {
  it('adds the typed amount to the holdings counted towards the goal', () => {
    const w = goalWorth(goal({ savedSoFar: 50_000_00 }), [summary({}), summary({ goalId: 'other' }), summary({ goalId: null })]);
    expect(w.typed).toBe(50_000_00);
    expect(w.fromHoldings).toBe(1_20_000_00);
    expect(w.worth).toBe(1_70_000_00);
    expect(w.holdings).toBe(1);
  });

  it('counts a holding with no price at what was paid, and says so', () => {
    const w = goalWorth(goal(), [summary({}, { value: null })]);
    expect(w.fromHoldings).toBe(1_00_000_00);
    expect(w.atCost).toBe(1);
  });

  it('flags a holding with a purchase saved without its amount', () => {
    const w = goalWorth(goal(), [summary({}, { costComplete: false, value: null, invested: 40_000_00 })]);
    expect(w.incomplete).toBe(1);
    expect(w.fromHoldings).toBe(40_000_00);
  });

  it('leaves out holdings that are sold, closed or deleted', () => {
    const w = goalWorth(goal(), [summary({}, { soldOut: true }), summary({ closed: 1 }), summary({ deletedAt: '2026-01-01T00:00:00.000Z' })]);
    expect(w.worth).toBe(0);
    expect(w.holdings).toBe(0);
  });
});

describe('planGoal', () => {
  it('has no plan for a goal without a cost (retirement has its own planner)', () => {
    expect(planGoal(goal({ kind: 'retirement', targetAmount: null }), 0, TODAY)).toBeNull();
    expect(planGoal(goal({ targetAmount: 0 }), 0, TODAY)).toBeNull();
  });

  it('prices the goal on the day: today’s cost with the default inflation for its kind', () => {
    const p = planGoal(goal(), 0, TODAY)!;
    // Education: 8% a year for 10 years: 1.08^10 = 2.158925.
    expect(p.inflationPa).toBe(8);
    expect(p.futureTarget).toBe(Math.round(10_00_000_00 * Math.pow(1.08, 10)));
    expect(p.months).toBe(120);
    expect(p.returnPa).toBe(9);
  });

  it('uses the user’s own rates over the defaults', () => {
    const p = planGoal(goal({ inflationPa: 3, returnPa: 5, stepUpPa: 10 }), 0, TODAY)!;
    expect([p.inflationPa, p.returnPa, p.stepUpPa]).toEqual([3, 5, 10]);
    expect(p.futureTarget).toBe(Math.round(10_00_000_00 * Math.pow(1.03, 10)));
  });

  it('assumes a lower return for a goal that is soon', () => {
    expect(planGoal(goal({ targetDate: '2028-06-01' }), 0, TODAY)!.returnPa).toBe(6);
    expect(planGoal(goal({ targetDate: '2031-06-01' }), 0, TODAY)!.returnPa).toBe(7.5);
  });

  it('asks for a saving that, saved, reaches the price on the day', () => {
    const p = planGoal(goal({ savedSoFar: 2_00_000_00 }), 2_00_000_00, TODAY)!;
    expect(p.requiredMonthly).toBeGreaterThan(0);
    const got = growSavings({ start: 2_00_000_00, monthly: p.requiredMonthly!, ratePa: 9, months: 120 });
    expect(got).toBeGreaterThanOrEqual(p.futureTarget - 1);
    expect(p.status).toBe('unplanned');
  });

  it('is on track when the planned saving is enough, behind when it is not', () => {
    const need = planGoal(goal(), 0, TODAY)!.requiredMonthly!;
    const ok = planGoal(goal({ monthlySaving: need }), 0, TODAY)!;
    expect(ok.status).toBe('ontrack');
    expect(ok.extraNeeded).toBe(0);
    const half = planGoal(goal({ monthlySaving: Math.floor(need / 2) }), 0, TODAY)!;
    expect(half.status).toBe('behind');
    expect(half.extraNeeded).toBe(need - Math.floor(need / 2));
    expect(half.projected).toBeLessThan(half.futureTarget);
  });

  it('is funded when what is saved already grows to the price', () => {
    // The price on the day: 10L × 1.08^10 = 21.59L. 10L at 9% for 10 years is 10L × 1.09^10 = 23.67L: enough.
    const p = planGoal(goal(), 10_00_000_00, TODAY)!;
    expect(p.status).toBe('funded');
    expect(p.requiredMonthly).toBe(0);
    // 9L grows to 21.31L: a little short, so some saving is still needed.
    const short = planGoal(goal(), 9_00_000_00, TODAY)!;
    expect(short.status).toBe('unplanned');
    expect(short.requiredMonthly).toBeGreaterThan(0);
  });

  it('is late when the date has passed and the money is not there', () => {
    const p = planGoal(goal({ targetDate: '2026-06-01' }), 3_00_000_00, TODAY)!;
    expect(p.status).toBe('late');
    expect(p.requiredMonthly).toBeNull();
    expect(p.futureTarget).toBe(10_00_000_00);
    expect(planGoal(goal({ targetDate: '2026-06-01' }), 10_00_000_00, TODAY)!.status).toBe('funded');
  });

  it('keeps an emergency fund open until the amount is there, with no monthly figure', () => {
    const e = goal({ kind: 'emergency', targetAmount: 3_00_000_00, targetDate: null });
    const open = planGoal(e, 1_20_000_00, TODAY)!;
    expect(open.status).toBe('open');
    expect(open.progress).toBeCloseTo(0.4, 10);
    expect(open.requiredMonthly).toBeNull();
    expect(open.months).toBeNull();
    expect(open.futureTarget).toBe(3_00_000_00);
    expect(planGoal(e, 3_00_000_00, TODAY)!.status).toBe('reached');
    expect(planGoal(e, 5_00_000_00, TODAY)!.progress).toBe(1);
  });
});

describe('describeGoal', () => {
  const m = (p: number) => `₹${p / 100}`;
  const text = (g: Partial<Goal>, worth = 0) => {
    const plan = planGoal(goal(g), worth, TODAY)!;
    return describeGoal(plan, g.monthlySaving ?? null, m);
  };
  const need = planGoal(goal(), 0, TODAY)!.requiredMonthly!;

  it('says what is needed when nothing is planned', () => {
    expect(text({})).toBe(`It will cost about ₹${Math.round(10_00_000 * Math.pow(1.08, 10))} by then. Saving ₹${need / 100} a month gets you there.`);
  });
  it('says the plan is enough, or short and what would do it', () => {
    expect(text({ monthlySaving: need })).toContain(`₹${need / 100} a month is enough.`);
    expect(text({ monthlySaving: 100_00 })).toContain(`₹100 a month is short: ₹${need / 100} would do it.`);
  });
  it('says nothing more is needed when funded, and what is missing when late', () => {
    expect(text({}, 10_00_000_00)).toMatch(/Nothing more is needed/);
    expect(text({ targetDate: '2026-06-01' }, 3_00_000_00)).toBe('The date has passed and ₹700000 is still missing.');
  });
  it('shows progress for a goal with no date', () => {
    expect(text({ kind: 'emergency', targetDate: null, targetAmount: 3_00_000_00 }, 1_20_000_00)).toBe('₹120000 of ₹300000 so far (40%).');
    expect(text({ kind: 'emergency', targetDate: null, targetAmount: 3_00_000_00 }, 3_00_000_00)).toBe('You have the ₹300000 you wanted.');
  });
  it('has a label and tone for every status', () => {
    for (const s of ['reached', 'open', 'funded', 'ontrack', 'behind', 'unplanned', 'late'] as const) expect(GOAL_STATUS[s].label.length).toBeGreaterThan(0);
    expect(GOAL_STATUS.late.tone).toBe('expense');
  });
});

describe('retirement as a goal', () => {
  const retire = (over: Partial<Goal> = {}) => goal({ kind: 'retirement', targetAmount: null, targetDate: null, birthYear: 1992, retireAge: 60, monthlyNeed: 50_000_00, ...over });

  it('turns an age into a stored year and back', () => {
    expect(birthYearFor(34, TODAY)).toBe(1992);
    expect(ageOf(1992, TODAY)).toBe(34);
    expect(ageOf(1992, '2027-01-02')).toBe(35);
  });

  it('becomes planner inputs, filling in the defaults', () => {
    const i = retirementInputOf(retire(), 5_00_000_00, TODAY)!;
    expect(i).toMatchObject({ currentAge: 34, retireAge: 60, monthlyNeed: 50_000_00, saved: 5_00_000_00, pensionMonthly: 0, ...RETIREMENT_DEFAULTS });
    expect(planRetirement(i)).not.toBeNull();
  });

  it('carries the user’s own choices through', () => {
    const i = retirementInputOf(retire({ planToAge: 95, inflationPa: 5, returnPa: 11, returnPostPa: 8, stepUpPa: 7, pensionMonthly: 10_000_00, monthlySaving: 25_000_00 }), 0, TODAY)!;
    expect(i).toMatchObject({ planToAge: 95, inflationPa: 5, returnPrePa: 11, returnPostPa: 8, stepUpPa: 7, pensionMonthly: 10_000_00, monthlySaving: 25_000_00 });
  });

  it('is not planned until the age, retirement age and spending are known', () => {
    expect(retirementInputOf(retire({ birthYear: null }), 0, TODAY)).toBeNull();
    expect(retirementInputOf(retire({ retireAge: null }), 0, TODAY)).toBeNull();
    expect(retirementInputOf(retire({ monthlyNeed: null }), 0, TODAY)).toBeNull();
    expect(retirementInputOf(goal(), 0, TODAY)).toBeNull();
  });
});
