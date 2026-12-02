import { assessRisks, BLIND_SPOTS, describeRisks, type Risk, type RiskInput, type RiskReport } from '../risks';
import { planRetirement } from '../retirement';
import { retirementInputOf } from '../goals';
import { bill, biller, card, goal, goalSummary, loan, policy, txn } from './fixtures';
import { routeExists } from './routes';

const TODAY = '2026-12-01';
const money = (p: number) => `₹${Math.round(p / 100)}`;
const M3 = ['2026-09', '2026-10', '2026-11'];
const M6 = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const at = (m: string) => `${m}-10T06:00:00.000Z`;
const earn = (m: string, amount: number, payee: string | null = 'Acme', over = {}) => txn({ type: 'income', amount, occurredAt: at(m), payee, categoryId: 'cat_salary', ...over });
const spend = (m: string, amount: number, over = {}) => txn({ amount, occurredAt: at(m), ...over });
const input = (over: Partial<RiskInput> = {}): RiskInput => ({ transactions: [], loans: [], cards: [], cardOverrides: [], billers: [], bills: [], policies: [], incomes: [], budgets: [], goals: [], summaries: [], members: [], ...over });
const run = (over: Partial<RiskInput> = {}, today = TODAY) => assessRisks(input(over), today, money);
const find = (r: RiskReport, id: string): Risk | undefined => r.risks.find((x) => x.id === id);
const need = (r: RiskReport, id: string): Risk => {
  const x = find(r, id);
  if (!x) throw new Error(`no risk "${id}" in: ${r.risks.map((y) => y.id).join(', ')}`);
  return x;
};
const equity = (name: string, value: number, over = {}) => goalSummary({ assetClass: 'equity', name, goalId: null, ...over }, { value, invested: value });
const kind = (assetClass: string, value: number, over = {}) => goalSummary({ assetClass: assetClass as never, goalId: null, fundType: null, ...over }, { value, invested: value });
/** A retirement plan for someone `age` years old, retiring at `retireAge`, spending ₹50,000 a month. */
const retire = (age: number, retireAge: number, over = {}) => goal({ id: 'ret', kind: 'retirement', name: 'Retirement', targetAmount: null, targetDate: null, memberId: null, birthYear: 2026 - age, retireAge, monthlyNeed: 50_000_00, ...over });

describe('the report', () => {
  it('works on an empty household and says what it could not check', () => {
    const r = run();
    expect(need(r, 'income-source').level).toBe('unknown');
    expect(need(r, 'retirement-gap').level).toBe('unknown');
    expect(r.blind).toEqual(BLIND_SPOTS);
    expect(r.blind.length).toBeGreaterThanOrEqual(4);
  });

  it('counts each level and lists the most serious first', () => {
    const r = run({ transactions: M3.flatMap((m) => [earn(m, 1_00_000_00), spend(m, 50_000_00)]), policies: [] });
    expect(Object.values(r.counts).reduce((a, b) => a + b, 0)).toBe(r.risks.length);
    const rank = { high: 0, medium: 1, low: 2, unknown: 3, ok: 4 };
    for (let i = 1; i < r.risks.length; i++) expect(rank[r.risks[i - 1].level]).toBeLessThanOrEqual(rank[r.risks[i].level]);
  });

  it('never boils it down to one score', () => {
    expect(Object.keys(run())).toEqual(['risks', 'counts', 'blind']);
  });

  it('gives every risk a plain reason and a unique id', () => {
    const r = run({ transactions: M6.flatMap((m) => [earn(m, 1_00_000_00), spend(m, 60_000_00)]), loans: [loan()], summaries: [equity('INFY', 3_00_000_00)], goals: [retire(34, 60)] });
    expect(new Set(r.risks.map((x) => x.id)).size).toBe(r.risks.length);
    for (const x of r.risks) {
      expect(x.found.length).toBeGreaterThan(5);
      expect(x.why.length).toBeGreaterThan(10);
    }
  });

  it('only suggests actions that open screens which exist', () => {
    const goals = [retire(34, 60), goal({ id: 'g1', targetDate: '2027-12-01' })];
    const r = run({
      transactions: M6.flatMap((m) => [earn(m, 30_000_00), spend(m, 60_000_00)]),
      loans: [loan(), loan({ kind: 'car' })],
      policies: [policy({ nominee: null, id: 'pol' })],
      summaries: [equity('INFY', 3_00_000_00, { goalId: 'g1' })],
      goals,
    });
    const hrefs = r.risks.flatMap((x) => (x.action ? [x.action.href] : []));
    expect(hrefs.length).toBeGreaterThan(5);
    for (const h of hrefs) expect({ h, found: routeExists(h) }).toEqual({ h, found: true });
  });
});

