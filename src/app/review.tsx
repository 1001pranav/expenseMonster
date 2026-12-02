import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { cardHintOf, duplicateOf, splitCaptures } from '@/domain/captures';
import { formatDay, isoToYMD, relativeDay, toYMD } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { flagsOf } from '@/domain/transactions';
import type { Category, CreditCard, Transaction } from '@/domain/types';
import { findById, remove, saveSettings, update } from '@/db/repo';
import { useStore } from '@/db/store';
import { answerCardHint, approveCapture, keepBothCaptures, rejectCapture } from '@/data/actions';
import { useCategoryMap, usePending, useTable, useToday } from '@/data/hooks';
import { importBankSms, requestSmsPermission, smsCaptureAvailable } from '@/services/smsInbox';
import { SmsSource } from '@/ui/components/CaptureSource';
import { Button, Card, Chip, EmptyState, IconCircle, List, Money, Pill, Row, Txt, type IconName } from '@/ui/components/core';
import { Ionicons } from '@expo/vector-icons';
import { toast } from '@/ui/components/feedback';
import { GlassButton, HeroCard, HeroScreen, ON_HERO, ON_HERO_MUTED } from '@/ui/components/Screen';
import { SwipeRow } from '@/ui/components/SwipeRow';
import { fonts, radius, space, useTheme } from '@/ui/theme';

