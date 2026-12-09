import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Cycle } from '@/domain/cycle';
import { formatDay, type YMD } from '@/domain/dates';
import type { Paise } from '@/domain/money';
import { categoryCaption, categorySpend, monthCaption, monthPace, weekByDay, weekCaption } from '@/domain/spendViews';
import type { Category, Transaction } from '@/domain/types';
import { saveSettings } from '@/db/repo';
import { HOME_TABS, useStore, type HomeTab } from '@/db/store';
import { logFailure } from '@/services/diagnostics';
import { fonts, useTheme } from '../theme';
import { Bars, Donut, PaceChart, type Slice } from './charts';
import { Card, Money, Row, Txt, useMoneyText } from './core';
import { Segmented } from './forms';

/**
 * Home's Spending card, under the month card: one graph at a time, each with the figure it adds up
 * to and a line saying how that compares. This week (day by day, beside last week), This month
 * (added up day by day, beside last month and under the budget) or Categories (where it went). The
 * graph chosen last opens again next time.
 */

const TABS: { value: HomeTab; label: string }[] = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'categories', label: 'Categories' },
];

interface Props {
  /** Confirmed entries. */
  txns: Transaction[];
  cycle: Cycle;
  today: YMD;
  payday: number;
  cats: Map<string, Category>;
  /** The period's budget; null without one. */
  budget: Paise | null;
  /** "December" and "November" for calendar months; null for a payday period. */
  month: string | null;
  prevMonth: string | null;
}

export function SpendingCard(props: Props) {
  const { colors } = useTheme();
  const saved = useStore((s) => s.settings.homeTab);
  // Held here so a tap answers at once; saved in the background for next time.
  const [picked, setPicked] = useState<HomeTab | null>(null);
  const choice = picked ?? saved;
  const tab: HomeTab = HOME_TABS.includes(choice) ? choice : 'week';
  const pick = (next: HomeTab) => {
    setPicked(next);
    saveSettings({ homeTab: next }).catch((e) => logFailure('home: could not keep the chosen graph', e, 'warn'));
  };
  return (
    <Card style={{ gap: 14 }}>
      <Row style={{ justifyContent: 'space-between', minHeight: 22 }}>
        <Txt variant="h3" accessibilityRole="header" style={{ fontSize: 17 }}>
          Spending
        </Txt>
        <Pressable
          onPress={() => router.navigate('/insights')}
          accessibilityRole="button"
          hitSlop={8}
          style={({ pressed }) => ({ minHeight: 44, marginVertical: -11, flexDirection: 'row', alignItems: 'center', gap: 4, opacity: pressed ? 0.6 : 1 })}
        >
          <Txt style={{ color: colors.primary, fontSize: 14, fontWeight: fonts.semibold }}>Insights</Txt>
          <Ionicons name="chevron-forward" size={14} color={colors.primary} />
        </Pressable>
      </Row>
      <Segmented value={tab} onChange={pick} options={TABS} />
      {tab === 'week' ? <WeekGraph {...props} /> : tab === 'month' ? <MonthGraph {...props} /> : <CategoryGraph {...props} />}
    </Card>
  );
}

/** Whole rupees, or dots while amounts are hidden. */
function useWhole() {
  const money = useMoneyText();
  return (p: Paise) => money(p, { decimals: 'never' });
}

/** The figure a graph adds up to and the line under it, read out as one phrase. */
function Headline({ value, caption }: { value: Paise; caption: string }) {
  return (
    <View accessible style={{ gap: 2 }}>
      <Money value={Math.max(0, value)} decimals="never" style={{ fontSize: 28, lineHeight: 34, fontWeight: fonts.semibold, letterSpacing: -0.5 }} />
      <Txt variant="small" tone="muted" style={{ fontSize: 13, lineHeight: 18 }}>
        {caption}
      </Txt>
    </View>
  );
}

const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function WeekGraph({ txns, today }: Props) {
  const { colors } = useTheme();
  const fmt = useWhole();
  const week = useMemo(() => weekByDay(txns, today), [txns, today]);
  const now = week.days.findIndex((d) => d.date === today);
  return (
    <>
      <Headline value={week.spent} caption={weekCaption(week, now, fmt)} />
      <Bars
        data={week.days.map((d, i) => ({
          key: d.date,
          label: i === now ? 'Today' : SHORT[i],
          tooltip: `${LONG[i]} ${formatDay(d.date)}`,
          values: [d.thisWeek === null ? null : Math.max(0, d.thisWeek), Math.max(0, d.lastWeek)],
        }))}
        colors={[colors.primary, colors.borderStrong]}
        legend={['This week', 'Last week']}
        current={now}
        height={150}
      />
    </>
  );
}

function MonthGraph({ txns, cycle, today, payday, budget, month, prevMonth }: Props) {
  const fmt = useWhole();
  const pace = useMemo(() => monthPace(txns, cycle, today, payday), [txns, cycle, today, payday]);
  return (
    <>
      <Headline value={pace.spent} caption={monthCaption(pace, today, prevMonth, fmt)} />
      <PaceChart now={pace.now} before={pace.before} days={cycle.days} budget={budget} start={cycle.start} names={[month ?? 'This period', prevMonth ?? 'Last period']} />
    </>
  );
}

const MORE = '__more';

function CategoryGraph({ txns, cycle, today, payday, cats, month, prevMonth }: Props) {
  const { colors } = useTheme();
  const fmt = useWhole();
  const rows = useMemo(() => categorySpend(txns, cycle, today, payday), [txns, cycle, today, payday]);
  const total = rows.reduce((a, r) => a + r.spent, 0);
  const name = (id: string) => cats.get(id)?.name ?? 'Uncategorised';
  // Five slices at most: past that they get too thin to tell apart, so the tail folds into one.
  const head = rows.length > 5 ? rows.slice(0, 4) : rows;
  const rest = rows.slice(head.length);
  const slices: Slice[] = [
    ...head.map((r) => ({ key: r.categoryId, label: name(r.categoryId), value: r.spent, color: cats.get(r.categoryId)?.color ?? colors.textFaint })),
    ...(rest.length ? [{ key: MORE, label: `${rest.length} more`, value: rest.reduce((a, r) => a + r.spent, 0), color: colors.borderStrong }] : []),
  ];
  const top = rows[0] ? { label: name(rows[0].categoryId), spent: rows[0].spent, before: rows[0].before } : undefined;
  return (
    <>
      <Headline value={top?.spent ?? 0} caption={categoryCaption(top, total, month, prevMonth, fmt)} />
      {slices.length ? <Donut slices={slices} onSelect={(k) => (k === MORE ? router.navigate('/insights') : router.push({ pathname: '/activity', params: { category: k } }))} /> : null}
    </>
  );
}
