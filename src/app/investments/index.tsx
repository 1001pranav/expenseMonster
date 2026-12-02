import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { formatDay, isoToYMD } from '@/domain/dates';
import { ASSET_CLASSES, ASSET_ORDER, formatQuantity, investedByOwner, legacyInvestmentExpenses, portfolioValue, summarizeHoldings } from '@/domain/investments';
import type { AssetClass } from '@/domain/types';
import { applyFundPrices } from '@/data/investments';
import { useMembers, useSelfId, useTable } from '@/data/hooks';
import { proposeFundPrices, type NavProposal } from '@/services/navPrices';
import { Sheet, toast } from '@/ui/components/feedback';
import { Button, Card, EmptyState, List, ListRow, Money, Row, Section, Txt, useMoneyText, type IconName } from '@/ui/components/core';
import { Segmented } from '@/ui/components/forms';
import { GlassButton, HeroCard, HeroScreen, ON_HERO, ON_HERO_MUTED } from '@/ui/components/Screen';
import { fonts, space, useTheme } from '@/ui/theme';

/** Tile colours per asset class, as on the design: funds blue, gold amber, shares teal, deposits violet. */
const CLASS_HUE: Record<AssetClass, string> = { mf: '#2457D6', gold: '#D18A00', silver: '#6B7A90', equity: '#1696A3', fixed: '#6D4FD1', bond: '#6D4FD1', other: '#5E6678' };

