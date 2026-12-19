# Groups, friends and shared spending: plan

Status: **plan, nothing built.** Brief: "if we go on a trip, group all its expenses together; and think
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

8. **Group spending still counts in the month, but stays out of everyday budgets by default.** The
   money really left, so month totals include it. But a ₹40,000 trip shouldn't trip the Food budget
   on day 3, or make next month's "you spent 30% less on food" meaningless. A group has its own budget;
   it is kept out of category budgets and "usual month" comparisons unless its "Count in monthly
   budgets" switch is on (§8, decision 1).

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
| **Spending without the trips**: Insights' month comparisons and budgets left undistorted | Group exclusion | Group | Phase 1 |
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
people              -- new synced table: someone outside the household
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
  people            TEXT null   -- JSON [id]: members and people usually in it, to prefill splits
  inBudgets         INTEGER     -- 0 | 1: count in monthly category budgets and comparisons (default 0)
  closed            INTEGER     -- 0 | 1: no longer offered, never auto-assigned
  note              TEXT null

transactions        -- new columns
  groupId           TEXT null
  split             TEXT null   -- JSON {mode: 'equal'|'exact'|'shares', parts: [{who, amount, weight?}]}
                                -- who = member id or person id; amounts are paise and add up to amount
  paidBy            TEXT null   -- person id when someone outside paid (then no account, no card)

oneoffs             -- new column (phase 3)
  personId          TEXT null   -- the person, once picked; `person` text stays for older entries
```

Why each choice:

- **`split` as JSON on the entry**, like `splits` already is: one entry is one row, it syncs as a
  unit, and two phones editing the same split meet as an ordinary sync conflict.
- **`mode` and `weight` are kept** so the form reopens as it was entered ("2 shares"), but the
  maths only ever reads `amount`.
- **`splitWith` keeps being written** when every part is a household member and the split is equal,
  so an older phone still sees the family split. When present, `split` is the truth.
- **`paidBy` is separate from `memberId`.** `memberId` means "the family member who paid"; reusing it
  for a friend would make older phones count a friend as family.
- **Settlements with people** are `type: 'transfer'`, `linkType: 'person'`, `linkId: <person id>`,
  flagged `received` when the money came in. A new `linkType` value needs nothing on older phones:
  they treat it as a plain transfer, which is correct.
- **When a friend paid**, the entry has no `accountId` and no `cardId`. Its `method` needs a value
  that is not `card` (the card ledger reads `method`): a new `'paid-by-other'` value, shown as
  "Paid by Rahul".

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

- **Group** chip under the category. The active group is preselected with a visible ✕. Changing the
  date out of the group's dates removes it, and says so.
- **Split** row, replacing today's family-only "Split with": *Paid by* (You · family · people), *For*
  (chips: the group's people first, then family, then "+ Person"), mode *Equally · Amounts · Shares*.
  One line underneath shows the result: "Your share ₹1,000 · Rahul owes you ₹1,000 · Amit owes you
  ₹1,000". Amounts that don't add up are shown with how much is left to assign, never saved silently.

**Quick Add.** Only the group chip (preselected when active). No split UI: Quick Add must stay one
screen. A split is added by opening the entry.

**Group screen** (Hub → Groups, and from any entry's group chip):

- Household share against budget, total spent, days
- By category, by day (the existing bar chart component)
- Who paid what, who owes whom, **Settle up** (UPI link per person, or record cash)
- **Share summary**: plain text, for WhatsApp
- Close group. Closed groups are listed under "Past"

**People** (Hub, next to Members): each person with their balance. The person page lists their splits,
repayments and linked dues, and has **Remind on WhatsApp**: a prefilled message with a UPI link
(`upi://pay?pa=<your UPI ID>&am=<amount>`, from your member page), and **Record repayment**.

**Captures.** A UPI credit from a person's UPI ID becomes a draft "Rahul paid you back ₹1,000", a
transfer against their balance. A debit during an active group is put in the group.

**Activity** gets a group filter. **Insights** gets "Without groups" for month comparisons (on by
default when any group is set to stay out of budgets). **Assistant** gets a tool: "How much did the Goa
trip cost?", "Who owes me money?".

## 6. Sync and compatibility

The forward-compatibility layer (`domain/sync/forward.ts`, `docs/INVESTMENTS_PLAN.md` §5) already
covers what this needs:

- **New tables `people` and `groups`**: an older phone holds their records in `held_records` and asks
  to update; nothing is lost.
- **New columns `groupId`, `split`, `paidBy`**: kept in `extra` on an older phone, and sent out again
  when it edits the entry.
- **New values `linkType: 'person'`, `method: 'paid-by-other'`**: stored as text. An older phone sees
  a plain transfer (right) and an expense with an unknown method (no card, no account: harmless).

**What an older phone gets wrong, until updated:** it doesn't know `split`, so it counts a friend-split
entry at its full amount. Its totals are too high, by exactly the friends' shares. This can't be fixed
from the new side without lying in `amount`. It is acceptable because the Sync screen already asks
for the update as soon as records of an unknown table arrive. Each new table and column gets a
backup, file-sync and cloud round-trip test, as investments did.

## 7. Phases

| Phase | Ships | Size | Visible change |
|---|---|---|---|
| **0. `costOf` everywhere** | `costOf` and `expenseParts`, and every expense sum moved onto them (totals, daily spend, budgets, spend views, Insights, checkup, assistant tools). Tests pin that every screen agrees. | M | None: no entry has a split yet. This is the point: the risky refactor lands alone. |
| **1. Groups** | `groups` table, `groupId`, group chip in the forms, active group, group screen with budget and breakdowns, "Without groups" in Insights, exclusion from budgets, Activity filter, assistant tool | M | Trips and projects |
| **2. People and splits** | `people` table, `split`, `paidBy`, the Split row, person balances, repayment transfers, repayments recognised from UPI, Settle up and Share summary on groups, People screen | L | Friends |
| **3. Built on top** | Reimbursements (a person like "Office" with the whole share), flatmates (splits prefilled on a group's bills), `OneOff.personId` with a "link to a person" action on old dues | M | Claims, flatmates |
| **Later** | Gift ledger view, itemised split from a scanned bill | S each | |

Phase 0 is only worth doing if phase 2 is wanted. If friends are dropped, phase 1 needs none of it:
groups only label entries.

## 8. Decisions for you

1. **Group spending in monthly category budgets: out by default (recommended) or in?** Out keeps
   the Food budget meaningful during a trip. In is simpler to explain ("budgets count everything").
   Either way, each group has the switch.
2. **Are people shared with the household by default?** Recommended: yes (a family trip's friends are
   everyone's), with "Keep private" like entries have.
3. **Multi-currency: skip (recommended)?** Say if you travel abroad often enough for rupee-only to hurt.
4. **Name: "Groups"?** Alternatives: "Trips & events" (clear for trips, odd for flatmates),
   "Collections". "Groups" is what Google Pay and Splitwise users already know.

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
