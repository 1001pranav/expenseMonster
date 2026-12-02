import { averageMonthlyIncome, averageMonthlySpend, safetyNet, type SafetyInput } from '../checkup';
import { goal, goalSummary, policy, txn } from './fixtures';

// Complete months before today: Sep, Oct, Nov 2026.
const TODAY = '2026-12-01';
const months = ['2026-09', '2026-10', '2026-11'];
const on = (m: string) => `${m}-10T06:00:00.000Z`;
const spend = (m: string, amount: number, over = {}) => txn({ amount, occurredAt: on(m), ...over });
const salary = (m: string, amount = 1_00_000_00) => txn({ type: 'income', amount, occurredAt: on(m), categoryId: 'cat_salary' });

describe('averageMonthlySpend', () => {
  const living = months.map((m) => spend(m, 40_000_00));
  const emis = months.map((m) => spend(m, 10_000_00, { linkType: 'loan', linkId: 'loan-1' }));

  it('averages complete months, with or without loan EMIs', () => {
    expect(averageMonthlySpend([...living, ...emis], TODAY, { withEmis: true })).toEqual({ amount: 50_000_00, months: 3 });
    expect(averageMonthlySpend([...living, ...emis], TODAY, { withEmis: false })).toEqual({ amount: 40_000_00, months: 3 });
  });

  it('ignores the month in progress, however large', () => {
    const t = [...living, spend('2026-12', 9_00_000_00)];
    expect(averageMonthlySpend(t, TODAY, { withEmis: true })!.amount).toBe(40_000_00);
  });

  it('only averages months since tracking began', () => {
    const t = [spend('2026-10', 30_000_00), spend('2026-11', 50_000_00)];
    expect(averageMonthlySpend(t, TODAY, { withEmis: true })).toEqual({ amount: 40_000_00, months: 2 });
  });

  it('is null with no complete month of entries', () => {
    expect(averageMonthlySpend([], TODAY, { withEmis: true })).toBeNull();
    expect(averageMonthlySpend([spend('2026-12', 100)], TODAY, { withEmis: true })).toBeNull();
  });

  it('leaves out money moved into investments, old and new', () => {
    const t = [
      ...living,
      ...months.map((m) => spend(m, 20_000_00, { categoryId: 'cat_invest' })),
      ...months.map((m) => spend(m, 25_000_00, { type: 'transfer', linkType: 'investment' })),
    ];
    expect(averageMonthlySpend(t, TODAY, { withEmis: true })!.amount).toBe(40_000_00);
  });

  it('ignores unconfirmed and deleted entries', () => {
    const t = [...living, spend('2026-10', 99_000_00, { status: 'pending' }), spend('2026-10', 99_000_00, { deletedAt: '2026-11-01T00:00:00.000Z' })];
    expect(averageMonthlySpend(t, TODAY, { withEmis: true })!.amount).toBe(40_000_00);
  });
});

describe('averageMonthlyIncome', () => {
  it('averages what came in, without repayments of money you lent', () => {
    const t = [...months.map((m) => salary(m)), txn({ type: 'income', amount: 5_00_000_00, linkType: 'loan', occurredAt: on('2026-10') })];
    expect(averageMonthlyIncome(t, TODAY)).toEqual({ amount: 1_00_000_00, months: 3 });
  });
  it('is null when nothing came in', () => {
    expect(averageMonthlyIncome([spend('2026-10', 100)], TODAY)).toBeNull();
    expect(averageMonthlyIncome([], TODAY)).toBeNull();
  });
});

