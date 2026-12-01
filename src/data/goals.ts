import type { Goal } from '@/domain/types';
import { insert, update, type NewRow } from '@/db/repo';
import { getState } from '@/db/store';

/**
 * Saving goals (domain/goals.ts). Which investments count towards a goal is stored on the holding
 * (`goalId`), so a holding is in one goal at most, by construction, and moving it between goals is one
 * edit that can't be claimed twice by two phones.
 */

/**
 * Make exactly `holdingIds` the holdings counting towards the goal. A holding that was in another goal
 * moves here; one that was here and isn't listed is let go. Only holdings that change are written.
 */
export async function linkHoldings(goalId: string, holdingIds: string[]): Promise<void> {
  const want = new Set(holdingIds);
  for (const h of getState().tables.holdings) {
    if (want.has(h.id) && h.goalId !== goalId) await update('holdings', h.id, { goalId });
    else if (!want.has(h.id) && h.goalId === goalId) await update('holdings', h.id, { goalId: null });
  }
}

/** Save a new goal, or change one (`id`), and its linked holdings. */
export async function saveGoal(data: NewRow<'goals'>, holdingIds: string[], id?: string): Promise<Goal> {
  const goal = id ? await update('goals', id, data) : await insert('goals', data);
  await linkHoldings(goal.id, holdingIds);
  return goal;
}
