import { deflate, growSavings, inflate, monthlyRate, monthsUntil, parsePercent, parseWhole, requiredMonthly, roundUpRupee } from '../planning';

describe('rates', () => {
  it('compounds a monthly rate back to the yearly one', () => {
    for (const r of [0, 4, 6, 9, 12, 18]) expect(Math.pow(1 + monthlyRate(r), 12)).toBeCloseTo(1 + r / 100, 10);
    // 12% a year is 0.9489% a month (1.12^(1/12) − 1), not 1%.
    expect(monthlyRate(12)).toBeCloseTo(0.0094889, 6);
  });

  it('inflates and deflates', () => {
    // 1.06^12 = 2.012196: prices double in about 12 years at 6%.
    expect(inflate(100, 6, 12)).toBeCloseTo(201.2196, 3);
    expect(deflate(inflate(5_000_000, 7, 25), 7, 25)).toBeCloseTo(5_000_000, 4);
    expect(inflate(100, 0, 40)).toBe(100);
  });
});

describe('monthsUntil', () => {
  it('counts whole months and drops a part month', () => {
    expect(monthsUntil('2026-12-01', '2027-12-01')).toBe(12);
    expect(monthsUntil('2026-12-01', '2027-11-30')).toBe(11);
    expect(monthsUntil('2026-12-15', '2027-01-15')).toBe(1);
    expect(monthsUntil('2026-12-15', '2027-01-14')).toBe(0);
  });
  it('is negative once the date has passed', () => {
    expect(monthsUntil('2026-12-01', '2026-06-01')).toBe(-6);
  });
});

describe('roundUpRupee', () => {
  it('rounds up to a whole rupee, and leaves whole rupees alone', () => {
    expect(roundUpRupee(12_345)).toBe(12_400);
    expect(roundUpRupee(12_300)).toBe(12_300);
    expect(roundUpRupee(0)).toBe(0);
  });
});

describe('growSavings', () => {
  it('adds up exactly when nothing is earned', () => {
    expect(growSavings({ start: 1000, monthly: 100, ratePa: 0, months: 24 })).toBeCloseTo(3400, 9);
    expect(growSavings({ start: 1000, monthly: 100, ratePa: 0, months: 0 })).toBe(1000);
  });

  it('raises the saving every 12 months by the yearly increase', () => {
    // Year 1: 12 × 100 = 1200. Year 2: 12 × 110 = 1320. Plus the 1000 already there.
    expect(growSavings({ start: 1000, monthly: 100, stepUpPa: 10, ratePa: 0, months: 24 })).toBeCloseTo(3520, 9);
    // The first 12 months are not raised.
    expect(growSavings({ start: 0, monthly: 100, stepUpPa: 50, ratePa: 0, months: 12 })).toBeCloseTo(1200, 9);
  });

  it('matches the annuity formula', () => {
    // ₹1 a month for a year at 12% a year: (1.12 − 1) / 0.0094889 = 12.6466.
    expect(growSavings({ start: 0, monthly: 1, ratePa: 12, months: 12 })).toBeCloseTo(12.6466, 3);
    // A lump sum alone just compounds: 1000 × 1.12^2.
    expect(growSavings({ start: 1000, monthly: 0, ratePa: 12, months: 24 })).toBeCloseTo(1254.4, 1);
  });
});

describe('requiredMonthly', () => {
  it('is the saving that reaches the target exactly', () => {
    for (const stepUpPa of [0, 5, 10]) {
      const r = requiredMonthly({ target: 1_000_000_00, start: 50_000_00, stepUpPa, ratePa: 9, months: 180 })!;
      expect(growSavings({ start: 50_000_00, monthly: r, stepUpPa, ratePa: 9, months: 180 })).toBeCloseTo(1_000_000_00, 0);
    }
  });

  it('needs less when the saving is allowed to rise', () => {
    const flat = requiredMonthly({ target: 1e9, start: 0, ratePa: 9, months: 240 })!;
    const rising = requiredMonthly({ target: 1e9, start: 0, stepUpPa: 8, ratePa: 9, months: 240 })!;
    expect(rising).toBeLessThan(flat);
  });

  it('is zero when what is saved already gets there', () => {
    expect(requiredMonthly({ target: 100, start: 200, ratePa: 0, months: 12 })).toBe(0);
    // Growth alone: 100 × 1.1 ≥ 105 in a year.
    expect(requiredMonthly({ target: 105, start: 100, ratePa: 10, months: 12 })).toBe(0);
  });

  it('is null when the time has run out and it is not enough', () => {
    expect(requiredMonthly({ target: 500, start: 100, ratePa: 9, months: 0 })).toBeNull();
    expect(requiredMonthly({ target: 500, start: 100, ratePa: 9, months: -3 })).toBeNull();
  });

  it('without growth is the gap spread over the months', () => {
    expect(requiredMonthly({ target: 1300, start: 100, ratePa: 0, months: 12 })).toBeCloseTo(100, 9);
  });
});

describe('parsePercent', () => {
  it('reads a rate however it was typed', () => {
    expect(parsePercent('6')).toBe(6);
    expect(parsePercent(' 6.5% ')).toBe(6.5);
    expect(parsePercent('6,5')).toBe(6.5);
    expect(parsePercent('0')).toBe(0);
  });
  it('treats blank as "use the default"', () => {
    expect(parsePercent('')).toBeNull();
    expect(parsePercent('   ')).toBeNull();
  });
  it('flags what is not a rate instead of guessing', () => {
    for (const bad of ['abc', '6.555', '-3', '.5', '1e3', '6%%']) expect(parsePercent(bad)).toBeUndefined();
    expect(parsePercent('101')).toBeUndefined();
    expect(parsePercent('21', 20)).toBeUndefined();
    expect(parsePercent('20', 20)).toBe(20);
  });
});

describe('parseWhole', () => {
  it('reads a whole number in range', () => {
    expect(parseWhole('34', 18, 90)).toBe(34);
    expect(parseWhole(' 60 ', 18, 110)).toBe(60);
    expect(parseWhole('', 18, 90)).toBeNull();
  });
  it('flags decimals, text and out-of-range values', () => {
    expect(parseWhole('34.5', 18, 90)).toBeUndefined();
    expect(parseWhole('abc', 18, 90)).toBeUndefined();
    expect(parseWhole('17', 18, 90)).toBeUndefined();
    expect(parseWhole('91', 18, 90)).toBeUndefined();
  });
});
