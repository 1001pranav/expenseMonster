/// <reference types="node" />
import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { GLOSSARY, INFLATION, COMPOUNDING, LESSONS, LESSON_GROUPS, LESSON_IDS, buildLearnContext, lessonById, suggestedLessons, type LearnContext } from '../lessons';

const money = (p: number) => `₹${Math.round(p / 100)}`;
const ctx = (over: Partial<LearnContext> = {}): LearnContext => ({ metrics: {}, monthlySpend: null, retirement: null, money, ...over });
const metric = (status: 'good' | 'watch' | 'risk' | 'unknown', value = '10%', reason = 'Because.') => ({ value, status, reason });

/** Does `src/app` have a screen for this path? Folders written (like this) in brackets don't add to the path. */
function routeExists(path: string): boolean {
  const walk = (dir: string, segs: string[]): boolean => {
    const entries = readdirSync(dir, { withFileTypes: true });
    const groups = entries.filter((e) => e.isDirectory() && /^\(.+\)$/.test(e.name)).map((e) => join(dir, e.name));
    if (!segs.length) return existsSync(join(dir, 'index.tsx')) || groups.some((g) => walk(g, segs));
    const [head, ...rest] = segs;
    if (!rest.length && existsSync(join(dir, `${head}.tsx`))) return true;
    if (existsSync(join(dir, head)) && walk(join(dir, head), rest)) return true;
    return groups.some((g) => walk(g, segs));
  };
  return walk(join(__dirname, '../../app'), path.split('/').filter(Boolean));
}

describe('the route check', () => {
  it('finds screens, including ones inside a (group) folder, and rejects ones that are not there', () => {
    expect(routeExists('/retirement')).toBe(true);
    expect(routeExists('/dues')).toBe(true);
    expect(routeExists('/investments')).toBe(true);
    expect(routeExists('/policy/new')).toBe(true);
    expect(routeExists('/goals/new')).toBe(true);
    expect(routeExists('/nope')).toBe(false);
    expect(routeExists('/goals/nope')).toBe(false);
  });
});

describe('lessons', () => {
  it('has each id once, in a known group', () => {
    expect(LESSONS.map((l) => l.id)).toEqual([...LESSON_IDS]);
    expect(new Set(LESSON_IDS).size).toBe(LESSON_IDS.length);
    const groups = LESSON_GROUPS.map((g) => g.id);
    for (const l of LESSONS) expect(groups).toContain(l.group);
    for (const g of groups) expect(LESSONS.some((l) => l.group === g)).toBe(true);
  });

  it('is short enough to read in about a minute', () => {
    for (const l of LESSONS) {
      expect(l.title.length).toBeGreaterThan(0);
      expect(l.hook.length).toBeGreaterThan(0);
      expect(l.points.length).toBeGreaterThanOrEqual(3);
      expect(l.points.length).toBeLessThanOrEqual(5);
      for (const p of l.points) expect(p.length).toBeLessThanOrEqual(360);
      const words = l.points.join(' ').split(/\s+/).length;
      expect(words).toBeLessThanOrEqual(260);
    }
  });

  it('never promises, and never quotes what goes stale', () => {
    const text = JSON.stringify(LESSONS);
    expect(text).not.toMatch(/guarantee|risk[- ]free|sure[- ]shot|get rich|double your money/i);
    // Tax slabs and sections change; the Tax screen owns them.
    expect(text).not.toMatch(/\b80C\b|\b80D\b|slab/i);
  });

  it('only links to screens that exist', () => {
    for (const l of LESSONS) {
      if (!l.tryThis) continue;
      expect(l.tryThis.label.length).toBeGreaterThan(0);
      expect({ id: l.id, href: l.tryThis.href, found: routeExists(l.tryThis.href.split('?')[0]) }).toMatchObject({ found: true });
    }
  });

  it('finds a lesson by id', () => {
    expect(lessonById('gold')!.title).toMatch(/Gold/);
    expect(lessonById('nope')).toBeUndefined();
  });
});

