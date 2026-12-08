/**
 * Which chips fit in a few wrapped rows, worked out from their measured widths, so a long list
 * shows its first few in place and ends with an "All" chip instead of sliding sideways forever.
 * Kept free of React Native so it can be tested directly.
 */

export interface Measured {
  key: string;
  width: number;
}

/** Whether chips of these widths fit in `rows` rows of `box`, laid out the way flex-wrap does. */
function fits(widths: number[], box: number, rows: number, gap: number): boolean {
  // A pixel of slack: measured widths are fractional and layout rounds them.
  const room = box - 1;
  let row = 1;
  let x = 0;
  for (const w of widths) {
    if (x > 0 && x + gap + w > room) {
      row++;
      x = 0;
    }
    x = x > 0 ? x + gap + w : w;
    if (row > rows) return false;
  }
  return true;
}

/** How many of the chips, in order, fit; when not all do, room is kept on the last row for `tail`. */
export function fitCount(widths: number[], tail: number, box: number, rows: number, gap: number): { count: number; tail: boolean } {
  if (fits(widths, box, rows, gap)) return { count: widths.length, tail: false };
  for (let k = widths.length - 1; k > 0; k--) if (fits([...widths.slice(0, k), tail], box, rows, gap)) return { count: k, tail: true };
  return { count: 0, tail: true };
}

/**
 * The chips to show, in order. Chips stay where they are when one of them is picked; a picked chip
 * that wouldn't be shown (chosen from the full list) comes first instead, so the choice is in view.
 */
export function chipsThatFit(items: Measured[], tail: number, box: number, rows: number, gap: number, pinned?: string | null): { keys: string[]; tail: boolean } {
  const first = fitCount(
    items.map((i) => i.width),
    tail,
    box,
    rows,
    gap,
  );
  const at = pinned ? items.findIndex((i) => i.key === pinned) : -1;
  if (at < first.count) return { keys: items.slice(0, first.count).map((i) => i.key), tail: first.tail };
  const moved = [items[at], ...items.filter((_, i) => i !== at)];
  const second = fitCount(
    moved.map((i) => i.width),
    tail,
    box,
    rows,
    gap,
  );
  return { keys: moved.slice(0, second.count).map((i) => i.key), tail: second.tail };
}