export default function Review() {
  const { colors } = useTheme();
  const { transactions, bills } = usePending();
  const cats = useCategoryMap();
  const cards = useTable('cards');
  const billers = useTable('billers');
  const today = useToday();
  const importedTo = useStore((s) => s.settings.smsImportedTo);
  const [importing, setImporting] = useState(false);
  const { ready, needsYou } = useMemo(() => splitCaptures(transactions), [transactions]);

  // One save at a time per capture: a second tap (or a swipe after a tap) would act on it twice.
  const busy = useRef(new Set<string>());
  const act = async (t: Transaction, run: () => Promise<unknown>, done: string) => {
    if (busy.current.has(t.id)) return;
    busy.current.add(t.id);
    try {
      await run();
      toast(done, { tone: done === 'Approved' ? 'success' : 'default', actionLabel: 'Undo', onAction: () => update('transactions', t.id, { status: 'pending' }).catch(() => {}) });
    } catch (e) {
      // Say what went wrong instead of failing silently or with a raw error.
      toast(`Couldn't ${done === 'Approved' ? 'approve' : 'reject'} ${t.payee ?? 'it'}: ${(e as Error).message}`, { tone: 'error' });
    } finally {
      busy.current.delete(t.id);
    }
  };
  const approve = (t: Transaction) => act(t, () => approveCapture(t.id), 'Approved');
  const reject = (t: Transaction) => act(t, () => rejectCapture(t.id), 'Rejected');
  const approveReady = async () => {
    let n = 0;
    try {
      for (const t of ready) {
        await approveCapture(t.id);
        n++;
      }
      toast(`Approved ${n}`, { tone: 'success' });
    } catch (e) {
      toast(`Approved ${n} of ${ready.length}. ${(e as Error).message}`, { tone: 'error' });
    }
  };

  // Tapping Import is the user asking, so the Android prompt may show here (never on its own).
  const importSms = async () => {
    if (!importedTo) return router.push('/settings/sms');
    if ((await requestSmsPermission()) !== 'granted') return toast('Android did not allow reading SMS. Allow it in Bank SMS settings.', { tone: 'error' });
    setImporting(true);
    try {
      const { added, startedAt } = await importBankSms(importedTo);
      await saveSettings({ smsImportedTo: startedAt });
      toast(added ? `${added} new from your bank SMS` : 'No new bank SMS', { tone: added ? 'success' : 'default' });
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setImporting(false);
    }
  };

  const readyTotal = ready.reduce((a, t) => a + t.amount, 0);
  const readyNames = ready
    .slice(0, 2)
    .map((t) => `${t.payee ?? 'Payment'} ${formatINR(t.amount, { decimals: 'auto' })}`)
    .join(' · ');
  const smsRead = importedTo ? `SMS read ${relativeDay(toYMD(new Date(importedTo)), today).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}` : null;
  const waiting = transactions.length + bills.length;

  return (
    <HeroScreen
      title="Check captures"
      subtitle={waiting ? `${waiting} waiting · nothing is booked until you approve` : 'Nothing is saved until you approve it'}
      back
      tabBar={false}
      right={smsCaptureAvailable ? <GlassButton icon="download-outline" text={importing ? 'Reading…' : 'Import'} label="Import bank SMS" onPress={importing ? () => {} : importSms} /> : undefined}
      hero={
        ready.length ? (
          <HeroCard style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Txt style={{ color: ON_HERO_MUTED, fontSize: 15, fontWeight: fonts.medium }}>Read clearly</Txt>
              <Txt style={{ color: ON_HERO, fontSize: 30, lineHeight: 36, fontWeight: fonts.semibold }}>{ready.length} ready</Txt>
              <Txt style={{ color: ON_HERO_MUTED, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
                {ready.length > 2 ? `${formatINR(readyTotal, { decimals: 'never' })} in all` : readyNames}
              </Txt>
            </View>
            <Pressable
              onPress={approveReady}
              accessibilityRole="button"
              accessibilityLabel={ready.length === 1 ? 'Approve the one read clearly' : `Approve all ${ready.length} read clearly`}
              style={({ pressed }) => ({ height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: '#FFFFFF', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}
            >
              <Txt style={{ color: '#13235A', fontSize: 15, fontWeight: fonts.semibold }}>{ready.length === 1 ? 'Approve' : ready.length === 2 ? 'Approve both' : 'Approve all'}</Txt>
            </Pressable>
          </HeroCard>
        ) : smsRead ? (
          <View style={{ paddingHorizontal: 20, paddingBottom: 4 }}>
            <Txt style={{ color: ON_HERO_MUTED, fontSize: 13 }}>{smsRead}</Txt>
          </View>
        ) : null
      }
    >
      {waiting === 0 ? (
        <EmptyState icon="checkmark-done-circle-outline" title="All caught up" body="Share a payment screenshot from GPay / PhonePe to ExpenseMonster, or paste a bank SMS." action="Scan a screenshot" onAction={() => router.replace('/scan')} />
      ) : null}

      {ready.length ? (
        <>
          <SectionHead title="Ready" note="Known payee, read clearly" />
          <List>
            {ready.map((t) => (
              <Pressable key={t.id} onPress={() => router.push(`/txn/${t.id}`)} accessibilityRole="button" style={({ pressed }) => ({ paddingHorizontal: space(2), paddingVertical: space(1.5), backgroundColor: pressed ? colors.surfaceAlt : 'transparent' })}>
                <CaptureLine t={t} cat={cats.get(t.categoryId ?? '')} card={cards.find((c) => c.id === t.cardId)} today={today} chevron />
                {t.source === 'sms' ? <SmsSource txnId={t.id} inset /> : null}
              </Pressable>
            ))}
          </List>
        </>
      ) : null}

      {needsYou.length ? (
        <>
          <SectionHead title="Needs you" note={needsYou.length === 1 ? '1 question' : `${needsYou.length} questions`} />
          {needsYou.map((t) => (
            <Card key={t.id} padded={false}>
              <View style={{ borderRadius: radius.lg, overflow: 'hidden' }}>
                <SwipeRow left={[{ label: 'Approve', icon: 'checkmark', color: colors.good, onPress: () => approve(t) }]} right={[{ label: 'Reject', icon: 'close', color: colors.expense, onPress: () => reject(t) }]}>
                  <View style={{ padding: space(2), gap: space(1.5), backgroundColor: colors.surface }}>
                    <Pressable onPress={() => router.push(`/txn/${t.id}`)} accessibilityRole="button" accessibilityHint="Opens it to change">
                      <CaptureLine t={t} cat={cats.get(t.categoryId ?? '')} card={cards.find((c) => c.id === t.cardId)} today={today} />
                    </Pressable>
                    <Question t={t} cards={cards} hasCategory={Boolean(cats.get(t.categoryId ?? ''))} onApprove={() => approve(t)} onReject={() => reject(t)} />
                  </View>
                </SwipeRow>
              </View>
            </Card>
          ))}
          <Txt variant="small" tone="faint" style={{ textAlign: 'center', fontSize: 13, paddingTop: 4 }}>
            Tip: swipe a question right to approve, left to reject.
          </Txt>
        </>
      ) : null}

      {bills.length ? (
        <>
          <SectionHead title="Bills found" note={bills.length === 1 ? '1 bill' : `${bills.length} bills`} />
          {bills.map((b) => {
            const biller = billers.find((x) => x.id === b.billerId);
            return (
              <Card key={b.id} style={{ gap: space(1.5) }}>
                <Row gap={1.5}>
                  <IconCircle name="flash-outline" hue="#D18A00" size={36} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">{biller?.name ?? 'Bill'}</Txt>
                    <Txt variant="small" tone="faint" style={{ fontSize: 13 }}>
                      Due {formatDay(b.dueDate)} · {relativeDay(b.dueDate, today)}
                      {b.usage ? ` · ${b.usage} ${biller?.usageUnit ?? 'units'}` : ''}
                    </Txt>
                  </View>
                  <Money value={b.amount} style={{ fontSize: 15 }} />
                </Row>
                <Button title="Add bill" onPress={() => update('bills', b.id, { status: 'open' }).then(() => toast('Bill added, reminder set', { tone: 'success' }), (e: Error) => toast(e.message, { tone: 'error' }))} />
                <Row gap={1}>
                  <Button title="Ignore" variant="secondary" onPress={() => remove('bills', b.id)} style={{ flex: 1 }} />
                  <Button title="Edit" variant="secondary" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/bill/new', params: { id: b.id } })} />
                </Row>
              </Card>
            );
          })}
        </>
      ) : null}
    </HeroScreen>
  );
}

/** Section title with a short muted note on the right (the design's "Ready · 3   Read clearly"). */
function SectionHead({ title, note }: { title: string; note: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4, paddingTop: 4 }}>
      <Txt variant="section" accessibilityRole="header">
        {title}
      </Txt>
      <Txt variant="small" tone="faint" style={{ fontSize: 13 }}>
        {note}
      </Txt>
    </Row>
  );
}

function CaptureLine({ t, cat, card, today, chevron }: { t: Transaction; cat?: Category; card?: CreditCard; today: string; chevron?: boolean }) {
  const { colors } = useTheme();
  const how = t.method === 'card' ? (card?.name ?? 'Credit card') : t.method === 'upi' ? 'UPI' : t.method.charAt(0).toUpperCase() + t.method.slice(1);
  return (
    <Row gap={1.5}>
      <IconCircle name={t.type === 'income' ? 'arrow-down' : t.type === 'transfer' ? 'swap-horizontal' : ((cat?.icon as IconName) ?? 'arrow-up')} state={t.type === 'income' ? 'income' : undefined} hue={t.type === 'expense' ? cat?.color : undefined} size={36} />
      <View style={{ flex: 1 }}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {t.payee ?? (t.type === 'income' ? 'Money received' : 'Payment')}
        </Txt>
        <Txt variant="small" tone="faint" numberOfLines={1} style={{ fontSize: 13 }}>
          {[cat?.name, how, t.source === 'sms' ? 'SMS' : 'Screenshot', relativeDay(isoToYMD(t.occurredAt), today)].filter(Boolean).join(' · ')}
        </Txt>
      </View>
      {/* Spending carries no minus sign, as everywhere else; money in is + and green. */}
      <Money value={t.amount} tone={t.type === 'income' ? 'income' : 'default'} signed={t.type === 'income'} style={{ fontSize: 15 }} />
      {chevron ? <Ionicons name="chevron-forward" size={14} color={colors.textFaint} /> : null}
    </Row>
  );
}

/** The one thing a capture needs from you, answered right on its card. */
function Question({ t, cards, hasCategory, onApprove, onReject }: { t: Transaction; cards: CreditCard[]; hasCategory: boolean; onApprove: () => void; onReject: () => void }) {
  const { colors } = useTheme();
  const flags = flagsOf(t);
  const hint = cardHintOf(t);
  const dupId = duplicateOf(t);

  if (dupId) {
    const other = findById('transactions', dupId);
    return (
      <>
        <Row gap={1} wrap>
          <Pill label="Possible duplicate" tone="expense" />
          {other ? (
            <Txt variant="small" tone="muted">
              {formatINR(other.amount)}
              {other.payee ? ` to ${other.payee}` : ''}, {formatDay(isoToYMD(other.occurredAt))}
            </Txt>
          ) : null}
        </Row>
        <Txt variant="h3" style={{ fontSize: 17 }}>Is this the same payment?</Txt>
        <Row gap={1}>
          <Button title="Same, discard" variant="danger" style={{ flex: 1 }} onPress={onReject} />
          <Button title="Keep both" variant="secondary" style={{ flex: 1 }} onPress={() => keepBothCaptures(t.id)} />
        </Row>
      </>
    );
  }

  return (
    <>
      {hint ? (
        <>
          <View style={{ gap: 4 }}>
            <Txt variant="h3" style={{ fontSize: 17 }}>Which card was this?</Txt>
            <Txt variant="small" tone="muted">
              Paid with a card ending ••{hint} that isn't saved yet. Your answer is remembered for next time.
            </Txt>
          </View>
          <Row gap={1} wrap>
            {cards.map((c) => (
              <Chip
                key={c.id}
                compact
                icon="card"
                label={c.name}
                onPress={async () => {
                  await answerCardHint(t.id, c.id);
                  toast(`${c.name} ••${hint}: remembered`, { tone: 'success' });
                }}
              />
            ))}
            <Chip compact icon="add" label={`New card ••${hint}`} onPress={() => router.push('/card/new')} />
          </Row>
        </>
      ) : (
        <Row gap={1} wrap>
          {[
            flags.includes('amount-unsure') ? <Pill key="amt" label="Check the amount" tone="warn" /> : null,
            flags.includes('payment-pending') ? <Pill key="pend" label="Payment was pending" tone="warn" /> : null,
            !hasCategory ? <Pill key="cat" label="No category" tone="warn" /> : null,
            !t.payee?.trim() ? <Pill key="payee" label="Who was it paid to?" tone="warn" /> : null,
            (t.confidence ?? 1) < 0.8 ? <Pill key="sure" label="Not read clearly" tone="warn" /> : null,
          ]
            .filter(Boolean)
            .slice(0, 2)}
        </Row>
      )}
      {/* Approve on its own row: three buttons side by side get cut off at large text sizes. */}
      {hint ? null : <Button title={`Approve ${formatINR(t.amount, { decimals: 'auto' })}`} onPress={onApprove} />}
      <Row gap={1}>
        <Button title="Reject" variant="secondary" onPress={onReject} style={{ flex: 1, backgroundColor: colors.expenseSoft }} />
        <Button title={hint ? 'Open it' : 'Change'} variant="secondary" onPress={() => router.push(`/txn/${t.id}`)} style={{ flex: 1 }} />
      </Row>
    </>
  );
}
