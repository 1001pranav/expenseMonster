import { ScrollView } from 'react-native';
import type { Group } from '@/domain/types';
import { Chip, Txt, type IconName } from './core';
import { Field } from './forms';
import { space } from '../theme';

/**
 * "Trip or group" on an entry: the open groups, the trip that's on first. Tapping the picked one
 * takes the entry out. When the trip was put there because of the date, a line says so: an entry
 * never lands in a trip without it showing.
 */
export function GroupChips({ groups, value, auto, onChange }: { groups: Group[]; value: string | null; auto: boolean; onChange: (id: string | null) => void }) {
  const picked = groups.find((g) => g.id === value);
  return (
    <Field label="Trip or group">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingRight: space(2) }}>
        {groups.map((g) => (
          <Chip key={g.id} label={g.name} icon={g.id === value ? 'close' : (g.icon as IconName)} selected={g.id === value} onPress={() => onChange(g.id === value ? null : g.id)} />
        ))}
      </ScrollView>
      {picked && auto ? (
        <Txt variant="small" tone="muted" style={{ marginTop: 6, paddingHorizontal: 2 }}>
          In {picked.name} because it’s during the trip. Tap it to take it out.
        </Txt>
      ) : null}
    </Field>
  );
}
