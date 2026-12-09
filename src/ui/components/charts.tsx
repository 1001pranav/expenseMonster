import { useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Defs, LinearGradient, Stop } from 'react-native-svg';
import { addDays, formatDay, type YMD } from '@/domain/dates';
import { formatINR, spokenINR, type Paise } from '@/domain/money';
import { useStore } from '@/db/store';
import { fonts, radius, space, useTheme } from '../theme';
import { Money, Row, Txt } from './core';

/** Hand-rolled SVG charts: small, themeable, no extra native dependency. */

export function ProgressRing({ value, size = 120, stroke = 12, color, trackColor, children }: { value: number; size?: number; stroke?: number; color?: string; trackColor?: string; children?: React.ReactNode }) {
  const { colors } = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={trackColor ?? colors.chartTrack} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color ?? colors.primary}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

export interface Slice {
  key: string;
  label: string;
  value: number;
  color: string;
}

function arcPath(cx: number, cy: number, r: number, start: number, end: number) {
  const s = { x: cx + r * Math.cos(start), y: cy + r * Math.sin(start) };
  const e = { x: cx + r * Math.cos(end), y: cy + r * Math.sin(end) };
  const large = end - start > Math.PI ? 1 : 0;
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 1 ${e.x} ${e.y}`;
}

/**
 * A ring split into a few parts (fold the rest into one grey "N more" slice first), the total in
 * the middle and a list beside it giving each part's full amount, so nobody has to judge an arc.
 * The list drops under the ring on a phone too narrow for both. Tap a row to open that part.
 */
export function Donut({ slices, size: sizeProp, stroke: strokeProp, onSelect, centerLabel = 'Total' }: { slices: Slice[]; size?: number; stroke?: number; onSelect?: (key: string) => void; centerLabel?: string }) {
  const { colors } = useTheme();
  const { width: screen } = useWindowDimensions();
  const hidden = useStore((s) => s.settings.hideAmounts);
  // A smaller ring on a narrow phone leaves the names beside it room ("Food & dining" at 360 dp).
  const size = sizeProp ?? (screen < 380 ? 104 : 120);
  const stroke = strokeProp ?? Math.round(size * 0.15);
  const total = slices.reduce((a, s) => a + s.value, 0);
  const r = (size - stroke) / 2;
  // A 2 dp gap of card between neighbouring slices.
  const gap = slices.length > 1 ? 2 / r : 0;
  // Card content is the screen less 64 dp; the list needs about 150 dp beside the ring.
  const stacked = screen - space(8) - size - space(2) < 150;
  let angle = -Math.PI / 2;

  return (
    <View style={stacked ? { gap: space(1), alignItems: 'center' } : { flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.chartTrack} strokeWidth={stroke} fill="none" />
          {total > 0 &&
            slices.map((s) => {
              const sweep = (Math.max(0, s.value) / total) * Math.PI * 2;
              const start = angle + gap / 2;
              const end = angle + sweep - gap / 2;
              angle += sweep;
              if (sweep >= Math.PI * 2 - 0.001) return <Circle key={s.key} cx={size / 2} cy={size / 2} r={r} stroke={s.color} strokeWidth={stroke} fill="none" />;
              if (end <= start) return null;
              return <Path key={s.key} d={arcPath(size / 2, size / 2, r, start, end)} stroke={s.color} strokeWidth={stroke} strokeLinecap="butt" fill="none" />;
            })}
        </Svg>
        <View style={{ alignItems: 'center', maxWidth: size - stroke * 2 - 8 }}>
          <Txt variant="caption" tone="muted" numberOfLines={1}>
            {centerLabel}
          </Txt>
          <Money value={total} variant="h3" compact />
        </View>
      </View>
      <View style={stacked ? { alignSelf: 'stretch' } : { flex: 1, minWidth: 0 }}>
        {slices.map((s) => {
          const share = total ? Math.round((s.value / total) * 100) : 0;
          return (
            <Pressable
              key={s.key}
              onPress={onSelect ? () => onSelect(s.key) : undefined}
              disabled={!onSelect}
              accessibilityRole={onSelect ? 'button' : undefined}
              accessibilityLabel={`${s.label}, ${hidden ? 'amount hidden' : spokenINR(s.value)}, ${share} percent`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, opacity: pressed ? 0.6 : 1 })}
            >
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
              <Txt variant="small" style={{ flex: 1 }} numberOfLines={1}>
                {s.label}
              </Txt>
              <Money value={s.value} variant="small" decimals="never" fit="tight" style={{ fontWeight: fonts.semibold }} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Ranked horizontal bars: one row per slice, biggest first, each with its share of the total.
 * Easier to compare than donut arcs, and every slice stays visible and tappable.
 */
export function RankedBars({ slices, onSelect, initial = 6 }: { slices: Slice[]; onSelect?: (key: string) => void; initial?: number }) {
  const { colors } = useTheme();
  const [all, setAll] = useState(false);
  const total = slices.reduce((a, s) => a + s.value, 0);
  const max = Math.max(1, ...slices.map((s) => s.value));
  const shown = all ? slices : slices.slice(0, initial);
  return (
    <View style={{ gap: space(1.5) }}>
      {shown.map((s) => {
        const share = total ? Math.round((s.value / total) * 100) : 0;
        return (
          <Pressable
            key={s.key}
            onPress={onSelect ? () => onSelect(s.key) : undefined}
            disabled={!onSelect}
            accessibilityRole={onSelect ? 'button' : undefined}
            accessibilityLabel={`${s.label} ${formatINR(s.value)}, ${share} percent`}
            style={({ pressed }) => ({ gap: 6, opacity: pressed ? 0.6 : 1 })}
          >
            <Row gap={1}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
              <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                {s.label}
              </Txt>
              <Money value={s.value} variant="bodyStrong" decimals="never" />
              <Txt variant="small" tone="muted" style={{ width: 40, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                {share}%
              </Txt>
            </Row>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.chartTrack, overflow: 'hidden' }}>
              <View style={{ width: `${(s.value / max) * 100}%`, height: 8, borderRadius: 4, backgroundColor: s.color }} />
            </View>
          </Pressable>
        );
      })}
      {slices.length > initial ? (
        <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
          <Txt variant="small" tone="primary">
            {all ? 'Show fewer' : `Show all ${slices.length} categories`}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

export interface BarDatum {
  key: string;
  /** Axis label; keep it short (e.g. "Oct"). */
  label: string;
  /** Shown above the chart when the bar is tapped, e.g. "Oct 2026". Defaults to the label. */
  tooltip?: string;
  /** One per series; null for a value that doesn't exist yet (a day still to come), shown as a dash. */
  values: (number | null)[];
}

/**
 * Grouped (or single) vertical bars with tap-to-inspect. `current` marks one bar's label as now
 * ("Today") without dimming the others, as `highlightLast` does.
 */
export function Bars({ data, colors: seriesColors, height = 160, legend, highlightLast, current }: { data: BarDatum[]; colors: string[]; height?: number; legend?: string[]; highlightLast?: boolean; current?: number }) {
  const { colors } = useTheme();
  const { width: screen } = useWindowDimensions();
  const hidden = useStore((s) => s.settings.hideAmounts);
  const width = screen - space(8);
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.flatMap((d) => d.values.map((v) => v ?? 0)));
  const groupW = width / Math.max(data.length, 1);
  const series = data[0]?.values.length ?? 1;
  const barW = Math.min(18, (groupW * 0.7) / series);
  const chartH = height - 22;
  // Keep axis labels readable: at most ~8 across the chart, counted back from the newest bar so it is always labelled.
  const labelStep = Math.max(1, Math.ceil(data.length / 8));
  const labelled = (i: number) => (data.length - 1 - i) % labelStep === 0;

  return (
    <View style={{ gap: 8 }}>
      {active !== null && data[active] ? (
        <Row gap={1.5} style={{ minHeight: 20 }}>
          <Txt variant="small" tone="muted">
            {data[active].tooltip ?? data[active].label}
          </Txt>
          {data[active].values.map((v, i) => (
            <Row key={i} gap={0.5}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: seriesColors[i] }} />
              <Txt variant="small">{v === null ? '–' : hidden ? '••••' : formatINR(v, { compact: true })}</Txt>
            </Row>
          ))}
        </Row>
      ) : legend ? (
        <Row gap={1.5} style={{ minHeight: 20 }}>
          {legend.map((l, i) => (
            <Row key={l} gap={0.5}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: seriesColors[i] }} />
              <Txt variant="small" tone="muted">
                {l}
              </Txt>
            </Row>
          ))}
        </Row>
      ) : (
        <View style={{ minHeight: 20 }} />
      )}
      <Svg width={width} height={height}>
        <Line x1={0} x2={width} y1={chartH} y2={chartH} stroke={colors.border} strokeWidth={1} />
        {data.map((d, gi) => {
          const x0 = gi * groupW + (groupW - barW * series - (series - 1) * 3) / 2;
          const dim = (active !== null && active !== gi) || (highlightLast && active === null && gi !== data.length - 1);
          return (
            <G key={d.key} opacity={dim ? 0.45 : 1}>
              {d.values.map((value, si) => {
                const v = value ?? 0;
                const h = Math.max(v > 0 ? 3 : 0, (v / max) * (chartH - 6));
                return <Rect key={si} x={x0 + si * (barW + 3)} y={chartH - h} width={barW} height={h} rx={Math.min(5, barW / 2)} fill={seriesColors[si]} />;
              })}
              <Rect x={gi * groupW} y={0} width={groupW} height={height} fill="transparent" onPress={() => setActive(active === gi ? null : gi)} />
            </G>
          );
        })}
      </Svg>
      <View style={{ width, height: 16, marginTop: -20 }}>
        {data.map((d, i) =>
          labelled(i) || active === i ? (
            <Txt key={d.key} variant="caption" tone={active === i || current === i ? 'default' : 'faint'} style={{ position: 'absolute', left: i * groupW + groupW / 2 - 24, width: 48, textAlign: 'center', fontWeight: current === i ? fonts.bold : undefined }} numberOfLines={1}>
              {d.label}
            </Txt>
          ) : null,
        )}
      </View>
    </View>
  );
}

/** Line chart with soft area fill, used for bill trends, usage and net-worth. */
export function LineChart({ points, labels, height = 150, color, format = (v: number) => formatINR(v, { compact: true }) }: { points: number[]; labels: string[]; height?: number; color?: string; format?: (v: number) => string }) {
  const { colors } = useTheme();
  const { width: screen } = useWindowDimensions();
  const hidden = useStore((s) => s.settings.hideAmounts);
  const width = screen - space(8);
  const [active, setActive] = useState<number | null>(null);
  const stroke = color ?? colors.primary;
  if (points.length < 2) {
    return (
      <Txt variant="small" tone="muted">
        Not enough history yet.
      </Txt>
    );
  }
  const min = Math.min(...points, 0);
  const max = Math.max(...points, 1);
  const chartH = height - 24;
  const x = (i: number) => (i / (points.length - 1)) * (width - 12) + 6;
  const y = (v: number) => chartH - ((v - min) / (max - min || 1)) * (chartH - 12) - 6;
  const d = points.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${y(p)}`).join(' ');
  const area = `${d} L ${x(points.length - 1)} ${chartH} L ${x(0)} ${chartH} Z`;
  const shown = active ?? points.length - 1;

  return (
    <View style={{ gap: 6 }}>
      <Row gap={1}>
        <Txt variant="small" tone="muted">
          {labels[shown]}
        </Txt>
        <Txt variant="bodyStrong">{hidden ? '••••' : format(points[shown])}</Txt>
      </Row>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={stroke} stopOpacity={0.28} />
            <Stop offset="1" stopColor={stroke} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {min < 0 ? <Line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke={colors.border} strokeDasharray="4 4" /> : null}
        <Path d={area} fill="url(#area)" />
        <Path d={d} stroke={stroke} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={x(shown)} cy={y(points[shown])} r={5} fill={colors.elevated} stroke={stroke} strokeWidth={2.5} />
        {points.map((_, i) => (
          <Rect key={i} x={x(i) - width / points.length / 2} y={0} width={width / points.length} height={height} fill="transparent" onPress={() => setActive(i)} />
        ))}
      </Svg>
      <Row style={{ justifyContent: 'space-between', marginTop: -18 }}>
        <Txt variant="caption" tone="faint">
          {labels[0]}
        </Txt>
        <Txt variant="caption" tone="faint">
          {labels[labels.length - 1]}
        </Txt>
      </Row>
    </View>
  );
}

