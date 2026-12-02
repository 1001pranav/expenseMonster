import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { safetyNet } from '@/domain/checkup';
import { formatMonth, monthKey } from '@/domain/dates';
import { lessonHref } from '@/domain/lessons';
import { GOAL_STATUS, goalMeta, goalWorth, planGoal, retirementInputOf } from '@/domain/goals';
import { planRetirement } from '@/domain/retirement';
import { useHoldingSummaries, useMembers, useSelfId, useTable, useToday } from '@/data/hooks';
import { Card, EmptyState, List, ListRow, Pill, ProgressBar, Row, Section, Txt, useMoneyText, type IconName } from '@/ui/components/core';
import { HealthRows } from '@/ui/components/HealthRows';
import { GlassButton, HeroCard, HeroScreen, ON_HERO, ON_HERO_MUTED } from '@/ui/components/Screen';
import { fonts, useTheme } from '@/ui/theme';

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
        iconHue={plan?.status === 'late' ? undefined : '#2457D6'}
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
    <HeroScreen
      title="Goals"
      subtitle="What you’re saving for"
      back
      tabBar={false}
      right={<GlassButton icon="add" label="Add a goal" onPress={() => router.push('/goals/new')} />}
      hero={
        <HeroCard onPress={() => router.push('/risks')} label="Your safety net. See all risks" style={{ gap: 12 }}>
          <Txt variant="section" style={{ color: ON_HERO }}>
            Your safety net
          </Txt>
          <Row gap={1.5} style={{ alignItems: 'flex-start' }}>
            {safety.map((m) => (
              <View key={m.key} style={{ flex: 1, gap: 4, minWidth: 0 }}>
                <Txt style={{ color: ON_HERO, fontSize: 20, lineHeight: 25, fontWeight: fonts.semibold }} numberOfLines={1} adjustsFontSizeToFit>
                  {m.value}
                </Txt>
                <Txt style={{ color: ON_HERO_MUTED, fontSize: 13, lineHeight: 18 }} numberOfLines={2}>
                  {m.label}
                </Txt>
                {m.status !== 'unknown' ? (
                  <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: HERO_STATUS[m.status][0] }}>
                    <Txt style={{ color: HERO_STATUS[m.status][1], fontSize: 12, lineHeight: 16, fontWeight: fonts.semibold }}>{HERO_STATUS[m.status][2]}</Txt>
                  </View>
                ) : null}
              </View>
            ))}
          </Row>
        </HeroCard>
      }
    >
      <Section title="Saving for">
        {open.length ? (
          <List>{open.map(goalRow)}</List>
        ) : (
          <EmptyState icon="flag-outline" title="Nothing to save for yet" body="A child’s fees, a home, a trip, or an emergency fund. Say what it costs and when, and see what it takes each month." action="Add a goal" onAction={() => router.push('/goals/new')} />
        )}
      </Section>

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

      <Section title="What the safety net means">
        <Card>
          <HealthRows metrics={safety} />
        </Card>
        <Txt variant="small" tone="faint" style={{ textAlign: 'center', fontSize: 13 }}>
          Rules of thumb from your own entries, not advice. Estimates; every rate can be changed.
        </Txt>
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
    </HeroScreen>
  );
}

/** Status words on the navy, in light tints that keep 4.5:1. */
const HERO_STATUS = {
  good: ['rgba(111,207,151,0.22)', '#A7F0C6', 'Good'],
  watch: ['rgba(240,184,96,0.24)', '#FFD58C', 'Watch'],
  risk: ['rgba(255,138,128,0.24)', '#FFB4AB', 'At risk'],
} as const;
