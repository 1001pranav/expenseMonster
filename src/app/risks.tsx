import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { describeRisks, type Risk, type RiskLevel } from '@/domain/risks';
import { lessonHref } from '@/domain/lessons';
import { Button, Card, Section, Txt } from '@/ui/components/core';
import { RiskRows } from '@/ui/components/RiskRows';
import { Screen } from '@/ui/components/Screen';
import { useRiskReport } from '@/ui/hooks/useRiskReport';
import { space } from '@/ui/theme';

const GROUPS: { level: RiskLevel; title: string }[] = [
  { level: 'high', title: 'Needs attention' },
  { level: 'medium', title: 'Worth a look' },
  { level: 'low', title: 'Worth knowing' },
  { level: 'unknown', title: 'Can’t check yet' },
];

/**
 * What could hurt the household's finances, found from what the app holds: with the figures it saw, why it
 * matters and what to do. No single score: a precise-looking number would rest on guesses.
 */
export default function Risks() {
  const report = useRiskReport();
  const [showOk, setShowOk] = useState(false);
  const by = (level: RiskLevel): Risk[] => report.risks.filter((r) => r.level === level);
  const ok = by('ok');

  return (
    <Screen title="Risk check" subtitle="What could hurt, and what to do" back>
      <View style={{ gap: space(0.75), paddingHorizontal: 4 }}>
        <Txt>{describeRisks(report)}</Txt>
        <Txt variant="small" tone="muted">
          Worked out from what you have entered. It is a prompt to look, not a verdict.
        </Txt>
      </View>

      {GROUPS.map(({ level, title }) =>
        by(level).length ? (
          <Section key={level} title={`${title} · ${by(level).length}`}>
            <RiskRows risks={by(level)} />
          </Section>
        ) : null,
      )}

      {ok.length ? (
        <Section title={`Looks fine · ${ok.length}`} action={showOk ? 'Hide' : 'Show'} onAction={() => setShowOk((v) => !v)}>
          {showOk ? <RiskRows risks={ok} compact /> : null}
        </Section>
      ) : null}

      <Section title="What this can’t see">
        <Card tone="alt" style={{ gap: space(0.75) }}>
          {report.blind.map((b) => (
            <Txt key={b} variant="small" tone="muted">
              • {b}
            </Txt>
          ))}
          <Txt variant="small" style={{ marginTop: 4 }}>
            So a clean check is not a clear future.
          </Txt>
        </Card>
        <Button title="Read: know your financial risks" variant="secondary" size="sm" icon="book-outline" onPress={() => router.push(lessonHref('financial-risks'))} />
      </Section>
    </Screen>
  );
}
