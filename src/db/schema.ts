import { EXTRA } from '@/domain/sync/forward';
import type { TableName } from '@/domain/types';

const COMMON: Record<string, string> = {
  id: 'TEXT PRIMARY KEY NOT NULL',
  createdAt: 'TEXT NOT NULL',
  updatedAt: 'TEXT NOT NULL',
  deletedAt: 'TEXT',
  deviceId: 'TEXT NOT NULL',
  scope: "TEXT NOT NULL DEFAULT 'personal'",
};

const T = 'TEXT';
const TN = 'TEXT NOT NULL';
const I = 'INTEGER';
const IN0 = 'INTEGER NOT NULL DEFAULT 0';
const R = 'REAL';

/** Column definitions double as the write whitelist: unknown keys are never interpolated into SQL. */
export const TABLES: Record<TableName, Record<string, string>> = {
  accounts: { name: TN, type: TN, last4: T, openingBalance: IN0 },
  cards: { name: TN, last4: T, statementDay: I, dueDay: I, creditLimit: I, color: T },
  card_overrides: { cardId: TN, statementDate: TN, total: IN0, minDue: I },
  categories: { name: TN, icon: TN, color: TN, kind: TN, parentId: T, sortOrder: IN0, hidden: IN0 },
  members: { name: TN, upiId: T, phone: T, color: TN },
  transactions: {
    type: TN,
    amount: IN0,
    occurredAt: TN,
    categoryId: T,
    accountId: T,
    method: TN,
    cardId: T,
    payee: T,
    vpa: T,
    note: T,
    memberId: T,
    toMemberId: T,
    splitWith: T,
    splits: T,
    linkType: T,
    linkId: T,
    source: TN,
    sourceRef: T,
    sourceHash: T,
    confidence: R,
    flags: T,
    status: TN,
    attachment: T,
    groupId: T,
  },
  loans: {
    name: TN,
    direction: TN,
    kind: TN,
    lender: T,
    memberId: T,
    principal: IN0,
    ratePa: R,
    interestType: TN,
    tenureMonths: I,
    firstEmiDate: TN,
    emi: IN0,
    paidBeforeTracking: IN0,
    closed: IN0,
    upiId: T,
    note: T,
    // v12: an EMI on a credit card (cardId set) is billed on that card's statements.
    cardId: T,
    sourceTxnId: T,
    processingFee: IN0,
  },
  billers: {
    name: TN,
    type: TN,
    provider: T,
    consumerNo: T,
    frequency: TN,
    amountMode: TN,
    fixedAmount: I,
    billDay: I,
    dueOffsetDays: I,
    autopay: IN0,
    defaultMethod: T,
    defaultCardId: T,
    upiId: T,
    validityDays: I,
    categoryId: T,
    usageUnit: T,
    active: 'INTEGER NOT NULL DEFAULT 1',
  },
  bills: {
    billerId: TN,
    periodFrom: T,
    periodTo: T,
    billDate: TN,
    dueDate: TN,
    amount: IN0,
    lateFee: IN0,
    usage: R,
    validUntil: T,
    status: TN,
    attachment: T,
    sourceHash: T,
  },
  policies: {
    type: TN,
    insurer: TN,
    policyNo: T,
    name: TN,
    sumAssured: I,
    premium: IN0,
    frequency: TN,
    nextDueDate: TN,
    endDate: T,
    coveredMemberIds: T,
    nominee: T,
    autopay: IN0,
    active: 'INTEGER NOT NULL DEFAULT 1',
  },
  incomes: { name: TN, amount: IN0, frequency: TN, nextDate: TN, accountId: T, categoryId: T, active: 'INTEGER NOT NULL DEFAULT 1' },
  budgets: { categoryId: TN, month: TN, amount: IN0 },
  rules: {
    pattern: TN,
    categoryId: TN,
    field: "TEXT NOT NULL DEFAULT 'payee'",
    source: "TEXT NOT NULL DEFAULT 'any'",
    method: T,
    cardId: T,
    accountId: T,
    rename: T,
    learned: 'INTEGER NOT NULL DEFAULT 1',
  },
  sms_formats: { name: TN, sender: T, pattern: TN, roles: TN, direction: TN, isCard: IN0, active: 'INTEGER NOT NULL DEFAULT 1' },
  sms_senders: { sender: TN, name: T, kind: TN, accountId: T, cardId: T },
  devices: { name: TN, publicKey: T },
  household: { headDeviceId: T, keyId: T, removed: T },
  sync_holds: { holdDevice: T, since: T, until: T, tbl: T, recordId: T, decision: TN, note: T },
  key_grants: { recipient: TN, keyId: TN, sealed: TN },
  goals: {
    kind: TN,
    name: TN,
    memberId: T,
    targetAmount: I,
    targetDate: T,
    inflationPa: R,
    returnPa: R,
    stepUpPa: R,
    savedSoFar: IN0,
    monthlySaving: I,
    closed: IN0,
    note: T,
    // Retirement only; null on every other kind.
    birthYear: I,
    retireAge: I,
    planToAge: I,
    monthlyNeed: I,
    returnPostPa: R,
    pensionMonthly: I,
    remindDay: I,
  },
  holdings: { assetClass: TN, form: T, fundType: T, name: TN, symbol: T, unit: TN, purity: T, memberId: T, priceNow: I, priceAsOf: T, priceSource: T, faceValue: I, couponRate: R, maturityDate: T, closed: IN0, note: T, goalId: T, goalShares: T },
  one_offs: { kind: TN, name: TN, person: T, amount: IN0, dueDate: TN, remindDays: 'INTEGER NOT NULL DEFAULT 1', categoryId: T, upiId: T, note: T, closed: IN0, startTxnId: T },
  trades: { holdingId: TN, side: TN, tradeDate: TN, amount: IN0, amountUnknown: IN0, quantity: I, unitPrice: I, charges: IN0, taxes: IN0, refRate: I, refSource: T, txnId: T },
  groups: { name: TN, icon: TN, startDate: T, endDate: T, budget: I, settledAt: T, note: T, people: T, collect: 'INTEGER NOT NULL DEFAULT 1' },
};

