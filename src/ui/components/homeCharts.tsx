import { useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { addDays, formatDay, type YMD } from '@/domain/dates';
import { formatINR, spokenINR, type Paise } from '@/domain/money';
import { useStore } from '@/db/store';
import { fonts, space, useTheme } from '../theme';
import { Row, Txt } from './core';

/**
 * The charts on Home's graph cards (HomeGraphs.tsx). Each fills a card's width, keeps its legend in
 * a row above it, and swaps that row for the figures when a bar or day is tapped (tap again to let
 * go), so nothing has to be judged from a bar's height alone.
 */

/** A card's inner width: the screen less the page's and the card's padding. */
const useChartWidth = () => useWindowDimensions().width - space(8);

const useAmount = () => {
  const hidden = useStore((s) => s.settings.hideAmounts);
  return { hidden, amount: (v: Paise) => (hidden ? '₹ ••••' : formatINR(v, { decimals: 'never' })), spoken: (v: Paise) => (hidden ? 'amount hidden' : spokenINR(v)) };
};

/** A legend key: a filled square, an outlined one, a short line, or a dashed line, as its series is drawn. */
export function Key({ color, shape, text, muted }: { color: string; shape: 'square' | 'outline' | 'line' | 'dash'; text: string; muted?: boolean }) {
  return (
    <Row gap={0.75}>
      {shape === 'dash' ? (
        <Svg width={16} height={8}>
          <Line x1={0} x2={16} y1={4} y2={4} stroke={color} strokeWidth={2} strokeDasharray="4 3" />
        </Svg>
      ) : shape === 'line' ? (
        <View style={{ width: 16, height: 2, borderRadius: 1, backgroundColor: color }} />
      ) : (
        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: shape === 'square' ? color : 'transparent', borderWidth: shape === 'outline' ? 2 : 0, borderColor: color }} />
      )}
      <Txt variant="small" tone={muted ? 'muted' : 'default'} style={{ fontSize: 13, lineHeight: 20, fontVariant: ['tabular-nums'] }}>
        {text}
      </Txt>
    </Row>
  );
}

const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * This week as bars, Monday to Sunday, with the same day of last week as a dark tick across each
 * column: the bar under its tick spent less than that day last week. Days still to come have no bar,
 * only last week's tick, so the rest of the week reads as what's usually ahead.
 */
