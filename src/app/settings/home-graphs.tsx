import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { DEFAULT_HOME_GRAPHS, GRAPH_INFO, HOME_GRAPHS, MAX_HOME_GRAPHS, addGraph, removeGraph, type HomeGraph } from '@/domain/homeGraphs';
import { saveSettings } from '@/db/repo';
import { useStore } from '@/db/store';
import { useMembers } from '@/data/hooks';
import { List, Txt } from '@/ui/components/core';
import { toast } from '@/ui/components/feedback';
import { GraphThumb, familyReady } from '@/ui/components/HomeGraphs';
import { Screen } from '@/ui/components/Screen';
import { DragHandle, DragHandleIcon, SortableList } from '@/ui/components/Sortable';
import { fonts, radius, space, useTheme } from '@/ui/theme';

/**
 * Settings › Graphs on Home, also opened by Edit on Home: which graphs "Your graphs" shows, and in
 * what order. Hold a row's handle and drag it to reorder (screen readers get Move up and Move down
 * on it); every change is saved as it's made.
 */

const ROW = 72;

export default function HomeGraphsEditor() {
  const { colors } = useTheme();
  const graphs = useStore((s) => s.settings.homeGraphs);
  const family = familyReady(useMembers());
  const full = graphs.length >= MAX_HOME_GRAPHS;
  const more = HOME_GRAPHS.filter((g) => !graphs.includes(g));
  const isDefault = graphs.join() === DEFAULT_HOME_GRAPHS.join();
  const save = (next: readonly HomeGraph[]) => saveSettings({ homeGraphs: next });

  const reset = () => {
    const before = graphs;
    save(DEFAULT_HOME_GRAPHS);
    toast('Home is back to its default graphs', { actionLabel: 'Undo', onAction: () => save(before) });
  };

  return (
    <Screen title="Graphs on Home" back sortable>
      <Txt tone="muted" style={{ marginHorizontal: 4, fontSize: 15, lineHeight: 21 }}>
        Pick up to {MAX_HOME_GRAPHS}. Home shows them in this order, below your bills.
      </Txt>

      <View style={{ gap: space(1.25) }}>
        <Head title="On Home" right={`${graphs.length} of ${MAX_HOME_GRAPHS}`} />
        {graphs.length ? (
          <>
            <SortableList
              items={graphs}
              keyOf={(g) => g}
              heightOf={() => ROW}
              onReorder={(keys) => save(keys as HomeGraph[])}
              separatorInset={60}
              accessibilityLabel="Graphs on Home, in order"
              card
              renderItem={(g) => (
                <OnHomeRow graph={g} subtitle={g === 'family' && !family ? 'Shows once you add a family member' : GRAPH_INFO[g].subtitle} onRemove={() => save(removeGraph(graphs, g))} />
              )}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 }}>
              <Txt variant="caption" tone="faint" style={{ fontSize: 13, lineHeight: 18 }}>
                Hold
              </Txt>
              <DragHandleIcon size={16} />
              <Txt variant="caption" tone="faint" style={{ fontSize: 13, lineHeight: 18, flexShrink: 1 }}>
                and drag to change the order.
              </Txt>
            </View>
          </>
        ) : (
          <View style={{ minHeight: ROW, paddingHorizontal: space(2), paddingVertical: 14, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong, justifyContent: 'center' }}>
            <Txt variant="small" tone="muted">
              Nothing on Home yet. Add a graph from the list below.
            </Txt>
          </View>
        )}
      </View>

      <View style={{ gap: space(1.25) }}>
        <Head title="More graphs" />
        {full ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space(1), paddingHorizontal: 4 }}>
            <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} style={{ marginTop: 1 }} />
            <Txt variant="small" tone="muted" style={{ flex: 1 }}>
              Home has {MAX_HOME_GRAPHS} graphs, the most it shows. Remove one to add another.
            </Txt>
          </View>
        ) : null}
        <List inset={60}>
          {more.map((g) => {
            const waiting = g === 'family' && !family;
            return (
              <GraphRow
                key={g}
                graph={g}
                subtitle={waiting ? 'Add a family member first' : undefined}
                disabled={full || waiting}
                onPress={() => save(addGraph(graphs, g))}
                label={waiting ? `${GRAPH_INFO[g].title}: add a family member first` : full ? `Add ${GRAPH_INFO[g].title}: Home already has ${MAX_HOME_GRAPHS} graphs` : `Add ${GRAPH_INFO[g].title} to Home`}
              />
            );
          })}
        </List>
      </View>

      <Pressable
        onPress={reset}
        disabled={isDefault}
        accessibilityRole="button"
        accessibilityState={{ disabled: isDefault }}
        style={({ pressed }) => ({ alignSelf: 'center', minHeight: 44, paddingHorizontal: space(2), justifyContent: 'center', opacity: isDefault ? 0.4 : pressed ? 0.6 : 1 })}
      >
        <Txt style={{ color: colors.primary, fontSize: 15, fontWeight: fonts.semibold }}>Reset to default</Txt>
      </Pressable>
    </Screen>
  );
}

function Head({ title, right }: { title: string; right?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4 }}>
      <Txt variant="section" accessibilityRole="header">
        {title}
      </Txt>
      {right ? (
        <Txt tone="muted" style={{ fontSize: 15, fontWeight: fonts.semibold, fontVariant: ['tabular-nums'] }}>
          {right}
        </Txt>
      ) : null}
    </View>
  );
}

/** A graph on Home: remove on the left, the handle to drag it by on the right. */
function OnHomeRow({ graph, subtitle, onRemove }: { graph: HomeGraph; subtitle: string; onRemove: () => void }) {
  const { colors } = useTheme();
  const title = GRAPH_INFO[graph].title;
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 }}>
      <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${title} from Home`} style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <RoundGlyph sign="minus" fill={colors.expense} />
      </Pressable>
      <GraphThumb graph={graph} />
      <View style={{ flex: 1, minWidth: 0, marginLeft: space(1) }}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {title}
        </Txt>
        <Txt variant="small" tone="muted" numberOfLines={1}>
          {subtitle}
        </Txt>
      </View>
      <DragHandle label={title} />
    </View>
  );
}

/** A graph that isn't on Home: tap the row to add it. */
function GraphRow({ graph, subtitle, disabled, onPress, label }: { graph: HomeGraph; subtitle?: string; disabled: boolean; onPress: () => void; label: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({ minHeight: ROW, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4, paddingRight: space(2), backgroundColor: pressed ? colors.surfaceAlt : undefined })}
    >
      <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}>
        <RoundGlyph sign="plus" fill={disabled ? colors.borderStrong : colors.primary} />
      </View>
      <GraphThumb graph={graph} />
      <View style={{ flex: 1, minWidth: 0, marginLeft: space(1) }}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {GRAPH_INFO[graph].title}
        </Txt>
        <Txt variant="small" tone="muted" numberOfLines={1}>
          {subtitle ?? GRAPH_INFO[graph].subtitle}
        </Txt>
      </View>
    </Pressable>
  );
}

/** The round red minus and blue plus, the sign drawn in the colour meant to sit on them. */
function RoundGlyph({ sign, fill }: { sign: 'plus' | 'minus'; fill: string }) {
  const { colors } = useTheme();
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={10} fill={fill} />
      <Path d={sign === 'plus' ? 'M12 7.5v9M7.5 12h9' : 'M7.5 12h9'} stroke={colors.primaryText} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}
