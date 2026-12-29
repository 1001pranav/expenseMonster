import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { isoToYMD, type YMD } from '@/domain/dates';
import { groupOf, groupSubtitle, pickerGroups } from '@/domain/groups';
import type { Group, Transaction } from '@/domain/types';
import { moveEntries } from '@/data/groups';
import { useTable, useToday } from '@/data/hooks';
import { EmptyState, List, ListRow, type IconName } from './core';
import { Sheet, toast } from './feedback';

/**
 * Put entries picked in Activity (Select) in a trip or group, or take them out of theirs. Open groups
 * only, as on an entry, the one on the newest picked entry's day first; undo puts each back where it was.
 */
export function AddToGroupSheet({ visible, onClose, entries, onDone }: { visible: boolean; onClose: () => void; entries: readonly Transaction[]; onDone: () => void }) {
  const today = useToday();
  const groups = useTable('groups');
  const newest = entries.reduce<YMD | null>((d, t) => {
    const x = isoToYMD(t.occurredAt);
    return !d || x > d ? x : d;
  }, null);
  const choices = useMemo(() => pickerGroups(groups, newest ?? today), [groups, newest, today]);
  const inSome = entries.some((t) => groupOf(t, groups));
  const count = (n: number) => (n === 1 ? '1 entry' : `${n} entries`);

  const move = async (g: Group | null) => {
    try {
      const { changed, undo } = await moveEntries(
        entries.map((t) => t.id),
        g?.id ?? null,
      );
      onDone();
      if (!changed) return toast(g ? `Already in ${g.name}` : 'Not in a group');
      toast(g ? `${count(changed)} added to ${g.name}` : `${count(changed)} taken out of their groups`, { tone: 'success', actionLabel: 'Undo', onAction: undo });
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={`Add ${count(entries.length)} to`}>
      {choices.length ? (
        <List>
          {choices.map((g) => (
            <ListRow key={g.id} icon={g.icon as IconName} title={g.name} subtitle={groupSubtitle(g, today)} onPress={() => move(g)} chevron />
          ))}
        </List>
      ) : (
        <EmptyState
          icon="people-outline"
          title="No open trips or groups"
          body="Add one, then pick these entries again."
          action="Add a group"
          onAction={() => {
            onClose();
            router.push({ pathname: '/groups/new', params: { kind: 'group' } });
          }}
        />
      )}
      {inSome ? (
        <View>
          <List>
            <ListRow icon="exit-outline" title="Take out of their groups" subtitle="They stay in Activity and in your totals" onPress={() => move(null)} />
          </List>
        </View>
      ) : null}
    </Sheet>
  );
}
