import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { buildCardLedger } from '@/domain/creditCard';
import { formatDay, relativeDay } from '@/domain/dates';
import { groupLists, groupSummary } from '@/domain/groups';
import { loanEmisPaid } from '@/domain/dues';
import { loanProgress, scheduleFor } from '@/domain/emi';
import { useHoldingSummaries, useTable, useToday } from '@/data/hooks';
import { Button, IconCircle, List, ListRow, Money, Row, Section, Txt, useMoneyText, type IconName } from '@/ui/components/core';
import { GroupRow } from '@/ui/components/GroupRow';
import { GlassButton, HeroCard, HeroScreen, ON_HERO, ON_HERO_MUTED } from '@/ui/components/Screen';
import { fonts, radius, shadow, space, useTheme } from '@/ui/theme';

const ACCOUNT_ICON: Record<string, IconName> = { bank: 'business-outline', cash: 'cash-outline', wallet: 'wallet-outline' };
const ACCOUNT_LABEL: Record<string, string> = { bank: 'Bank account', cash: 'Cash', wallet: 'Wallet' };

/**
 * What you own and owe, in one place: investments, credit cards, loans and accounts, with the
 * planning tools (goals, tax, risk check) a tap away. Was spread across the hub before.
 */
export default function MoneyTab() {
  const money = useMoneyText();
  const today = useToday();
  const summaries = useHoldingSummaries();
  const cards = useTable('cards');
  const loans = useTable('loans');
  const accounts = useTable('accounts');
  const goals = useTable('goals');
  const txns = useTable('transactions');
  const overrides = useTable('card_overrides');
  const groups = useTable('groups');

  const worth = useMemo(() => {
    let value = 0;
    let invested = 0;
    let gainCost = 0;
    let gainValue = 0;
    for (const s of summaries) {
      value += s.value ?? s.invested;
      invested += s.invested;
      if (s.value !== null && s.costComplete) {
        gainCost += s.invested;
        gainValue += s.value;
      }
    }
    return { value, invested, gain: gainValue - gainCost, gainBase: gainCost };
  }, [summaries]);

  const cardRows = useMemo(
    () =>
      cards.map((c) => {
        const l = buildCardLedger(c, txns, overrides, today, undefined, loans);
        const due = l.cycles.find((x) => x.status !== 'unbilled' && x.remaining > 0) ?? null;
        return { card: c, ledger: l, due };
      }),
    [cards, txns, overrides, today, loans],
  );
  const loanRows = useMemo(
    () =>
      loans
        .filter((l) => !l.closed)
        .map((l) => {
          const schedule = scheduleFor(l);
          return { loan: l, p: loanProgress(schedule, loanEmisPaid(l, txns, today), today), n: schedule.length };
        }),
    [loans, txns, today],
  );
  // Groups & travel: trips on now, groups still going and trips to come; the finished ones are a tap away.
  const groupRows = useMemo(() => {
    const l = groupLists(groups, today);
    const open = [...l.current, ...l.upcoming];
    return { open, shown: open.slice(0, 3), finished: l.past.length };
  }, [groups, today]);
  const shownGroups = groupRows.shown;
  const groupSpent = useMemo(() => new Map(groupRows.shown.map((g) => [g.id, groupSummary(g, txns)])), [groupRows, txns]);
  const borrowed = loanRows.filter((r) => r.loan.direction === 'borrowed');
  const loansLeft = borrowed.reduce((a, r) => a + r.p.outstanding, 0);
  const biggestLoan = [...borrowed].sort((a, b) => b.p.outstanding - a.p.outstanding)[0];
  const cardsDue = cardRows.reduce((a, r) => a + (r.due?.remaining ?? 0), 0);
  const nextCard = cardRows
    .filter((r) => r.due)
    .sort((a, b) => (a.due!.dueDate < b.due!.dueDate ? -1 : 1))[0];

  return (
    <HeroScreen
      title="Money"
      right={<GlassButton icon="add" label="Add a card, loan, account, investment or trip" onPress={() => router.push('/add')} />}
      hero={
        <HeroCard onPress={() => router.push('/investments')} label="Investments" style={{ gap: 14 }}>
          <View style={{ gap: 2 }}>
            <Txt style={{ color: ON_HERO_MUTED, fontSize: 15, fontWeight: fonts.medium }}>Investments</Txt>
            <Money value={worth.value} decimals="never" fit="narrow" style={{ color: ON_HERO, fontSize: 34, lineHeight: 41, fontWeight: fonts.semibold }} />
            <Txt style={{ color: ON_HERO_MUTED, fontSize: 13, lineHeight: 18 }}>
              {summaries.length
                ? worth.gainBase
                  ? `${worth.gain >= 0 ? '+' : '−'}${money(Math.abs(worth.gain), { decimals: 'never' })} ${worth.gain >= 0 ? 'up' : 'down'} on what you put in`
                  : `${money(worth.invested, { decimals: 'never' })} put in`
                : 'Gold, shares, funds and deposits'}
            </Txt>
          </View>
          <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.14)' }} />
          <Row gap={2} style={{ alignItems: 'flex-start' }}>
            <HeroStat label="Loans left" value={loansLeft} note={biggestLoan ? biggestLoan.loan.name : 'None added'} />
            <HeroStat label="Cards due" value={cardsDue} note={nextCard?.due ? `Due ${formatDay(nextCard.due.dueDate)}` : 'Nothing billed'} />
          </Row>
        </HeroCard>
      }
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5) }}>
        <Tile icon="trending-up-outline" title="Investments" subtitle="Gold, shares, funds" onPress={() => router.push('/investments')} />
        <Tile icon="flag-outline" title="Goals" subtitle={goals.length ? `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'} and retirement` : 'And retirement'} onPress={() => router.push('/goals')} />
        <Tile icon="receipt-outline" title="Tax saver" subtitle="Deductions this year" onPress={() => router.push('/tax')} />
        <Tile icon="shield-checkmark-outline" title="Risk check" subtitle="What could hurt" onPress={() => router.push('/risks')} />
      </View>

      <Section title="Groups & travel" action={groupRows.open.length || groupRows.finished ? 'See all' : undefined} onAction={() => router.push('/groups')}>
        {groupRows.open.length ? (
          <List>
            {shownGroups.map((g) => (
              <GroupRow key={g.id} g={g} summary={groupSpent.get(g.id)} today={today} />
            ))}
            {groupRows.open.length > shownGroups.length ? <ListRow icon="ellipsis-horizontal" title={`${groupRows.open.length - shownGroups.length} more`} chevron onPress={() => router.push('/groups')} /> : null}
          </List>
        ) : groupRows.finished ? (
          <List>
            <ListRow icon="airplane-outline" title="Plan a trip" subtitle={`${groupRows.finished} finished · see what they cost`} chevron onPress={() => router.push('/groups')} />
          </List>
        ) : (
          <Empty text="Add a trip with its dates and what you spend while it’s on is kept together, against a budget if you like. A group without dates works for flatmates or a renovation." action="Add a trip" onPress={() => router.push({ pathname: '/groups/new', params: { kind: 'trip' } })} />
        )}
      </Section>

      <Section title="Credit cards" action={cards.length ? 'Add' : undefined} onAction={() => router.push('/card/new')}>
        {cardRows.length ? (
          <List>
            {cardRows.map(({ card, ledger, due }) => (
              <ListRow
                key={card.id}
                icon="card-outline"
                title={`${card.name}${card.last4 ? ` ••${card.last4}` : ''}`}
                subtitle={
                  <View style={{ gap: 2 }}>
                    <Txt variant="small" tone={due?.status === 'overdue' ? 'expense' : 'faint'} numberOfLines={1} style={{ fontSize: 13 }}>
                      {due ? `${due.status === 'overdue' ? 'Overdue · was due' : 'Bill due'} ${relativeDay(due.dueDate, today).toLowerCase()}, ${formatDay(due.dueDate)}` : 'Nothing billed'}
                    </Txt>
                    {ledger.utilisation !== null ? (
                      <Txt variant="small" tone={ledger.utilisation > 0.3 ? 'warn' : 'faint'} numberOfLines={1} style={{ fontSize: 13 }}>
                        {Math.round(ledger.utilisation * 100)}% of limit{ledger.utilisation > 0.3 ? ' · above 30%' : ''}
                      </Txt>
                    ) : null}
                  </View>
                }
                right={<Money value={due?.remaining ?? ledger.current.total} decimals="never" style={{ fontSize: 15 }} />}
                onPress={() => router.push(`/card/${card.id}`)}
              />
            ))}
          </List>
        ) : (
          <Empty text="Add a card with its statement day so every purchase lands in the right bill." action="Add card" onPress={() => router.push('/card/new')} />
        )}
      </Section>

      <Section title="Loans" action={loanRows.length ? 'Add' : undefined} onAction={() => router.push('/loan/new')}>
        {loanRows.length ? (
          <List>
            {loanRows.map(({ loan, p, n }) => (
              <ListRow
                key={loan.id}
                icon={loan.direction === 'lent' ? 'arrow-down-circle-outline' : 'home-outline'}
                iconHue={loan.direction === 'lent' ? '#1F9A5F' : '#6D4FD1'}
                title={loan.name}
                subtitle={
                  <View style={{ gap: 2 }}>
                    <Txt variant="small" tone={p.overdueCount ? 'expense' : 'faint'} numberOfLines={1} style={{ fontSize: 13 }}>
                      {p.overdueCount ? `${p.overdueCount} EMI overdue` : p.nextDue ? `EMI ${money(p.nextDue.emi, { decimals: 'never' })} · next ${relativeDay(p.nextDue.date, today).toLowerCase()}` : 'Fully repaid'}
                    </Txt>
                    <Txt variant="small" tone="faint" numberOfLines={1} style={{ fontSize: 13 }}>
                      {p.emisPaid} of {n} EMIs paid
                    </Txt>
                  </View>
                }
                right={<Money value={p.outstanding} decimals="never" tone={loan.direction === 'lent' ? 'income' : 'default'} style={{ fontSize: 15 }} />}
                onPress={() => router.push(`/loan/${loan.id}`)}
              />
            ))}
          </List>
        ) : (
          <Empty text="Track home, car, personal or informal loans, and money you lent." action="Add loan" onPress={() => router.push('/loan/new')} />
        )}
      </Section>

      <Section title="Accounts and wallets" action="Manage" onAction={() => router.push('/accounts')}>
        {accounts.length ? (
          <List>
            {accounts.map((a) => (
              <ListRow
                key={a.id}
                icon={ACCOUNT_ICON[a.type] ?? 'business-outline'}
                title={`${a.name}${a.last4 ? ` ••${a.last4}` : ''}`}
                subtitle={ACCOUNT_LABEL[a.type] ?? 'Account'}
                chevron
                onPress={() => router.push('/accounts')}
              />
            ))}
          </List>
        ) : (
          <Empty text="Optional, but helps match bank SMS and see where money moved." action="Add an account" onPress={() => router.push('/accounts')} />
        )}
      </Section>
    </HeroScreen>
  );
}

