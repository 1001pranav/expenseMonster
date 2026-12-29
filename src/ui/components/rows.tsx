import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { diffDays, formatDay, isoToYMD, relativeDay, type YMD } from '@/domain/dates';
import type { DueItem } from '@/domain/dues';
import { isInvestment, isInvestmentSale } from '@/domain/investments';
import { isFamilyTransfer } from '@/domain/settle';
import { flagsOf } from '@/domain/transactions';
import type { Category, CreditCard, Transaction } from '@/domain/types';
import { useToday } from '@/data/hooks';
import { useStore } from '@/db/store';
import { fonts, radius, space, useTheme, type GradientName } from '../theme';
import { GradientTile } from './Aurora';
import { Card, IconCircle, ListRow, Money, Pill, Row, Txt, type IconName } from './core';

const METHOD_LABEL: Record<Transaction['method'], string> = { upi: 'UPI', bank: 'Bank', cash: 'Cash', card: 'Card', wallet: 'Wallet' };

export function txnTitle(t: Transaction, cat?: Category, nameOf?: (memberId: string | null) => string) {
  if (t.type === 'transfer' && t.linkType === 'card') return 'Card bill payment';
  if (isInvestment(t)) return `${isInvestmentSale(t) ? 'Sold' : 'Invested'}${t.payee ? `: ${t.payee}` : ''}`;
  if (isFamilyTransfer(t) && nameOf && t.memberId && t.toMemberId) return `${nameOf(t.memberId)} → ${nameOf(t.toMemberId)}`;
  if (t.type === 'settlement') return 'Settlement';
  return t.payee || cat?.name || (t.type === 'income' ? 'Income' : 'Expense');
}

/** `selected`, while picking entries (Select): a check circle in place of the icon, and a tap picks instead of opening. */
export function TxnRow({ t, cat, card, onPress, selected }: { t: Transaction; cat?: Category; card?: CreditCard; onPress?: () => void; selected?: boolean }) {
  const { colors } = useTheme();
  const today = useToday();
  const members = useStore((s) => s.tables.members);
  const selfId = useStore((s) => s.identity.selfMemberId);
  const nameOf = (id: string | null) => (id === selfId ? 'You' : (members.find((m) => m.id === id)?.name ?? 'Someone'));
  const sign = t.type === 'expense' ? -1 : t.type === 'income' ? 1 : 0;
  const icon: IconName = isInvestment(t) ? 'trending-up' : isFamilyTransfer(t) ? 'people' : t.type === 'transfer' ? 'swap-horizontal' : ((cat?.icon as IconName) ?? (t.type === 'income' ? 'arrow-down' : 'arrow-up'));
  // Categories are told apart by icon and label, not colour (one accent in the whole app).
  const color = t.type === 'income' ? colors.incomeText : colors.textMuted;
  const meta = [t.type === 'settlement' ? 'Settlement' : null, cat && t.payee ? cat.name : null, t.method === 'card' && card ? card.name : METHOD_LABEL[t.method]].filter(Boolean).join(' · ');
  const flags = flagsOf(t);
  return (
    <ListRow
      onPress={onPress ?? (() => router.push(`/txn/${t.id}`))}
      checked={selected}
      leading={
        selected === undefined ? undefined : (
          <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: selected ? 0 : 2, borderColor: colors.textFaint, backgroundColor: selected ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {selected ? <Ionicons name="checkmark" size={17} color={colors.primaryText} /> : null}
            </View>
          </View>
        )
      }
      icon={icon}
      iconColor={color}
      iconHue={t.type === 'income' ? colors.income : t.type === 'expense' ? cat?.color : undefined}
      title={txnTitle(t, cat, nameOf)}
      subtitle={
        <Row gap={0.75}>
          <Txt variant="small" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {meta}
          </Txt>
          {t.status === 'pending' ? <Pill label="Review" tone="warn" /> : null}
          {flags.includes('refund') ? <Pill label="Refund" tone="info" /> : null}
          {flags.includes('auto-saved') && diffDays(today, isoToYMD(t.updatedAt)) < 7 ? <Pill label="Auto" tone="muted" /> : null}
          {t.scope === 'personal' ? <Ionicons name="lock-closed" size={11} color={colors.textFaint} /> : null}
        </Row>
      }
      // Spending is the default, so it carries no minus sign; money in is marked with + and green.
      right={<Money value={t.amount} tone={sign > 0 ? 'income' : sign === 0 ? 'muted' : 'default'} signed={sign > 0} style={{ fontSize: 15 }} />}
    />
  );
}

export const stateTone = (d: DueItem) => (d.state === 'overdue' ? 'expense' : d.state === 'due' ? 'warn' : 'muted');

