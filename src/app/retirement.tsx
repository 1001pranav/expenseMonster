import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { averageMonthlySpend } from '@/domain/checkup';
import { ageOf, birthYearFor, countedFrom, holdingsWorth } from '@/domain/goals';
import type { Paise } from '@/domain/money';
import { parsePercent, parseWhole } from '@/domain/planning';
import { lessonHref } from '@/domain/lessons';
import { RETIREMENT_DEFAULTS, checkRetirement, planRetirement, retirementByAge, retirementScenarios, type RetirementInput } from '@/domain/retirement';
import type { Scope } from '@/domain/types';
import { remove, restore } from '@/db/repo';
import { saveGoal } from '@/data/goals';
import { useHoldingSummaries, useMembers, usePayday, useSelfId, useTable, useToday } from '@/data/hooks';
import { askForReminders } from '@/services/notifications';
import { Button, Card, Chip, Divider, EmptyState, Money, Pill, Row, Section, Txt, useMoneyText } from '@/ui/components/core';
import { toast } from '@/ui/components/feedback';
import { AmountField, ChipSelect, DayOfMonthField, SwitchRow, TextField } from '@/ui/components/forms';
import { HoldingLinks } from '@/ui/components/HoldingLinks';
import { useShares } from '@/ui/hooks/useShares';
import { Screen } from '@/ui/components/Screen';
import { fonts, space } from '@/ui/theme';

const RATE_ERROR = 'Use a number like 6 or 6.5';

/**
 * The retirement planner (docs/PLANNING_PLAN.md §2). Everything recalculates as the fields change, so
 * "what if I retire at 55?" is one edit away; Save keeps the plan so the Goals screen can show where it stands.
 */
