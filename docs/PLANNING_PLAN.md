# Planning ahead: retirement, goals and money literacy

Status: **built** (§8). Brief: "retirement amount needed for age, financial goals, financial literacy, etc."

The app records the past well. It had nothing about the future: no answer to "how much do we need?",
no way to say what the savings are *for*, and no place that explains the numbers it already shows.
This adds three things, in the app's existing language (flat lists, no new tab, offline, paise-exact):

| | Answers | Where |
|---|---|---|
| **Retirement planner** | What corpus do I need at 55 / 60 / 65? Am I on track? What if returns disappoint? | Household → Goals → Retirement |
| **Goals** | What am I saving for, by when, and how much a month does it take? | Household → Goals |
| **Learn + safety-net check** | What do these numbers mean, and where do *I* stand? | Household → Learn, and the Goals screen |

## 1. Where I disagree with the brief

1. **A single "retirement amount" is false precision.** It depends on three guesses (inflation, returns,
   how long you live) and every one of them is wrong by some amount. The planner always shows a
   range (returns 2 points lower / as you set them / 1 point higher), and the answer *by retirement age*,
   which is what the brief literally asks for: a table of corpus needed at 45, 50, 55, 58, 60, 62, 65, 70.
2. **Don't show the corpus only in future rupees.** "₹9.4 Cr" in 26 years sounds enormous and invites
   either panic or dismissal. The same figure in today's rupees (₹2 Cr) is what people can judge. Both
   are shown, and the inflation lesson explains why they differ.
3. **No "25× expenses / 4% rule".** It comes from US retirements of ~30 years at ~3% inflation. An Indian
   retiring at 55–60 can need money for 30–35 years at 6% inflation, where a first-year withdrawal
   nearer 3–3.5% is the safer rule of thumb. The planner doesn't use a rule: it computes the money needed
   month by month (spending rising with inflation, the corpus earning its return) and *shows* the
   first-year withdrawal rate it implies, so the rule of thumb can be checked, not trusted.
4. **Default to planning until 90, not 85.** Running out is worse than leaving something behind, and a
   couple has to plan to the longer-lived partner. The user can change it.
5. **Don't prefill retirement spending from tracked spending as-is.** Tracked spending includes EMIs,
   which will have ended, so a straight average overstates need. The prefill is spending *without loan
   EMIs*, offered at 100% and 80%, and always editable. Emergency-fund sizing is the opposite: EMIs must
   still be paid in an emergency, so that one *includes* them.
6. **No computed net worth, no bank balances.** `REDESIGN_SPEC.md` §9 already argued this: balances built
   from manual and captured entries drift, and a wrong balance poisons every other number. "What I
   have" for a goal is therefore (a) investments the user recorded and (b) one typed "saved so far"
   figure. Nothing is inferred from transactions.
7. **Financial literacy is not a quiz.** Quizzes and badges have weak evidence of changing behaviour,
   and a course library is mostly content that goes stale. What works is short lessons at the moment
   the user's own number is in front of them. So: ~15 one-minute lessons, evergreen only (no tax slabs,
   no interest rates that the government revises), each with a **"Where you stand"** line computed from
   the user's data, plus a short glossary. Educational, never a product recommendation.
8. **Not a new tab.** The tab bar is settled (`REDESIGN_SPEC.md` §1) and "Plan" already means dues and
   budgets. These live in the hub under *Money*, which is where investments and tax already are. The
   Insights tab is untouched.
9. **A holding can be split across goals, but one goal always wins on save.** Real portfolios split one
   fund across goals, so it is whole percents per holding (`goalShares`). The first version made a
   holding belong to one goal whole, because percentages are more UI and more room for two phones to
   disagree. The disagreement is handled like this: the split lives on the holding's own row (so two phones
   editing it are caught as an ordinary sync conflict), and if two phones together give out more than 100%
   the shares are scaled down to fit when read, never counted twice. In the form, asking for more of a
   holding than is free takes the difference from the other goals in proportion, and the row says so.
10. **No guarantees, ever.** Every projection is labelled an estimate under the user's assumptions. The
    defaults are conservative and visible, not buried.

## 2. Retirement planner

Inputs (all editable, all saved on one row):

- Age now, retire at, plan to (default 90).
- Monthly spending needed in retirement, **today's rupees**. Prefill: average of the last up-to-3
  complete months of spending, without loan EMIs, at 100% / 80%.
- Inflation (default 6%), return before retiring (default 9%), after (default 7%).
- Pension or rent you will receive, today's rupees (assumed to keep pace with inflation: a fixed pension
  doesn't, so it is optional and the caption says so).
- Saved already: investments linked to retirement + a typed figure (EPF, anything not recorded).
- Monthly saving now (optional), and yearly increase of it (default 0%).

Outputs:

- **Corpus needed at retirement**, future and today's rupees, and the first-year withdrawal rate.
- **Where you are:** what the savings grow to, the gap, and the monthly saving that closes it.
- **If you keep saving what you plan:** on track, or "the money lasts until age 81".
- **By retirement age** table, and the **three return scenarios**.

## 3. The math

All in paise as floats inside a projection, rounded once at the end. Money is stored as integers; a
projection is an estimate, and rounding at every month would add error, not remove it.

- Monthly rate from an annual one: `j = (1 + r)^(1/12) − 1` (compounded yearly, as Indian products quote).
- Growth of savings, month by month: `balance = balance × (1 + j) + saving`, the saving rising by the
  yearly increase every 12 months. Contribution at month end.
- Required monthly saving: the balance is *linear* in the first month's saving, so
  `(target − start × (1 + j)^n) ÷ (growth of ₹1 a month)`. Exact, no iteration.
- Corpus at retirement, with spending `E` in the first month and `n` retirement months, withdrawing at
  the start of each month, spending rising at inflation `i`, corpus earning `r`:
  `Σ E × ((1 + i)/(1 + r))^(k/12)` for k = 0 … n−1. A geometric series; when `i = r` it is `E × n`.
- Runs out at: simulate the drawdown month by month from the projected corpus.
- Goals: `future target = today's target × (1 + inflation)^years`; same saving maths; the default return
  follows the horizon (under 3 years 6%, 3–7 years 7.5%, 7+ years 9%) because money needed soon
  shouldn't depend on equity. The user can overwrite it.

## 4. Data model

One new synced table and one new column. Same conventions as the rest (paise, `YYYY-MM-DD`, scope).

```
goals
  kind          TEXT NOT NULL    -- retirement | emergency | education | home | vehicle | wedding | travel | custom
  name          TEXT NOT NULL
  memberId      TEXT             -- whose; null = the household's
  targetAmount  INTEGER          -- today's rupees (not retirement: computed)
  targetDate    TEXT             -- null = no deadline (emergency fund)
  inflationPa   REAL
  returnPa      REAL
  stepUpPa      REAL
  savedSoFar    INTEGER NOT NULL DEFAULT 0   -- typed, for money not recorded as an investment
  monthlySaving INTEGER          -- what the user plans to put aside; optional
  closed        INTEGER NOT NULL DEFAULT 0
  note          TEXT
  -- retirement only
  birthYear     INTEGER          -- stored as a year so "age" doesn't go stale; asked as an age
  retireAge     INTEGER
  planToAge     INTEGER
  monthlyNeed   INTEGER          -- today's rupees
  returnPostPa  REAL
  pensionMonthly INTEGER         -- today's rupees

  remindDay     INTEGER          -- 1-31: remind me on this day each month; null = off

holdings.goalShares TEXT         -- JSON {"<goalId>": percent}, whole percents adding to at most 100
holdings.goalId     TEXT         -- the goal that has all of it, kept for phones from before shares
```

Why the split is on the holding and not a list on the goal: a holding's shares are one record, so two
phones editing it are caught as a conflict by the same exact mechanism as any other edit, and editing a
goal's investments doesn't rewrite the goal row. How a holding reads: `goalShares` if it has one, else the
whole holding in `goalId` (rows from before shares need no migration), else nothing. `goalId` is written
alongside only when one goal has all of it. Why retirement is a goal row and not its own table: it *is* a
goal (target date, savings, projection) with extra inputs; one table is one sync path, one set of tests.
Retirement columns are nullable like the bond columns on `holdings`.

Migrations v17 (goals, `goalId`) and v18 (`goalShares`, `remindDay`), both append-only. Phones on older
versions keep `goals` rows and the new columns safely (`domain/sync/forward.ts`) and send them back after
their own edits. The old cloud-sync test used `goals` as its example of a table from the future; it now
uses another name.

## 5. Safety-net check (Goals screen)

Three rows, same `HealthMetric` shape and statuses as "Am I in good shape?":

- **Emergency fund:** months of spending (EMIs included) covered by the emergency goal. ≥6 good, ≥3 watch.
- **Life cover:** recorded life and term cover as a multiple of yearly income. ≥10× good, ≥5× watch.
- **Health cover:** an active health policy, and whether it covers every household member recorded.

Each says what it is based on and what it can't see. None is advice.

## 6. Learn

`domain/lessons.ts`: static, bundled, offline. 15 lessons in six groups (Basics, Protect, Debt, Grow,
Retire, Stay safe) and a glossary. Each lesson: a one-line hook, a few short points, one thing to try
(opening the right screen), and the optional **Where you stand** line. Numbers quoted in lessons are
computed by the same functions the planner uses, and a test checks the wording against them, so a lesson
can't quietly disagree with the app.

## 7. Reminders and the assistant

