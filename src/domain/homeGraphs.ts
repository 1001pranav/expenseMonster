/**
 * The graphs Home can show under "Your graphs", which the user picks and orders in Settings ›
 * Graphs on Home (or with Edit on Home itself). Kept to four: every graph pushes the rest of Home
 * further down and adds its own work to the screen opened most.
 */

export const HOME_GRAPHS = ['week', 'categories', 'month', 'budgets', 'months', 'family'] as const;
export type HomeGraph = (typeof HOME_GRAPHS)[number];

/** A new phone shows these two: the comparison people ask for first. */
export const DEFAULT_HOME_GRAPHS: readonly HomeGraph[] = ['week', 'categories'];

export const MAX_HOME_GRAPHS = 4;

export const GRAPH_INFO: Record<HomeGraph, { title: string; subtitle: string }> = {
  week: { title: 'This week', subtitle: 'Each day, next to last week' },
  categories: { title: 'Top categories', subtitle: 'Where your money went' },
  month: { title: 'Month so far', subtitle: 'Next to last month’s pace' },
  budgets: { title: 'Budgets', subtitle: 'What is left in each budget' },
  months: { title: 'Last 6 months', subtitle: 'Money in and money out' },
  family: { title: 'Who spent what', subtitle: 'Spending by each person' },
};

const isGraph = (v: unknown): v is HomeGraph => typeof v === 'string' && (HOME_GRAPHS as readonly string[]).includes(v);

/**
 * The saved list as the app can use it: known graphs only, each once, in the saved order, at most
 * four. An empty list is kept (the user removed them all); anything that isn't a list (an older
 * app version, a damaged backup) means the default.
 */
export function normalizeHomeGraphs(value: unknown): HomeGraph[] {
  if (!Array.isArray(value)) return [...DEFAULT_HOME_GRAPHS];
  const out: HomeGraph[] = [];
  for (const v of value) if (isGraph(v) && !out.includes(v)) out.push(v);
  return out.slice(0, MAX_HOME_GRAPHS);
}

/** Adds a graph at the end, unless it's already there or Home is full. */
export function addGraph(list: readonly HomeGraph[], id: HomeGraph): HomeGraph[] {
  return list.includes(id) || list.length >= MAX_HOME_GRAPHS ? [...list] : [...list, id];
}

export const removeGraph = (list: readonly HomeGraph[], id: HomeGraph): HomeGraph[] => list.filter((g) => g !== id);

/** Moves the graph at `from` to `to`, the others closing up behind it. Out-of-range moves change nothing. */
export function moveGraph(list: readonly HomeGraph[], from: number, to: number): HomeGraph[] {
  const next = [...list];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** The Settings row's subtitle: "This week, Top categories and 1 more". */
export function graphsSummary(list: readonly HomeGraph[]): string {
  const names = list.map((g) => GRAPH_INFO[g].title);
  if (!names.length) return 'None on Home';
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}
