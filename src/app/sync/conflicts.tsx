import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { changedFields } from '@/domain/sync/merge';
import type { BaseRow } from '@/domain/types';
import { loadConflicts, resolveConflicts, tidyConflicts, type PendingConflict } from '@/services/sync';
import { Button, Card, EmptyState, Pill, Row, Txt } from '@/ui/components/core';
import { toast } from '@/ui/components/feedback';
import { Screen } from '@/ui/components/Screen';
import { TABLE_LABEL, show, titleOf } from '@/ui/syncLabels';
import { space, useTheme } from '@/ui/theme';

const key = (c: PendingConflict) => `${c.table}:${c.local.id}`;
const rec = (r: BaseRow) => r as unknown as Record<string, unknown>;

export default function Conflicts() {
  const { colors } = useTheme();
  const [list, setList] = useState<PendingConflict[]>([]);
  // Re-checked on open: entries that since converged, or that this phone never edited, drop out.
  const reload = useCallback(() => tidyConflicts().then(loadConflicts).then(setList), []);
  useEffect(() => {
    reload();
  }, [reload]);

  const resolve = async (keys: string[], choice: 'mine' | 'theirs') => {
    const left = await resolveConflicts(keys, choice);
    await reload();
    if (!left) {
      toast(choice === 'mine' ? 'Done. Send to your family so their phones get your version.' : 'Done', { tone: 'success' });
      router.back();
    }
  };

  return (
    <Screen
      title="Resolve conflicts"
      subtitle="Changed on both phones since the last sync"
      back
      footer={
        list.length > 1 ? (
          <Row gap={1}>
            <Button title="Keep all mine" variant="secondary" onPress={() => resolve(list.map(key), 'mine')} style={{ flex: 1 }} />
            <Button title="Use all theirs" onPress={() => resolve(list.map(key), 'theirs')} style={{ flex: 1 }} />
          </Row>
        ) : undefined
      }
    >
      {!list.length ? <EmptyState icon="checkmark-done-circle-outline" title="No conflicts" /> : null}
      {list.map((c) => {
        const fields = changedFields(c.local, c.incoming).filter((f) => f !== 'deviceId');
        return (
          <Card key={key(c)} style={{ gap: space(1.25) }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                {titleOf(c.local) || titleOf(c.incoming) || TABLE_LABEL[c.table]}
              </Txt>
              <Pill label={TABLE_LABEL[c.table] ?? c.table} />
            </Row>
            <Row>
              <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
                Field
              </Txt>
              <Txt variant="caption" tone="primary" style={{ flex: 1.2 }}>
                MINE
              </Txt>
              <Txt variant="caption" tone="info" style={{ flex: 1.2 }}>
                {c.from}
              </Txt>
            </Row>
            {fields.map((f) => (
              <Row key={f} style={{ alignItems: 'flex-start' }}>
                <Txt variant="small" tone="muted" style={{ flex: 1 }}>
                  {f === 'deletedAt' ? 'Status' : f}
                </Txt>
                <Txt variant="small" style={{ flex: 1.2 }}>
                  {show(f, rec(c.local)[f])}
                </Txt>
                <Txt variant="small" style={{ flex: 1.2 }}>
                  {show(f, rec(c.incoming)[f])}
                </Txt>
              </Row>
            ))}
            <View style={{ height: 1, backgroundColor: colors.border }} />
            <Txt variant="caption" tone="faint">
              Edited here {new Date(c.local.updatedAt).toLocaleString()} · there {new Date(c.incoming.updatedAt).toLocaleString()} (stored as UTC)
            </Txt>
            <Row gap={1}>
              <Button title="Keep mine" size="sm" variant="secondary" onPress={() => resolve([key(c)], 'mine')} style={{ flex: 1 }} />
              <Button title="Use theirs" size="sm" onPress={() => resolve([key(c)], 'theirs')} style={{ flex: 1 }} />
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