function HeroStat({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
      <Txt style={{ color: ON_HERO_MUTED, fontSize: 13, lineHeight: 18 }}>{label}</Txt>
      <Money value={value} decimals="never" fit="tight" style={{ color: ON_HERO, fontSize: 20, lineHeight: 25, fontWeight: fonts.semibold }} />
      <Txt style={{ color: ON_HERO_MUTED, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
        {note}
      </Txt>
    </View>
  );
}

function Tile({ icon, title, subtitle, onPress }: { icon: IconName; title: string; subtitle: string; onPress: () => void }) {
  const { colors, dark } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [{ flexBasis: '47%', flexGrow: 1, padding: space(2), gap: space(1), borderRadius: radius.lg, backgroundColor: pressed ? colors.surfaceAlt : colors.surface }, shadow(dark)]}
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <IconCircle name={icon} size={36} hue="#2457D6" />
        <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
      </Row>
      <View style={{ gap: 2 }}>
        <Txt variant="bodyStrong">{title}</Txt>
        <Txt variant="small" tone="faint" numberOfLines={1} style={{ fontSize: 13 }}>
          {subtitle}
        </Txt>
      </View>
    </Pressable>
  );
}

function Empty({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  const { colors, dark } = useTheme();
  return (
    <View style={[{ padding: space(2), gap: space(1.5), borderRadius: radius.lg, backgroundColor: colors.surface }, shadow(dark)]}>
      <Txt tone="muted">{text}</Txt>
      <Button title={action} icon="add" variant="secondary" size="sm" onPress={onPress} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}
