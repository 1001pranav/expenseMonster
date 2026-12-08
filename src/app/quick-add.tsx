import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { applyAmountKey, groupAmount } from '@/domain/amountInput';
import { recentRepeats, type Repeat } from '@/domain/captures';
import { addDays, toISO, type YMD } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { lastPayment, predictCategory } from '@/domain/quickAdd';
import type { Category, Loan, PayMethod, TxnType } from '@/domain/types';
import { deleteTransaction, saveTransaction } from '@/data/actions';
import { CATEGORY_FOR } from '@/db/seed';
import { useStore } from '@/db/store';
import { useDues, useMembers, useSortedCategories, useTable, useToday } from '@/data/hooks';
import { Button, Txt, type IconName } from '@/ui/components/core';
import { Sheet, toast } from '@/ui/components/feedback';
import { FitRows } from '@/ui/components/FitRows';
import { ChipSelect, TextField } from '@/ui/components/forms';
import { GlassSheet, RoundButton, useGlass } from '@/ui/components/GlassSheet';
import { Tile, TileGrid } from '@/ui/components/tiles';
import { fonts, space, useTheme } from '@/ui/theme';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as const;
const METHOD_LABEL: Record<PayMethod, string> = { upi: 'UPI', bank: 'Bank', cash: 'Cash', card: 'Card', wallet: 'Wallet' };
/**
 * Height of the sheet without its category chips (dp): header 50, amount 108, paid-with row 50,
 * keypad 232, Save 56, the handle, paddings and gaps. Two rows of chips are shown only when the
 * whole sheet still fits under the status bar with them, so the keypad and Save never get pushed off.
 */
const SHEET_WITHOUT_CHIPS = 599;
const CHIP_ROW = 36;
/** The "which loan" row under the chips (EMI & loans), with its gap. */
const LOAN_ROW = 52;

type Mode = Extract<TxnType, 'expense' | 'income' | 'transfer'>;
const MODES: { value: Mode; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Money in' },
  { value: 'transfer', label: 'Move money' },
];
interface Source {
  method: PayMethod;
  cardId: string | null;
  accountId: string | null;
}
/** Where moved money went: a card's id (its bill paid) or another account of yours. */
const OTHER_ACCOUNT = 'account';

/** Big amount: smaller as it grows, so ₹12,34,567.50 still fits on one line without clipping. */
const amountSize = (shown: string) => (shown.length <= 7 ? 56 : shown.length <= 10 ? 44 : 36);

/**
 * Quick Add: the + button's sheet. Amount, category and Save are on screen together, so a usual
 * expense is + → digits → Save, with one more tap only when the suggested category is wrong.
 * Money moved (a card bill paid, to another account) is the third kind, with where it went in place
 * of the category. Everything else (payee, note, splits) is one tap away in the full form, pre-filled.
 */