describe('what the health and safety-net checks already say', () => {
  it('turns a low savings rate into a risk, and a good one into "ok"', () => {
    const tight = run({ transactions: M3.flatMap((m) => [earn(m, 1_00_000_00), spend(m, 1_05_000_00)]) });
    expect(need(tight, 'savings_rate').level).toBe('high');
    const fine = run({ transactions: M3.flatMap((m) => [earn(m, 1_00_000_00), spend(m, 50_000_00)]) });
    expect(need(fine, 'savings_rate')).toMatchObject({ level: 'ok', action: undefined });
  });

  it('asks for an emergency fund when there is none, and for a policy when cover is missing', () => {
    const r = run({ transactions: M3.flatMap((m) => [earn(m, 1_00_000_00), spend(m, 50_000_00)]) });
    expect(need(r, 'emergency_fund')).toMatchObject({ level: 'unknown', action: { href: '/goals/new?kind=emergency' } });
    expect(need(r, 'health_cover')).toMatchObject({ level: 'high', action: { href: '/policy/new' } });
    expect(need(r, 'life_cover').level).toBe('medium');
  });

  it('keeps the figures the original check gave', () => {
    const r = run({ transactions: M3.flatMap((m) => [earn(m, 1_00_000_00), spend(m, 50_000_00)]) });
    expect(need(r, 'savings_rate').found).toContain('50%');
  });
});

describe('income', () => {
  it('flags all income from one source, as low: it is common, and what covers it is the cushion', () => {
    const r = run({ transactions: M3.map((m) => earn(m, 1_00_000_00)) });
    expect(need(r, 'income-source')).toMatchObject({ level: 'low', action: { href: '/goals/new?kind=emergency' } });
    expect(need(r, 'income-source').found).toContain('100%');
    expect(need(r, 'income-source').found).toContain('Acme');
  });

  it('is fine with a second source of any size that takes it under 90%', () => {
    const r = run({ transactions: M3.flatMap((m) => [earn(m, 1_00_000_00), earn(m, 20_000_00, 'Rent')]) });
    expect(need(r, 'income-source').level).toBe('ok');
  });

  it('groups by category when there is no payee', () => {
    const r = run({ transactions: M3.map((m) => earn(m, 1_00_000_00, null)) });
    expect(need(r, 'income-source').level).toBe('low');
  });

  it('asks for income when there is none, and ignores repayments of money you lent', () => {
    expect(need(run({ transactions: M3.map((m) => spend(m, 100_00)) }), 'income-source').level).toBe('unknown');
    const lent = run({ transactions: M3.map((m) => earn(m, 5_00_000_00, 'Ravi', { linkType: 'loan' })) });
    expect(need(lent, 'income-source').level).toBe('unknown');
  });

  describe('swings', () => {
    const income = (amounts: number[]) => run({ transactions: M6.map((m, i) => earn(m, amounts[i])) });

    it('needs four months of history', () => {
      expect(find(run({ transactions: M3.map((m) => earn(m, 1_00_000_00)) }), 'income-swings')).toBeUndefined();
    });

    it('is medium when the lowest month was under half the best', () => {
      const r = need(income([1_00_000_00, 1_00_000_00, 40_000_00, 1_00_000_00, 1_00_000_00, 1_00_000_00]), 'income-swings');
      expect(r.level).toBe('medium');
      expect(r.found).toContain('₹100000');
      expect(r.found).toContain('₹40000');
    });

    it('is low from half to 70%, ok above', () => {
      expect(need(income([1_00_000_00, 60_000_00, 1_00_000_00, 1_00_000_00, 1_00_000_00, 1_00_000_00]), 'income-swings').level).toBe('low');
      expect(need(income([1_00_000_00, 90_000_00, 1_00_000_00, 95_000_00, 1_00_000_00, 1_00_000_00]), 'income-swings').level).toBe('ok');
    });
  });
});

