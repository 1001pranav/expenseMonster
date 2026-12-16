import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { billerMeta } from '@/domain/bills';
import { buildCardLedger } from '@/domain/creditCard';
import { oneOffDue, type DueItem } from '@/domain/dues';
import { formatDay, relativeDay, todayYMD, type YMD } from '@/domain/dates';
import { formatINR, type Paise } from '@/domain/money';
import type { PayMethod } from '@/domain/types';
import { markDuePaid } from '@/data/actions';
import { useDues, useTable, useToday } from '@/data/hooks';
import { isValidUpiId, openUpi } from '@/services/upi';
import { Ionicons } from '@expo/vector-icons';
import { Button, Row, Txt } from '@/ui/components/core';
import { Sheet, toast } from '@/ui/components/feedback';
import { AmountField, ChipSelect, DateField, TextField } from '@/ui/components/forms';
import { GlassSheet, RoundButton, useGlass } from '@/ui/components/GlassSheet';
import { fonts, useTheme } from '@/ui/theme';

export default function Pay() {
  const { colors } = useTheme();
  const { due: dueKey } = useLocalSearchParams<{ due: string; upi?: string }>();
  const dues = useDues(400);
  const today = useToday();
  const accounts = useTable('accounts');
  const cards = useTable('cards');
  const txns = useTable('transactions');
  const overrides = useTable('card_overrides');
  const billers = useTable('billers');
  const loans = useTable('loans');
  const oneOffs = useTable('one_offs');
  const due = useMemo<DueItem | undefined>(() => {
    const found = dues.find((d) => d.key === dueKey);
    if (found) return found;
    // A one-time due set far ahead (beyond the list's horizon) can still be paid early.
    if (dueKey?.startsWith('oneoff:')) {
      const o = oneOffs.find((x) => x.id === dueKey.slice(7));
      return o ? (oneOffDue(o, txns, today) ?? undefined) : undefined;
    }
    if (!dueKey?.startsWith('biller:')) return found;
    // Ad-hoc prepaid recharge / LPG booking that isn't due yet.
    const b = billers.find((x) => x.id === dueKey.slice(7));
    if (!b) return undefined;
    const meta = billerMeta(b.type);
    return {
      key: dueKey,
      kind: b.amountMode === 'prepaid' ? 'prepaid' : 'lpg',
      title: `${b.name} ${b.amountMode === 'prepaid' ? 'recharge' : 'booking'}`,
      subtitle: b.amountMode === 'prepaid' && b.validityDays ? `Adds ${b.validityDays} days of validity` : meta.label,
      amount: b.fixedAmount,
      date: today,
      state: 'due',
      href: `/biller/${b.id}`,
      link: { type: 'biller', id: b.id },
      upiId: b.upiId,
      icon: meta.icon,
      incoming: false,
    };
  }, [dues, dueKey, billers, oneOffs, txns, today]);

  const cardOptions = useMemo(() => {
    if (due?.link?.type !== 'card') return null;
    const card = cards.find((c) => c.id === due.link!.id);
    if (!card) return null;
    const unpaid = buildCardLedger(card, txns, overrides, today, undefined, loans).cycles.filter((c) => c.status !== 'unbilled' && c.remaining > 0);
    if (!unpaid.length) return null;
    return { total: unpaid.reduce((a, c) => a + c.remaining, 0), min: unpaid.reduce((a, c) => a + Math.min(c.minDue, c.remaining), 0) };
  }, [due, cards, txns, overrides, loans, today]);

  const [amount, setAmount] = useState<Paise | null>(due?.amount ?? null);
  const [method, setMethod] = useState<PayMethod>(due?.link?.type === 'card' ? 'bank' : 'upi');
  const [accountId, setAccountId] = useState<string | null>(accounts.length === 1 ? accounts[0].id : null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [date, setDate] = useState<YMD>(today);
  const [upiId, setUpiId] = useState(due?.upiId ?? '');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const awaitingUpi = useRef(false);
  const [amountKey, setAmountKey] = useState(0);

  // UPI apps don't reliably report success back, so ask when the user returns.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && awaitingUpi.current) {
        awaitingUpi.current = false;
        setConfirming(true);
      }
    });
    return () => sub.remove();
  }, []);

  const glass = useGlass();
  const [details, setDetails] = useState(false);

  if (!due) {
    return (
      <GlassSheet>
        <Row gap={1.5}>
          <RoundButton icon="close" label="Close" onPress={() => router.back()} />
          <Txt variant="h3" style={{ fontSize: 17, flex: 1 }}>
            Nothing to pay
          </Txt>
        </Row>
        <Txt tone="muted">This due was already paid or no longer exists.</Txt>
        <Button title="Go to Plan" size="lg" onPress={() => router.replace('/dues')} />
      </GlassSheet>
    );
  }

  const record = async () => {
    if (!amount) {
      setDetails(true);
      return toast('Enter the amount paid', { tone: 'error' });
    }
    setSaving(true);
    try {
      await markDuePaid(due, { amount, date, method, accountId, cardId, sourceRef: null });
      router.back();
      toast(`${due.incoming ? 'Received' : 'Paid'} · ${formatINR(amount)} recorded for ${due.title}`, { tone: 'success' });
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
      setSaving(false);
    }
  };

  const payUpi = async () => {
    if (!isValidUpiId(upiId)) {
      setDetails(true);
      return toast('Add the payee’s UPI ID, like name@okbank', { tone: 'error' });
    }
    const ok = await openUpi({ upiId, name: due.title, amount, note: due.title });
    if (!ok) return toast('No UPI app found on this phone', { tone: 'error' });
    awaitingUpi.current = true;
    setMethod('upi');
  };

  const canUpi = !due.incoming && due.link?.type !== 'card';
  const shown = amount ? formatINR(amount, { decimals: 'auto' }) : null;
  const short = cardOptions && amount !== null && amount < cardOptions.total ? cardOptions.total - amount : 0;
  const fromLabel =
    method === 'card'
      ? (cards.find((c) => c.id === cardId)?.name ?? 'Credit card')
      : [METHOD_LABEL[method], accounts.find((a) => a.id === accountId)?.name].filter(Boolean).join(' · ');
  const late = due.state === 'overdue';
  const pick = (v: Paise) => (setAmount(v), setAmountKey((k) => k + 1));

  return (
    <>
      <GlassSheet gap={14}>
        <Row gap={1.5}>
          <RoundButton icon="close" label="Close" onPress={() => router.back()} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Txt variant="h3" style={{ fontSize: 17 }} numberOfLines={1}>
              {due.link?.type === 'card' ? `${due.title} bill` : due.title}
            </Txt>
            <Txt variant="small" numberOfLines={1} style={{ fontSize: 13, color: late ? colors.expenseText : colors.textMuted, fontWeight: late ? fonts.semibold : fonts.regular }}>
              {[due.subtitle, `${late ? 'was due' : 'due'} ${relativeDay(due.date, todayYMD()).toLowerCase()}, ${formatDay(due.date)}`].filter(Boolean).join(' · ')}
            </Txt>
          </View>
        </Row>

        {confirming ? (
          <>
            <View style={{ gap: 6, paddingHorizontal: 4, paddingTop: 6 }}>
              <Txt variant="h1">Did the payment go through?</Txt>
              <Txt tone="muted" style={{ fontSize: 15, lineHeight: 21 }}>
                UPI apps don’t report back, so tell us and we’ll record {shown ?? 'it'} against this {due.link?.type === 'card' ? 'bill' : 'due'}.
              </Txt>
            </View>
            <BigButton
              title={`Yes, record ${shown ?? 'it'}`}
              loading={saving}
              onPress={() => {
                setConfirming(false);
                record();
              }}
            />
            <BigButton title="Not yet" soft onPress={() => setConfirming(false)} />
          </>
        ) : (
          <>
            {cardOptions ? (
              <View accessibilityRole="tablist" style={{ height: 50, flexDirection: 'row', padding: 3, gap: 2, borderRadius: 25, backgroundColor: glass.track }}>
                {[
                  { v: cardOptions.total, label: `Total ${formatINR(cardOptions.total, { decimals: 'auto' })}` },
                  { v: cardOptions.min, label: `Minimum ${formatINR(cardOptions.min, { decimals: 'auto' })}` },
                ].map((o) => {
                  const on = amount === o.v;
                  return (
                    <Pressable key={o.label} onPress={() => pick(o.v)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[{ flex: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }, on ? glass.pillOn : null]}>
                      <Txt numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 14, fontWeight: fonts.semibold, color: on ? colors.text : colors.textMuted }}>
                        {o.label}
                      </Txt>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <Pressable onPress={() => setDetails(true)} accessibilityRole="button" accessibilityLabel={`${shown ? `Amount ${shown}` : 'No amount yet'}. Change it`} style={{ alignItems: 'center', paddingVertical: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2, maxWidth: '100%' }}>
                <Txt style={{ fontSize: 30, lineHeight: 64, fontWeight: fonts.medium, color: amount ? (due.incoming ? colors.incomeText : colors.text) : colors.textFaint }}>{due.incoming ? '+₹' : '₹'}</Txt>
                <Txt numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, fontSize: 56, lineHeight: 64, fontWeight: fonts.semibold, letterSpacing: -1, fontVariant: ['tabular-nums'], color: amount ? (due.incoming ? colors.incomeText : colors.text) : colors.textFaint }}>
                  {amount ? formatINR(amount, { decimals: 'auto' }).replace('₹', '') : '0'}
                </Txt>
              </View>
              <Txt variant="small" tone="primary" style={{ fontWeight: fonts.semibold, fontSize: 13 }}>
                {amount ? 'Change amount' : 'Enter the amount'}
              </Txt>
            </Pressable>

            {cardOptions ? (
              <Notice tone={short ? 'warn' : 'good'} text={short ? `You’ll pay interest on the ${formatINR(short, { decimals: 'auto' })} you don’t pay this month, and on new purchases until it’s cleared.` : 'Pays the whole bill, so no interest.'} />
            ) : null}

            <Pressable
              onPress={() => setDetails(true)}
              accessibilityRole="button"
              accessibilityLabel={`${due.incoming ? 'Into' : 'From'} ${fromLabel}. Change how and when`}
              style={({ pressed }) => ({ height: 50, paddingHorizontal: 16, borderRadius: 25, borderWidth: 1, borderColor: glass.hairline, backgroundColor: glass.chip, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, opacity: pressed ? 0.75 : 1 })}
            >
              <Txt style={{ fontSize: 15, fontWeight: fonts.medium, color: colors.textMuted }}>{due.incoming ? 'Into' : 'From'}</Txt>
              <Row gap={0.75} style={{ flexShrink: 1 }}>
                <Txt numberOfLines={1} style={{ flexShrink: 1, fontSize: 15, fontWeight: fonts.semibold }}>
                  {fromLabel}
                  {date !== today ? ` · ${formatDay(date)}` : ''}
                </Txt>
                <Ionicons name="chevron-down" size={13} color={colors.text} />
              </Row>
            </Pressable>
            {due.link?.type === 'card' ? (
              <Txt variant="small" tone="muted" style={{ fontSize: 13, lineHeight: 18, paddingHorizontal: 4 }}>
                Recorded as a transfer, not spending: the purchases were counted when you made them.
              </Txt>
            ) : null}

            {canUpi ? (
              <>
                <BigButton title={shown ? `Pay ${shown} with a UPI app` : 'Pay with a UPI app'} onPress={payUpi} />
                <Pressable onPress={record} disabled={saving} accessibilityRole="button" style={{ height: 44, marginTop: -6, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt style={{ color: colors.primary, fontSize: 15, fontWeight: fonts.semibold }}>Already paid? Record it</Txt>
                </Pressable>
              </>
            ) : (
              <BigButton title={due.incoming ? `Mark ${shown ?? ''} received`.replace('  ', ' ') : shown ? `Record ${shown} paid` : 'Record the payment'} loading={saving} onPress={record} />
            )}
          </>
        )}
      </GlassSheet>

      <Sheet visible={details} onClose={() => setDetails(false)} title={due.incoming ? 'Received' : 'Payment details'} footer={<Button title="Done" size="lg" onPress={() => setDetails(false)} />}>
        <AmountField key={amountKey} label={due.incoming ? 'Amount received' : 'Amount paid'} value={amount} onChange={setAmount} />
        {canUpi ? <TextField label="Payee UPI ID" value={upiId} onChangeText={setUpiId} placeholder="biller@okhdfc" autoCapitalize="none" icon="at" hint="Needed to open your UPI app" /> : null}
        <ChipSelect
          label={due.incoming ? 'Received by' : 'Paid with'}
          value={method}
          onChange={(v) => v && setMethod(v)}
          options={(
            [
              { value: 'upi', label: 'UPI' },
              { value: 'bank', label: 'Net banking' },
              { value: 'card', label: 'Credit card' },
              { value: 'cash', label: 'Cash' },
              { value: 'wallet', label: 'Wallet' },
            ] as { value: PayMethod; label: string }[]
          ).filter((m) => !(due.link?.type === 'card' && m.value === 'card'))}
        />
        {method === 'card' && cards.length ? <ChipSelect label="Which card?" value={cardId} onChange={setCardId} options={cards.map((c) => ({ value: c.id, label: c.name }))} /> : null}
        {method !== 'card' && accounts.length ? <ChipSelect label={due.incoming ? 'Into account' : 'From account'} value={accountId} onChange={setAccountId} allowNone options={accounts.map((a) => ({ value: a.id, label: a.name }))} /> : null}
        <DateField label={due.incoming ? 'Received on' : 'Paid on'} value={date} onChange={setDate} />
      </Sheet>
    </>
  );
}

const METHOD_LABEL: Record<PayMethod, string> = { upi: 'UPI', bank: 'Net banking', card: 'Credit card', cash: 'Cash', wallet: 'Wallet' };

function BigButton({ title, onPress, soft, loading }: { title: string; onPress: () => void; soft?: boolean; loading?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityState={{ busy: loading }}
      style={({ pressed }) => [
        { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: soft ? colors.primarySoft : colors.primary, opacity: pressed || loading ? 0.85 : 1 },
        soft ? null : { shadowColor: colors.primary, shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
      ]}
    >
      <Txt style={{ fontSize: 17, fontWeight: fonts.semibold, color: soft ? colors.primaryOnSoft : colors.primaryText }}>{title}</Txt>
    </Pressable>
  );
}

/** A soft strip with an icon: green when paying in full is safe, amber when it costs interest. */
function Notice({ tone, text }: { tone: 'good' | 'warn'; text: string }) {
  const { colors } = useTheme();
  const [bg, fg] = tone === 'good' ? [colors.goodSoft, colors.goodText] : [colors.warnSoft, colors.warnText];
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: bg }}>
      <Ionicons name={tone === 'good' ? 'checkmark-circle-outline' : 'alert-circle-outline'} size={18} color={fg} style={{ marginTop: 1 }} />
      <Txt variant="small" style={{ flex: 1, color: fg, fontWeight: fonts.medium }}>
        {text}
      </Txt>
    </View>
  );
}
