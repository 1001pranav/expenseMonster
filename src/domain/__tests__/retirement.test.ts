import { growSavings } from '../planning';
import { RETIREMENT_DEFAULTS, checkRetirement, describeRetirement, planRetirement, retirementByAge, retirementScenarios, type RetirementInput } from '../retirement';

const base: RetirementInput = {
  currentAge: 34,
  retireAge: 60,
  monthlyNeed: 50_000_00,
  pensionMonthly: 0,
  ...RETIREMENT_DEFAULTS,
  saved: 0,
  monthlySaving: null,
};

describe('checkRetirement', () => {
  it('accepts a normal plan', () => {
    expect(checkRetirement(base)).toBeNull();
    expect(checkRetirement({ ...base, retireAge: 34 })).toBeNull();
  });

  it('says what is wrong, in words', () => {
    expect(checkRetirement({ ...base, currentAge: 10 })).toMatch(/age now/);
    expect(checkRetirement({ ...base, retireAge: 30 })).toMatch(/before your age/);
    expect(checkRetirement({ ...base, planToAge: 60 })).toMatch(/after the retirement age/);
    expect(checkRetirement({ ...base, planToAge: 120 })).toMatch(/110/);
    expect(checkRetirement({ ...base, monthlyNeed: 0 })).toMatch(/spend each month/);
    expect(checkRetirement({ ...base, inflationPa: 40 })).toMatch(/Inflation/);
    expect(checkRetirement({ ...base, returnPostPa: -1 })).toMatch(/Returns/);
    expect(checkRetirement({ ...base, currentAge: 34.5 })).toMatch(/age now/);
  });

  it('gives no plan for inputs it refuses', () => {
    expect(planRetirement({ ...base, retireAge: 20 })).toBeNull();
  });
});

describe('the corpus', () => {
  it('with no inflation and no returns is just spending times months', () => {
    const p = planRetirement({ ...base, inflationPa: 0, returnPostPa: 0, returnPrePa: 0 })!;
    // ₹50,000 × 12 × 30 years = ₹1.8 crore.
    expect(p.corpus).toBe(50_000_00 * 360);
    expect(p.corpusToday).toBe(p.corpus);
    expect(p.withdrawalRate).toBeCloseTo(12 / 360, 10);
  });

  it('when returns only keep up with inflation is spending (inflated to retirement) times months', () => {
    const p = planRetirement({ ...base, inflationPa: 6, returnPostPa: 6 })!;
    const first = 50_000_00 * Math.pow(1.06, 26);
    expect(p.firstMonthSpend).toBe(Math.round(first));
    // The corpus is built from the first month's spending as shown (to the paisa), so the two agree exactly.
    expect(p.corpus).toBe(Math.round(first) * 360);
  });

  it('matches a month-by-month sum worked out independently', () => {
    const i = { ...base, currentAge: 50, retireAge: 60, planToAge: 85 };
    const p = planRetirement(i)!;
    const first = 50_000_00 * Math.pow(1.06, 10);
    let pv = 0;
    for (let k = 0; k < 25 * 12; k++) pv += (first * Math.pow(1.06, k / 12)) / Math.pow(1.07, k / 12);
    expect(p.corpus / pv).toBeCloseTo(1, 6);
  });

  it('shows the same amount smaller in today’s rupees', () => {
    const p = planRetirement(base)!;
    expect(p.corpusToday).toBeLessThan(p.corpus);
    expect(p.corpusToday).toBeCloseTo(p.corpus / Math.pow(1.06, 26), -2);
  });

  it('takes the pension off the need, and none is needed if it covers everything', () => {
    const none = planRetirement(base)!;
    const half = planRetirement({ ...base, pensionMonthly: 25_000_00 })!;
    expect(half.corpus / none.corpus).toBeCloseTo(0.5, 3);
    const covered = planRetirement({ ...base, pensionMonthly: 60_000_00 })!;
    expect(covered.corpus).toBe(0);
    expect(covered.onTrack).toBe(true);
    expect(covered.withdrawalRate).toBeNull();
    expect(covered.requiredMonthly).toBe(0);
  });

  it('needs more for a longer life, higher inflation and weaker returns', () => {
    const c = (o: Partial<RetirementInput>) => planRetirement({ ...base, ...o })!.corpus;
    expect(c({ planToAge: 95 })).toBeGreaterThan(c({}));
    expect(c({ inflationPa: 7 })).toBeGreaterThan(c({}));
    expect(c({ returnPostPa: 6 })).toBeGreaterThan(c({}));
  });
});