describe('spending', () => {
  const months = (spends: number[]) => run({ transactions: M6.flatMap((m, i) => [earn(m, 1_00_000_00), spend(m, spends[i])]) });

  it('needs three months of history and some income', () => {
    expect(find(run({ transactions: [earn('2026-11', 100), spend('2026-11', 100)] }), 'deficit-months')).toBeUndefined();
    expect(find(run({ transactions: M6.map((m) => spend(m, 50_000_00)) }), 'deficit-months')).toBeUndefined();
  });

  it('is high when three months in the last six spent more than came in', () => {
    const r = need(months([1_20_000_00, 1_20_000_00, 1_20_000_00, 50_000_00, 50_000_00, 50_000_00]), 'deficit-months');
    expect(r.level).toBe('high');
    expect(r.found).toBe('In 3 of the last 6 months you spent more than came in.');
  });

  it('is medium for two, and fine for one or none', () => {
    expect(need(months([1_20_000_00, 1_20_000_00, 50_000_00, 50_000_00, 50_000_00, 50_000_00]), 'deficit-months').level).toBe('medium');
    expect(need(months([1_20_000_00, 50_000_00, 50_000_00, 50_000_00, 50_000_00, 50_000_00]), 'deficit-months').level).toBe('ok');
    expect(need(months([50_000_00, 50_000_00, 50_000_00, 50_000_00, 50_000_00, 50_000_00]), 'deficit-months').found).toContain('none of the last 6');
  });

  it('does not count money moved into investments as spending', () => {
    const t = M6.flatMap((m) => [earn(m, 1_00_000_00), spend(m, 50_000_00), spend(m, 80_000_00, { categoryId: 'cat_invest' }), spend(m, 80_000_00, { type: 'transfer', linkType: 'investment' })]);
    expect(need(run({ transactions: t }), 'deficit-months').level).toBe('ok');
  });
});

describe('debt', () => {
  describe('EMIs if income fell', () => {
    const withIncome = (amount: number) => run({ loans: [loan()], transactions: M3.map((m) => earn(m, amount)) });

    it('shows today’s share and the share after a 30% fall', () => {
      // 17,356 / 30,000 = 58%; after a fall to 21,000 it is 83%.
      const r = need(withIncome(30_000_00), 'emi-shock');
      expect(r.found).toBe('EMIs take 58% of your income now. If your income fell by 30%, they would take 83%.');
    });

    it('is high when the stressed share passes 60%, medium above 50%, ok below', () => {
      // 43% now, 62% stressed.
      expect(need(withIncome(40_000_00), 'emi-shock').level).toBe('high');
      // 39% now, 55% stressed.
      expect(need(withIncome(45_000_00), 'emi-shock').level).toBe('medium');
      // 17% now, 25% stressed.
      expect(need(withIncome(1_00_000_00), 'emi-shock').level).toBe('ok');
    });

    it('is fine with no loans, and unknown with loans but no income', () => {
      expect(need(run(), 'emi-shock')).toMatchObject({ level: 'ok', found: 'No open loan EMIs.' });
      expect(need(run({ loans: [loan()] }), 'emi-shock').level).toBe('unknown');
    });
  });

  describe('overdue payments', () => {
    it('is fine when nothing is late', () => {
      expect(need(run(), 'overdue')).toMatchObject({ level: 'ok', found: 'Nothing is overdue.' });
    });

    it('is high for a premium that is overdue, and says it can end the cover', () => {
      const r = need(run({ policies: [policy({ name: 'Term plan', nextDueDate: '2026-11-20' })] }), 'overdue');
      expect(r.level).toBe('high');
      expect(r.found).toContain('Term plan');
      expect(r.found).toContain('11 days');
      expect(r.why).toContain('end your cover');
    });

    it('is medium for a late bill, high for a late card', () => {
      const b = run({ billers: [biller()], bills: [bill({ billerId: 'biller-1', dueDate: '2026-11-25', status: 'open' })] });
      expect(need(b, 'overdue').level).toBe('medium');
      const c = run({ loans: [loan({ firstEmiDate: '2026-11-05', tenureMonths: 12 })] });
      expect(need(c, 'overdue').level).toBe('high');
    });

    it('counts and names no more than three', () => {
      const ps = [1, 2, 3, 4, 5].map((i) => policy({ name: `Policy ${i}`, nextDueDate: '2026-11-20' }));
      const r = need(run({ policies: ps }), 'overdue');
      expect(r.found).toContain('5 overdue');
      expect(r.found).toContain('and 2 more');
    });

    it('does not count money owed to you, or a policy that has ended', () => {
      expect(need(run({ policies: [policy({ nextDueDate: '2026-11-20', active: 0 })] }), 'overdue').level).toBe('ok');
    });
  });
});

