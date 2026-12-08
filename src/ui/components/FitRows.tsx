import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { chipsThatFit } from '../fitRows';

/**
 * Chips in at most `rows` wrapped rows, ending with `tail` (an "All" chip) when they don't all fit:
 * the first few in place, never a row that slides sideways. Every chip is also laid out once,
 * hidden, to measure it, so long names and large text sizes still fit. `pinned` (the picked one)
 * is brought to the front if it wouldn't otherwise be shown.
 */
export function FitRows<T>({
  items,
  keyOf,
  render,
  tail,
  rows,
  gap = 8,
  pinned,
}: {
  items: T[];
  keyOf: (item: T) => string;
  render: (item: T) => ReactNode;
  tail: ReactNode;
  rows: number;
  gap?: number;
  pinned?: string | null;
}) {
  const [box, setBox] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [tailWidth, setTailWidth] = useState(0);
  const note = (key: string, width: number) => setWidths((m) => (m[key] !== undefined && Math.abs(m[key] - width) < 0.5 ? m : { ...m, [key]: width }));

  const ready = box > 0 && tailWidth > 0 && items.every((i) => widths[keyOf(i)] !== undefined);
  const byKey = new Map(items.map((i) => [keyOf(i), i]));
  const fit = ready ? chipsThatFit(items.map((i) => ({ key: keyOf(i), width: widths[keyOf(i)] })), tailWidth, box, rows, gap, pinned) : null;
  // Until everything is measured (the first frame, while the sheet slides in): a few, then the tail.
  const shown = fit ? fit.keys.map((k) => byKey.get(k)).filter((i): i is T => i !== undefined) : items.slice(0, 3);
  const withTail = fit ? fit.tail : items.length > 3;

  return (
    <View onLayout={(e) => setBox(e.nativeEvent.layout.width)}>
      {/* The measuring copy: as wide as the real rows (so a name too long for a row is cut the same way), invisible, untouchable. */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', flexWrap: 'wrap', opacity: 0 }}>
        {items.map((i) => (
          <View key={keyOf(i)} onLayout={(e) => note(keyOf(i), e.nativeEvent.layout.width)}>
            {render(i)}
          </View>
        ))}
        <View onLayout={(e) => setTailWidth(e.nativeEvent.layout.width)}>{tail}</View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {shown.map((i) => (
          <View key={keyOf(i)}>{render(i)}</View>
        ))}
        {withTail ? tail : null}
      </View>
    </View>
  );
}