const DUE_GRADIENT: Record<DueItem['kind'], GradientName> = {
  emi: 'violet',
  lent: 'mint',
  card: 'rose',
  bill: 'marigold',
  enter_bill: 'marigold',
  prepaid: 'ocean',
  lpg: 'sunset',
  policy: 'mint',
  income: 'mint',
  autopay_check: 'ink',
  oneoff: 'ocean',
};

export function DueCard({ d, today, onPay }: { d: DueItem; today: YMD; onPay: () => void }) {
  const { colors } = useTheme();
  const urgent = d.state === 'overdue' || d.state === 'due';
  return (
    <Card style={{ width: 200, gap: space(1), borderWidth: d.state === 'overdue' ? 1.5 : 0, borderColor: colors.expense }} onPress={() => router.push(d.href as never)}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <GradientTile icon={d.icon as IconName} gradient={DUE_GRADIENT[d.kind] ?? 'brand'} size={40} iconSize={19} />
        <Pill label={d.state === 'overdue' ? 'Overdue' : relativeDay(d.date, today)} tone={stateTone(d)} />
      </Row>
      <View>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {d.title}
        </Txt>
        <Txt variant="small" tone="muted" numberOfLines={1}>
          {formatDay(d.date)} · {d.subtitle}
        </Txt>
      </View>
      {d.amount ? <Money value={d.amount} variant="h2" tone={d.incoming ? 'income' : 'default'} /> : <Txt tone="muted">Enter amount</Txt>}
      <Pressable
        onPress={onPay}
        accessibilityRole="button"
        accessibilityLabel={d.incoming ? `Mark ${d.title} received` : `Pay ${d.title}`}
        style={({ pressed }) => ({
          height: 38,
          borderRadius: radius.pill,
          overflow: 'hidden',
          backgroundColor: urgent ? colors.primary : colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Txt variant="small" style={{ color: urgent ? '#FFFFFF' : colors.primary, fontWeight: fonts.semibold }}>
          {d.kind === 'enter_bill' ? 'Enter bill' : d.incoming ? 'Mark received' : 'Pay now'}
        </Txt>
      </Pressable>
    </Card>
  );
}

/** A tile colour per kind of due, so a row reads at a glance; overdue turns it red whatever it is. */
const DUE_HUE: Partial<Record<DueItem['kind'], string>> = {
  emi: '#6D4FD1',
  bill: '#D18A00',
  enter_bill: '#D18A00',
  prepaid: '#1696A3',
  lpg: '#D9661F',
  policy: '#1F9A5F',
  lent: '#1F9A5F',
  income: '#1F9A5F',
  oneoff: '#1696A3',
};

export function DueRow({ d, today, onPay }: { d: DueItem; today: YMD; onPay: () => void }) {
  const { colors } = useTheme();
  const late = d.state === 'overdue';
  const lateBy = late ? -diffDays(d.date, today) : 0;
  const when = late ? (lateBy <= 1 ? 'Overdue since yesterday' : `Overdue by ${lateBy} days`) : `${d.subtitle ? `${d.subtitle} · ` : ''}${relativeDay(d.date, today)}, ${formatDay(d.date)}`;
  const action = d.kind === 'enter_bill' ? 'Enter' : d.incoming ? 'Received' : 'Pay';
  // Late or due this week: a filled button; later: a soft one.
  const strong = late || d.state === 'due';
  return (
    <ListRow
      onPress={() => router.push(d.href as never)}
      leading={<IconCircle name={d.icon as IconName} state={late ? 'expense' : undefined} hue={DUE_HUE[d.kind]} size={36} />}
      title={d.title}
      subtitle={
        <Row gap={0.5}>
          {late ? <Ionicons name="alert-circle" size={13} color={colors.expenseText} /> : null}
          <Txt variant="small" tone={late ? 'expense' : d.state === 'due' ? 'warn' : 'faint'} numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: late ? fonts.semibold : fonts.regular }}>
            {when}
          </Txt>
        </Row>
      }
      right={
        <Row gap={1.5}>
          {d.amount ? <Money value={d.amount} tone={d.incoming ? 'income' : 'default'} signed={d.incoming} style={{ fontSize: 15 }} /> : null}
          <Pressable
            onPress={onPay}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`${action} ${d.title}`}
            style={({ pressed }) => ({ height: 32, minWidth: 54, paddingHorizontal: 12, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: strong ? colors.primary : colors.primarySoft, opacity: pressed ? 0.7 : 1 })}
          >
            <Txt variant="small" style={{ color: strong ? colors.primaryText : colors.primaryOnSoft, fontWeight: fonts.semibold }}>
              {action}
            </Txt>
          </Pressable>
        </Row>
      }
    />
  );
}

/** Open the right "pay" flow for a due item. */
export function openPay(d: DueItem) {
  if (d.kind === 'enter_bill') router.push(d.href as never);
  else router.push({ pathname: '/pay', params: { due: d.key } });
}
