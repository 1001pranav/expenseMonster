import { DEFAULT_HOME_GRAPHS, MAX_HOME_GRAPHS, addGraph, graphsSummary, moveGraph, normalizeHomeGraphs, removeGraph, type HomeGraph } from '../homeGraphs';

describe('normalizeHomeGraphs', () => {
  it('keeps known graphs once each, in the saved order', () => {
    expect(normalizeHomeGraphs(['month', 'week', 'month', 'family'])).toEqual(['month', 'week', 'family']);
  });

  it('drops graphs this version doesn’t know, and anything that isn’t a name', () => {
    expect(normalizeHomeGraphs(['week', 'forecast', 42, null, { id: 'budgets' }, 'budgets'])).toEqual(['week', 'budgets']);
  });

  it('keeps four at most', () => {
    expect(normalizeHomeGraphs(['week', 'categories', 'month', 'budgets', 'months', 'family'])).toHaveLength(MAX_HOME_GRAPHS);
  });

  it('keeps an empty list: the user took every graph off', () => {
    expect(normalizeHomeGraphs([])).toEqual([]);
  });

  it('falls back to the default when nothing usable was saved', () => {
    for (const v of [undefined, null, 'week', 7, {}]) expect(normalizeHomeGraphs(v)).toEqual(DEFAULT_HOME_GRAPHS);
  });

  it('never hands out the default list itself', () => {
    const a = normalizeHomeGraphs(undefined);
    a.push('family');
    expect(DEFAULT_HOME_GRAPHS).toEqual(['week', 'categories']);
  });
});

describe('editing the list', () => {
  const three: HomeGraph[] = ['week', 'categories', 'month'];

  it('adds at the end, not twice, and not past four', () => {
    expect(addGraph(three, 'budgets')).toEqual(['week', 'categories', 'month', 'budgets']);
    expect(addGraph(three, 'week')).toEqual(three);
    expect(addGraph(['week', 'categories', 'month', 'budgets'], 'family')).toEqual(['week', 'categories', 'month', 'budgets']);
  });

  it('removes one', () => {
    expect(removeGraph(three, 'categories')).toEqual(['week', 'month']);
    expect(removeGraph(three, 'family')).toEqual(three);
  });

  it('moves one, the rest closing up', () => {
    expect(moveGraph(three, 0, 2)).toEqual(['categories', 'month', 'week']);
    expect(moveGraph(three, 2, 0)).toEqual(['month', 'week', 'categories']);
    expect(moveGraph(three, 1, 1)).toEqual(three);
    expect(moveGraph(three, 0, 3)).toEqual(three);
    expect(moveGraph(three, -1, 0)).toEqual(three);
  });

  it('never changes the list it was given', () => {
    const list: HomeGraph[] = ['week', 'categories'];
    addGraph(list, 'month');
    removeGraph(list, 'week');
    moveGraph(list, 0, 1);
    expect(list).toEqual(['week', 'categories']);
  });
});

describe('graphsSummary', () => {
  it('names one or two, then counts the rest', () => {
    expect(graphsSummary([])).toBe('None on Home');
    expect(graphsSummary(['week'])).toBe('This week');
    expect(graphsSummary(['week', 'categories'])).toBe('This week and Top categories');
    expect(graphsSummary(['week', 'categories', 'month'])).toBe('This week, Top categories and 1 more');
    expect(graphsSummary(['month', 'week', 'budgets', 'family'])).toBe('Month so far, This week and 2 more');
  });
});
