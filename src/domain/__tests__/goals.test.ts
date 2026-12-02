import glyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';
import { ADDABLE_KINDS, GOAL_KINDS, GOAL_STATUS, ageOf, applyShare, birthYearFor, countedFrom, sharesFor, goalMeta, describeGoal, goalWorth, sameShares, shareOf, sharesOf, withShares, planGoal, retirementInputOf, suggestedReturn } from '../goals';
import { growSavings } from '../planning';
import { RETIREMENT_DEFAULTS, planRetirement } from '../retirement';
import type { Goal } from '../types';
import type { Shares } from '../goals';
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

describe('sharesOf', () => {
  const h = (goalId: string | null, goalShares: string | null) => ({ goalId, goalShares });

  it('is nothing for a holding with no goal', () => {
    expect(sharesOf(h(null, null))).toEqual({});
  });

  it('reads a holding from before shares as wholly in its goal', () => {
    expect(sharesOf(h('g1', null))).toEqual({ g1: 100 });
    expect(shareOf(h('g1', null), 'g1')).toBe(100);
    expect(shareOf(h('g1', null), 'g2')).toBe(0);
  });

  it('reads a split', () => {
    expect(sharesOf(h(null, '{"g1":60,"g2":40}'))).toEqual({ g1: 60, g2: 40 });
  });

  it('prefers the split over goalId, including a split that is explicitly empty', () => {
    expect(sharesOf(h('g1', '{"g2":100}'))).toEqual({ g2: 100 });
    expect(sharesOf(h('g1', '{}'))).toEqual({});
  });

  it('falls back to goalId when the stored text is not a split', () => {
    for (const bad of ['{not json', '[1,2]', '"x"', 'null', '42']) expect(sharesOf(h('g1', bad))).toEqual({ g1: 100 });
  });

  it('drops entries that are not whole percents from 1 to 100', () => {
    expect(sharesOf(h(null, '{"a":0,"b":101,"c":33.5,"d":"50","e":-5,"f":25}'))).toEqual({ f: 25 });
  });

  it('scales a split down when two phones together gave out more than 100%', () => {
    // 70 + 60 = 130: 7000/130 = 53.8 and 6000/130 = 46.2, each rounded down. Never more than 100 in all.
    expect(sharesOf(h(null, '{"a":70,"b":60}'))).toEqual({ a: 53, b: 46 });
    expect(sharesOf(h(null, '{"a":100,"b":100}'))).toEqual({ a: 50, b: 50 });
    const total = Object.values(sharesOf(h(null, '{"a":99,"b":98,"c":97,"d":96}'))).reduce((x, y) => x + y, 0);
    expect(total).toBeLessThanOrEqual(100);
  });
});

describe('withShares', () => {
  it('stores nothing for no goals', () => {
    expect(withShares({})).toEqual({ goalId: null, goalShares: null });
    expect(withShares({ a: 0 })).toEqual({ goalId: null, goalShares: null });
  });

  it('mirrors a whole holding in one goal into goalId, for a phone from before shares', () => {
    expect(withShares({ g1: 100 })).toEqual({ goalId: 'g1', goalShares: '{"g1":100}' });
  });

  it('leaves goalId empty for a split, or for part of a holding', () => {
    expect(withShares({ g1: 60, g2: 40 }).goalId).toBeNull();
    expect(withShares({ g1: 50 })).toEqual({ goalId: null, goalShares: '{"g1":50}' });
  });

  it('writes the same text for the same split, whatever order it was built in', () => {
    expect(withShares({ b: 40, a: 60 }).goalShares).toBe('{"a":60,"b":40}');
    expect(sameShares({ b: 40, a: 60 }, { a: 60, b: 40 })).toBe(true);
    expect(sameShares({ a: 60 }, { a: 61 })).toBe(false);
    expect(sameShares({}, {})).toBe(true);
  });

  it('round-trips through sharesOf', () => {
    const cases: Shares[] = [{}, { a: 100 }, { a: 30, b: 70 }, { a: 5, b: 5, c: 90 }];
    for (const shares of cases) expect(sharesOf(withShares(shares))).toEqual(shares);
  });
});

