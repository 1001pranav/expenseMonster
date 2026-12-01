import { router } from 'expo-router';
import { View } from 'react-native';
import { countable } from '@/domain/goals';
import type { HoldingSummary } from '@/domain/investments';
import type { Goal } from '@/domain/types';
import { Button, Txt, useMoneyText } from './core';
import { SwitchRow } from './forms';
import { space } from '../theme';

/**
 * "Which of your investments count towards this?" One switch per investment still held. An investment
 * counts towards one goal only, so one already in another goal says so, and switching it on moves it.
 */
export function HoldingLinks({
  goalId,
  goals,
  summaries,
  selected,
  onToggle,
}: {
  /** The goal being edited; null while it is new. */
  goalId: string | null;
  goals: Goal[];
  summaries: HoldingSummary[];
  selected: string[];
  onToggle: (holdingId: string) => void;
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
    <View>
      {list.map((s) => {
        const h = s.holding;
        const elsewhere = h.goalId && h.goalId !== goalId ? goals.find((g) => g.id === h.goalId && !g.deletedAt) : undefined;
        const worth = s.value ?? s.invested;
        const note = [s.value === null ? `${money(worth, { decimals: 'never' })} at cost` : money(worth, { decimals: 'never' }), elsewhere ? `now counts towards ${elsewhere.name}` : null].filter(Boolean).join(' · ');
        return <SwitchRow key={h.id} label={h.name} description={note} value={selected.includes(h.id)} onChange={() => onToggle(h.id)} />;
      })}
    </View>
  );
}
