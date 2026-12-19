import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { addMonths, isoToYMD, relativeDay, toISO, type YMD } from '@/domain/dates';
import {
  ASSET_CLASSES,
  ASSET_ORDER,
  defaultHoldingName,
  derive,
  fieldToDerive,
  formatQuantity,
  lastMetalRate,
  lastPaid,
  ledger,
  liveTrades,
  parseQuantity,
  quantityText,
  sameMetal,
  startPurchase,
  summarizeHoldings,
  taxesIn,
  unitFor,
  unitLabel,
  type PurchaseStart,
  type TradeField,
  type TradeNumbers,
} from '@/domain/investments';
import { formatINR, parseAmount, type Paise } from '@/domain/money';
import type { AssetClass, FundType, PayMethod, Scope, Trade } from '@/domain/types';
import { deleteInvestment, saveInvestment } from '@/data/investments';
import { saveTransaction } from '@/data/actions';
import { useMembers, useSelfId, useTable, useToday } from '@/data/hooks';
import { Button, Card, Chip, Row, Txt, type IconName } from '../components/core';
import { toast } from '../components/feedback';
import { ChipSelect, DateField, Field, Segmented, SwitchRow, TextField } from '../components/forms';
import { SchemePicker } from '../components/SchemePicker';
import { Screen, goBack } from '../components/Screen';
import { space } from '../theme';

const METHODS: { value: PayMethod; label: string; icon: IconName }[] = [
  { value: 'upi', label: 'UPI', icon: 'qr-code' },
  { value: 'bank', label: 'Bank', icon: 'business' },
  { value: 'card', label: 'Credit card', icon: 'card' },
  { value: 'cash', label: 'Cash', icon: 'cash' },
  { value: 'wallet', label: 'Wallet', icon: 'wallet' },
];

/** What jewellery is for: only an investment becomes a holding (docs/INVESTMENTS_PLAN.md §2). */
type Purpose = 'investment' | 'own' | 'gift';
/** How the money moved: all of it, part (the rest traded in), or none (a gift). */
type CashMode = 'full' | 'part' | 'none';

/** Fields filled in from known rates, until the user types in them. */
type AutoField = 'price' | 'ref' | 'qty' | 'taxes';
/** What a new purchase would start from: holding (or 'new'), and the kind when it's new. */
interface Target {
  holdingId: string;
  date: YMD;
  assetClass: AssetClass;
  form: string | null;
  purity: string | null;
  side: Trade['side'];
}

/** 123456 paise → "1234.56", for editing. */
const rupeesText = (p: Paise | null) => (p === null ? '' : String(p / 100));
const money = (text: string): Paise | null => (text.trim() ? parseAmount(text) : null);

export interface InvestmentFormProps {
  side?: Trade['side'];
  /** Edit this trade. */
  tradeId?: string;
  /** Buy more of, or sell from, this holding. */
  holdingId?: string;
  /** Turn this older expense (filed under Investments) into a purchase. */
  fromTxnId?: string;
  /** Carried over from the expense form ("Record as an investment"). */
  prefill?: { amount?: Paise; date?: YMD };
}