describe('figures in the lessons come from the maths', () => {
  it('compounding: ₹5,000 a month at 10% is about ₹35.9 lakh over 20 years and ₹10 lakh over 10', () => {
    // Worked by hand: (1.1^20 − 1) / (1.1^(1/12) − 1) × 5,000 = 718.28 × 5,000 = ₹35.91 lakh; 10 years: 199.87 × 5,000 = ₹9.99 lakh.
    expect(COMPOUNDING.twenty.grows / 100).toBeGreaterThan(3_580_000);
    expect(COMPOUNDING.twenty.grows / 100).toBeLessThan(3_600_000);
    expect(COMPOUNDING.ten.grows / 100).toBeGreaterThan(990_000);
    expect(COMPOUNDING.ten.grows / 100).toBeLessThan(1_010_000);
    expect(COMPOUNDING.twenty.paid / 100).toBe(1_200_000);
  });

  it('compounding: the claims the lesson makes are true', () => {
    // "Half the time, and less than a third of the result."
    expect(COMPOUNDING.ten.paid / COMPOUNDING.twenty.paid).toBe(0.5);
    expect(COMPOUNDING.ten.grows / COMPOUNDING.twenty.grows).toBeLessThan(1 / 3);
    const text = lessonById('compounding')!.points.join(' ');
    expect(text).toContain('₹35.9L');
    expect(text).toContain('₹9.99L');
    expect(text).toContain('₹12L');
  });

  it('inflation: prices double in about 12 years at 6%', () => {
    // 1.06^12 = 2.0122: ₹100 becomes ₹201, and ₹1,00,000 buys what ₹49,697 buys now.
    expect(INFLATION.hundred / 100).toBeCloseTo(201.22, 1);
    expect(INFLATION.lakhToday / 100).toBeCloseTo(49_696.9, 0);
    const text = lessonById('inflation')!.points.join(' ');
    expect(text).toContain('₹201');
    expect(text).toContain('₹49,697');
    // The rule of 72 the lesson quotes.
    expect(72 / 6).toBe(12);
  });
});

describe('where you stand', () => {
  it('says nothing without data', () => {
    for (const l of LESSONS) expect({ id: l.id, line: l.standing?.(ctx()) ?? null }).toEqual({ id: l.id, line: null });
  });

  it('says nothing for a figure the app could not measure', () => {
    const c = ctx({ metrics: { savings_rate: metric('unknown') } });
    expect(lessonById('pay-yourself-first')!.standing!(c)).toBeNull();
  });

  it('shows the reader’s own figure and why', () => {
    const c = ctx({
      metrics: {
        savings_rate: metric('good', '24%', 'Income and spending over the last 3 full months.'),
        emi_to_income: metric('watch', '35%', 'EMIs against income.'),
        card_utilisation: metric('good', '12%', 'Owed on limits.'),
        life_cover: metric('risk', '3× income', 'Cover against yearly income.'),
        health_cover: metric('watch', '2 of 3 covered', 'Not on any health policy: Mira.'),
        emergency_fund: metric('risk', '1.5 months', 'Covers about 1.5 months.'),
      },
    });
    const line = (id: string) => lessonById(id)!.standing!(c)!;
    expect(line('pay-yourself-first')).toBe('Your savings rate is 24%. Income and spending over the last 3 full months.');
    expect(line('emis')).toContain('35%');
    expect(line('credit-cards')).toContain('12%');
    expect(line('term-insurance')).toContain('3× income');
    expect(line('health-insurance')).toContain('Mira');
    expect(line('emergency-fund')).toContain('1.5 months');
  });

  it('works out six months of spending when there is no fund yet', () => {
    const c = ctx({ monthlySpend: 50_000_00 });
    expect(lessonById('emergency-fund')!.standing!(c)).toBe('Your usual spending is ₹50000 a month, so 6 months would be ₹300000.');
  });

  it('shows what spending becomes after 20 years of inflation', () => {
    // 50,000 × 1.06^20 = 50,000 × 3.2071 = 1,60,357.
    expect(lessonById('inflation')!.standing!(ctx({ monthlySpend: 50_000_00 }))).toContain('₹160357');
  });

  it('shows whole rupees, not stray paise, in the reader’s own figures', () => {
    // An average of three months is rarely whole rupees.
    const c = ctx({ monthlySpend: 41_234_57, money: (p) => `₹${p / 100}` });
    expect(lessonById('emergency-fund')!.standing!(c)).toBe('Your usual spending is ₹41235 a month, so 6 months would be ₹247407.');
    expect(lessonById('inflation')!.standing!(c)).not.toMatch(/\.\d/);
  });

  it('shows the retirement plan on the retirement lesson', () => {
    expect(lessonById('how-much-is-enough')!.standing!(ctx({ retirement: 'Retire at 60: needs ₹9Cr.' }))).toBe('Retire at 60: needs ₹9Cr.');
  });
});

