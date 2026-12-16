import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { cycleUsage } from '@/domain/budget';
import type { Cycle } from '@/domain/cycle';
import { shortMonth, type YMD } from '@/domain/dates';
import type { HomeGraph } from '@/domain/homeGraphs';
import type { Paise } from '@/domain/money';
import {
  budgetCaption,
  categoryCaption,
  categorySpend,
  closestBudgets,
  familyCaption,
  keptCaption,
  memberSpend,
  monthCaption,
  monthPace,
  periodSeries,
  weekByDay,
  weekCaption,
  weekSpan,
  type Caption,
} from '@/domain/spendViews';
import type { Budget, Category, Member, Transaction } from '@/domain/types';
import { useStore } from '@/db/store';
import { fonts, space, useTheme } from '../theme';
import { Button, Card, Money, Row, Txt, useMoneyText } from './core';
import { InOutBars, PaceChart, WeekBars } from './homeCharts';

/**
 * "Your graphs" on Home: the graphs picked in Settings › Graphs on Home, in that order, each on its
 * own card with the figure it adds up to and a line saying how that compares. Edit opens the same
 * editor. Only the graphs picked are worked out.
 */

export interface GraphData {
  /** Confirmed entries. */
  txns: Transaction[];
  cycle: Cycle;
  today: YMD;
  payday: number;
  cats: Map<string, Category>;
  budgets: Budget[];
  members: Member[];
  selfId: string;
  /** The period's whole budget (the month card's); null without one. */
  budget: Paise | null;
  /** "December", or "25 Nov – 24 Dec" for a payday period. */
  periodName: string;
  /** "December" and "November" for calendar months; null for a payday period. */
  month: string | null;
  prevMonth: string | null;
}

const EDITOR_PATH = '/settings/home-graphs';

/** Who-spent-what needs someone besides you to compare with. */
export const familyReady = (members: readonly Member[]) => members.length > 1;

export function HomeGraphs(props: GraphData) {
  const { colors } = useTheme();
  const picked = useStore((s) => s.settings.homeGraphs);
  const shown = picked.filter((g) => g !== 'family' || familyReady(props.members));
  return (
    <>
      <Row style={{ paddingLeft: 4, paddingTop: 4, minHeight: 44, justifyContent: 'space-between' }}>
        <Txt variant="section" accessibilityRole="header">
          Your graphs
        </Txt>
        <Pressable
          onPress={() => router.push(EDITOR_PATH)}
          accessibilityRole="button"
          accessibilityLabel="Edit the graphs on Home"
          hitSlop={10}
          style={({ pressed }) => ({ minHeight: 44, paddingLeft: space(1.5), paddingRight: 4, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1 })}
        >
          <Ionicons name="options-outline" size={18} color={colors.primary} />
          <Txt style={{ color: colors.primary, fontSize: 15, fontWeight: fonts.semibold }}>Edit</Txt>
        </Pressable>
      </Row>
      {shown.length ? (
        shown.map((g) => <GraphCard key={g} graph={g} data={props} />)
      ) : (
        <Card style={{ gap: 4, alignItems: 'flex-start' }}>
          <Txt variant="bodyStrong">No graphs on Home</Txt>
          <Txt variant="small" tone="muted">
            Pick one to see where your money goes.
          </Txt>
          <Button title="Add a graph" variant="secondary" size="sm" onPress={() => router.push(EDITOR_PATH)} style={{ marginTop: space(1) }} />
        </Card>
      )}
    </>
  );
}

function GraphCard({ graph, data }: { graph: HomeGraph; data: GraphData }) {
  switch (graph) {
    case 'week':
      return <WeekGraph {...data} />;
    case 'categories':
      return <CategoriesGraph {...data} />;
    case 'month':
      return <MonthGraph {...data} />;
    case 'budgets':
      return <BudgetsGraph {...data} />;
    case 'months':
      return <MonthsGraph {...data} />;
    case 'family':
      return <FamilyGraph {...data} />;
  }
}

/** Whole rupees, or dots while amounts are hidden. */
function useWhole() {
  const money = useMoneyText();
  return (p: Paise) => money(p, { decimals: 'never' });
}

