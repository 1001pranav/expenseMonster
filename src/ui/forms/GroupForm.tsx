import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addDays, type YMD } from '@/domain/dates';
import { GROUP_ICONS, TRIP_ICON, groupProblem, isTrip, tripDays } from '@/domain/groups';
import type { Paise } from '@/domain/money';
import type { Scope } from '@/domain/types';
import { saveGroup } from '@/data/groups';
import { useMembers, useTable, useToday } from '@/data/hooks';
import { Button, EmptyState, Txt, type IconName } from '../components/core';
import { toast } from '../components/feedback';
import { AmountField, DateField, Field, Segmented, SwitchRow, TextField } from '../components/forms';
import { Screen } from '../components/Screen';
import { radius, space, useTheme } from '../theme';

type Kind = 'trip' | 'group';
/** Read out for each icon (screen readers would otherwise say "construct"). */
const ICON_LABEL: Record<(typeof GROUP_ICONS)[number], string> = {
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
 * Add or change a trip or group (domain/groups.ts). A trip has dates and collects new entries by
 * itself while it's on; a group has none and is only picked by hand. A new trip whose dates have
 * already started opens on its page, which offers the entries already logged on those days.
 */
export function GroupForm({ id, kind: startKind }: { id?: string; kind?: Kind }) {
  const { colors } = useTheme();
  const today = useToday();
  const members = useMembers();
  const existing = useTable('groups').find((g) => g.id === id && !g.deletedAt);

  const [kind, setKind] = useState<Kind>(existing ? (isTrip(existing) ? 'trip' : 'group') : (startKind ?? 'trip'));
  const [name, setName] = useState(existing?.name ?? '');
  const [start, setStart] = useState<YMD>(existing?.startDate ?? today);
  const [end, setEnd] = useState<YMD>(existing?.endDate ?? addDays(today, 3));
  const [icon, setIcon] = useState<string>(existing && !isTrip(existing) ? existing.icon : GROUP_ICONS[0]);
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

  const trip = kind === 'trip';
  const draft = { name, icon: trip ? TRIP_ICON : icon, startDate: trip ? start : null, endDate: trip ? end : null, budget, note: note.trim() || null };
  const problem = groupProblem(draft);
  const days = trip && end >= start ? tripDays({ startDate: start, endDate: end }) : null;

  const save = async () => {
    if (problem) return toast(problem, { tone: 'error' });
    setSaving(true);
    try {
      const g = await saveGroup({ ...draft, scope }, existing?.id);
      toast(existing ? 'Saved' : `${trip ? 'Trip' : 'Group'} added`, { tone: 'success' });
      if (existing) router.back();
      else router.replace(`/groups/${g.id}`);
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
      setSaving(false);
    }
  };

  return (
    <Screen title={existing ? `Edit ${trip ? 'trip' : 'group'}` : trip ? 'New trip' : 'New group'} back footer={<Button title="Save" icon="checkmark" size="lg" onPress={save} disabled={saving} />}>
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'trip', label: 'A trip' },
          { value: 'group', label: 'A group' },
        ]}
      />
      <Txt variant="small" tone="muted">
        {trip
          ? 'Has dates. While it’s on, new entries go in it by themselves, shown on each one so you can take it out.'
          : 'No dates: flatmates, a renovation, a wedding. You put entries in it yourself.'}
      </Txt>

      <TextField label="Name" value={name} onChangeText={setName} placeholder={trip ? 'Goa trip' : 'Flat 4B'} autoFocus={!existing} />

      {trip ? (
        <>
          <DateField
            label="From"
            value={start}
            quick={false}
            onChange={(d) => {
              // Moving the start keeps the trip's length, so the end never lands before it.
              if (end >= start) setEnd(addDays(d, Math.max(0, (days ?? 1) - 1)));
              setStart(d);
            }}
          />
          <DateField label="To" value={end} quick={false} onChange={setEnd} />
          <Txt variant="small" tone={end < start ? 'expense' : 'muted'}>
            {end < start ? 'The trip ends before it starts' : days === 1 ? 'One day' : `${days} days`}
          </Txt>
        </>
      ) : (
        <Field label="Icon">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1) }}>
            {GROUP_ICONS.map((name) => {
              const on = icon === name;
              return (
                <Pressable
                  key={name}
                  onPress={() => setIcon(name)}
                  accessibilityRole="button"
                  accessibilityLabel={ICON_LABEL[name]}
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => ({ width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.primary : colors.glassBorder, backgroundColor: on ? colors.primary : colors.surface, opacity: pressed ? 0.75 : 1 })}
                >
                  <Ionicons name={name as IconName} size={22} color={on ? colors.primaryText : colors.textMuted} />
                </Pressable>
              );
            })}
          </View>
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