export function WeekBars({ days, today, height = 96 }: { days: { date: YMD; thisWeek: Paise | null; lastWeek: Paise }[]; today: YMD; height?: number }) {
  const { colors } = useTheme();
  const width = useChartWidth();
  const { amount, spoken } = useAmount();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => Math.max(d.thisWeek ?? 0, d.lastWeek)));
  const scale = (v: Paise) => (Math.max(0, v) / max) * (height - 6);
  const col = width / days.length;
  const sel = active !== null ? days[active] : null;
  return (
    <View style={{ gap: 6 }}>
      {sel && active !== null ? (
        <Row gap={1.5} style={{ minHeight: 20 }}>
          <Txt variant="small" tone="muted" style={{ fontSize: 13 }}>
            {SHORT[active]} {formatDay(sel.date)}
          </Txt>
          <Key color={colors.primary} shape="square" text={sel.thisWeek === null ? '–' : amount(sel.thisWeek)} />
          <Key color={colors.textMuted} shape="line" text={`last week ${amount(sel.lastWeek)}`} />
        </Row>
      ) : (
        <Row gap={2} style={{ minHeight: 20 }}>
          <Key color={colors.primary} shape="square" text="This week" muted />
          <Key color={colors.textMuted} shape="line" text="Last week" muted />
        </Row>
      )}
      <View style={{ flexDirection: 'row', height, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {days.map((d, i) => {
          const tick = Math.min(30, col - 6);
          return (
            <Pressable
              key={d.date}
              onPress={() => setActive(active === i ? null : i)}
              accessibilityRole="button"
              accessibilityLabel={`${LONG[i]} ${formatDay(d.date)}: ${d.thisWeek === null ? 'still to come' : spoken(Math.max(0, d.thisWeek))}, last ${LONG[i]} ${spoken(Math.max(0, d.lastWeek))}`}
              style={{ flex: 1, height, opacity: active !== null && active !== i ? 0.45 : 1 }}
            >
              {d.thisWeek !== null && d.thisWeek > 0 ? (
                <View style={{ position: 'absolute', bottom: 0, left: (col - 18) / 2, width: 18, height: Math.max(3, scale(d.thisWeek)), borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: colors.primary }} />
              ) : null}
              {d.lastWeek > 0 ? (
                // A ring of card colour keeps the tick readable where it crosses its bar.
                <View style={{ position: 'absolute', left: (col - tick - 3) / 2, bottom: scale(d.lastWeek) - 2.5, width: tick + 3, height: 5, borderRadius: 2.5, backgroundColor: colors.glass, justifyContent: 'center', alignItems: 'center' }}>
                  <View style={{ width: tick, height: 2, borderRadius: 1, backgroundColor: colors.textMuted }} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {days.map((d, i) => (
          <Txt key={d.date} variant="caption" tone={d.date === today ? 'default' : 'faint'} numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontWeight: d.date === today ? fonts.bold : undefined }}>
            {d.date === today ? 'Today' : SHORT[i]}
          </Txt>
        ))}
      </View>
    </View>
  );
}

/**
 * Spending added up day by day across a budget period: this one so far (solid, softly filled),
 * beside the previous one (dashed grey) and under the budget (a dotted line, labelled on the
 * chart). Day i of both periods lines up, so the gap at today's dot is "more or less than by this
 * day last month". Tap a day to read both; tap it again to let go.
 */
export function PaceChart({
  now,
  before,
  days,
  budget,
  start,
  names,
  height = 148,
}: {
  /** This period added up to each day so far: index 0 is its first day, the last is today. */
  now: number[];
  /** The previous period added up the same way; empty to leave it out. */
  before: number[];
  /** Days in this period: the length of the axis. */
  days: number;
  budget: number | null;
  /** This period's first day. */
  start: YMD;
  /** This period and the previous one, as the legend names them ("December", "November"). */
  names: [string, string];
  height?: number;
}) {
  const { colors } = useTheme();
  const width = useChartWidth();
  const { hidden } = useAmount();
  const [active, setActive] = useState<number | null>(null);
  if (!now.length) return null;
  const chartH = height - 22;
  const last = now.length - 1;
  const prev = before.slice(0, days);
  const top = Math.max(1, budget ?? 0, ...now, ...prev) * 1.12;
  const step = (width - 12) / Math.max(1, days - 1);
  const x = (i: number) => 6 + i * step;
  const y = (v: number) => chartH - (Math.max(0, v) / top) * (chartH - 4);
  const path = (pts: number[]) => pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const line = path(now);
  const area = `${line} L${x(last).toFixed(1)} ${chartH} L${x(0).toFixed(1)} ${chartH} Z`;
  const amount = (v: number) => (hidden ? '₹ ••••' : formatINR(v, { compact: true }));
  // "Today" sits under its dot; the first and last day's labels give way when it comes near them.
  const todayX = Math.min(width - 24, Math.max(24, x(last)));
  const sel = active !== null && active < days ? active : null;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${names[0]} so far, added up day by day${prev.length ? `, beside ${names[1]}` : ''}${budget ? ', under the budget' : ''}`}
      style={{ gap: 6 }}
    >
      {sel !== null ? (
        <Row gap={1.5} style={{ minHeight: 20 }}>
          <Txt variant="small" tone="muted" style={{ fontSize: 13 }}>
            {formatDay(addDays(start, sel))}
          </Txt>
          {/* A day still to come has no figure yet: a dash, as the week's bars show it. */}
          <Key color={colors.primary} shape="line" text={sel <= last ? amount(now[sel]) : '–'} />
          {prev.length ? <Key color={colors.borderStrong} shape="dash" text={sel < prev.length ? amount(prev[sel]) : '–'} /> : null}
        </Row>
      ) : (
        <Row gap={2} style={{ minHeight: 20 }}>
          <Key color={colors.primary} shape="line" text={names[0]} muted />
          {prev.length ? <Key color={colors.borderStrong} shape="dash" text={names[1]} muted /> : null}
        </Row>
      )}
      <View>
        <Svg width={width} height={height}>
          <Line x1={0} x2={width} y1={chartH + 0.5} y2={chartH + 0.5} stroke={colors.border} strokeWidth={1} />
          {budget ? <Line x1={0} x2={width} y1={y(budget)} y2={y(budget)} stroke={colors.textFaint} strokeWidth={1} strokeDasharray="2 2" /> : null}
          {prev.length > 1 ? <Path d={path(prev)} stroke={colors.borderStrong} strokeWidth={2} strokeDasharray="4 3" fill="none" strokeLinejoin="round" /> : null}
          <Path d={area} fill={colors.primary} fillOpacity={0.12} />
          <Path d={line} stroke={colors.primary} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {sel !== null ? <Line x1={x(sel)} x2={x(sel)} y1={0} y2={chartH} stroke={colors.borderStrong} strokeWidth={1} /> : null}
          {sel !== null && sel < prev.length ? <Circle cx={x(sel)} cy={y(prev[sel])} r={4} fill={colors.elevated} stroke={colors.borderStrong} strokeWidth={2} /> : null}
          {sel !== null && sel < last ? <Circle cx={x(sel)} cy={y(now[sel])} r={4} fill={colors.elevated} stroke={colors.primary} strokeWidth={2} /> : null}
          <Circle cx={x(last)} cy={y(now[last])} r={5} fill={colors.elevated} stroke={colors.primary} strokeWidth={2.5} />
          {Array.from({ length: days }, (_, i) => (
            <Rect key={i} x={x(i) - step / 2} y={0} width={step} height={height} fill="transparent" onPress={() => setActive(sel === i ? null : i)} />
          ))}
        </Svg>
        {budget ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: Math.max(0, y(budget) - 18) }}>
            <Txt variant="caption" tone="faint">
              {hidden ? 'Budget' : `Budget ${formatINR(budget, { compact: true })}`}
            </Txt>
          </View>
        ) : null}
      </View>
      <View style={{ width, height: 16, marginTop: -20 }}>
        {x(last) > 72 ? (
          <Txt variant="caption" tone="faint" style={{ position: 'absolute', left: 0 }}>
            {formatDay(start)}
          </Txt>
        ) : null}
        <Txt variant="caption" style={{ position: 'absolute', left: todayX - 24, width: 48, textAlign: 'center', fontWeight: fonts.bold }}>
          Today
        </Txt>
        {x(last) < width - 72 ? (
          <Txt variant="caption" tone="faint" style={{ position: 'absolute', right: 0 }}>
            {formatDay(addDays(start, days - 1))}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Money in and money out for a few periods: what came in as an outlined bar, what was spent as a
 * solid one beside it, so the pair reads by shape as well as colour. The last pair is the period
 * still running.
 */
export function InOutBars({ periods, height = 96 }: { periods: { key: string; label: string; income: Paise; expense: Paise; current?: boolean }[]; height?: number }) {
  const { colors } = useTheme();
  const { amount, spoken } = useAmount();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...periods.map((p) => Math.max(p.income, p.expense)));
  const scale = (v: Paise) => (Math.max(0, v) / max) * (height - 6);
  const sel = active !== null ? periods[active] : null;
  return (
    <View style={{ gap: 6 }}>
      {sel ? (
        <Row gap={1.5} style={{ minHeight: 20 }}>
          <Txt variant="small" tone="muted" style={{ fontSize: 13 }}>
            {sel.label}
          </Txt>
          <Key color={colors.income} shape="outline" text={amount(sel.income)} />
          <Key color={colors.primary} shape="square" text={amount(sel.expense)} />
        </Row>
      ) : (
        <Row gap={2} style={{ minHeight: 20 }}>
          <Key color={colors.income} shape="outline" text="Came in" muted />
          <Key color={colors.primary} shape="square" text="Spent" muted />
        </Row>
      )}
      <View style={{ flexDirection: 'row', height, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {periods.map((p, i) => (
          <Pressable
            key={p.key}
            onPress={() => setActive(active === i ? null : i)}
            accessibilityRole="button"
            accessibilityLabel={`${p.label}${p.current ? ' so far' : ''}: came in ${spoken(p.income)}, spent ${spoken(p.expense)}`}
            style={{ flex: 1, height, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2, opacity: active !== null && active !== i ? 0.45 : 1 }}
          >
            <View style={{ width: 14, height: p.income > 0 ? Math.max(4, scale(p.income)) : 0, borderWidth: p.income > 0 ? 2 : 0, borderBottomWidth: 0, borderColor: colors.income, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
            <View style={{ width: 14, height: p.expense > 0 ? Math.max(3, scale(p.expense)) : 0, backgroundColor: colors.primary, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {periods.map((p) => (
          <Txt key={p.key} variant="caption" tone={p.current ? 'default' : 'faint'} numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontWeight: p.current ? fonts.bold : undefined }}>
            {p.label}
          </Txt>
        ))}
      </View>
    </View>
  );
}
