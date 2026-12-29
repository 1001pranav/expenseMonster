# Groups, friends and shared spending: plan

Status: **phases 0 and 1 built** (§7, §7a, §7b); phases 2–3 planned. Decisions taken 2026-12-19/20 (§8). Brief: "if we go on a trip, group all its expenses together; and think
wider, like spending between friends that needs keeping a record of."

What the app has today, and what is missing:

| Has | Missing |
|---|---|
| Splitting an expense **equally** among **household members** (`splitWith`, `domain/settle.ts`), with who-owes-whom and Settle up | Friends: anyone who isn't in the household |
| "Money I lent / borrowed" one-time dues with a free-text person (`OneOff.person`), with reminders | A running balance per person: three dues to Rahul are three unrelated rows |
| Category splits on one entry (`splits`) | Unequal splits (exact amounts, shares) |
| Activity filters by period, category, kind | Any way to say "these entries belong together": a trip, a wedding, a renovation, a hospital stay |

This adds two building blocks, and most of the wider ideas come out of combining them:

| Block | Is | Examples |
|---|---|---|
| **Group** | A label on entries, optionally with dates, a budget and the usual people | Goa trip · Diwali 2026 · House move · Dad's surgery · Flat 4B (no end date) |
| **Person + split** | Someone outside the household, and an entry's cost divided between people | Rahul paid for dinner · I paid the cab for four · Office owes me for travel |

## 1. Where I disagree with the brief

1. **"Trip" is the wrong unit, and Splitwise's "group" is the wrong model.** Splitwise ties a group to
   its people: a group *is* a set of friends with a ledger. But a family trip has no friends in it, a
   renovation has no people at all, and flatmates have no end date. Here the two are separate: a
   **group** says what entries belong together; a **split** on an entry says who it was for. A group
   can remember its usual people so splits are prefilled, but it never needs them.

2. **Splitting must change what counts as *your* spending, and today's model can't.** Pay ₹3,000 for a
   dinner for three and today the app records ₹3,000 of Food. Your budget, Insights and monthly totals
   all say you spent ₹3,000 on food. You spent ₹1,000; the other ₹2,000 is money owed back. Within
   the household this didn't matter (family money is household money, so the full amount *is* the
   household's spending). With friends it is plain wrong, and every screen inherits the error.

3. **But the entry's amount must stay what actually moved.** The bank SMS says ₹3,000, the card
   statement says ₹3,000, and duplicate detection (`domain/dedupe.ts`) and the card ledger
   (`domain/creditCard.ts`) match on it. So `amount` is never rewritten to your share. The split is
   stored next to it, and spending totals read **the household's share** through one function
   (`costOf`, §4). This is the most invasive part of the plan: about 15 places in the code add up
   expense amounts today, and every one must go through `costOf`. It ships first, alone, with no
   visible change (§7 phase 0).

4. **Friends are not household members.** It is tempting to add friends to `members` with a flag.
   No: members' spending *is* household spending, members are offered in "Whose" and "Paid by"
   everywhere, and an older phone receiving a friend as a member would show them in all of those. A
   separate `people` table degrades safely on older phones (§6) and keeps the household meaning of
   `members` intact.

5. **No friend accounts, no server, no "invite Rahul".** The app has no server: sync is the
   household's own end-to-end encrypted channel. Friends will not install it for one trip. So each
   side keeps its own record, and the app makes sharing easy: a **summary as text** (who paid what,
   who owes whom, with a UPI pay link for the amount) through the share sheet, to WhatsApp or
   anywhere. The cost: a friend can't confirm or correct an entry. That is fine for a personal record.

6. **Only our side of the debts is ours.** If Rahul paid for Amit, that is between them. The ledger
   tracks household ↔ each person. The group screen can still show a full "settle up" for everyone in
   the group (useful for the shared summary), computed from the entries we recorded, and labelled as
   such.

7. **A friend repaying you is not income, and today it probably becomes income.** An incoming UPI
   credit is captured as income (`domain/captures.ts`), so when Rahul sends back ₹2,000 for dinner, the
   month's income goes up by ₹2,000. With people, a credit from a person's UPI ID is offered as
   "Rahul paid you back?" against their open balance, a transfer, not income. The same lookup already
   exists for household members (`memberForVpa`). This is worth more than it looks.

8. **Group spending counts as it is spent, budgets included** (decision 1, §8). The household's
   share of each entry counts in the month and in its category budget the day it's saved, like any
   other entry; the group's own budget shows the same spending gathered in one place. **Settle
   group** clears balances: each one repaid, or "won't collect", which becomes your spending on the
   day it's written off. That is the only part of the figure settling changes.

