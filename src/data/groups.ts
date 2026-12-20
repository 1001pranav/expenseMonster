import { groupProblem, type GroupDraft } from '@/domain/groups';
import type { YMD } from '@/domain/dates';
import type { Group, Scope } from '@/domain/types';
import { findById, insert, remove, restore, update } from '@/db/repo';

/**
 * Groups & travel (domain/groups.ts). A group only labels entries: saving, finishing or deleting one
 * never changes an entry's amount or how it counts.
 */

/** Save a group or trip; throws with the reason when it can't be saved as it is. */
export async function saveGroup(draft: GroupDraft & { scope: Scope }, id?: string): Promise<Group> {
  const problem = groupProblem(draft);
  if (problem) throw new Error(problem);
  const data = { ...draft, name: draft.name.trim(), note: draft.note?.trim() || null };
  if (id) {
    if (!findById('groups', id)) throw new Error('That group no longer exists');
    return update('groups', id, data);
  }
  return insert('groups', { ...data, settledAt: null });
}

/** Finished: listed under Past, no longer offered or put on new entries. */
export const finishGroup = (id: string, today: YMD) => update('groups', id, { settledAt: today });
export const reopenGroup = (id: string) => update('groups', id, { settledAt: null });

/**
 * Delete a group. Its entries keep pointing at it, so undo (restoreGroup) brings everything back;
 * while it's deleted they count as in no group everywhere (domain/groups.ts groupOf, withoutGroups).
 */
export const deleteGroup = (id: string) => remove('groups', id);
export const restoreGroup = (id: string) => restore('groups', id);

/** Put entries in a group (or take them out, with null). Returns how many changed. */
export async function setEntriesGroup(ids: readonly string[], groupId: string | null): Promise<number> {
  if (groupId && !findById('groups', groupId)) throw new Error('That group no longer exists');
  let changed = 0;
  for (const id of ids) {
    const t = findById('transactions', id);
    if (!t || t.deletedAt || t.groupId === groupId) continue;
    await update('transactions', id, { groupId });
    changed++;
  }
  return changed;
}
