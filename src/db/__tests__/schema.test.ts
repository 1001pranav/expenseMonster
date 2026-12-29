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
    expect(MIGRATIONS).toHaveLength(21);
  });

  it('v20 creates groups and adds an entry’s group, never in the tables earlier migrations create', () => {
    expect(MIGRATIONS[19]).toContain('CREATE TABLE IF NOT EXISTS "groups"');
    expect(MIGRATIONS[19]).toContain('ALTER TABLE "transactions" ADD COLUMN "groupId" TEXT;');
    expect(MIGRATIONS[19]).toContain('ON transactions(groupId)');
    // Fresh installs run every migration: v1's transactions table must not have groupId already.
    const v1Txns = MIGRATIONS[0].split('\n').find((l) => l.startsWith('CREATE TABLE IF NOT EXISTS "transactions"'))!;
    expect(v1Txns).not.toContain('"groupId"');
    expect(MIGRATIONS.slice(0, 19).some((m) => m.includes('"groups"'))).toBe(false);
    expect(columnsOf('transactions')).toContain('groupId');
    expect(columnsOf('groups')).toEqual(expect.arrayContaining(['name', 'icon', 'startDate', 'endDate', 'budget', 'settledAt', 'note', 'extra']));
    // The groups table is created with extra (v4+) and every column of its own.
    const create = MIGRATIONS[19].split('\n').find((l) => l.startsWith('CREATE TABLE IF NOT EXISTS "groups"'))!;
    for (const c of ['name', 'icon', 'startDate', 'endDate', 'budget', 'settledAt', 'note', 'extra']) expect(create).toContain(`"${c}"`);
  });

  it('v21 adds who’s in a group and whether it collects, never in the groups table v20 creates', () => {
    expect(MIGRATIONS[20]).toContain('ALTER TABLE "groups" ADD COLUMN "people" TEXT;');
    expect(MIGRATIONS[20]).toContain('ALTER TABLE "groups" ADD COLUMN "collect" INTEGER NOT NULL DEFAULT 1;');
    // Fresh installs run v20 then v21: v20's table must not have them already, or v21 would add them twice.
    const create = MIGRATIONS[19].split('\n').find((l) => l.startsWith('CREATE TABLE IF NOT EXISTS "groups"'))!;
    expect(create).not.toContain('"people"');
    expect(create).not.toContain('"collect"');
    expect(columnsOf('groups')).toEqual(expect.arrayContaining(['people', 'collect']));
  });

  it('gives a group from an older phone the whole household and collecting on, as it behaved there', () => {
    expect(defaultOf('groups', 'people')).toBeNull();
    expect(defaultOf('groups', 'collect')).toBe(1);
  });

  it('syncs groups before the entries that point at them', () => {
    expect(SYNC_TABLES.indexOf('groups')).toBeGreaterThan(-1);
    expect(SYNC_TABLES.indexOf('groups')).toBeLessThan(SYNC_TABLES.indexOf('transactions'));
  });

  it('gives an entry from an older phone no group, and a group its defaults', () => {
    expect(defaultOf('transactions', 'groupId')).toBeNull();
    expect(defaultOf('groups', 'budget')).toBeNull();
    expect(defaultOf('groups', 'settledAt')).toBeNull();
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
