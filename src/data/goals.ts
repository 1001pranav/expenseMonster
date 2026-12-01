import { applyShare, sameShares, sharesOf, withShares } from '@/domain/goals';
import type { Goal } from '@/domain/types';
import { insert, update, type NewRow } from '@/db/repo';
import { getState } from '@/db/store';

/**
 * Saving goals (domain/goals.ts). How an investment is split across goals is stored on the holding
 * (`goalShares`), so one holding is one record: two phones editing its split are caught as a conflict
 * like any other edit, instead of both claiming it separately.
 */

/**
 * Make `shares` (holding id → percent) what counts towards the goal. This goal wins: where it asks for
 * more of a holding than is free, the other goals' shares shrink to fit (domain/goals.ts applyShare).
 * Only holdings whose split changes are written; goals that no longer exist are let go on the way.
 */
export async function linkHoldings(goalId: string, shares: Record<string, number>): Promise<void> {
  const { tables } = getState();
  const live = new Set([...tables.goals.map((g) => g.id), goalId]);
  for (const h of tables.holdings) {
    const current = sharesOf(h);
    const next = applyShare(current, goalId, shares[h.id] ?? 0, live);
    if (!sameShares(current, next)) await update('holdings', h.id, withShares(next));
  }
}

/** Save a new goal, or change one (`id`), and how its investments are split. */
export async function saveGoal(data: NewRow<'goals'>, shares: Record<string, number>, id?: string): Promise<Goal> {
  const goal = id ? await update('goals', id, data) : await insert('goals', data);
  await linkHoldings(goal.id, shares);
  return goal;
}