describe('investments', () => {
  describe('one share', () => {
    it('is high at 40% of what is recorded, medium at 25%, ok under', () => {
      // INFY ₹3L of ₹4L = 75%.
      expect(need(run({ summaries: [equity('INFY', 3_00_000_00), kind('gold', 1_00_000_00)] }), 'concentration-share').level).toBe('high');
      // ₹1L of ₹4L = 25%.
      expect(need(run({ summaries: [equity('INFY', 1_00_000_00), kind('gold', 3_00_000_00)] }), 'concentration-share').level).toBe('medium');
      // ₹1L of ₹10L = 10%.
      expect(need(run({ summaries: [equity('INFY', 1_00_000_00), kind('fixed', 9_00_000_00)] }), 'concentration-share').level).toBe('ok');
    });

    it('names the share and its part', () => {
      const r = need(run({ summaries: [equity('INFY', 3_00_000_00), kind('gold', 1_00_000_00)] }), 'concentration-share');
      expect(r.found).toBe('INFY is 75% of what you have recorded as investments (₹300000).');
    });

    it('says nothing without shares, or with very little recorded', () => {
      expect(find(run({ summaries: [kind('gold', 5_00_000_00)] }), 'concentration-share')).toBeUndefined();
      expect(find(run({ summaries: [equity('INFY', 20_000_00)] }), 'concentration-share')).toBeUndefined();
    });

    it('does not count a mutual fund as a single share', () => {
      expect(find(run({ summaries: [kind('mf', 5_00_000_00, { fundType: 'equity' })] }), 'concentration-share')).toBeUndefined();
    });

    it('leaves out sold holdings', () => {
      const sold = goalSummary({ assetClass: 'equity', name: 'OLD', goalId: null }, { value: 9_00_000_00, soldOut: true });
      expect(need(run({ summaries: [sold, equity('INFY', 1_00_000_00), kind('fixed', 9_00_000_00)] }), 'concentration-share').level).toBe('ok');
    });
  });

  describe('the mix', () => {
    it('is medium when 80% or more is in shares', () => {
      expect(need(run({ summaries: [kind('mf', 8_50_000_00, { fundType: 'equity' }), kind('fixed', 1_50_000_00)] }), 'concentration-mix')).toMatchObject({ level: 'medium' });
    });

    it('is low when half or more is gold', () => {
      const r = need(run({ summaries: [kind('gold', 6_00_000_00), kind('fixed', 4_00_000_00)] }), 'concentration-mix');
      expect(r.level).toBe('low');
      expect(r.found).toBe('60% is in gold and silver.');
    });

    it('is ok when spread, and says the largest part', () => {
      const r = need(run({ summaries: [kind('mf', 4_00_000_00, { fundType: 'equity' }), kind('fixed', 3_00_000_00), kind('gold', 3_00_000_00)] }), 'concentration-mix');
      expect(r.level).toBe('ok');
      expect(r.found).toBe('The largest part is shares and equity funds, at 40% of what you have recorded.');
    });

    it('says nothing when little is recorded', () => {
      expect(find(run({ summaries: [kind('gold', 20_000_00)] }), 'concentration-mix')).toBeUndefined();
    });
  });

  describe('if shares fell', () => {
    it('shows what a 35% fall would cost, in figures', () => {
      // ₹1L shares + ₹1L gold: 35% of ₹1L = ₹35,000 lost; ₹2,00,000 → ₹1,65,000 (17.5%).
      const r = need(run({ summaries: [equity('INFY', 1_00_000_00), kind('gold', 1_00_000_00)] }), 'market-fall');
      expect(r.found).toBe('If shares fell 35%, what you have recorded would drop from ₹200000 to ₹165000, a loss of ₹35000.');
      expect(r.level).toBe('low');
    });

    it('is fine when shares are a small part', () => {
      // 35% of ₹1L = ₹35,000 of ₹10L = 3.5%.
      expect(need(run({ summaries: [equity('INFY', 1_00_000_00), kind('fixed', 9_00_000_00)] }), 'market-fall').level).toBe('ok');
    });

    it('says nothing without shares', () => {
      expect(find(run({ summaries: [kind('gold', 5_00_000_00)] }), 'market-fall')).toBeUndefined();
    });

    it('says how many funds were counted as shares because their type is not set', () => {
      const r = need(run({ summaries: [kind('mf', 2_00_000_00), kind('gold', 1_00_000_00)] }), 'market-fall');
      expect(r.found).toContain('1 fund has no type set and is counted as shares.');
    });

    describe('and what it does to retirement', () => {
      it('says the plan stays on track when it does', () => {
        const r = need(run({ summaries: [equity('INFY', 5_00_000_00, { goalId: 'ret' })], goals: [retire(34, 60, { savedSoFar: 500_00_00_000 })] }), 'market-fall');
        expect(r.found).toContain('Your retirement plan would still be on track.');
      });

      it('says when it would turn on track into short', () => {
        const base = retire(34, 60);
        const corpus = planRetirement(retirementInputOf(base, 0, TODAY)!)!.corpus;
        // Enough to get there with 10% to spare; a 35% fall of all of it is more than that.
        const saved = Math.ceil((corpus / Math.pow(1.09, 26)) * 1.1);
        const r = need(run({ summaries: [equity('FUND', saved, { goalId: 'ret' })], goals: [base] }), 'market-fall');
        expect(r.found).toMatch(/Your retirement plan would go from on track to short by ₹\d+/);
      });

      it('says by how much a plan already short would fall further short', () => {
        const r = need(run({ summaries: [equity('INFY', 20_00_000_00, { goalId: 'ret' })], goals: [retire(34, 60)] }), 'market-fall');
        expect(r.found).toMatch(/Your retirement plan would be short by ₹\d+ instead of ₹\d+\./);
      });
    });
  });

  describe('money needed soon, held in shares', () => {
    const due = (months: number) => {
      const y = 2026 + Math.floor((11 + months) / 12);
      const m = ((11 + months) % 12) + 1;
      return `${y}-${String(m).padStart(2, '0')}-01`;
    };
    const school = (over = {}) => goal({ id: 'g1', name: 'School fees', targetDate: due(12), ...over });

    it('is high when 80% or more of what a goal due within 3 years has is in shares', () => {
      const r = need(run({ goals: [school()], summaries: [equity('FUND', 1_00_000_00, { goalId: 'g1' })] }), 'horizon');
      expect(r.level).toBe('high');
      expect(r.found).toBe('School fees: 100% of the ₹100000 set aside is in shares, and you need it in 1 year.');
      expect(r.action?.href).toBe('/goals/g1');
    });

    it('is medium from half', () => {
      const r = need(run({ goals: [school()], summaries: [equity('FUND', 6_000_000, { goalId: 'g1' }), kind('fixed', 4_000_000, { goalId: 'g1' })] }), 'horizon');
      expect(r.level).toBe('medium');
    });

    it('only counts the part of a holding that belongs to the goal', () => {
      // 100% shares but only 10% of it is for this goal: ₹10,000, under the ₹10,000 floor? exactly the floor: counted.
      const split = goalSummary({ assetClass: 'equity', goalId: null, goalShares: '{"g1":10}', name: 'FUND' }, { value: 1_00_000_00, invested: 1_00_000_00 });
      const r = need(run({ goals: [school()], summaries: [split] }), 'horizon');
      expect(r.found).toContain('₹10000');
    });

    it('is ok when the money is safe, and not evaluated for a goal that is far off or has little in it', () => {
      expect(need(run({ goals: [school()], summaries: [kind('fixed', 1_00_000_00, { goalId: 'g1' })] }), 'horizon').level).toBe('ok');
      expect(find(run({ goals: [school({ targetDate: due(60) })], summaries: [equity('FUND', 1_00_000_00, { goalId: 'g1' })] }), 'horizon')).toBeUndefined();
      expect(find(run({ goals: [school()], summaries: [equity('FUND', 5_000_00, { goalId: 'g1' })] }), 'horizon')).toBeUndefined();
    });

    it('applies to retirement within 5 years, with a higher bar', () => {
      const soon = retire(57, 60);
      const r = need(run({ goals: [soon], summaries: [equity('FUND', 5_00_000_00, { goalId: 'ret' })] }), 'horizon');
      expect(r.level).toBe('high');
      expect(r.found).toContain('in 3 years');
      expect(r.action?.href).toBe('/retirement?id=ret');
      // 60% is a medium for retirement, where it would be below the bar for a goal (50%) only for goals.
      const mixed = run({ goals: [soon], summaries: [equity('FUND', 3_00_000_00, { goalId: 'ret' }), kind('fixed', 2_00_000_00, { goalId: 'ret' })] });
      expect(need(mixed, 'horizon').level).toBe('medium');
      expect(find(run({ goals: [retire(40, 60)], summaries: [equity('FUND', 5_00_000_00, { goalId: 'ret' })] }), 'horizon')).toBeUndefined();
    });

    it('says how long in plain English, in months when it is not whole years', () => {
      const found = (m: number) => need(run({ goals: [school({ targetDate: due(m) })], summaries: [equity('FUND', 1_00_000_00, { goalId: 'g1' })] }), 'horizon').found;
      expect(found(12)).toContain('in 1 year.');
      expect(found(24)).toContain('in 2 years.');
      expect(found(14)).toContain('in 14 months.');
      expect(found(1)).toContain('in 1 month.');
    });

    it('names no more than three goals', () => {
      const goals = [1, 2, 3, 4].map((i) => school({ id: `g${i}`, name: `Goal ${i}` }));
      const summaries = [1, 2, 3, 4].map((i) => equity(`F${i}`, 1_00_000_00, { goalId: `g${i}` }));
      expect((need(run({ goals, summaries }), 'horizon').found.match(/set aside/g) ?? []).length).toBe(3);
    });
  });

  describe('long-term money kept very safe', () => {
    it('is low for a retirement 15 or more years off with almost nothing in shares', () => {
      const r = need(run({ goals: [retire(34, 60)], summaries: [kind('fixed', 5_00_000_00, { goalId: 'ret' })] }), 'too-cautious');
      expect(r.level).toBe('low');
      expect(r.found).toBe('Retirement: 0% of the ₹500000 set aside is in shares, with 26 years to go.');
    });

    it('is not raised with a fair share in shares, little money, or a nearer date', () => {
      expect(find(run({ goals: [retire(34, 60)], summaries: [kind('fixed', 4_00_000_00, { goalId: 'ret' }), equity('F', 1_00_000_00, { goalId: 'ret' })] }), 'too-cautious')).toBeUndefined();
      expect(find(run({ goals: [retire(34, 60)], summaries: [kind('fixed', 50_000_00, { goalId: 'ret' })] }), 'too-cautious')).toBeUndefined();
      expect(find(run({ goals: [retire(50, 60)], summaries: [kind('fixed', 5_00_000_00, { goalId: 'ret' })] }), 'too-cautious')).toBeUndefined();
    });

    it('applies to a goal ten years off', () => {
      const g = goal({ id: 'g1', name: 'College', targetDate: '2036-12-01' });
      expect(need(run({ goals: [g], summaries: [kind('fixed', 2_00_000_00, { goalId: 'g1' })] }), 'too-cautious').level).toBe('low');
    });
  });
});

