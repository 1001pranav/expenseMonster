/**
 * Saving investments (data/investments.ts) against an in-memory stand-in for db/repo: the store
 * holds live rows as the app's does, `all` keeps deleted ones for restore.
 */
import { summarizeHoldings } from '@/domain/investments';
import { monthTotals } from '@/domain/transactions';
import { DEFAULT_SETTINGS, EMPTY_TABLES, getState } from '@/db/store';
import { at, txn } from '../../domain/__tests__/fixtures';

const mockAll = new Map<string, Record<string, unknown>>();
let mockN = 0;
jest.mock('@/db/repo', () => {
  const { getState: state } = jest.requireActual('@/db/store');
  const put = (table: string, row: Record<string, unknown>) => {
    mockAll.set(`${table}:${row.id}`, row);
    state().putRow(table, row);
    return row;
  };
  return {
    insert: async (table: string, data: Record<string, unknown>) =>
      put(table, { scope: 'household', ...data, id: data.id ?? `${table}-${++mockN}`, createdAt: `2026-10-01T00:00:${String(++mockN).padStart(2, '0')}Z`, updatedAt: String(++mockN), deletedAt: null, deviceId: 'me' }),
    update: async (table: string, id: string, patch: Record<string, unknown>) => put(table, { ...mockAll.get(`${table}:${id}`)!, ...patch, updatedAt: String(++mockN) }),
    remove: async (table: string, id: string) => void put(table, { ...mockAll.get(`${table}:${id}`)!, deletedAt: 'now' }),
    restore: async (table: string, id: string) => put(table, { ...mockAll.get(`${table}:${id}`)!, deletedAt: null }),
    findById: (table: string, id: string) => (state().tables[table] as { id: string }[]).find((r) => r.id === id),
    insertMany: async () => [],
  };
});

// Imported after the mock.
/* eslint-disable import/first */
import { deleteTransaction, restoreTransaction } from '../actions';
import { applyCasImport, deleteInvestment, saveExchange, saveInvestment, setPrice, type InvestmentInput } from '../investments';
/* eslint-enable import/first */

const tables = () => getState().tables;
const gold: InvestmentInput = {
  side: 'buy',
  holding: { assetClass: 'gold', form: 'coin', fundType: null, name: '24K gold coin', symbol: null, unit: 'g', purity: '999', memberId: null },
  tradeDate: '2026-10-12',
  amount: 75_000_00,
  quantity: 10_000,
  unitPrice: 7_400_00,
  charges: 0,
  taxes: 1_000_00,
  refRate: null,
  cash: { amount: 75_000_00, method: 'upi', accountId: null, cardId: null },
  note: null,
  scope: 'household',
};

beforeEach(() => {
  mockAll.clear();
  getState().setAll(EMPTY_TABLES, { deviceId: 'me', deviceName: 'Me', householdId: 'h', householdName: 'Home', selfMemberId: '', onboarded: true }, DEFAULT_SETTINGS);
});