**Reminders** are opt-in, one goal at a time (`remindDay`); a goal that didn't ask is never mentioned.
Each month on the chosen day at 9 am: "Put aside ₹X for <goal>" (the planned saving, else what it needs),
"Top up <fund>" for a goal with no date, "Check on <goal>" once the date has passed. A goal that needs
nothing (funded, reached, or a retirement plan that is on track with nothing planned) gets none, because
a reminder to do nothing is noise. A dated goal that is short also gets a heads-up 3 months and 1 month
before its date. A retirement reminder says so when the plan is over a year old.
They go through the same cancel-and-rebuild as the dues (`services/notifications.ts`), on their own
Android channel so they can be muted separately from payment alerts, without Pay now / Mark paid
buttons, and carrying only where to go.

**Assistant tools:** `retirement` (with `retire_age` for "what if I retire at 55?", worked out in code),
`goals` and `safety_net` (`domain/assistant/planningTools.ts`). Same rules as the other tools: read-only,
every figure pre-formatted, a grounding check on the reply. A what-if age that isn't a number is ignored
rather than guessed.

## 8. Deliberately not built

- **Monte-Carlo / market-crash simulation.** Honest, but it needs return distributions we'd have to
  invent. The three scenarios and the lesson on volatility say the same thing more plainly.
- **Medical-inflation as a separate line.** Real (it runs well above general inflation) but it would add
  a fourth guess to a model already resting on three. The retirement note and the health lesson say so,
  and spending needed is editable.
- **Tax on withdrawals.** Depends on the instrument and changes; the Tax screen owns tax.
- **Quizzes, streaks, badges.** See §1.7.
- **Reminders on by default**, or app-wide ones about goals. Each goal opts in.

## 9. Build status

Built on branch `ccr-b70173ac-1axxgr`.

| Piece | Where |
|---|---|
| Savings maths, parsing | `domain/planning.ts` |
| Retirement planner | `domain/retirement.ts`, `app/retirement.tsx` |
| Goals, kinds, status | `domain/goals.ts`, `data/goals.ts`, `ui/forms/GoalForm.tsx`, `app/goals/*` |
| Safety-net check | `domain/checkup.ts`, shown on `app/goals/index.tsx` |
| Lessons and glossary | `domain/lessons.ts`, `app/learn/*`, `ui/hooks/useLearnContext.ts` |
| Splitting a holding | `domain/goals.ts` (`sharesOf`, `applyShare`), `data/goals.ts`, `ui/components/HoldingLinks.tsx`, `ui/hooks/useShares.ts` |
| Reminders | `domain/goalReminders.ts`, `services/notifications.ts` |
| Assistant tools | `domain/assistant/planningTools.ts`, `services/assistant.ts` |
| Tables, columns, migrations v17 and v18 | `domain/types.ts`, `db/schema.ts`, `db/store.ts` |

**How it was checked.** Typecheck and lint are clean. The maths is tested against hand-worked values and
brute-force sums (not by calling the formula under test). The migrations were run on a real SQLite engine
as a fresh install and as an upgrade of a database that already held a holding. Throwaway render tests
drove each screen with realistic data (typing, tapping chips and switches, saving) and compared the
figures on screen with an independent hand estimate. The rules that are easy to get quietly wrong
(shares shrinking to fit, no reminder for a goal that needs nothing, ignoring a junk what-if age) were
checked by breaking the code on purpose and confirming a test fails.

**Not checked:** how the screens look and feel on a phone (layout, keyboard, scrolling); real SQLite writes
through `expo-sqlite`; sync of the new table and the new columns between two phones; **that a goal
reminder is actually delivered by Android at 9 am** (only the schedule that is handed to
`expo-notifications` is tested); and **the assistant with the real model**: the tools are tested, but
whether Gemma picks the `retirement` tool for "how much do I need to retire?" and phrases the answer well
needs trying on a phone. Do these on a device before release.

**Changed outside the new code, on purpose:**

- `domain/health.ts`: the "which months to average" logic is now an exported helper (`trackedMonths`) so
  the new checks and "Am I in good shape?" can't drift apart. Behaviour is unchanged (its tests pass).
- `services/__tests__/cloudSync.test.ts`: used `goals` as its example of a table from a newer app; that
  name is now real, so it uses `collectibles`.
- Test fixtures for holdings gained `goalId: null` and `goalShares: null`.
- The assistant's "I can only answer from…" fallback and its suggested questions now mention goals and retirement.

**Known limits.**

- A goal deleted and then restored (Undo, within seconds) can find its share of a holding gone if another
  goal was saved in between: shares of deleted goals are let go when a holding's split is next written.
- Reminders are rebuilt from current data whenever it changes (like the dues), so a goal edited on another
  phone reschedules here after it syncs, not before.
- A holding with no price set counts at what was paid, so unpriced PPF/EPF/NPS understate (interest not
  included). The screens say so; keep the price or balance current for a truer figure.
- The first-year spending prefill is only as good as the entries: a month with missing entries lowers it.
- `monthlyNeed` and pension are in today's rupees and fixed at save time; they don't follow inflation until
  the user edits them (which is how a plan in today's money is meant to work, but is worth knowing).