describe('where you are', () => {
  it('grows what is saved, and counts the planned saving', () => {
    const p = planRetirement({ ...base, saved: 10_00_000_00, monthlySaving: 20_000_00 })!;
    const expected = growSavings({ start: 10_00_000_00, monthly: 20_000_00, ratePa: 9, months: 26 * 12 });
    expect(p.projected).toBe(Math.round(expected));
    expect(p.savedGrown).toBe(Math.round(growSavings({ start: 10_00_000_00, monthly: 0, ratePa: 9, months: 26 * 12 })));
    expect(p.projected).toBeGreaterThan(p.savedGrown);
  });

  it('gives a required saving that, saved, reaches the corpus', () => {
    const p = planRetirement({ ...base, saved: 5_00_000_00 })!;
    expect(p.requiredMonthly).toBeGreaterThan(0);
    const reached = growSavings({ start: 5_00_000_00, monthly: p.requiredMonthly!, ratePa: 9, months: 26 * 12 });
    expect(reached).toBeGreaterThanOrEqual(p.corpus - 1);
    // Rounded up to a rupee, not a lot more.
    expect(reached - p.corpus).toBeLessThan(p.corpus * 0.001);
    expect(p.requiredMonthly! % 100).toBe(0);
  });

  it('is on track when the plan reaches the corpus, and short otherwise', () => {
    const need = planRetirement({ ...base, saved: 5_00_000_00 })!;
    const enough = planRetirement({ ...base, saved: 5_00_000_00, monthlySaving: need.requiredMonthly })!;
    expect(enough.onTrack).toBe(true);
    expect(enough.gap).toBe(0);
    expect(enough.runsOutAtAge).toBeNull();
    const short = planRetirement({ ...base, saved: 5_00_000_00, monthlySaving: Math.round(need.requiredMonthly! / 2) })!;
    expect(short.onTrack).toBe(false);
    expect(short.gap).toBe(short.corpus - short.projected);
    expect(short.gap).toBeGreaterThan(0);
  });

  it('says when the money would run out', () => {
    // No inflation, no returns: ₹1,000 a month for 30 years needs 360,000; with half of it, 15 years.
    const flat = { ...base, inflationPa: 0, returnPrePa: 0, returnPostPa: 0, monthlyNeed: 1_000_00, saved: 180_000_00 };
    const p = planRetirement(flat)!;
    expect(p.corpus).toBe(360_000_00);
    expect(p.onTrack).toBe(false);
    expect(p.runsOutAtAge).toBeCloseTo(75, 6);
  });

  it('never reports running out at or before the retirement age for a plan with some money', () => {
    const p = planRetirement({ ...base, saved: 1_00_000_00 })!;
    expect(p.runsOutAtAge).toBeGreaterThan(60);
    expect(p.runsOutAtAge).toBeLessThan(90);
  });

  it('retiring now needs the corpus today, and has no time left to save', () => {
    const p = planRetirement({ ...base, retireAge: 34 })!;
    expect(p.yearsToRetire).toBe(0);
    expect(p.corpusToday).toBe(p.corpus);
    expect(p.requiredMonthly).toBeNull();
    const rich = planRetirement({ ...base, retireAge: 34, saved: p.corpus })!;
    expect(rich.requiredMonthly).toBe(0);
    expect(rich.onTrack).toBe(true);
  });
});

describe('by retirement age', () => {
  const rows = retirementByAge(base);

  it('lists the ages after today, with the chosen one marked', () => {
    expect(rows.map((r) => r.retireAge)).toEqual([45, 50, 55, 58, 60, 62, 65, 70]);
    expect(rows.filter((r) => r.chosen).map((r) => r.retireAge)).toEqual([60]);
  });

  it('adds a chosen age that is not in the list, and drops ages already past', () => {
    const r = retirementByAge({ ...base, currentAge: 52, retireAge: 59 });
    expect(r.map((x) => x.retireAge)).toEqual([55, 58, 59, 60, 62, 65, 70]);
    expect(r.find((x) => x.retireAge === 59)!.chosen).toBe(true);
  });

  it('leaves out ages that would leave under 5 years of retirement', () => {
    const r = retirementByAge({ ...base, planToAge: 66, retireAge: 55 });
    expect(Math.max(...r.map((x) => x.retireAge))).toBeLessThanOrEqual(61);
  });

  it('asks for less saving, and less in today’s rupees, the later you retire', () => {
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].requiredMonthly!).toBeLessThan(rows[i - 1].requiredMonthly!);
      expect(rows[i].corpusToday).toBeLessThan(rows[i - 1].corpusToday);
    }
  });

  it('agrees with the plan for the chosen age', () => {
    const chosen = rows.find((r) => r.chosen)!;
    const p = planRetirement(base)!;
    expect(chosen.corpus).toBe(p.corpus);
    expect(chosen.requiredMonthly).toBe(p.requiredMonthly);
  });
});

describe('scenarios', () => {
  it('shows a range: weaker returns need more, better ones less', () => {
    const [low, asSet, high] = retirementScenarios({ ...base, saved: 5_00_000_00 });
    expect([low.shift, asSet.shift, high.shift]).toEqual([-2, 0, 1]);
    expect(low.plan.requiredMonthly!).toBeGreaterThan(asSet.plan.requiredMonthly!);
    expect(asSet.plan.requiredMonthly!).toBeGreaterThan(high.plan.requiredMonthly!);
    expect(low.plan.corpus).toBeGreaterThan(asSet.plan.corpus);
    expect(asSet.plan.corpus).toBe(planRetirement({ ...base, saved: 5_00_000_00 })!.corpus);
  });

  it('gives nothing for inputs that can’t be planned', () => {
    expect(retirementScenarios({ ...base, retireAge: 20 })).toEqual([]);
  });
});

describe('describeRetirement', () => {
  const m = (p: number, o?: { compact?: boolean }) => `${o?.compact ? 'c' : ''}₹${Math.round(p / 100)}`;

  it('says on track when it is', () => {
    const i = { ...base, saved: 5_00_000_00 };
    const need = planRetirement(i)!;
    const ok = { ...i, monthlySaving: need.requiredMonthly };
    const p = planRetirement(ok)!;
    expect(describeRetirement(ok, p, m)).toBe(`Your plan: retire at 60, needing c₹${Math.round(p.corpus / 100)} by then (c₹${Math.round(p.corpusToday / 100)} in today’s money). You are on track.`);
  });

  it('says what is missing and what would close it', () => {
    const p = planRetirement(base)!;
    const text = describeRetirement(base, p, m);
    expect(text).toContain(`short by c₹${Math.round(p.gap / 100)}`);
    expect(text).toContain(`saving c₹${p.requiredMonthly! / 100} a month would close it.`);
  });

  it('does not suggest saving when there is no time left', () => {
    const i = { ...base, retireAge: 34 };
    const text = describeRetirement(i, planRetirement(i)!, m);
    expect(text).toMatch(/short by/);
    expect(text).not.toMatch(/saving/);
  });
});
