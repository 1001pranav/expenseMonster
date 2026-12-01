import { useCallback, useState } from 'react';
import { sharesFor } from '@/domain/goals';
import type { HoldingSummary } from '@/domain/investments';

/**
 * A form's draft of how investments count towards its goal: holding id → percent, 0 or absent for none.
 * Starts from what the goal already has; `set` with 0 takes a holding out.
 */
export function useShares(goalId: string | undefined, summaries: HoldingSummary[]) {
  const [shares, setShares] = useState<Record<string, number>>(() => (goalId ? sharesFor(goalId, summaries) : {}));
  const set = useCallback((holdingId: string, percent: number) => {
    setShares((s) => {
      const next = { ...s };
      if (percent > 0) next[holdingId] = Math.min(100, Math.round(percent));
      else delete next[holdingId];
      return next;
    });
  }, []);
  return [shares, set] as const;
}
