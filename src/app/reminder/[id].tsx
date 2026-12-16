import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Share, View } from 'react-native';
import { formatDay, relativeDay } from '@/domain/dates';
import { oneOffDue } from '@/domain/dues';
import { formatINR } from '@/domain/money';
import { REMIND_OPTIONS, oneOffMeta, oneOffPayments, oneOffTitle, viewOneOff } from '@/domain/oneOffs';
import { closeOneOff, deleteOneOff, reopenOneOff, restoreOneOff } from '@/data/actions';
import { useTable, useToday } from '@/data/hooks';
import { Button, Card, EmptyState, IconButton, Money, Pill, ProgressBar, Row, Section, Txt } from '@/ui/components/core';
import { toast } from '@/ui/components/feedback';
import { MoreMenu } from '@/ui/components/MoreMenu';
import { TxnRow, openPay } from '@/ui/components/rows';
import { Screen } from '@/ui/components/Screen';
import { space, useTheme } from '@/ui/theme';

/** One one-time due: what's left, its payments, and the actions (pay / mark received, settle, nudge, delete). */
export default function OneOffDetail() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const o = useTable('one_offs').find((x) => x.id === id);
  const txns = useTable('transactions');
  const categories = useTable('categories');
  const today = useToday();
  const v = useMemo(() => (o ? viewOneOff(o, txns, today) : null), [o, txns, today]);
  const payments = useMemo(() => (o ? oneOffPayments(o, txns).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)) : []), [o, txns]);
  const start = o?.startTxnId ? txns.find((t) => t.id === o.startTxnId && !t.deletedAt) : undefined;

  if (!o || !v) {
    return (
      <Screen title="Reminder" back>
        <EmptyState icon="alert-circle-outline" title="Reminder not found" body="It may have been deleted on this or another phone." />
      </Screen>
    );
  }

  const meta = oneOffMeta(o.kind);
  const collect = o.kind === 'collect';
  const due = oneOffDue(o, txns, today);
  const settled = v.state === 'settled';
  const remind = REMIND_OPTIONS.find((r) => r.days === o.remindDays)?.label ?? `${o.remindDays} days before`;
  const category = o.kind === 'pay' ? categories.find((c) => c.id === (o.categoryId ?? 'cat_other')) : undefined;

  const onDelete = async () => {
    await deleteOneOff(o.id);
    toast('Reminder deleted', { actionLabel: 'Undo', onAction: () => restoreOneOff(o.id) });
    router.back();
  };

  const nudge = () =>
    Share.share({
      message: `Hi${o.person ? ` ${o.person.trim()}` : ''}, a gentle reminder about ${formatINR(v.remaining, { decimals: 'auto' })}${o.name && o.name !== 'Money lent' ? ` for ${o.name}` : ''}${v.state === 'overdue' ? `, which was due ${formatDay(o.dueDate)}` : `, due ${formatDay(o.dueDate)}`}. Thanks!`,
    }).catch(() => {});

  const status = settled ? (o.closed && v.remaining > 0 ? 'Closed' : collect ? 'Got it all back' : 'Paid') : v.state === 'overdue' ? `Overdue by ${-v.daysToDue} day${v.daysToDue === -1 ? '' : 's'}` : relativeDay(o.dueDate, today);

  return (
    <Screen
      title={oneOffTitle(o)}
      subtitle={meta.label}
      back
      right={
        <>
          <IconButton name="create-outline" label="Edit reminder" onPress={() => router.push({ pathname: '/reminder/new', params: { id: o.id } })} />
          <MoreMenu
            title={oneOffTitle(o)}
            actions={[
              o.closed
                ? { label: 'Reopen', icon: 'refresh-outline', onPress: () => reopenOneOff(o.id).then(() => toast('Reopened: reminders are back')) }
                : { label: collect ? 'Settled another way / forgive the rest' : 'Settled another way', icon: 'checkmark-done-outline', onPress: () => closeOneOff(o.id).then(() => toast('Closed: no more reminders', { actionLabel: 'Undo', onAction: () => reopenOneOff(o.id) })) },
              { label: 'Delete reminder', icon: 'trash-outline', onPress: onDelete, destructive: true },
            ]}
          />
        </>
      }
      footer={due ? <Button title={collect ? 'Record money received' : `Pay ${formatINR(v.remaining, { decimals: 'auto' })}`} icon="checkmark" size="lg" onPress={() => openPay(due)} /> : undefined}
    >
      <Card style={{ gap: space(1.5) }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="caption" tone="muted">
              {settled ? (collect ? 'Lent' : 'Amount') : collect ? 'Still to get back' : 'Still to pay'}
            </Txt>
            <Money value={settled ? o.amount : v.remaining} variant="h1" decimals="auto" fit="narrow" tone={collect && !settled ? 'income' : 'default'} />
          </View>
          <Pill label={status} tone={settled ? 'good' : v.state === 'overdue' ? 'expense' : v.state === 'due' ? 'warn' : 'muted'} />
        </Row>
        {v.paid > 0 ? (
          <View style={{ gap: 6 }}>
            <ProgressBar value={Math.min(1, v.paid / o.amount)} color={collect ? colors.income : colors.primary} />
            <Txt variant="small" tone="muted">
              {collect ? 'Got back' : 'Paid'} {formatINR(v.paid, { decimals: 'auto' })} of {formatINR(o.amount, { decimals: 'auto' })}
            </Txt>
          </View>
        ) : null}
        <View style={{ gap: 4 }}>
          <Detail label={collect ? 'Get back by' : 'Due'} value={`${formatDay(o.dueDate, { year: true })}`} />
          {!settled ? <Detail label="Reminders" value={`${remind}, and on the day`} /> : null}
          {category ? <Detail label="Filed under" value={category.name} /> : null}
          {o.upiId ? <Detail label="UPI ID" value={o.upiId} /> : null}
          {o.scope === 'personal' ? <Detail label="Private" value="Only on this phone" /> : null}
        </View>
        {o.note ? <Txt tone="muted">{o.note}</Txt> : null}
      </Card>

      {collect && !settled ? <Button title="Send them a reminder" icon="share-social-outline" variant="secondary" onPress={nudge} /> : null}

      {o.kind !== 'pay' ? (
        <Txt variant="small" tone="muted" style={{ paddingHorizontal: 4 }}>
          {collect
            ? 'Money you get back is recorded as money moved, not income. If the money you gave is in your entries as spending, open it and switch it to Move money so it isn’t counted as spent.'
            : 'Paying it back is recorded as money moved, not spending.'}
        </Txt>
      ) : null}

      {payments.length ? (
        <Section title={collect ? 'Received' : 'Payments'}>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            {payments.map((t) => (
              <TxnRow key={t.id} t={t} cat={categories.find((c) => c.id === t.categoryId)} />
            ))}
          </Card>
        </Section>
      ) : null}

      {start ? (
        <Section title={collect ? 'Money given' : 'Money received'}>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            <TxnRow t={start} />
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <Row style={{ justifyContent: 'space-between' }} gap={2}>
      <Txt tone="muted">{label}</Txt>
      <Txt variant="bodyStrong" style={{ flexShrink: 1, textAlign: 'right' }} numberOfLines={1}>
        {value}
      </Txt>
    </Row>
  );
}
