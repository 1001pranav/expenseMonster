import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { spendByCategory } from '@/domain/budget';
import { buildCardLedger } from '@/domain/creditCard';
import { addMonths, formatDay, formatMonth, monthKey, shortMonth } from '@/domain/dates';
import { loanEmisPaid } from '@/domain/dues';
import { scheduleFor } from '@/domain/emi';
import type { Paise } from '@/domain/money';
import type { Transaction } from '@/domain/types';
import { withoutGroups } from '@/domain/groups';
import { financialHealth } from '@/domain/health';
import { comparableChange, monthDailySpend, monthTotals, monthlySeries } from '@/domain/transactions';
import { useCategoryMap, useConfirmed, usePayday, useTable, useToday } from '@/data/hooks';
import { Bars, HeatCalendar, LineChart, RankedBars, type Slice } from '@/ui/components/charts';
import { Card, IconButton, Money, Row, Txt, useMoneyText } from '@/ui/components/core';
import { Segmented, SwitchRow } from '@/ui/components/forms';
import { TaxBody } from '../tax';
import { GlassButton, HeroCard, HeroScreen, HeroTabs, ON_HERO, ON_HERO_MUTED } from '@/ui/components/Screen';
import { fonts, space, useTheme } from '@/ui/theme';

type Range = 'month' | 'quarter' | 'year';