describe('insurance the rest of the data implies', () => {
  describe('vehicle', () => {
    it('is high with a car loan and no vehicle policy', () => {
      const r = need(run({ loans: [loan({ kind: 'car' })] }), 'vehicle-cover');
      expect(r.level).toBe('high');
      expect(r.found).toBe('You have a car loan, but no vehicle insurance is recorded.');
      expect(r.why).toContain('required by law');
    });

    it('is high with a FASTag and no policy, ok with one', () => {
      const tag = biller({ type: 'fastag', name: 'FASTag' });
      expect(need(run({ billers: [tag] }), 'vehicle-cover').found).toContain('a FASTag');
      expect(need(run({ billers: [tag], policies: [policy({ type: 'vehicle' })] }), 'vehicle-cover').level).toBe('ok');
    });

    it('says nothing without a sign of a vehicle, or for a closed, lent or ended one', () => {
      expect(find(run(), 'vehicle-cover')).toBeUndefined();
      expect(find(run({ loans: [loan({ kind: 'car', closed: 1 }), loan({ kind: 'car', direction: 'lent' })] }), 'vehicle-cover')).toBeUndefined();
      expect(find(run({ billers: [biller({ type: 'fastag', active: 0 })] }), 'vehicle-cover')).toBeUndefined();
    });

    it('does not count a policy that has ended', () => {
      expect(need(run({ loans: [loan({ kind: 'car' })], policies: [policy({ type: 'vehicle', active: 0 })] }), 'vehicle-cover').level).toBe('high');
    });
  });

  describe('home', () => {
    it('is medium with a home loan and no home policy', () => {
      expect(need(run({ loans: [loan({ kind: 'home' })] }), 'home-cover').level).toBe('medium');
      expect(need(run({ loans: [loan({ kind: 'home' })], policies: [policy({ type: 'home' })] }), 'home-cover').level).toBe('ok');
      expect(find(run({ loans: [loan({ kind: 'personal' })] }), 'home-cover')).toBeUndefined();
    });
  });

  describe('nominees', () => {
    it('is medium for a life or term policy with no nominee, naming it', () => {
      const r = need(run({ policies: [policy({ id: 'p1', name: 'Term plan', nominee: null }), policy({ type: 'life', name: 'LIC', nominee: 'Ravi' })] }), 'nominee');
      expect(r.level).toBe('medium');
      expect(r.found).toBe('Term plan has no nominee recorded.');
      expect(r.action?.href).toBe('/policy/p1');
    });

    it('treats a blank nominee as none', () => {
      expect(need(run({ policies: [policy({ nominee: '   ' })] }), 'nominee').level).toBe('medium');
    });

    it('is ok when every one has a nominee, and says nothing for other kinds of policy', () => {
      expect(need(run({ policies: [policy({ nominee: 'Asha' })] }), 'nominee').found).toBe('All 1 life policy has a nominee.');
      expect(find(run({ policies: [policy({ type: 'health', nominee: null })] }), 'nominee')).toBeUndefined();
      expect(find(run(), 'nominee')).toBeUndefined();
    });

    it('says have, not has, for several', () => {
      const ps = [1, 2].map((i) => policy({ name: `P${i}`, nominee: null }));
      expect(need(run({ policies: ps }), 'nominee').found).toBe('P1, P2 have no nominee recorded.');
    });
  });
});

