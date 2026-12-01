import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { safetyNet } from '@/domain/checkup';
import { formatMonth, monthKey } from '@/domain/dates';
import { lessonHref } from '@/domain/lessons';
import { GOAL_STATUS, goalMeta, goalWorth, planGoal, retirementInputOf } from '@/domain/goals';
import { planRetirement } from '@/domain/retirement';
import { useHoldingSummaries, useMembers, useSelfId, useTable, useToday } from '@/data/hooks';
import { Button, EmptyState, List, ListRow, Pill, ProgressBar, Section, Txt, useMoneyText, type IconName } from '@/ui/components/core';
import { HealthRows } from '@/ui/components/HealthRows';
import { Screen } from '@/ui/components/Screen';
import { useTheme } from '@/ui/theme';

/** What the household is saving for: retirement, goals with a date, and the safety net underneath them. */
export default function Goals() {
  const { colors } = useTheme();
  const today = useToday();
  const money = useMoneyText();
  const goals = useTable('goals');
  const txns = useTable('transactions');
  const policies = useTable('policies');
  const members = useMembers();
  const selfId = useSelfId();
  const summaries = useHoldingSummaries();
  const [showDone, setShowDone] = useState(false);

  const nameOf = (id: string | null) => (id === null ? null : id === selfId ? 'You' : (members.find((m) => m.id === id)?.name ?? 'Someone'));
  const retirement = goals.filter((g) => g.kind === 'retirement' && !g.closed);
  const rest = goals.filter((g) => g.kind !== 'retirement');
  const open = rest.filter((g) => !g.closed);
  const done = rest.filter((g) => g.closed);
  const safety = safetyNet({ transactions: txns, goals, summaries, policies, members }, today, money);
  const compact = { compact: true } as const;

  const goalRow = (g: (typeof goals)[number]) => {
    const meta = goalMeta(g.kind);
    const w = goalWorth(g, summaries);
    const plan = planGoal(g, w.worth, today);
    const status = plan ? GOAL_STATUS[plan.status] : null;
    const who = members.length > 1 ? nameOf(g.memberId) : null;
    return (
      <ListRow
        key={g.id}
        icon={meta.icon as IconName}
        title={g.name}
        subtitle={
          <View style={{ gap: 6 }}>
            <Txt variant="small" tone="muted" numberOfLines={1}>
              {[plan ? `${money(w.worth, compact)} of ${money(plan.target, compact)}` : money(w.worth, compact), g.targetDate ? `by ${formatMonth(monthKey(g.targetDate))}` : null, who].filter(Boolean).join(' · ')}
            </Txt>
            {plan ? <ProgressBar value={plan.progress} height={4} color={plan.status === 'late' ? colors.expense : colors.primary} /> : null}
          </View>
        }
        right={status ? <Pill label={status.label} tone={status.tone} /> : null}
        chevron
        onPress={() => router.push(`/goals/${g.id}`)}
      />
    );
  };

  return (
    <Screen title="Goals" subtitle="What you’re saving for" back footer={<Button title="Add a goal" icon="add" size="lg" onPress={() => router.push('/goals/new')} />}>
      <Section title="Retirement">
        <List>
          {retirement.map((g) => {
            const input = retirementInputOf(g, goalWorth(g, summaries).worth, today);
            const plan = input ? planRetirement(input) : null;
            const who = members.length > 1 ? nameOf(g.memberId) : null;
            return (
              <ListRow
                key={g.id}
                icon="sunny"
                title={who ? `Retirement · ${who}` : 'Retirement'}
                subtitle={plan && input ? `Retire at ${input.retireAge}: needs ${money(plan.corpus, compact)} (${money(plan.corpusToday, compact)} in today’s money)` : 'Add the details to see what you’d need'}
                right={plan ? <Pill label={plan.onTrack ? 'On track' : 'Short'} tone={plan.onTrack ? 'good' : 'warn'} /> : null}
                chevron
                onPress={() => router.push({ pathname: '/retirement', params: { id: g.id } })}
              />
            );
          })}
          {retirement.length === 0 ? <ListRow icon="sunny" title="Plan your retirement" subtitle="How much you’d need, at any age you choose" chevron onPress={() => router.push('/retirement')} /> : null}
          {retirement.length > 0 && members.length > retirement.length ? <ListRow icon="person-add-outline" title="Plan for someone else" chevron onPress={() => router.push({ pathname: '/retirement', params: { new: '1' } })} /> : null}
        </List>
      </Section>

      <Section title="Goals">
        {open.length ? (
          <List>{open.map(goalRow)}</List>
        ) : (
          <EmptyState icon="flag-outline" title="Nothing to save for yet" body="A child’s fees, a home, a trip, or an emergency fund. Say what it costs and when, and see what it takes each month." action="Add a goal" onAction={() => router.push('/goals/new')} />
        )}
      </Section>

      <Section title="Your safety net">
        <HealthRows metrics={safety} />
        <Txt variant="small" tone="faint">
          Rules of thumb from your own entries, not advice. Add an emergency fund goal and your insurance policies and these fill in.
        </Txt>
        <Button title="See all risks" icon="shield-outline" size="sm" variant="secondary" onPress={() => router.push('/risks')} />
      </Section>

      <Section title="Learn">
        <List>
          <ListRow icon="shield-checkmark-outline" title="Why an emergency fund comes first" subtitle="And how much is enough" chevron onPress={() => router.push(lessonHref('emergency-fund'))} />
          <ListRow icon="school-outline" title="All money lessons" chevron onPress={() => router.push('/learn')} />
        </List>
      </Section>

      {done.length ? (
        <Section title="Done" action={showDone ? 'Hide' : `Show ${done.length}`} onAction={() => setShowDone((v) => !v)}>
          {showDone ? <List>{done.map(goalRow)}</List> : null}
        </Section>
      ) : null}
    </Screen>
  );
}
