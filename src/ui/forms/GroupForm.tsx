import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addDays, type YMD } from '@/domain/dates';
import { GROUP_ICONS, TRIP_ICON, collectLine, groupProblem, isTrip, peopleOf, peopleValue, tripDates, tripDays } from '@/domain/groups';
import type { Paise } from '@/domain/money';
import type { Scope } from '@/domain/types';
import { saveGroup } from '@/data/groups';
import { useMembers, useSelfId, useTable, useToday } from '@/data/hooks';
import { Button, Chip, EmptyState, Row, Txt, type IconName } from '../components/core';
import { toast } from '../components/feedback';
import { AmountField, DateField, Field, SwitchRow, TextField } from '../components/forms';
import { Screen } from '../components/Screen';
import { radius, space, useTheme } from '../theme';

/** Which button opened the form. It only sets where the form starts: a trip is simply a group with dates. */
type Start = 'trip' | 'group';
/** Read out for each icon (screen readers would otherwise say "construct"). */
const ICON_LABEL: Record<(typeof GROUP_ICONS)[number], string> = {
  airplane: 'Trip',
  people: 'People',
  home: 'Home',
  construct: 'Repairs',
  gift: 'Gift',
  medkit: 'Health',
  school: 'School',
  car: 'Car',
  heart: 'Family',
  briefcase: 'Work',
  sparkles: 'Celebration',
};

/**
 * Add or change a group (domain/groups.ts). One form for trips and groups: any group can have any
 * icon and, optionally, dates. With dates it can collect: new entries on the phones of the members
 * in it go in by themselves while it's on. "Add a trip" starts with the plane, dates and collecting
 * on; "Add a group" with no dates and collecting off, so a renovation added with dates later doesn't
 * swallow months of groceries. A new group whose dates have already started opens on its page,
 * which offers the entries already logged on those days.
 */
