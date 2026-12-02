# ExpenseMonster: feature guide

What every screen does and how to use it. The README covers architecture, security design, sync and
build setup; this file covers the app from the user's side.

It was written by reading the source (screens in `src/app/`, forms in `src/ui/forms/`, logic in
`src/domain/`) at commit `96630d7`. It was not re-checked on a device. Sync, backup and key-rotation
internals are in the README and are not repeated here. When a screen changes, update the matching
section.

## 1. Navigation

- **Bottom bar:** Home · Activity · **＋** · Plan · Insights.
  - Tap **＋** for Quick Add. Long-press it for the full expense form.
  - A badge on Home shows how many captures are waiting for review.
- **The hub** holds everything else. Tap the **initial circle** at the top-left of Home
  (`src/app/hub.tsx`). It has the family, money tools, capture settings, privacy and backup.
- **Eye icon on Home** hides every amount until you tap it again.

## 2. First run

1. A promise screen with three buttons: **Get started**, **Join my family's phone**, **Restore from a
   backup** (cloud backup with recovery code and password, or a `.emxbak` file with its passphrase).
2. Fresh start, step 2: one monthly spending number (chips for ₹20k, ₹30k and ₹50k, or skip), and when
   your month starts, on the 1st or on payday. For a payday on the 29th to 31st, pick 28.
3. Fresh start, step 3: fingerprint or face unlock (on by default when enrolled) and an optional
   6-digit PIN.
4. The app opens Quick Add with "Log the last thing you paid for". Your name defaults to "Me" and can
   be changed from the hub.
5. Joining a family phone asks for your name, then opens the QR scanner.

## 3. Home

- **Safe to spend today** (needs a budget). It is
  (budget − spent before today − unpaid EMIs, bills and premiums due by the end of the period) ÷ days
  left, counting today (`safeToSpend` in `src/domain/budget.ts`).
  - Card bills are not subtracted, because card spending was counted when it happened.
  - The allowance stays fixed through the day; spending only uses it up.
  - The bar turns amber at 85% of the allowance. Over it, Home says "Over today's budget by" and shows
    how tomorrow's allowance changes.
  - Without a budget it shows "Spent today". Tapping it opens Activity for today.
- **This week:** Monday to today, with the % change against the same weekdays last week.
- **Period line:** spent of budget, % used and days left, plus money that came in. The period is the
  calendar month or payday to payday.
- **Next 15 days:** up to four rows, overdue first, each with a Pay button, and a "N late" link.
- **Attention rows:** captures to check (with "N read clearly"), an offer to turn on SMS import (SMS
  builds only, dismissable), and a getting-started checklist (first expense, set a budget, add a card,
  EMI, bill or policy).
- **Recent:** the last three entries.
- **Pull down** to check bank SMS now. This only works once SMS reading is set up.

## 4. Adding entries

### Quick Add (the ＋ sheet)

- Three modes: **Expense**, **Money in**, **Move money**.
- A keypad, five category chips plus "More…", and a suggested category guessed from your history.
- **Paid with:** UPI, Card, Bank, Cash or Wallet, then which card or account. It defaults to how the
  last entry of that type was paid.
- A Today / Yesterday toggle. Other dates are in the full form.
- **Repeat chips:** up to two recent payee-and-amount pairs, shown while the amount is empty. One tap
  saves the entry.
- **Move money:** "Pay <card>" (a card bill payment is a transfer, not spending), "Another account", or
  "Family member…" (opens the full form).
- Saving shows a toast with **Undo**. Swipe down or tap the backdrop to close. **More…** opens the full
  form with your amount and category carried over.

### Full form

- Keypad with a movable cursor. Tap a digit to place the cursor there.
- **Paid to / From / Note** field. It autocompletes from past payees and fills the category.
- Category tile grid: 11 tiles, then "All N".
- **Paid with** tiles (UPI, Credit card, Cash, Bank, Wallet), your cards, and accounts when you have
  more than one.
- **Move money** goes to a card, a family member or another account. A family transfer has a "Counts
  towards who owes whom" switch: on for paying back or lending, off for money just handed over.
- **Which bill does this pay?** appears for utilities, rent and education. It links the payment to an
  open bill, or records a paid bill for the biller you pick.
- **More:** a note, **Paid by**, **Split equally with** members (shows the amount each), and **Keep
  private**.
