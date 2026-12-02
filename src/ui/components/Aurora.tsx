import { Ionicons } from '@expo/vector-icons';
import { useId, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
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
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <RadialGradient id={`${id}a`} cx="100%" cy="0%" rx="90%" ry="60%" fx="100%" fy="0%">
          <Stop offset="0" stopColor={colors.heroGlow} stopOpacity={0.85} />
          <Stop offset="0.6" stopColor={colors.heroGlow} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={`${id}b`} cx="0%" cy="62%" rx="80%" ry="55%" fx="0%" fy="62%">
          <Stop offset="0" stopColor={colors.heroGlow2} stopOpacity={0.45} />
          <Stop offset="0.65" stopColor={colors.heroGlow2} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width="100%" height="100%" fill={colors.heroBase} />
      {variant === 'calm' ? null : <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id}b)`} />}
      <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id}a)`} />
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