describe('saving investments', () => {
  it('links the holding, the trade and the money both ways, and the money is not spending', async () => {
    const trade = await saveInvestment(gold);
    const [holding] = tables().holdings;
    const [money] = tables().transactions;
    expect(holding).toMatchObject({ name: '24K gold coin', unit: 'g', memberId: null });
    expect(trade).toMatchObject({ holdingId: holding.id, txnId: money.id, amount: 75_000_00, quantity: 10_000 });
    expect(money).toMatchObject({ type: 'transfer', linkType: 'investment', linkId: trade.id, amount: 75_000_00, payee: '24K gold coin', categoryId: null, flags: null });
    expect(monthTotals(tables().transactions, '2026-10')).toMatchObject({ expense: 0, invested: 75_000_00 });
  });

  it('records a sale as money taken out, and a gift with no money at all', async () => {
    const buy = await saveInvestment(gold);
    await saveInvestment({ ...gold, side: 'sell', holding: { id: buy.holdingId }, amount: 40_000_00, quantity: 5_000, taxes: 0, cash: { ...gold.cash!, amount: 40_000_00 } });
    expect(tables().transactions.find((t) => t.flags === 'sale')).toMatchObject({ amount: 40_000_00, linkType: 'investment' });
    expect(monthTotals(tables().transactions, '2026-10').invested).toBe(35_000_00);

    const gift = await saveInvestment({ ...gold, holding: { id: buy.holdingId }, amount: 30_000_00, quantity: 4_000, cash: null });
    expect(gift.txnId).toBeNull();
    const [s] = summarizeHoldings(tables().holdings, tables().trades, tables().transactions);
    // 10 g bought, 5 g sold (cost ₹37,500), 4 g received: 9 g held at ₹37,500 + ₹30,000.
    expect(s).toMatchObject({ quantity: 9_000, invested: 67_500_00 });
    expect(s.realised[0].gain).toBe(2_500_00);
  });

  it('edits in place, and drops the money when it becomes a gift', async () => {
    const buy = await saveInvestment(gold);
    await saveInvestment({ ...gold, holding: { id: buy.holdingId }, amount: 76_000_00, cash: { ...gold.cash!, amount: 76_000_00 } }, { tradeId: buy.id });
    expect(tables().trades).toHaveLength(1);
    expect(tables().transactions).toEqual([expect.objectContaining({ id: buy.txnId, amount: 76_000_00 })]);
    await saveInvestment({ ...gold, holding: { id: buy.holdingId }, cash: null }, { tradeId: buy.id });
    expect(tables().transactions).toHaveLength(0);
    expect(tables().trades[0].txnId).toBeNull();
  });

  it('turns an older expense filed under Investments into the purchase, without a second payment', async () => {
    const old = txn({ id: 'old', categoryId: 'cat_invest', amount: 75_000_00, occurredAt: at('2026-09-01') });
    mockAll.set('transactions:old', old as never);
    getState().putRow('transactions', old);
    const trade = await saveInvestment(gold, { fromTxnId: 'old' });
    expect(tables().transactions).toEqual([expect.objectContaining({ id: 'old', type: 'transfer', linkType: 'investment', linkId: trade.id, categoryId: null })]);
  });

  it('deletes the trade with its money, and undo brings both back', async () => {
    const buy = await saveInvestment(gold);
    await deleteTransaction(buy.txnId!);
    expect(tables().trades).toHaveLength(0);
    await restoreTransaction(buy.txnId!);
    expect(tables().trades).toHaveLength(1);
    await deleteInvestment(buy.id);
    expect(tables().transactions).toHaveLength(0);
  });

  it('trades in old jewellery: only the difference is paid, the new piece costs its full price', async () => {
    const old = await saveInvestment({ ...gold, holding: { ...(gold.holding as object), form: 'jewellery', name: 'Old chain' } as never, amount: 40_000_00, quantity: 10_000 });
    const x = await saveExchange({
      date: '2026-10-15',
      old: { holdingId: old.holdingId, quantity: null, value: 70_000_00, deductions: 2_000_00 },
      buy: { ...gold, holding: { ...(gold.holding as object), form: 'jewellery', name: 'New necklace' } as never, amount: 1_10_000_00, quantity: 14_000 },
      pay: { method: 'card', accountId: null, cardId: 'c1' },
      note: null,
      scope: 'household',
    });
    expect(x.cash).toBe(40_000_00);
    expect(x.sale.txnId).toBeNull();
    const paid = tables().transactions.find((t) => t.id === x.purchase.txnId)!;
    expect(paid).toMatchObject({ amount: 40_000_00, method: 'card', cardId: 'c1', flags: null });
    const [necklace, chain] = ['New necklace', 'Old chain'].map((n) => summarizeHoldings(tables().holdings, tables().trades, tables().transactions).find((s) => s.holding.name === n)!);
    expect(necklace).toMatchObject({ invested: 1_10_000_00, quantity: 14_000 });
    expect(chain).toMatchObject({ soldOut: true });
    expect(chain.realised[0].gain).toBe(30_000_00);
  });

  it('when the old piece is worth more, the difference comes back with the sale', async () => {
    const old = await saveInvestment({ ...gold, amount: 1_00_000_00 });
    const x = await saveExchange({
      date: '2026-10-15',
      old: { holdingId: old.holdingId, quantity: null, value: 1_20_000_00, deductions: 0 },
      buy: { ...gold, holding: { id: old.holdingId }, amount: 1_00_000_00 },
      pay: { method: 'card', accountId: 'a1', cardId: 'c1' },
      note: null,
      scope: 'household',
    });
    expect(x.purchase.txnId).toBeNull();
    expect(tables().transactions.find((t) => t.id === x.sale.txnId)).toMatchObject({ amount: 20_000_00, method: 'bank', flags: 'sale' });
  });

  it('sets one gold rate for every holding of that purity', async () => {
    const a = await saveInvestment(gold);
    await saveInvestment({ ...gold, holding: { ...(gold.holding as object), name: 'Another coin' } as never });
    await saveInvestment({ ...gold, holding: { ...(gold.holding as object), name: '22K chain', purity: '916' } as never });
    expect(await setPrice(a.holdingId, 7_800_00, { sameMetal: true })).toBe(2);
    expect(tables().holdings.filter((h) => h.priceNow === 7_800_00).map((h) => h.name).sort()).toEqual(['24K gold coin', 'Another coin']);
  });

  it("the day's market rate noted with a purchase becomes that metal's current price, unless a later one is set", async () => {
    const a = await saveInvestment(gold);
    await saveInvestment({ ...gold, holding: { ...(gold.holding as object), name: '22K chain', purity: '916' } as never });
    await saveInvestment({ ...gold, holding: { id: a.holdingId }, tradeDate: '2026-10-20', refRate: 7_900_00 });
    const byName = (n: string) => tables().holdings.find((h) => h.name === n)!;
    expect(byName('24K gold coin')).toMatchObject({ priceNow: 7_900_00, priceAsOf: '2026-10-20', priceSource: 'manual' });
    expect(byName('22K chain').priceNow).toBeNull();
    // An older purchase entered later doesn't overwrite the newer rate.
    await saveInvestment({ ...gold, holding: { id: a.holdingId }, tradeDate: '2026-10-01', refRate: 7_100_00 });
    expect(byName('24K gold coin').priceNow).toBe(7_900_00);
  });

  it('applies a statement: prices matched holdings, links one, adds another as an opening balance', async () => {
    const coin = await saveInvestment({ ...gold, holding: { ...(gold.holding as object), assetClass: 'mf', unit: 'unit', name: 'PPFAS', symbol: '122639' } as never });
    const infy = await saveInvestment({ ...gold, holding: { ...(gold.holding as object), assetClass: 'equity', unit: 'share', name: 'Infosys', symbol: 'INE009A01021' } as never });
    const fund = { isin: 'INF879O01027', name: 'PARAG PARIKH', kind: 'fund' as const, quantity: 1_234_567, price: 92_46 };
    const r = await applyCasImport({ asOf: '2026-10-31', owner: 'me', scope: 'household' }, [
      { line: { isin: 'INE009A01021', name: 'INFOSYS', kind: 'equity', quantity: 25_000, price: 1520_40 }, action: { kind: 'price', holdingId: infy.holdingId } },
      { line: fund, action: { kind: 'link', holdingId: coin.holdingId } },
      { line: { isin: 'INE040A01034', name: 'HDFC BANK', kind: 'equity', quantity: 40_000, price: 1700_00 }, action: { kind: 'add', cost: 60_000_00 } },
      { line: { isin: 'INE002A01018', name: 'RELIANCE', kind: 'equity', quantity: 1_000, price: 2950_00 }, action: { kind: 'skip' } },
    ]);
    expect(r).toEqual({ priced: 2, added: 1 });
    const h = (name: string) => tables().holdings.find((x) => x.name === name)!;
    expect(h('Infosys')).toMatchObject({ priceNow: 1520_40, priceAsOf: '2026-10-31', priceSource: 'cas' });
    expect(h('PPFAS')).toMatchObject({ symbol: 'INF879O01027', priceNow: 92_46 });
    expect(h('HDFC BANK')).toMatchObject({ assetClass: 'equity', unit: 'share', memberId: 'me', symbol: 'INE040A01034', priceNow: 1700_00 });
    const opening = tables().trades.find((t) => t.holdingId === h('HDFC BANK').id)!;
    // No money moved, so no transaction: it isn't spending, and the month's invested total is unchanged.
    expect(opening).toMatchObject({ amount: 60_000_00, quantity: 40_000, txnId: null, tradeDate: '2026-10-31' });
    expect(tables().holdings.some((x) => x.name === 'RELIANCE')).toBe(false);
  });

  it('adds a bond from a statement as a bond (government or corporate), with its maturity, and never adds what it does not support', async () => {
    const r = await applyCasImport({ asOf: '2026-10-31', owner: null, scope: 'household' }, [
      { line: { isin: 'IN0020230010', name: 'GOI 7.18% 2033', kind: 'bond', quantity: 100_000, price: 101_25 }, action: { kind: 'add', cost: 10_000_00 } },
      { line: { isin: 'INE020B07HN6', name: 'REC NCD', kind: 'bond', quantity: 10_000, price: 1000_00, maturity: '2030-03-15' }, action: { kind: 'add', cost: 10_000_00 } },
      { line: { isin: 'INE040A03010', name: 'PREF', kind: 'other', quantity: 5_000, price: 100_00 }, action: { kind: 'add', cost: 500_00 } },
    ]);
    expect(r.added).toBe(2);
    const h = (name: string) => tables().holdings.find((x) => x.name === name);
    expect(h('GOI 7.18% 2033')).toMatchObject({ assetClass: 'bond', form: 'gsec', unit: 'bond', maturityDate: null });
    expect(h('REC NCD')).toMatchObject({ assetClass: 'bond', form: 'corporate', unit: 'bond', maturityDate: '2030-03-15', priceNow: 1000_00 });
    expect(h('PREF')).toBeUndefined();
  });

  it('saves without an amount: unknown, not zero, and no money entry with a made-up figure', async () => {
    const t = await saveInvestment({ ...gold, amount: null, cash: { ...gold.cash!, amount: 0 } });
    expect(t).toMatchObject({ amount: 0, amountUnknown: 1, txnId: null });
    expect(tables().transactions).toHaveLength(0);
    const [s] = summarizeHoldings(tables().holdings, tables().trades, tables().transactions);
    expect(s).toMatchObject({ invested: 0, costComplete: false, quantity: 10_000 });
  });

  it('a trade-in without the amounts: no money entry, and the gain stays unknown', async () => {
    const old = await saveInvestment({ ...gold, amount: 40_000_00 });
    const x = await saveExchange({
      date: '2026-10-15',
      old: { holdingId: old.holdingId, quantity: null, value: null, deductions: 0 },
      buy: { ...gold, holding: { ...(gold.holding as object), name: 'New piece' } as never, amount: null },
      pay: { method: 'upi', accountId: null, cardId: null },
      note: null,
      scope: 'household',
    });
    expect(x.cash).toBeNull();
    expect([x.sale.txnId, x.purchase.txnId]).toEqual([null, null]);
    const sold = summarizeHoldings(tables().holdings, tables().trades, tables().transactions).find((s) => s.holding.id === old.holdingId)!;
    expect(sold.realised[0]).toMatchObject({ proceeds: null, gain: null });
  });

  it('a statement without a date or a cost: prices undated, the holding added with its cost unknown', async () => {
    await applyCasImport({ asOf: null, owner: null, scope: 'household' }, [
      { line: { isin: 'INE040A01034', name: 'HDFC BANK', kind: 'equity', quantity: 40_000, price: 1700_00 }, action: { kind: 'add', cost: null } },
    ]);
    const h = tables().holdings.find((x) => x.name === 'HDFC BANK')!;
    expect(h).toMatchObject({ priceNow: 1700_00, priceAsOf: null, priceSource: 'cas' });
    expect(tables().trades.find((t) => t.holdingId === h.id)).toMatchObject({ amountUnknown: 1, quantity: 40_000 });
  });
});