- **Editing an entry:** Save appears only after you change something. A line shows where the entry came
  from. Delete is at the bottom, with Undo. "Delete screenshot only" removes the picture and keeps the
  entry. A card purchase offers "Pay this in EMIs".
- An expense in the old *Investments* category offers "Record as an investment instead".
- **Set up…** (top right of a new entry) opens the "Set up a reminder" sheet: a bill, loan, credit card,
  EMI on a card, insurance, regular income or investment.

## 5. Capture and review

Nothing captured is booked until you approve it. The one exception is a screenshot that is read
clearly, which is saved with Undo (switch it off in hub → Screenshots and reminders).

### Ways in

- **Payment screenshots.** Share one from GPay, PhonePe, Paytm, BHIM, Amazon Pay, CRED or a bank app
  to ExpenseMonster, or pick one on the Scan screen.
  - It is read on the phone with ML Kit OCR, with four progress steps.
  - Failed payments are not recorded. If the amount can't be read, the app asks you to type it.
  - Duplicates are caught by UPI reference, or the same amount within ±10 minutes.
  - A screenshot shared while the app is locked is held and opened after you unlock.
  - Only the first picture in a multi-share is scanned; share the rest one at a time.
- **Paste a bank SMS.** Paste from the clipboard, optionally add the sender, and the screen shows the
  amount, payee, bank with last four digits, and date. Then **Save ₹X** or **Change first**. The
  keypad in the full form also offers "Paste bank SMS" when the clipboard has text.
- **Teach a format.** Paste a sample and tap the amount, payee and date. Only the pattern is stored,
  and it is shared with family phones.
- **Bank senders.** Mark a sender (or a phone number) as your bank, link it to an account or card, or
  block it.
- **Bank SMS import** (sideloaded builds made with `EXPO_PUBLIC_SMS_CAPTURE=1` only):
  - Android asks for permission only after you tap **Allow and import**.
  - You pick the last 1, 3 or 6 months. Later, **Import new bank SMS** reads from the last import.
  - A "Check for new ones when I open the app" switch controls the automatic check. It never runs in
    the background.
  - OTPs and personal messages are skipped.
- **Scanned bills.** A photo of a bill goes to the review screen as "Bills detected" with Add bill,
  Edit and Ignore. An unknown biller must be added first.

### The review inbox ("Check captures")

- **Ready:** read clearly, known payee. One button approves all of them.
- **Needs you:** one question per card. Swipe right to approve and left to reject. The questions are:
  - Possible duplicate: "Same one, discard" or "Keep both".
  - "Which card?", when a card ending ••1234 isn't saved. Pick a card or add a new one; it is remembered.
  - Check the amount, payment was pending, no category, who was it paid to, not read clearly.
- Open a capture to change it. **Approve & next** steps through the queue. You can view the original
  SMS, screenshot or OCR text beside it. "It's ₹X" appears when the amount is probably misread.
- **Always do this for <payee>** turns a capture into a rule.
- An optional 9 PM nudge reminds you when captures are waiting.

### Rules

- A rule reads "When the payee contains… (or anything on it mentions…) in Everything / Screenshots / SMS,
  then mark it as paid with…, file it under…, and call the payee…". A live count shows how many past
  entries it would match.
- Rules are also **learned** when you file a payee under a category. Editing a learned rule makes it
  yours, and it stops changing.
- Order: your rules, then learned rules, then how the payee was filed before. Saved entries are not
  changed.

### Categories

- Separate lists for spending and money in, with sub-categories ("Inside…") and 48 icons.
- Hide or unhide (existing entries keep it), delete when empty, or **move entries and delete**.
- Categories that bills, EMIs and premiums are filed under can be renamed or hidden, never deleted.
- Quick Add order: most used first, or a manual order set with arrows.

## 6. Activity

- Browse month by month with arrows (day by day when one day is picked). Search covers payee, note,
  category and amount.
- **Filter sheet**, shown as chips along the top:
  - Time: One month, Pick dates (a range calendar), Last 30 days, All time.
  - Show: Everything, Spending, Money in.
  - Paid by: Any, Credit card, UPI, To check, Shared with family.
  - Categories: multi-select (the 12 most used, then "Show all").
