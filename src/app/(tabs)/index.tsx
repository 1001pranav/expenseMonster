import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { budgetLimit, committedDues, cycleUsage, safeToSpend } from '@/domain/budget';
import { cycleLabel } from '@/domain/cycle';
import { splitCaptures } from '@/domain/captures';
import { addDays, diffDays, parts, type YMD } from '@/domain/dates';
import { activeTrip, groupSummary, tripProgress } from '@/domain/groups';
import { comparableChange, dayTotals, rangeTotals } from '@/domain/transactions';
import type { Transaction } from '@/domain/types';
import { saveSettings } from '@/db/repo';
import { useStore } from '@/db/store';
import { useCategoryMap, useConfirmed, useCycle, useDues, useMembers, usePayday, usePending, useSelfId, useTable, useToday } from '@/data/hooks';
import { Ionicons } from '@expo/vector-icons';
import { Card, IconButton, IconCircle, List, Money, ProgressBar, Row, Txt, useMoneyText, type IconName } from '@/ui/components/core';
import { formatINR, spokenINR } from '@/domain/money';
import { smsCaptureAvailable } from '@/services/smsInbox';
import { HomeGraphs } from '@/ui/components/HomeGraphs';
import { DueRow, TxnRow, openPay } from '@/ui/components/rows';
import { GlassButton, HeroCard, HeroScreen, ON_HERO, ON_HERO_MUTED } from '@/ui/components/Screen';
import { useSmsRefresh } from '@/ui/hooks/useSmsRefresh';
import { fonts, radius, space, useTheme, type Colors } from '@/ui/theme';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function Home() {
  const { colors } = useTheme();
  const money = useMoneyText();
  const today = useToday();
  const confirmed = useConfirmed();
  const all = useTable('transactions');
  const cats = useCategoryMap();
  const cards = useTable('cards');
  const budgets = useTable('budgets');
  const loans = useTable('loans');
  const billers = useTable('billers');
  const policies = useTable('policies');
  const groups = useTable('groups');
  const members = useMembers();
  const selfId = useSelfId();
  const pending = usePending();
  const cycle = useCycle();
  const payday = usePayday();
  // Pull down to check bank SMS now (only once SMS reading is set up).
  const sms = useSmsRefresh();
  // Far enough to reach the period's end (for safe-to-spend); the list shows the next 15 days.
  const dues = useDues(31);
  const settings = useStore((s) => s.settings);
  const household = useStore((s) => s.identity.householdName);

  const me = members.find((m) => m.id === selfId);
  // The budget period: the calendar month, or payday to payday (Settings › Budget period).
  const monthName = MONTH_NAMES[parts(`${cycle.key}-01`).m - 1];
  const calendar = parts(cycle.start).d === 1;
  const periodName = calendar ? monthName : cycleLabel(cycle);
  // The month before, for "than by this day in November"; a payday period says "last period" instead.
  const prevMonth = calendar ? MONTH_NAMES[parts(addDays(cycle.start, -1)).m - 1] : null;
  const totals = useMemo(() => rangeTotals(confirmed, cycle.start, cycle.end), [confirmed, cycle]);
  const todays = useMemo(() => dayTotals(confirmed, today), [confirmed, today]);
  const budgetTotal = useMemo(() => budgetLimit(cycleUsage(budgets, confirmed, cycle)), [budgets, confirmed, cycle]);
  const recent = useMemo(() => all.filter((t) => t.status !== 'rejected').slice(0, 3), [all]);
  const week = useMemo(() => weekSoFar(confirmed, today), [confirmed, today]);
  // A trip on today that collects this phone's entries: they go in it, so say so where they're made from.
  // A phone whose member isn't in the trip shows nothing: what's logged there stays out of it.
  const trip = useMemo(() => activeTrip(groups, today, selfId), [groups, today, selfId]);
  const tripSpent = useMemo(() => (trip ? groupSummary(trip, all).spent : 0), [trip, all]);
  const reviewCount = pending.transactions.length + pending.bills.length;
  const fromSms = useMemo(() => pending.transactions.filter((t) => t.source === 'sms'), [pending.transactions]);
  const smsReady = useMemo(() => splitCaptures(fromSms).ready.length, [fromSms]);
  // Offered once, until the user imports or closes it: Android asks for SMS access only after they tap Allow.
  const offerSms = smsCaptureAvailable && !settings.smsImportedTo && !settings.smsOfferDismissed;

  const horizon = addDays(today, 15);
  const outgoing = dues.filter((x) => !x.incoming);
  // Overdue first, then by date; at most four rows on Home.
  const upcoming = dues.filter((x) => x.state === 'overdue' || x.date <= horizon);
  const shown = [...upcoming.filter((x) => x.state === 'overdue' && !x.incoming), ...upcoming.filter((x) => x.state !== 'overdue')].slice(0, 4);
  const dueTotal = outgoing.filter((x) => x.state === 'overdue' || x.date <= horizon).reduce((a, x) => a + (x.amount ?? 0), 0);
  const lateCount = outgoing.filter((x) => x.state === 'overdue').length;

  const daysLeft = diffDays(cycle.end, today) + 1;
  const safe = budgetTotal
    ? safeToSpend({ budget: budgetTotal, spentBeforeToday: totals.expense - todays.expense, spentToday: todays.expense, committed: committedDues(dues, cycle.end), daysLeft })
    : null;

  const setup = [
    { label: 'Record your first expense', done: all.length > 0, href: '/quick-add' },
    { label: 'Set a monthly budget', done: budgets.length > 0, href: '/dues?view=budgets' },
    { label: 'Add a card, EMI, bill or policy', done: cards.length + loans.length + billers.length + policies.length > 0, href: '/add' },
  ] as const;
  const setupDone = setup.filter((s) => s.done).length;
  const nextStep = setup.find((s) => !s.done);
  const showSetup = !settings.setupDismissed && nextStep;

  const initial = (me?.name ?? household).trim().charAt(0).toUpperCase() || '?';
  const payments = todays.payments ? (todays.payments === 1 ? '1 payment' : `${todays.payments} payments`) : 'Nothing spent yet';

  const committed = committedDues(dues, cycle.end);
  const leftToSpend = budgetTotal ? Math.max(0, budgetTotal - totals.expense - committed) : 0;
  const moreDues = upcoming.length - shown.length;
  const { y: ty, m: tm, d: td } = parts(today);
  const dateLine = `${WEEKDAYS[new Date(ty, tm - 1, td).getDay()]}, ${td} ${MONTH_NAMES[tm - 1]}`;
  const heroAmount = safe ? Math.abs(safe.left) : Math.max(0, todays.expense);

  return (
    <HeroScreen
      title="Today"
      subtitle={dateLine}
      onRefresh={sms.onRefresh}
      refreshing={sms.refreshing}
      left={<GlassButton text={initial} label={`You and ${household}`} onPress={() => router.push('/hub')} />}
      right={<GlassButton icon={settings.hideAmounts ? 'eye-off-outline' : 'eye-outline'} label={settings.hideAmounts ? 'Show amounts' : 'Hide amounts'} onPress={() => saveSettings({ hideAmounts: !settings.hideAmounts })} />}
      hero={
        // The one answer Home exists for: am I okay today? Everything else is below it.
        <HeroCard onPress={() => router.push({ pathname: '/activity', params: { day: today } })} label={safe ? 'Safe to spend today, see today’s entries' : 'Spent today, see today’s entries'}>
          <Txt style={{ color: ON_HERO_MUTED, fontSize: 15, lineHeight: 20, fontWeight: fonts.medium }}>{safe ? (safe.left < 0 ? 'Over today’s budget by' : 'Safe to spend today') : 'Spent today'}</Txt>
          <HeroFigure value={heroAmount} hidden={settings.hideAmounts} />
          {safe ? (
            <>
              <View style={{ marginTop: 10 }}>
                <ProgressBar value={safe.allowance ? todays.expense / safe.allowance : 1} height={6} trackColor="rgba(255,255,255,0.22)" color={safe.state === 'over' ? '#FF9B8F' : safe.state === 'close' ? '#FFD58C' : '#FFFFFF'} />
              </View>
              <StatusLine safe={safe} spent={todays.expense} payments={payments} money={money} monthName={monthName} />
            </>
          ) : (
            <Txt variant="small" style={{ color: ON_HERO_MUTED }}>
              {payments} · set a monthly budget to see what’s safe to spend
            </Txt>
          )}
        </HeroCard>
      }
    >
      <Card style={{ gap: 14 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Txt variant="h3" style={{ fontSize: 17 }} numberOfLines={1}>
            {periodName}
          </Txt>
          <Txt variant="small" tone="faint" style={{ fontSize: 13 }}>
            {daysLeft === 1 ? 'Last day' : `${daysLeft} days left`}
          </Txt>
        </Row>
        {budgetTotal ? (
          <>
            <MonthBar budget={budgetTotal} spent={totals.expense} due={committed} colors={colors} />
            <Row gap={1.5} style={{ alignItems: 'flex-start' }}>
              <MonthStat label="Spent" dot={totals.expense > budgetTotal ? colors.expense : colors.primary} value={totals.expense} />
              <MonthStat label="Still due" dot={colors.primary} faded value={committed} />
              <MonthStat label="Left to spend" dot={colors.chartTrack} outline value={leftToSpend} />
            </Row>
            <Txt variant="small" tone="faint" style={{ fontSize: 13 }}>
              Budget {money(budgetTotal, { decimals: 'never' })}
              {totals.income ? ` · ${money(totals.income, { decimals: 'never' })} came in` : ''}
              {week.change !== null && Math.abs(week.change) >= 0.01 ? ` · this week ${Math.min(999, Math.abs(Math.round(week.change * 100)))}% ${week.change > 0 ? 'more' : 'less'} than last` : ''}
            </Txt>
          </>
        ) : (
          <>
            <Row gap={1.5}>
              <MonthStat label="Spent" dot={colors.primary} value={totals.expense} />
              <MonthStat label="Still due" dot={colors.primary} faded value={committed} />
              <MonthStat label="Came in" dot={colors.income} value={totals.income} />
            </Row>
            <Pressable onPress={() => router.push({ pathname: '/dues', params: { view: 'budgets' } })} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
              <Txt variant="small" tone="primary" style={{ fontWeight: fonts.semibold }}>
                Set a monthly budget to see what’s safe to spend
              </Txt>
            </Pressable>
          </>
        )}
      </Card>

      <SectionHead title="Next 15 days" right={dueTotal ? money(dueTotal, { decimals: 'never' }) : undefined} />
      {shown.length ? (
        <List>
          {shown.map((x) => (
            <DueRow key={x.key} d={x} today={today} onPay={() => openPay(x)} />
          ))}
          <FooterLink label={moreDues > 0 ? `See all dues · ${moreDues} more` : lateCount ? `See all dues · ${lateCount} late` : 'See all dues'} onPress={() => router.push('/dues')} />
        </List>
      ) : (
        <Card>
          <Row gap={1.5}>
            <IconCircle name="checkmark-done" state="good" size={36} />
            <Txt tone="muted" style={{ flex: 1 }}>
              Nothing due in the next 15 days.
            </Txt>
          </Row>
        </Card>
      )}

      {trip ? (
        <Banner
          icon={trip.icon as IconName}
          title={`${trip.name} · ${tripProgress(trip, today)}`}
          subtitle={`${money(tripSpent, { decimals: 'never' })} spent · what you log now goes in it`}
          action="Open"
          onPress={() => router.push(`/groups/${trip.id}`)}
        />
      ) : null}
      {reviewCount ? (
        <Banner
          icon={fromSms.length === reviewCount ? 'chatbubble-ellipses-outline' : 'scan-outline'}
          title={reviewCount === 1 ? '1 capture to check' : `${reviewCount} captures to check`}
          subtitle={smsReady ? `${smsReady} read clearly, ready to approve` : 'Nothing is booked until you approve'}
          action="Review"
          onPress={() => router.push('/review')}
        />
      ) : null}
      {offerSms ? (
        <Banner icon="chatbubble-ellipses-outline" title="Record bank payments from SMS" subtitle="Reads bank messages on this phone, only if you allow it" action="Turn on" onPress={() => router.push('/settings/sms')} onClose={() => saveSettings({ smsOfferDismissed: true })} />
      ) : null}
      {showSetup ? (
        <Banner icon="checkmark-done-outline" title={`Getting started, ${setupDone} of ${setup.length} done`} subtitle={`Next: ${nextStep.label.toLowerCase()}`} action="Go" onPress={() => router.push(nextStep.href as never)} onClose={() => saveSettings({ setupDismissed: true })} />
      ) : null}

      <HomeGraphs
        txns={confirmed}
        cycle={cycle}
        today={today}
        payday={payday}
        cats={cats}
        budgets={budgets}
        members={members}
        selfId={selfId}
        budget={budgetTotal || null}
        periodName={periodName}
        month={calendar ? monthName : null}
        prevMonth={prevMonth}
      />

      <SectionHead title="Recent" action="All activity" onAction={() => router.push('/activity')} />
      {recent.length ? (
        <List>
          {recent.map((t) => (
            <TxnRow key={t.id} t={t} cat={cats.get(t.categoryId ?? '')} card={cards.find((c) => c.id === t.cardId)} />
          ))}
        </List>
      ) : (
        <Card>
          <Txt tone="muted">Nothing logged yet. Tap + to add your first expense, or share a payment screenshot to this app.</Txt>
        </Card>
      )}
    </HeroScreen>
  );
}

/** The hero number: a smaller ₹ then the amount at 64 pt, shrinking to fit a narrow phone. */
function HeroFigure({ value, hidden }: { value: number; hidden: boolean }) {
  const text = hidden ? '••••' : formatINR(value, { decimals: 'never' }).replace('₹', '');
  return (
    <Row gap={0.5} style={{ alignItems: 'baseline' }}>
      <Txt style={{ color: ON_HERO_MUTED, fontSize: 28, lineHeight: 34, fontWeight: fonts.medium }}>₹</Txt>
      <Txt accessibilityLabel={hidden ? 'Amount hidden' : spokenINR(value)} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, color: ON_HERO, fontSize: 64, lineHeight: 70, fontWeight: fonts.semibold, letterSpacing: -1.2, fontVariant: ['tabular-nums'] }}>
        {text}
      </Txt>
    </Row>
  );
}