/** What the family has put into investments, at cost (current values come with prices, phase 2). */
export default function Investments() {
  const { colors } = useTheme();
  const holdings = useTable('holdings');
  const trades = useTable('trades');
  const txns = useTable('transactions');
  const members = useMembers();
  const selfId = useSelfId();
  const [showSold, setShowSold] = useState(false);
  const [owner, setOwner] = useState<'all' | 'me' | 'joint'>('all');
  const [showLegacy, setShowLegacy] = useState(false);
  const money = useMoneyText();
  const [navs, setNavs] = useState<{ proposals: NavProposal[]; unmatched: number } | null>(null);
  const [fetching, setFetching] = useState(false);
  const getFundPrices = async () => {
    setFetching(true);
    try {
      const r = await proposeFundPrices();
      setNavs({ proposals: r.proposals, unmatched: r.unmatched.length });
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setFetching(false);
    }
  };

  const summaries = useMemo(() => summarizeHoldings(holdings, trades, txns).filter((s) => s.trades.length), [holdings, trades, txns]);
  const allHeld = summaries.filter((s) => !s.soldOut && !s.holding.closed);
  // Everyone / Me / Joint narrows the list below; the hero card keeps the household total.
  const held = allHeld.filter((s) => owner === 'all' || (owner === 'me' ? s.holding.memberId === selfId : s.holding.memberId === null));
  const heroWorth = portfolioValue(allHeld);
  const heroCost = investedByOwner(allHeld).total;
  const heroValue = heroWorth.value || heroCost;
  const heroGain = heroWorth.gainBase.value - heroWorth.gainBase.cost;
  const mix = ASSET_ORDER.map((c) => ({ c, v: allHeld.filter((s) => s.holding.assetClass === c).reduce((a, s) => a + (s.value ?? s.invested), 0) })).filter((x) => x.v > 0);
  const mixTotal = mix.reduce((a, x) => a + x.v, 0);
  const sold = summaries.filter((s) => s.soldOut || s.holding.closed);
  const owners = investedByOwner(held);
  const worth = portfolioValue(held);
  const realised = summaries.flatMap((s) => s.realised).filter((r) => r.gain !== null);
  const legacy = useMemo(() => legacyInvestmentExpenses(txns), [txns]);
  const nameOf = (id: string) => (id === selfId ? 'You' : (members.find((m) => m.id === id)?.name ?? 'Someone'));

  const row = (s: (typeof summaries)[number]) => {
    const meta = ASSET_CLASSES[s.holding.assetClass];
    const qty = s.holding.unit === 'none' ? null : s.quantityComplete ? formatQuantity(s.quantity, s.holding.unit) : 'Add quantities to track its value';
    const whose = s.holding.memberId ? nameOf(s.holding.memberId) : 'Joint';
    return (
      <ListRow
        key={s.holding.id}
        icon={meta.icon as IconName}
        iconHue={CLASS_HUE[s.holding.assetClass]}
        title={s.holding.name}
        subtitle={[qty, members.length > 1 ? whose : null].filter(Boolean).join(' · ')}
        right={
          s.value !== null ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Money value={s.value} decimals="never" />
              {s.costComplete && s.invested ? (
                <Txt variant="small" tone={s.value >= s.invested ? 'income' : 'expense'} style={{ fontSize: 13, fontWeight: fonts.semibold }}>
                  {`${s.value >= s.invested ? '+' : '−'}${Math.abs(((s.value - s.invested) / s.invested) * 100).toFixed(1)}%`}
                </Txt>
              ) : null}
            </View>
          ) : (
            <Money value={s.invested} decimals="never" />
          )
        }
        chevron
        onPress={() => router.push(`/investments/${s.holding.id}`)}
      />
    );
  };

  return (
    <HeroScreen
      title="Investments"
      back
      tabBar={false}
      right={<GlassButton icon="document-text-outline" text="Import" label="Import a CDSL or NSDL statement" onPress={() => router.push('/investments/cas')} />}
      hero={
        <HeroCard>
          <Txt style={{ color: ON_HERO_MUTED, fontSize: 15, fontWeight: fonts.medium }}>{heroWorth.value ? 'Current value' : 'Put in, at cost'}</Txt>
          <Money value={heroValue} decimals="never" fit="narrow" style={{ color: ON_HERO, fontSize: 44, lineHeight: 50, fontWeight: fonts.semibold, letterSpacing: -0.8 }} />
          <Txt style={{ color: ON_HERO_MUTED, fontSize: 14, lineHeight: 20 }}>
            {heroWorth.gainBase.cost ? (
              <>
                Invested {money(heroCost, { decimals: 'never' })} ·{' '}
                <Txt style={{ color: heroGain >= 0 ? '#A7F0C6' : '#FFB4AB', fontSize: 14, fontWeight: fonts.semibold }}>
                  {`${heroGain >= 0 ? '+' : '−'}${money(Math.abs(heroGain), { decimals: 'never' })} (${Math.abs((heroGain / heroWorth.gainBase.cost) * 100).toFixed(1)}%)`}
                </Txt>{' '}
                not yet taken
              </>
            ) : allHeld.length ? (
              'Set a current price on a holding to see what it’s worth'
            ) : (
              'Gold, shares, funds and deposits, by person and joint'
            )}
          </Txt>
          {mix.length > 1 ? (
            <>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 2, height: 10, marginTop: 8, borderRadius: 5, overflow: 'hidden' }}>
                {mix.map((x, i) => (
                  <View key={x.c} style={{ flex: x.v / mixTotal, backgroundColor: MIX_COLORS[i % MIX_COLORS.length] }} />
                ))}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
                {mix.map((x, i) => (
                  <Row key={x.c} gap={0.75} style={{ width: '50%' }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: MIX_COLORS[i % MIX_COLORS.length] }} />
                    <Txt style={{ color: 'rgba(255,255,255,0.88)', fontSize: 13 }} numberOfLines={1}>
                      {ASSET_CLASSES[x.c].label} {Math.round((x.v / mixTotal) * 100)}%
                    </Txt>
                  </Row>
                ))}
              </View>
            </>
          ) : null}
        </HeroCard>
      }
    >
      <Row gap={1} style={{ justifyContent: members.length > 1 ? 'space-between' : 'flex-end' }}>
        {members.length > 1 ? (
          <View style={{ flexShrink: 1 }}>
            <Segmented
              value={owner}
              onChange={setOwner}
              options={[
                { value: 'all', label: 'Everyone' },
                { value: 'me', label: 'Me' },
                { value: 'joint', label: 'Joint' },
              ]}
            />
          </View>
        ) : null}
        <Button title="Invest / sell" onPress={() => router.push('/investments/new')} />
      </Row>

      {Object.keys(owners.byMember).length > 1 || (owners.joint && Object.keys(owners.byMember).length) || realised.length || worth.costUnknown || (worth.unvalued && held.length) ? (
        <Card style={{ gap: space(1) }}>
          {Object.keys(owners.byMember).length ? (
            <View style={{ gap: 4 }}>
              {Object.entries(owners.byMember).map(([id, v]) => (
                <Row key={id} style={{ justifyContent: 'space-between' }}>
                  <Txt tone="muted">{nameOf(id)}, at cost</Txt>
                  <Money value={v} decimals="never" />
                </Row>
              ))}
              {owners.joint ? (
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt tone="muted">Joint, at cost</Txt>
                  <Money value={owners.joint} decimals="never" />
                </Row>
              ) : null}
            </View>
          ) : null}
          {realised.length ? (
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt tone="muted">Gains from sales so far</Txt>
              <Money value={realised.reduce((a, r) => a + (r.gain ?? 0), 0)} decimals="never" signed colorBySign />
            </Row>
          ) : null}
          {worth.costUnknown ? (
            <Txt variant="small" tone="faint">
              {worth.costUnknown === 1 ? 'One holding has' : `${worth.costUnknown} holdings have`} a purchase saved without its amount: not in the total, and no gain shown for {worth.costUnknown === 1 ? 'it' : 'them'}.
            </Txt>
          ) : null}
          {worth.unvalued && held.length && worth.unvalued !== held.length ? (
            <Txt variant="small" tone="faint">
              {worth.unvalued} without a price: counted at cost.
            </Txt>
          ) : null}
        </Card>
      ) : null}
      <Sheet visible={Boolean(navs)} onClose={() => setNavs(null)} title="Fund prices from AMFI">
        <Txt variant="small" tone="muted">
          Each fund's latest NAV from AMFI's public file, dated as published. Nothing is saved until you apply; you can still change a price on its fund.
        </Txt>
        {navs?.proposals.map((p) => (
          <View key={p.holding.id} style={{ gap: 2 }}>
            <Txt numberOfLines={1}>{p.holding.name}</Txt>
            <Txt variant="small" tone="muted">
              {p.current ? `${money(p.current)} → ` : ''}
              {money(p.scheme.nav)} · {formatDay(p.scheme.date, { year: true })}
            </Txt>
          </View>
        ))}
        {navs?.unmatched ? (
          <Txt variant="small" tone="warn">
            {navs.unmatched === 1 ? 'One fund has' : `${navs.unmatched} funds have`} no scheme code: open {navs.unmatched === 1 ? 'it' : 'each'} and link it to its AMFI scheme.
          </Txt>
        ) : null}
        {navs?.proposals.length ? (
          <Button
            title={`Apply ${navs.proposals.length} price${navs.proposals.length > 1 ? 's' : ''}`}
            icon="checkmark"
            onPress={async () => {
              await applyFundPrices(navs.proposals.map((p) => ({ holdingId: p.holding.id, nav: p.scheme.nav, date: p.scheme.date })));
              toast('Fund prices updated', { tone: 'success' });
              setNavs(null);
            }}
          />
        ) : null}
        <Button title="Close" variant="secondary" onPress={() => setNavs(null)} />
      </Sheet>

      {legacy.length ? (
        <Card style={{ gap: space(1), borderWidth: 1.5, borderColor: colors.warn }}>
          <Txt variant="bodyStrong">
            {legacy.length} older {legacy.length === 1 ? 'entry is' : 'entries are'} filed under Investments as spending
          </Txt>
          <Txt variant="small" tone="muted">
            They count as money spent, which lowers your savings rate. Record each as an investment to move it here. Past months' totals change when you do.
          </Txt>
          <Button title={showLegacy ? 'Hide them' : 'Review them'} size="sm" variant="secondary" onPress={() => setShowLegacy((v) => !v)} />
          {showLegacy
            ? legacy.map((t) => (
                <Row key={t.id} gap={1}>
                  <View style={{ flex: 1 }}>
                    <Txt numberOfLines={1}>{t.payee || 'Investment'}</Txt>
                    <Txt variant="small" tone="muted">
                      {formatDay(isoToYMD(t.occurredAt), { year: true })}
                    </Txt>
                  </View>
                  <Money value={t.amount} decimals="never" />
                  <Button title="Record" size="sm" onPress={() => router.push({ pathname: '/investments/new', params: { fromTxn: t.id } })} />
                </Row>
              ))
            : null}
        </Card>
      ) : null}

      {!held.length && !sold.length ? <EmptyState icon="trending-up-outline" title="Nothing recorded yet" body="Gold, silver, shares, funds and deposits you buy appear here, by person and joint." /> : null}

      {ASSET_ORDER.map((c) => {
        const list = held.filter((s) => s.holding.assetClass === c);
        if (!list.length) return null;
        return (
          <Section key={c} title={ASSET_CLASSES[c].label}>
            <List>{list.map(row)}</List>
          </Section>
        );
      })}

      {sold.length ? (
        <Section title="Sold" action={showSold ? 'Hide' : `Show ${sold.length}`} onAction={() => setShowSold((v) => !v)}>
          {showSold ? (
            <List>{sold.map(row)}</List>
          ) : null}
        </Section>
      ) : null}

      {allHeld.some((x) => x.holding.assetClass === 'mf') ? (
        <Card style={{ gap: 10 }}>
          <Row gap={1.5} style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="h3" style={{ fontSize: 17 }}>
                Fund prices
              </Txt>
              <Txt variant="small" tone="faint" style={{ fontSize: 13 }}>
                From AMFI’s public file
              </Txt>
            </View>
            <Button title="Fetch latest" icon="refresh" size="sm" variant="secondary" loading={fetching} onPress={getFundPrices} style={{ backgroundColor: colors.primarySoft }} />
          </Row>
          <Txt variant="small" tone="muted" style={{ fontSize: 13, lineHeight: 18 }}>
            We download the whole public AMFI file, so nobody learns which funds you hold. Prices are saved only when you confirm.
          </Txt>
        </Card>
      ) : null}
      <Card style={{ gap: 10 }}>
        <Txt variant="h3" style={{ fontSize: 17 }}>
          Import a CDSL or NSDL statement
        </Txt>
        <Txt variant="small" tone="muted" style={{ fontSize: 13, lineHeight: 18 }}>
          Choose the PDF and enter its password, usually your PAN in capitals. Each row is checked, and the file and password aren’t kept.
        </Txt>
        <Button title="Choose PDF" variant="secondary" onPress={() => router.push('/investments/cas')} />
      </Card>
      <Txt variant="small" tone="faint" style={{ textAlign: 'center', fontSize: 13 }}>
        Values use the latest prices you set. Sales use first-in, first-out cost.
      </Txt>
    </HeroScreen>
  );
}

/** Allocation bar colours on the navy: white first, then gold, periwinkle, teal, rose. */
const MIX_COLORS = ['#FFFFFF', '#F4C46B', '#9DB6FF', '#6FD8D0', '#F59BB5', '#C7B3FF'];