- Out / In totals for what is shown, and daily totals on the day headers.
- Swipe to delete, with Undo.
- Activity opens pre-filtered from two places: tapping a bar in Insights (that category, this month) and
  tapping today's figure on Home (that day).

## 7. Plan tab

Two views: **Dues** and **Budgets**.

### Dues

Chips: All, Loans, Cards, Bills, Insurance.

- **All:** the amount due in the next 7 days and how much of it is late, then Late, This week and Later
  (up to 45 days).
- **Pay screen:**
  - **Pay via UPI app** opens your UPI app with `upi://pay`. When you return it asks "Did the payment go
    through?", because UPI apps don't report back.
  - **Already paid, record it** takes method, account or card, and date.
  - For card bills, **Total** and **Minimum** chips appear. Paying less than the total shows a warning
    about interest.
  - Incoming items (income, money you lent) show "Mark as received". Prepaid and LPG show "Record
    recharge" and "Log a booking".

### Loans

- Loans you borrowed and loans you lent.
- Types: Home, Vehicle, Personal, Education, Gold, Business, Friends / family, Other.
- Reducing-balance or flat interest, tenure up to 480 months, and an EMI override to match your bank.
  "EMIs already paid" is filled in from past-due dates. The form shows live EMI, total interest and
  total payable.
- **Loan page:** progress ring, still to pay, interest paid and left, a principal-vs-interest chart by
  year, the full schedule, and recorded payments. Non-card reducing loans have a **prepayment
  simulator** (reduce tenure or reduce EMI, showing interest saved and time saved or the new EMI).
  Mark a loan closed from the ⋮ menu.

### Credit cards

- Each card has a statement day, due day, optional credit limit and last four digits. The form previews
  the current cycle.
- Purchases on or before the statement day go on this bill; later ones go on the next. Refunds reduce the
  cycle. Paying the bill is a transfer, never an expense.
- **Card page:** still to pay, bill history chart, statements, the purchases in each cycle, EMIs on the
  card, and bill payments. Utilisation turns amber above 30%.
- If the bank's total differs (fees, interest, GST), open a statement and tap **Change amount**; the
  figure is then labelled "bank figure".
- **Pay bill** is at the bottom when a bill is open; **Pay early** appears when only unbilled spending
  is outstanding.

### EMI on a card ("Pay in EMIs")

- Convert a card purchase, or add a plan that already exists.
- Tenures 3, 6, 9, 12, 18 or 24 months. Options: no-cost EMI, interest rate, processing fee (default
  ₹199), first instalment date (default: the next statement).
- It shows the monthly amount and the cost beyond the price, including GST on interest and fee.
- The purchase leaves its statement and each instalment shows on the card's bill. There is no separate
  EMI reminder. Spending still counts in the month you bought it.

### Bills

15 types: Electricity (kWh), Water (kL), Piped gas (SCM), LPG, Internet, Postpaid mobile, Prepaid
mobile, DTH / Cable, FASTag, Rent, Society maintenance, School fees, Maid / driver salary, Subscription,
Other. They work in four ways:

- **Variable** (electricity, water, piped gas, postpaid, other): you enter each cycle's bill with amount,
  dates, units used and any late fee, or scan it.
- **Fixed** (internet, rent, maintenance, school fees, salary, subscription): created automatically each
  cycle.
- **Prepaid** (mobile, DTH, FASTag): record each recharge; validity is tracked and shown as Expiring or
  Expired.
- **LPG:** after two bookings it predicts when to book the next.

An **autopay** switch removes the pay reminders and instead warns if the debit doesn't show up. A bill's
page shows an amount trend, usage trend with cost per unit, a note when the latest bill is 15% or more
away from your average, and the history. You can copy the consumer number, or pause reminders.

### Insurance

Health, term, life, vehicle, home or other. It stores insurer, policy number, premium and frequency,
next due date, sum insured or assured, who it covers, nominee and auto-debit. The list shows total
premiums per year.

### Budgets

- A **Whole month** budget (this drives safe-to-spend on Home) and per-category budgets.
- Chips suggest "Last month" and the 3-month average, rounded up to ₹500. Leave the amount empty to
  remove a budget.
- Bars show close-to-limit and over. A hidden category that still has a budget stays listed.
- **Budget period** switches between the calendar month and payday to payday.

## 8. Insights

