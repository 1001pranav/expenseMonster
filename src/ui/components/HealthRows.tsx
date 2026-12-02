import { View } from 'react-native';
import type { HealthStatus } from '@/domain/health';
import { fonts, space, useTheme } from '../theme';
import { Row, Txt } from './core';

export interface HealthRow {
  key: string;
  label: string;
  value: string;
  status: HealthStatus;
  reason: string;
}

/**
 * "How am I doing on X?" rows: a dot, the name and figure, a word for the status (colour is never the
 * only cue) and one sentence saying what it is based on. The same look as "Am I in good shape?" on Insights.
 */
export function HealthRows({ metrics }: { metrics: HealthRow[] }) {
  const { colors } = useTheme();
  const dot = { good: colors.good, watch: colors.warn, risk: colors.expense, unknown: colors.border };
  return (
    <View style={{ gap: space(1.5) }}>
      {metrics.map((m) => (
        <Row key={m.key} gap={1.25} style={{ alignItems: 'flex-start' }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: dot[m.status] }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={1} style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Txt variant="bodyStrong" style={{ flexShrink: 1 }}>
                {m.label}
                {m.status === 'unknown' ? '' : `: ${m.value}`}
              </Txt>
              {m.status === 'unknown' ? null : (
                <Txt variant="caption" tone={m.status === 'good' ? 'good' : m.status === 'watch' ? 'warn' : 'expense'} style={{ fontWeight: fonts.semibold }}>
                  {m.status === 'good' ? 'Good' : m.status === 'watch' ? 'Watch' : 'At risk'}
                </Txt>
              )}
            </Row>
            <Txt variant="small" tone="muted">
              {m.reason}
            </Txt>
          </View>
        </Row>
      ))}
    </View>
  );
}
