import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { LEARN_DISCLAIMER, lessonById } from '@/domain/lessons';
import { Button, Card, EmptyState, Row, Txt } from '@/ui/components/core';
import { Screen } from '@/ui/components/Screen';
import { useLearnContext } from '@/ui/hooks/useLearnContext';
import { space } from '@/ui/theme';

/** One lesson: a few short points, the reader's own numbers where there are any, and one thing to try. */
export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ctx = useLearnContext();
  const lesson = lessonById(id ?? '');
  if (!lesson) {
    return (
      <Screen title="Lesson" back>
        <EmptyState icon="alert-circle-outline" title="Lesson not found" body="It may have been renamed in an update." />
      </Screen>
    );
  }
  const standing = lesson.standing?.(ctx) ?? null;
  const tryThis = lesson.tryThis;

  return (
    <Screen back footer={tryThis ? <Button title={tryThis.label} icon="arrow-forward" size="lg" onPress={() => router.push(tryThis.href as never)} /> : undefined}>
      <View style={{ gap: space(0.75) }}>
        <Txt variant="h1" accessibilityRole="header">
          {lesson.title}
        </Txt>
        <Txt tone="muted">{lesson.hook}</Txt>
      </View>

      {standing ? (
        <Card tone="alt" style={{ gap: 6 }}>
          <Txt variant="bodyStrong">Where you stand</Txt>
          <Txt>{standing}</Txt>
        </Card>
      ) : null}

      <View style={{ gap: space(1.75) }}>
        {lesson.points.map((p, i) => (
          <Row key={i} gap={1.25} style={{ alignItems: 'flex-start' }}>
            <Txt tone="faint">•</Txt>
            <Txt style={{ flex: 1 }}>{p}</Txt>
          </Row>
        ))}
      </View>

      <Txt variant="small" tone="faint">
        {LEARN_DISCLAIMER}
      </Txt>
    </Screen>
  );
}