Two views: **Overview** and **Tax**.

- **Am I in good shape?** Savings rate and EMIs vs income (both averaged over the last 3 full months),
  card utilisation, and this period's budgets. Each is rated Good, Watch or At risk with a reason.
  Thresholds: saving 20% or more; EMIs 30% or less (50% at most); utilisation 30% or less
  (`src/domain/health.ts`).
- **Am I spending more than before?** Up to 12 months of bars, with a second "Invested" bar once you
  have investments. The month list shows money in, saved or overspent, and the % change. The current
  month is compared with the same days of the last month. Tap a month to see its categories.
- **Month / Quarter / Year** range with arrows:
  - **Where did my money go?** Ranked category bars with a one-line takeaway. Tap a bar to open that
    category in Activity.
  - **Am I keeping more each month?** A savings line.
  - **Which days cost the most?** A heat calendar.
  - **Which card do I use most?** Card spend bars.
  - **When will my loans be paid off?** A 5-year projection if every EMI is paid on time.
- The sparkles button opens the assistant.

### Tax

- Old-regime deductions, tracked automatically from policies and loans: Section 80C (₹1.5L limit, with
  headroom left), 80D, 24(b) and 80E.
- **Capital gains** for the financial year, for one owner at a time (joint holdings are flagged):
  short- and long-term for shares and equity funds, and for gold and silver. Kinds the app can't
  estimate safely are listed "for your CA". Rates and exemptions live in `src/domain/capitalGains.ts`.
- These are estimates, not tax advice, and the deductions apply only under the old regime. The Tax view
  is also reachable from the hub as *Tax saver*.

## 9. The hub

Tap your initial at the top of Home.

- **Profile and trust line.** "Encrypted on this phone" shows whether a backup exists ("Backed up
  today", amber after 7 days) and whether the phone is synced with family. Tap it for Backup.
- **Review cards** appear when the household head removed this phone or edits are waiting for review.
- **You and family**
  - Members have a name, UPI ID, phone and colour. Each shows who owes whom.
  - **To settle up** lists the simplified payments. **Settle** records who paid whom, the amount and
    UPI, cash or bank, and offers "Pay X via UPI" when their UPI ID is saved.
  - A member's page shows their balance, shared activity and "X paid you back" / "Pay X".
- **Money**
  - **Budgets** and **Budget period** (the 1st of the month, or a payday).
  - **Categories and rules** (section 5).
  - **Accounts and wallets:** bank, cash or wallet, last four digits (so SMS lands in the right account),
    opening balance, and a "Share with family" switch. New accounts start private.
  - **Regular income:** salary or rent with frequency, next date, category and credited-to account. It
    reminds you to mark it received.
  - **Investments**, **Goals and retirement**, **Risk check**, **Tax saver**, **Learn** (below).
- **Capture:** Bank SMS, Screenshots and reminders, Assistant.
- **Privacy and data:** App lock and privacy, Backup and export, Family phones, Household head and review.
- **Appearance:** System, Light or Dark.
- **About:** Report a problem (the error log, shared only if you choose) and the app version.

### Investments

- **Asset classes:** Gold, Silver, Shares, Mutual fund, Bonds, Deposits and schemes (FD, RD, PPF, NPS),
  and Other. Gold has forms Jewellery, Coin / bar, Digital gold, SGB and ETF, in 24K, 22K or 18K purity.
  Bonds record face value, coupon and maturity. Each holding belongs to one person or is joint.
- **Recording:** use **Invest / sell**. Enter any two of amount, quantity and price and the third is
  calculated. Nothing is mandatory: a blank value is kept as "not entered", never zero, and gains that
  depend on it aren't shown. Making charges, brokerage, GST and similar can be recorded separately.
- **Jewellery** can be an investment, for your own use, or a gift. A guided **Trade in for new
  jewellery** screen handles part or no cash paid.
- Money invested is a transfer, so it doesn't lower your savings rate. Sales use FIFO cost and show the
  gain.
- **Prices:** set a current price to see what a holding is worth and the gain not yet taken. One gold or
  silver rate can cover every holding of that metal and purity.
- **Mutual fund prices:** link a fund to its AMFI scheme, then tap to fetch the latest NAV. The price is
  shown, dated, and saved only when you confirm. The whole public file is downloaded, so nobody learns
  which funds you hold.
- **Import CDSL / NSDL statement:** choose the PDF, enter its password (usually your PAN, in capitals),
  and pick the owner. Each row is checked as quantity × price = value. For each holding choose **Update
  price**, **Add**, **It's one I have** or **Skip**. The file and password aren't kept. This needs a build
  that includes the `cas-pdf` native module.
- Older entries filed as spending under "Investments" can be turned into investments from the list.
- Details and phases: `docs/INVESTMENTS_PLAN.md`.

### Goals and retirement

- **Goals:** Emergency fund, Education, Home, Vehicle, Wedding, Travel, or your own. Each takes a cost in
  today's money, a date (not for an emergency fund), what is already saved, and investments that count
  towards it. An investment can count towards one goal or be split across several by percent.
- The **What it takes** card changes as you edit: the monthly saving needed and a status pill.
  Inflation defaults differ by kind, and the assumed return falls as the date gets closer (6% under
  3 years, 7.5% under 7, otherwise 9%). Every rate can be overridden.
- An emergency fund offers 3, 6, 9 or 12 months of your actual spending, EMIs included.
- Optional **monthly reminders** per goal, on a day you choose, only while the goal needs saving.
- **Retirement planner**, one plan per person:
  - Inputs: age now, retire at, plan until, monthly spending in today's money (it offers 100% or 80% of
    your recent spending without EMIs), pension or rent, savings, and a monthly saving with an optional
    yearly increase.
  - Outputs: the corpus needed (in future rupees and in today's money), where you stand (on track or
    short), the monthly saving that closes any gap, when the money would run out, and the first-year
    withdrawal rate.
  - It also shows the answer if returns are 2 points lower or 1 point higher, and a table of corpus and
    saving by retirement age.
