import { useLocalSearchParams } from 'expo-router';
import { GroupForm } from '@/ui/forms/GroupForm';

/** New trip or group (`kind`), or editing one (`id`). */
export default function NewGroup() {
  const { id, kind } = useLocalSearchParams<{ id?: string; kind?: string }>();
  return <GroupForm id={id || undefined} kind={kind === 'group' ? 'group' : kind === 'trip' ? 'trip' : undefined} />;
}
