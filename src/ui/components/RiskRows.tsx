import { router } from 'expo-router';
import { View } from 'react-native';
import { lessonHref } from '@/domain/lessons';
import { AREA_LABEL, LEVEL_WORD, type Risk, type RiskLevel } from '@/domain/risks';
import { fonts, space, useTheme } from '../theme';
import { Button, Row, Txt } from './core';

/**
 * What was found, why it matters, and what to do about it: one row per risk. A dot, the name and a word
 * for how it stands, then what the app saw (with the figures), then the reason, then the actions.
 */
export function RiskRows({ risks, compact }: { risks: Risk[]; compact?: boolean }) {
  const { colors } = useTheme();
  const dot: Record<RiskLevel, string> = { high: colors.expense, medium: colors.warn, low: colors.textFaint, ok: colors.good, unknown: colors.border };
  const tone = { high: 'expense', medium: 'warn', low: 'muted', ok: 'good', unknown: 'muted' } as const;
  return (
    <View style={{ gap: space(2) }}>
      {risks.map((r) => (
        <Row key={r.id} gap={1.25} style={{ alignItems: 'flex-start' }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: dot[r.level] }} />
          <View style={{ flex: 1, gap: 4 }}>
            <Row gap={1} style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Txt variant="bodyStrong" style={{ flexShrink: 1 }}>
                {r.title}
              </Txt>
              <Txt variant="caption" tone={tone[r.level]} style={{ fontWeight: fonts.semibold }}>
                {LEVEL_WORD[r.level]}
              </Txt>
            </Row>
            <Txt variant="caption" tone="faint">
              {AREA_LABEL[r.area]}
            </Txt>
            <Txt variant="small">{r.found}</Txt>
            {compact ? null : (
              <Txt variant="small" tone="muted">
                {r.why}
              </Txt>
            )}
            {!compact && (r.action || r.lesson) ? (
              <Row gap={1} wrap style={{ marginTop: 4 }}>
                {r.action ? <Button title={r.action.label} size="sm" variant="secondary" onPress={() => router.push(r.action!.href as never)} /> : null}
                {r.lesson ? <Button title="Learn why" size="sm" variant="ghost" icon="book-outline" onPress={() => router.push(lessonHref(r.lesson!))} /> : null}
              </Row>
            ) : null}
          </View>
        </Row>
      ))}
    </View>
  );
}