describe('safetyNet', () => {
  const find = (input: Partial<SafetyInput>, key: string) =>
    safetyNet({ transactions: [], goals: [], summaries: [], policies: [], members: [], ...input }, TODAY, (p) => `₹${p / 100}`).find((m) => m.key === key)!;
  const living = months.map((m) => spend(m, 50_000_00));
  const fund = (over = {}) => goal({ id: 'fund', kind: 'emergency', targetAmount: 3_00_000_00, targetDate: null, ...over });

  describe('emergency fund', () => {
    it('asks for a goal when there is none', () => {
      const m = find({ transactions: living }, 'emergency_fund');
      expect(m.status).toBe('unknown');
      expect(m.reason).toMatch(/Add one/);
    });

    it('needs a month of spending to measure against', () => {
      expect(find({ goals: [fund({ savedSoFar: 1_00_000_00 })] }, 'emergency_fund').status).toBe('unknown');
    });

    it('is good at 6 months or more', () => {
      const m = find({ transactions: living, goals: [fund({ savedSoFar: 3_00_000_00 })] }, 'emergency_fund');
      expect(m).toMatchObject({ value: '6 months', status: 'good' });
      expect(find({ transactions: living, goals: [fund({ savedSoFar: 4_00_000_00 })] }, 'emergency_fund').value).toBe('8 months');
    });

    it('is a watch from 3 months and a risk below', () => {
      expect(find({ transactions: living, goals: [fund({ savedSoFar: 1_50_000_00 })] }, 'emergency_fund')).toMatchObject({ value: '3 months', status: 'watch' });
      expect(find({ transactions: living, goals: [fund({ savedSoFar: 1_40_000_00 })] }, 'emergency_fund')).toMatchObject({ value: '2.8 months', status: 'risk' });
      expect(find({ transactions: living, goals: [fund()] }, 'emergency_fund')).toMatchObject({ value: '0 months', status: 'risk' });
    });

    it('counts investments linked to the fund as well as the typed amount', () => {
      const m = find({ transactions: living, goals: [fund({ savedSoFar: 1_80_000_00 })], summaries: [goalSummary({ goalId: 'fund' }, { value: 1_20_000_00 })] }, 'emergency_fund');
      expect(m.value).toBe('6 months');
    });

    it('counts loan EMIs: they are due in an emergency too', () => {
      const t = [...living, ...months.map((m) => spend(m, 10_000_00, { linkType: 'loan' }))];
      // 3,00,000 over 60,000 a month is 5 months, not 6.
      expect(find({ transactions: t, goals: [fund({ savedSoFar: 3_00_000_00 })] }, 'emergency_fund').value).toBe('5 months');
    });

    it('ignores closed funds', () => {
      expect(find({ transactions: living, goals: [fund({ closed: 1 })] }, 'emergency_fund').status).toBe('unknown');
    });

    it('says the figures it used', () => {
      const m = find({ transactions: living, goals: [fund({ savedSoFar: 1_50_000_00 })] }, 'emergency_fund');
      expect(m.reason).toContain('₹150000');
      expect(m.reason).toContain('₹50000 a month');
    });
  });

  describe('life cover', () => {
    const incomeTxns = months.map((m) => salary(m, 1_00_000_00));

    it('is a watch, not an alarm, when none is recorded', () => {
      expect(find({}, 'life_cover')).toMatchObject({ value: 'None', status: 'watch' });
    });

    it('compares cover with yearly income', () => {
      // Yearly income 12,00,000.
      const cover = (sa: number) => find({ transactions: incomeTxns, policies: [policy({ sumAssured: sa })] }, 'life_cover');
      expect(cover(1_20_00_000_00)).toMatchObject({ value: '10× income', status: 'good' });
      expect(cover(60_00_000_00)).toMatchObject({ value: '5× income', status: 'watch' });
      expect(cover(30_00_000_00)).toMatchObject({ value: '2.5× income', status: 'risk' });
    });

    it('adds term and life policies, and skips ended, deleted and other kinds', () => {
      const m = find(
        {
          transactions: incomeTxns,
          policies: [
            policy({ sumAssured: 60_00_000_00 }),
            policy({ type: 'life', sumAssured: 60_00_000_00 }),
            policy({ active: 0, sumAssured: 9_99_00_000_00 }),
            policy({ deletedAt: '2026-01-01T00:00:00.000Z', sumAssured: 9_99_00_000_00 }),
            policy({ type: 'health', sumAssured: 9_99_00_000_00 }),
          ],
        },
        'life_cover',
      );
      expect(m.value).toBe('10× income');
    });

    it('does not guess without income, or without a sum assured', () => {
      expect(find({ policies: [policy()] }, 'life_cover').status).toBe('unknown');
      expect(find({ transactions: incomeTxns, policies: [policy({ sumAssured: null })] }, 'life_cover').status).toBe('unknown');
    });
  });

  describe('health cover', () => {
    const members = [
      { id: 'a', name: 'Asha' },
      { id: 'b', name: 'Ravi' },
      { id: 'c', name: 'Mira' },
    ];
    const health = (ids: string[] | null, over = {}) => policy({ type: 'health', coveredMemberIds: ids ? JSON.stringify(ids) : null, ...over });

    it('is a risk with no health policy', () => {
      expect(find({ members }, 'health_cover')).toMatchObject({ value: 'None', status: 'risk' });
      expect(find({ members, policies: [health(['a'], { active: 0 })] }, 'health_cover').status).toBe('risk');
    });

    it('names who is not covered', () => {
      const m = find({ members, policies: [health(['a', 'b'])] }, 'health_cover');
      expect(m).toMatchObject({ value: '2 of 3 covered', status: 'watch' });
      expect(m.reason).toBe('Not on any health policy: Mira.');
    });

    it('combines several policies', () => {
      expect(find({ members, policies: [health(['a']), health(['b', 'c'])] }, 'health_cover')).toMatchObject({ value: 'Everyone', status: 'good' });
    });

    it('does not claim to know who is covered when the policy does not say', () => {
      const m = find({ members, policies: [health(null)] }, 'health_cover');
      expect(m.status).toBe('good');
      expect(m.reason).toMatch(/Add who each one covers/);
    });

    it('survives damaged member data', () => {
      expect(find({ members, policies: [health(null, { coveredMemberIds: '{not json' })] }, 'health_cover').status).toBe('good');
    });
  });
});