/** Tables created after v1, by the migration that created them (older migrations must skip them). */
const CREATED_IN: Partial<Record<TableName, number>> = { sms_formats: 2, devices: 5, household: 5, sync_holds: 5, key_grants: 6, holdings: 7, trades: 7, sms_senders: 14, goals: 17, one_offs: 19, groups: 20 };
/** Columns added to an existing table, by the migration that added them (with ALTER TABLE). */
const ADDED_IN: Partial<Record<TableName, Record<string, number>>> = {
  devices: { publicKey: 6 },
  household: { keyId: 6, removed: 6 },
  holdings: { fundType: 8, priceSource: 9, faceValue: 10, couponRate: 10, maturityDate: 10, goalId: 17, goalShares: 18 },
  trades: { amountUnknown: 11 },
  loans: { cardId: 12, sourceTxnId: 12, processingFee: 12 },
  rules: { field: 13, source: 13, method: 13, cardId: 13, accountId: 13, rename: 13, learned: 13 },
  categories: { hidden: 16 },
  goals: { remindDay: 18 },
  transactions: { groupId: 20 },
  groups: { people: 21, collect: 21 },
};
const EXTRA_ADDED_IN = 4;
const tablesAt = (version: number) => (Object.keys(TABLES) as TableName[]).filter((t) => (CREATED_IN[t] ?? 1) <= version);

/** Column → SQL type, as checked on rows from other phones (domain/sync/validate.ts). */
export const columnDefsOf = (table: TableName): Record<string, string> => ({ ...COMMON, ...TABLES[table] });

/**
 * The value a column takes when a row doesn't have it: its SQL DEFAULT, or null. A row from a phone
 * on an older app version lacks columns added since (e.g. categories.hidden); writing null into a
 * NOT NULL column would make the whole write fail.
 */
export function defaultOf(table: TableName, column: string): string | number | null {
  const def = columnDefsOf(table)[column] ?? '';
  const m = /DEFAULT\s+('(?:[^']|'')*'|-?\d+(?:\.\d+)?)/.exec(def);
  if (!m) return null;
  return m[1].startsWith("'") ? m[1].slice(1, -1).replace(/''/g, "'") : Number(m[1]);
}

/** Every column, including `extra`: fields from a newer app version (domain/sync/forward.ts). */
export const columnsOf = (table: TableName) => [...Object.keys(COMMON), ...Object.keys(TABLES[table]), EXTRA];

/**
 * The table as migration `version` creates it. Migrations run on fresh installs too, so a column
 * added later (ADDED_IN, `extra`) is left out here and added by its own ALTER TABLE migration;
 * otherwise a fresh install would add it twice.
 */
