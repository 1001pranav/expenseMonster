import * as Haptics from 'expo-haptics';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { View, type AccessibilityActionEvent, type AccessibilityActionInfo, type ScrollViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  measure,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { settleOrder, shift, slotTop, totalHeight, type Heights } from '../sortableMath';
import { radius, shadow, useTheme } from '../theme';

/**
 * Lists reordered by holding a row's ≡ handle and dragging it (Categories, Graphs on Home). Rows
 * have fixed heights that may differ (a category carries its sub-categories), so they are placed by
 * adding heights up and never measured. Everything during a drag runs on the UI thread; the new
 * order is saved once, on the drop. Inside a SortableScroll, carrying a row to the top or bottom
 * edge scrolls the page.
 */

/** Long enough that a swipe starting on a handle still scrolls the page. */
const HOLD_MS = 150;
const SETTLE = { duration: 160 };
/** How close to the top or bottom edge a carried row starts the page scrolling, and how fast at most. */
const EDGE = 72;
const SPEED = 900;

const tick = () => {
  Haptics.selectionAsync().catch(() => {});
};

interface Scroller {
  offset: SharedValue<number>;
  /** The finger while a row is carried: where it is on screen, and how far it has moved since. */
  finger: SharedValue<{ y: number; dy: number } | null>;
  begin: () => void;
  end: () => void;
}

const ScrollContext = createContext<Scroller | null>(null);

/**
 * The page's scroll view for screens with SortableLists (Screen's `sortable`): holding a handle
 * wins over scrolling, and a row carried near an edge scrolls the page, faster nearer the edge.
 */
export function SortableScroll({ children, onContentSizeChange, ...props }: ScrollViewProps) {
  const ref = useAnimatedRef<Animated.ScrollView>();
  const offset = useSharedValue(0);
  const content = useSharedValue(0);
  const finger = useSharedValue<{ y: number; dy: number } | null>(null);
  const viewport = useSharedValue<{ top: number; height: number } | null>(null);
  const onScroll = useAnimatedScrollHandler((e) => {
    offset.set(e.contentOffset.y);
  });
  // Lets gesture handler weigh the page's scrolling against a held handle.
  const native = useMemo(() => Gesture.Native(), []);

  const edges = useFrameCallback((frame) => {
    const f = finger.get();
    if (!f) return;
    let box = viewport.get();
    if (!box) {
      const m = measure(ref);
      if (!m) return;
      box = { top: m.pageY, height: m.height };
      viewport.set(box);
    }
    // Only in the direction the row is being carried, so lifting one near an edge doesn't set the page off.
    const depth = f.dy < 0 ? box.top + EDGE - f.y : f.dy > 0 ? f.y - (box.top + box.height - EDGE) : 0;
    if (depth <= 0) return;
    const step = (SPEED * Math.min(1, depth / EDGE) * Math.min(frame.timeSincePreviousFrame ?? 16, 34)) / 1000;
    const now = offset.get();
    const next = Math.min(Math.max(0, content.get() - box.height), Math.max(0, now + (f.dy < 0 ? -step : step)));
    if (next === now) return;
    scrollTo(ref, 0, next, false);
    offset.set(next);
  }, false);

  const scroller = useMemo<Scroller>(
    () => ({
      offset,
      finger,
      begin: () => {
        viewport.set(null);
        edges.setActive(true);
      },
      end: () => edges.setActive(false),
    }),
    [offset, finger, viewport, edges],
  );

  return (
    <ScrollContext.Provider value={scroller}>
      <GestureDetector gesture={native}>
        <Animated.ScrollView
          {...props}
          ref={ref}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onContentSizeChange={(w, h) => {
            content.set(h);
            onContentSizeChange?.(w, h);
          }}
        >
          {children}
        </Animated.ScrollView>
      </GestureDetector>
    </ScrollContext.Provider>
  );
}

interface RowControls {
  gesture: ReturnType<typeof Gesture.Pan>;
  index: number;
  count: number;
  move: (by: -1 | 1) => void;
}

const RowContext = createContext<RowControls | null>(null);

/** What a list hands its rows: the drag's state on the UI thread, and what to call on the JS side. */
interface ListParts {
  order: SharedValue<readonly string[]>;
  sizes: SharedValue<Heights>;
  /** The row being carried, or settling into its slot after the drop. */
  carried: SharedValue<string | null>;
  dragging: SharedValue<boolean>;
  carryY: SharedValue<number>;
  lift: SharedValue<{ top: number; offset: number; dy: number }>;
  offset: SharedValue<number> | undefined;
  finger: SharedValue<{ y: number; dy: number } | null> | undefined;
  follow: (id: string) => void;
  onLift: () => void;
  onDrop: (order: readonly string[]) => void;
  onMove: (id: string, by: -1 | 1) => void;
  separator: number | undefined;
  separatorFirst: boolean;
}

export function SortableList<T>({
  items,
  keyOf,
  heightOf,
  onReorder,
  renderItem,
  separatorInset,
  separatorFirst = false,
  card = false,
  accessibilityLabel,
}: {
  items: readonly T[];
  keyOf: (item: T) => string;
  /** Each row's height, fixed: rows are placed by adding these up. */
  heightOf: (item: T) => number;
  /** Save the new order, top to bottom. If it fails, the rows go back. */
  onReorder: (keys: string[]) => void | Promise<unknown>;
  /** A row's content. Put a DragHandle in it to make it movable. */
  renderItem: (item: T) => ReactNode;
  /** Where the line between rows starts; leave out for no lines. */
  separatorInset?: number;
  /** Also a line above the first row, for a list nested under another row. */
  separatorFirst?: boolean;
  /**
   * Draw the rows on a card, as List does: rounded, shadowed, and clipped so a pressed row's
   * highlight keeps the card's corners. Leave out for a list nested in another list's row.
   */
  card?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors, dark } = useTheme();
  const scroller = useContext(ScrollContext);
  const keys = items.map(keyOf);
  const heights: Record<string, number> = {};
  for (const item of items) heights[keyOf(item)] = heightOf(item);
  // The saved order and heights as text, so the effect below runs only when they really change.
  const keySig = keys.join('\n');
  const heightSig = keys.map((k) => heights[k]).join(',');

  const order = useSharedValue<readonly string[]>(keys);
  const sizes = useSharedValue<Heights>(heights);
  const total = useSharedValue(totalHeight(keys, heights));
  const carried = useSharedValue<string | null>(null);
  const dragging = useSharedValue(false);
  const carryY = useSharedValue(0);
  const lift = useSharedValue({ top: 0, offset: 0, dy: 0 });

  // A saved drop, a row added or removed, a height changed: the rows slide to match.
  useEffect(() => {
    const ks = keySig ? keySig.split('\n') : [];
    const hs = heightSig.split(',').map(Number);
    const map: Record<string, number> = {};
    ks.forEach((k, i) => (map[k] = hs[i]));
    order.set(ks);
    sizes.set(map);
    total.set(withTiming(totalHeight(ks, map), SETTLE));
  }, [keySig, heightSig, order, sizes, total]);
  const box = useAnimatedStyle(() => ({ height: total.get() }));

  const offset = scroller?.offset;
  const finger = scroller?.finger;
  /** Put the carried row under the finger, page scroll included, and let the rows it passes make way. */
  const follow = (id: string) => {
    'worklet';
    const l = lift.get();
    const sz = sizes.get();
    const now = order.get();
    const want = l.top + l.dy + (offset ? offset.get() - l.offset : 0);
    const top = Math.min(Math.max(0, totalHeight(now, sz) - (sz[id] ?? 0)), Math.max(0, want));
    carryY.set(top);
    const next = settleOrder(now, sz, id, top);
    if (next !== now) {
      order.set(next);
      scheduleOnRN(tick);
    }
  };
  // The page scrolling under a held row moves it too.
  useAnimatedReaction(
    () => (offset ? offset.get() : 0),
    (now, before) => {
      const id = carried.get();
      if (id !== null && dragging.get() && now !== before) follow(id);
    },
  );

  const save = (next: readonly string[]) => {
    if (next.join('\n') === keySig) return;
    Promise.resolve(onReorder([...next])).catch(() => order.set(keys));
  };
  const parts: ListParts = {
    order,
    sizes,
    carried,
    dragging,
    carryY,
    lift,
    offset,
    finger,
    follow,
    onLift: () => {
      tick();
      scroller?.begin();
    },
    onDrop: (next) => {
      scroller?.end();
      save(next);
    },
    onMove: (id, by) => {
      const next = shift(keys, id, by);
      if (next === keys) return;
      order.set(next);
      save(next);
    },
    separator: separatorInset,
    separatorFirst,
  };

  const rows = items.map((item, i) => (
    <SortableRow key={keys[i]} id={keys[i]} top={slotTop(keys, heights, keys[i])} height={heights[keys[i]]} index={i} count={items.length} parts={parts}>
      {renderItem(item)}
    </SortableRow>
  ));
  if (!card) {
    return (
      <Animated.View accessibilityRole="list" accessibilityLabel={accessibilityLabel} style={box}>
        {rows}
      </Animated.View>
    );
  }
  // The shadow on the outside, the clip inside it: a view that clips its corners loses its shadow on iOS.
  return (
    <Animated.View accessibilityRole="list" accessibilityLabel={accessibilityLabel} style={[{ backgroundColor: colors.surface, borderRadius: radius.lg }, shadow(dark), box]}>
      <View style={{ flex: 1, borderRadius: radius.lg, overflow: 'hidden' }}>{rows}</View>
    </Animated.View>
  );
}

function SortableRow({ id, top, height, index, count, parts, children }: { id: string; top: number; height: number; index: number; count: number; parts: ListParts; children: ReactNode }) {
  const { colors } = useTheme();
  const { order, sizes, carried, dragging, carryY, lift, offset, finger, follow, onLift, onDrop, onMove, separator, separatorFirst } = parts;
  const y = useSharedValue(top);
  const raised = useDerivedValue(() => withTiming(carried.get() === id ? 1 : 0, SETTLE));

  // Slide to a new slot when another row is carried past this one, or the list changes.
  useAnimatedReaction(
    () => {
      const o = order.get();
      return o.includes(id) ? slotTop(o, sizes.get(), id) : -1;
    },
    (slot, prev) => {
      if (slot < 0 || slot === prev || carried.get() === id) return;
      y.set(withTiming(slot, SETTLE));
    },
  );

  const gesture = Gesture.Pan()
    .activateAfterLongPress(HOLD_MS)
    .onStart((e) => {
      carried.set(id);
      dragging.set(true);
      carryY.set(y.get());
      lift.set({ top: y.get(), offset: offset ? offset.get() : 0, dy: 0 });
      if (finger) finger.set({ y: e.absoluteY, dy: 0 });
      scheduleOnRN(onLift);
    })
    .onUpdate((e) => {
      lift.set({ ...lift.get(), dy: e.translationY });
      if (finger) finger.set({ y: e.absoluteY, dy: e.translationY });
      follow(id);
    })
    .onEnd(() => {
      dragging.set(false);
      if (finger) finger.set(null);
      const now = order.get();
      // From where it was let go into its slot, staying on top (and shadowed) until it lands.
      y.set(carryY.get());
      y.set(
        withTiming(slotTop(now, sizes.get(), id), SETTLE, () => {
          if (carried.get() === id && !dragging.get()) carried.set(null);
        }),
      );
      scheduleOnRN(onDrop, now);
    });

  const style = useAnimatedStyle(() => {
    const up = carried.get() === id;
    return {
      transform: [{ translateY: up && dragging.get() ? carryY.get() : y.get() }],
      zIndex: up ? 2 : 1,
      elevation: raised.get() * 8,
      shadowOpacity: raised.get() * 0.18,
      borderRadius: raised.get() * 16,
    };
  });
  // No line above the top row (unless the list hangs under another row), nor above the row being carried.
  const line = useAnimatedStyle(() => ({ opacity: carried.get() === id || (!separatorFirst && order.get()[0] === id) ? 0 : 1 }));

  return (
    <Animated.View
      style={[
        { position: 'absolute', top: 0, left: 0, right: 0, height, backgroundColor: colors.surface, shadowColor: '#11182B', shadowOffset: { width: 0, height: 10 }, shadowRadius: 12 },
        style,
      ]}
    >
      <RowContext.Provider value={{ gesture, index, count, move: (by) => onMove(id, by) }}>{children}</RowContext.Provider>
      {separator !== undefined ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: separator, right: 0, height: 1, backgroundColor: colors.border }, line]} /> : null}
    </Animated.View>
  );
}