/** Spent, still due and what's left, as one bar split three ways. */
function MonthBar({ budget, spent, due, colors }: { budget: number; spent: number; due: number; colors: Colors }) {
  const total = Math.max(budget, spent + due);
  const a = total ? spent / total : 0;
  const b = total ? due / total : 0;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 2, height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.chartTrack }}>
      {a > 0 ? <View style={{ flex: a, backgroundColor: spent > budget ? colors.expense : colors.primary }} /> : null}
      {b > 0 ? <View style={{ flex: b, backgroundColor: colors.primary, opacity: 0.55 }} /> : null}
      {1 - a - b > 0 ? <View style={{ flex: 1 - a - b }} /> : null}
    </View>
  );
}

function MonthStat({ label, value, dot, faded, outline }: { label: string; value: number; dot: string; faded?: boolean; outline?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
      <Row gap={0.75}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot, opacity: faded ? 0.55 : 1, borderWidth: outline ? 1 : 0, borderColor: colors.borderStrong }} />
        <Txt variant="small" tone="muted" numberOfLines={1} style={{ fontSize: 13, lineHeight: 16, flexShrink: 1 }}>
          {label}
        </Txt>
      </Row>
      <Money value={value} variant="h2" decimals="never" fit="tight" />
    </View>
  );
}

