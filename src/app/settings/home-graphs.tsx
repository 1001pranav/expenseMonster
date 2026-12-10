import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { DEFAULT_HOME_GRAPHS, GRAPH_INFO, HOME_GRAPHS, MAX_HOME_GRAPHS, addGraph, moveGraph, removeGraph, type HomeGraph } from '@/domain/homeGraphs';
import { saveSettings } from '@/db/repo';
import { useStore } from '@/db/store';
import { useMembers } from '@/data/hooks';
import { List, Txt } from '@/ui/components/core';
import { toast } from '@/ui/components/feedback';
import { GraphThumb, familyReady } from '@/ui/components/HomeGraphs';
import { Screen } from '@/ui/components/Screen';
import { fonts, radius, shadow, space, useTheme } from '@/ui/theme';

/**
 * Settings › Graphs on Home, also opened by Edit on Home: which graphs "Your graphs" shows, and in
 * what order. Hold a row's handle and drag it to reorder (screen readers get Move up and Move down
 * instead); every change is saved as it's made.
 */

const ROW = 72;
const SETTLE = { duration: 160 };
/** Long enough that a swipe starting on a handle still scrolls the page. */
const HOLD_MS = 150;

type Positions = Record<string, number>;
const positionsOf = (list: readonly HomeGraph[]): Positions => Object.fromEntries(list.map((g, i) => [g, i]));

/** `id` moved to slot `to`, the rows in between sliding over by one. */
function moveTo(pos: Positions, id: string, to: number): Positions {
  'worklet';
  const from = pos[id];
  const next: Positions = {};
  for (const k of Object.keys(pos)) {
    const p = pos[k];
    if (k === id) next[k] = to;
    else if (from < to && p > from && p <= to) next[k] = p - 1;
    else if (to < from && p >= to && p < from) next[k] = p + 1;
    else next[k] = p;
  }
  return next;
}

const tick = () => {
  Haptics.selectionAsync().catch(() => {});
};

export default function HomeGraphsEditor() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const graphs = useStore((s) => s.settings.homeGraphs);
  const family = familyReady(useMembers());
  const full = graphs.length >= MAX_HOME_GRAPHS;
  const more = HOME_GRAPHS.filter((g) => !graphs.includes(g));
  const isDefault = graphs.join() === DEFAULT_HOME_GRAPHS.join();
  const save = (next: readonly HomeGraph[]) => saveSettings({ homeGraphs: next });

  const reset = () => {
    const before = graphs;
    save(DEFAULT_HOME_GRAPHS);
    toast('Home is back to its default graphs', { actionLabel: 'Undo', onAction: () => save(before) });
  };

  return (
    <Screen title="Graphs on Home" back scroll={false}>
      {/* Gesture handler's own scroll view, so holding a handle can win over scrolling the page. */}
      <ScrollView contentContainerStyle={{ padding: space(2), paddingTop: space(0.5), paddingBottom: space(4) + insets.bottom, gap: space(2.5) }} showsVerticalScrollIndicator={false}>
        <Txt tone="muted" style={{ marginHorizontal: 4, fontSize: 15, lineHeight: 21 }}>
          Pick up to {MAX_HOME_GRAPHS}. Home shows them in this order, below your bills.
        </Txt>

        <View style={{ gap: space(1.25) }}>
          <Head title="On Home" right={`${graphs.length} of ${MAX_HOME_GRAPHS}`} />
          {graphs.length ? (
            <>
              <OnHome graphs={graphs} family={family} onChange={save} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 }}>
                <Txt variant="caption" tone="faint" style={{ fontSize: 13, lineHeight: 18 }}>
                  Hold
                </Txt>
                <HandleIcon size={16} />
                <Txt variant="caption" tone="faint" style={{ fontSize: 13, lineHeight: 18, flexShrink: 1 }}>
                  and drag to change the order.
                </Txt>
              </View>
            </>
          ) : (
            <View style={{ minHeight: ROW, paddingHorizontal: space(2), paddingVertical: 14, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong, justifyContent: 'center' }}>
              <Txt variant="small" tone="muted">
                Nothing on Home yet. Add a graph from the list below.
              </Txt>
            </View>
          )}
        </View>

        <View style={{ gap: space(1.25) }}>
          <Head title="More graphs" />
          {full ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(1), paddingHorizontal: 4 }}>
              <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} style={{ marginTop: 1 }} />
              <Txt variant="small" tone="muted" style={{ flex: 1 }}>
                Home has {MAX_HOME_GRAPHS} graphs, the most it shows. Remove one to add another.
              </Txt>
            </View>
          ) : null}
          <List inset={60}>
            {more.map((g) => {
              const waiting = g === 'family' && !family;
              return (
                <GraphRow
                  key={g}
                  graph={g}
                  subtitle={waiting ? 'Add a family member first' : undefined}
                  disabled={full || waiting}
                  onPress={() => save(addGraph(graphs, g))}
                  label={waiting ? `${GRAPH_INFO[g].title}: add a family member first` : full ? `Add ${GRAPH_INFO[g].title}: Home already has ${MAX_HOME_GRAPHS} graphs` : `Add ${GRAPH_INFO[g].title} to Home`}
                />
              );
            })}
          </List>
        </View>

        <Pressable
          onPress={reset}
          disabled={isDefault}
          accessibilityRole="button"
          accessibilityState={{ disabled: isDefault }}
          style={({ pressed }) => ({ alignSelf: 'center', minHeight: 44, paddingHorizontal: space(2), justifyContent: 'center', opacity: isDefault ? 0.4 : pressed ? 0.6 : 1 })}
        >
          <Txt style={{ color: colors.primary, fontSize: 15, fontWeight: fonts.semibold }}>Reset to default</Txt>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