export default function Retirement() {
  const { id, new: wantNew } = useLocalSearchParams<{ id?: string; new?: string }>();
  const today = useToday();
  const money = useMoneyText();
  const goals = useTable('goals');
  const txns = useTable('transactions');
  const members = useMembers();
  const selfId = useSelfId();
  const summaries = useHoldingSummaries();
  const payday = usePayday();

  const plans = goals.filter((g) => g.kind === 'retirement');
  // The plan asked for, else this person's own, else the household's; "new" starts a blank one.
  const existing = id ? plans.find((g) => g.id === id) : wantNew === '1' ? undefined : (plans.find((g) => g.memberId === selfId) ?? plans.find((g) => !g.memberId));
  const spend = useMemo(() => averageMonthlySpend(txns, today, { withEmis: false }), [txns, today]);

  const [ageText, setAgeText] = useState(existing?.birthYear != null ? String(ageOf(existing.birthYear, today)) : '');
  const [retireText, setRetireText] = useState(existing?.retireAge != null ? String(existing.retireAge) : '60');
  const [planToText, setPlanToText] = useState(String(existing?.planToAge ?? RETIREMENT_DEFAULTS.planToAge));
  const [need, setNeed] = useState<Paise | null>(existing?.monthlyNeed ?? null);
  const [pension, setPension] = useState<Paise | null>(existing?.pensionMonthly ?? null);
  const [typed, setTyped] = useState<Paise | null>(existing?.savedSoFar || null);
  const [monthly, setMonthly] = useState<Paise | null>(existing?.monthlySaving ?? null);
  const [stepText, setStepText] = useState(existing?.stepUpPa ? String(existing.stepUpPa) : '');
  const [inflText, setInflText] = useState(existing?.inflationPa != null ? String(existing.inflationPa) : '');
  const [preText, setPreText] = useState(existing?.returnPa != null ? String(existing.returnPa) : '');
  const [postText, setPostText] = useState(existing?.returnPostPa != null ? String(existing.returnPostPa) : '');
  const [shares, setShare] = useShares(existing?.id, summaries);
  const [memberId, setMemberId] = useState<string | null>(existing ? existing.memberId : selfId || null);
  const [scope, setScope] = useState<Scope>(existing?.scope ?? 'household');
  const [remind, setRemind] = useState<number | null>(existing?.remindDay ?? null);
  // A bumped key re-creates an AmountField, which otherwise only reads its value once.
  const [bump, setBump] = useState(0);

  const age = parseWhole(ageText, 18, 90);
  const retire = parseWhole(retireText, 18, 100);
  const planTo = parseWhole(planToText, 40, 110);
  const infl = parsePercent(inflText, 20);
  const pre = parsePercent(preText, 30);
  const post = parsePercent(postText, 30);
  const step = parsePercent(stepText, 30);
  const ratesOk = infl !== undefined && pre !== undefined && post !== undefined && step !== undefined;

  const worth = (typed ?? 0) + holdingsWorth(countedFrom(summaries, shares)).fromHoldings;
  const input: RetirementInput | null =
    age && retire && planTo && need
      ? {
          currentAge: age,
          retireAge: retire,
          planToAge: planTo,
          monthlyNeed: need,
          pensionMonthly: pension ?? 0,
          inflationPa: infl ?? RETIREMENT_DEFAULTS.inflationPa,
          returnPrePa: pre ?? RETIREMENT_DEFAULTS.returnPrePa,
          returnPostPa: post ?? RETIREMENT_DEFAULTS.returnPostPa,
          saved: worth,
          monthlySaving: monthly,
          stepUpPa: step ?? RETIREMENT_DEFAULTS.stepUpPa,
        }
      : null;
  const problem = input ? checkRetirement(input) : null;
  const plan = input && !problem ? planRetirement(input) : null;
  const scenarios = input && plan ? retirementScenarios(input) : [];
  const byAge = input && plan ? retirementByAge(input) : [];

  if (id && !existing) {
    return (
      <Screen title="Retirement" back>
        <EmptyState icon="alert-circle-outline" title="Not found" body="It may have been deleted on this or another phone." />
      </Screen>
    );
  }

  const save = async () => {
    if (!age || !retire || !planTo) return toast('Fill in your age, when you’d retire and how long to plan for', { tone: 'error' });
    if (!need) return toast('Say what you expect to spend each month in retirement', { tone: 'error' });
    if (!ratesOk) return toast('Check the rates: use numbers like 6 or 6.5', { tone: 'error' });
    if (problem) return toast(problem, { tone: 'error' });
    await saveGoal(
      {
        kind: 'retirement',
        name: 'Retirement',
        memberId,
        targetAmount: null,
        targetDate: null,
        // Blank = follow the defaults, so a rate nobody chose never gets frozen into the plan.
        inflationPa: infl ?? null,
        returnPa: pre ?? null,
        stepUpPa: step ?? null,
        savedSoFar: typed ?? 0,
        monthlySaving: monthly,
        closed: 0,
        note: existing?.note ?? null,
        birthYear: birthYearFor(age, today),
        retireAge: retire,
        planToAge: planTo,
        monthlyNeed: need,
        returnPostPa: post ?? null,
        pensionMonthly: pension,
        remindDay: remind,
        scope,
      },
      shares,
      existing?.id,
    );
    toast('Retirement plan saved', { tone: 'success' });
    if (remind !== null) askForReminders();
    router.back();
  };

  const ageError = (v: number | null | undefined) => (v === undefined ? 'Check' : null);
  const compact = { compact: true } as const;
  const whole = { decimals: 'never' } as const;

  return (
    <Screen
      title="Retirement"
      subtitle="How much you’d need, and what it takes"
      back
      right={
        existing ? (
          <Button
            title="Delete"
            variant="ghost"
            size="sm"
            onPress={async () => {
              await remove('goals', existing.id);
              toast('Retirement plan deleted', { actionLabel: 'Undo', onAction: () => restore('goals', existing.id) });
              router.back();
            }}
          />
        ) : null
      }
      footer={<Button title="Save plan" icon="checkmark" size="lg" onPress={save} />}
    >
      {plan && input ? (
        <>
          <View style={{ gap: 4, paddingHorizontal: 4 }}>
            <Txt variant="small" tone="muted">
              To retire at {input.retireAge} and have enough to age {input.planToAge}, you’d need
            </Txt>
            <Money value={plan.corpus} variant="display" decimals="never" fit="narrow" />
            <Txt variant="small" tone="muted">
              That’s {money(plan.corpusToday, compact)} in today’s money: what it would buy now. Prices rise, so it takes more rupees later.
            </Txt>
          </View>

          <Card style={{ gap: space(1) }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="bodyStrong">Where you are</Txt>
              <Pill label={plan.onTrack ? 'On track' : 'Short'} tone={plan.onTrack ? 'good' : 'warn'} />
            </Row>
            <Line label="Set aside so far" value={worth} />
            <Line label={`Grows to by ${input.retireAge}, if nothing is added`} value={plan.savedGrown} />
            {monthly ? <Line label="With your monthly saving" value={plan.projected} /> : null}
            {plan.onTrack ? (
              <Txt variant="small" tone="good">
                {plan.corpus === 0 ? 'Your pension or rent covers what you expect to spend.' : 'This plan reaches the amount needed.'}
              </Txt>
            ) : (
              <>
                <Line label="Short by" value={plan.gap} tone="warn" />
                {plan.requiredMonthly !== null ? (
                  <Txt variant="small">
                    Saving <Txt variant="small" style={{ fontWeight: fonts.semibold }}>{money(plan.requiredMonthly, whole)}</Txt> a month from now closes the gap
                    {step ? `, raising it ${step}% each year` : ''}.
                    {monthly && monthly < plan.requiredMonthly ? ` That’s ${money(plan.requiredMonthly - monthly, whole)} more than you plan.` : ''}
                  </Txt>
                ) : (
                  <Txt variant="small" tone="muted">
                    There’s no time left to save for this age.
                  </Txt>
                )}
                {/* Only when there is money that could run out: with nothing set aside it would just say "until age 60". */}
                {plan.runsOutAtAge !== null && plan.projected > 0 ? (
                  <Txt variant="small" tone="warn">
                    At your plan so far the money would last until about age {Math.floor(plan.runsOutAtAge)}.
                  </Txt>
                ) : null}
              </>
            )}
            {plan.withdrawalRate !== null ? (
              <Txt variant="small" tone="muted">
                In the first year you’d draw about {(plan.withdrawalRate * 100).toFixed(1)}% of the corpus. Spending then rises with prices, so a lower figure is safer.
              </Txt>
            ) : null}
          </Card>
        </>
      ) : (
        <Card tone="alt" style={{ gap: 6 }}>
          <Txt variant="bodyStrong">{problem ? 'Check the details' : 'Fill in the details below'}</Txt>
          <Txt variant="small" tone="muted">
            {problem ?? 'Your age, when you’d retire and what you expect to spend each month. The answer appears here and changes as you type.'}
          </Txt>
        </Card>
      )}

      <Section title="About you">
        <Row gap={1} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <TextField label="Age now" value={ageText} onChangeText={setAgeText} keyboardType="number-pad" maxLength={3} error={ageError(age)} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="Retire at" value={retireText} onChangeText={setRetireText} keyboardType="number-pad" maxLength={3} error={ageError(retire)} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="Plan until" value={planToText} onChangeText={setPlanToText} keyboardType="number-pad" maxLength={3} error={ageError(planTo)} />
          </View>
        </Row>
        <Txt variant="small" tone="muted">
          Plan until an age you’re unlikely to outlive. Running out is worse than leaving something behind, and a couple should plan to the longer-lived of the two.
        </Txt>
        {existing || members.length < 2 ? null : (
          <ChipSelect label="Whose plan is it?" value={memberId} onChange={setMemberId} allowNone options={members.map((m) => ({ value: m.id, label: m.id === selfId ? 'Mine' : m.name, color: m.color }))} />
        )}
      </Section>

      <Section title="In retirement">
        <AmountField key={`need-${bump}`} label="Spending each month, in today’s money" value={need} onChange={setNeed} />
        {spend ? (
          <View style={{ gap: space(0.75) }}>
            <Txt variant="small" tone="muted">
              You’ve spent about {money(spend.amount, whole)} a month lately, leaving out loan EMIs, which will have ended. Costs like school fees fall away too, and health costs rise, so treat this as a start.
            </Txt>
            <Row wrap gap={1}>
              {[100, 80].map((pct) => {
                const v = Math.round((spend.amount * pct) / 100);
                return (
                  <Chip
                    key={pct}
                    label={`${pct}% · ${money(v, { compact: true })}`}
                    selected={need === v}
                    onPress={() => {
                      setNeed(v);
                      setBump((b) => b + 1);
                    }}
                  />
                );
              })}
            </Row>
          </View>
        ) : (
          <Txt variant="small" tone="muted">
            Once you have a full month of entries, your own spending is offered here as a starting point.
          </Txt>
        )}
        <AmountField key={`pension-${bump}`} label="Pension or rent you’ll receive each month" hint="Optional" value={pension} onChange={setPension} />
        <Txt variant="small" tone="muted">
          Counted in today’s money and assumed to rise with prices. A fixed pension doesn’t, so enter only what you’re confident will keep up.
        </Txt>
      </Section>

      <Section title="What you have for it">
        <AmountField key={`typed-${bump}`} label="Saved, not in your investments" hint="EPF, anything else" value={typed} onChange={setTyped} />
        <HoldingLinks goalId={existing?.id ?? null} goals={goals} summaries={summaries} shares={shares} onChange={setShare} />
        <Txt variant="small" tone="muted">
          Count what you’d really draw on. Gold jewellery you’ll keep wearing is better left out. A holding with no price set is counted at what you paid.
        </Txt>
      </Section>

      <Section title="What you put aside">
        <AmountField key={`monthly-${bump}`} label="Each month, from now" hint="Optional" value={monthly} onChange={setMonthly} />
        <TextField label="Raise it each year by (%)" hint="default 0%" value={stepText} onChangeText={setStepText} keyboardType="decimal-pad" placeholder="0" error={step === undefined ? RATE_ERROR : null} />
      </Section>

      <Section title="Assumptions">
        <Txt variant="small" tone="muted">
          Nobody knows these. Leave a rate blank to use the default shown, and look at the range below to see how much they matter.
        </Txt>
        <TextField label="Price rise a year (%)" hint={`default ${RETIREMENT_DEFAULTS.inflationPa}%`} value={inflText} onChangeText={setInflText} keyboardType="decimal-pad" placeholder={String(RETIREMENT_DEFAULTS.inflationPa)} error={infl === undefined ? RATE_ERROR : null} />
        <TextField label="Earned while saving, a year (%)" hint={`default ${RETIREMENT_DEFAULTS.returnPrePa}%`} value={preText} onChangeText={setPreText} keyboardType="decimal-pad" placeholder={String(RETIREMENT_DEFAULTS.returnPrePa)} error={pre === undefined ? RATE_ERROR : null} />
        <TextField label="Earned once retired, a year (%)" hint={`default ${RETIREMENT_DEFAULTS.returnPostPa}%`} value={postText} onChangeText={setPostText} keyboardType="decimal-pad" placeholder={String(RETIREMENT_DEFAULTS.returnPostPa)} error={post === undefined ? RATE_ERROR : null} />
      </Section>

      {scenarios.length ? (
        <Section title="If returns differ">
          <Card style={{ gap: space(0.5) }}>
            {scenarios.map((s, i) => (
              <View key={s.label}>
                {i ? <Divider /> : null}
                <View style={{ paddingVertical: space(1), gap: 2 }}>
                  <Row style={{ justifyContent: 'space-between' }} gap={1}>
                    <Txt variant={s.shift === 0 ? 'bodyStrong' : 'small'} style={{ flex: 1 }}>
                      {s.label}
                    </Txt>
                    <Txt variant={s.shift === 0 ? 'bodyStrong' : 'small'} style={{ fontVariant: ['tabular-nums'] }}>
                      {money(s.plan.corpus, compact)}
                    </Txt>
                  </Row>
                  <Txt variant="caption" tone="muted">
                    {s.plan.requiredMonthly === null ? 'No time left to save' : s.plan.requiredMonthly === 0 ? 'Nothing more to save' : `Save ${money(s.plan.requiredMonthly, compact)} a month to reach it`}
                  </Txt>
                </View>
              </View>
            ))}
          </Card>
          <Txt variant="small" tone="muted">
            The same plan with returns, before and after retiring, 2 points lower or 1 point higher. Returns are never a steady 9%, so plan around the lower line and see how far the answer moves.
          </Txt>
        </Section>
      ) : null}

      {byAge.length ? (
        <Section title="Needed, by retirement age">
          <Card style={{ gap: 0 }}>
            <Row gap={1} style={{ paddingBottom: space(1) }}>
              <Txt variant="caption" tone="faint" style={{ width: 52 }}>
                Retire at
              </Txt>
              <Txt variant="caption" tone="faint" style={{ flex: 1, textAlign: 'right' }}>
                In today’s money
              </Txt>
              <Txt variant="caption" tone="faint" style={{ flex: 1, textAlign: 'right' }}>
                Save a month
              </Txt>
            </Row>
            {byAge.map((r) => (
              <View key={r.retireAge}>
                <Divider />
                <Row gap={1} style={{ paddingVertical: space(1) }}>
                  <Txt variant={r.chosen ? 'bodyStrong' : 'body'} style={{ width: 52 }}>
                    {r.retireAge}
                  </Txt>
                  <Txt variant={r.chosen ? 'bodyStrong' : 'body'} style={{ flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                    {money(r.corpusToday, compact)}
                  </Txt>
                  <Txt variant={r.chosen ? 'bodyStrong' : 'body'} style={{ flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                    {r.requiredMonthly === null ? '—' : r.requiredMonthly === 0 ? 'None' : money(r.requiredMonthly, compact)}
                  </Txt>
                </Row>
              </View>
            ))}
          </Card>
          <Txt variant="small" tone="muted">
            Each age uses your assumptions and what you have now. Retiring later means fewer years to fund and more to save with, so the saving falls quickly.
          </Txt>
        </Section>
      ) : null}

      <SwitchRow icon="notifications-outline" label="Remind me each month" description="A notification to put money aside, only while it needs it" value={remind !== null} onChange={(on) => setRemind(on ? payday : null)} />
      {remind !== null ? <DayOfMonthField label="On the" value={remind} onChange={setRemind} /> : null}
      <SwitchRow icon="lock-closed-outline" label="Keep private" value={scope === 'personal'} onChange={(v) => setScope(v ? 'personal' : 'household')} />

      <Card tone="alt" style={{ gap: 6 }}>
        <Txt variant="bodyStrong">Good to know</Txt>
        <Txt variant="small" tone="muted">
          An estimate from the numbers above, not a promise and not investment advice. It leaves out tax on withdrawals, and treats health costs as part of spending: they tend to rise faster than prices, so keep health insurance going. Rates and prices change; come back to this once a year.
        </Txt>
        <Button title="Read: how much is enough?" variant="secondary" size="sm" icon="book-outline" onPress={() => router.push(lessonHref('how-much-is-enough'))} />
      </Card>
    </Screen>
  );
}

/** A label with an amount on the right. */
function Line({ label, value, tone }: { label: string; value: Paise; tone?: 'warn' }) {
  return (
    <Row style={{ justifyContent: 'space-between' }} gap={1}>
      <Txt variant="small" tone="muted" style={{ flex: 1 }}>
        {label}
      </Txt>
      <Money value={value} variant="small" tone={tone} decimals="never" compact />
    </Row>
  );
}
