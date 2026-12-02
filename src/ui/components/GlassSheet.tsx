import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, SlideInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../theme';
import type { IconName } from './core';

/**
 * The floating frosted sheet of round D (Quick Add, Pay): 8 dp off the screen edges, 38 dp corners,
 * the page dimmed behind it. iOS blurs what's under it; Android draws the same tint, nearly opaque.
 * Drag it down, or tap the dimmed page, to close. For a route presented as a transparent modal.
 */
export function GlassSheet({ children, onClose = () => router.back(), gap = 12 }: { children: ReactNode; onClose?: () => void; gap?: number }) {
  const { colors, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const drag = useSharedValue(0);
  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((e) => {
      drag.set(Math.max(0, e.translationY));
    })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 900) scheduleOnRN(onClose);
      else drag.set(withTiming(0, { duration: 160 }));
    });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.get() }] }));

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel="Close" />
      <GestureDetector gesture={pan}>
        <Animated.View
          entering={SlideInDown.duration(240).easing(Easing.out(Easing.cubic))}
          style={[
            { marginHorizontal: 8, marginBottom: Math.max(insets.bottom, 8), borderRadius: 38, borderWidth: 1, borderColor: dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.75)', overflow: 'hidden' },
            { shadowColor: '#0A1028', shadowOpacity: 0.4, shadowRadius: 30, shadowOffset: { width: 0, height: -8 }, elevation: 16 },
            sheetStyle,
          ]}
        >
          {Platform.OS === 'ios' ? <BlurView tint={dark ? 'dark' : 'light'} intensity={60} style={StyleSheet.absoluteFill} /> : null}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(21,27,46,0.9)' : Platform.OS === 'ios' ? 'rgba(246,248,253,0.78)' : 'rgba(246,248,253,0.97)' }]} />
          <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap }}>
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: dark ? 'rgba(255,255,255,0.25)' : 'rgba(17,24,43,0.22)' }} />
            </View>
            {children}
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** Colours for things drawn on the glass: frosted chips and keys, the segmented track, a hairline. */
export function useGlass() {
  const { colors, dark } = useTheme();
  return {
    track: dark ? colors.surfaceAlt : 'rgba(17,24,43,0.07)',
    chip: dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.8)',
    key: dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.62)',
    keyBorder: dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.85)',
    hairline: dark ? 'rgba(255,255,255,0.12)' : 'rgba(17,24,43,0.08)',
    pillOn: { backgroundColor: colors.elevated, shadowColor: '#11182B', shadowOpacity: dark ? 0 : 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: dark ? 0 : 2 },
  };
}

/** The round frosted button in a glass sheet's header (close, more). */
export function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors, dark } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.85)', backgroundColor: pressed ? colors.surfaceAlt : dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center' })}
    >
      <Ionicons name={icon} size={18} color={colors.text} />
    </Pressable>
  );
}
