import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop, HeroBackdrop } from './Aurora';
import { fonts, radius, space, useTheme } from '../theme';
import { IconButton, Txt, type IconName } from './core';
import { SortableScroll } from './Sortable';

/** Room under the last row for the floating tab bar (62 dp, lifted 16 dp) plus a little air. */
export const TAB_BAR_SPACE = 100;

/** Text on the navy hero. 0.82 white stays above 4.5:1 on its lightest (glow) corner. */
export const ON_HERO = '#FFFFFF';
export const ON_HERO_MUTED = 'rgba(255,255,255,0.82)';

/**
 * Back within the app. A screen opened from the share sheet can be the only one in the stack, and a
 * plain back there closes the app and drops the user into GPay / PhonePe / BHIM.
 */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export function Header({ title, subtitle, back, right, large }: { title: string; subtitle?: string; back?: boolean; right?: ReactNode; large?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(1), paddingVertical: space(0.75), gap: 4, minHeight: 56 }}>
      {back ? <IconButton name="chevron-back" label="Back" onPress={goBack} /> : <View style={{ width: space(1) }} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt variant={large ? 'h1' : 'h2'} numberOfLines={1} accessibilityRole="header">
          {title}
        </Txt>
        {subtitle ? (
          <Txt variant="small" tone="muted" numberOfLines={1}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right ? <View style={{ flexDirection: 'row', alignItems: 'center' }}>{right}</View> : null}
    </View>
  );
}