function Head({ title, right }: { title: string; right?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4 }}>
      <Txt variant="section" accessibilityRole="header">
        {title}
      </Txt>
      {right ? (
        <Txt tone="muted" style={{ fontSize: 15, fontWeight: fonts.semibold, fontVariant: ['tabular-nums'] }}>
          {right}
        </Txt>
      ) : null}
    </View>
  );
}

/** The graphs on Home, one row each, in Home's order: remove on the left, a drag handle on the right. */
function OnHome({ graphs, family, onChange }: { graphs: readonly HomeGraph[]; family: boolean; onChange: (next: readonly HomeGraph[]) => void }) {
  const { colors, dark } = useTheme();
  // Where each row sits, as the drag sees it. It runs ahead of the saved order while a row is held,
  // and catches up with it whenever the list changes (a drop saved, a graph added or removed).
  const positions = useSharedValue<Positions>(positionsOf(graphs));
  const lifted = useSharedValue<string | null>(null);
  useEffect(() => {
    positions.set(positionsOf(graphs));
  }, [graphs, positions]);
  const height = useSharedValue(graphs.length * ROW);
  useEffect(() => {
    height.set(withTiming(graphs.length * ROW, SETTLE));
  }, [graphs.length, height]);
  const box = useAnimatedStyle(() => ({ height: height.get() }));

  const drop = (pos: Positions) => {
    const next = [...graphs].sort((a, b) => pos[a] - pos[b]);
    if (next.join() !== graphs.join()) onChange(next);
  };

  return (
    <Animated.View accessibilityRole="list" accessibilityLabel="Graphs on Home, in order" style={[{ backgroundColor: colors.surface, borderRadius: radius.lg }, shadow(dark), box]}>
      {graphs.map((g, i) => (
        <SortableRow
          key={g}
          id={g}
          index={i}
          count={graphs.length}
          positions={positions}
          lifted={lifted}
          onDrop={drop}
          title={GRAPH_INFO[g].title}
          subtitle={g === 'family' && !family ? 'Shows once you add a family member' : GRAPH_INFO[g].subtitle}
          onRemove={() => onChange(removeGraph(graphs, g))}
          onMove={(by) => onChange(moveGraph(graphs, i, i + by))}
        />
      ))}
    </Animated.View>
  );
}

