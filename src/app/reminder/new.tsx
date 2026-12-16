import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { addDays, formatDay, monthEnd, todayYMD, type YMD } from '@/domain/dates';
import type { Paise } from '@/domain/money';
import { ONE_OFF_KINDS, REMIND_OPTIONS, oneOffMeta } from '@/domain/oneOffs';
import type { OneOffKind, PayMethod, Scope } from '@/domain/types';
import { saveOneOff } from '@/data/actions';
import { useMembers, useSortedCategories, useTable } from '@/data/hooks';
import { isValidUpiId } from '@/services/upi';
import { askForReminders } from '@/services/notifications';
import { Button, Chip, Row, Txt } from '@/ui/components/core';
import { toast } from '@/ui/components/feedback';
import { AmountField, ChipSelect, DateField, Field, Segmented, SwitchRow, TextField } from '@/ui/components/forms';
import { NewCategorySheet } from '@/ui/components/NewCategorySheet';
import { Screen } from '@/ui/components/Screen';
import { space } from '@/ui/theme';

const METHODS: { value: PayMethod; label: string }[] = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank transfer' },
  { value: 'wallet', label: 'Wallet' },
];

const COPY: Record<OneOffKind, { person: string; personHint: string; name: string; namePlaceholder: string; date: string; given: string; givenHint: string }> = {
  pay: { person: 'Pay to (optional)', personHint: '', name: 'What for', namePlaceholder: 'Plumber, school trip, advance…', date: 'Pay by', given: '', givenHint: '' },
  collect: {
    person: 'Who has it',
    personHint: 'A friend, a colleague, anyone',
    name: 'What for (optional)',
    namePlaceholder: 'Goa trip share, hand loan…',
    date: 'Get it back by',
    given: 'Record the money I gave now',
    givenHint: 'Saved as money moved, not spending. Leave off if the payment is already in your entries.',
  },
  repay: {
    person: 'Who lent it',
    personHint: '',
    name: 'What for (optional)',
    namePlaceholder: 'Rent help, hand loan…',
    date: 'Pay back by',
    given: 'Record the money I received now',
    givenHint: 'Saved as money moved, not income. Leave off if it is already in your entries.',
  },
};

