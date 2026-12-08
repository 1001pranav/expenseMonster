import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import type { Cycle } from '@/domain/cycle';
import { formatDay, type YMD } from '@/domain/dates';
import type { Paise } from '@/domain/money';
import { categoryLine, categorySpend, familyLine, spendByMember, weekByDay, weekLine } from '@/domain/spendViews';
import type { Category, Member, Transaction } from '@/domain/types';
import { space, useTheme } from '../theme';
import { Bars, RankedBars, type Slice } from './charts';
import { Txt, useMoneyText } from './core';

/**
 * The Home month card's other views (Overview stays on Home): where the money went, this week day
 * by day, and who paid. Each opens with one plain sentence, so the point doesn't need the chart.
 */

/** Whole rupees, or dots while amounts are hidden. */
function useWhole() {
  const money = useMoneyText();
  return (p: Paise) => money(p, { decimals: 'never' });
}

function Lead({ children }: { children: string }) {
  return (
    <Txt variant="small" tone="muted">
      {children}
    </Txt>
  );
}

export function CategoryView({ txns, cycle, today, payday, cats, periodName, prevName }: { txns: Transaction[]; cycle: Cycle; today: YMD; payday: number; cats: Map<string, Category>; periodName: string; prevName: string | null }) {
  const { colors } = useTheme();
  const fmt = useWhole();
  const rows = useMemo(() => categorySpend(txns, cycle, today, payday), [txns, cycle, today, payday]);
  const slices: Slice[] = rows.map((r) => ({ key: r.categoryId, label: cats.get(r.categoryId)?.name ?? 'Uncategorised', value: r.spent, color: cats.get(r.categoryId)?.color ?? colors.textFaint }));
  const top = rows[0] ? { ...rows[0], label: slices[0].label } : undefined;
  return (
    <View style={{ gap: space(1.5) }}>
      <Lead>{categoryLine(top, periodName, prevName, fmt)}</Lead>
      {slices.length ? <RankedBars slices={slices} initial={5} onSelect={(k) => router.push({ pathname: '/activity', params: { category: k } })} /> : null}
    </View>
  );
}

const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function WeekView({ txns, today }: { txns: Transaction[]; today: YMD }) {
  const { colors } = useTheme();
  const fmt = useWhole();
  const week = useMemo(() => weekByDay(txns, today), [txns, today]);
  const now = week.days.findIndex((d) => d.date === today);
  return (
    <View style={{ gap: space(1.5) }}>
      <Lead>{weekLine(week, now, fmt)}</Lead>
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
    </View>
  );
}

export function FamilyView({ txns, cycle, members, selfId, periodName }: { txns: Transaction[]; cycle: Cycle; members: Member[]; selfId: string; periodName: string }) {
  const { colors } = useTheme();
  const fmt = useWhole();
  const rows = useMemo(() => spendByMember(txns, cycle.start, cycle.end, selfId), [txns, cycle, selfId]);
  const slices: Slice[] = rows.map((r) => {
    const m = members.find((x) => x.id === r.memberId);
    return { key: r.memberId, label: r.memberId === selfId ? 'You' : (m?.name ?? 'Former member'), value: r.spent, color: m?.color ?? colors.textFaint };
  });
  const total = rows.reduce((a, r) => a + r.spent, 0);
  const mine = rows.find((r) => r.memberId === selfId)?.spent ?? 0;
  return (
    <View style={{ gap: space(1.5) }}>
      <Lead>{familyLine(mine, total, periodName, fmt)}</Lead>
      {slices.length ? <RankedBars slices={slices} initial={slices.length} /> : null}
    </View>
  );
}
