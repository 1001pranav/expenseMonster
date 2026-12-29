import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { formatMonth, parts, shortMonth } from '@/domain/dates';
import { collectLine, entriesToAdd, groupState, groupSubtitle, groupSummary, isTrip, peopleOf, tripDates, tripDays } from '@/domain/groups';
import { costOf } from '@/domain/transactions';
import { deleteGroup, finishGroup, moveEntries, reopenGroup, restoreGroup } from '@/data/groups';
import { useCategoryMap, useMembers, useSelfId, useTable, useToday } from '@/data/hooks';
import { Bars, RankedBars, type Slice } from '@/ui/components/charts';
import { Button, Card, EmptyState, IconButton, List, Money, ProgressBar, Row, Section, Txt, useMoneyText } from '@/ui/components/core';
import { toast } from '@/ui/components/feedback';
import { MoreMenu } from '@/ui/components/MoreMenu';
import { TxnRow } from '@/ui/components/rows';
import { Screen } from '@/ui/components/Screen';
import { SwipeRow } from '@/ui/components/SwipeRow';
import { space, useTheme } from '@/ui/theme';

const FIRST_ENTRIES = 20;

/**
 * One trip or group: what it cost (the household's share, as Home counts it) against its budget, by
 * category and by day, and the entries in it. A trip added after the fact offers the entries
 * already logged on its days. An entry is taken out by swiping it, or several at once with Select.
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
  const selfId = useSelfId();
  const members = useMembers();
  const [allEntries, setAllEntries] = useState(false);
  // Select: a tap picks an entry instead of opening it; the footer takes the picked ones out.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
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
    const { changed: n, undo } = await moveEntries(toAdd.map((t) => t.id), g.id);
    toast(`${n === 1 ? '1 entry' : `${n} entries`} added to ${g.name}`, { tone: 'success', actionLabel: 'Undo', onAction: undo });
  };
  const takeOut = async (ids: string[]) => {
    const { changed: n, undo } = await moveEntries(ids, null);
    setSelecting(false);
    setPicked([]);
    toast(`${n === 1 ? '1 entry' : `${n} entries`} taken out of ${g.name}`, { actionLabel: 'Undo', onAction: undo });
  };
  const toggle = (txnId: string) => setPicked((ids) => (ids.includes(txnId) ? ids.filter((x) => x !== txnId) : [...ids, txnId]));
  const shownEntries = allEntries || selecting ? s.entries : s.entries.slice(0, FIRST_ENTRIES);
  const allPicked = picked.length === s.entries.length;
  // What goes in by itself, while that can still happen (people and collecting are set on the form).
  const collecting = trip && !g.settledAt && state !== 'over' ? collectLine({ name: g.name, collect: g.collect !== 0, people: peopleOf(g), during: tripDates(g, today) ?? 'these dates' }, members.filter((m) => !m.deletedAt), selfId) : null;

  return (
    <Screen
      title={g.name}
      subtitle={groupSubtitle(g, today)}
      back
      footer={
        selecting ? (
          <Row gap={1}>
            <Button title={allPicked ? 'Clear' : 'Select all'} variant="secondary" size="lg" onPress={() => setPicked(allPicked ? [] : s.entries.map((t) => t.id))} />
            <Button
              title={picked.length ? `Take ${picked.length === 1 ? '1 entry' : `${picked.length} entries`} out` : 'Take out'}
              icon="exit-outline"
              size="lg"
              disabled={!picked.length}
              onPress={() => takeOut(picked)}
              style={{ flex: 1 }}
            />
          </Row>
        ) : undefined
      }
      right={
        <>
          <IconButton name="create-outline" label="Edit" onPress={() => router.push({ pathname: '/groups/new', params: { id: g.id } })} />
          <MoreMenu
            title={g.name}
            actions={[
              g.settledAt ? { label: 'Reopen', icon: 'refresh-outline', onPress: () => reopenGroup(g.id) } : { label: 'Finish', icon: 'checkmark-done-outline', onPress: finish },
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
            {[tripDates(g, today), `${tripDays(g)} ${tripDays(g) === 1 ? 'day' : 'days'}`, s.perDay ? `${money(s.perDay, opts)} a day` : null].filter(Boolean).join(' · ')}
          </Txt>
        ) : null}
        {collecting ? (
          <Txt variant="small" tone="muted">
            {collecting}
          </Txt>
        ) : null}
        {s.before ? (
          <Txt variant="small" tone="muted">
            Includes {money(s.before, opts)} paid before it started, like bookings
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
          <Txt variant="bodyStrong">{g.name} has ended</Txt>
          <Txt variant="small" tone="muted">
            Finish it once everything is in. It moves to Finished and stops being offered on new entries.
          </Txt>
          <Button title="Finish" icon="checkmark-done-outline" variant="secondary" size="sm" onPress={finish} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}

      {toAdd.length && !g.settledAt ? (
        <Card style={{ gap: space(1), borderWidth: 1.5, borderColor: colors.primary }}>
          <Txt variant="bodyStrong">
            {toAdd.length === 1 ? '1 entry' : `${toAdd.length} entries`} from {tripDates(g, today)} {toAdd.length === 1 ? 'isn’t' : 'aren’t'} in any group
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

      <Section
        title={selecting ? (picked.length ? `${picked.length} picked` : 'Pick entries') : s.entries.length ? `Entries · ${s.entries.length}` : 'Entries'}
        action={s.entries.length ? (selecting ? 'Done' : 'Select') : undefined}
        onAction={() => {
          setSelecting((v) => !v);
          setPicked([]);
        }}
      >
        {s.entries.length ? (
          <List>
            {shownEntries.map((t) =>
              selecting ? (
                <TxnRow key={t.id} t={t} cat={cats.get(t.categoryId ?? '')} card={cards.find((c) => c.id === t.cardId)} selected={picked.includes(t.id)} onPress={() => toggle(t.id)} />
              ) : (
                // Taking out isn't destructive (the entry stays, undo puts it back), so it's not red.
                <SwipeRow key={t.id} right={[{ label: 'Take out', icon: 'exit-outline', color: colors.primary, textColor: colors.primaryText, onPress: () => takeOut([t.id]) }]}>
                  <TxnRow t={t} cat={cats.get(t.categoryId ?? '')} card={cards.find((c) => c.id === t.cardId)} />
                </SwipeRow>
              ),
            )}
          </List>
        ) : (
          <Card>
            <Txt tone="muted">
              {trip && g.collect !== 0 && state === 'upcoming'
                ? 'Nothing yet. What’s logged during it goes in by itself; for a booking made now, pick it on the entry.'
                : `Nothing in it yet. Pick ${g.name} on an entry, or use Select in Activity to add several.`}
            </Txt>
          </Card>
        )}
        {s.entries.length > FIRST_ENTRIES && !selecting ? (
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
