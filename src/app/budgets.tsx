import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { OVERALL_BUDGET, budgetLimit, cycleUsage, spendInRange } from '@/domain/budget';
import { cycleLabel, shiftCycle } from '@/domain/cycle';
import { diffDays } from '@/domain/dates';
import type { Paise } from '@/domain/money';
import { insert, remove, update } from '@/db/repo';
import { useConfirmed, useCycle, usePayday, useSortedCategories, useTable, useToday } from '@/data/hooks';
import { useStore } from '@/db/store';
import { Button, Card, Chip, IconCircle, List, ListRow, Money, ProgressBar, Row, Txt, useMoneyText, type IconName } from '@/ui/components/core';
import { Sheet } from '@/ui/components/feedback';
import { AmountField } from '@/ui/components/forms';
import { PaydaySheet, paydayText } from '@/ui/components/PaydaySheet';
import { HeroCard, HeroScreen, ON_HERO, ON_HERO_MUTED } from '@/ui/components/Screen';
import { fonts, shadow, space, useTheme } from '@/ui/theme';

/** Shared by the hero card and the body: this period's budgets and what's been spent against them. */
function useBudgetPeriod() {
  const today = useToday();
  const cycle = useCycle();
  const budgets = useTable('budgets');
  const txns = useConfirmed();
  const usage = useMemo(() => new Map(cycleUsage(budgets, txns, cycle).map((u) => [u.categoryId, u])), [budgets, txns, cycle]);
  const overall = usage.get(OVERALL_BUDGET);
  const total = budgetLimit([...usage.values()]);
  const spent = overall ? overall.spent : [...usage.values()].reduce((a, u) => a + u.spent, 0);
  const daysLeft = diffDays(cycle.end, today) + 1;
  return { cycle, usage, overall, total, spent, daysLeft };
}

/** Plan › Budgets' hero card: the whole period at a glance, and the period itself one tap away. */
export function BudgetsHero({ onEdit }: { onEdit: () => void }) {
  const money = useMoneyText();
  const payday = usePayday();
  const mode = useStore((s) => s.settings.budgetPeriod);
  const [paydaySheet, setPaydaySheet] = useState(false);
  const { cycle, overall, total, spent, daysLeft } = useBudgetPeriod();
  const ratio = total ? spent / total : 0;
  const opts = { decimals: 'never' } as const;
  return (
    <>
      <HeroCard onPress={onEdit} label={total ? 'Change the whole-month budget' : 'Set a whole-month budget'}>
        <Row style={{ justifyContent: 'space-between' }} gap={1.5}>
          <Txt style={{ color: ON_HERO_MUTED, fontSize: 15, fontWeight: fonts.medium, flexShrink: 1 }} numberOfLines={1}>
            {overall || !total ? 'Whole month' : 'Budgeted categories'}
          </Txt>
          <Pressable
            onPress={() => setPaydaySheet(true)}
            accessibilityRole="button"
            accessibilityLabel={`Budget period: ${paydayText(mode, payday)}. Change`}
            hitSlop={6}
            style={({ pressed }) => ({ height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : 'transparent' })}
          >
            <Txt style={{ color: ON_HERO, fontSize: 13, fontWeight: fonts.semibold }} numberOfLines={1}>
              {mode === 'payday' ? cycleLabel(cycle) : 'Calendar month'}
            </Txt>
            <Ionicons name="chevron-down" size={11} color={ON_HERO} />
          </Pressable>
        </Row>
        {total ? (
          <>
            <Row gap={1} wrap style={{ alignItems: 'baseline' }}>
              <Money value={spent} decimals="never" fit="narrow" style={{ color: ON_HERO, fontSize: 44, lineHeight: 50, fontWeight: fonts.semibold, letterSpacing: -0.8 }} />
              <Txt style={{ color: ON_HERO_MUTED, fontSize: 15 }}>of {money(total, opts)}</Txt>
            </Row>
            <View style={{ marginTop: 4 }}>
              <ProgressBar value={ratio} height={6} trackColor="rgba(255,255,255,0.22)" color={ratio >= 1 ? '#FF9B8F' : ratio >= 0.8 ? '#FFD58C' : '#FFFFFF'} />
            </View>
            <Row gap={1.5} style={{ justifyContent: 'space-between' }}>
              <Txt style={{ color: ON_HERO_MUTED, fontSize: 13 }} numberOfLines={1}>
                {ratio >= 1 ? 'Over budget' : `${Math.round(ratio * 100)}% used`} · {daysLeft === 1 ? 'last day' : `${daysLeft} days left`}
              </Txt>
              <Txt style={{ color: ON_HERO_MUTED, fontSize: 13 }} numberOfLines={1}>
                {spent < total ? `${money(Math.floor((total - spent) / daysLeft), opts)} a day` : `over by ${money(spent - total, opts)}`}
              </Txt>
            </Row>
          </>
        ) : (
          <>
            <Txt style={{ color: ON_HERO, fontSize: 22, lineHeight: 28, fontWeight: fonts.semibold }}>Set one number for the month</Txt>
            <Txt style={{ color: ON_HERO_MUTED, fontSize: 13, lineHeight: 18 }}>It drives safe-to-spend on Home. Category budgets are optional, below.</Txt>
          </>
        )}
      </HeroCard>
      <PaydaySheet visible={paydaySheet} onClose={() => setPaydaySheet(false)} />
    </>
  );
}

