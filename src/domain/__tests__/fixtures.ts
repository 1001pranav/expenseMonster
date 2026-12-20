import type { HoldingSummary } from '../investments';
import type { BaseRow, Bill, Biller, CategoryRule, CreditCard, Goal, Holding, Loan, Policy, Transaction } from '../types';

let n = 0;
export const base = (over: Partial<BaseRow> = {}): BaseRow => ({
  id: `id-${++n}`,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
  deviceId: 'dev-a',
  scope: 'household',
  ...over,
});

export const txn = (over: Partial<Transaction>): Transaction => ({
  ...base(),
  type: 'expense',
  amount: 100_00,
  occurredAt: '2026-09-10T06:30:00.000Z',
  categoryId: null,
  accountId: null,
  method: 'upi',
  cardId: null,
  payee: null,
  vpa: null,
  note: null,
  memberId: null,
  toMemberId: null,
  splitWith: null,
  groupId: null,
  splits: null,
  linkType: null,
  linkId: null,
  source: 'manual',
  sourceRef: null,
  sourceHash: null,
  confidence: null,
  flags: null,
  status: 'confirmed',
  attachment: null,
  ...over,
});

export const card = (over: Partial<CreditCard> = {}): CreditCard => ({
  ...base({ id: 'card-1' }),
  name: 'HDFC Millennia',
  last4: '5678',
  statementDay: 15,
  dueDay: 5,
  creditLimit: 1_00_000_00,
  color: null,
  ...over,
});

export const biller = (over: Partial<Biller> = {}): Biller => ({
  ...base({ id: 'biller-1' }),
  name: 'BESCOM – Home',
  type: 'electricity',
  provider: 'BESCOM',
  consumerNo: '1234567890',
  frequency: 'monthly',
  amountMode: 'variable',
  fixedAmount: null,
  billDay: 5,
  dueOffsetDays: 15,
  autopay: 0,
  defaultMethod: null,
  defaultCardId: null,
  upiId: null,
  validityDays: null,
  categoryId: null,
  usageUnit: 'kWh',
  active: 1,
  ...over,
});

export const bill = (over: Partial<Bill> = {}): Bill => ({
  ...base(),
  billerId: 'biller-1',
  periodFrom: null,
  periodTo: null,
  billDate: '2026-09-05',
  dueDate: '2026-09-20',
  amount: 1840_00,
  lateFee: 0,
  usage: null,
  validUntil: null,
  status: 'open',
  attachment: null,
  sourceHash: null,
  ...over,
});

/** ISO timestamp at local noon on a date (avoids TZ edge cases in tests). */
export const at = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
};

export const rule = (over: Partial<CategoryRule> = {}): CategoryRule => ({
  ...base(),
  pattern: 'swiggy',
  categoryId: 'food',
  field: 'payee',
  source: 'any',
  method: null,
  cardId: null,
  accountId: null,
  rename: null,
  learned: 1,
  ...over,
});

export const goal = (over: Partial<Goal> = {}): Goal => ({
  ...base({ id: 'g1' }),
  kind: 'education',
  name: 'School fees',
  memberId: null,
  targetAmount: 10_00_000_00,
  targetDate: '2036-12-01',
  inflationPa: null,
  returnPa: null,
  stepUpPa: null,
  savedSoFar: 0,
  monthlySaving: null,
  closed: 0,
  note: null,
  birthYear: null,
  retireAge: null,
  planToAge: null,
  monthlyNeed: null,
  returnPostPa: null,
  pensionMonthly: null,
  remindDay: null,
  ...over,
});

/** A mutual fund held for goal g1. */
export const goalHolding = (over: Partial<Holding> = {}): Holding => ({
  ...base(),
  assetClass: 'mf',
  form: 'sip',
  fundType: 'equity',
  name: 'Flexi cap',
  symbol: null,
  unit: 'unit',
  purity: null,
  memberId: null,
  priceNow: null,
  priceAsOf: null,
  priceSource: null,
  faceValue: null,
  couponRate: null,
  maturityDate: null,
  closed: 0,
  note: null,
  goalId: 'g1',
  goalShares: null,
  ...over,
});

/** A priced holding: ₹1,00,000 paid, worth ₹1,20,000. */
export const goalSummary = (h: Partial<Holding> = {}, s: Partial<HoldingSummary> = {}): HoldingSummary => ({
  holding: goalHolding(h),
  invested: 1_00_000_00,
  costComplete: true,
  costs: 0,
  quantity: 100_000,
  quantityComplete: true,
  value: 1_20_000_00,
  realised: [],
  soldOut: false,
  trades: [],
  ...s,
});

export const policy = (over: Partial<Policy> = {}): Policy => ({
  ...base(),
  type: 'term',
  insurer: 'Acme Life',
  policyNo: null,
  name: 'Term plan',
  sumAssured: 1_00_00_000_00,
  premium: 12_000_00,
  frequency: 'yearly',
  nextDueDate: '2027-03-01',
  endDate: null,
  coveredMemberIds: null,
  nominee: null,
  autopay: 0,
  active: 1,
  ...over,
});

export const loan = (over: Partial<Loan> = {}): Loan => ({
  ...base(),
  name: 'Home loan',
  direction: 'borrowed',
  kind: 'home',
  lender: 'SBI',
  memberId: null,
  principal: 20_00_000_00,
  ratePa: 8.5,
  interestType: 'reducing',
  tenureMonths: 240,
  firstEmiDate: '2024-01-05',
  emi: 17_356_00,
  paidBeforeTracking: 0,
  closed: 0,
  upiId: null,
  note: null,
  cardId: null,
  sourceTxnId: null,
  processingFee: 0,
  ...over,
});
