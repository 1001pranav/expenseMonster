import { router } from 'expo-router';
import { View } from 'react-native';
import type { YMD } from '@/domain/dates';
import { groupState, groupSubtitle, type GroupSummary } from '@/domain/groups';
import type { Group } from '@/domain/types';
import { useTheme } from '../theme';
import { ListRow, Pill, ProgressBar, Txt, useMoneyText, type IconName } from './core';

/**
 * A trip or group in a list (Groups & travel, the Money tab): when it is, what it has cost so far
 * (the household's share, as Home counts it) and, with a budget, how much of it is used.
 */
export function GroupRow({ g, summary, today }: { g: Group; summary?: GroupSummary; today: YMD }) {
  const { colors } = useTheme();
  const money = useMoneyText();
  const state = groupState(g, today);
  const budget = summary?.budget;
  return (
    <ListRow
      icon={g.icon as IconName}
      iconHue={state === 'on' ? colors.primary : undefined}
      title={g.name}
      subtitle={
        <View style={{ gap: 6 }}>
          <Txt variant="small" tone="muted" numberOfLines={1}>
            {groupSubtitle(g, today)}
          </Txt>
          {budget ? <ProgressBar value={budget.ratio} height={4} color={budget.level === 'over' ? colors.expense : budget.level === 'warn' ? colors.warn : colors.primary} /> : null}
        </View>
      }
      right={
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Txt variant="bodyStrong">{money(summary?.spent ?? 0, { decimals: 'never' })}</Txt>
          {state === 'on' ? <Pill label="On now" tone="primary" /> : state === 'over' ? <Pill label="Finish?" tone="muted" /> : null}
        </View>
      }
      chevron
      onPress={() => router.push(`/groups/${g.id}`)}
    />
  );
}
