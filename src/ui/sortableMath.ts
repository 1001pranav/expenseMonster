/**
 * Where rows sit in a list reordered by dragging (components/Sortable.tsx). Pure, so it runs on the
 * UI thread as worklets and in tests. Rows can differ in height (a category carries its
 * sub-categories with it), so a row's place is the heights of the rows above it added up.
 */

export type Heights = Readonly<Record<string, number>>;

/** The top of `key`'s slot: the heights of the rows above it, added up. */
export function slotTop(order: readonly string[], heights: Heights, key: string): number {
  'worklet';
  let top = 0;
  for (const k of order) {
    if (k === key) return top;
    top += heights[k] ?? 0;
  }
  return top;
}

export function totalHeight(order: readonly string[], heights: Heights): number {
  'worklet';
  let sum = 0;
  for (const k of order) sum += heights[k] ?? 0;
  return sum;
}

/**
 * The order once the row being carried, its top now at `top`, has passed every row it covers half
 * of: up while its top edge is above the middle of the row over it, down while its bottom edge is
 * below the middle of the row under it. Rows of any height swap without flickering back. Returns
 * `order` itself when nothing moved.
 */
export function settleOrder(order: readonly string[], heights: Heights, key: string, top: number): readonly string[] {
  'worklet';
  let i = order.indexOf(key);
  if (i < 0) return order;
  const h = heights[key] ?? 0;
  let slot = slotTop(order, heights, key);
  let next: string[] | null = null;
  for (;;) {
    const list = next ?? order;
    if (i > 0) {
      const above = list[i - 1];
      const ha = heights[above] ?? 0;
      if (top < slot - ha / 2) {
        next = next ?? [...order];
        next[i - 1] = key;
        next[i] = above;
        i -= 1;
        slot -= ha;
        continue;
      }
    }
    if (i < list.length - 1) {
      const below = list[i + 1];
      const hb = heights[below] ?? 0;
      if (top + h > slot + h + hb / 2) {
        next = next ?? [...order];
        next[i + 1] = key;
        next[i] = below;
        i += 1;
        slot += hb;
        continue;
      }
    }
    return next ?? order;
  }
}

/** `key` moved one place up (-1) or down (+1); `order` itself at either end. */
export function shift(order: readonly string[], key: string, by: -1 | 1): readonly string[] {
  const i = order.indexOf(key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const next = [...order];
  next[i] = order[j];
  next[j] = key;
  return next;
}