export function GroupForm({ id, kind: start = 'trip' }: { id?: string; kind?: Start }) {
  const { colors } = useTheme();
  const today = useToday();
  const selfId = useSelfId();
  const allMembers = useMembers();
  const members = useMemo(
    () => allMembers.filter((m) => !m.deletedAt).sort((a, b) => (a.id === selfId ? -1 : b.id === selfId ? 1 : a.name.localeCompare(b.name))),
    [allMembers, selfId],
  );
  const existing = useTable('groups').find((g) => g.id === id && !g.deletedAt);

  const [name, setName] = useState(existing?.name ?? '');
  const [icon, setIcon] = useState<string>(existing?.icon ?? (start === 'group' ? 'people' : TRIP_ICON));
  const [hasDates, setHasDates] = useState(existing ? isTrip(existing) : start === 'trip');
  const [from, setFrom] = useState<YMD>(existing?.startDate ?? today);
  const [to, setTo] = useState<YMD>(existing?.endDate ?? addDays(today, 3));
  // A group that had no dates starts with collecting off when dates are added to it.
  const [collect, setCollect] = useState(existing ? isTrip(existing) && existing.collect !== 0 : start === 'trip');
  const [inIt, setInIt] = useState<string[]>(() => (existing ? peopleOf(existing) : null) ?? members.map((m) => m.id));
  const [budget, setBudget] = useState<Paise | null>(existing?.budget ?? null);
  const [note, setNote] = useState(existing?.note ?? '');
  const [scope, setScope] = useState<Scope>(existing?.scope ?? 'household');
  const [saving, setSaving] = useState(false);

  if (id && !existing) {
    return (
      <Screen title="Group" back>
        <EmptyState icon="alert-circle-outline" title="Not found" body="It may have been deleted on this or another phone." />
      </Screen>
    );
  }

  const household = members.map((m) => m.id);
  const choosePeople = members.length > 1;
  // Ids of members since removed are dropped; with one member (or none) the stored value is kept as it was.
  const people = choosePeople ? peopleValue(inIt.filter((m) => household.includes(m)), household) : (existing?.people ?? null);
  const draft = {
    name,
    icon,
    startDate: hasDates ? from : null,
    endDate: hasDates ? to : null,
    budget,
    note: note.trim() || null,
    people,
    collect: (hasDates && collect ? 1 : 0) as 0 | 1,
  };
  const problem = groupProblem(draft);
  const days = hasDates && to >= from ? tripDays({ startDate: from, endDate: to }) : null;
  const during = (hasDates && to >= from && tripDates({ startDate: from, endDate: to }, today)) || 'these dates';

  const toggle = (memberId: string) =>
    setInIt((ids) => {
      const next = ids.includes(memberId) ? ids.filter((x) => x !== memberId) : [...ids, memberId];
      // Someone is always in a group.
      return next.some((x) => household.includes(x)) ? next : ids;
    });

  const save = async () => {
    if (problem) return toast(problem, { tone: 'error' });
    setSaving(true);
    try {
      const g = await saveGroup({ ...draft, scope }, existing?.id);
      toast(existing ? 'Saved' : `${g.name} added`, { tone: 'success' });
      if (existing) router.back();
      else router.replace(`/groups/${g.id}`);
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
      setSaving(false);
    }
  };

  return (
    <Screen title={existing ? `Edit ${existing.name}` : start === 'trip' ? 'New trip' : 'New group'} back footer={<Button title="Save" icon="checkmark" size="lg" onPress={save} disabled={saving} />}>
      <TextField label="Name" value={name} onChangeText={setName} placeholder={start === 'trip' ? 'Goa trip' : 'Flat 4B'} autoFocus={!existing} />

      <Field label="Icon">
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1) }}>
          {GROUP_ICONS.map((key) => {
            const on = icon === key;
            return (
              <Pressable
                key={key}
                onPress={() => setIcon(key)}
                accessibilityRole="radio"
                accessibilityLabel={ICON_LABEL[key]}
                accessibilityState={{ checked: on }}
                style={({ pressed }) => ({ width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.primary : colors.glassBorder, backgroundColor: on ? colors.primary : colors.surface, opacity: pressed ? 0.75 : 1 })}
              >
                <Ionicons name={key as IconName} size={22} color={on ? colors.primaryText : colors.textMuted} />
              </Pressable>
            );
          })}
        </View>
      </Field>

      {hasDates ? (
        <>
          <DateField
            label="From"
            value={from}
            quick={false}
            onChange={(d) => {
              // Moving the start keeps the length, so the end never lands before it.
              if (to >= from) setTo(addDays(d, Math.max(0, (days ?? 1) - 1)));
              setFrom(d);
            }}
          />
          <DateField label="To" value={to} quick={false} onChange={setTo} />
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt variant="small" tone={to < from ? 'expense' : 'muted'}>
              {to < from ? 'It ends before it starts' : days === 1 ? 'One day' : `${days} days`}
            </Txt>
            <Button title="Remove dates" variant="ghost" size="sm" onPress={() => setHasDates(false)} />
          </Row>
          <SwitchRow
            icon="sparkles-outline"
            label="Collect entries on these dates"
            description={collectLine({ name, collect, people: peopleOf({ people }), during }, members, selfId)}
            value={collect}
            onChange={setCollect}
          />
          {/* Who's in it decides whose phones collect, so it's asked only then (phase 2 adds friends here, for splits). */}
          {collect && choosePeople ? (
            <Field label="Who’s in it?">
              <Row wrap gap={1}>
                {members.map((m) => (
                  <Chip key={m.id} label={m.id === selfId ? 'You' : m.name} selected={inIt.includes(m.id)} onPress={() => toggle(m.id)} />
                ))}
              </Row>
            </Field>
          ) : null}
        </>
      ) : (
        <Field label="Dates" hint="Optional">
          <Button title="Add dates" icon="calendar-outline" variant="secondary" onPress={() => setHasDates(true)} />
          <Txt variant="small" tone="muted" style={{ marginTop: space(1) }}>
            Without dates nothing goes in by itself: you add entries to it yourself.
          </Txt>
        </Field>
      )}

      <AmountField label="Budget" hint="Optional. Counted from the household’s share of what’s in it" value={budget} onChange={setBudget} />
      <TextField label="Note" value={note} onChangeText={setNote} placeholder="Optional" multiline />
      {members.length > 1 ? (
        <SwitchRow icon="lock-closed-outline" label="Keep private" description="Family phones won't see it" value={scope === 'personal'} onChange={(v) => setScope(v ? 'personal' : 'household')} />
      ) : null}
    </Screen>
  );
}
