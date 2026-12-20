import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { formatMonth, parts, shortMonth } from '@/domain/dates';
import { entriesToAdd, groupState, groupSubtitle, groupSummary, isTrip, tripDates, tripDays } from '@/domain/groups';
import { costOf } from '@/domain/transactions';
import { deleteGroup, finishGroup, reopenGroup, restoreGroup, setEntriesGroup } from '@/data/groups';
import { useCategoryMap, useTable, useToday } from '@/data/hooks';
import { Bars, RankedBars, type Slice } from '@/ui/components/charts';
import { Button, Card, EmptyState, IconButton, List, Money, ProgressBar, Row, Section, Txt, useMoneyText } from '@/ui/components/core';
import { toast } from '@/ui/components/feedback';
import { MoreMenu } from '@/ui/components/MoreMenu';
import { TxnRow } from '@/ui/components/rows';
import { Screen } from '@/ui/components/Screen';
import { space, useTheme } from '@/ui/theme';

const FIRST_ENTRIES = 20;

/**
 * One trip or group: what it cost (the household's share, as Home counts it) against its budget, by
 * category and by day, and the entries in it. A trip added after the fact offers the entries
 * already logged on its days.
 */
export default function GroupDetail() {
  const { colors } = useTheme();
  const money = useMoneyText();
  const today = useToday();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groups = useTable('groups');
  const txns = useTable('transactions');
  const cards = useTable('cards');
  const cats = useCategoryMap();
  const [allEntries, setAllEntries] = useState(false);
  const g = groups.find((x) => x.id === id && !x.deletedAt);
  const s = useMemo(() => (g ? groupSummary(g, txns) : null), [g, txns]);
  const toAdd = useMemo(() => (g ? entriesToAdd(g, txns, groups) : []), [g, txns, groups]);

  if (!g || !s) {
    return (
      <Screen title="Group" back>
        <EmptyState icon="alert-circle-outline" title="Not found" body="It may have been deleted on this or another phone." />
      </Screen>
    );
  }

  const state = groupState(g, today);
  const trip = isTrip(g);
  const opts = { decimals: 'never' } as const;
  const slices: Slice[] = s.byCategory.map((c) => ({ key: c.categoryId, label: cats.get(c.categoryId)?.name ?? 'Uncategorised', value: c.amount, color: cats.get(c.categoryId)?.color ?? colors.textFaint }));
  const days = s.byDay.length;
  // Long trips (a month away) read better by month than as thirty thin bars.
  const showDays = trip && days > 1 && days <= 31;
  const showMonths = !showDays && s.byMonth.length > 1;

  const finish = async () => {
    await finishGroup(g.id, today);
    toast(`${g.name} finished`, { actionLabel: 'Undo', onAction: () => reopenGroup(g.id) });
  };
  const onDelete = async () => {
    await deleteGroup(g.id);
    // Entries keep pointing at it, so undo brings the group back whole.
    toast(`${g.name} deleted. Its entries are kept`, { actionLabel: 'Undo', onAction: () => restoreGroup(g.id) });
    router.back();
  };
  const addEntries = async () => {
    const ids = toAdd.map((t) => t.id);
    const n = await setEntriesGroup(ids, g.id);
    toast(`${n === 1 ? '1 entry' : `${n} entries`} added to ${g.name}`, { tone: 'success', actionLabel: 'Undo', onAction: () => setEntriesGroup(ids, null) });
  };

  return (
    <Screen
      title={g.name}
      subtitle={groupSubtitle(g, today)}
      back
      right={
        <>
          <IconButton name="create-outline" label="Edit" onPress={() => router.push({ pathname: '/groups/new', params: { id: g.id } })} />
          <MoreMenu
            title={g.name}
            actions={[
              g.settledAt ? { label: 'Reopen', icon: 'refresh-outline', onPress: () => reopenGroup(g.id) } : { label: trip ? 'Finish trip' : 'Finish group', icon: 'checkmark-done-outline', onPress: finish },
              { label: 'Delete', icon: 'trash-outline', onPress: onDelete, destructive: true },
            ]}
          />
        </>
      }
    >
      <Card style={{ gap: space(1.25) }}>
        <Txt variant="small" tone="muted">
          {state === 'upcoming' ? 'Spent so far (bookings)' : 'Spent'}
        </Txt>
        <Money value={s.spent} variant="h1" decimals="never" fit="narrow" />
        {s.budget ? (
          <View style={{ gap: 6 }}>
            <ProgressBar value={s.budget.ratio} color={s.budget.level === 'over' ? colors.expense : s.budget.level === 'warn' ? colors.warn : colors.primary} />
            <Txt variant="small" tone={s.budget.level === 'over' ? 'expense' : 'muted'}>
              {s.spent > s.budget.limit
                ? `${money(s.spent - s.budget.limit, opts)} over the ${money(s.budget.limit, opts)} budget`
                : `${money(s.budget.limit - s.spent, opts)} left of ${money(s.budget.limit, opts)}`}
            </Txt>
          </View>
        ) : null}
        {trip ? (
          <Txt variant="small" tone="muted">
            {[tripDates(g, today), `${tripDays(g)} ${tripDays(g) === 1 ? 'day' : 'days'}`, s.perDay ? `${money(s.perDay, opts)} a day while there` : null].filter(Boolean).join(' · ')}
          </Txt>
        ) : null}
        {s.before ? (
          <Txt variant="small" tone="muted">
            Includes {money(s.before, opts)} paid before the trip, like bookings
          </Txt>
        ) : null}
        {s.after ? (
          <Txt variant="small" tone="muted">
            Includes {money(s.after, opts)} paid after it
          </Txt>
        ) : null}
        {s.moneyIn ? (
          <Txt variant="small" tone="muted">
            {money(s.moneyIn, opts)} came in (cashback, something sold), not taken off
          </Txt>
        ) : null}
      </Card>

      {state === 'over' ? (
        <Card style={{ gap: space(1) }}>
          <Txt variant="bodyStrong">The trip is over</Txt>
          <Txt variant="small" tone="muted">
            Finish it once everything is in. It moves to Finished and stops being offered on new entries.
          </Txt>
          <Button title="Finish trip" icon="checkmark-done-outline" variant="secondary" size="sm" onPress={finish} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}

      {toAdd.length && !g.settledAt ? (
        <Card style={{ gap: space(1), borderWidth: 1.5, borderColor: colors.primary }}>
          <Txt variant="bodyStrong">
            {toAdd.length === 1 ? '1 entry' : `${toAdd.length} entries`} from {tripDates(g, today)} {toAdd.length === 1 ? 'isn’t' : 'aren’t'} in a trip
          </Txt>
          <Txt variant="small" tone="muted">
            Spending logged on these days, {money(toAdd.reduce((a, t) => a + (t.type === 'income' ? -t.amount : costOf(t)), 0), opts)} in all. Bills, EMIs and transfers are left out.
          </Txt>
          <Button title={`Add ${toAdd.length === 1 ? 'it' : `all ${toAdd.length}`}`} icon="add" size="sm" onPress={addEntries} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}

      {s.waiting ? (
        <Card onPress={() => router.push('/review')} style={{ gap: 4 }}>
          <Txt variant="bodyStrong">
            {s.waiting === 1 ? '1 capture' : `${s.waiting} captures`} waiting in Review
          </Txt>
          <Txt variant="small" tone="muted">
            Not counted until you approve {s.waiting === 1 ? 'it' : 'them'}. Tap to review.
          </Txt>
        </Card>
      ) : null}

      {slices.length ? (
        <Section title="By category">
          <Card>
            <RankedBars slices={slices} />
          </Card>
        </Section>
      ) : null}

      {showDays && s.spent ? (
        <Section title="By day">
          <Card>
            <Bars
              data={s.byDay.map((d, i) => ({ key: d.date, label: String(parts(d.date).d), tooltip: `Day ${i + 1}`, values: [Math.max(0, d.amount)] }))}
              colors={[colors.primary]}
              height={150}
            />
          </Card>
        </Section>
      ) : null}

      {showMonths ? (
        <Section title="By month">
          <Card>
            <Bars data={s.byMonth.map((m) => ({ key: m.month, label: shortMonth(m.month), tooltip: formatMonth(m.month), values: [Math.max(0, m.amount)] }))} colors={[colors.primary]} height={150} />
          </Card>
        </Section>
      ) : null}

      <Section title={s.entries.length ? `Entries · ${s.entries.length}` : 'Entries'}>
        {s.entries.length ? (
          <List>
            {(allEntries ? s.entries : s.entries.slice(0, FIRST_ENTRIES)).map((t) => (
              <TxnRow key={t.id} t={t} cat={cats.get(t.categoryId ?? '')} card={cards.find((c) => c.id === t.cardId)} />
            ))}
          </List>
        ) : (
          <Card>
            <Txt tone="muted">
              {trip
                ? state === 'upcoming'
                  ? 'Nothing yet. Entries you log during the trip go in it by themselves; for a booking made now, pick the trip on the entry.'
                  : 'Nothing in it yet. Pick the trip on an entry to add it.'
                : 'Nothing in it yet. Pick this group on an entry to add it.'}
            </Txt>
          </Card>
        )}
        {s.entries.length > FIRST_ENTRIES ? (
          <Row style={{ justifyContent: 'center' }}>
            <Button title={allEntries ? 'Show fewer' : `Show all ${s.entries.length}`} variant="ghost" size="sm" onPress={() => setAllEntries((v) => !v)} />
          </Row>
        ) : null}
      </Section>

      {g.note ? (
        <Section title="Note">
          <Card>
            <Txt>{g.note}</Txt>
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}
