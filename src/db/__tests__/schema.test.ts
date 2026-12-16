import { SYNC_TABLES } from '@/domain/types';
import { defaultOf, MIGRATIONS, columnsOf } from '../schema';

describe('schema migrations', () => {
  it('creates loans in v1 without the card-EMI columns, so v12 can add them on every install', () => {
    const v1Loans = MIGRATIONS[0].split('\n').find((l) => l.startsWith('CREATE TABLE IF NOT EXISTS "loans"'))!;
    for (const col of ['cardId', 'sourceTxnId', 'processingFee']) {
      expect(v1Loans).not.toContain(`"${col}"`);
      expect(MIGRATIONS[11]).toContain(`ADD COLUMN "${col}"`);
      expect(columnsOf('loans')).toContain(col);
    }
  });

  it('adds rule conditions in v13, with existing rules marked learned', () => {
    const v1Rules = MIGRATIONS[0].split('\n').find((l) => l.startsWith('CREATE TABLE IF NOT EXISTS "rules"'))!;
    expect(v1Rules).not.toContain('"learned"');
    expect(MIGRATIONS[12]).toContain('ALTER TABLE "rules" ADD COLUMN "learned" INTEGER NOT NULL DEFAULT 1;');
    expect(MIGRATIONS[12]).toContain(`ADD COLUMN "field" TEXT NOT NULL DEFAULT 'payee';`);
  });

  it('adds hidden categories as a column with a default, never in the v1 table', () => {
    expect(MIGRATIONS[15]).toBe('ALTER TABLE "categories" ADD COLUMN "hidden" INTEGER NOT NULL DEFAULT 0;');
    expect(MIGRATIONS[0]).not.toContain('"hidden"');
  });

  it('adds goals and a holding’s goal in v17, never in the tables v1 and v7 create', () => {
    expect(MIGRATIONS[0]).not.toContain('"goals"');
    const v7Holdings = MIGRATIONS[6].split('\n').find((l) => l.startsWith('CREATE TABLE IF NOT EXISTS "holdings"'))!;
    expect(v7Holdings).not.toContain('"goalId"');
    expect(MIGRATIONS[16]).toContain('CREATE TABLE IF NOT EXISTS "goals"');
    expect(MIGRATIONS[16]).toContain('ALTER TABLE "holdings" ADD COLUMN "goalId" TEXT;');
    expect(columnsOf('goals')).toEqual(expect.arrayContaining(['kind', 'targetAmount', 'savedSoFar', 'birthYear', 'retireAge', 'extra']));
    expect(columnsOf('holdings')).toContain('goalId');
  });

  it('adds shares and reminders in v18, as columns added to tables that already exist', () => {
    expect(MIGRATIONS[16]).not.toContain('goalShares');
    expect(MIGRATIONS[16]).not.toContain('remindDay');
    expect(MIGRATIONS[17]).toContain('ALTER TABLE "holdings" ADD COLUMN "goalShares" TEXT;');
    expect(MIGRATIONS[17]).toContain('ALTER TABLE "goals" ADD COLUMN "remindDay" INTEGER;');
    expect(columnsOf('holdings')).toContain('goalShares');
    expect(columnsOf('goals')).toContain('remindDay');
    // The goals table v17 creates has no remindDay: v18 adds it, on fresh installs too.
    expect(MIGRATIONS[16].split('\n').find((l) => l.startsWith('CREATE TABLE IF NOT EXISTS "goals"'))).not.toContain('remindDay');
  });

  it('gives a goal from an older phone its defaults', () => {
    expect(defaultOf('goals', 'savedSoFar')).toBe(0);
    expect(defaultOf('goals', 'closed')).toBe(0);
    expect(defaultOf('goals', 'targetDate')).toBeNull();
  });

  it('only ever appends migrations', () => {
    expect(MIGRATIONS).toHaveLength(19);
  });

  it('v19 creates the one-time dues table, synced like any other', () => {
    expect(MIGRATIONS[18]).toContain('CREATE TABLE IF NOT EXISTS "one_offs"');
    expect(SYNC_TABLES).toContain('one_offs');
    expect(defaultOf('one_offs', 'remindDays')).toBe(1);
    expect(defaultOf('one_offs', 'closed')).toBe(0);
    // Created in v19 only: earlier migrations, which also run on fresh installs, leave it out.
    expect(MIGRATIONS.slice(0, 18).some((m) => m.includes('"one_offs"'))).toBe(false);
  });
});

describe('defaultOf', () => {
  it("gives a missing column its SQL default, so a row from an older app version can't fail a write", () => {
    expect(defaultOf('categories', 'hidden')).toBe(0);
    expect(defaultOf('rules', 'learned')).toBe(1);
    expect(defaultOf('rules', 'field')).toBe('payee');
    expect(defaultOf('categories', 'parentId')).toBeNull();
    expect(defaultOf('categories', 'scope')).toBe('personal');
  });
});