describe('applyShare', () => {
  const live = new Set(['a', 'b', 'c']);

  it('adds a goal into what is free', () => {
    expect(applyShare({ a: 60 }, 'b', 40, live)).toEqual({ a: 60, b: 40 });
  });

  it('takes the difference from the others, in proportion, when it asks for more than is free', () => {
    expect(applyShare({ a: 60 }, 'b', 70, live)).toEqual({ a: 30, b: 70 });
    // 50 left for two goals holding 60 and 40: 60 × 50/100 = 30, 40 × 50/100 = 20.
    expect(applyShare({ a: 60, c: 40 }, 'b', 50, live)).toEqual({ a: 30, c: 20, b: 50 });
  });

  it('takes the whole holding at 100%, leaving the others nothing', () => {
    expect(applyShare({ a: 60, c: 40 }, 'b', 100, live)).toEqual({ b: 100 });
  });

  it('lets a goal give its share back, without touching the others', () => {
    expect(applyShare({ a: 60, b: 40 }, 'b', 0, live)).toEqual({ a: 60 });
    expect(applyShare({ b: 100 }, 'b', 0, live)).toEqual({});
  });

  it('changes this goal’s share without disturbing the others when there is room', () => {
    expect(applyShare({ a: 30, b: 40 }, 'b', 60, live)).toEqual({ a: 30, b: 60 });
  });

  it('drops goals that no longer exist, so a deleted goal can’t hold a share', () => {
    expect(applyShare({ x: 50 }, 'a', 30, live)).toEqual({ a: 30 });
  });

  it('clamps and rounds what it is given', () => {
    expect(applyShare({}, 'a', 150, live)).toEqual({ a: 100 });
    expect(applyShare({}, 'a', -5, live)).toEqual({});
    expect(applyShare({}, 'a', 33.4, live)).toEqual({ a: 33 });
  });

  it('never gives out more than 100%, whatever it starts from', () => {
    for (let mine = 0; mine <= 100; mine += 7) {
      const next = applyShare({ a: 70, c: 30 }, 'b', mine, live);
      expect(Object.values(next).reduce((x, y) => x + y, 0)).toBeLessThanOrEqual(100);
      expect(next.b ?? 0).toBe(mine);
    }
  });
});

describe('a holding split across goals', () => {
  it('counts each goal’s part, and the parts add up to the holding', () => {
    const split = summary({ goalId: null, goalShares: '{"g1":60,"g2":40}' });
    const a = goalWorth({ id: 'g1', savedSoFar: 0 }, [split]);
    const b = goalWorth({ id: 'g2', savedSoFar: 0 }, [split]);
    // ₹1,20,000 in all: ₹72,000 and ₹48,000.
    expect(a.fromHoldings).toBe(72_000_00);
    expect(b.fromHoldings).toBe(48_000_00);
    expect(a.fromHoldings + b.fromHoldings).toBe(1_20_000_00);
    expect(goalWorth({ id: 'g3', savedSoFar: 0 }, [split]).holdings).toBe(0);
  });

  it('counts an unpriced holding at cost, by the same percent, and says so', () => {
    const split = summary({ goalId: null, goalShares: '{"g1":25}' }, { value: null });
    const w = goalWorth({ id: 'g1', savedSoFar: 10_000_00 }, [split]);
    expect(w.fromHoldings).toBe(25_000_00);
    expect(w.worth).toBe(35_000_00);
    expect(w.atCost).toBe(1);
  });

  it('still reads a holding wholly in one goal from before shares', () => {
    expect(goalWorth({ id: 'g1', savedSoFar: 0 }, [summary({ goalShares: null })]).fromHoldings).toBe(1_20_000_00);
  });
});

describe('what a goal’s investments are, as a form holds them', () => {
  const whole = summary({ id: 'h-whole', goalId: 'g1' });
  const split = summary({ id: 'h-split', goalId: null, goalShares: '{"g1":30,"g2":70}' });
  const elsewhere = summary({ id: 'h-else', goalId: 'g2' });
  const sold = summary({ id: 'h-sold', goalId: 'g1' }, { soldOut: true });

  it('lists the holdings counting towards a goal, with their percent, leaving out sold ones', () => {
    expect(sharesFor('g1', [whole, split, elsewhere, sold])).toEqual({ 'h-whole': 100, 'h-split': 30 });
    expect(sharesFor('g2', [whole, split, elsewhere, sold])).toEqual({ 'h-split': 70, 'h-else': 100 });
    expect(sharesFor('g9', [whole, split])).toEqual({});
  });

  it('values a draft from the percents chosen, ignoring zeros and sold holdings', () => {
    const counted = countedFrom([whole, split, elsewhere, sold], { 'h-whole': 50, 'h-split': 0, 'h-sold': 100 });
    expect(counted.map((c) => [c.summary.holding.id, c.percent])).toEqual([['h-whole', 50]]);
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
