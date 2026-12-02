import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Tabs, router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { usePending } from '@/data/hooks';
import { Txt, type IconName } from '@/ui/components/core';
import { fonts, useTheme } from '@/ui/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: 'Home', icon: 'home-outline', active: 'home' },
  activity: { label: 'Activity', icon: 'list-outline', active: 'list' },
  dues: { label: 'Plan', icon: 'calendar-outline', active: 'calendar' },
  money: { label: 'Money', icon: 'wallet-outline', active: 'wallet' },
};
/** Routes that live under another tab: Insights is the second half of Activity. */
const PARENT: Record<string, string> = { insights: 'activity' };
const BAR_HEIGHT = 62;

/**
 * A frosted pill floating over the content with the four tabs, and beside it a round + that opens a
 * new expense straight away (hold it for the full form). iOS blurs what scrolls under it; Android
 * draws the same translucent fill without the blur.
 */
function TabBar({ state, navigation, insets }: TabBarProps) {
  const { colors, dark } = useTheme();
  const current = state.routes[state.index]?.name;
  const activeName = PARENT[current] ?? current;
  const pending = usePending();
  const reviewCount = pending.transactions.length + pending.bills.length;

  const tab = (routeName: string, index: number) => {
    const meta = TABS[routeName];
    if (!meta) return null;
    const focused = activeName === routeName;
    return (
      <Pressable
        key={routeName}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={meta.label}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          const event = navigation.emit({ type: 'tabPress', target: state.routes[index].key, canPreventDefault: true });
          if (current !== routeName && !event.defaultPrevented) navigation.navigate(routeName);
        }}
        style={{ flex: 1, height: 52, marginHorizontal: 1, borderRadius: 26, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: focused ? colors.primarySoft : 'transparent' }}
      >
        <View>
          <Ionicons name={focused ? meta.active : meta.icon} size={22} color={focused ? colors.primary : colors.textMuted} />
          {routeName === 'index' && reviewCount > 0 ? (
            <View style={{ position: 'absolute', top: -4, right: -10, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.warnText, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
              <Txt variant="caption" style={{ color: '#fff', fontSize: 10, lineHeight: 12 }}>
                {reviewCount > 99 ? '99+' : reviewCount}
              </Txt>
            </View>
          ) : null}
        </View>
        <Txt variant="caption" style={{ fontSize: 11, lineHeight: 13, color: focused ? colors.primary : colors.textMuted, fontWeight: focused ? fonts.semibold : fonts.medium }}>
          {meta.label}
        </Txt>
      </Pressable>
    );
  };

  const glass = { borderRadius: BAR_HEIGHT / 2, borderWidth: 1, borderColor: colors.tabBarBorder, overflow: 'hidden' as const };
  const lift = { shadowColor: '#11182B', shadowOpacity: dark ? 0.5 : 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 10 };
  return (
    <>
      {/* Under Android's 3-button bar (edge-to-edge): page colour, so rows don't scroll beneath the system buttons. */}
      {insets.bottom > 0 && Platform.OS === 'android' ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom, backgroundColor: colors.bg }} /> : null}
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(insets.bottom, 12) + 4, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={[{ flex: 1, height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2 }, lift]}>
        <View accessibilityRole="tablist" style={[StyleSheet.absoluteFill, glass, { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }]}>
          {Platform.OS === 'ios' ? <BlurView tint={dark ? 'dark' : 'light'} intensity={40} style={StyleSheet.absoluteFill} /> : null}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'ios' ? colors.tabBar : colors.tabBarSolid }]} />
          {state.routes.map((r, i) => tab(r.name, i))}
        </View>
      </View>
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          router.push('/quick-add');
        }}
        // Hold for the full form: transfers, splits, payee and note up front.
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          router.push({ pathname: '/txn/new', params: { type: 'expense' } });
        }}
        accessibilityRole="button"
        accessibilityLabel="Add an expense"
        accessibilityHint="Hold to open the full form"
        style={({ pressed }) => [
          { width: BAR_HEIGHT, height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] },
          { shadowColor: colors.primary, shadowOpacity: 0.5, shadowRadius: 14, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
        ]}
      >
        <Ionicons name="add" size={30} color={colors.primaryText} />
      </Pressable>
    </View>
    </>
  );
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, animation: 'fade' }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="activity" />
      <Tabs.Screen name="dues" />
      <Tabs.Screen name="money" />
      <Tabs.Screen name="insights" />
    </Tabs>
  );
}