function createTable(name: TableName, version: number): string {
  const later = ADDED_IN[name] ?? {};
  const own = Object.fromEntries(Object.entries(TABLES[name]).filter(([c]) => (later[c] ?? 0) <= version));
  const cols = { ...COMMON, ...own, ...(version >= EXTRA_ADDED_IN ? { [EXTRA]: T } : {}) };
  const body = Object.entries(cols)
    .map(([c, def]) => `"${c}" ${def}`)
    .join(', ');
  return `CREATE TABLE IF NOT EXISTS "${name}" (${body});\nCREATE INDEX IF NOT EXISTS "${name}_updated" ON "${name}"(updatedAt);`;
}

/** Append-only. Each entry runs once, tracked with PRAGMA user_version. */
export const MIGRATIONS: string[] = [
  [
    // v1 tables (later tables get their own migration below).
    ...tablesAt(1).map((t) => createTable(t, 1)),
    'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);',
    'CREATE TABLE IF NOT EXISTS peers (deviceId TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, lastSentAt TEXT, lastReceivedAt TEXT, pairedAt TEXT NOT NULL);',
    'CREATE INDEX IF NOT EXISTS txn_when ON transactions(occurredAt);',
    'CREATE INDEX IF NOT EXISTS txn_link ON transactions(linkType, linkId);',
    'CREATE INDEX IF NOT EXISTS txn_ref ON transactions(sourceRef);',
    'CREATE INDEX IF NOT EXISTS txn_hash ON transactions(sourceHash);',
    'CREATE INDEX IF NOT EXISTS bills_biller ON bills(billerId);',
  ].join('\n'),
  // v2: user-taught SMS formats.
  createTable('sms_formats', 2),
  // v3: per-record cloud sync. For each household record: the server seq this phone last saw and
  // the updatedAt it had then. A row whose updatedAt differs has local edits to push.
  [
    'CREATE TABLE IF NOT EXISTS cloud_records (space TEXT NOT NULL, tbl TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, updatedAt TEXT NOT NULL, PRIMARY KEY (space, tbl, id));',
  ].join('\n'),
  // v4: keep data from newer app versions (domain/sync/forward.ts): unknown fields per row, and
  // whole records of tables this version doesn't have yet (never synced from here).
  [
    ...tablesAt(3).map((t) => `ALTER TABLE "${t}" ADD COLUMN "${EXTRA}" TEXT;`),
    'CREATE TABLE IF NOT EXISTS held_records (tbl TEXT NOT NULL, id TEXT NOT NULL, row TEXT NOT NULL, PRIMARY KEY (tbl, id));',
  ].join('\n'),
  // v5: household head and review (domain/sync/holds.ts, services/holds.ts). Synced: phones, who is
  // head, the head's rules. Local only: rows set aside for review, and versions replaced by other
  // phones' edits (so a held edit can be undone without asking anyone).
  [
    createTable('devices', 5),
    createTable('household', 5),
    createTable('sync_holds', 5),
    'CREATE TABLE IF NOT EXISTS aside_records (tbl TEXT NOT NULL, id TEXT NOT NULL, row TEXT NOT NULL, reason TEXT NOT NULL, receivedAt TEXT NOT NULL, PRIMARY KEY (tbl, id));',
    'CREATE TABLE IF NOT EXISTS row_history (tbl TEXT NOT NULL, id TEXT NOT NULL, updatedAt TEXT NOT NULL, row TEXT NOT NULL, savedAt TEXT NOT NULL, PRIMARY KEY (tbl, id, updatedAt));',
  ].join('\n'),
  // v6: removing a phone (services/rotation.ts): each phone's public key, the household's current key
  // id and removed phones, and the new key sealed to each remaining phone.
  [
    'ALTER TABLE "devices" ADD COLUMN "publicKey" TEXT;',
    'ALTER TABLE "household" ADD COLUMN "keyId" TEXT;',
    'ALTER TABLE "household" ADD COLUMN "removed" TEXT;',
    createTable('key_grants', 6),
  ].join('\n'),
  // v7: investments (domain/investments.ts). The money side stays a transaction (a transfer,
  // linkType 'investment'); these hold what was bought.
  [createTable('holdings', 7), createTable('trades', 7), 'CREATE INDEX IF NOT EXISTS trades_holding ON trades(holdingId);'].join('\n'),
  // v8: what a mutual fund invests in, which decides how its gains are taxed (domain/capitalGains.ts).
  'ALTER TABLE "holdings" ADD COLUMN "fundType" TEXT;',
  // v9: where a holding's current price came from: 'manual', or 'amfi' (services/navPrices.ts).
  'ALTER TABLE "holdings" ADD COLUMN "priceSource" TEXT;',
  // v10: bonds (assetClass 'bond'): face value, coupon and maturity.
  ['ALTER TABLE "holdings" ADD COLUMN "faceValue" INTEGER;', 'ALTER TABLE "holdings" ADD COLUMN "couponRate" REAL;', 'ALTER TABLE "holdings" ADD COLUMN "maturityDate" TEXT;'].join('\n'),
  // v11: nothing is mandatory: a trade can be saved without its amount, which is then unknown, not zero.
  'ALTER TABLE "trades" ADD COLUMN "amountUnknown" INTEGER NOT NULL DEFAULT 0;',
  // v12: credit card EMIs. Existing loans get NULL / 0 and behave exactly as before.
  ['ALTER TABLE "loans" ADD COLUMN "cardId" TEXT;', 'ALTER TABLE "loans" ADD COLUMN "sourceTxnId" TEXT;', 'ALTER TABLE "loans" ADD COLUMN "processingFee" INTEGER NOT NULL DEFAULT 0;'].join('\n'),
  // v13: rules with conditions and actions. Existing rules were all learned from filing: learned = 1.
  ['field', 'source', 'method', 'cardId', 'accountId', 'rename', 'learned'].map((c) => `ALTER TABLE "rules" ADD COLUMN "${c}" ${TABLES.rules[c]};`).join('\n'),
  // v14: SMS senders marked as a bank (optionally linked to an account / card) or blocked.
  createTable('sms_senders', 14),
  // v15: the SMS (and, later, a screenshot's OCR text) behind a capture still waiting in Review, so it can be shown there. This phone only
  // (not a synced table, not in backups); deleted once the capture is approved or rejected.
  'CREATE TABLE IF NOT EXISTS capture_texts (txnId TEXT PRIMARY KEY NOT NULL, sender TEXT, body TEXT NOT NULL, receivedAt TEXT);',
  // v16: categories can be hidden: kept for the entries filed under them, left out of pickers.
  // Existing categories get 0 (shown). Older app versions keep the field in `extra` when syncing.
  'ALTER TABLE "categories" ADD COLUMN "hidden" INTEGER NOT NULL DEFAULT 0;',
  // v17: goals and retirement (domain/goals.ts, domain/retirement.ts), and which goal a holding counts towards.
  // Existing holdings get NULL (no goal). Older app versions keep goals and goalId safely (domain/sync/forward.ts).
  [createTable('goals', 17), 'ALTER TABLE "holdings" ADD COLUMN "goalId" TEXT;'].join('\n'),
  // v18: a holding can be split across goals (goalShares, JSON; old rows read through goalId, so there is
  // nothing to backfill), and a goal can ask for a monthly reminder (remindDay; NULL = off).
  ['ALTER TABLE "holdings" ADD COLUMN "goalShares" TEXT;', 'ALTER TABLE "goals" ADD COLUMN "remindDay" INTEGER;'].join('\n'),
  // v19: one-time dues (domain/oneOffs.ts): a payment to make once, money borrowed or lent. Payments against
  // one are transactions with linkType 'oneoff'. Older app versions keep these records safely (domain/sync/forward.ts).
  [createTable('one_offs', 19), 'CREATE INDEX IF NOT EXISTS one_offs_due ON one_offs(dueDate);'].join('\n'),
  // v20: groups and trips (domain/groups.ts), and which one an entry belongs to. Existing entries get NULL
  // (none). Older app versions keep groups in held_records and groupId in `extra` (domain/sync/forward.ts).
  [createTable('groups', 20), 'ALTER TABLE "transactions" ADD COLUMN "groupId" TEXT;', 'CREATE INDEX IF NOT EXISTS txn_group ON transactions(groupId);'].join('\n'),
  // v21: who's in a group (people: JSON member ids; NULL = the whole household) and whether a group with dates
  // collects new entries by itself (collect). Existing groups get NULL and 1, so they behave as before. Older
  // app versions keep both in `extra` and collect by dates alone, as they did.
  ['ALTER TABLE "groups" ADD COLUMN "people" TEXT;', 'ALTER TABLE "groups" ADD COLUMN "collect" INTEGER NOT NULL DEFAULT 1;'].join('\n'),
];
