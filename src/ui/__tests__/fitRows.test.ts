import { chipsThatFit, fitCount } from '../fitRows';

const chips = (...widths: number[]) => widths.map((width, i) => ({ key: `c${i}`, width }));

describe('fitCount', () => {
  it('shows everything, with no "All" chip, when it all fits', () => {
    // 100 + 8 + 100 + 8 + 100 = 316 on row one, 100 on row two.
    expect(fitCount([100, 100, 100, 100], 60, 320, 2, 8)).toEqual({ count: 4, tail: false });
  });

  it('keeps room on the last row for the "All" chip', () => {
    // Six fill both rows (100 + 8 + 100 + 8 + 100 = 316 each); a seventh doesn't fit, and the 60 wide
    // "All" needs the sixth's place: five chips and "All".
    expect(fitCount([100, 100, 100, 100, 100, 100], 60, 320, 2, 8)).toEqual({ count: 6, tail: false });
    expect(fitCount([100, 100, 100, 100, 100, 100, 100], 60, 320, 2, 8)).toEqual({ count: 5, tail: true });
  });

  it('wraps a chip that only just doesn’t fit', () => {
    // 150 + 8 + 160 = 318 needs the pixel of slack it doesn't have in 318.
    expect(fitCount([150, 160], 60, 318, 1, 8)).toEqual({ count: 1, tail: true });
    expect(fitCount([150, 160], 60, 319, 1, 8)).toEqual({ count: 2, tail: false });
  });

  it('gives a chip wider than the row a row of its own', () => {
    expect(fitCount([400, 50], 60, 320, 2, 8)).toEqual({ count: 2, tail: false });
    expect(fitCount([400, 400, 50], 60, 320, 2, 8)).toEqual({ count: 1, tail: true });
  });

  it('shows only the "All" chip when nothing else fits beside it', () => {
    expect(fitCount([300, 300], 100, 320, 1, 8)).toEqual({ count: 0, tail: true });
  });

  it('handles an empty list', () => {
    expect(fitCount([], 60, 320, 2, 8)).toEqual({ count: 0, tail: false });
  });
});

describe('chipsThatFit', () => {
  const list = chips(100, 100, 100, 100, 100, 100, 100);

  it('leaves chips where they are when a shown one is picked', () => {
    expect(chipsThatFit(list, 60, 320, 2, 8, 'c2')).toEqual({ keys: ['c0', 'c1', 'c2', 'c3', 'c4'], tail: true });
    expect(chipsThatFit(list, 60, 320, 2, 8, null)).toEqual({ keys: ['c0', 'c1', 'c2', 'c3', 'c4'], tail: true });
  });

  it('brings a picked chip that wasn’t shown to the front', () => {
    expect(chipsThatFit(list, 60, 320, 2, 8, 'c6')).toEqual({ keys: ['c6', 'c0', 'c1', 'c2', 'c3'], tail: true });
  });

  it('refits around a wider picked chip', () => {
    const wide = [...chips(100, 100, 100, 100, 100), { key: 'long', width: 250 }];
    // "long" first takes most of row one; row two: 100 100 + All.
    expect(chipsThatFit(wide, 60, 320, 2, 8, 'long')).toEqual({ keys: ['long', 'c0', 'c1'], tail: true });
  });

  it('ignores a pick that isn’t in the list', () => {
    expect(chipsThatFit(list, 60, 320, 2, 8, 'gone').keys).toEqual(['c0', 'c1', 'c2', 'c3', 'c4']);
  });
});