describe('suggestedLessons', () => {
  it('puts what is at risk first, then what is worth watching', () => {
    const c = ctx({ metrics: { savings_rate: metric('watch'), life_cover: metric('risk'), emergency_fund: metric('good'), emi_to_income: metric('watch') } });
    expect(suggestedLessons(c).map((l) => l.id)).toEqual(['term-insurance', 'pay-yourself-first', 'emis']);
  });

  it('suggests nothing when all is well or unknown', () => {
    expect(suggestedLessons(ctx())).toEqual([]);
    expect(suggestedLessons(ctx({ metrics: { savings_rate: metric('good'), life_cover: metric('unknown') } }))).toEqual([]);
  });

  it('is limited', () => {
    const all = Object.fromEntries(['savings_rate', 'emi_to_income', 'card_utilisation', 'emergency_fund', 'life_cover', 'health_cover'].map((k) => [k, metric('risk')]));
    expect(suggestedLessons(ctx({ metrics: all })).length).toBe(3);
    expect(suggestedLessons(ctx({ metrics: all }), 5).length).toBe(5);
  });
});

describe('buildLearnContext', () => {
  it('indexes what the app measures by key', () => {
    const c = buildLearnContext(
      [{ key: 'savings_rate', label: 'Savings rate', value: '20%', status: 'good', reason: 'r1' }],
      [{ key: 'life_cover', label: 'Life cover', value: 'None', status: 'watch', reason: 'r2' }],
      50_000_00,
      null,
      money,
    );
    expect(c.metrics.savings_rate).toEqual({ value: '20%', status: 'good', reason: 'r1' });
    expect(c.metrics.life_cover!.status).toBe('watch');
    expect(c.monthlySpend).toBe(50_000_00);
  });
});

describe('glossary', () => {
  it('is alphabetical, with no repeats and short meanings', () => {
    const terms = GLOSSARY.map((t) => t.term);
    expect(new Set(terms.map((t) => t.toLowerCase())).size).toBe(terms.length);
    for (let i = 1; i < terms.length; i++) expect(terms[i - 1].localeCompare(terms[i], 'en', { sensitivity: 'base' })).toBeLessThan(0);
    for (const t of GLOSSARY) {
      expect(t.meaning.length).toBeGreaterThan(10);
      expect(t.meaning.length).toBeLessThanOrEqual(200);
      expect(t.meaning).toMatch(/[.)]$/);
    }
  });

  it('explains the real return example it gives', () => {
    // (1.09 / 1.06) − 1 = 2.83%.
    expect(1.09 / 1.06 - 1).toBeCloseTo(0.0283, 4);
    expect(GLOSSARY.find((t) => t.term === 'Real return')!.meaning).toContain('2.8%');
  });
});