9. **No free-form tags.** Tags look flexible and become a mess (`#goa`, `#Goa`, `#goa2026`). A group
   has a name, dates, and an end. An entry belongs to **at most one group**: a work trip inside a
   holiday is rare enough to file under one of them.

10. **No multi-currency in the first version.** Every total in the app is rupees in paise, and
    currencies would touch all of them. Card spends abroad already arrive in rupees, markup included.
    Foreign cash is entered at the rupee cost of buying it, with the foreign amount in the note
    (§8, decision 3).

## 2. What it lets you do (the wider list)

Ranked by value for what it costs, with the building blocks each one needs:

| Use | How | Needs | Verdict |
|---|---|---|---|
| **Trip / event total**: what did Goa cost, by category, by day, against its budget | Group with dates | Group | Phase 1 |
| **Active group**: while a trip is on, every new entry and SMS capture is put in it (one tap to take it out) | Group dates, or switched on | Group | Phase 1 |
| **Big one-off projects**: renovation, wedding, house move, hospital stay (handy for insurance claims and 80D) | Group, no people | Group | Phase 1 |
| **Settle group**: clear every balance, repaid or written off (§1.8) | Group settle | Group + split | Phase 2 |
| **Spending without the trips**: Insights' month comparisons with groups left out | Group | Group | Phase 1 |
| **Friend splits**: equal, exact amounts, or shares (2 shares for a couple) | Split on the entry | Person + split | Phase 2 |
| **A friend paid for me**: my share is my spending, no money left my accounts, I owe them | Paid by a person | Person + split | Phase 2 |
| **Balance per friend**, across groups and one-time dues, with "Remind on WhatsApp" carrying a UPI link | Person page | Person + split | Phase 2 |
| **Friend repayments recognised from UPI**, not counted as income (§1.7) | Person's UPI ID | Person | Phase 2 |
| **Shareable group summary** for friends without the app | Share sheet text | Group + split | Phase 2 |
| **Reimbursements**: office travel, a medical claim. The money is owed back by "Office" or "Insurer", so it is not my spending, and stays open until paid | A person with 100% of the share | Person + split | Phase 3 |
| **Flatmates**: rent, electricity, wifi split every month | A group with no end date and default people; splits prefilled on its bills | Group + split | Phase 3 |
| **One-time dues linked to a person**: "Money I lent" shows on their page and in their balance | `OneOff.personId` | Person | Phase 3 |
| **Gift ledger** (shagun, gifts at functions): who gave what at our wedding, so it can be returned in kind | Gifts filed with a person and a group (the occasion) | Group + person | Later: falls out almost free |
| **Itemised split** from a scanned bill (who had what) | OCR line items | Split | Later |
| **Multi-currency** | Everywhere | All | Not planned (§1.10) |

The point of the two-block design is the bottom half of the table: reimbursements, flatmates and the
gift ledger need almost nothing new once groups and people exist.

## 3. The money rules

The whole feature rests on these. Each becomes a test in `domain/__tests__/`.

| What happened | Entry | Money moved (`amount`) | Household's spending (`costOf`) | Balance |
|---|---|---|---|---|
| I paid ₹3,000 dinner for me, Rahul, Amit | expense, split 1,000 each | ₹3,000 from my account | ₹1,000 | Rahul owes ₹1,000, Amit owes ₹1,000 |
| Rahul paid ₹3,000 for the same three | expense, paid by Rahul, no account | none | ₹1,000 | I owe Rahul ₹1,000 |
| Rahul pays me back ₹1,000 | transfer from Rahul | ₹1,000 into my account | none (not income) | Rahul owes ₹0 |
| I and my wife (both household) + 2 friends, ₹4,000, I paid | expense, split 1,000 × 4 | ₹4,000 | ₹2,000 (both household shares) | each friend owes ₹1,000 |
| Hotel ₹8,000 for the office trip, claimed back | expense, 100% Office's share | ₹8,000 | ₹0 | Office owes ₹8,000 |
| Office pays ₹8,000 | transfer from Office | ₹8,000 in | none | settled |
| Split entry with category splits (₹2,000 food + ₹1,000 drinks, my share ⅓) | both | ₹3,000 | ₹667 food + ₹333 drinks, scaled, paise exact | — |

Rules:

- `costOf(t)` = the sum of the split parts that belong to **household members** (self included);
  with no split, the whole amount, exactly as today. Rounding: the split's parts are exact paise and
  add up to `amount` (`splitEvenly` already does this for equal splits).
- **Card and account figures always use `amount`.** The statement was ₹3,000.
- **Settlements with people are transfers**, never income or spending, like settlements between
  family today.
- **Household equal splits (today's `splitWith`) are unchanged.** Their `costOf` is the full amount,
  because every part belongs to the household.

## 4. Data model

```
people              -- new table: someone outside the household. Private by default (scope
                    -- 'personal': stays on this phone and its backups); "Share with family" syncs it
  name              TEXT
  phone             TEXT null
  upiId             TEXT null   -- to recognise their payments (§1.7) and for UPI links
  color             TEXT
  note              TEXT null
  archived          INTEGER     -- 0 | 1: hidden from pickers, kept for history

groups              -- new synced table
  name              TEXT        -- "Goa trip"
  icon              TEXT
  startDate         TEXT null   -- YMD; null = no dates
  endDate           TEXT null   -- YMD; null = ongoing (flatmates)
  budget            INTEGER null  -- paise, for the household's share
  people            TEXT null   -- JSON [id]: who's in it. NULL = the whole household. Phase 1: members,
                                -- deciding whose phones collect; phase 2 adds friends, to prefill splits
  collect           INTEGER     -- 1 | 0, default 1: a group with dates puts new entries in it by itself
                                -- (on the phones of the members in it). Off: picked by hand only
  settledAt         TEXT null   -- YMD it was settled or finished: listed under "Past", no longer
                                -- offered, never auto-assigned. Has no effect on budgets (§1.8)
  note              TEXT null

transactions        -- new columns
  groupId           TEXT null
  shares            TEXT null   -- JSON {mode: 'equal'|'exact'|'shares', parts: [{who, kind, amount, weight?}]}
                                -- who = member or person id, kind 'member' | 'person'; parts are paise
                                -- and add up to amount. Not `split`: `splits` (by category) exists
  paidBy            TEXT null   -- person id when someone outside paid (then no account, no card)
                                -- method 'none': no money left our accounts (a friend paid, or a
                                -- balance written off at settle: linkType 'person', flag 'write-off')

oneoffs             -- new column (phase 3)
  personId          TEXT null   -- the person, once picked; `person` text stays for older entries
```

Why each choice:

- **`shares` as JSON on the entry**, like `splits` already is: one entry is one row, it syncs as a
  unit, and two phones editing the same split meet as an ordinary sync conflict.
- **Each part says whether it is a member's or a person's** (`kind`), so `costOf` needs nothing but
  the entry: no list of members threaded through every total, and a private person (decision 2)
  that another phone has never seen still counts as "not the household's".
- **`mode` and `weight` are kept** so the form reopens as it was entered ("2 shares"), but the
  maths only ever reads `amount`.
- **`splitWith` keeps being written** when every part is a household member and the split is equal,
  so an older phone still sees the family split. When present, `shares` is the truth.
- **`paidBy` is separate from `memberId`.** `memberId` means "the family member who paid"; reusing it
  for a friend would make older phones count a friend as family.
- **Settlements with people** are `type: 'transfer'`, `linkType: 'person'`, `linkId: <person id>`,
  flagged `received` when the money came in. A new `linkType` value needs nothing on older phones:
  they treat it as a plain transfer, which is correct.
- **When a friend paid**, the entry has no `accountId` and no `cardId`. Its `method` needs a value
  that is not `card` (the card ledger reads `method`): a new `'none'` value ("no money left our
  accounts"), shown as "Paid by Rahul". A balance written off at settle uses it too: an expense with
  no account, linked to the person, shown as "Not collected from Rahul".
- **Private people on shared entries** (decision 2). An entry shared with the family but split with a
  private person syncs as usual. Family phones show that part as "a friend", without a name. `costOf`
  is still right everywhere, because a part that isn't a household member's is never the household's
  share. The person's balance, reminders and repayment recognition exist only on the phone that has
  them. The cost of this choice: if two of you travel with Rahul, each phone has its own Rahul, and
  their balances don't add up into one.

New domain functions (pure, tested):

| Function | In | Does |
|---|---|---|
| `costOf(t, householdIds)` | `domain/transactions.ts` | The household's share of an entry (§3) |
| `expenseParts(t, householdIds)` | `domain/transactions.ts` | Category splits scaled by the share: the one thing budgets, Insights and spend views add up |
| `personBalances(txns, oneoffs)` | `domain/people.ts` | What each person owes us (positive) or we owe them |
| `groupSummary(group, txns)` | `domain/groups.ts` | Total, household share, by category, by day, by payer, budget used |
| `groupSettleUp(group, txns)` | `domain/groups.ts` | Everyone in the group, using `simplifyDebts` (exists) |
| `activeGroup(groups, date)` | `domain/groups.ts` | The group a new entry on `date` goes into, if any |
| `personForVpa(vpa, people)` | `domain/people.ts` | Like `memberForVpa`, for recognising repayments |

## 5. UX

**Entry form (`TxnForm`).** Two additions, both collapsed until used:

- **Group** chip under the date. The active group is preselected with a visible ✕ and a line saying
  why ("In Goa trip because it's during the trip"). Changing the date out of the trip removes it,
  **only if it was put there automatically**; a trip picked by hand stays, since flights and hotels
  are booked weeks before (built this way; see §7b).
- **Split** row, replacing today's family-only "Split with": *Paid by* (You · family · people), *For*
  (chips: the group's people first, then family, then "+ Person"), mode *Equally · Amounts · Shares*.
  One line underneath shows the result: "Your share ₹1,000 · Rahul owes you ₹1,000 · Amit owes you
  ₹1,000". Amounts that don't add up are shown with how much is left to assign, never saved silently.

**Quick Add.** Only the group chip (preselected when active). No split UI: Quick Add must stay one
screen. A split is added by opening the entry.

**Name** (decision 4): the section is **Groups & travel** (the Money tab, and the screen title). There
is one form for both: name, icon (the plane among them), dates (optional, "Add dates" / "Remove
dates"), **Collect entries on these dates** (only with dates), **Who's in it?** (household members,
only while collecting and with more than one member), budget, note, Keep private. "Add a trip" opens
it with the plane, dates and collecting on; "Add a group" with no dates. A trip is just a group with
dates. On an entry the chip shows the group's own name ("✈ Goa trip").

**Group screen** (from Groups & travel, and from any entry's group chip):

- Household share against budget, total spent, days
- By category, by day (the existing bar chart component)
- Who paid what, who owes whom, **Settle up** (UPI link per person, or record cash)
- **Share summary**: plain text, for WhatsApp
- **Settle group** (or **Finish** with no people): each open balance is repaid or "won't collect"
  (§1.8). Settled groups are listed under "Past"

**People** (Hub, next to Members): each person with their balance. The person page lists their splits,
repayments and linked dues, and has **Remind on WhatsApp**: a prefilled message with a UPI link
(`upi://pay?pa=<your UPI ID>&am=<amount>`, from your member page), and **Record repayment**.

**Captures.** A UPI credit from a person's UPI ID becomes a draft "Rahul paid you back ₹1,000", a
transfer against their balance. A debit during an active group is put in the group.

**Activity** gets a group filter. **Insights** gets "Without groups" for month comparisons. **Assistant** gets a tool: "How much did the Goa
trip cost?", "Who owes me money?".

## 6. Sync and compatibility

The forward-compatibility layer (`domain/sync/forward.ts`, `docs/INVESTMENTS_PLAN.md` §5) already
covers what this needs:

- **New tables `people` and `groups`**: an older phone holds their records in `held_records` and asks
  to update; nothing is lost.
- **New columns `groupId`, `shares`, `paidBy`**: kept in `extra` on an older phone, and sent out again
  when it edits the entry.
- **New values `linkType: 'person'`, `method: 'none'`**: stored as text. An older phone sees
  a plain transfer (right) and an expense with an unknown method (no card, no account: harmless).

**What an older phone gets wrong, until updated:** it doesn't know `shares`, so it counts a friend-split
entry at its full amount. Its totals are too high, by exactly the friends' shares. This can't be fixed
from the new side without lying in `amount`. It is acceptable because the Sync screen already asks
for the update as soon as records of an unknown table arrive. Each new table and column gets a
backup, file-sync and cloud round-trip test, as investments did.

## 7. Phases

| Phase | Ships | Size | Visible change |
|---|---|---|---|
| **0. `costOf` everywhere** (**built**) | `parseShares`, `costOf` and `expenseParts` (`domain/transactions.ts`); every spending sum moved onto them: month, range and day totals, daily spend, budgets and category spend, Home's graphs, the widget, Insights' heat map, Activity's day headers, the assistant. `Transaction.shares` is an optional field with no column yet. `domain/__tests__/shares.test.ts` checks one shared entry against all of them. | M | None: no entry has shares yet. This is the point: the risky refactor lands alone. |
| **1. Groups & travel** (**built**) | `groups` table, `groupId`, group chip in the forms, active trip, group screen with budget and breakdowns, Finish, "Without groups" in Insights, Activity filter, assistant tool | M | Trips and projects |
| **2. People and splits** | `people` table (private by default), `shares` column, `paidBy`, the Split row, person balances, repayment transfers, write-offs, repayments recognised from UPI, Settle up and Share summary on groups, People screen | L | Friends |
| **3. Built on top** | Reimbursements (a person like "Office" with the whole share), flatmates (splits prefilled on a group's bills), `OneOff.personId` with a "link to a person" action on old dues | M | Claims, flatmates |
| **Later** | Gift ledger view, itemised split from a scanned bill | S each | |

Phase 0 is only worth doing if phase 2 is wanted. If friends are dropped, phase 1 needs none of it:
groups only label entries.

## 7a. Phase 0 notes

- **Figures of money that moved keep `amount`:** what went on cards (`cardSpend`, the card ledger),
  account balances, duplicate checks, captures, bill, loan, policy and due payments, settlements
  between family, the tax screen. Only *spending* reads `costOf`.
- **Activity's day header ("₹X out")** now counts spending, not money out, while each row still
  shows the amount paid. Today they're equal. Once shares exist, a day with a shared dinner shows
  ₹3,000 on the row and ₹1,000 in the header: phase 2 must show "your share ₹1,000" on such rows.
- **A card refund on a shared entry** comes off spending in full (refunds are income on a card and
  have no shares). Rare; phase 2 decides whether a refund inherits the original entry's shares.
- **Not reachable by the tests:** Insights' heat map and Activity's day header are in screen files.
  Both are a one-line `costOf` each.

## 7b. Phase 1 notes

- **Where it lives:** a Groups & travel section on the Money tab (trips on now and coming up, "See
  all" for `/groups`; moved from Hub, which is settings), "A trip or group" in the add sheet,
  and a banner on Home while a trip is on ("Goa trip · day 3 of 5 · ₹12,400 spent · what you log now
  goes in it"). The banner is the answer to risk "Wrong group auto-assigned" (§10): nothing goes into
  a trip without it showing somewhere.
- **Taking an entry out of a trip:** open it, tap the trip chip (it shows ✕), Save; a capture: the
  same before Approve. In Quick Add, tap "Goa trip ✕" before saving. The entry still counts in its
  month and category budget either way; only the trip's page stops counting it.
- **Automatic vs by hand** (`GroupPick` in `domain/groups.ts`): a new entry starts in the trip that's
  on and *follows the date* until the chip is touched. Picked or removed by hand, it stays whatever
  the date. Editing an existing entry never re-assigns it; an untouched entry keeps its `groupId`
  even when that group is deleted, so undoing the delete brings the entry back into it.
- **What joins a trip by itself** (`canJoinTrip`): spending and card refunds. Never bill, loan, card
  or investment payments, nor money in to the bank: rent paid while away isn't the trip. The same
  rule decides automatic entries, SMS and screenshot captures, and "Add N entries from these dates"
  for a trip added afterwards. By hand anything can go in a group.
- **Captures** dated during an open trip are put in it when they land in Review (`addCapture`), by
  the day of the payment, not the day the SMS was read. Approving keeps it; the chip shows on the
  capture.
- **Quick Add** shows one chip only while a trip is on (on: "Goa trip ✕"; off: "Not in Goa trip +").
  "More details" carries the choice to the full form (automatic, taken out, or picked).
- **Insights' "Leave out trips and groups"** removes them from the spending views (month on month,
  categories, the heat map). "What you kept" each month still counts everything: leaving a trip out
  of the comparison isn't saving.
- **Finished** (`settledAt`) only moves a group to the Finished list and stops it being offered or
  assigned. It never changes how its entries count (decision 1).
- **Deferred to phase 2:** friends in `people` (to prefill splits), settle up and Share summary on
  the group screen.
- **Tests:** `domain/__tests__/groups.test.ts` (68), `data/__tests__/groups.test.ts`,
  `services/__tests__/captureTrip.test.ts` (captures through the real SMS parser), the assistant's
  `groups` tool and the Activity filter. The screens were also mounted once with React Native Testing
  Library (list, detail, form, entry chip, Quick Add saving into a trip, Insights toggle, Home
  banner, Activity filter); that harness isn't in the repo, since the suite runs on the node preset.

## 7c. Phase 1b notes: one form, who's in it, collecting

- **Why:** a trip and a group were one table but two forms, and "has dates" meant "collects". A
  renovation with dates would swallow months of groceries; a work trip of Dad's would take the
  family's spending at home. Migration v21 adds `people` and `collect` (§4). Existing groups get
  NULL and 1, so nothing changes for them.
- **Who collects** (`collectsFor`): dates, `collect` on, and this phone's member in `people` (NULL =
  everyone). A phone not set up as a member yet goes by dates and the switch alone. The same rule
  drives the Home banner, Quick Add's chip, the full form's automatic pick, captures in Review, and
  "Add N entries from these dates", which offers only entries by members in it (entries with no
  member are offered). Picking by hand still offers every open group, the trip on that day first
  (`tripOn`), whether or not it collects for this phone.
- **Defaults** (the open questions, decided this way unless changed): a phone whose member isn't in
  the trip shows no Home banner and no Quick Add chip; "Who's in it?" lists every household member,
  with the app or not; with one member there are no chips, only the switch. "Add a group" and
  adding dates to a group that had none start with collecting off.
- **The form's line under the switch** (`collectLine`) says whose phones collect and whose don't
  ("New entries on your and Dad's phones during 18–22 Dec go in by themselves. Priya isn't in it, so
  Priya's phone doesn't."). The group page shows the same line while it can still collect.
- **Taking entries out:** on the group page, swipe an entry for **Take out** (not red: the entry
  stays), or **Select** to pick several and "Take N entries out". In Activity, **Select** (the
  check-circle button) picks entries, and **Add to group** puts them in an open group or takes them
  out of theirs. Undo puts each entry back where it was, another group included (`moveEntries`).
- **Older app versions** ignore `people` and `collect` (kept in `extra`) and collect by dates, as
  they did. A family on mixed versions can see an old phone put entries in a trip the new phones
  wouldn't. That stops once every phone is updated; nothing is lost either way.
- **Tests:** v21 in `db/__tests__/schema.test.ts`; `people`/`collect` round-trip in
  `services/__tests__/cloudSync.test.ts`; `peopleOf`, `peopleValue`, `collectsFor`, `tripOn`,
  `collectLine` and the member-aware picks in `domain/__tests__/groups.test.ts`; `moveEntries` in
  `data/__tests__/groups.test.ts`. The form, group page, Activity Select, and Home and Quick Add on
  a phone in and not in the trip were mounted in the off-repo harness (34 checks).

## 8. Decisions

| # | Question | Answer |
|---|---|---|
| 1 | Group spending in monthly category budgets? | **Counted as spent**, the household's share, like any entry; settling only clears balances, and a balance written off counts the day it's written off (§1.8) |
| 2 | People shared with the household by default? | **No: private by default**, "Share with family" per person (§4) |
| 3 | Multi-currency? | **Skipped** (§1.10) |
| 4 | Name? | **Groups & travel** (§5) |

Decision 1 was first "count once settled". It changed because budgets would have lagged by weeks
(a December trip settled in January never warns in December), the share is known when each entry is
saved, and it needed special rules for groups with no people or no end, with a group never settled
silently never counting.

## 9. Deliberately not built

- **Friend accounts, invites, server-side shared ledgers** (§1.5)
- **Free-form tags** (§1.9)
- **Location-based auto-grouping**: a location permission and battery cost for what dates already
  do well
- **Percentage splits**: shares cover them (60/40 is 3 and 2 shares) with one less mode
- **Debts between friends across groups** (§1.6)
- **Interest on friend debts**: a friend debt with interest is a loan (`loans`, informal) already

## 10. Risks

| Risk | Why it matters | Mitigation |
|---|---|---|
| A sum missed in phase 0 | Two screens disagree on what was spent: trust in every number drops | One function for parts (`expenseParts`), a test that builds a split entry and checks that Home, Insights, budgets, spend views and the assistant all agree |
| Split UI makes the entry form heavier | The form is used many times a day; splits a few times a month | Collapsed by default, nothing in Quick Add, the group's people prefilled |
| Older phone overstates totals (§6) | Family sees two different month totals | Update prompt already exists; release note |
| Repayment recognition guesses wrong | A real income filed as repayment | Offered as a draft to approve, only for a UPI ID saved on a person, never by name |
| Wrong group auto-assigned | Everyday spending lands in a trip | Only within the group's dates or while switched on, always visible as a chip, removed by changing the date |