function Frame({
  title,
  context,
  caption,
  empty,
  emptyAction,
  children,
}: {
  title: string;
  context: string;
  /** The line under the title; null when there's nothing to draw yet, which shows `empty` instead. */
  caption: Caption | null;
  empty: string;
  /** A link under `empty` to where the missing thing is set up. */
  emptyAction?: { label: string; onPress: () => void };
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Card style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Txt variant="h3" accessibilityRole="header" style={{ fontSize: 17, flexShrink: 1 }} numberOfLines={1}>
          {title}
        </Txt>
        <Txt variant="small" tone="faint" style={{ fontSize: 13 }} numberOfLines={1}>
          {context}
        </Txt>
      </Row>
      <Txt variant="small" tone="muted">
        {caption ? (
          <>
            {caption.before}
            <Text style={{ fontWeight: fonts.semibold, color: colors.text }}>{caption.strong}</Text>
            {caption.rest}
          </>
        ) : (
          empty
        )}
      </Txt>
      {caption ? children : emptyAction ? <SeeAll label={emptyAction.label} onPress={emptyAction.onPress} /> : null}
    </Card>
  );
}

function SeeAll({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ alignSelf: 'flex-start', minHeight: 44, marginVertical: -8, flexDirection: 'row', alignItems: 'center', gap: 4, opacity: pressed ? 0.6 : 1 })}>
      <Txt style={{ color: colors.primary, fontSize: 14, fontWeight: fonts.semibold }}>{label}</Txt>
      <Ionicons name="chevron-forward" size={14} color={colors.primary} />
    </Pressable>
  );
}

const nothingYet = (month: string | null) => (month ? `Nothing spent in ${month} yet.` : 'Nothing spent this period yet.');

function WeekGraph({ txns, today }: GraphData) {
  const fmt = useWhole();
  const week = useMemo(() => weekByDay(txns, today), [txns, today]);
  const dayIndex = week.days.findIndex((d) => d.date === today);
  // Bars and ticks both empty would be a blank box; last week alone still shows what's usual.
  const blank = week.spent <= 0 && week.lastWeekTotal <= 0;
  return (
    <Frame title="This week" context={weekSpan(today)} caption={blank ? null : { strong: fmt(Math.max(0, week.spent)), rest: ` ${weekCaption(week, dayIndex, fmt)}` }} empty="Nothing spent this week yet.">
      <WeekBars days={week.days} today={today} />
    </Frame>
  );
}

/** One ranked row: a name with its figures, and a thin bar under it. */
function RankRow({ label, color, figure, side, share, barColor, onPress, a11y }: { label: string; color?: string; figure: ReactNode; side?: ReactNode; share: number; barColor: string; onPress?: () => void; a11y: string }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={a11y} style={({ pressed }) => ({ gap: 6, opacity: pressed ? 0.6 : 1 })}>
      <Row gap={1}>
        {color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /> : null}
        <Txt variant="small" style={{ flex: 1 }} numberOfLines={1}>
          {label}
        </Txt>
        {figure}
        {side}
      </Row>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.chartTrack, overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, height: 6, borderRadius: 3, backgroundColor: barColor }} />
      </View>
    </Pressable>
  );
}

function CategoriesGraph(d: GraphData) {
  const { colors } = useTheme();
  const fmt = useWhole();
  const hidden = useStore((s) => s.settings.hideAmounts);
  const { txns, cycle, today, payday, cats } = d;
  const rows = useMemo(() => categorySpend(txns, cycle, today, payday), [txns, cycle, today, payday]);
  const total = rows.reduce((a, r) => a + r.spent, 0);
  const name = (id: string) => cats.get(id)?.name ?? 'Uncategorised';
  const top = rows[0] ? { label: name(rows[0].categoryId), spent: rows[0].spent, before: rows[0].before } : undefined;
  return (
    <Frame title="Top categories" context={d.periodName} caption={categoryCaption(top, d.prevMonth, fmt)} empty={nothingYet(d.month)}>
      {rows.slice(0, 3).map((r) => {
        const share = total ? Math.round((r.spent / total) * 100) : 0;
        return (
          <RankRow
            key={r.categoryId}
            label={name(r.categoryId)}
            figure={<Money value={r.spent} variant="small" decimals="never" style={{ fontWeight: fonts.semibold }} />}
            side={
              <Txt variant="small" tone="faint" style={{ width: 40, textAlign: 'right', fontSize: 13, fontVariant: ['tabular-nums'] }}>
                {share}%
              </Txt>
            }
            share={rows[0].spent ? r.spent / rows[0].spent : 0}
            barColor={cats.get(r.categoryId)?.color ?? colors.textFaint}
            onPress={() => router.push({ pathname: '/activity', params: { category: r.categoryId } })}
            a11y={`${name(r.categoryId)}, ${hidden ? 'amount hidden' : fmt(r.spent)}, ${share} percent. See its entries`}
          />
        );
      })}
      <SeeAll label={rows.length > 3 ? `See all ${rows.length} categories` : 'See more in Insights'} onPress={() => router.navigate('/insights')} />
    </Frame>
  );
}

