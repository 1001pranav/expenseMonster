import { useLocalSearchParams } from 'expo-router';
import { ADDABLE_KINDS } from '@/domain/goals';
import type { GoalKind } from '@/domain/types';
import { GoalForm } from '@/ui/forms/GoalForm';

export default function NewGoal() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  // A kind in the link (from a lesson) starts the form on it; anything else is ignored.
  const start = ADDABLE_KINDS.find((k) => k === kind) as GoalKind | undefined;
  return <GoalForm kind={start} />;
}
