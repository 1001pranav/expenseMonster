import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { GLOSSARY, LEARN_DISCLAIMER, LESSONS, LESSON_GROUPS, lessonHref, suggestedLessons, type Lesson, type LessonGroup } from '@/domain/lessons';
import { List, ListRow, Section, Txt, type IconName } from '@/ui/components/core';
import { Segmented } from '@/ui/components/forms';
import { Screen } from '@/ui/components/Screen';
import { useLearnContext } from '@/ui/hooks/useLearnContext';
import { space } from '@/ui/theme';

const GROUP_ICON: Record<LessonGroup, IconName> = {
  basics: 'wallet-outline',
  protect: 'shield-checkmark-outline',
  debt: 'card-outline',
  grow: 'trending-up-outline',
  retire: 'sunny-outline',
  safe: 'lock-closed-outline',
};

/** Short money lessons and a glossary. What the app finds at risk is suggested first. */
export default function Learn() {
  const ctx = useLearnContext();
  const [view, setView] = useState<'lessons' | 'glossary'>('lessons');
  const suggested = useMemo(() => suggestedLessons(ctx), [ctx]);
  const row = (l: Lesson) => <ListRow key={l.id} icon={GROUP_ICON[l.group]} title={l.title} subtitle={l.hook} chevron onPress={() => router.push(lessonHref(l.id))} />;

  return (
    <Screen title="Learn" subtitle="Short lessons on money" back>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'lessons', label: 'Lessons' },
          { value: 'glossary', label: 'Glossary' },
        ]}
      />
      {view === 'lessons' ? (
        <>
          {suggested.length ? (
            <Section title="Worth a look first">
              <List>{suggested.map(row)}</List>
              <Txt variant="small" tone="faint">
                Picked from your own entries: these are the areas the app finds at risk or worth watching.
              </Txt>
            </Section>
          ) : null}
          {LESSON_GROUPS.map((g) => (
            <Section key={g.id} title={g.label}>
              <List>{LESSONS.filter((l) => l.group === g.id).map(row)}</List>
            </Section>
          ))}
        </>
      ) : (
        <View style={{ gap: space(2) }}>
          {GLOSSARY.map((t) => (
            <View key={t.term} style={{ gap: 2 }}>
              <Txt variant="bodyStrong">{t.term}</Txt>
              <Txt variant="small" tone="muted">
                {t.meaning}
              </Txt>
            </View>
          ))}
        </View>
      )}
      <Txt variant="small" tone="faint">
        {LEARN_DISCLAIMER}
      </Txt>
    </Screen>
  );
}