describe('your plans', () => {
  describe('retirement', () => {
    const base = retire(34, 60);
    const corpus = planRetirement(retirementInputOf(base, 0, TODAY)!)!.corpus;
    // What is saved grows ~9.4× by 60 at 9%: this much gets to about this share of the corpus.
    const growth = Math.pow(1.09, 26);
    const saved = (share: number) => Math.round((corpus * share) / growth);

    it('asks for a plan when there is none', () => {
      expect(need(run(), 'retirement-gap')).toMatchObject({ level: 'unknown', action: { href: '/retirement' } });
    });

    it('is ok when on track', () => {
      const r = need(run({ goals: [retire(34, 60, { savedSoFar: 500_00_00_000 })] }), 'retirement-ret');
      expect(r).toMatchObject({ level: 'ok', found: 'Retiring at 60: on track.' });
    });

    it('is medium when short but most of the way, high under half', () => {
      const mid = need(run({ goals: [retire(34, 60, { savedSoFar: saved(0.7) })] }), 'retirement-ret');
      expect(mid.level).toBe('medium');
      expect(mid.found).toMatch(/^Retiring at 60: 70% of the ₹\d+ needed is on its way, short by ₹\d+; ₹\d+ a month would close it\.$/);
      expect(need(run({ goals: [retire(34, 60, { savedSoFar: saved(0.3) })] }), 'retirement-ret').level).toBe('high');
    });

    it('counts investments linked to the plan', () => {
      const r = need(run({ goals: [base], summaries: [kind('fixed', saved(0.7), { goalId: 'ret' })] }), 'retirement-ret');
      expect(r.found).toContain('70%');
    });

    it('says what is missing from an unfinished plan', () => {
      const r = need(run({ goals: [retire(34, 60, { monthlyNeed: null })] }), 'retirement-ret');
      expect(r).toMatchObject({ level: 'unknown', action: { href: '/retirement?id=ret' } });
    });

    it('names whose plan it is when there are several people', () => {
      const r = run({ goals: [retire(34, 60, { memberId: 'a' })], members: [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Ravi' }] });
      expect(need(r, 'retirement-ret').title).toBe('Retirement savings · Asha');
      expect(need(run({ goals: [retire(34, 60, { memberId: 'a' })], members: [{ id: 'a', name: 'Asha' }] }), 'retirement-ret').title).toBe('Retirement savings');
    });

    it('ignores a closed plan', () => {
      expect(find(run({ goals: [retire(34, 60, { closed: 1 })] }), 'retirement-ret')).toBeUndefined();
      expect(need(run({ goals: [retire(34, 60, { closed: 1 })] }), 'retirement-gap').level).toBe('unknown');
    });
  });

  describe('goals', () => {
    const g = (over = {}) => goal({ id: 'g1', name: 'School fees', ...over });

    it('is medium when a goal has a saving planned that is not enough', () => {
      const r = need(run({ goals: [g({ monthlySaving: 100_00 })] }), 'goals-behind');
      expect(r.level).toBe('medium');
      expect(r.found).toBe('1 goal is behind: School fees (behind).');
    });

    it('is medium for a goal whose date has passed', () => {
      expect(need(run({ goals: [g({ targetDate: '2026-06-01' })] }), 'goals-behind').found).toContain('(overdue)');
    });

    it('is low when only a saving is missing', () => {
      const r = need(run({ goals: [g()] }), 'goals-behind');
      expect(r.level).toBe('low');
      expect(r.found).toBe('1 goal has no monthly saving planned: School fees (needs a plan).');
    });

    it('is ok when funded, and says nothing with no goals', () => {
      expect(need(run({ goals: [g({ savedSoFar: 10_00_000_00 })] }), 'goals-behind').level).toBe('ok');
      expect(find(run(), 'goals-behind')).toBeUndefined();
      expect(find(run({ goals: [g({ closed: 1 })] }), 'goals-behind')).toBeUndefined();
    });

    it('does not count retirement as a goal here', () => {
      expect(find(run({ goals: [retire(34, 60)] }), 'goals-behind')).toBeUndefined();
    });
  });
});

describe('cards in the picture', () => {
  it('runs with a card on the books without failing', () => {
    expect(() => run({ cards: [card()], transactions: M3.map((m) => earn(m, 1_00_000_00)) })).not.toThrow();
  });
});

describe('describeRisks', () => {
  const report = (counts: Partial<RiskReport['counts']>, risks: Partial<Risk>[] = []): RiskReport => ({
    risks: risks.map((r, i) => ({ id: `r${i}`, area: 'debt', title: 'T', level: 'ok', found: 'f', why: 'w', ...r })) as Risk[],
    counts: { high: 0, medium: 0, low: 0, ok: 0, unknown: 0, ...counts },
    blind: [],
  });

  it('says what needs attention and what is worth a look, naming the most serious', () => {
    const r = report({ high: 2, medium: 3, low: 1, unknown: 2 }, [{ level: 'high', title: 'Overdue payments' }]);
    expect(describeRisks(r)).toBe('2 need attention, 3 are worth a look, 1 is worth knowing. Most serious: Overdue payments. 2 could not be checked yet.');
  });

  it('uses the singular', () => {
    expect(describeRisks(report({ high: 1 }, [{ level: 'high', title: 'X' }]))).toBe('1 needs attention. Most serious: X.');
  });

  it('says plainly when nothing was found, and when some things could not be checked', () => {
    expect(describeRisks(report({ ok: 5 }))).toBe('No risks found in what you have entered.');
    expect(describeRisks(report({ ok: 5, unknown: 1 }))).toBe('No risks found in what you have entered. 1 could not be checked yet.');
  });

  it('does not name a "most serious" when there is only something worth knowing', () => {
    expect(describeRisks(report({ low: 2 }, [{ level: 'low', title: 'Y' }]))).toBe('2 are worth knowing.');
  });

  it('describes a real report', () => {
    const r = run({ policies: [policy({ nextDueDate: '2026-11-20' })] });
    expect(describeRisks(r)).toMatch(/need attention/);
    expect(describeRisks(r)).toContain('Most serious:');
  });
});
