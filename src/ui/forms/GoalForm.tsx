import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { averageMonthlySpend } from '@/domain/checkup';
import { addMonths, type YMD } from '@/domain/dates';
import { lessonHref } from '@/domain/lessons';
import { ADDABLE_KINDS, GOAL_KINDS, GOAL_STATUS, countedFrom, describeGoal, goalMeta, holdingsWorth, planGoal, suggestedReturn, type GoalInputs } from '@/domain/goals';
import type { Paise } from '@/domain/money';
import { monthsUntil, parsePercent } from '@/domain/planning';
import type { GoalKind, Scope } from '@/domain/types';
import { remove, restore } from '@/db/repo';
import { saveGoal } from '@/data/goals';
import { useHoldingSummaries, useMembers, usePayday, useSelfId, useTable, useToday } from '@/data/hooks';
import { askForReminders } from '@/services/notifications';
import { Button, Card, Chip, EmptyState, Pill, Row, Section, Txt, useMoneyText, type IconName } from '../components/core';
import { toast } from '../components/feedback';
import { AmountField, ChipSelect, DateField, DayOfMonthField, SwitchRow, TextField } from '../components/forms';
import { HoldingLinks } from '../components/HoldingLinks';
import { useShares } from '../hooks/useShares';
import { Screen } from '../components/Screen';
import { space } from '../theme';

const RATE_ERROR = 'Enter a rate like 6 or 6.5';

/**
 * Add or change a goal. A card at the top says what it takes, and changes as the fields do: the point
 * of a plan is seeing what moving the date or the amount does before saving.
 */