export function InvestmentForm({ side: initialSide = 'buy', tradeId, holdingId, fromTxnId, prefill }: InvestmentFormProps) {
  const today = useToday();
  const members = useMembers();
  const selfId = useSelfId();
  const holdings = useTable('holdings');
  const trades = useTable('trades');
  const txns = useTable('transactions');
  const accounts = useTable('accounts');
  const cards = useTable('cards');

  const existing = tradeId ? trades.find((t) => t.id === tradeId) : undefined;
  const existingTxn = existing?.txnId ? txns.find((t) => t.id === existing.txnId) : undefined;
  const fromTxn = fromTxnId ? txns.find((t) => t.id === fromTxnId) : undefined;
  const cashTxn = existingTxn ?? fromTxn;

  const [side, setSide] = useState<Trade['side']>(existing?.side ?? initialSide);
  const [holdingChoice, setHoldingChoice] = useState<string>(existing?.holdingId ?? holdingId ?? 'new');
  const chosen = holdings.find((h) => h.id === holdingChoice);
  const [assetClass, setAssetClass] = useState<AssetClass>(chosen?.assetClass ?? 'gold');
  const meta = ASSET_CLASSES[chosen?.assetClass ?? assetClass];
  const [form, setForm] = useState<string | null>(chosen?.form ?? meta.forms[0]?.value ?? null);
  const [purity, setPurity] = useState<string | null>(chosen?.purity ?? meta.purities[0]?.value ?? null);
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [picking, setPicking] = useState(false);
  const [owner, setOwner] = useState<string>(''); // '' = joint
  const [fundType, setFundType] = useState<FundType | null>(null);
  // Bonds
  const [faceText, setFaceText] = useState('');
  const [couponText, setCouponText] = useState('');
  const [maturity, setMaturity] = useState<YMD | null>(null);
  const [purpose, setPurpose] = useState<Purpose>('investment');

  // A trade saved without its amount opens with the field empty, not "0".
  const [amountText, setAmountText] = useState(rupeesText(existing ? (existing.amountUnknown ? null : existing.amount) : (cashTxn?.amount ?? prefill?.amount ?? null)));

  const [date, setDate] = useState<YMD>(existing?.tradeDate ?? (cashTxn ? isoToYMD(cashTxn.occurredAt) : (prefill?.date ?? today)));

  // A new gold or silver purchase starts from the rates already known (domain startPurchase).
  const live = useMemo(() => liveTrades(trades, txns), [trades, txns]);
  const startFor = (t: Target, amount: Paise | null): PurchaseStart | null => {
    if (existing || t.side !== 'buy') return null;
    const h = holdings.find((x) => x.id === t.holdingId);
    const kind = h ?? { assetClass: t.assetClass, form: t.form, purity: t.purity, unit: unitFor(t.assetClass, t.form) };
    if (!sameMetal(kind, kind)) return null;
    return startPurchase({ amount, paid: h ? lastPaid(h.id, live) : null, market: lastMetalRate(kind, holdings, live), form: kind.form, date: t.date });
  };
  const [start, setStart] = useState(() => startFor({ holdingId: holdingChoice, assetClass, form, purity, side, date }, money(amountText)));
  const [auto, setAuto] = useState<Set<AutoField>>(
    () => new Set<AutoField>([start?.unitPrice ? 'price' : null, start?.refRate ? 'ref' : null, start?.quantity ? 'qty' : null, start?.taxes ? 'taxes' : null].filter((f): f is AutoField => f !== null)),
  );

  const [qtyText, setQtyText] = useState(quantityText(existing?.quantity ?? start?.quantity ?? null));
  const [priceText, setPriceText] = useState(rupeesText(existing?.unitPrice ?? start?.unitPrice?.rate ?? null));
  const [chargesText, setChargesText] = useState(existing?.charges ? rupeesText(existing.charges) : '');
  const [taxesText, setTaxesText] = useState(existing?.taxes ? rupeesText(existing.taxes) : start?.taxes ? rupeesText(start.taxes) : '');
  const [refRateText, setRefRateText] = useState(rupeesText(existing?.refRate ?? start?.refRate?.rate ?? null));
  // An amount carried in (from the expense, or the saved trade) counts as entered: type the price
  // or the grams and the other is worked out from it, as if the amount had been typed here. A price
  // filled in counts too, so the grams are worked out from the two.
  const [recent, setRecent] = useState<TradeField[]>(() => [amountText.trim() ? 'amount' : null, start?.unitPrice ? 'unitPrice' : null].filter((f): f is TradeField => f !== null));
  const [soldAll, setSoldAll] = useState(existing?.side === 'sell' && existing.quantity === null);
  const [cashMode, setCashMode] = useState<CashMode>(existing && !existing.txnId ? 'none' : existingTxn && existing && existingTxn.amount !== existing.amount ? 'part' : 'full');
  const [cashText, setCashText] = useState(rupeesText(existingTxn?.amount ?? null));
  const [method, setMethod] = useState<PayMethod>(cashTxn?.method ?? 'upi');
  const [accountId, setAccountId] = useState<string | null>(cashTxn?.accountId ?? (accounts.length === 1 ? accounts[0].id : null));
  const [cardId, setCardId] = useState<string | null>(cashTxn?.cardId ?? (cards.length === 1 ? cards[0].id : null));
  const [note, setNote] = useState(cashTxn?.note ?? '');
  const [scope, setScope] = useState<Scope>(cashTxn?.scope ?? chosen?.scope ?? 'household');
  const [saving, setSaving] = useState(false);

  const isMetal = (chosen?.assetClass ?? assetClass) === 'gold' || (chosen?.assetClass ?? assetClass) === 'silver';
  const isJewellery = side === 'buy' && isMetal && form === 'jewellery' && !chosen;
  const asInvestment = !isJewellery || purpose === 'investment';
  const unit = chosen?.unit ?? unitFor(assetClass, form);
  const hasQuantity = unit !== 'none';

  const numbers: TradeNumbers = {
    amount: money(amountText),
    quantity: soldAll ? null : (parseQuantity(qtyText) ?? null),
    unitPrice: money(priceText),
    charges: money(chargesText) ?? 0,
    taxes: money(taxesText) ?? 0,
  };
  const derived = hasQuantity && !soldAll ? fieldToDerive(recent, numbers) : null;

  /** Edit one of amount / quantity / price, then fill in the one touched least recently. */
  const edit = (field: TradeField | 'charges' | 'taxes', text: string) => {
    const next = { amountText, qtyText, priceText, chargesText, taxesText, [`${field === 'unitPrice' ? 'price' : field === 'quantity' ? 'qty' : field}Text`]: text };
    // GST on a metal purchase follows the amount while it's the filled-in figure (or still empty).
    const taxesFollow = field === 'amount' && !!start?.taxRate && (auto.has('taxes') || !taxesText.trim());
    if (taxesFollow) next.taxesText = rupeesText(money(text) === null ? null : taxesIn(money(text)!, start!.taxRate));
    const order = field === 'charges' || field === 'taxes' ? recent : ([field, ...recent.filter((f) => f !== field)] as TradeField[]);
    const n: TradeNumbers = {
      amount: money(next.amountText),
      quantity: parseQuantity(next.qtyText) ?? null,
      unitPrice: money(next.priceText),
      charges: money(next.chargesText) ?? 0,
      taxes: money(next.taxesText) ?? 0,
    };
    const target = hasQuantity && !soldAll ? fieldToDerive(order, n) : null;
    const value = target ? derive(target, n, side) : null;
    if (target === 'amount') next.amountText = rupeesText(value);
    if (target === 'unitPrice') next.priceText = rupeesText(value);
    if (target === 'quantity') next.qtyText = quantityText(value);
    setAmountText(next.amountText);
    setQtyText(next.qtyText);
    setPriceText(next.priceText);
    setChargesText(next.chargesText);
    setTaxesText(next.taxesText);
    setRecent(order);
    // Typed over: no longer a filled-in figure. One worked out from it isn't either.
    const typed = ({ quantity: 'qty', unitPrice: 'price', amount: null, charges: null, taxes: 'taxes' } as const)[field];
    setAuto((a) => {
      const kept = new Set([...a].filter((f) => f !== typed && !(f === 'qty' && target === 'quantity')));
      if (taxesFollow) kept[next.taxesText ? 'add' : 'delete']('taxes');
      return kept;
    });
  };

  /**
   * The holding or kind changed: fill in again what was filled in before (or is empty), from the
   * rates known for the new one; leave alone what the user typed.
   */
  const retarget = (t: Target) => {
    const s = startFor(t, money(amountText));
    setStart(s);
    const free = (f: AutoField, text: string) => auto.has(f) || !text.trim();
    const next = new Set<AutoField>();
    const fill = (f: AutoField, text: string, value: string | null, set: (v: string) => void) => {
      if (!free(f, text)) return;
      set(value ?? '');
      if (value) next.add(f);
    };
    // Grams only from a price and taxes that are filled in too, never mixed with typed ones.
    const priceFilled = !!s?.unitPrice && free('price', priceText);
    const taxesFilled = free('taxes', taxesText) && !!s?.taxes;
    fill('price', priceText, s?.unitPrice ? rupeesText(s.unitPrice.rate) : null, setPriceText);
    fill('ref', refRateText, s?.refRate ? rupeesText(s.refRate.rate) : null, setRefRateText);
    fill('taxes', taxesText, s?.taxes ? rupeesText(s.taxes) : null, setTaxesText);
    const amount = money(amountText);
    const taxes = taxesFilled ? (s?.taxes ?? 0) : (money(taxesText) ?? 0);
    const grams = priceFilled && amount ? derive('quantity', { amount, quantity: null, unitPrice: s!.unitPrice!.rate, charges: money(chargesText) ?? 0, taxes }) : null;
    fill('qty', qtyText, grams ? quantityText(grams) : null, setQtyText);
    setAuto(next);
    if (priceFilled) setRecent([...(amountText.trim() ? (['amount'] as TradeField[]) : []), 'unitPrice']);
  };

  // What the chosen holding has now (without the trade being edited), and what this sale would realise.
  const position = (() => {
    if (!chosen) return null;
    const others = liveTrades(trades, txns).filter((t) => t.holdingId === chosen.id && t.id !== existing?.id);
    const before = ledger(chosen, others);
    if (side !== 'sell' || !numbers.amount) return { before, sale: null };
    const draft = { ...(existing ?? ({} as Trade)), id: existing?.id ?? 'draft', side, tradeDate: date, amount: numbers.amount, quantity: numbers.quantity, createdAt: existing?.createdAt ?? '9', charges: numbers.charges, taxes: numbers.taxes } as Trade;
    const after = ledger(chosen, [...others, draft]);
    return { before, sale: after.realised.find((r) => r.trade.id === draft.id) ?? null };
  })();

  // Selling: only what is still held. Buying: more of the same kind, even if it was sold out before.
  const soldOut = useMemo(() => new Set(summarizeHoldings(holdings, trades, txns).filter((s) => s.soldOut).map((s) => s.holding.id)), [holdings, trades, txns]);
  const holdingOptions = holdings
    .filter((h) => !h.deletedAt && (h.id === holdingChoice || (side === 'buy' ? h.assetClass === assetClass && !h.closed : !soldOut.has(h.id) && !h.closed)))
    .map((h) => ({ value: h.id, label: h.name }));

  const save = async () => {
    // Nothing is mandatory: what isn't entered is saved as unknown, never as zero.
    const amountIn = numbers.amount;
    const amount = amountIn ?? 0;
    // More than 3 decimals is rounded; only text that isn't a number is flagged (dropping it would lose what was typed).
    const typed = qtyText.trim().replace(/,/g, '');
    const quantity = soldAll ? null : (parseQuantity(qtyText) ?? (typed && Number.isFinite(Number(typed)) ? Math.round(Number(typed) * 1000) : null));
    if (hasQuantity && !soldAll && typed && quantity === null) return toast(`"${qtyText}" isn't a number`, { tone: 'error' });
    const newName = (name.trim() || defaultHoldingName(assetClass, form, purity) || ASSET_CLASSES[assetClass].label).trim();
    const partCash = money(cashText);
    // "Part" with no cash figure is no cash; with the full amount or more, it was paid in full.
    const mode: CashMode = cashMode === 'part' ? (!partCash ? 'none' : amountIn !== null && partCash >= amountIn ? 'full' : 'part') : cashMode;
    const cashAmount = mode === 'part' ? partCash! : amount;
    setSaving(true);
    try {
      if (!asInvestment) {
        // Jewellery for own use or as a gift: spending, with the weight kept in the note for own use.
        const weight = purpose === 'own' && quantity ? `${ASSET_CLASSES[assetClass].purities.find((p) => p.value === purity)?.label ?? ''} · ${formatQuantity(quantity, 'g')}`.replace(/^ · /, '') : null;
        await saveTransaction({
          type: 'expense',
          amount,
          occurredAt: toISO(date),
          categoryId: purpose === 'gift' ? 'cat_gifts' : 'cat_shopping',
          method,
          accountId: method === 'card' ? null : accountId,
          cardId: method === 'card' ? cardId : null,
          payee: name.trim() || `${ASSET_CLASSES[assetClass].label} jewellery`,
          note: [weight, note.trim()].filter(Boolean).join(' · ') || null,
          scope,
        });
        toast(`Saved as ${purpose === 'gift' ? 'a gift' : 'spending'}`, { tone: 'success' });
        return goBack();
      }
      await saveInvestment(
        {
          side,
          holding: chosen
            ? { id: chosen.id }
            : {
                assetClass,
                form,
                fundType: assetClass === 'mf' ? fundType : null,
                name: newName,
                symbol: symbol.trim().toUpperCase() || null,
                unit,
                purity: isMetal ? purity : null,
                memberId: owner || null,
                ...(assetClass === 'bond' ? { faceValue: money(faceText), couponRate: couponText.trim() ? Number(couponText) || null : null, maturityDate: maturity } : {}),
              },
          tradeDate: date,
          amount: amountIn,
          quantity: hasQuantity ? quantity : null,
          unitPrice: numbers.unitPrice,
          charges: numbers.charges,
          taxes: numbers.taxes,
          refRate: money(refRateText),
          cash: mode === 'none' ? null : { amount: cashAmount, method: side === 'sell' && method === 'card' ? 'bank' : method, accountId, cardId },
          note: note.trim() || null,
          scope,
        },
        { tradeId: existing?.id, fromTxnId },
      );
      toast(
        amountIn === null ? 'Saved without an amount: its cost is unknown until you add it' : side === 'buy' ? `Invested ${formatINR(amount)}` : `Sale of ${formatINR(amount)} saved`,
        { tone: 'success' },
      );
      goBack();
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!existing) return;
    await deleteInvestment(existing.id);
    toast('Deleted', { tone: 'success' });
    goBack();
  };

  const derivedHint = (f: TradeField) => (derived === f ? 'Calculated' : undefined);
  // Where the filled-in figures came from, while they're still as filled in.
  const startNote = (() => {
    if (!start || !hasQuantity || soldAll || !asInvestment) return null;
    if (start.stale && !priceText.trim()) return `Last rate known: ${formatINR(start.stale.rate)} per g, ${relativeDay(start.stale.date, today).toLowerCase()}. Not within a week of this date, so not filled in.`;
    const parts = [
      auto.has('price') && start.unitPrice ? `price from ${start.unitPrice.from === 'paid' ? 'your last purchase' : 'the market rate'} (${relativeDay(start.unitPrice.date, today).toLowerCase()})` : null,
      auto.has('taxes') && start.taxRate ? `GST at ${Math.round(start.taxRate * 1000) / 10}%` : null,
    ].filter(Boolean);
    return parts.length ? `Filled in: ${parts.join(', ')}. Check against the receipt.` : null;
  })();
  // With the day's market rate: how much was paid over the metal's worth, as the holding's page shows it.
  const refRate = money(refRateText);
  const metalWorth = refRate && numbers.quantity ? Math.round((numbers.quantity * refRate) / 1000) : null;
  const premium = metalWorth && numbers.amount ? numbers.amount - metalWorth : null;
  const unitName = unitLabel(unit, false) || 'unit';
  const sale = position?.sale;

  return (
    <Screen
      title={existing ? (side === 'buy' ? 'Edit purchase' : 'Edit sale') : fromTxn ? 'Record as investment' : side === 'buy' ? 'Invest' : 'Sell'}
      back
      right={existing ? <Button title="Delete" variant="ghost" size="sm" onPress={onDelete} /> : null}
      footer={<Button title="Save" icon="checkmark" onPress={save} loading={saving} size="lg" />}
    >
      {!existing && !fromTxn ? (
        <Segmented
          value={side}
          onChange={(v) => {
            setSide(v);
            const h = v === 'sell' && holdingChoice === 'new' ? (holdingOptions[0]?.value ?? 'new') : holdingChoice;
            setHoldingChoice(h);
            retarget({ holdingId: h, assetClass, form, purity, side: v, date });
          }}
          options={[
            { value: 'buy', label: 'Buy' },
            { value: 'sell', label: 'Sell' },
          ]}
        />
      ) : null}

      {!existing && (side === 'buy' || !chosen) ? (
        <Field label="What">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ASSET_ORDER.map((c) => (
              <Chip
                key={c}
                label={ASSET_CLASSES[c].label}
                icon={ASSET_CLASSES[c].icon as IconName}
                selected={(chosen?.assetClass ?? assetClass) === c}
                onPress={() => {
                  const f = ASSET_CLASSES[c].forms[0]?.value ?? null;
                  const p = ASSET_CLASSES[c].purities[0]?.value ?? null;
                  setAssetClass(c);
                  setHoldingChoice('new');
                  setForm(f);
                  setPurity(p);
                  retarget({ holdingId: 'new', assetClass: c, form: f, purity: p, side, date });
                }}
              />
            ))}
          </View>
        </Field>
      ) : null}

      {holdingOptions.length || side === 'sell' ? (
        <ChipSelect
          label={side === 'buy' ? 'Add to' : 'Sold from'}
          value={holdingChoice}
          onChange={(v) => {
            if (!v) return;
            setHoldingChoice(v);
            retarget({ holdingId: v, assetClass, form, purity, side, date });
          }}
          options={[...holdingOptions, { value: 'new', label: side === 'buy' ? 'Something new' : 'Not recorded here' }]}
        />
      ) : null}
      {side === 'sell' && !holdingOptions.length ? (
        <Txt tone="muted">Nothing recorded to sell yet: it's saved as a new holding. Add the purchase later to see the gain.</Txt>
      ) : null}

      {!chosen ? (
        <>
          {meta.forms.length ? (
            <ChipSelect
              label="Form"
              value={form}
              onChange={(v) => {
                setForm(v);
                retarget({ holdingId: holdingChoice, assetClass, form: v, purity, side, date });
              }}
              options={meta.forms}
            />
          ) : null}
          {isMetal && meta.purities.length ? (
            <ChipSelect
              label="Purity"
              value={purity}
              onChange={(v) => {
                setPurity(v);
                retarget({ holdingId: holdingChoice, assetClass, form, purity: v, side, date });
              }}
              options={meta.purities}
            />
          ) : null}
          {isJewellery ? (
            <Field label="This jewellery is">
              <Segmented
                value={purpose}
                onChange={setPurpose}
                options={[
                  { value: 'investment', label: 'Investment' },
                  { value: 'own', label: 'For own use' },
                  { value: 'gift', label: 'A gift' },
                ]}
              />
              <Txt variant="small" tone="muted" style={{ marginTop: 6 }}>
                {purpose === 'investment'
                  ? "Tracked with its weight and cost. Making charges and GST (often 10–25% on top of the metal) aren't recovered when you sell."
                  : purpose === 'own'
                    ? 'Saved as spending (Shopping). The weight, if you enter it, is noted on the entry.'
                    : 'Saved as spending (Gifts). Nothing more to fill in.'}
              </Txt>
            </Field>
          ) : null}
          {asInvestment ? (
            <>
              <TextField
                label="Name"
                value={name}
                onChangeText={setName}
                placeholder={defaultHoldingName(assetClass, form, purity) || (assetClass === 'equity' ? 'Infosys' : assetClass === 'mf' ? 'Parag Parikh Flexi Cap' : 'What is it?')}
              />
              {assetClass === 'mf' ? (
                <>
                  <Button title={symbol ? `Scheme ${symbol} · change` : 'Find the scheme (AMFI list)'} icon="search" size="sm" variant="secondary" onPress={() => setPicking(true)} />
                  <SchemePicker
                    visible={picking}
                    onClose={() => setPicking(false)}
                    initialQuery={name}
                    onPick={(scheme) => {
                      setName(scheme.name);
                      setSymbol(scheme.code);
                    }}
                  />
                </>
              ) : null}
              {assetClass === 'mf' ? (
                <ChipSelect
                  label="The fund invests in"
                  value={fundType}
                  onChange={setFundType}
                  allowNone
                  options={[
                    { value: 'equity', label: 'Shares (equity)' },
                    { value: 'debt', label: 'Debt' },
                    { value: 'hybrid', label: 'Hybrid' },
                    { value: 'gold', label: 'Gold' },
                    { value: 'international', label: 'International' },
                  ]}
                />
              ) : null}
              {assetClass === 'bond' ? (
                <>
                  <TextField label="ISIN (optional)" value={symbol} onChangeText={setSymbol} placeholder="From the contract note: INE… or IN0…" autoCapitalize="characters" hint="Lets a CDSL/NSDL statement update its price" />
                  <Row gap={1} style={{ alignItems: 'flex-start' }}>
                    <View style={{ flex: 1 }}>
                      <TextField label="Face value per bond" value={faceText} onChangeText={setFaceText} keyboardType="decimal-pad" placeholder="₹ 1,000" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <TextField label="Coupon, % a year" value={couponText} onChangeText={setCouponText} keyboardType="decimal-pad" placeholder="8.1" />
                    </View>
                  </Row>
                  <SwitchRow label="Has a maturity date" value={maturity !== null} onChange={(v) => setMaturity(v ? addMonths(today, 12 * 5) : null)} />
                  {maturity ? <DateField label="Matures on" value={maturity} onChange={setMaturity} /> : null}
                </>
              ) : null}
              {assetClass === 'equity' || assetClass === 'mf' ? (
                <TextField label={assetClass === 'equity' ? 'Symbol (optional)' : 'Scheme code or ISIN (optional)'} value={symbol} onChangeText={setSymbol} placeholder={assetClass === 'equity' ? 'INFY' : 'For daily prices from AMFI'} autoCapitalize="characters" />
              ) : null}
              {members.length > 1 ? (
                <ChipSelect
                  label="Whose"
                  value={owner}
                  onChange={(v) => setOwner(v ?? '')}
                  options={[{ value: '', label: 'Joint' }, ...members.map((m) => ({ value: m.id, label: m.id === selfId ? 'Mine' : m.name, color: m.color }))]}
                />
              ) : null}
            </>
          ) : (
            <TextField label="Shop" value={name} onChangeText={setName} placeholder="Jeweller's name (optional)" />
          )}
        </>
      ) : null}

      {position && chosen ? (
        <Card tone="alt" style={{ gap: 4 }}>
          <Txt variant="small" tone="muted">
            {chosen.name} now
          </Txt>
          <Txt variant="bodyStrong">
            {position.before.soldOut || !position.before.trades.length
              ? 'Nothing held'
              : `${hasQuantity && position.before.quantity ? formatQuantity(position.before.quantity, unit) : ''}${position.before.quantityComplete || !hasQuantity ? '' : ' recorded (some purchases have no quantity)'} · cost ${formatINR(position.before.invested)}`.replace(/^ · /, '')}
          </Txt>
          {sale ? (
            <Txt variant="small" tone={sale.gain === null ? 'muted' : sale.gain >= 0 ? 'income' : 'expense'}>
              {sale.gain === null
                ? "Gain can't be worked out: some purchases have no quantity. Enter them, or choose Sold all of it."
                : `${sale.gain >= 0 ? 'Gain' : 'Loss'} ${sale.beyondRecorded ? 'of at least ' : ''}${formatINR(Math.abs(sale.gain))} (cost ${formatINR(sale.cost ?? 0)}, earliest purchases first)`}
            </Txt>
          ) : null}
        </Card>
      ) : null}

      {side === 'sell' && hasQuantity ? (
        <SwitchRow label="Sold all of it" description="Everything still held, whatever the quantity" value={soldAll} onChange={setSoldAll} />
      ) : null}

      {hasQuantity && !soldAll && asInvestment ? (
        <Row gap={1} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <TextField label={unit === 'g' ? 'Grams' : unit === 'share' ? 'Shares' : unit === 'bond' ? 'Bonds' : 'Units'} value={qtyText} onChangeText={(t) => edit('quantity', t)} keyboardType="decimal-pad" placeholder="Optional" hint={derivedHint('quantity')} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label={`Price per ${unitName}`} value={priceText} onChangeText={(t) => edit('unitPrice', t)} keyboardType="decimal-pad" placeholder="₹" hint={derivedHint('unitPrice')} />
          </View>
        </Row>
      ) : null}
      {startNote ? (
        <Txt variant="small" tone="muted">
          {startNote}
        </Txt>
      ) : null}
      {hasQuantity && !asInvestment && purpose === 'own' ? <TextField label="Grams (optional)" value={qtyText} onChangeText={setQtyText} keyboardType="decimal-pad" placeholder="Noted on the entry" /> : null}

      <TextField
        label={side === 'buy' ? 'Total paid' : 'Total received'}
        value={amountText}
        onChangeText={(t) => edit('amount', t)}
        keyboardType="decimal-pad"
        placeholder="₹"
        icon="cash-outline"
        hint={derivedHint('amount') ?? (side === 'buy' ? 'Charges and taxes included' : 'After charges')}
      />

      {asInvestment ? (
        <Row gap={1} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <TextField label={side === 'sell' && isMetal ? 'Deductions' : meta.chargesLabel} value={chargesText} onChangeText={(t) => edit('charges', t)} keyboardType="decimal-pad" placeholder="Optional" />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label={meta.taxesLabel} value={taxesText} onChangeText={(t) => edit('taxes', t)} keyboardType="decimal-pad" placeholder="Optional" />
          </View>
        </Row>
      ) : null}

      {isMetal && asInvestment && side === 'buy' ? (
        <TextField
          label="Market rate that day, per g"
          value={refRateText}
          onChangeText={(t) => {
            setRefRateText(t);
            setAuto((a) => new Set([...a].filter((f) => f !== 'ref')));
          }}
          keyboardType="decimal-pad"
          placeholder="Optional: from the jeweller's board or a rates site"
          hint={premium !== null && metalWorth ? `${formatINR(Math.abs(premium))} (${Math.round((Math.abs(premium) / metalWorth) * 100)}%) ${premium >= 0 ? 'over' : 'under'} the metal` : refRate ? 'Also becomes the current rate for valuing it' : undefined}
        />
      ) : null}

      <DateField
        label="Date"
        value={date}
        onChange={(d) => {
          setDate(d);
          retarget({ holdingId: holdingChoice, assetClass, form, purity, side, date: d });
        }}
      />

      {asInvestment ? (
        <Field label={side === 'buy' ? 'Paid' : 'Money'}>
          <Segmented
            value={cashMode}
            onChange={setCashMode}
            options={
              side === 'buy'
                ? [
                    { value: 'full', label: 'In full' },
                    { value: 'part', label: 'Part, traded in old' },
                    { value: 'none', label: 'Gift, no money' },
                  ]
                : [
                    { value: 'full', label: 'Received' },
                    { value: 'none', label: 'Traded in / given' },
                  ]
            }
          />
          {cashMode === 'part' ? (
            <View style={{ marginTop: space(1) }}>
              <TextField label="Cash paid" value={cashText} onChangeText={setCashText} keyboardType="decimal-pad" placeholder="₹" hint="Record the old piece as a sale with 'Traded in'" />
            </View>
          ) : null}
        </Field>
      ) : null}

      {cashMode !== 'none' || !asInvestment ? (
        <>
          <ChipSelect label={side === 'buy' ? 'Paid with' : 'Received in'} value={method} onChange={(v) => v && setMethod(v)} options={side === 'buy' ? METHODS : METHODS.filter((m) => m.value !== 'card')} />
          {method === 'card' && side === 'buy' ? (
            cards.length ? (
              <ChipSelect label="Which card?" value={cardId} onChange={setCardId} options={cards.map((c) => ({ value: c.id, label: `${c.name}${c.last4 ? ` ••${c.last4}` : ''}`, icon: 'card' as IconName }))} />
            ) : (
              <Button title="Add a credit card" icon="add" size="sm" variant="secondary" onPress={() => router.push('/card/new')} />
            )
          ) : accounts.length ? (
            <ChipSelect label="Account" value={accountId} onChange={setAccountId} allowNone options={accounts.map((a) => ({ value: a.id, label: `${a.name}${a.last4 ? ` ••${a.last4}` : ''}`, icon: (a.type === 'cash' ? 'cash' : a.type === 'wallet' ? 'wallet' : 'business') as IconName }))} />
          ) : null}
        </>
      ) : null}

      <TextField label="Note" value={note} onChangeText={setNote} placeholder="Optional" multiline />
      <SwitchRow icon="lock-closed-outline" label="Keep private" description="Private entries never leave this phone when syncing with family" value={scope === 'personal'} onChange={(v) => setScope(v ? 'personal' : 'household')} />
    </Screen>
  );
}