export default function QuickAdd() {
  const { colors, dark } = useTheme();
  const today = useToday();
  /** Opened straight after onboarding: nothing logged yet, so say what to do. */
  const { first } = useLocalSearchParams<{ first?: string }>();
  const txns = useTable('transactions');
  const cards = useTable('cards');
  const accounts = useTable('accounts');
  const members = useMembers();
  const liveCards = cards.filter((c) => !c.deletedAt);

  const [type, setType] = useState<Mode>('expense');
  const moving = type === 'transfer';
  /** Spending and income have categories; moved money doesn't (the expense list is never shown for it). */
  const kind = type === 'income' ? 'income' : 'expense';
  const [raw, setRaw] = useState('');
  const [date, setDate] = useState<YMD>(today);
  const [saving, setSaving] = useState(false);
  /** The full category list, with search, opened from the "All" chip. */
  const [allOpen, setAllOpen] = useState(false);

  const categories = useSortedCategories(kind);
  // Worked out once per opening (and per type): the guess must not jump while the user types.
  const predicted = useMemo(() => (moving ? null : predictCategory(txns, type, new Date())), [type]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState<string | null>(null);
  const categoryId = moving ? null : (picked ?? predicted);
  const last = useMemo(() => lastPayment(txns, type), [txns, type]);
  /** Chosen in "Paid with"; until then, how the last one of this type was paid. */
  const [chosen, setChosen] = useState<Source | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [to, setTo] = useState<string | null>(null);
  // Moving money is from a bank or UPI, never "by card"; a card that's gone falls back to UPI.
  const fallback: Source = { method: 'upi', cardId: null, accountId: last?.accountId ?? (accounts.length === 1 ? accounts[0].id : null) };
  const lastUsable = last && !(last.method === 'card' && (moving || !liveCards.some((c) => c.id === last.cardId))) ? last : null;
  const pay: Source = chosen ?? lastUsable ?? fallback;
  const toCard = moving && to && to !== OTHER_ACCOUNT ? liveCards.find((c) => c.id === to) : undefined;
  const repeats = useMemo(() => recentRepeats(txns, type, today, 2), [txns, type, today]);

  const amount = Math.round(Number(raw || '0') * 100);
  const shown = raw ? groupAmount(raw) : '0';
  const size = amountSize(shown);
  const catName = categories.find((c) => c.id === categoryId)?.name;

  // "EMI & loans": which loan this pays, so the loan's paid count moves on, as "Mark paid" does.
  const loans = useTable('loans');
  const dues = useDues(45);
  const emiCat = !moving && type === 'expense' && categoryId === CATEGORY_FOR.loan;
  const payable = useMemo(() => {
    const next = new Map(dues.filter((d) => d.link?.type === 'loan').map((d) => [d.link!.id, d]));
    // Card EMIs are billed on the card's statement: paying the card covers them, so they're not listed.
    return loans
      .filter((l) => !l.deletedAt && !l.closed && l.direction === 'borrowed' && l.kind !== 'card_emi')
      .map((l) => ({ loan: l, due: next.get(l.id) }))
      .sort((a, b) => (a.due?.date ?? '9999').localeCompare(b.due?.date ?? '9999'));
  }, [loans, dues]);
  const [loanId, setLoanId] = useState<string | null>(null);
  const loan: Loan | undefined = emiCat && loanId ? payable.find((p) => p.loan.id === loanId)?.loan : undefined;
  const pickLoan = (l: Loan) => {
    Haptics.selectionAsync().catch(() => {});
    if (loanId === l.id) return setLoanId(null);
    setLoanId(l.id);
    // The EMI is the usual amount: filled in unless something was typed already.
    if (!raw && l.emi) setRaw(String(l.emi / 100));
  };
  const newLoan = () => {
    router.back();
    setTimeout(() => router.push('/loan/new'), 10);
  };

  // Category chips wrap into two rows (one on a short screen) and end with "All", never a sideways slider.
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const room = height - insets.top - Math.max(insets.bottom, 8) - 8;
  const chipRows = room >= SHEET_WITHOUT_CHIPS + (emiCat ? LOAN_ROW : 0) + 2 * CHIP_ROW + 8 ? 2 : 1;
  const pickCategory = (id: string) => {
    setPicked(id === categoryId ? '' : id);
    setLoanId(null);
  };

  const payLabel =
    pay.method === 'card'
      ? (liveCards.find((c) => c.id === pay.cardId)?.name ?? 'Card')
      : [METHOD_LABEL[pay.method], accounts.find((a) => a.id === pay.accountId)?.name].filter(Boolean).join(' · ');
  const payPrefix = moving ? 'From' : type === 'income' ? 'Into' : 'Paid with';

  const switchType = (next: Mode) => {
    if (next === type) return;
    Haptics.selectionAsync().catch(() => {});
    setType(next);
    setPicked(null);
    setChosen(null);
    setTo(null);
    setLoanId(null);
  };

  const close = () => router.back();

  const onKey = (k: string) => {
    Haptics.selectionAsync().catch(() => {});
    setRaw((r) => applyAmountKey(r, { start: r.length, end: r.length }, k).raw);
  };

  const commit = async (draft: { amount: number; categoryId: string | null; payee?: string | null; loan?: Loan; method?: PayMethod; cardId?: string | null; accountId?: string | null }) => {
    if (saving || !draft.amount) return;
    setSaving(true);
    try {
      const method = draft.method ?? pay.method;
      const cardId = method === 'card' ? (draft.cardId ?? pay.cardId ?? null) : null;
      const occurredAt = toISO(date, date === today ? new Date().getHours() * 60 + new Date().getMinutes() : null);
      const row = moving
        ? // A card bill paid moves money from the bank to the card: a transfer, never spending.
          await saveTransaction({
            type: 'transfer',
            amount: draft.amount,
            occurredAt,
            categoryId: null,
            method: method === 'card' ? 'bank' : method,
            accountId: draft.accountId ?? pay.accountId,
            cardId: toCard?.id ?? null,
            linkType: toCard ? 'card' : null,
            linkId: toCard?.id ?? null,
            ...(toCard ? { scope: toCard.scope } : {}),
          })
        : await saveTransaction({
            type,
            amount: draft.amount,
            occurredAt,
            categoryId: draft.categoryId,
            payee: draft.payee ?? null,
            ...(draft.loan ? { linkType: 'loan' as const, linkId: draft.loan.id, scope: draft.loan.scope } : {}),
            // A card payment with no card known falls back to UPI rather than saving an unusable card entry.
            method: method === 'card' && !cardId ? 'upi' : method,
            cardId,
            accountId: method === 'card' ? null : (draft.accountId ?? pay.accountId ?? null),
          });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const name = moving ? (toCard ? `${toCard.name} bill paid` : 'Moved') : draft.loan ? `${draft.loan.name} EMI` : categories.find((c) => c.id === draft.categoryId)?.name;
      close();
      toast([formatINR(draft.amount, { decimals: 'auto' }), name ?? draft.payee].filter(Boolean).join(' · ') + ' logged', {
        actionLabel: 'Undo',
        onAction: () => {
          deleteTransaction(row.id).catch(() => {});
        },
      });
    } catch {
      // The sheet stays open with the amount, so nothing typed is lost.
      toast("Couldn't save. Your entry is still here, try again", { tone: 'error' });
      setSaving(false);
    }
  };

  const save = () => {
    if (moving && !to) return toast('Pick where the money went', { tone: 'error' });
    commit({ amount, categoryId: categoryId || null, ...(loan ? { loan, payee: loan.lender || loan.name } : {}) });
  };

  const saveRepeat = (r: Repeat) => commit({ amount: r.amount, categoryId: r.categoryId, payee: r.payee, method: r.method, cardId: r.cardId, accountId: r.accountId });

  const moreDetails = () => {
    router.back();
    setTimeout(() => router.push({ pathname: '/txn/new', params: { type, ...(amount ? { amount: String(amount) } : {}), ...(categoryId ? { categoryId } : {}), ...(toCard ? { payCard: toCard.id } : {}) } }), 10);
  };

  const income = type === 'income';
  const yesterday = addDays(today, -1);
  const verb = moving ? 'Move' : income ? 'Add' : 'Save';
  const hint = moving
    ? toCard
      ? `Pays ${toCard.name}: a transfer, not counted as spending`
      : to
        ? 'A transfer, so it is not counted as spending'
        : 'Where did the money go?'
    : loan
      ? amount && loan.emi && amount !== loan.emi
        ? `${loan.name}: EMI is ${formatINR(loan.emi, { decimals: 'auto' })}, this counts as one payment`
        : `Counts as an EMI paid on ${loan.name}`
    : emiCat && payable.length
      ? 'Which loan is this for?'
    : income
      ? `${catName ? `${catName} · ` : ''}counts as money in, not spending`
      : catName
        ? picked
          ? `Filed under ${catName}`
          : `${catName} suggested`
        : first && !raw
          ? 'Log the last thing you paid for'
          : 'Pick a category, or save without one';
  const { track, chip: glassChip, key: glassKey, keyBorder, hairline, pillOn } = useGlass();

  return (
    <>
      <GlassSheet onClose={close}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1) }}>
              <RoundButton icon="close" label="Close" onPress={close} />
              <View accessibilityRole="tablist" style={{ flex: 1, height: 50, flexDirection: 'row', padding: 3, gap: 2, borderRadius: 25, backgroundColor: track }}>
                {MODES.map((m) => {
                  const on = m.value === type;
                  return (
                    <Pressable
                      key={m.value}
                      onPress={() => switchType(m.value)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => [{ flex: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, opacity: pressed ? 0.75 : 1 }, on ? pillOn : null]}
                    >
                      <Txt numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 13, fontWeight: on ? fonts.semibold : fonts.medium, color: on ? colors.text : colors.textMuted }}>
                        {m.label}
                      </Txt>
                    </Pressable>
                  );
                })}
              </View>
              <RoundButton icon="ellipsis-horizontal" label="More details: payee, note, splits, other dates" onPress={moreDetails} />
            </View>

            <View style={{ minHeight: 108, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              {/* Two plain texts side by side: a nested <Txt> brings its own 22 px line height, which
                  clips a big figure on Android ("₹0" drawn as "₹()"). */}
              <View
                accessible
                accessibilityLiveRegion="polite"
                accessibilityLabel={`${income ? 'Money in' : moving ? 'Moving' : 'Amount'} ${amount ? formatINR(amount, { decimals: 'auto' }) : 'zero'}`}
                style={{ flexDirection: 'row', alignItems: 'baseline', maxWidth: '100%', gap: 2 }}
              >
                <Txt style={{ fontWeight: fonts.medium, fontSize: Math.round(size * 0.55), lineHeight: Math.round(size * 1.2), color: raw ? (income ? colors.incomeText : colors.text) : colors.textFaint }}>{income ? '+₹' : '₹'}</Txt>
                <Txt
                  numberOfLines={1}
                  style={{ flexShrink: 1, fontWeight: fonts.semibold, fontSize: size, lineHeight: Math.round(size * 1.2), letterSpacing: -1, includeFontPadding: false, fontVariant: ['tabular-nums'], color: raw ? (income ? colors.incomeText : colors.text) : colors.textFaint }}
                >
                  {shown}
                </Txt>
              </View>
              {repeats.length && !raw && !moving ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1), maxWidth: '100%' }}>
                  <Txt variant="small" tone="muted" style={{ fontSize: 13 }}>
                    Again?
                  </Txt>
                  {repeats.map((r) => (
                    <Pressable
                      key={`${r.payee}|${r.amount}`}
                      onPress={() => saveRepeat(r)}
                      accessibilityRole="button"
                      accessibilityLabel={`Log ${r.payee} ${formatINR(r.amount, { decimals: 'auto' })} again`}
                      style={({ pressed }) => ({ flexShrink: 1, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: hairline, backgroundColor: glassChip, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
                    >
                      <Txt numberOfLines={1} style={{ fontSize: 13, fontWeight: fonts.medium }}>
                        {r.payee} · {formatINR(r.amount, { decimals: 'auto' })}
                      </Txt>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Txt variant="small" tone="muted" numberOfLines={1} style={{ fontSize: 13, minHeight: 36, textAlignVertical: 'center', lineHeight: 36 }}>
                  {hint}
                </Txt>
              )}
            </View>

            {moving ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -space(2), flexGrow: 0 }} contentContainerStyle={{ gap: space(1), paddingHorizontal: space(2) }}>
                {liveCards.map((c) => (
                  <CatChip key={c.id} label={`Pay ${c.name}`} on={to === c.id} onPress={() => setTo(to === c.id ? null : c.id)} idle={glassChip} hairline={hairline} />
                ))}
                <CatChip label="Another account" on={to === OTHER_ACCOUNT} onPress={() => setTo(to === OTHER_ACCOUNT ? null : OTHER_ACCOUNT)} idle={glassChip} hairline={hairline} />
                {members.length > 1 ? <CatChip label="Family member…" on={false} onPress={moreDetails} idle={glassChip} hairline={hairline} /> : null}
              </ScrollView>
            ) : (
              <FitRows
                items={categories}
                keyOf={(c) => c.id}
                pinned={categoryId}
                rows={chipRows}
                render={(c) => <CatChip label={c.name} on={c.id === categoryId} onPress={() => pickCategory(c.id)} idle={glassChip} hairline={hairline} />}
                tail={<AllChip count={categories.length} onPress={() => setAllOpen(true)} />}
              />
            )}

            {emiCat ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                accessibilityLabel="Which loan"
                style={{ marginHorizontal: -space(2), marginTop: -space(0.5), flexGrow: 0 }}
                contentContainerStyle={{ gap: space(1), paddingHorizontal: space(2), alignItems: 'center' }}
              >
                {payable.map(({ loan: l, due }) => (
                  <LoanChip key={l.id} loan={l} due={due?.date ?? null} today={today} on={loanId === l.id} onPress={() => pickLoan(l)} idle={glassChip} hairline={hairline} />
                ))}
                <CatChip label={payable.length ? '+ New loan' : '+ Add your loan to track its EMIs'} dashed on={false} onPress={newLoan} idle="transparent" hairline={colors.borderStrong} />
              </ScrollView>
            ) : null}

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(1) }}>
              <Pressable
                onPress={() => setChoosing(true)}
                accessibilityRole="button"
                accessibilityLabel={`${payPrefix} ${payLabel}`}
                accessibilityHint="Change how it was paid"
                style={({ pressed }) => ({ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: hairline, backgroundColor: glassChip, opacity: pressed ? 0.75 : 1 })}
              >
                <Txt numberOfLines={1} style={{ flexShrink: 1, fontSize: 14, fontWeight: fonts.semibold }}>
                  <Txt style={{ fontSize: 14, fontWeight: fonts.medium, color: colors.textMuted }}>{payPrefix} </Txt>
                  {payLabel}
                </Txt>
                <Ionicons name="chevron-down" size={13} color={colors.text} />
              </Pressable>
              <View accessibilityRole="tablist" style={{ height: 50, flexDirection: 'row', padding: 3, gap: 2, borderRadius: 25, backgroundColor: track }}>
                {[
                  { d: today, label: 'Today' },
                  { d: yesterday, label: 'Yesterday' },
                ].map((o) => {
                  const on = date === o.d;
                  return (
                    <Pressable key={o.label} onPress={() => setDate(o.d)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[{ height: 44, paddingHorizontal: 14, borderRadius: 22, justifyContent: 'center' }, on ? pillOn : null]}>
                      <Txt style={{ fontSize: 13, fontWeight: fonts.semibold, color: on ? colors.text : colors.textMuted }}>{o.label}</Txt>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1) }}>
              {KEYS.map((k) => (
                <Pressable
                  key={k}
                  onPress={() => onKey(k)}
                  onLongPress={k === 'del' ? () => setRaw('') : undefined}
                  accessibilityRole="button"
                  accessibilityLabel={k === 'del' ? 'Delete digit. Hold to clear' : k === '.' ? 'Decimal point' : k}
                  style={({ pressed }) => ({ flexBasis: '30%', flexGrow: 1, height: 52, borderRadius: 18, borderWidth: 1, borderColor: keyBorder, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.surfaceAlt : glassKey })}
                >
                  {k === 'del' ? <Ionicons name="backspace-outline" size={24} color={colors.text} /> : <Txt style={{ fontWeight: fonts.medium, fontSize: 26, lineHeight: 32, fontVariant: ['tabular-nums'] }}>{k}</Txt>}
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={save}
              disabled={!amount || saving}
              accessibilityRole="button"
              accessibilityLabel={amount ? `${verb} ${formatINR(amount, { decimals: 'auto' })}` : 'Type an amount first'}
              accessibilityState={{ disabled: !amount || saving }}
              style={({ pressed }) => [
                { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: amount ? colors.primary : dark ? colors.surfaceAlt : '#D5DBE7', opacity: pressed ? 0.9 : 1 },
                amount ? { shadowColor: colors.primary, shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 } : null,
              ]}
            >
              <Txt style={{ fontWeight: fonts.semibold, fontSize: 17, color: amount ? colors.primaryText : colors.textMuted }}>{amount ? `${verb} ${formatINR(amount, { decimals: 'auto' })}` : 'Type an amount'}</Txt>
            </Pressable>
      </GlassSheet>
      <CategorySheet
        visible={allOpen}
        title={income ? 'Income category' : 'Expense category'}
        categories={categories}
        selected={categoryId}
        onPick={(id) => {
          Haptics.selectionAsync().catch(() => {});
          setPicked(id);
          setLoanId(null);
          setAllOpen(false);
        }}
        onClose={() => setAllOpen(false)}
      />
      <PaidWithSheet
        visible={choosing}
        title={moving ? 'Moved from' : type === 'income' ? 'Received in' : 'Paid with'}
        value={pay}
        allowCard={!moving}
        onClose={() => setChoosing(false)}
        onChange={(v) => setChosen(v)}
      />
    </>
  );
}

const METHODS: PayMethod[] = ['upi', 'card', 'bank', 'cash', 'wallet'];

/** How it was paid: the method, then which card or account. Changes apply as they're tapped. */
function PaidWithSheet({ visible, title, value, allowCard, onClose, onChange }: { visible: boolean; title: string; value: Source; allowCard: boolean; onClose: () => void; onChange: (v: Source) => void }) {
  const cards = useTable('cards').filter((c) => !c.deletedAt);
  const accounts = useTable('accounts');
  const methods = METHODS.filter((m) => m !== 'card' || (allowCard && cards.length));
  return (
    <Sheet visible={visible} onClose={onClose} title={title} footer={<Button title="Done" size="lg" onPress={onClose} />}>
      <View style={{ gap: space(2) }}>
        <ChipSelect
          label="How"
          value={value.method}
          onChange={(m) => {
            if (!m) return;
            if (m === 'card') onChange({ method: 'card', cardId: value.cardId ?? cards[0]?.id ?? null, accountId: null });
            else onChange({ method: m, cardId: null, accountId: m === 'cash' ? null : value.accountId });
          }}
          options={methods.map((m) => ({ value: m, label: METHOD_LABEL[m] }))}
          wrap
        />
        {value.method === 'card' ? (
          <ChipSelect label="Which card?" value={value.cardId} onChange={(id) => id && onChange({ ...value, cardId: id })} options={cards.map((c) => ({ value: c.id, label: c.name, icon: 'card' as IconName }))} wrap />
        ) : value.method !== 'cash' && accounts.length ? (
          <ChipSelect label="Account" value={value.accountId} onChange={(id) => onChange({ ...value, accountId: id })} options={accounts.map((a) => ({ value: a.id, label: a.name }))} allowNone wrap />
        ) : null}
      </View>
    </Sheet>
  );
}

/**
 * Every category, searchable, as tiles: what the "All" chip opens. Picking one files the entry and
 * closes it. Hiding unused categories (in Categories) is the real fix for a long list, so it's linked.
 */
function CategorySheet({ visible, title, categories, selected, onPick, onClose }: { visible: boolean; title: string; categories: Category[]; selected: string | null; onPick: (id: string) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const order = useStore((s) => s.settings.categoryOrder);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? categories.filter((c) => c.name.toLowerCase().includes(q)) : categories;
  const close = () => {
    setQuery('');
    onClose();
  };
  const editCategories = () => {
    close();
    router.back();
    setTimeout(() => router.push('/categories'), 10);
  };
  return (
    <Sheet visible={visible} onClose={close} title={title}>
      <TextField value={query} onChangeText={setQuery} placeholder={`Search ${categories.length} categories`} icon="search" autoCapitalize="none" />
      <Txt variant="small" tone="faint" style={{ marginTop: -space(0.5) }}>
        {order === 'manual' ? 'In the order you set in Categories.' : 'Most used first.'} Hide the ones you never use in Categories.
      </Txt>
      {shown.length ? (
        <TileGrid columns={4}>
          {(w) =>
            shown.map((c) => (
              <Tile
                key={c.id}
                width={w}
                icon={c.icon as IconName}
                label={c.name}
                selected={c.id === selected}
                onPress={() => {
                  setQuery('');
                  onPick(c.id);
                }}
              />
            ))
          }
        </TileGrid>
      ) : (
        <Txt tone="muted" style={{ textAlign: 'center', paddingVertical: space(3) }}>
          {`No category called “${query.trim()}”. You can add it in Categories.`}
        </Txt>
      )}
      <Pressable onPress={editCategories} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Txt style={{ color: colors.primary, fontSize: 15, fontWeight: fonts.semibold }}>Edit categories</Txt>
        <Ionicons name="chevron-forward" size={14} color={colors.primary} />
      </Pressable>
    </Sheet>
  );
}

/** The last chip when not every category fits: opens them all, with search. */
function AllChip({ count, onPress }: { count: number; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`All ${count} categories`}
      accessibilityHint="Search or pick from every category"
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => ({ height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.primarySoft, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.75 : 1 })}
    >
      <Ionicons name="apps-outline" size={14} color={colors.primaryOnSoft} />
      <Txt numberOfLines={1} style={{ fontSize: 14, fontWeight: fonts.semibold, color: colors.primaryOnSoft }}>
        All {count}
      </Txt>
    </Pressable>
  );
}

/** A category (or destination) pill: filled blue with a tick when picked, frosted otherwise. */
function CatChip({ label, on, onPress, idle, hairline, dashed }: { label: string; on: boolean; onPress: () => void; idle: string; hairline: string; dashed?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => ({ height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderStyle: dashed ? 'dashed' : 'solid', borderColor: on ? colors.primary : hairline, backgroundColor: on ? colors.primary : idle, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.75 : 1 })}
    >
      {on ? <Ionicons name="checkmark" size={14} color={colors.primaryText} /> : null}
      <Txt numberOfLines={1} style={{ fontSize: 14, fontWeight: fonts.medium, color: on ? colors.primaryText : colors.text }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** A loan to pay: its name, EMI and when it's next due, outlined in blue when picked. */
function LoanChip({ loan, due, today, on, onPress, idle, hairline }: { loan: Loan; due: YMD | null; today: YMD; on: boolean; onPress: () => void; idle: string; hairline: string }) {
  const { colors } = useTheme();
  const when = !due ? null : due < today ? 'overdue' : due === today ? 'due today' : `due ${new Date(`${due}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${loan.name}, EMI ${formatINR(loan.emi, { decimals: 'auto' })}${when ? `, ${when}` : ''}`}
      style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 14, borderWidth: on ? 1.5 : 1, borderColor: on ? colors.primary : hairline, backgroundColor: idle, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.75 : 1 })}
    >
      {on ? <Ionicons name="checkmark-circle" size={16} color={colors.primary} /> : null}
      <View>
        <Txt numberOfLines={1} style={{ fontSize: 14, fontWeight: fonts.semibold }}>
          {loan.name}
        </Txt>
        <Txt numberOfLines={1} style={{ fontSize: 12, color: when === 'overdue' ? colors.expenseText : colors.textMuted }}>
          {formatINR(loan.emi, { decimals: 'auto' })}
          {when ? ` · ${when}` : ''}
        </Txt>
      </View>
    </Pressable>
  );
}
