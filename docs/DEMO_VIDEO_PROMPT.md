# Full feature demo: recording checklist and video prompt

Audience: my lead. Purpose: a complete walkthrough of every feature, not a pitch.

## Part 1: Before you record (do this yourself)

These will ruin a recording if you miss them:

- [ ] **Turn off screenshot blocking** (Settings → screenshot blocking off). `FLAG_SECURE` is on by default, and screen recordings come out **black** while it's on.
- [ ] **Use a physical phone with 4 GB+ RAM.** The on-device assistant is hidden on emulators and below 4 GB, and the model pack (~2.6 GB) must be downloaded first.
- [ ] **Use a sideloaded build made with `EXPO_PUBLIC_SMS_CAPTURE=1`** if you want to show bank SMS import. The Play build doesn't have it.
- [ ] **Put Supabase keys in the build** (`.env.local`), or cloud sync and cloud backup are hidden.
- [ ] **Have a second phone** for QR pairing, file sync, conflicts, household head/review and removing a phone.
- [ ] **Use the migrated data** already in the app. Before recording, check that it has something for every chapter. If not, that screen is empty on camera. Add the missing items by hand (and delete them afterwards if they aren't real):
  - [ ] at least 2 months of transactions (for the trend and 12-month charts), with a split and a private entry
  - [ ] 2+ accounts and a credit card with a statement day, a refund and a card EMI
  - [ ] a loan borrowed **and** one lent
  - [ ] variable, fixed, prepaid and LPG bills, and one autopay
  - [ ] an insurance policy with an upcoming renewal
  - [ ] 2+ family members and something owed between them (for settle-up)
  - [ ] investments, including a sale (for FIFO gain and the Tax screen)
  - [ ] a goal, and budgets for this month
  - [ ] a one-time due and an item in the Review inbox
- [ ] **This is real financial data.** Before sending the video to anyone, blur amounts, payee and member names, UPI IDs, card/account digits and the CDSL/NSDL screen. Or record from a copy, using a backup restored on a second phone, where you can rename things freely.
- [ ] Keep ready: a GPay/PhonePe payment screenshot, a sample bank SMS, a CDSL/NSDL statement PDF (fake or redacted).
- [ ] Turn on Do Not Disturb (except the app's own notifications), set the battery to 100%, and use a clean status bar.
- [ ] Record **one clip per chapter** below, named `01_setup.mp4`, `02_household.mp4` and so on, with `adb shell screenrecord` or the phone's own recorder.

## Part 2: The prompt (paste this together with the clips)

```text
Make a complete feature walkthrough video of ExpenseMonster for my team lead.

What the app is: an offline household finance app for Android (Expo / React Native),
built for Indian families (rupees, UPI). There's no backend. Data is stored encrypted on
the phone (SQLCipher, key in the Android Keystore) and moves between family phones as
encrypted files, or optionally through an end-to-end encrypted cloud sync the server
can't read.

Audience and purpose: my lead, who knows software but hasn't used the app. This is a
progress review, not a pitch. Show EVERY feature listed below, in order. Be clear and
complete rather than exciting. No marketing language, no music build-ups.

Format:
- One full video, 1920x1080, phone screen framed in the centre, with chapter markers
  and a chapter list (timestamps) I can paste into the description.
- Also export each chapter as its own MP4, so my lead can jump to or re-watch one area.
- Target 20–30 minutes in total. Spend 30–90s per chapter; cut all loading and typing
  dead time (speed up form filling to 2–4x and say so on screen).
- Narration: calm, neutral, plain English. Word-synced captions, readable size.
- At the start of each chapter: a title card with the chapter name.
- At the end of each chapter: a small "Under the hood" lower-third, 1–2 lines, using
  the technical notes I give per chapter. Keep it short; it's for a technical reader.
- Zoom or highlight the tap that matters. Never show a feature I didn't record. If a clip
  is missing, put a placeholder card "Clip missing: <chapter>" and tell me.
- The recordings use REAL household data migrated into the app. Blur every amount
  that identifies us, plus payee names, family member names, UPI IDs, phone numbers,
  card/account digits and statement PDFs. Totals and chart shapes can stay. Don't read
  real amounts or names aloud in the narration; say "a grocery expense", not the
  payee. List every frame you were unsure about so I can check it.
- Brand: font Manrope, logo and colours from the assets I provide.
- BEFORE rendering: give me the full script and shot list per chapter for approval.

Chapters (clip file → what to show → under the hood):

00 Intro (00_intro.mp4)
   What the app is, who it's for, the 4 tabs (Home, Activity, Dues, Household).
   Under the hood: Expo Router, SQLCipher, money stored as integer paise, no server.

01 Setup and security (01_setup.mp4)
   Onboarding, setting up the app lock with biometrics and a 6-digit PIN, auto-lock
   timeout, the optional erase after 10 wrong PINs, the screenshot-blocking toggle.
   Under the hood: PIN stored as a salted PBKDF2 hash in the Keystore; FLAG_SECURE.

02 Household and members (02_household.mp4)
   Add family members, open a member's page, personal vs household entries,
   private entries that never leave the phone.

03 Transactions (03_transactions.mp4)
   Add an expense, income, transfer and settlement. Category splits, equal split with
   family members, mark an entry private, add a new category inline (+ New) and use it
   straight away. Quick Add. Activity list and transaction detail / edit / delete.
   Categories screen. Auto-categorisation rules (list + edit a rule).
   Under the hood: UUID v7 ids, soft deletes so deletions sync.

04 Capture: screenshots and SMS (04_capture.mp4)
   Share a GPay/PhonePe screenshot to the app → read on the phone with OCR → lands in the
   Review inbox → approve. Scan screen. Paste a bank SMS → Review. (Sideloaded build) Bank
   SMS import after tapping Allow. Teach the bank's format: paste a sample, tap the
   amount, payee and date. Show a duplicate being caught.
   Under the hood: ML Kit OCR on the phone, works offline; nothing is booked without
   review; raw SMS never kept; duplicates by UPI ref or same amount within ±10 min.

05 Accounts and credit cards (05_cards.mp4)
   Accounts screen. Add a card with statement day and due day; a purchase before vs
   after the statement day landing on different bills; a refund reducing the cycle;
   paying the bill as a transfer (not spending); overriding with the bank statement
   amount; converting a purchase to a card EMI.
   Under the hood: card bill payments are transfers, so spending isn't counted twice.

06 Loans and EMIs (06_loans.mp4)
   Add a borrowed and a lent loan, reducing vs flat interest, the amortisation schedule,
   the prepayment simulator, overdue EMIs.

07 Bills and billers (07_bills.mp4)
   Variable bill with units (electricity), fixed bill created each cycle (rent),
   prepaid recharge with validity, LPG next-booking prediction, autopay warning when no
   debit shows up. Biller detail page.

08 Insurance (08_insurance.mp4)
   Add a policy, premium and renewal; alerts 30, 7 and 1 day before.

09 Dues, reminders and one-time payments (09_dues.mp4)
   Dues tab. A reminder notification with Pay now / Mark paid / Snooze. One-time payment,
   money lent and money borrowed with reminder timing; part payments; "Settled another
   way"; "Send them a reminder" share message.

10 Payments and settle-up (10_pay.mp4)
   UPI hand-off to a UPI app and the "did it succeed?" question afterwards. Who owes whom
   and the simplified settle-up.
   Under the hood: upi://pay; UPI apps don't report the result back, so the app asks.

11 Investments (11_investments.mp4)
   Buy and sell gold, shares, a mutual fund, a bond and a deposit, by person or joint.
   Enter two of amount, quantity and price and the third is calculated. A sale showing
   the FIFO gain. Set a gold rate covering all holdings of that purity. Fetch a mutual
   fund NAV from AMFI. Import holdings from a CDSL/NSDL statement PDF. A jewellery
   trade-in.
   Under the hood: investing is a transfer, not spending; unknown values are kept as
   unknown, never zero; the whole AMFI file is downloaded so no fund is revealed.

12 Insights and financial health (12_insights.mp4)
   Category donut, 12-month income vs expense, savings trend, daily heat-calendar,
   budgets, card spend, debt payoff projection. Financial health ratings (savings rate,
   EMIs as a share of income, card utilisation). Choosing home-screen graphs in Settings.
   Under the hood: plain code, ratings against 20% savings / 30% EMI / 30% utilisation.

13 Tax (13_tax.mp4)
   Capital gains for the year, short and long term; items listed for the CA.

14 Goals and retirement (14_goals.mp4)
   Create a goal, link an investment (split across goals by percent), monthly goal
   reminders. Retirement planner: corpus needed, gap, monthly saving, weaker/stronger
   returns, the table by retirement age, editable assumptions. Safety-net check.
   Under the hood: month-by-month model with inflation, not a rule of thumb. Estimates,
   not advice.

15 Risk check (15_risks.mp4)
   Findings with figures, why each matters and what to do; the 35% share-fall scenario;
   the "what this can't see" list.

16 Learn (16_learn.mp4)
   Lessons with a "Where you stand" line, and the glossary. All offline.

17 On-device assistant (17_assistant.mp4)
   Download the model pack in Settings, ask 2–3 questions ("How much did we spend on
   food last month?", "What if I retire at 55?"), show an answer with figures.
   Under the hood: Gemma runs on the phone; read-only tools; every number in a reply is
   checked against tool results; hidden below 4 GB RAM.

18 Family sync (18_sync.mp4)
   Pair two phones by QR (same fingerprint on both). Send an encrypted .emx file and
   receive it on the other phone. Conflict policies (Ask me / Newest edit / File wins)
   and the conflicts screen with a side-by-side choice. Turn on cloud sync and show an
   entry arriving on the other phone.
   Under the hood: AES-256-GCM; the server sees only HMAC ids and sizes, not amounts or
   names; one household sequence number, so only new records are downloaded.

19 Household head and review (19_head.mp4)
   Take the head role, hold back edits from one phone or one day, Merge / Discard, what
   the other phone sees. Removing a phone with a new household key.
   Under the hood: X25519 key pairs; the new key is sealed to each remaining phone.

20 Backup and restore (20_backup.mp4)
   Local encrypted backup and CSV export. Cloud backup with a password and recovery code;
   restoring on a new phone from the welcome screen.
   Under the hood: PBKDF2 300k rounds; the password never leaves the phone; forget it
   and nobody can open the backup.

21 Home screen shortcuts and widget (21_widget.mp4)
   Long-press the app icon for Expense / Scan / Dues / Ask; the Quick add widget.
   Under the hood: deep links under the app lock; the widget shows no amounts on purpose.

22 Settings and diagnostics (22_settings.mp4)
   Quick tour of Settings: capture, SMS sender/format, assistant, cloud backup, home
   graphs, diagnostics.

23 Wrap-up (narration over a montage, no new clip needed)
   Summary of what's built. Known limitations: native features are tested on a device
   only (CI covers domain logic, types and lint); OCR/SMS parsing is heuristic, so
   everything goes through Review; sync runs only while the app is open.
   End with: [next steps / what I want feedback on].
```