export function GoalForm({ id, kind: startKind }: { id?: string; kind?: GoalKind }) {
  const today = useToday();
  const money = useMoneyText();
  const goals = useTable('goals');
  const txns = useTable('transactions');
  const members = useMembers();
  const selfId = useSelfId();
  const summaries = useHoldingSummaries();
  const payday = usePayday();
  const existing = goals.find((g) => g.id === id);

  const [kind, setKind] = useState<GoalKind>(existing?.kind ?? startKind ?? 'education');
  const [name, setName] = useState(existing?.name ?? '');
  const [memberId, setMemberId] = useState<string | null>(existing?.memberId ?? null);
  const [target, setTarget] = useState<Paise | null>(existing?.targetAmount ?? null);
  const [date, setDate] = useState<YMD>(existing?.targetDate ?? addMonths(today, 60));
  const [typed, setTyped] = useState<Paise | null>(existing?.savedSoFar || null);
  const [monthly, setMonthly] = useState<Paise | null>(existing?.monthlySaving ?? null);
  const [inflText, setInflText] = useState(existing?.inflationPa != null ? String(existing.inflationPa) : '');
  const [retText, setRetText] = useState(existing?.returnPa != null ? String(existing.returnPa) : '');
  const [stepText, setStepText] = useState(existing?.stepUpPa ? String(existing.stepUpPa) : '');
  const [shares, setShare] = useShares(existing?.id, summaries);
  const [scope, setScope] = useState<Scope>(existing?.scope ?? 'household');
  const [done, setDone] = useState(existing?.closed === 1);
  const [remind, setRemind] = useState<number | null>(existing?.remindDay ?? null);
  // A bumped key re-creates an AmountField, which otherwise only reads its value once.
  const [bump, setBump] = useState(0);

  const meta = goalMeta(kind);
  const infl = parsePercent(inflText, 20);
  const ret = parsePercent(retText, 30);
  const step = parsePercent(stepText, 30);
  const ratesOk = infl !== undefined && ret !== undefined && step !== undefined;

  const monthsLeft = meta.deadline ? monthsUntil(today, date) : null;
  const defaultReturn = suggestedReturn(Math.max(0, monthsLeft ?? 0) / 12);
  const spend = useMemo(() => averageMonthlySpend(txns, today, { withEmis: true }), [txns, today]);

  const worth = (typed ?? 0) + holdingsWorth(countedFrom(summaries, shares)).fromHoldings;
  const draft: GoalInputs = { kind, targetAmount: target, targetDate: meta.deadline ? date : null, inflationPa: infl ?? null, returnPa: ret ?? null, stepUpPa: step ?? null, monthlySaving: monthly };
  // Cheap (a few hundred steps at most), so worked out on every change rather than memoised.
  const plan = planGoal(draft, worth, today);

  if (id && !existing) {
    return (
      <Screen title="Goal" back>
        <EmptyState icon="alert-circle-outline" title="Not found" body="It may have been deleted on this or another phone." />
      </Screen>
    );
  }

  const save = async () => {
    if (!target) return toast('Say what it costs', { tone: 'error' });
    if (!ratesOk) return toast('Check the rates: use numbers like 6 or 6.5', { tone: 'error' });
    await saveGoal(
      {
        kind,
        name: name.trim() || meta.label,
        memberId,
        targetAmount: target,
        targetDate: meta.deadline ? date : null,
        // Without a date there is nothing to project: don't keep rates or a saving typed for another kind.
        inflationPa: meta.deadline ? (infl ?? null) : null,
        returnPa: meta.deadline ? (ret ?? null) : null,
        stepUpPa: meta.deadline ? (step ?? null) : null,
        savedSoFar: typed ?? 0,
        monthlySaving: meta.deadline ? monthly : null,
        closed: done ? 1 : 0,
        note: existing?.note ?? null,
        // Only retirement uses these (see the retirement screen).
        birthYear: null,
        retireAge: null,
        planToAge: null,
        monthlyNeed: null,
        returnPostPa: null,
        pensionMonthly: null,
        remindDay: remind,
        scope,
      },
      shares,
      existing?.id,
    );
    toast('Goal saved', { tone: 'success' });
    if (remind !== null) askForReminders();
    router.back();
  };

  return (
    <Screen
      title={existing ? 'Edit goal' : 'New goal'}
      back
      right={
        existing ? (
          <Button
            title="Delete"
            variant="ghost"
            size="sm"
            onPress={async () => {
              await remove('goals', existing.id);
              toast('Goal deleted', { actionLabel: 'Undo', onAction: () => restore('goals', existing.id) });
              router.back();
            }}
          />
        ) : null
      }
      footer={<Button title="Save" icon="checkmark" size="lg" onPress={save} />}
    >
      <Card tone="alt" style={{ gap: space(0.75) }}>
        {plan ? (
          <>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="bodyStrong">What it takes</Txt>
              <Pill label={GOAL_STATUS[plan.status].label} tone={GOAL_STATUS[plan.status].tone} />
            </Row>
            <Txt>{describeGoal(plan, monthly, money)}</Txt>
            {plan.months !== null ? (
              <Txt variant="small" tone="muted">
                Assuming prices rise {plan.inflationPa}% a year and what you save earns {plan.returnPa}%. Estimates, not promises.
              </Txt>
            ) : null}
          </>
        ) : (
          <Txt tone="muted">Say what it costs to see what it takes.</Txt>
        )}
      </Card>

      {existing ? null : (
        <ChipSelect
          label="What is it for?"
          value={kind}
          onChange={(v) => v && setKind(v)}
          wrap
          options={ADDABLE_KINDS.map((k) => ({ value: k, label: GOAL_KINDS[k].label, icon: GOAL_KINDS[k].icon as IconName }))}
        />
      )}
      <TextField label="Name" value={name} onChangeText={setName} placeholder={meta.label} />
      {members.length > 1 ? (
        <ChipSelect label="Whose is it? Leave blank for the household" value={memberId} onChange={setMemberId} allowNone options={members.map((m) => ({ value: m.id, label: m.id === selfId ? 'Mine' : m.name, color: m.color }))} />
      ) : null}

      <AmountField key={`target-${bump}`} label="What it costs, in today’s money" value={target} onChange={setTarget} />
      {kind === 'emergency' && spend ? (
        <View style={{ gap: space(0.75) }}>
          <Txt variant="small" tone="muted">
            Your usual spending is {money(spend.amount, { decimals: 'never' })} a month, loan EMIs included. How many months to keep aside?
          </Txt>
          <Row wrap gap={1}>
            {[3, 6, 9, 12].map((n) => (
              <Chip
                key={n}
                label={`${n} months`}
                selected={target === spend.amount * n}
                onPress={() => {
                  setTarget(spend.amount * n);
                  setBump((b) => b + 1);
                }}
              />
            ))}
          </Row>
          <Button title="Why 6 months?" variant="ghost" size="sm" onPress={() => router.push(lessonHref('emergency-fund'))} />
        </View>
      ) : null}

      {meta.deadline ? <DateField label="When do you need it?" value={date} onChange={setDate} quick={false} /> : null}

      <AmountField key={`typed-${bump}`} label="Already saved, not in your investments" hint="Optional" value={typed} onChange={setTyped} />

      <Section title="Investments that count towards it">
        <HoldingLinks goalId={existing?.id ?? null} goals={goals} summaries={summaries} shares={shares} onChange={setShare} />
      </Section>

      {meta.deadline ? <AmountField key={`monthly-${bump}`} label="Put aside each month" hint="Optional" value={monthly} onChange={setMonthly} /> : null}

      {meta.deadline ? (
        <Section title="Assumptions">
          <Txt variant="small" tone="muted">
            Leave a rate blank to use the default shown. The return assumed falls as the date gets closer, because money needed soon shouldn’t depend on shares.
          </Txt>
          <TextField label="Price rise a year (%)" hint={`default ${meta.inflationPa}%`} value={inflText} onChangeText={setInflText} keyboardType="decimal-pad" placeholder={String(meta.inflationPa)} error={infl === undefined ? RATE_ERROR : null} />
          <TextField label="Earned on what you save, a year (%)" hint={`default ${defaultReturn}%`} value={retText} onChangeText={setRetText} keyboardType="decimal-pad" placeholder={String(defaultReturn)} error={ret === undefined ? RATE_ERROR : null} />
          <TextField label="Raise the monthly saving each year by (%)" hint="default 0%" value={stepText} onChangeText={setStepText} keyboardType="decimal-pad" placeholder="0" error={step === undefined ? RATE_ERROR : null} />
        </Section>
      ) : null}

      <SwitchRow icon="notifications-outline" label="Remind me each month" description="A notification to put money aside, only while it needs it" value={remind !== null} onChange={(on) => setRemind(on ? payday : null)} />
      {remind !== null ? <DayOfMonthField label="On the" value={remind} onChange={setRemind} /> : null}
      <SwitchRow icon="lock-closed-outline" label="Keep private" value={scope === 'personal'} onChange={(v) => setScope(v ? 'personal' : 'household')} />
      {existing ? <SwitchRow icon="checkmark-done-outline" label="Done" description="Move it out of the main list" value={done} onChange={setDone} /> : null}
    </Screen>
  );
}