export function Screen({
  title,
  subtitle,
  back,
  right,
  children,
  scroll = true,
  refreshing,
  onRefresh,
  onScrollBeginDrag,
  tabBar,
  footer,
  contentStyle,
  large,
  header,
  sortable,
}: {
  title?: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** The user started scrolling (the entry form closes its keypad then). */
  onScrollBeginDrag?: () => void;
  /** Leave room for the floating tab bar. */
  tabBar?: boolean;
  /** Sticky bottom area (e.g. Save button). */
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  large?: boolean;
  header?: ReactNode;
  /** Holds lists whose rows are dragged to reorder them (Sortable.tsx): the page scrolls when a row is carried to its edge. */
  sortable?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = (tabBar ? TAB_BAR_SPACE : footer ? space(2) : space(4)) + insets.bottom;
  const content = [{ padding: space(2), paddingBottom: bottom, gap: space(2.5) }, contentStyle];
  const scrollProps = {
    onScrollBeginDrag,
    contentContainerStyle: content,
    keyboardShouldPersistTaps: 'handled' as const,
    showsVerticalScrollIndicator: false,
    refreshControl: onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined,
  };

  return (
    // Android too: edge-to-edge is mandatory (Android 16; Expo no longer lets it be turned off), so
    // the window no longer shrinks for the keyboard and without this it covers inputs and the footer.
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }} behavior="padding">
      <Backdrop />
      {title || back ? <Header title={title ?? ''} subtitle={subtitle} back={back} right={right} large={large} /> : null}
      {header}
      {scroll ? (
        sortable ? (
          <SortableScroll {...scrollProps}>{children}</SortableScroll>
        ) : (
          <ScrollView {...scrollProps}>{children}</ScrollView>
        )
      ) : (
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      )}
      {footer ? (
        <View style={{ paddingHorizontal: space(2), paddingTop: space(1.5), paddingBottom: insets.bottom + space(1.5), backgroundColor: colors.chrome, borderTopWidth: 1, borderTopColor: colors.border }}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Round frosted button on the hero (avatar, hide amounts, back). Pass `text` for a letter or a label. */
export function GlassButton({ icon, text, label, onPress }: { icon?: IconName; text?: string; label: string; onPress: () => void }) {
  const wide = Boolean(icon && text);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => ({
        height: 44,
        minWidth: 44,
        paddingHorizontal: wide ? 14 : 0,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.32)',
        backgroundColor: pressed ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.16)',
        flexDirection: 'row',
        gap: 6,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      {icon ? <Ionicons name={icon} size={wide ? 18 : 21} color={ON_HERO} /> : null}
      {text ? <Txt style={{ color: ON_HERO, fontSize: wide ? 15 : 16, fontWeight: fonts.semibold }}>{text}</Txt> : null}
    </Pressable>
  );
}

/** The frosted card that sits on the hero: navy at 22% with a light rim. */
export function HeroCard({ children, style, onPress, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) {
  const body: StyleProp<ViewStyle> = [
    { marginHorizontal: space(2), padding: 20, borderRadius: radius.xl, borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', backgroundColor: 'rgba(10,18,52,0.22)', gap: space(1) },
    style,
  ];
  if (!onPress) return <View style={body}>{children}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [body, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  );
}

/** Two or three choices on the hero (Transactions | Insights, Dues | Budgets). */
export function HeroTabs<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ marginHorizontal: space(2), marginBottom: 14, height: 50, padding: 3, borderRadius: 25, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: 'rgba(255,255,255,0.12)', flexDirection: 'row', gap: 2 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{ flex: 1, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? 'rgba(255,255,255,0.92)' : 'transparent' }}
          >
            <Txt variant="small" style={{ color: on ? '#13235A' : ON_HERO, fontWeight: on ? fonts.semibold : fonts.medium }}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * White status-bar icons while a hero screen is in front. A <StatusBar> element, not a call: the
 * root layout's own <StatusBar> re-applies itself on every render and would undo a one-off call.
 * Rendered only while focused, so a screen pushed on top falls back to the root's scheme style.
 */
export function HeroStatusBar() {
  const focused = useIsFocused();
  return focused ? <StatusBar style="light" /> : null;
}

/**
 * A tab's page in the round-D layout: a navy hero (frosted buttons, a 34 pt title, an optional
 * frosted card) and, rising 28 dp over its bottom edge, the grey sheet holding everything else.
 * `top` replaces the scroll content's head for list screens that build their own (see Activity).
 */
export function HeroScreen({
  title,
  subtitle,
  left,
  right,
  hero,
  children,
  refreshing,
  onRefresh,
  tabBar = true,
  back,
}: {
  title: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
  /** Below the title, on the navy: a HeroCard, HeroTabs, or both. */
  hero?: ReactNode;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  tabBar?: boolean;
  back?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <HeroStatusBar />
      {/* Navy behind the top half, so pulling down past the hero doesn't show grey. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '50%', backgroundColor: colors.heroBase }} />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor="#FFFFFF" colors={[colors.primary]} progressViewOffset={insets.top} /> : undefined}
      >
        <HeroTop title={title} subtitle={subtitle} left={back ? <GlassButton icon="chevron-back" label="Back" onPress={goBack} /> : left} right={right} hero={hero} />
        <HeroSheet bottom={(tabBar ? TAB_BAR_SPACE : space(4)) + insets.bottom}>{children}</HeroSheet>
      </ScrollView>
    </View>
  );
}

/** The hero block on its own, for screens with their own list (Activity's SectionList header). */
export function HeroTop({ title, subtitle, left, right, hero }: { title: string; subtitle?: string; left?: ReactNode; right?: ReactNode; hero?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top, paddingBottom: 56, overflow: 'hidden' }}>
      <HeroBackdrop />
      <View style={{ height: 52, paddingHorizontal: space(2), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(1) }}>
        {left ?? <View />}
        {right ? <View style={{ flexDirection: 'row', gap: space(1) }}>{right}</View> : null}
      </View>
      <View style={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: hero ? 16 : 0, gap: 2 }}>
        <Txt variant="title" accessibilityRole="header" style={{ color: ON_HERO }} numberOfLines={1} adjustsFontSizeToFit>
          {title}
        </Txt>
        {subtitle ? <Txt style={{ color: ON_HERO_MUTED, fontSize: 15, lineHeight: 20 }}>{subtitle}</Txt> : null}
      </View>
      {hero}
    </View>
  );
}

/** The grey sheet with rounded top corners that overlaps the hero. */
export function HeroSheet({ children, bottom, style }: { children: ReactNode; bottom?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ flex: 1, marginTop: -28, paddingTop: 20, paddingHorizontal: space(2), paddingBottom: bottom ?? 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.bg, gap: space(1.5) }, style]}>
      {children}
    </View>
  );
}
