import { EQUITY_FALL, bucketsOf, equityShare, equityWeight, exposure, shocked, worthOf } from '../exposure';
import { goalSummary } from './fixtures';

const fund = (assetClass: string, fundType: string | null, s: Record<string, unknown> = {}) =>
  goalSummary({ assetClass: assetClass as never, fundType: fundType as never, goalId: null }, { invested: 1_00_000_00, value: 1_00_000_00, ...s });

describe('how a holding splits across kinds', () => {
  it('counts shares as shares and equity funds as shares', () => {
    expect(bucketsOf({ assetClass: 'equity', fundType: null })).toEqual({ shares: 1, debt: 0, gold: 0, other: 0 });
    expect(bucketsOf({ assetClass: 'mf', fundType: 'equity' }).shares).toBe(1);
    expect(bucketsOf({ assetClass: 'mf', fundType: 'international' }).shares).toBe(1);
  });

  it('counts a fund with no type as shares, the cautious reading', () => {
    expect(bucketsOf({ assetClass: 'mf', fundType: null }).shares).toBe(1);
  });

  it('counts a balanced fund as half shares, half debt', () => {
    expect(bucketsOf({ assetClass: 'mf', fundType: 'hybrid' })).toEqual({ shares: 0.5, debt: 0.5, gold: 0, other: 0 });
  });

  it('counts debt and gold funds as neither shares', () => {
    expect(bucketsOf({ assetClass: 'mf', fundType: 'debt' }).debt).toBe(1);
    expect(bucketsOf({ assetClass: 'mf', fundType: 'gold' }).gold).toBe(1);
    expect(equityWeight({ assetClass: 'mf', fundType: 'debt' })).toBe(0);
  });

  it('puts metals, deposits, schemes, bonds and the rest where they belong', () => {
    expect(bucketsOf({ assetClass: 'gold', fundType: null }).gold).toBe(1);
    expect(bucketsOf({ assetClass: 'silver', fundType: null }).gold).toBe(1);
    expect(bucketsOf({ assetClass: 'bond', fundType: null }).debt).toBe(1);
    expect(bucketsOf({ assetClass: 'fixed', fundType: null }).debt).toBe(1);
    expect(bucketsOf({ assetClass: 'other', fundType: null }).other).toBe(1);
  });

  it('always adds up to the whole holding', () => {
    for (const assetClass of ['equity', 'mf', 'gold', 'silver', 'bond', 'fixed', 'other'] as const) {
      for (const fundType of [null, 'equity', 'debt', 'hybrid', 'gold', 'international'] as const) {
        const b = bucketsOf({ assetClass, fundType });
        expect(b.shares + b.debt + b.gold + b.other).toBeCloseTo(1, 10);
      }
    }
  });
});

describe('exposure', () => {
  it('adds up each kind, by value where priced and by cost where not', () => {
    const e = exposure([
      fund('equity', null, { value: 1_20_000_00 }),
      fund('mf', 'hybrid', { value: null, invested: 80_000_00 }),
      fund('gold', null, { value: 50_000_00 }),
      fund('fixed', null, { value: null, invested: 30_000_00 }),
    ]);
    expect(e.total).toBe(2_80_000_00);
    // Half of the ₹80,000 balanced fund is shares, half debt.
    expect(e.byBucket).toEqual({ shares: 1_60_000_00, debt: 70_000_00, gold: 50_000_00, other: 0 });
    expect(e.holdings).toBe(4);
  });

  it('counts funds with no type, and leaves out sold, closed and empty holdings', () => {
    const e = exposure([fund('mf', null), fund('equity', null), goalSummary({ closed: 1 }), goalSummary({}, { soldOut: true }), fund('gold', null, { value: 0, invested: 0 })]);
    expect(e.unsetFunds).toBe(1);
    expect(e.holdings).toBe(2);
  });

  it('is empty for nothing', () => {
    expect(exposure([])).toEqual({ total: 0, byBucket: { shares: 0, debt: 0, gold: 0, other: 0 }, unsetFunds: 0, holdings: 0 });
  });

  it('worthOf is the value, else what was paid', () => {
    expect(worthOf(fund('equity', null, { value: 5 }))).toBe(5);
    expect(worthOf(fund('equity', null, { value: null, invested: 7 }))).toBe(7);
  });
});

describe('a fall in shares', () => {
  it('is 35%, as the lessons say', () => {
    expect(EQUITY_FALL).toBe(0.35);
  });

  it('takes 35% off shares, and nothing off the rest', () => {
    const after = shocked([fund('equity', null), fund('gold', null), fund('fixed', null)]);
    expect(after.map(worthOf)).toEqual([65_000_00, 1_00_000_00, 1_00_000_00]);
  });

  it('takes 17.5% off a balanced fund', () => {
    expect(worthOf(shocked([fund('mf', 'hybrid')])[0])).toBe(82_500_00);
  });

  it('shocks the cost of an unpriced holding too, since that is what it is valued at', () => {
    const [s] = shocked([fund('equity', null, { value: null })]);
    expect(s.value).toBeNull();
    expect(worthOf(s)).toBe(65_000_00);
  });

  it('does not change what it was given', () => {
    const before = [fund('equity', null)];
    shocked(before);
    expect(worthOf(before[0])).toBe(1_00_000_00);
  });

  it('takes a different fall when asked', () => {
    expect(worthOf(shocked([fund('equity', null)], 0.5)[0])).toBe(50_000_00);
    expect(worthOf(shocked([fund('equity', null)], 0)[0])).toBe(1_00_000_00);
  });
});

describe('equityShare of what counts towards a goal', () => {
  it('is the part in shares, by value and by percent counted', () => {
    // ₹1,00,000 of shares (all counted) and ₹1,00,000 of gold (all counted): half.
    const r = equityShare([{ summary: fund('equity', null), percent: 100 }, { summary: fund('gold', null), percent: 100 }])!;
    expect(r.share).toBeCloseTo(0.5, 10);
    expect(r.amount).toBe(2_00_000_00);
  });

  it('counts only the percent of each holding that belongs to the goal', () => {
    // 50% of ₹1,00,000 shares = 50,000; 100% of ₹50,000 gold = 50,000 gold: half shares.
    const r = equityShare([{ summary: fund('equity', null), percent: 50 }, { summary: fund('gold', null, { value: 50_000_00 }), percent: 100 }])!;
    expect(r.share).toBeCloseTo(0.5, 10);
    expect(r.amount).toBe(1_00_000_00);
  });

  it('is null when nothing counts', () => {
    expect(equityShare([])).toBeNull();
  });
});