/**
 * Move up and Move down for screen readers. Put them on the element that stands for the row (a
 * whole-row button); a DragHandle carries them itself unless told not to.
 */
export function useMoveActions(): { accessibilityActions?: AccessibilityActionInfo[]; onAccessibilityAction?: (e: AccessibilityActionEvent) => void } {
  const row = useContext(RowContext);
  if (!row) return {};
  const actions: AccessibilityActionInfo[] = [];
  if (row.index > 0) actions.push({ name: 'moveUp', label: 'Move up' });
  if (row.index < row.count - 1) actions.push({ name: 'moveDown', label: 'Move down' });
  return { accessibilityActions: actions, onAccessibilityAction: (e) => row.move(e.nativeEvent.actionName === 'moveUp' ? -1 : 1) };
}

/**
 * The ≡ a row is carried by: hold it, then drag. `label` names the row for screen readers; pass
 * `accessible={false}` when the row's own button already offers Move up and Move down.
 */
export function DragHandle({ label, accessible = true }: { label: string; accessible?: boolean }) {
  const row = useContext(RowContext);
  const moves = useMoveActions();
  if (!row) return null;
  return (
    <GestureDetector gesture={row.gesture}>
      <View
        // Keeps the touch, so tapping the handle doesn't also open the row it sits in.
        onStartShouldSetResponder={() => true}
        accessible={accessible}
        accessibilityElementsHidden={!accessible}
        importantForAccessibility={accessible ? 'yes' : 'no-hide-descendants'}
        accessibilityLabel={accessible ? `Move ${label}, ${row.index + 1} of ${row.count}` : undefined}
        {...(accessible ? moves : null)}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <DragHandleIcon />
      </View>
    </GestureDetector>
  );
}

export function DragHandleIcon({ size = 22 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M5 8h14M5 12h14M5 16h14" stroke={colors.textFaint} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}
