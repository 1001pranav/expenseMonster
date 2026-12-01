import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { countable, sharesOf } from '@/domain/goals';
import type { HoldingSummary } from '@/domain/investments';
import type { Goal } from '@/domain/types';
import { Button, Chip, Txt, useMoneyText } from './core';
import { SwitchRow } from './forms';
import { space } from '../theme';

/** The shares offered as chips; a share already set to something else is added to the row. */
const STEPS = [10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 100];

/**
 * "Which of your investments count towards this, and how much of each?" One switch per investment still
 * held; switched on, it counts in full, or in the part nobody else has, and the share can be changed.
 * Asking for more than is free takes the difference from the other goals, and says so.
 */
export function HoldingLinks({
  goalId,
  goals,
  summaries,
  shares,
  onChange,
}: {
  /** The goal being edited; null while it is new. */
  goalId: string | null;
  goals: Goal[];
  summaries: HoldingSummary[];
  /** Holding id → percent counting towards this goal. */
  shares: Record<string, number>;
  onChange: (holdingId: string, percent: number) => void;
}) {
  const money = useMoneyText();
  const list = summaries.filter(countable);
  if (!list.length) {
    return (
      <View style={{ gap: space(1), alignItems: 'flex-start' }}>
        <Txt variant="small" tone="muted">
          No investments recorded yet. Add them under Investments and they can count towards this.
        </Txt>
        <Button title="Add an investment" size="sm" variant="secondary" icon="add" onPress={() => router.push('/investments/new')} />
      </View>
    );
  }
  return (
    <View style={{ gap: space(0.5) }}>
      {list.map((s) => {
        const h = s.holding;
        const mine = shares[h.id] ?? 0;
        // What other goals hold of it, leaving out goals that were deleted.
        const others = Object.entries(sharesOf(h))
          .filter(([g]) => g !== goalId)
          .flatMap(([g, percent]) => {
            const goal = goals.find((x) => x.id === g && !x.deletedAt);
            return goal ? [{ name: goal.name, percent }] : [];
          });
        const taken = others.reduce((a, o) => a + o.percent, 0);
        const worth = s.value ?? s.invested;
        const note = [`${money(worth, { decimals: 'never' })}${s.value === null ? ' at cost' : ''}`, ...others.map((o) => `${o.percent}% in ${o.name}`)].join(' · ');
        const steps = [...new Set([...STEPS, ...(mine > 0 ? [mine] : [])])].sort((a, b) => a - b);
        const over = mine + taken - 100;
        return (
          <View key={h.id}>
            <SwitchRow label={h.name} description={note} value={mine > 0} onChange={(on) => onChange(h.id, on ? 100 - taken || 100 : 0)} />
            {mine > 0 ? (
              <View style={{ gap: space(0.75), paddingBottom: space(1) }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: space(2) }}>
                  {steps.map((p) => (
                    <Chip key={p} compact label={`${p}%`} selected={mine === p} onPress={() => onChange(h.id, p)} />
                  ))}
                </ScrollView>
                {over > 0 ? (
                  <Txt variant="small" tone="warn">
                    Takes {over}% from {others.map((o) => o.name).join(', ')}.
                  </Txt>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
