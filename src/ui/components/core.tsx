import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Children, type ComponentProps, type ReactNode } from 'react';
import {
  useWindowDimensions,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { formatINR, spokenINR, type FormatOptions, type Paise } from '@/domain/money';
import { useStore } from '@/db/store';
import { fonts, radius, shade, shadow, space, type, useTheme, type Colors, type TypeVariant } from '../theme';
import { Aurora, GradientTile } from './Aurora';

export type IconName = ComponentProps<typeof Ionicons>['name'];
type Tone = 'default' | 'muted' | 'faint' | 'primary' | 'good' | 'income' | 'expense' | 'warn' | 'info' | 'inverse';

const toneColor = (c: Colors, tone: Tone) =>
  ({
    default: c.text,
    muted: c.textMuted,
    faint: c.textFaint,
    primary: c.primary,
    good: c.goodText,
    income: c.incomeText,
    expense: c.expenseText,
    warn: c.warnText,
    info: c.infoText,
    inverse: c.primaryText,
  })[tone];

export function Txt({ variant = 'body', tone = 'default', style, ...rest }: TextProps & { variant?: TypeVariant; tone?: Tone }) {
  const { colors } = useTheme();
  return <Text {...rest} maxFontSizeMultiplier={1.6} style={[type[variant], { color: toneColor(colors, tone) }, style]} />;
}

/** Formatter for amounts inside sentences and labels; honours "hide amounts" like <Money>. */
export function useMoneyText() {
  const hidden = useStore((s) => s.settings.hideAmounts);
  return (paise: Paise, opts?: FormatOptions) => (hidden ? '₹ ••••' : formatINR(paise, opts));
}

export function Money({
  value,
  variant = 'bodyStrong',
  tone,
  colorBySign,
  style,
  fit,
  ...opts
}: {
  value: Paise;
  variant?: TypeVariant;
  tone?: Tone;
  colorBySign?: boolean;
  style?: StyleProp<TextStyle>;
  /** Switch to lakh/crore notation when the full figure won't fit (narrow phones, big numbers). */
  fit?: 'narrow' | 'tight';
} & FormatOptions) {
  const hidden = useStore((s) => s.settings.hideAmounts);
  const { width } = useWindowDimensions();
  // tight: a third of the screen (stat columns); narrow: about half (hero numbers).
  const limit = fit === 'tight' ? (width < 400 ? 1_00_000_00 : 10_00_000_00) : fit === 'narrow' ? (width < 360 ? 10_00_000_00 : 1_00_00_000_00) : Infinity;
  if (Math.abs(value) >= limit) opts = { ...opts, compact: true };
  const t: Tone = tone ?? (colorBySign ? (value > 0 ? 'income' : 'default') : 'default');
  return (
    <Txt
      variant={variant}
      tone={t}
      accessibilityLabel={hidden ? 'Amount hidden' : spokenINR(value)}
      style={[{ fontVariant: ['tabular-nums'] }, style]}
      numberOfLines={1}
    >
      {hidden ? '₹ ••••' : formatINR(value, opts)}
    </Txt>
  );
}

export function Card({ children, style, onPress, padded = true, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; padded?: boolean; tone?: 'primary' | 'alt' }) {
  const { colors, dark } = useTheme();
  const hero = tone === 'primary';
  const bg = hero ? colors.heroBase : tone === 'alt' ? colors.surfaceAlt : colors.glass;
  const body = [
    { backgroundColor: bg, borderRadius: radius.lg, padding: padded ? space(2) : 0 },
    hero ? { overflow: 'hidden' as const, borderRadius: radius.xl, padding: padded ? space(2.5) : 0 } : tone ? null : shadow(dark),
    style,
  ];
  const content = hero ? (
    <>
      <Aurora />
      {children}
    </>
  ) : (
    children
  );
  if (!onPress) return <View style={body}>{content}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [body, pressed && { opacity: 0.85 }]} accessibilityRole="button">
      {content}
    </Pressable>
  );
}

/**
 * Rounded icon tile. Neutral (sage tile, muted icon) unless `state` is set: colour marks state
 * (late, due, money in, done), never what kind of thing a row is. `color` is accepted for older
 * call sites and ignored unless `soft` is false (a filled tile in that colour).
 */