- **Your safety net:** months of spending the emergency fund covers, life cover against income, and
  whether every member has health cover.
- Details: `docs/PLANNING_PLAN.md`. These are estimates, not advice.

### Risk check

- Findings are grouped as Needs attention, Worth a look, Worth knowing, Can't check yet and Looks fine.
  Each shows the figures, why it matters and what to do.
- It covers savings left, loan payments against income, card use, emergency cushion, life and health
  cover, how many sources your income has and how much it swings, months overspent, EMIs if income
  fell, overdue payments, one-share concentration, how investments are spread, a share-market fall
  (see README for the size), money needed soon sitting in shares, long-term money kept very safe,
  missing vehicle or home cover that a loan implies, missing nominees, and retirement and goal
  shortfalls. Source: `src/domain/risks.ts`.
- There is no single score. A "What this can't see" box lists bank balances, property, employer cover
  and a will.

### Learn

16 lessons in six groups (basics, protect, debt, grow, retire, safe) and a glossary, all offline. Lessons
about what the app finds at risk are suggested first, and some show a "Where you stand" line from your
own entries. Education, not product advice.

## 10. Reminders

Reminders are local notifications at 9 AM, scheduled up to 60 ahead and rebuilt when you unlock or your
data changes. Days before the due date (`OFFSETS` in `src/domain/dues.ts`):

| Due item | Reminders |
|---|---|
| EMI | 3 days before, on the day |
| Credit card bill | 5 days before, 1 day before, on the day |
| Bill | 3 days before, on the day |
| Prepaid recharge | 3 days before, on the day |
| Insurance premium | 30, 7 and 1 day before |
| LPG, regular income, entering a bill, autopay check | on the day |

- Overdue items get one reminder at 7 PM that day.
- Notification actions: **Pay now**, **Mark paid**, **Snooze 1 day**.
- Switches in hub → Screenshots and reminders: the 9 PM review nudge. There is also a button to allow
  notifications and rebuild the schedule.
- Goal reminders are set on each goal.

## 11. Assistant (optional)

- **Set up:** hub → Assistant downloads Google's Gemma 4 E2B (about 2.6 GB) from Hugging Face. Wi-Fi is
  recommended. It is hidden below 4 GB of RAM and warns "answers will be slow" below 6 GB.
- **Use:** open it from the sparkles button in Insights. Eight suggested questions get you started
  (for example "How is my financial health?" and "How much do I need to retire?"). Questions are limited
  to 300 characters, and a stop button cancels an answer.