function MonthGraph({ txns, cycle, today, payday, budget, month, prevMonth, periodName }: GraphData) {
  const fmt = useWhole();
  const pace = useMemo(() => monthPace(txns, cycle, today, payday), [txns, cycle, today, payday]);
  // A flat line with nothing beside it says less than a sentence does.
  const blank = pace.spent <= 0 && !pace.before.length;
  return (
    <Frame
      title="Month so far"
      context={prevMonth ? `vs ${prevMonth}` : 'vs last period'}
      caption={blank ? null : { strong: fmt(Math.max(0, pace.spent)), rest: ` ${monthCaption(pace, today, prevMonth, fmt)}` }}
      empty={nothingYet(month)}
    >
      <PaceChart now={pace.now} before={pace.before} days={cycle.days} budget={budget} start={cycle.start} names={[month ?? periodName, prevMonth ?? 'Last period']} />
    </Frame>
  );
}

function BudgetsGraph(d: GraphData) {
  const { colors } = useTheme();
  const fmt = useWhole();
  const { txns, cycle, budgets, cats } = d;
  const rows = useMemo(() => closestBudgets(cycleUsage(budgets, txns, cycle)), [budgets, txns, cycle]);
  const name = (id: string) => cats.get(id)?.name ?? 'Uncategorised';
  const top = rows[0] ? { label: name(rows[0].categoryId), spent: rows[0].spent, limit: rows[0].limit } : undefined;
  const openBudgets = () => router.push({ pathname: '/dues', params: { view: 'budgets' } });
  return (
    <Frame title="Budgets" context={d.periodName} caption={budgetCaption(top, fmt)} empty="No budgets for categories yet. Set one to see what’s left in each." emptyAction={{ label: 'Set a budget', onPress: openBudgets }}>
      {rows.map((u) => {
        const over = u.spent > u.limit;
        const tint = u.level === 'over' ? colors.expense : u.level === 'warn' ? colors.warn : colors.primary;
        const left = over ? `${fmt(u.spent - u.limit)} over` : `${fmt(u.limit - u.spent)} left`;
        return (
          <RankRow
            key={u.categoryId}
            label={name(u.categoryId)}
            figure={
              <Txt variant="small" tone={u.level === 'over' ? 'expense' : u.level === 'warn' ? 'warn' : 'default'} style={{ fontWeight: fonts.semibold, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
                {left}
              </Txt>
            }
            side={
              <Txt variant="small" tone="faint" style={{ fontSize: 13, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
                of {fmt(u.limit)}
              </Txt>
            }
            share={u.ratio}
            barColor={tint}
            a11y={`${name(u.categoryId)}: ${left} of ${fmt(u.limit)}`}
          />
        );
      })}
      <SeeAll label="See all budgets" onPress={openBudgets} />
    </Frame>
  );
}

function MonthsGraph({ txns, cycle, payday, month }: GraphData) {
  const fmt = useWhole();
  const series = useMemo(() => periodSeries(txns, cycle, payday, 6), [txns, cycle, payday]);
  const caption = keptCaption(series, month !== null, fmt);
  return (
    <Frame title="Last 6 months" context={`${shortMonth(series[0].key)}–${shortMonth(series[series.length - 1].key)}`} caption={caption} empty="Nothing logged in the last 6 months yet.">
      <InOutBars periods={series.map((p, i) => ({ ...p, label: shortMonth(p.key), current: i === series.length - 1 }))} />
    </Frame>
  );
}

function FamilyGraph(d: GraphData) {
  const { colors } = useTheme();
  const fmt = useWhole();
  const hidden = useStore((s) => s.settings.hideAmounts);
  const { txns, cycle, members, selfId } = d;
  const rows = useMemo(() => memberSpend(txns, cycle), [txns, cycle]);
  const total = rows.reduce((a, r) => a + r.spent, 0);
  const byId = new Map(members.map((m) => [m.id, m]));
  const name = (id: string | null) => (id && id === selfId ? 'You' : id ? (byId.get(id)?.name ?? 'Someone') : 'Not set');
  const color = (id: string | null) => (id ? (byId.get(id)?.color ?? colors.borderStrong) : colors.borderStrong);
  return (
    <Frame title="Who spent what" context={d.periodName} caption={familyCaption(rows, name, fmt)} empty={nothingYet(d.month)}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 2, height: 10, borderRadius: 5, overflow: 'hidden' }}>
        {rows.map((r) => (
          <View key={r.memberId ?? 'none'} style={{ flex: r.spent, backgroundColor: color(r.memberId) }} />
        ))}
      </View>
      {rows.map((r) => {
        const share = total ? Math.round((r.spent / total) * 100) : 0;
        return (
          <View key={r.memberId ?? 'none'} accessible accessibilityLabel={`${name(r.memberId)}, ${hidden ? 'amount hidden' : fmt(r.spent)}, ${share} percent`} style={{ flexDirection: 'row', alignItems: 'center', gap: space(1) }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color(r.memberId) }} />
            <Txt variant="small" style={{ flex: 1 }} numberOfLines={1}>
              {name(r.memberId)}
            </Txt>
            <Money value={r.spent} variant="small" decimals="never" style={{ fontWeight: fonts.semibold }} />
            <Txt variant="small" tone="faint" style={{ width: 40, textAlign: 'right', fontSize: 13, fontVariant: ['tabular-nums'] }}>
              {share}%
            </Txt>
          </View>
        );
      })}
    </Frame>
  );
}

/** A 32 × 24 sketch of each graph, for the editor's list: drawn in one colour on a soft tile. */
export function GraphThumb({ graph }: { graph: HomeGraph }) {
  const { colors } = useTheme();
  const s = SKETCH[graph];
  return (
    <View style={{ width: 48, height: 40, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={32} height={24} viewBox="0 0 32 24">
        {s.faint ? <Path d={s.faint} fill={colors.primary} fillOpacity={0.28} /> : null}
        {s.mid ? <Path d={s.mid} fill={colors.primary} fillOpacity={0.6} /> : null}
        {s.solid ? <Path d={s.solid} fill={colors.primary} /> : null}
        {s.dash ? <Path d={s.dash} stroke={colors.primary} strokeOpacity={0.5} strokeWidth={1.6} strokeDasharray="2.5 2" strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
        {s.line ? <Path d={s.line} stroke={colors.primary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
      </Svg>
    </View>
  );
}

const SKETCH: Record<HomeGraph, { solid?: string; mid?: string; faint?: string; line?: string; dash?: string }> = {
  week: { solid: 'M2 22h3v-14h-3z M6.5 22h3v-8h-3z M11 22h3v-5h-3z', faint: 'M15.5 22h3v-12h-3z M20 22h3v-16h-3z M24.5 22h3v-20h-3z M29 22h3v-9h-3z' },
  categories: { solid: 'M2 3.5h22v3h-22z M2 10.5h15v3h-15z M2 17.5h9v3h-9z', faint: 'M24 3.5h6v3h-6z M17 10.5h13v3h-13z M11 17.5h19v3h-19z' },
  month: { faint: 'M2 22.5h28v1h-28z', line: 'M2 21 L6 19.5 L9 16 L13 13.5', dash: 'M2 20 L8 17 L14 13 L19 10 L24 7 L30 3.5' },
  budgets: { faint: 'M2 3h28v4h-28z M2 10h28v4h-28z M2 17h28v4h-28z', solid: 'M2 3h27v4h-27z M2 10h19v4h-19z M2 17h14v4h-14z' },
  months: {
    faint: 'M2 22h2.2v-17h-2.2z M7 22h2.2v-17h-2.2z M12 22h2.2v-18h-2.2z M17 22h2.2v-19h-2.2z M22 22h2.2v-19h-2.2z M27 22h2.2v-19h-2.2z',
    solid: 'M4.4 22h2.2v-10h-2.2z M9.4 22h2.2v-11h-2.2z M14.4 22h2.2v-9h-2.2z M19.4 22h2.2v-13h-2.2z M24.4 22h2.2v-11h-2.2z M29.4 22h2.2v-3h-2.2z',
  },
  family: { solid: 'M2 4h15v5h-15z M2 14h4v3h-4z', mid: 'M18.5 4h8v5h-8z M8 14.5h14v2h-14z', faint: 'M28 4h2v5h-2z M2 19.5h4v3h-4z M8 20h10v2h-10z' },
};