/** The page body, under Plan › Budgets. `editWhole` bumps when the hero card asks to edit the whole-month budget. */
export function BudgetsBody({ editWhole = 0 }: { editWhole?: number }) {
  const { colors, dark } = useTheme();
  const money = useMoneyText();
  const today = useToday();
  const payday = usePayday();
  const pickable = useSortedCategories('expense');
  const allCats = useTable('categories');
  const budgets = useTable('budgets');
  const txns = useConfirmed();
  const { usage, overall, daysLeft } = useBudgetPeriod();
  // A hidden category that still has a budget stays listed: its budget still counts.
  const cats = useMemo(() => [...pickable, ...allCats.filter((c) => c.hidden && c.kind === 'expense' && !c.deletedAt && usage.has(c.id))], [pickable, allCats, usage]);
  const budgeted = cats.filter((c) => usage.has(c.id));
  const unbudgeted = cats.filter((c) => !usage.has(c.id));
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [amount, setAmount] = useState<Paise | null>(null);
  const [amountKey, setAmountKey] = useState(0);
  // Suggest limits from what was actually spent, rounded up to the next ₹500.
  const history = useMemo(() => [1, 2, 3].map((i) => shiftCycle(today, payday, -i)).map((c) => spendInRange(txns, c.start, c.end)), [txns, today, payday]);
  const roundUp = (p: Paise) => Math.ceil(p / 500_00) * 500_00;
  // The whole-month budget is measured against all spending, so its history is the total.
  const spentIn = (h: Map<string, Paise>, id: string) => (id === OVERALL_BUDGET ? [...h.values()].reduce((a, v) => a + v, 0) : (h.get(id) ?? 0));
  const lastMonth = editing ? spentIn(history[0], editing) : 0;
  const avg3 = editing ? Math.round(history.reduce((a, h) => a + spentIn(h, editing), 0) / 3) : 0;
  // The hero card's tap: open the whole-month editor (an "adjust state on prop change", no effect).
  const [seenEdit, setSeenEdit] = useState(editWhole);
  if (editWhole !== seenEdit) {
    setSeenEdit(editWhole);
    setEditing(OVERALL_BUDGET);
    setAmount(overall?.limit ?? null);
  }
  const opts = { decimals: 'never' } as const;

  const save = async () => {
    if (!editing) return;
    const existing = budgets.find((b) => b.categoryId === editing && b.month === '*');
    if (!amount && existing) await remove('budgets', existing.id);
    else if (amount && existing) await update('budgets', existing.id, { amount });
    else if (amount) await insert('budgets', { categoryId: editing, month: '*', amount, scope: 'household' });
    setEditing(null);
  };

  return (
    <>
      <Row style={{ justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4 }}>
        <Txt variant="section" accessibilityRole="header">
          By category
        </Txt>
        <Txt variant="small" tone="faint" style={{ fontSize: 13 }}>
          {budgeted.length ? 'Most used first' : 'Optional'}
        </Txt>
      </Row>
      {budgeted.length ? (
        <List>
          {budgeted.map((c) => {
            const u = usage.get(c.id)!;
            const left = u.limit - u.spent;
            const tone = u.level === 'over' ? colors.expense : u.level === 'warn' ? colors.warn : colors.primary;
            return (
              <Pressable
                key={c.id}
                onPress={() => {
                  setEditing(c.id);
                  setAmount(u.limit);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${c.name}: ${money(u.spent, opts)} of ${money(u.limit, opts)}. Change the budget`}
                style={({ pressed }) => ({ flexDirection: 'row', gap: space(1.5), alignItems: 'flex-start', paddingHorizontal: space(2), paddingVertical: 14, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' })}
              >
                <IconCircle name={c.icon as IconName} hue={c.color} size={36} />
                <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                  <Row gap={1} style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <Txt variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1, fontSize: 15 }}>
                      {c.name}
                    </Txt>
                    <Txt variant="small" tone="muted" style={{ fontSize: 13, fontVariant: ['tabular-nums'] }}>
                      <Txt variant="small" style={{ fontSize: 13, fontWeight: fonts.semibold }}>{money(u.spent, opts)}</Txt> of {money(u.limit, opts)}
                    </Txt>
                  </Row>
                  <ProgressBar value={u.ratio} height={6} color={tone} />
                  {u.level === 'over' ? (
                    <Row gap={0.5}>
                      <Ionicons name="alert-circle-outline" size={14} color={colors.expenseText} />
                      <Txt variant="small" tone="expense" style={{ fontSize: 13, fontWeight: fonts.semibold }}>
                        Over by {money(-left, opts)}
                      </Txt>
                    </Row>
                  ) : (
                    <Txt variant="small" tone="faint" style={{ fontSize: 13 }}>
                      <Txt variant="small" tone={u.level === 'warn' ? 'warn' : 'good'} style={{ fontSize: 13, fontWeight: fonts.semibold }}>
                        {u.level === 'warn' ? 'Close' : 'On track'}
                      </Txt>
                      {` · ${money(left, opts)} left · ${money(Math.floor(left / daysLeft), opts)} a day`}
                    </Txt>
                  )}
                </View>
              </Pressable>
            );
          })}
        </List>
      ) : (
        <Card>
          <Txt variant="bodyStrong">Start with your top 3 categories</Txt>
          <Txt variant="small" tone="muted" style={{ marginTop: 4 }}>
            Groceries, food delivery and shopping usually move the needle most. A limit repeats every month.
          </Txt>
        </Card>
      )}
      {unbudgeted.length ? (
        <Pressable onPress={() => setChoosing(true)} accessibilityRole="button" style={({ pressed }) => [{ height: 52, paddingHorizontal: space(2), borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: pressed ? colors.surfaceAlt : colors.surface }, shadow(dark)]}>
          <Ionicons name="add" size={18} color={colors.primary} />
          <Txt style={{ color: colors.primary, fontSize: 15, fontWeight: fonts.semibold }}>Add a category budget</Txt>
        </Pressable>
      ) : null}
      <Txt variant="small" tone="faint" style={{ textAlign: 'center', fontSize: 13, paddingHorizontal: space(1) }}>
        Suggested amounts use last month and your 3-month average, rounded up to ₹500.
      </Txt>
      <Sheet visible={choosing} onClose={() => setChoosing(false)} title="Budget for which category?">
        <List>
          {unbudgeted.map((c) => (
            <ListRow
              key={c.id}
              icon={c.icon as IconName}
              iconHue={c.color}
              title={c.name}
              chevron
              onPress={() => {
                setChoosing(false);
                setEditing(c.id);
                setAmount(null);
              }}
            />
          ))}
        </List>
      </Sheet>
      <Sheet visible={Boolean(editing)} onClose={() => setEditing(null)} title={`Budget · ${editing === OVERALL_BUDGET ? 'Whole month' : (cats.find((c) => c.id === editing)?.name ?? '')}`}>
        <AmountField key={`${editing}-${amountKey}`} label="Per month" value={amount} onChange={setAmount} autoFocus />
        {lastMonth || avg3 ? (
          <Row gap={1} wrap>
            {lastMonth ? <Chip compact label={`Last month ${money(lastMonth, { compact: true })}`} selected={amount === roundUp(lastMonth)} onPress={() => (setAmount(roundUp(lastMonth)), setAmountKey((k) => k + 1))} /> : null}
            {avg3 && avg3 !== lastMonth ? <Chip compact label={`3-month avg ${money(avg3, { compact: true })}`} selected={amount === roundUp(avg3)} onPress={() => (setAmount(roundUp(avg3)), setAmountKey((k) => k + 1))} /> : null}
          </Row>
        ) : null}
        <Txt variant="small" tone="muted">
          Leave empty to remove the budget.
        </Txt>
        <Button title="Save" onPress={save} />
        <View style={{ height: space(1) }} />
      </Sheet>
    </>
  );
}

export default function Budgets() {
  const [editWhole, setEditWhole] = useState(0);
  return (
    <HeroScreen title="Budgets" back tabBar={false} hero={<BudgetsHero onEdit={() => setEditWhole((n) => n + 1)} />}>
      <BudgetsBody editWhole={editWhole} />
    </HeroScreen>
  );
}