export default function Insights() {
  const { colors } = useTheme();
  const money = useMoneyText();
  const today = useToday();
  const confirmed = useConfirmed();
  const groups = useTable('groups');
  const hasGroups = groups.some((g) => !g.deletedAt);
  // "Leave out trips and groups": compare months without one-offs like a holiday. Spending views
  // only; what you kept each month always counts everything (leaving a trip out isn't saving).
  const [skipGroups, setSkipGroups] = useState(false);
  const txns = useMemo(() => (skipGroups && hasGroups ? withoutGroups(confirmed, groups) : confirmed), [skipGroups, hasGroups, confirmed, groups]);
  const cats = useCategoryMap();
  const budgets = useTable('budgets');
  const cards = useTable('cards');
  const overrides = useTable('card_overrides');
  const loans = useTable('loans');
  const allTxns = useTable('transactions');
  const payday = usePayday();
  const [why, setWhy] = useState(false);
  const health = useMemo(() => financialHealth({ transactions: allTxns, loans, cards, cardOverrides: overrides, budgets, payday }, today, money), [allTxns, loans, cards, overrides, budgets, payday, today, money]);
  const [range, setRange] = useState<Range>('month');
  const [month, setMonth] = useState(monthKey(today));
  const [view, setView] = useState<'overview' | 'tax'>('overview');

  const months = range === 'month' ? 1 : range === 'quarter' ? 3 : 12;
  const monthList = Array.from({ length: months }, (_, i) => monthKey(addMonths(`${month}-01`, -i)));

  const fallbackColor = colors.textFaint;
  const slices: Slice[] = useMemo(() => {
    const total = new Map<string, Paise>();
    for (let i = 0; i < months; i++) {
      const m = monthKey(addMonths(`${month}-01`, -i));
      for (const [k, v] of spendByCategory(txns, m)) total.set(k, (total.get(k) ?? 0) + v);
    }
    return [...total.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id, value]) => ({ key: id, label: cats.get(id)?.name ?? 'Uncategorised', value, color: cats.get(id)?.color ?? fallbackColor }));
  }, [txns, month, months, cats, fallbackColor]);

  // Month on month always ends at the current month, so tapping a row doesn't shift the list.
  const currentMonth = monthKey(today);
  const todayDay = Number(today.slice(8));
  const [allMonths, setAllMonths] = useState(false);
  const mom = useMemo(() => monthOnMonth(txns, currentMonth, todayDay), [txns, currentMonth, todayDay]);
  /** Everything, trips included: what came in and what was kept. */
  const kept = useMemo(() => (txns === confirmed ? mom : monthOnMonth(confirmed, currentMonth, todayDay)), [txns, confirmed, mom, currentMonth, todayDay]);
  const keptBy = new Map(kept.map((k) => [k.month, k]));
  const momRows = [...mom].reverse();
  // A month in progress is compared with the same days of the previous month.
  const inProgress = month === currentMonth;
  const uptoDay = inProgress ? todayDay : 31;
  const prevMonth = monthKey(addMonths(`${month}-01`, -1));
  const sameDays = inProgress ? ` (${uptoDay === 1 ? '' : '1–'}${uptoDay} ${shortMonth(prevMonth)})` : '';
  const changeText = (ch: number) => (Math.abs(ch) < 0.005 ? 'same as' : `${ch > 0 ? 'up' : 'down'} ${Math.abs(Math.round(ch * 100))}% vs`);

  const heat = useMemo(() => monthDailySpend(txns, month), [txns, month]);

  const cardSpend = useMemo(
    () =>
      cards.map((c) => {
        const l = buildCardLedger(c, allTxns, overrides, today, undefined, loans);
        return { card: c, spend: l.cycles.slice(-months).reduce((a, x) => a + x.purchases - x.refunds, 0) };
      }),
    [cards, allTxns, overrides, loans, today, months],
  );

  const debt = useMemo(() => {
    const borrowed = loans.filter((l) => l.direction === 'borrowed' && !l.closed);
    if (!borrowed.length) return null;
    const points: number[] = [];
    const labels: string[] = [];
    for (let i = 0; i <= 60; i += 6) {
      const at = addMonths(today, i);
      let total = 0;
      for (const l of borrowed) {
        const s = scheduleFor(l);
        const paid = loanEmisPaid(l, allTxns, today);
        const idx = Math.max(paid, s.filter((r) => r.date <= at).length) - 1;
        total += idx < 0 ? l.principal : (s[idx]?.balance ?? 0);
      }
      points.push(total);
      labels.push(i === 0 ? 'Now' : `${shortMonth(monthKey(at))} ${at.slice(2, 4)}`);
    }
    return { points, labels };
  }, [loans, allTxns, today]);

  const savings = kept.map((s) => s.net);
  const opts = { compact: true } as const;
  // One plain sentence per chart: on a glance people read the sentence, not the chart.
  const momLine = (() => {
    const cur = mom[mom.length - 1];
    if (!cur || cur.change === null) return null;
    const prev = shortMonth(monthKey(addMonths(`${cur.month}-01`, -1)));
    const head = cur.month === currentMonth ? `So far in ${formatMonth(cur.month)}: ${money(cur.expense, opts)}` : `${formatMonth(cur.month)}: ${money(cur.expense, opts)}`;
    return `${head}, ${changeText(cur.change)} ${cur.month === currentMonth ? `the same days of ${prev}` : prev}.`;
  })();
  const savingsLine = (() => {
    const full = kept.filter((s) => s.month !== currentMonth && s.income);
    const last = full[full.length - 1];
    if (!last) return 'Add your income to see what you keep each month.';
    return last.net >= 0 ? `You kept ${money(last.net, opts)} in ${formatMonth(last.month)}.` : `You spent ${money(-last.net, opts)} more than came in during ${formatMonth(last.month)}.`;
  })();
  const topDay = heat.reduce<(typeof heat)[number] | null>((a, d) => (d.amount > (a?.amount ?? 0) ? d : a), null);
  const topCard = [...cardSpend].sort((a, b) => b.spend - a.spend)[0];
  const debtFree = debt ? debt.points.findIndex((p) => p <= 0) : -1;
  const topCat = slices[0];
  const prevCatSpend = topCat && range === 'month' ? (spendByCategory(txns, prevMonth, uptoDay).get(topCat.key) ?? 0) : 0;
  const takeaway = (() => {
    if (!topCat) return 'No spending recorded for this period yet.';
    if (range === 'month' && prevCatSpend) {
      const ch = (topCat.value - prevCatSpend) / prevCatSpend;
      return `${topCat.label} is your biggest spend: ${money(topCat.value, { compact: true })}, ${changeText(ch)} last month${sameDays}.`;
    }
    return `${topCat.label} is your biggest spend at ${money(topCat.value, { compact: true })}.`;
  })();

  return (
    <HeroScreen
      title="Activity"
      right={<GlassButton icon="sparkles" text="Ask" label="Ask the assistant" onPress={() => router.push('/assistant')} />}
      hero={
        <>
          <HeroTabs
            value="insights"
            onChange={(v) => v === 'list' && router.navigate('/activity')}
            options={[
              { value: 'list', label: 'Transactions' },
              { value: 'insights', label: 'Insights' },
            ]}
          />
          <HeroCard onPress={() => setWhy((v) => !v)} label={why ? 'Am I in good shape? Hide the reasons' : 'Am I in good shape? Show the reasons'} style={{ paddingVertical: 18, gap: 4 }}>
            <Txt variant="section" style={{ color: ON_HERO }}>
              Am I in good shape?
            </Txt>
            <Txt style={{ color: ON_HERO_MUTED, fontSize: 13, lineHeight: 18 }}>{why ? 'From your own entries. Tap to hide the reasons' : 'From your own entries. Tap to see why'}</Txt>
            <View style={{ marginTop: 8 }}>
              {health.map((m, i) => (
                <View key={m.key} style={{ paddingVertical: 10, gap: 4, borderTopWidth: i ? 1 : 0, borderTopColor: 'rgba(255,255,255,0.14)' }}>
                  <Row gap={1.25}>
                    <Txt style={{ flex: 1, color: ON_HERO, fontSize: 15, lineHeight: 20 }} numberOfLines={1}>
                      {m.label}
                    </Txt>
                    {m.status === 'unknown' ? (
                      <Txt style={{ color: ON_HERO_MUTED, fontSize: 13 }}>Not enough yet</Txt>
                    ) : (
                      <>
                        <Txt style={{ color: ON_HERO, fontSize: 15, lineHeight: 20, fontWeight: fonts.semibold, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
                          {m.value}
                        </Txt>
                        {/* The word, not only its colour, says how it's going. */}
                        <View style={{ paddingHorizontal: 10, paddingVertical: 2, borderRadius: 10, backgroundColor: HERO_STATUS[m.status][0] }}>
                          <Txt style={{ color: HERO_STATUS[m.status][1], fontSize: 12, lineHeight: 16, fontWeight: fonts.semibold }}>{HERO_STATUS[m.status][2]}</Txt>
                        </View>
                      </>
                    )}
                  </Row>
                  {why ? <Txt style={{ color: ON_HERO_MUTED, fontSize: 13, lineHeight: 18 }}>{m.reason}</Txt> : null}
                </View>
              ))}
            </View>
          </HeroCard>
        </>
      }
    >
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'overview', label: 'Overview' },
          { value: 'tax', label: 'Tax' },
        ]}
      />
      {view === 'tax' ? <TaxBody /> : (
        <>
          {hasGroups ? (
            <SwitchRow
              icon="airplane-outline"
              label="Leave out trips and groups"
              description="Compare months without one-offs like a holiday. What you kept still counts everything."
              value={skipGroups}
              onChange={setSkipGroups}
            />
          ) : null}

          {mom.length ? (
            <Panel title="Am I spending more than before?">
              <View style={{ gap: space(1.5) }}>
                {momLine ? <Txt variant="small" tone="muted">{momLine}</Txt> : null}
                {/* Invested (net of sales) as a second bar once there is any: money set aside, not spent. */}
                {mom.some((s) => s.invested > 0) ? (
                  <Bars
                    data={mom.map((s) => ({ key: s.month, label: shortMonth(s.month), tooltip: s.month === currentMonth ? `${formatMonth(s.month)} so far` : formatMonth(s.month), values: [s.expense, Math.max(0, s.invested)] }))}
                    colors={[colors.primary, colors.textFaint]}
                    legend={['Spent', 'Invested']}
                    height={150}
                    highlightLast
                  />
                ) : (
                  <Bars
                    data={mom.map((s) => ({ key: s.month, label: shortMonth(s.month), tooltip: s.month === currentMonth ? `${formatMonth(s.month)} so far` : formatMonth(s.month), values: [s.expense] }))}
                    colors={[colors.primary]}
                    height={150}
                    highlightLast
                  />
                )}
                <View>
                  {(allMonths ? momRows : momRows.slice(0, 6)).map((r, i) => {
                    const selected = range === 'month' && month === r.month;
                    const flat = r.change !== null && Math.abs(r.change) < 0.005;
                    return (
                      <Pressable
                        key={r.month}
                        onPress={() => {
                          setRange('month');
                          setMonth(r.month);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityHint="Shows this month's categories below"
                        style={({ pressed }) => ({
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: space(1),
                          paddingVertical: space(1.25),
                          paddingHorizontal: space(1),
                          marginHorizontal: -space(1),
                          borderRadius: 12,
                          borderTopWidth: i ? StyleSheet.hairlineWidth : 0,
                          borderTopColor: colors.border,
                          backgroundColor: selected ? colors.primarySoft : pressed ? colors.surfaceAlt : 'transparent',
                        })}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Txt variant="bodyStrong">
                            {formatMonth(r.month)}
                            {r.month === currentMonth ? ' · so far' : ''}
                          </Txt>
                          <Txt variant="small" tone="muted" numberOfLines={1}>
                            {(() => {
                              const k = keptBy.get(r.month) ?? r;
                              return k.income ? `In ${money(k.income, { compact: true })} · ${k.net < 0 ? 'Overspent' : 'Saved'} ${money(Math.abs(k.net), { compact: true })}` : 'No income recorded';
                            })()}
                          </Txt>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 2 }}>
                          <Money value={r.expense} variant="bodyStrong" decimals="never" />
                          {r.change !== null ? (
                            <Txt variant="small" tone={flat || r.change < 0 ? 'muted' : 'warn'}>
                              {flat ? 'Same as before' : `${r.change > 0 ? '↑' : '↓'} ${Math.min(999, Math.abs(Math.round(r.change * 100)))}%`}
                            </Txt>
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                {momRows.length > 6 ? (
                  <Pressable onPress={() => setAllMonths((v) => !v)} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
                    <Txt variant="small" tone="primary">
                      {allMonths ? 'Show fewer' : `Show all ${momRows.length} months`}
                    </Txt>
                  </Pressable>
                ) : null}
                <Txt variant="small" tone="muted">
                  Change is against the month before; the current month is compared with the same days of last month.
                </Txt>
              </View>
            </Panel>
          ) : null}

          <Segmented
            value={range}
            onChange={setRange}
            options={[
              { value: 'month', label: 'Month' },
              { value: 'quarter', label: 'Quarter' },
              { value: 'year', label: 'Year' },
            ]}
          />
          <Row style={{ justifyContent: 'space-between' }}>
            <IconButton name="chevron-back" label={range === 'month' ? 'Previous month' : 'Earlier'} onPress={() => setMonth(monthKey(addMonths(`${month}-01`, -1)))} />
            <Txt variant="h3">{range === 'month' ? formatMonth(month) : `${formatMonth(monthList[monthList.length - 1])} – ${formatMonth(month)}`}</Txt>
            <IconButton name="chevron-forward" label="Next month" disabled={month >= monthKey(today)} onPress={() => setMonth(monthKey(addMonths(`${month}-01`, 1)))} />
          </Row>

          <Panel title={range === 'month' ? `Where did my money go in ${formatMonth(month)}?` : 'Where did my money go?'}>
            <View style={{ gap: space(1.5) }}>
              <Txt variant="small" tone="muted">
                {takeaway}
              </Txt>
              {slices.length ? <RankedBars slices={slices} onSelect={(k) => router.push({ pathname: '/activity', params: { category: k } })} /> : null}
            </View>
          </Panel>

          <Panel title="Am I keeping more each month?">
            <View style={{ gap: space(1) }}>
              <Txt variant="small" tone="muted">
                {savingsLine}
              </Txt>
              <LineChart points={savings} labels={kept.map((s) => formatMonth(s.month))} color={colors.good} />
            </View>
          </Panel>

          <Panel title={`Which days cost the most in ${formatMonth(month)}?`}>
            <View style={{ gap: space(1) }}>
              {topDay ? (
                <Txt variant="small" tone="muted">
                  {`Your biggest day was ${formatDay(topDay.date)}: ${money(topDay.amount, opts)}.`}
                </Txt>
              ) : null}
              <HeatCalendar days={heat} />
            </View>
          </Panel>

          {cardSpend.some((c) => c.spend) ? (
            <Panel title="Which card do I use most?">
              <View style={{ gap: space(1) }}>
                {topCard?.spend ? (
                  <Txt variant="small" tone="muted">
                    {`${topCard.card.name}: ${money(topCard.spend, opts)} in ${range === 'month' ? 'the last statement cycle' : `the last ${months} cycles`}.`}
                  </Txt>
                ) : null}
                <Bars data={cardSpend.map((c) => ({ key: c.card.id, label: c.card.name.split(' ')[0], values: [c.spend] }))} colors={[colors.primary]} height={130} />
              </View>
            </Panel>
          ) : null}

          {debt ? (
            <Panel title="When will my loans be paid off?">
              <View style={{ gap: space(1) }}>
                <Txt variant="small" tone="muted">
                  {debtFree >= 0
                    ? `Debt-free around ${debt.labels[debtFree]} if you pay every EMI on time.`
                    : `${money(debt.points[debt.points.length - 1], opts)} still owed in 5 years if you pay every EMI on time.`}
                </Txt>
                <LineChart points={debt.points} labels={debt.labels} color={colors.primary} />
              </View>
            </Panel>
          ) : null}
        </>
      )}
    </HeroScreen>
  );
}

/** Status words on the navy, in light tints that keep 4.5:1 there. */
const HERO_STATUS = {
  good: ['rgba(111,207,151,0.22)', '#A7F0C6', 'Good'],
  watch: ['rgba(240,184,96,0.24)', '#FFD58C', 'Watch'],
  risk: ['rgba(255,138,128,0.24)', '#FFB4AB', 'At risk'],
} as const;

/** One question per white card, its title inside it (D-Insights). */
function Panel({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Card style={{ gap: 12 }}>
      <Row gap={1} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Txt variant="h3" accessibilityRole="header" style={{ flex: 1, fontSize: 17, lineHeight: 22 }}>
          {title}
        </Txt>
        {action ? (
          <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={{ minHeight: 32, justifyContent: 'center' }}>
            <Txt variant="small" style={{ color: colors.primary, fontWeight: fonts.semibold }}>
              {action}
            </Txt>
          </Pressable>
        ) : null}
      </Row>
      {children}
    </Card>
  );
}

/** The last 12 months to the current one, each with its change on the month before (the month in progress against the same days). */
function monthOnMonth(list: Transaction[], currentMonth: string, todayDay: number) {
  const s = monthlySeries(list, currentMonth, 12);
  // Skip the empty months before the first entry instead of drawing blank bars.
  const first = s.findIndex((x) => x.income || x.expense);
  if (first < 0) return [];
  return s
    .map((x, i) => {
      const prev = s[i - 1];
      const prevSpend = !prev ? 0 : x.month === currentMonth ? monthTotals(list, prev.month, todayDay).expense : prev.expense;
      return { ...x, change: comparableChange(x.expense, prevSpend) };
    })
    .slice(first);
}
