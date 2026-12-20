import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { groupLists, groupState, groupSubtitle, groupSummary } from '@/domain/groups';
import type { Group } from '@/domain/types';
import { useTable, useToday } from '@/data/hooks';
import { Button, Card, IconButton, List, ListRow, Pill, ProgressBar, Row, Section, Txt, useMoneyText, type IconName } from '@/ui/components/core';
import { Screen } from '@/ui/components/Screen';
import { space, useTheme } from '@/ui/theme';

/**
 * Groups & travel: trips on now and groups still going, trips to come, and finished ones. Each row
 * says when it is and what it has cost so far (the household's share, as Home counts it).
 */
export default function Groups() {
  const { colors } = useTheme();
  const money = useMoneyText();
  const today = useToday();
  const groups = useTable('groups');
  const txns = useTable('transactions');
  const [showPast, setShowPast] = useState(false);
  const lists = useMemo(() => groupLists(groups, today), [groups, today]);
  const spent = useMemo(() => new Map(groups.filter((g) => !g.deletedAt).map((g) => [g.id, groupSummary(g, txns)])), [groups, txns]);
  const empty = !lists.current.length && !lists.upcoming.length && !lists.past.length;

  const row = (g: Group) => {
    const s = spent.get(g.id);
    const state = groupState(g, today);
    const budget = s?.budget;
    return (
      <ListRow
        key={g.id}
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
            <Txt variant="bodyStrong">{money(s?.spent ?? 0, { decimals: 'never' })}</Txt>
            {state === 'on' ? <Pill label="On now" tone="primary" /> : state === 'over' ? <Pill label="Finish?" tone="muted" /> : null}
          </View>
        }
        chevron
        onPress={() => router.push(`/groups/${g.id}`)}
      />
    );
  };

  return (
    <Screen title="Groups & travel" back right={<IconButton name="add" label="Add a trip or group" onPress={() => router.push('/groups/new')} />}>
      {empty ? (
        <Card style={{ gap: space(1.5) }}>
          <Txt variant="bodyStrong">Keep a trip’s spending together</Txt>
          <Txt tone="muted">
            Add a trip with its dates and everything you log while it’s on goes in it: see what it cost, by day and by category, against a budget if you set one. It still counts in your month as usual.
          </Txt>
          <Txt tone="muted">A group has no dates: flatmates, a renovation, a wedding. You pick it on the entries that belong.</Txt>
          <Row gap={1}>
            <Button title="Add a trip" icon="airplane-outline" onPress={() => router.push({ pathname: '/groups/new', params: { kind: 'trip' } })} style={{ flex: 1 }} />
            <Button title="Add a group" icon="people-outline" variant="secondary" onPress={() => router.push({ pathname: '/groups/new', params: { kind: 'group' } })} style={{ flex: 1 }} />
          </Row>
        </Card>
      ) : null}

      {lists.current.length ? (
        <Section title="Now">
          <List>{lists.current.map(row)}</List>
        </Section>
      ) : null}
      {lists.upcoming.length ? (
        <Section title="Coming up">
          <List>{lists.upcoming.map(row)}</List>
        </Section>
      ) : null}
      {lists.past.length ? (
        <Section title="Finished" action={lists.past.length > 5 ? (showPast ? 'Fewer' : `All ${lists.past.length}`) : undefined} onAction={() => setShowPast((v) => !v)}>
          <List>{(showPast ? lists.past : lists.past.slice(0, 5)).map(row)}</List>
        </Section>
      ) : null}
      {!empty ? (
        <Txt variant="small" tone="faint" style={{ textAlign: 'center' }}>
          Spending in a trip or group still counts in its month and category budget.
        </Txt>
      ) : null}
    </Screen>
  );
}