function SortableRow({
  id,
  index,
  count,
  positions,
  lifted,
  onDrop,
  title,
  subtitle,
  onRemove,
  onMove,
}: {
  id: HomeGraph;
  index: number;
  count: number;
  positions: SharedValue<Positions>;
  lifted: SharedValue<string | null>;
  onDrop: (pos: Positions) => void;
  title: string;
  subtitle: string;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
}) {
  const { colors } = useTheme();
  const y = useSharedValue(index * ROW);
  const start = useSharedValue(0);

  // Slide to a new slot when another row is dragged past this one, or the list changes.
  useAnimatedReaction(
    () => positions.get()[id],
    (slot, prev) => {
      if (slot === undefined || slot === prev || lifted.get() === id) return;
      y.set(withTiming(slot * ROW, SETTLE));
    },
  );

  const pan = Gesture.Pan()
    .activateAfterLongPress(HOLD_MS)
    .onStart(() => {
      lifted.set(id);
      start.set(y.get());
      scheduleOnRN(tick);
    })
    .onUpdate((e) => {
      const at = Math.min((count - 1) * ROW, Math.max(0, start.get() + e.translationY));
      y.set(at);
      const to = Math.round(at / ROW);
      const pos = positions.get();
      if (pos[id] !== to) {
        positions.set(moveTo(pos, id, to));
        scheduleOnRN(tick);
      }
    })
    .onEnd(() => {
      const pos = positions.get();
      // Stays lifted (on top, shadowed) until it has settled into its slot.
      y.set(
        withTiming(pos[id] * ROW, SETTLE, () => {
          if (lifted.get() === id) lifted.set(null);
        }),
      );
      scheduleOnRN(onDrop, pos);
    });

  const row = useAnimatedStyle(() => {
    const up = lifted.get() === id;
    return {
      transform: [{ translateY: y.get() }],
      zIndex: up ? 2 : 1,
      elevation: withTiming(up ? 8 : 0, SETTLE),
      shadowOpacity: withTiming(up ? 0.18 : 0, SETTLE),
      borderRadius: up ? 16 : radius.lg,
    };
  });
  // No line above the top row, or above the row being carried.
  const line = useAnimatedStyle(() => ({ opacity: lifted.get() === id || positions.get()[id] === 0 ? 0 : 1 }));

  return (
    <Animated.View
      style={[
        { position: 'absolute', top: 0, left: 0, right: 0, height: ROW, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, backgroundColor: colors.surface, shadowColor: '#11182B', shadowOffset: { width: 0, height: 10 }, shadowRadius: 12 },
        row,
      ]}
    >
      <Animated.View style={[{ position: 'absolute', top: 0, left: 60, right: 0, height: 1, backgroundColor: colors.border }, line]} />
      <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${title} from Home`} style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <RoundGlyph sign="minus" fill={colors.expense} />
      </Pressable>
      <GraphThumb graph={id} />
      <View style={{ flex: 1, minWidth: 0, marginLeft: space(1) }}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {title}
        </Txt>
        <Txt variant="small" tone="muted" numberOfLines={1}>
          {subtitle}
        </Txt>
      </View>
      <GestureDetector gesture={pan}>
        <View
          accessible
          accessibilityLabel={`Move ${title}, ${index + 1} of ${count}`}
          accessibilityActions={[
            ...(index > 0 ? [{ name: 'moveUp', label: 'Move up' }] : []),
            ...(index < count - 1 ? [{ name: 'moveDown', label: 'Move down' }] : []),
          ]}
          onAccessibilityAction={(e) => onMove(e.nativeEvent.actionName === 'moveUp' ? -1 : 1)}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <HandleIcon size={22} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

/** A graph that isn't on Home: tap the row to add it. */
function GraphRow({ graph, subtitle, disabled, onPress, label }: { graph: HomeGraph; subtitle?: string; disabled: boolean; onPress: () => void; label: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({ minHeight: ROW, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4, paddingRight: space(2), backgroundColor: pressed ? colors.surfaceAlt : undefined })}
    >
      <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}>
        <RoundGlyph sign="plus" fill={disabled ? colors.borderStrong : colors.primary} />
      </View>
      <GraphThumb graph={graph} />
      <View style={{ flex: 1, minWidth: 0, marginLeft: space(1) }}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {GRAPH_INFO[graph].title}
        </Txt>
        <Txt variant="small" tone="muted" numberOfLines={1}>
          {subtitle ?? GRAPH_INFO[graph].subtitle}
        </Txt>
      </View>
    </Pressable>
  );
}

/** The round red minus and blue plus, the sign drawn in the colour meant to sit on them. */
function RoundGlyph({ sign, fill }: { sign: 'plus' | 'minus'; fill: string }) {
  const { colors } = useTheme();
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={10} fill={fill} />
      <Path d={sign === 'plus' ? 'M12 7.5v9M7.5 12h9' : 'M7.5 12h9'} stroke={colors.primaryText} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

function HandleIcon({ size }: { size: number }) {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M5 8h14M5 12h14M5 16h14" stroke={colors.textFaint} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}