/** What today's figure means and what happens next, on the hero: words plus an icon, never colour alone. */
function StatusLine({ safe, spent, payments, money, monthName }: { safe: ReturnType<typeof safeToSpend>; spent: number; payments: string; money: ReturnType<typeof useMoneyText>; monthName: string }) {
  const opts = { decimals: 'never' } as const;
  const style = { color: ON_HERO_MUTED, fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums' as const] };
  if (safe.state === 'over') {
    const text =
      safe.allowance === 0 ? `Your ${monthName} budget is used up` : `${money(spent, opts)} of ${money(safe.allowance, opts)} spent${safe.tomorrow !== null ? ` · tomorrow’s ${money(safe.tomorrow, opts)}` : ''}`;
    return (
      <Row gap={0.75}>
        <Ionicons name="alert-circle" size={15} color="#FFB4AB" />
        <Txt style={[style, { flex: 1, color: '#FFFFFF', fontWeight: fonts.medium }]}>{text}</Txt>
      </Row>
    );
  }
  return (
    <Row gap={1.5} style={{ justifyContent: 'space-between' }}>
      <Row gap={0.5} style={{ flexShrink: 1 }}>
        {safe.state === 'close' ? <Ionicons name="contrast-outline" size={14} color="#FFD58C" /> : null}
        <Txt style={style} numberOfLines={1}>
          {spent ? `${money(spent, opts)} spent today` : payments}
        </Txt>
      </Row>
      <Txt style={style} numberOfLines={1}>
        Allowance {money(safe.allowance, opts)}
      </Txt>
    </Row>
  );
}

/** Expense spent Monday→today, and the change against the same weekdays last week. */
function weekSoFar(txns: Transaction[], today: YMD) {
  const { y, m, d } = parts(today);
  const sinceMonday = (new Date(y, m - 1, d).getDay() + 6) % 7;
  let spent = 0;
  let before = 0;
  for (let i = 0; i <= sinceMonday; i++) {
    const day = addDays(today, -i);
    spent += dayTotals(txns, day).expense;
    before += dayTotals(txns, addDays(day, -7)).expense;
  }
  return { spent, change: comparableChange(spent, before) };
}

function SectionHead({ title, right, action, onAction }: { title: string; right?: string; action?: string; onAction?: () => void }) {
  const { colors } = useTheme();
  return (
    <Row style={{ paddingHorizontal: 4, paddingTop: 4, minHeight: 44, justifyContent: 'space-between' }}>
      <Txt variant="section" accessibilityRole="header">
        {title}
      </Txt>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Txt style={{ color: colors.primary, fontSize: 15, fontWeight: fonts.semibold }}>{action}</Txt>
          <Ionicons name="chevron-forward" size={14} color={colors.primary} />
        </Pressable>
      ) : right ? (
        <Txt tone="muted" style={{ fontSize: 15, fontWeight: fonts.semibold, fontVariant: ['tabular-nums'] }}>
          {right}
        </Txt>
      ) : null}
    </Row>
  );
}

function FooterLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ height: 48, paddingHorizontal: space(2), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: pressed ? colors.surfaceAlt : 'transparent' })}>
      <Txt style={{ color: colors.primary, fontSize: 15, fontWeight: fonts.semibold }}>{label}</Txt>
      <Ionicons name="chevron-forward" size={14} color={colors.primary} />
    </Pressable>
  );
}

/** Something waiting on the user (captures, an offer, setup): a soft-blue card with one action. */
function Banner({ icon, title, subtitle, action, onPress, onClose }: { icon: IconName; title: string; subtitle?: string; action: string; onPress: () => void; onClose?: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(1.5), paddingVertical: 14, paddingLeft: space(2), paddingRight: onClose ? 4 : space(2), borderRadius: radius.lg, backgroundColor: colors.primarySoft, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt variant="bodyStrong" numberOfLines={2}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt variant="small" style={{ color: colors.primaryOnSoft, fontSize: 13, lineHeight: 18 }} numberOfLines={2}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      <View style={{ height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.primary, justifyContent: 'center' }}>
        <Txt variant="small" style={{ color: colors.primaryText, fontWeight: fonts.semibold }}>
          {action}
        </Txt>
      </View>
      {onClose ? <IconButton name="close" label="Hide" size={18} onPress={onClose} /> : null}
    </Pressable>
  );
}
