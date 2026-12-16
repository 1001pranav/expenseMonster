import { settleOrder, shift, slotTop, totalHeight } from '../sortableMath';

const even = { a: 64, b: 64, c: 64, d: 64 };
const abcd = ['a', 'b', 'c', 'd'];

describe('slotTop and totalHeight', () => {
  it('adds up the rows above', () => {
    expect(slotTop(abcd, even, 'a')).toBe(0);
    expect(slotTop(abcd, even, 'c')).toBe(128);
    expect(slotTop(['x', 'y'], { x: 192, y: 64 }, 'y')).toBe(192);
    expect(totalHeight(abcd, even)).toBe(256);
  });
});

describe('settleOrder', () => {
  it('swaps once a row of the same height is half covered, not before', () => {
    // b lives at 64; the middle of c is at 160, so b's bottom has to pass it.
    expect(settleOrder(abcd, even, 'b', 64 + 31)).toBe(abcd);
    expect(settleOrder(abcd, even, 'b', 64 + 33)).toEqual(['a', 'c', 'b', 'd']);
    expect(settleOrder(abcd, even, 'c', 128 - 33)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('passes several rows at once when the finger jumps', () => {
    expect(settleOrder(abcd, even, 'a', 192)).toEqual(['b', 'c', 'd', 'a']);
    expect(settleOrder(abcd, even, 'd', 0)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('does not flick back right after a swap', () => {
    const once = settleOrder(abcd, even, 'b', 64 + 40);
    expect(settleOrder(once, even, 'b', 64 + 40)).toBe(once);
  });

  it('carries a tall row (a parent with its children) past a short one by half of the short one', () => {
    const h = { food: 192, fuel: 64, rent: 64 };
    const order = ['food', 'fuel', 'rent'];
    // food covers 0–192; fuel's middle is at 224, so food's bottom must pass 224.
    expect(settleOrder(order, h, 'food', 31)).toBe(order);
    expect(settleOrder(order, h, 'food', 33)).toEqual(['fuel', 'food', 'rent']);
    // A short row moving up must cover half of the tall one: its top above 96.
    expect(settleOrder(order, h, 'fuel', 97)).toBe(order);
    expect(settleOrder(order, h, 'fuel', 95)).toEqual(['fuel', 'food', 'rent']);
  });

  it('leaves the order alone for a key it does not hold', () => {
    expect(settleOrder(abcd, even, 'z', 0)).toBe(abcd);
  });
});

describe('shift', () => {
  it('moves one place and stops at the ends', () => {
    expect(shift(abcd, 'b', -1)).toEqual(['b', 'a', 'c', 'd']);
    expect(shift(abcd, 'b', 1)).toEqual(['a', 'c', 'b', 'd']);
    expect(shift(abcd, 'a', -1)).toBe(abcd);
    expect(shift(abcd, 'd', 1)).toBe(abcd);
  });
});
