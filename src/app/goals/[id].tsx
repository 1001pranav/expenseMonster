import { Redirect, useLocalSearchParams } from 'expo-router';
import { useTable } from '@/data/hooks';
import { GoalForm } from '@/ui/forms/GoalForm';

export default function EditGoal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goal = useTable('goals').find((g) => g.id === id);
  // Retirement has its own planner; this form would blank its age and spending on save.
  if (goal?.kind === 'retirement') return <Redirect href={{ pathname: '/retirement', params: { id: goal.id } }} />;
  return <GoalForm id={id} />;
}