/** A legend key: a dot, or a short line drawn the way its series is (dashed, dotted). */
function Key({ color, dash, text, muted }: { color: string; dash?: string; text: string; muted?: boolean }) {
  return (
    <Row gap={0.75}>
      {dash ? (
        <Svg width={16} height={8}>
          <Line x1={0} x2={16} y1={4} y2={4} stroke={color} strokeWidth={2} strokeDasharray={dash} />
        </Svg>
      ) : (
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      )}
      <Txt variant="small" tone={muted ? 'muted' : 'default'} style={{ fontVariant: ['tabular-nums'] }}>
        {text}
      </Txt>
    </Row>
  );
}

/**
 * Spending added up day by day across a budget period: this one so far (solid, softly filled),
 * beside the previous one (dashed grey) and under the budget (a dotted line, labelled on the
 * chart). Day i of both periods lines up, so the gap at today's dot is "more or less than by this
 * day last month". Tap a day to read both; tap it again to let go.
 */
export function PaceChart({ now, before, days, budget, start, names, height = 150 }: {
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
  const { width: screen } = useWindowDimensions();
  const hidden = useStore((s) => s.settings.hideAmounts);
  const [active, setActive] = useState<number | null>(null);
  if (!now.length) return null;
  const width = screen - space(8);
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
      style={{ gap: 8 }}
    >
      {sel !== null ? (
        <Row gap={1.5} style={{ minHeight: 20 }}>
          <Txt variant="small" tone="muted">
            {formatDay(addDays(start, sel))}
          </Txt>
          {/* A day still to come has no figure yet: a dash, as the week's bars show it. */}
          <Key color={colors.primary} text={sel <= last ? amount(now[sel]) : '–'} />
          {prev.length ? <Key color={colors.borderStrong} dash="4 3" text={sel < prev.length ? amount(prev[sel]) : '–'} /> : null}
        </Row>
      ) : (
        <Row gap={1.5} style={{ minHeight: 20 }}>
          <Key color={colors.primary} text={names[0]} muted />
          {prev.length ? <Key color={colors.borderStrong} dash="4 3" text={names[1]} muted /> : null}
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

/** GitHub-style calendar of daily spend for one month. */
export function HeatCalendar({ days, color }: { days: { date: string; amount: Paise }[]; color?: string }) {
  const { colors } = useTheme();
  const { width: screen } = useWindowDimensions();
  const hidden = useStore((s) => s.settings.hideAmounts);
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.amount));
  const first = days.length ? new Date(`${days[0].date}T12:00:00`).getDay() : 0;
  const offset = (first + 6) % 7; // Monday first
  const cell = Math.floor((screen - space(8) - 6 * 6) / 7);
  const cells = [...Array.from({ length: offset }, () => null), ...days];
  const tint = color ?? colors.expense;
  const sel = active !== null ? days[active] : null;
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="small" tone="muted" style={{ minHeight: 18 }}>
        {sel ? `${Number(sel.date.slice(8))} · ${hidden ? '₹ ••••' : formatINR(sel.amount)}` : 'Tap a day'}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <Txt key={i} variant="caption" tone="faint" style={{ width: cell, textAlign: 'center' }}>
            {d}
          </Txt>
        ))}
        {cells.map((d, i) => {
          if (!d) return <View key={`e${i}`} style={{ width: cell, height: cell }} />;
          const idx = i - offset;
          const intensity = d.amount / max;
          return (
            <Pressable
              key={d.date}
              onPress={() => setActive(idx)}
              accessibilityLabel={`${d.date} ${formatINR(d.amount)}`}
              style={{
                width: cell,
                height: cell,
                borderRadius: radius.sm - 2,
                backgroundColor: d.amount ? tint : colors.chartTrack,
                opacity: d.amount ? 0.2 + intensity * 0.8 : 1,
                borderWidth: active === idx ? 2 : 0,
                borderColor: colors.text,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Txt variant="caption" style={{ color: d.amount && intensity > 0.5 ? '#fff' : colors.textMuted }}>
                {Number(d.date.slice(8))}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