/** Add or edit a one-time due: a payment to make once, money lent to collect, or money borrowed to pay back. */
export default function OneOffForm() {
  const params = useLocalSearchParams<{ id?: string; kind?: string }>();
  const oneOffs = useTable('one_offs');
  const existing = oneOffs.find((o) => o.id === params.id);
  const members = useMembers();
  const accounts = useTable('accounts');
  const today = todayYMD();
  const startKind = (ONE_OFF_KINDS.some((k) => k.kind === params.kind) ? params.kind : 'pay') as OneOffKind;

  const [kind, setKind] = useState<OneOffKind>(existing?.kind ?? startKind);
  const [person, setPerson] = useState(existing?.person ?? '');
  const [name, setName] = useState(existing?.name ?? '');
  const [amount, setAmount] = useState<Paise | null>(existing?.amount ?? null);
  const [dueDate, setDueDate] = useState<YMD>(existing?.dueDate ?? addDays(today, 7));
  const [remindDays, setRemindDays] = useState(existing?.remindDays ?? 1);
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? 'cat_other');
  const [upiId, setUpiId] = useState(existing?.upiId ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [scope, setScope] = useState<Scope>(existing?.scope ?? 'household');
  const [record, setRecord] = useState(false);
  const [givenOn, setGivenOn] = useState<YMD>(today);
  const [method, setMethod] = useState<PayMethod>('upi');
  const [accountId, setAccountId] = useState<string | null>(accounts.length === 1 ? accounts[0].id : null);
  const [saving, setSaving] = useState(false);
  const [newCat, setNewCat] = useState(0);
  const [newCatOpen, setNewCatOpen] = useState(false);

  const cats = useSortedCategories('expense', existing?.categoryId);
  const copy = COPY[kind];

  // Names used before (one-time dues and household members), so a friend is a tap the second time.
  const people = useMemo(() => {
    const seen = new Map<string, string>();
    for (const o of [...oneOffs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
      const p = o.person?.trim();
      if (p && !seen.has(p.toLowerCase())) seen.set(p.toLowerCase(), p);
    }
    for (const m of members) if (!seen.has(m.name.toLowerCase())) seen.set(m.name.toLowerCase(), m.name);
    return [...seen.values()].slice(0, 8);
  }, [oneOffs, members]);

  const quickDates: { label: string; date: YMD }[] = [
    { label: 'In 3 days', date: addDays(today, 3) },
    { label: 'In a week', date: addDays(today, 7) },
    { label: 'In 2 weeks', date: addDays(today, 14) },
    { label: 'Month end', date: monthEnd(today) },
  ];

  const save = async () => {
    const who = person.trim();
    const what = name.trim() || (kind === 'collect' ? 'Money lent' : kind === 'repay' ? 'Money borrowed' : who);
    if (!what) return toast('Say what the payment is for', { tone: 'error' });
    if (kind !== 'pay' && !who) return toast(kind === 'collect' ? 'Who has the money?' : 'Who lent you the money?', { tone: 'error' });
    if (!amount) return toast('Enter the amount', { tone: 'error' });
    if (upiId.trim() && !isValidUpiId(upiId.trim())) return toast('That UPI ID doesn’t look right, like name@okbank', { tone: 'error' });
    setSaving(true);
    try {
      const data = {
        kind,
        name: what,
        person: who || null,
        amount,
        dueDate,
        remindDays,
        categoryId: kind === 'pay' ? categoryId : null,
        upiId: kind === 'collect' ? null : upiId.trim() || null,
        note: note.trim() || null,
        scope,
      };
      const row = await saveOneOff(data, existing?.id, !existing && record && kind !== 'pay' ? { date: givenOn, method, accountId } : undefined);
      const when = remindDays && addDays(dueDate, -remindDays) >= today ? `${formatDay(addDays(dueDate, -remindDays))} and ${formatDay(dueDate)}` : formatDay(dueDate);
      toast(existing ? 'Saved' : `Saved · we’ll remind you on ${when}`, { tone: 'success' });
      askForReminders();
      if (existing) router.back();
      else router.replace(`/reminder/${row.id}`);
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
      setSaving(false);
    }
  };

  return (
    <Screen title={existing ? 'Edit reminder' : 'One-time reminder'} back footer={<Button title="Save" icon="checkmark" size="lg" loading={saving} onPress={save} />}>
      {existing ? (
        <Txt tone="muted">{oneOffMeta(kind).label}</Txt>
      ) : (
        <View style={{ gap: space(0.75) }}>
          <Segmented value={kind} onChange={setKind} options={ONE_OFF_KINDS.map((k) => ({ value: k.kind, label: k.kind === 'pay' ? 'Payment' : k.kind === 'collect' ? 'I lent' : 'I borrowed' }))} />
          <Txt variant="small" tone="muted" style={{ paddingHorizontal: 4 }}>
            {oneOffMeta(kind).hint}
          </Txt>
        </View>
      )}

      <View style={{ gap: space(1) }}>
        <TextField label={copy.person} hint={copy.personHint || undefined} value={person} onChangeText={setPerson} placeholder="Name" autoCapitalize="words" icon="person-outline" />
        {people.length ? (
          <Row gap={1} wrap>
            {people.map((p) => (
              <Chip key={p} compact label={p} selected={person.trim().toLowerCase() === p.toLowerCase()} onPress={() => setPerson(p)} />
            ))}
          </Row>
        ) : null}
      </View>
      <TextField label={copy.name} value={name} onChangeText={setName} placeholder={copy.namePlaceholder} autoCapitalize="sentences" />
      <AmountField label="Amount" value={amount} onChange={setAmount} />

      <Field label={copy.date}>
        <View style={{ gap: space(1) }}>
          <Row gap={1} wrap>
            {quickDates.map((q) => (
              <Chip key={q.label} compact label={q.label} selected={dueDate === q.date} onPress={() => setDueDate(q.date)} />
            ))}
          </Row>
          <DateField value={dueDate} onChange={setDueDate} quick={false} />
        </View>
      </Field>
      <ChipSelect
        label="Remind me"
        value={String(remindDays)}
        onChange={(v) => v !== null && setRemindDays(Number(v))}
        options={REMIND_OPTIONS.map((o) => ({ value: String(o.days), label: o.label }))}
      />
      <Txt variant="small" tone="muted" style={{ marginTop: -space(1), paddingHorizontal: 2 }}>
        {kind === 'collect' ? 'If it isn’t back by then, we keep reminding you: that evening, then 3, 7 and 14 days later.' : 'Also on the day. If it’s still open after that, we remind you again 3, 7 and 14 days later.'}
      </Txt>

      {kind === 'pay' ? (
        <View style={{ gap: space(0.5) }}>
          <ChipSelect label="Category when paid" value={categoryId} onChange={setCategoryId} options={cats.map((c) => ({ value: c.id, label: c.name }))} />
          <Button title="New category" icon="add" variant="ghost" size="sm" onPress={() => (setNewCat((k) => k + 1), setNewCatOpen(true))} />
        </View>
      ) : null}

      {kind !== 'collect' ? <TextField label="Their UPI ID (optional)" value={upiId} onChangeText={setUpiId} placeholder="name@okbank" autoCapitalize="none" icon="at" hint="To pay from the reminder with any UPI app" /> : null}

      {!existing && kind !== 'pay' ? (
        <View>
          <SwitchRow icon="swap-horizontal" label={copy.given} description={copy.givenHint} value={record} onChange={setRecord} />
          {record ? (
            <View style={{ gap: space(1.5) }}>
              <DateField label={kind === 'collect' ? 'Given on' : 'Received on'} value={givenOn} onChange={setGivenOn} allowFuture={false} />
              <ChipSelect label={kind === 'collect' ? 'Paid by' : 'Received by'} value={method} onChange={(v) => v && setMethod(v)} options={METHODS} />
              {accounts.length > 1 ? <ChipSelect label="Account" value={accountId} onChange={setAccountId} allowNone options={accounts.map((a) => ({ value: a.id, label: a.name }))} /> : null}
            </View>
          ) : null}
        </View>
      ) : null}

      <TextField label="Note (optional)" value={note} onChangeText={setNote} multiline />
      <SwitchRow icon="lock-closed-outline" label="Keep private" description="Stays on this phone, not shared with family" value={scope === 'personal'} onChange={(v) => setScope(v ? 'personal' : 'household')} />

      <NewCategorySheet key={newCat} visible={newCatOpen} kind="expense" onClose={() => setNewCatOpen(false)} onCreated={(c) => setCategoryId(c.id)} />
    </Screen>
  );
}
