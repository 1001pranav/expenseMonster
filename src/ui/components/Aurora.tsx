import { Ionicons } from '@expo/vector-icons';
import { useId, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme, type GradientName } from '../theme';
import type { IconName } from './core';

/**
 * The hero surface (each tab's header, lock screen, onboarding): deep navy lit by a cobalt glow from
 * the top right and a teal one from the lower left. White text sits on the darkest of it at well
 * over 4.5:1, and on the frosted cards (navy at 22% over it) too. `calm` drops the teal glow.
 */
export function Aurora({ variant = 'default' }: { variant?: 'default' | 'calm' }) {
  const { colors } = useTheme();
  const id = useId().replace(/:/g, '');
  // The navy is a plain View, so it always fills its parent; the glows are drawn at the measured size.
  // An SVG sized "100%" kept its first, shorter height on Android when the hero grew under it.
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setSize((s) => (s && Math.abs(s.w - w) < 0.5 && Math.abs(s.h - h) < 0.5 ? s : { w, h }));
  };
  return (
    <View pointerEvents="none" onLayout={onLayout} style={[StyleSheet.absoluteFill, { backgroundColor: colors.heroBase }]}>
      {size ? (
        <Svg width={size.w} height={size.h}>
          <Defs>
            <RadialGradient id={`${id}a`} cx={size.w} cy={0} rx={size.w * 0.9} ry={size.h * 0.6} fx={size.w} fy={0} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={colors.heroGlow} stopOpacity={0.85} />
              <Stop offset="0.6" stopColor={colors.heroGlow} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id={`${id}b`} cx={0} cy={size.h * 0.62} rx={size.w * 0.8} ry={size.h * 0.55} fx={0} fy={size.h * 0.62} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={colors.heroGlow2} stopOpacity={0.45} />
              <Stop offset="0.65" stopColor={colors.heroGlow2} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          {variant === 'calm' ? null : <Rect x={0} y={0} width={size.w} height={size.h} fill={`url(#${id}b)`} />}
          <Rect x={0} y={0} width={size.w} height={size.h} fill={`url(#${id}a)`} />
        </Svg>
      ) : null}
    </View>
  );
}

/** The hero surface with its contour lines: each tab's header. */
export function HeroBackdrop() {
  return (
    <>
      <Aurora />
      <Contours />
    </>
  );
}

/**
 * The faint contour lines over the hero (design D): five bands of nine waves, each wave 16.7 dp to the
 * right of the last, the bands 78 dp apart and alternately offset by half a crest. Drawn on a 390×420
 * board scaled to the width and anchored at the top; the hero clips what runs past its bottom.
 */
const CONTOURS = (() => {
  const depth = [37.4, 41.8, 46.2, 50.6, 39.6];
  const paths: string[] = [];
  depth.forEach((dy, row) => {
    const y = 69 + row * 78;
    const start = row % 2 ? -112.5 : -150;
    for (let i = 0; i < 9; i++) {
      const x = start + (i * 50) / 3;
      let d = `M${x.toFixed(1)} ${y} Q${(x + 37.5).toFixed(1)} ${(y - dy).toFixed(1)} ${(x + 75).toFixed(1)} ${y}`;
      // Crest after crest until the line is well past the right edge (x 540 on the 390 board).
      for (let t = x + 75; t < 540; ) {
        t += 75;
        d += ` T${t.toFixed(1)} ${y}`;
      }
      paths.push(d);
    }
  });
  return paths;
})();

export function Contours() {
  return (
    <Svg pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0 }} width="100%" height={420} viewBox="0 0 390 420" preserveAspectRatio="xMidYMin slice" fill="none">
      {CONTOURS.map((d, i) => (
        <Path key={i} d={d} stroke="#B7C5EE" strokeOpacity={0.18} strokeWidth={0.7} />
      ))}
    </Svg>
  );
}

/** The page behind every screen: plain cool grey. */
export function Backdrop() {
  const { colors } = useTheme();
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} />;
}

/** A diagonal two-colour fill for any rounded shape. Fills its parent. */
export function GradientFill({ from, to }: { from: string; to: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

/**
 * Icon tile. `brand` is the one filled tile (forest, white icon: the + button, the app mark);
 * every other name renders a neutral sage tile with a muted icon, so colour is left for state.
 */
export function GradientTile({
  icon,
  gradient = 'brand',
  colors: pair,
  size = 52,
  radius,
  iconSize,
  style,
  children,
}: {
  icon?: IconName;
  gradient?: GradientName;
  colors?: readonly [string, string];
  size?: number;
  radius?: number;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const filled = gradient === 'brand' || Boolean(pair);
  const bg = pair ? pair[1] : filled ? colors.primary : colors.surfaceAlt;
  const fg = filled ? colors.primaryText : colors.textMuted;
  const r = radius ?? size * 0.3;
  return (
    <View style={[{ width: size, height: size, borderRadius: r, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, style]}>
      {icon ? <Ionicons name={icon} size={iconSize ?? size * 0.46} color={fg} /> : null}
      {children}
    </View>
  );
}

/** The ExpenseMonster mark: a horned monster peeking over the household ledger. Mirrors scripts/brand/mark.js. */
export function BrandMark({ size = 72, color = '#E7ECF8', ink = '#1C3577' }: { size?: number; color?: string; ink?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 4 100 100" accessibilityLabel="ExpenseMonster">
      <Path d="M38 35 C31 31 28 22 30 14 C34 20 40 24 46 28 Z" fill={color} />
      <Path d="M62 35 C69 31 72 22 70 14 C66 20 60 24 54 28 Z" fill={color} />
      <Circle cx={50} cy={46} r={19} fill={color} />
      <Ellipse cx={43} cy={43.5} rx={3.4} ry={4.4} fill={ink} />
      <Ellipse cx={57} cy={43.5} rx={3.4} ry={4.4} fill={ink} />
      <Rect x={22} y={52} width={56} height={34} rx={6} fill="#FFFFFF" />
      <Path d="M31 66 H69 M31 75 H58" stroke={ink} strokeOpacity={0.35} strokeWidth={3} strokeLinecap="round" />
      <Rect x={31} y={47} width={11} height={12} rx={5.5} fill="#C4D2FA" />
      <Rect x={58} y={47} width={11} height={12} rx={5.5} fill="#C4D2FA" />
    </Svg>
  );
}