- **Privacy:** it runs on the phone. The only network use is the one-time download.
- **Read-only:** it answers through tools that can only read your data: month summary, spending by
  category, budget status, upcoming dues, loans, credit cards, transaction search, financial health,
  retirement, goals, safety net and risks. Retirement questions like "what if I retire at 55?" are
  worked out in code, not by the model.
- **Number check:** every figure in a reply must appear in a tool result or the question. A reply shows
  **Figures checked**, or **Shown from your data** when the app displayed the tool figures itself instead
  of the model's text. Replies link to the matching screen.
- Remove the model from the same screen to free the space.

## 12. App lock and privacy

Hub → App lock and privacy.

- **Lock:** a 6-digit PIN (stored as a salted hash in the Keystore) and/or fingerprint or face unlock.
  Lock after leaving the app: immediately, 1, 5 or 15 minutes.
- **Block screenshots** also hides amounts in the recent-apps view.
- **Erase after 10 wrong PINs** is opt-in. It warns when 3 tries are left.
- **Hide amounts** shows ₹ •••• everywhere until you tap the eye on Home.
- **Share new entries with family by default:** off means new entries are private to you.
- **Erase all data on this phone** needs you to type ERASE.
- **Permissions:** camera (only to scan the pairing QR) and biometrics. READ_SMS is requested only in SMS
  builds. Microphone, location, overlay, external-storage write and RECEIVE_SMS are blocked.

## 13. Backup and export

Hub → Backup and export.

- **Cloud backup** (needs a build with a Supabase project): a password you choose protects everything,
  private entries included. A 24-character recovery code finds the backup. Restoring on a new phone
  needs both, and nobody can open the backup if the password is forgotten. Controls: Back up now,
  Change password, Turn off, and Turn off and delete from cloud. Restoring also brings back the family
  link.
- **Backup file** (`.emxbak`): one file, locked with a passphrase of at least 8 characters, with every
  entry (private ones too), your family link and settings. It leaves out attached photos and the lock
  PIN. Restore merges, and newer edits win.
- **CSV export:** this month, last month or this year. A CSV is not encrypted.

## 14. Family phones

Hub → Family phones. Design and security details are in the README.

- **Pair once, in person:** *Show QR* on one phone, *Scan QR* on the other. Both phones show the same
  fingerprint. The QR holds the household key, so show it only to family.
- **By file:** *Send* (to one phone) or *Send all* builds an encrypted update to share through
  WhatsApp, Nearby Share or Bluetooth. *Receive* opens one.
- **Cloud sync** (optional, builds with a Supabase project): turn it on and household entries sync on
  their own, within about 30 seconds while the app is open. *Sync now* forces it and shows the last
  result. Private entries are never uploaded.
- **When both phones changed the same entry:** *Ask me* shows both versions side by side with *Keep mine*
  / *Use theirs* (per entry or for all). *Newest edit* lets the later edit win. "File wins" appears only
  on phones already set to it. Entries from a newer app version are kept aside until you update.
- **Names:** the phone's name and the household's name.
- **Household head and review:**
  - One phone can take the head role while nobody has it, and can hand it over.
  - The head can hold back edits from one phone, from one day, or a single entry, then **Merge** or
    **Discard** them on every phone. Malformed entries are set aside automatically and can only be
    discarded.
  - The head can remove a phone. The family key changes and the removed phone stops receiving updates.
  - A phone whose entries were discarded can delete them or **Separate this phone**.

## 15. Home screen and shortcuts (Android)

- **App shortcuts:** long-press the icon for Expense, Scan, Dues and Ask.
- **Widgets** (long-press the home screen → Widgets → ExpenseMonster):
  - **Quick add:** Expense, Income and Scan buttons. Shows no amounts.
  - **Spent today** (2×1): today's spending.
  - **This month** (4×2): today, the period's spending, money in and the share of the budget used.
  - **Due soon** (4×2): your next three bills, EMIs and card payments.
- The last three show amounts and sit outside the app lock and screenshot blocking. With **Hide amounts**
  on, every amount on them is masked and none is written to the widget. They redraw every 30 minutes and
  whenever the app runs. Source: `src/domain/widgets.ts`, `modules/home-widgets/`.

## 16. Reporting problems

Hub → Report a problem shows the app's error log. Nothing is sent unless you choose to share it.