export function IconCircle({ name, size = 40, soft = true, state, hue, ...rest }: { name: IconName; color?: string; size?: number; soft?: boolean; state?: 'expense' | 'warn' | 'income' | 'good'; /** A category's colour: a soft tile of it with a deep icon. State wins over it. */ hue?: string }) {
  const { colors, dark } = useTheme();
  const tint = state
    ? { expense: [colors.expenseSoft, colors.expenseText], warn: [colors.warnSoft, colors.warnText], income: [colors.incomeSoft, colors.incomeText], good: [colors.goodSoft, colors.goodText] }[state]
    : hue && /^#[0-9a-f]{6}$/i.test(hue)
      ? dark
        ? [`${hue}2E`, shade(hue, 0.35)]
        : [shade(hue, 0.88), shade(hue, -0.4)]
      : null;
  const bg = !soft && rest.color ? rest.color : (tint?.[0] ?? colors.surfaceAlt);
  const fg = !soft && rest.color ? '#fff' : (tint?.[1] ?? colors.textMuted);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size * 0.5} color={fg} />
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  size = 'md',
  style,
  haptic = true,
  label,
}: {
  title: string;
  /** Screen-reader label, required when the title is empty (icon-only). */
  label?: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
}) {
  const { colors } = useTheme();
  const bg = { primary: colors.primary, secondary: colors.surfaceAlt, ghost: 'transparent', danger: colors.expenseText, success: colors.good }[variant];
  const fg = { primary: colors.primaryText, secondary: colors.text, ghost: colors.primary, danger: '#fff', success: '#fff' }[variant];
  const h = { sm: 36, md: 48, lg: 56 }[size];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={() => {
        if (haptic) Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        { height: h, borderRadius: radius.pill, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(size === 'sm' ? 1.75 : 2.5), gap: 8 },
        (disabled || loading) && { opacity: 0.45 },
        pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 19} color={fg} /> : null}
      {title ? (
        <Text style={[type[size === 'sm' ? 'small' : 'bodyStrong'], { color: fg }]} numberOfLines={1}>
          {title}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function IconButton({ name, onPress, label, color, size = 22, filled, disabled }: { name: IconName; onPress: () => void; label: string; color?: string; size?: number; filled?: boolean; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={8}
      style={({ pressed }) => [
        { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? colors.surfaceAlt : 'transparent' },
        pressed && { backgroundColor: colors.surfaceAlt },
        disabled && { opacity: 0.3 },
      ]}
    >
      <Ionicons name={name} size={size} color={color ?? colors.text} />
    </Pressable>
  );
}

/**
 * Filter and choice chip. Selected = accent-soft fill, accent text and a ✓ (or its own icon), so
 * the state never rests on colour alone. 40/44 dp tall; `compact` trims only the side padding.
 */
export function Chip({ label, selected, onPress, icon, color, compact }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName; color?: string; compact?: boolean }) {
  const { colors } = useTheme();
  // A caller's colour (a member's, an SMS role's) tints only the icon: text stays on the AA pair.
  const accent = colors.primaryText;
  const glyph = icon ?? (selected ? 'checkmark' : undefined);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={compact ? 4 : 2}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: compact ? 10 : 14,
          height: compact ? 40 : 44,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: selected ? colors.primary : colors.glassBorder,
          backgroundColor: selected ? colors.primary : colors.surface,
        },
        pressed && { opacity: 0.75 },
      ]}
    >
      {glyph ? <Ionicons name={glyph} size={15} color={color ?? (selected ? accent : colors.textMuted)} /> : null}
      <Text style={[type.small, { flexShrink: 1, color: selected ? accent : colors.text, fontWeight: selected ? '600' : '400' }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Pill({ label, tone = 'muted' }: { label: string; tone?: 'muted' | 'good' | 'income' | 'expense' | 'warn' | 'primary' | 'info' }) {
  const { colors } = useTheme();
  const map = {
    muted: [colors.surfaceAlt, colors.textMuted],
    good: [colors.goodSoft, colors.goodText],
    income: [colors.incomeSoft, colors.incomeText],
    expense: [colors.expenseSoft, colors.expenseText],
    warn: [colors.warnSoft, colors.warnText],
    primary: [colors.primarySoft, colors.primaryOnSoft],
    info: [colors.infoSoft, colors.infoText],
  }[tone];
  return (
    <View style={{ backgroundColor: map[0], paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, alignSelf: 'flex-start' }}>
      <Text style={[type.caption, { color: map[1] }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function ListRow({
  icon,
  iconColor,
  title,
  subtitle,
  right,
  onPress,
  chevron,
  leading,
  onLongPress,
  iconHue,
  accessibilityActions,
  onAccessibilityAction,
  checked,
}: {
  icon?: IconName;
  iconColor?: string;
  iconHue?: string;
  title: string;
  subtitle?: string | ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  leading?: ReactNode;
  onLongPress?: PressableProps['onLongPress'];
  /** Extra screen-reader actions on the row, such as Move up and Move down (Sortable.tsx). */
  accessibilityActions?: PressableProps['accessibilityActions'];
  onAccessibilityAction?: PressableProps['onAccessibilityAction'];
  /** Set while picking rows (Select): the row reads as a checkbox. */
  checked?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      disabled={!onPress && !onLongPress}
      accessibilityRole={checked !== undefined ? 'checkbox' : onPress ? 'button' : undefined}
      accessibilityState={checked !== undefined ? { checked } : undefined}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceAlt }]}
    >
      {leading ?? (icon ? <IconCircle name={icon} color={iconColor} hue={iconHue} size={36} /> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {title}
        </Txt>
        {subtitle ? (
          typeof subtitle === 'string' ? (
            <Txt variant="small" tone="muted" numberOfLines={1}>
              {subtitle}
            </Txt>
          ) : (
            subtitle
          )
        ) : null}
      </View>
      {right}
      {chevron ? <Ionicons name="chevron-forward" size={18} color={colors.textFaint} /> : null}
    </Pressable>
  );
}

/**
 * A group of rows on one white card, thin lines between them inset to the text (design round D:
 * every list sits on a 22 dp card floating on the grey page).
 */
export function List({ children, inset = space(2) + 40 + space(1.5) }: { children: ReactNode; inset?: number }) {
  const { colors, dark } = useTheme();
  const items = Children.toArray(children).filter(Boolean);
  if (!items.length) return null;
  return (
    <View style={[{ backgroundColor: colors.surface, borderRadius: radius.lg }, shadow(dark)]}>
      <View style={{ borderRadius: radius.lg, overflow: 'hidden' }}>
        {items.map((child, i) => (
          <View key={i}>
            {i ? <View style={{ height: 1, backgroundColor: colors.border, marginLeft: inset }} /> : null}
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

export function Section({ title, action, onAction, children, style }: { title?: string; action?: string; onAction?: () => void; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: space(1.25) }, style]}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
          <Txt variant="section" accessibilityRole="header" style={{ flexShrink: 1 }}>
            {title}
          </Txt>
          {action ? (
            <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <Txt tone="primary" style={{ fontWeight: fonts.semibold, fontSize: 15 }}>
                {action}
              </Txt>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function EmptyState({ icon, title, body, action, onAction }: { icon: IconName; title: string; body?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: space(5), paddingHorizontal: space(3), gap: space(1.25) }}>
      <View style={{ marginBottom: space(0.5) }}>
        <GradientTile icon={icon} gradient="ink" size={64} radius={20} iconSize={30} />
      </View>
      <Txt variant="h3" style={{ textAlign: 'center' }}>
        {title}
      </Txt>
      {body ? (
        <Txt tone="muted" style={{ textAlign: 'center' }}>
          {body}
        </Txt>
      ) : null}
      {action && onAction ? <Button title={action} onPress={onAction} size="sm" style={{ marginTop: space(1) }} /> : null}
    </View>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: inset }} />;
}

export function ProgressBar({ value, color, height = 8, trackColor }: { value: number; color?: string; height?: number; trackColor?: string }) {
  const { colors } = useTheme();
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: trackColor ?? colors.chartTrack, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <View style={{ width: `${v * 100}%`, height, borderRadius: height, backgroundColor: color ?? colors.primary }} />
    </View>
  );
}

export function Row({ children, gap = 1, style, wrap }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space(gap), flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
}

export function Stat({ label, value, tone, compact }: { label: string; value: Paise; tone?: Tone; compact?: boolean }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt variant="caption" tone={tone === 'inverse' ? 'inverse' : 'muted'} style={tone === 'inverse' ? { opacity: 0.75 } : undefined}>
        {label}
      </Txt>
      <Money value={value} variant="h3" tone={tone} compact={compact} decimals="never" fit="tight" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(1.5), paddingVertical: space(1.25), paddingHorizontal: space(2), minHeight: 64 },
});
