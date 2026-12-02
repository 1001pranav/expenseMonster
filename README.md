# ExpenseMonster

An offline household finance app for Android (Expo / React Native). It tracks expenses, income, loans and EMIs, credit cards, bills and insurance. There is no backend: data lives encrypted on the phone and moves between family phones as encrypted files.

## Features

| Area | What it does |
|---|---|
| Home | One answer first: **safe to spend today** = (budget − spent before today − unpaid EMIs, bills and premiums due by the end of the period) ÷ days left, counting today. Card bills are left out, because card spending was counted when it happened. Without a budget it shows spent today. Below it: this week against the same days last week, the budget period so far, what is due in the next 15 days, captures waiting for review, and the latest entries. The eye icon hides every amount |
| Quick Add | The **＋** button opens a keypad sheet: amount, category (guessed from your history), how it was paid, today or yesterday, then Save with Undo. Expense, money in, or money moved (a card bill paid, to another account). Two recent payee-and-amount repeats save in one tap. Long-press **＋** for the full form |
| Activity | Month-by-month list with search (payee, note, category, amount) and filters for dates (a month, a picked range, last 30 days, all time), spending or money in, paid by (credit card, UPI, to check, shared with family) and categories. Swipe to delete, with Undo |
| Plan | Two views. **Dues**: everything coming up, with loans, cards, bills and insurance in their own views. **Budgets**: one number for the whole month (it drives safe-to-spend) plus per-category limits, with suggestions from your last three months. The budget period can start on the 1st or on payday |
| Transactions | Expense, income, transfer and settlement. Transfers go between your accounts, to a credit card, or to a family member (counted towards who owes whom only if you say so; UPI payments to a member's saved UPI ID are captured as family transfers, not spending). Category splits, equal split with family members, private entries |
| Capture | **Payment screenshots**: share from GPay / PhonePe / Paytm, read on the phone with ML Kit OCR. **Paste a bank SMS**: copy a bank message and paste it, or add entries manually. The Play build never asks for SMS permission. A sideloaded build made with `EXPO_PUBLIC_SMS_CAPTURE=1` can also **import bank SMS on request**: Android asks for SMS access only after you tap Allow (the prompt on Home, or hub → Bank SMS); after that the inbox is read when you import and, unless you switch it off, each time you open the app. It keeps only bank payment messages (never OTPs) and never listens in the background. **Teach your bank's format**: paste a sample and tap the amount, payee, date and so on; only a pattern is stored, and it is shared with family phones. Every capture goes to a **Review** inbox and nothing is booked until you approve it. Duplicates are detected by UPI ref, or same amount within ±10 min |
| Investments | Gold, silver, shares, mutual funds, bonds (corporate, government, tax-free: face value, coupon, maturity), deposits: buy and sell, by person or joint. Money invested is a transfer, not spending, so the savings rate isn't lowered by investing. Enter two of amount, quantity and price and the third is calculated. Nothing is mandatory: a blank amount, quantity or price is kept as not entered (unknown, never zero), and gains that depend on it aren't shown. Sales use FIFO cost and show the gain. Gifts and jewellery trade-ins (no cash) are supported, with a guided trade-in screen. Set a current price (one gold rate covers every holding of that purity) to see what it's worth and the gain not yet taken. Capital gains for the year, short and long term, are on the Tax screen; kinds the app can't estimate safely are listed for your CA. Mutual fund prices can be fetched from AMFI's public daily NAV file when you tap (the whole file is downloaded, so nobody learns which funds you hold), shown before saving, and labelled with their source. Shares and funds can be imported from your own CDSL/NSDL consolidated account statement (PDF, read on the phone with its PAN password, neither kept): prices updated, holdings linked or added, every row checked so quantity × price = value. Jewellery can be recorded as an investment, for own use or as a gift. See `docs/INVESTMENTS_PLAN.md` |
| Loans & EMIs | Borrowed and lent loans, reducing or flat interest, amortisation schedule, prepayment simulator, overdue EMIs |
| Credit cards | Statement day and due day per card. Purchases on or before the statement day go on this bill; anything after goes on the next one. Refunds reduce the cycle. Bill payments are **transfers, not expenses**, so spending is never counted twice. Bank statement amounts can override the computed total |
| Bills | Variable bills (electricity/water/gas, with units), fixed bills (rent/internet, created each cycle automatically), prepaid recharges (validity tracking), LPG (predicts the next booking), autopay (warns if no debit shows up) |
| Insurance | Premiums and renewals with alerts 30, 7 and 1 day before |
| Reminders | Local notifications for every due item, with **Pay now / Mark paid / Snooze** actions |
| Payments | UPI hand-off (`upi://pay`) to any UPI app. The app then asks whether the payment succeeded, because UPI apps don't report the result back |
| Household | Members, who-owes-whom, simplified settle-up. A household head can hold back, merge or discard edits from a phone, a day or one entry |
| Insights | A *financial health* check (below), 12 months of spending (with a second bar for money invested) and the change on the month before, ranked category bars (tap one to open its entries), savings trend, daily heat-calendar, card spend, debt payoff projection, and a *Tax* view. The sparkles button opens the assistant |
| Goals and retirement | Hub → *Goals and retirement*. **Retirement planner:** the money needed at the age you choose (in the rupees of that day and in today's), what you have and what it grows to, the monthly saving that closes any gap, how long the money lasts if it falls short, the answer under weaker and stronger returns, and a table of the corpus and saving by retirement age. It works month by month with spending rising at inflation, not a rule of thumb, and every assumption (inflation, returns, plan-to age, pension) is visible and editable. **Goals:** emergency fund, education, home, vehicle, wedding, travel or your own, each with a cost in today's money, a date and what it takes a month; an investment can count towards one goal or be split across several by percent. Optional **monthly reminders** per goal (off by default, and none for a goal that needs nothing). A **safety-net check** shows how many months of spending the emergency fund covers, life cover against yearly income, and whether every member has health cover. Estimates, not advice. See `docs/PLANNING_PLAN.md` |
| Risk check | Hub → *Risk check*. What could hurt the household's finances, from what the app already holds: how much hangs on one income or one share; what a **35% fall in shares** would cost in rupees (and do to the retirement plan); money needed soon that sits in shares; overdue payments and premiums that could lapse; EMIs if income fell 30%; a missing vehicle or home policy that a loan implies; missing nominees; retirement and goal shortfalls. Each finding shows the figures, why it matters and what to do. No single score, and the screen lists what it **can't see** (bank balances, property, employer cover, a will). Source: `src/domain/risks.ts` |
| Learn | Hub → *Learn*. 16 short, evergreen lessons (saving, emergency fund, insurance, financial risks, EMIs and cards, inflation, compounding, SIPs, asset classes, gold, retirement, EPF/PPF/NPS, UPI fraud, tax regimes) and a glossary, all offline. Each lesson can show a "Where you stand" line from your own entries, and the ones about what the app finds at risk are suggested first. Education, not product advice |

**Finding things.** The bottom bar is Home · Activity · ＋ · Plan · Insights. Everything else lives in the *hub*: tap your initial at the top of Home. A walk-through of every screen and how to use it is in [`docs/FEATURES.md`](docs/FEATURES.md).

## Data storage

- SQLite with **SQLCipher**. The 256-bit key is generated on first launch and kept in the Android Keystore (`expo-secure-store`).
- Money is stored as **integer paise**. Calendar dates are local `YYYY-MM-DD` strings.
- **Sync clock.** `createdAt` / `updatedAt` / `deletedAt` and sync marks are UTC on a server-corrected clock: every cloud response's `Date` header tells the phone how far its own clock is off, and edits are stamped with phone time plus that correction (also offline, using the last known one). So a phone with a wrong clock can't win "newest edit" conflicts it shouldn't. Stamps never go backwards on a phone. When something was *spent* (`occurredAt`, "today") stays phone time, which is what the user sees. Source: `src/domain/clock.ts`.
- Every row has `id` (UUID v7), `createdAt`, `updatedAt`, `deletedAt` (soft delete, so deletions sync), `deviceId` and `scope` (`personal` | `household`).
- Schema lives in `src/db/schema.ts` and migrations are append-only (`PRAGMA user_version`).

## Phone-to-phone sharing

1. **Pair once:** Hub → *Family phones* → *Show QR* on one phone, *Scan QR* on the other. The QR carries a household AES key, and both phones show the same fingerprint. If the showing phone uses cloud sync, the joining phone turns it on as well, and nothing else needs setting up.
2. **Send:** builds the household rows changed since the last send to that phone, gzips them, encrypts them with **AES-256-GCM** (household id as associated data) and opens the share sheet (WhatsApp, Nearby Share, Bluetooth…).
3. **Receive:** *Receive*, then pick the `.emx` file.
4. **Merge:** rows changed on only one side are applied, and tombstones carry deletions. Re-importing the same file is a no-op. All timestamps are UTC ISO-8601.
5. **Conflicts** (the same entry changed on both phones since the last sync). You choose the policy in Sync:
   - **Ask me** (default): both versions are shown side by side and you keep mine or use theirs, per entry or for all. *Keep mine* re-stamps the entry so it wins on the other phone after your next send.
   - **Newest edit:** the later UTC timestamp wins, with `deviceId` as tie-break. The import warns if the sender's clock looks ahead.
   - **File wins:** the opened file overwrites this phone. Opening an *old* file undoes newer edits.

Rows marked **private** never leave the phone.

## Optional cloud sync (Supabase)

Off by default. When a phone turns it on (Sync → *Sync through the cloud*, or automatically when it scans the QR of a phone that uses it), household entries sync through the cloud without files:

- **The server can't read your data.** Each household record (one expense, one loan…) is one server row, sealed on the phone with AES-256-GCM under the household key. The household key never leaves the paired phones.
- **One sequence number for the family.** Every saved record takes the next number of the household's counter (`emx_spaces.head_seq`). Each phone remembers how far it has read, so *"anything new?"* is one tiny request, and syncing downloads only the records saved after that point: never a whole database, however old the household gets.
- **Conflicts are detected exactly, without clocks.** A phone uploads an edit together with the number of the version it edited. If someone else saved that record in between, the server refuses it, the phone downloads the other version and applies your conflict policy (Ask me / Newest edit / File wins), then uploads again. Nothing is silently overwritten. "Newest edit" compares edit times on the server-corrected clock (see Data storage).
- **Only changes are uploaded.** The phone keeps, per record, the version it last synced (`cloud_records`); a record is uploaded only when it was changed on this phone since. Records received from family phones are never echoed back.
- **When it syncs:** on app start (while the lock screen is up; after unlock a short "Getting your family's latest entries" screen waits for it, 8 s at most), when the app returns to the foreground, about 10 s after an edit, every 30 s while the app is open, and when you tap *Sync now*. Syncing pauses while a shared screenshot is scanned and approved, then resumes. Nothing runs while the app is closed.
- **What the server can see:** an id for the household and one for each record (both HMACs under the household key: it can't tell a loan from an expense), sequence numbers, sizes and write times. Not amounts, payees or names. Only phones holding the household key can read or write the household's records (a write token derived from it; the server stores its hash).

Setup:

1. Create a Supabase project and run `supabase/migrations/20261010000000_emx_records.sql` (family sync and backup entries), `20261008000000_emx_vault.sql` (backup header) and `20261011000000_emx_space_delete.sql` (deleting a backup) in the SQL editor, or `supabase db push`. The older `20261002000000_emx_cloud_sync.sql` (bundle mailbox) is no longer used by the app.
2. Give the build the project URL and the **publishable / anon** key (never the `service_role` / secret key). They are compiled into the APK; nothing is fetched at runtime:
   - **Local builds:** `cp .env.example .env.local` and fill it in. The file is git-ignored.
   - **GitHub Actions:** the build job uses the `DEV` environment (**Settings → Environments → DEV**). Add `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` there as variables (they end up in the APK anyway, so they aren't secret), or add one secret `APP_ENV` holding the same lines as `.env.local`. If both are set, the separate values win. Repository-level secrets and variables still work too.

   Without them, the cloud option is hidden. A test fails the build if a secret / service_role key is set.

The anon key ships inside the APK, so anyone can call the functions. Without the household key they can neither read nor write a household's records.

## Household head and review

When a phone sends bad data, the household doesn't have to take it. Source: `src/domain/sync/holds.ts`, `src/services/holds.ts`.

- **Damaged entries are never stored.** Every phone checks each entry it receives against the column types (`src/domain/sync/validate.ts`): an amount that isn't a whole number, a missing date, an unknown transaction type. A failing entry is **set aside** on that phone instead of being applied, so it can't break a screen.
- **One phone is the household head.** Hub → *Household head and review*: any phone can take the role while nobody has it, and the head can hand it to another phone. If two phones claim it before syncing, the earlier claim wins on every phone.
- **The head can hold edits back:** everything from one phone, everything saved on one day (by one phone or by all), or a single entry. Every phone then sets matching entries aside, including ones it already applied. In that case it shows the version the edit replaced again, kept for 90 days for this purpose, or hides the entry if it was new.
- **The head decides:** *Merge* applies the entries on every phone, *Discard* keeps them aside for good. This works per entry or for a whole rule. Damaged entries can only be discarded. Everyone sees what is waiting and who is reviewing it.
- **Nothing is deleted or rewritten on the server.** Each phone only decides what it shows, from the same rules. The phone whose entries are held keeps them. If they are discarded, its user is asked to **delete them** or **separate this phone** (it leaves with all its data as a household of its own).
- **The head role is kept by the app, not the server.** The server can't read anything, so it can't check roles: every phone ignores rules and head changes that the current head didn't make. A modified app could ignore them too.
- **Removing a phone** is enforced with cryptography, not just by the app (`src/services/rotation.ts`, `src/domain/sync/grant.ts`). Every phone has an X25519 key pair (the private half stays in the Keystore) and publishes the public half. The head creates a new household key, seals it to each remaining phone's public key and uploads these grants under the old key, then switches to the new key. That is a new cloud space, so the head uploads everything there. The other phones open their grant on their next sync and follow. The removed phone can read the grants but not open them: it keeps what it already had, receives nothing new, and turns cloud sync off. Requires cloud sync; with files only, separate and pair again by QR.
  - Before removing, the head sees exactly which phones get the new key. A phone record is only as trustworthy as the phone that published it, so a modified app on the phone being removed could have planted a fake one. Remove anything you don't recognise too.
  - A phone that missed the new key (older app version, or no key published yet) pairs again by QR, in person. The head never reads the old space again, because the removed phone can still write to it.
  - The old space stays on the server, unread. Removing it is left for later: phones that haven't switched yet still need their grant from it.

## Optional cloud backup (password-encrypted)

Off by default. Hub → *Backup and export* → *Cloud backup* keeps a copy of **everything on the phone, private entries included**, on the same Supabase project, so a lost or replaced phone can be restored. It is separate from household cloud sync and works without pairing.

- **Password stays on the phone.** A key is derived from it on the phone (PBKDF2-SHA256, 300k rounds, random salt). Neither the password nor any key is sent or stored on the server. The derived key is kept in the Keystore so background backups don't ask for the password; the password itself is never saved.
- **Per entry, like family sync.** Each entry (expense, loan, card…) is one server row in the backup's own space (`emx_records`), sealed with AES-256-GCM under a random **data key**. Only entries changed on this phone are uploaded, and only entries newer than this phone's read position are downloaded, so the backup never re-sends your whole history and a new phone never downloads one giant file.
- **Header.** A small sealed header (`emx_vaults`, found by the recovery code) holds the data key, a write token and the household info, sealed with the password key. **Changing the password re-seals only the header**: no entry is re-uploaded, and other phones keep syncing entries; they ask for the new password once, only to keep the household info current.
- **Recovery code.** Each backup gets a random 24-character code (`XXXX-XXXX-…`, 120 bits). The server finds the backup by this code, never by the password, so equal passwords never collide and the server can't be probed with password guesses. Restoring on a new phone needs the code **and** the password. Forget the password and the backup cannot be opened by anyone.
- **What the server stores:** the code, salt, round count and sealed header (`emx_vaults`), and the backup's sealed entries with their sequence numbers (`emx_records`). Writing needs tokens that only phones which opened the backup have (the server keeps hashes).
- **When it runs:** on unlock, about 10 s after an edit, when the app comes back, on *Back up now*, and a one-request check every 30 s while the app is open (which also sends anything left over from being offline). Between your own phones the newest edit wins.
- **Turn off:** forgets the keys on this phone; *delete from cloud* also removes the header and every entry.
- **Restoring brings the family back too.** The header holds the household id, name and key, which member is "me", and whether household cloud sync was on. A new phone (welcome screen → *Restore from cloud backup*) rejoins the household and turns on cloud sync with no QR scan and no onboarding. A phone already paired with others in a different household keeps its household and only gets the data. A phone rewrites the header's household info only when its own household changes.
- **Older backups** (one encrypted snapshot) are upgraded on their next sync or restore: the snapshot is merged, then every entry is uploaded once.

Setup: run `supabase/migrations/20261008000000_emx_vault.sql`, `20261010000000_emx_records.sql` and `20261011000000_emx_space_delete.sql` (see cloud sync setup above).

## Financial health and the optional on-device assistant

**Financial health** (Insights) is plain code, so it works on every phone. It shows the savings rate and EMIs as a share of income (both averaged over the last 3 complete months), credit card utilisation, and this month's budgets. Each is rated good / watch / risk against common thresholds: saving 20%+, EMIs ≤30% (≤50% at most), utilisation ≤30%. Source: `src/domain/health.ts`.

**Assistant (optional model pack).** Hub → *Assistant* downloads Google's Gemma 4 E2B (about 2.6 GB, SHA-256 verified) into app-private storage. The LiteRT-LM runtime ships in the APK through [`expo-ai-kit`](https://github.com/saidkaban/expo-ai-kit) and adds about 21 MB. Removing the pack frees the space. Questions and data never leave the phone; the download is the only network use.

How answers stay honest:
- The model never sees the database. It calls **read-only tools** (`src/domain/assistant/tools.ts`, with `retirement`, `goals`, `safety_net` and `risks` in `planningTools.ts`; "what if I retire at 55?" is worked out in code, not by the model) that run the same domain code as the screens and return pre-formatted figures (`"₹12,400"`, `"34%"`). No tool can write, pay or send anything.
- **Number check** (`grounding.ts`): every number in a reply must appear in a tool result, the question, or an earlier verified answer. If it doesn't, the model is asked once more with the bad numbers named. If it still fails, the app shows the tool figures directly instead of the model's text (`answer.ts`).
- Payee names and notes are clipped and marked as data in the system prompt (prompt-injection guard). The prompt also rules out specific investment, insurance and tax recommendations.
- The model is unloaded after 2 minutes idle and whenever the app goes to the background, freeing about 1.5 GB.

Device gate: hidden below 4 GB RAM and on emulators. Phones with 4–6 GB get a "will be slow" warning.

## Home screen: shortcuts and widgets

- **Shortcuts:** long-press the app icon for **Expense, Scan, Dues, Ask**. Each can also be dragged onto the home screen as its own icon. They appear right after install.
- **Quick add widget:** long-press the home screen → Widgets → ExpenseMonster → *Quick add*. It's a resizable bar with **Expense / Income / Scan** buttons; the logo opens the app. It shows no amounts.
- **Spent today, This month, Due soon widgets** (same menu). *Spent today* (2×1) shows today's spending. *This month* (4×2) shows today, the period's spending, money in and the share of the budget used. *Due soon* (4×2) lists the next three bills, EMIs and card payments. They follow the budget period set in the app, are refreshed whenever the app runs, and redraw from a stored snapshot every 30 minutes, so "today" turns over without opening the app.

The shortcuts and Quick add are deep links on `expensemonster://`, so Expo Router opens the screen and the app lock still covers it. **The other three widgets show amounts, and home-screen widgets sit outside the app lock and screenshot blocking.** With *Hide amounts* on (the eye on Home, or hub → App lock and privacy) every amount on them is masked as `₹ ••••` and none is written to the widget (`src/domain/widgets.ts`). Quick add and the shortcuts are generated at prebuild by `plugins/withAndroidShortcuts.js` and `plugins/withAndroidWidget.js`; the other three widgets are the local module `modules/home-widgets`. Icons come from `assets/source/render-glyphs.sh`.

## Security

- App lock: biometrics and/or a 6-digit PIN. The PIN is stored as a salted PBKDF2 hash in the Keystore. Auto-lock timeout is configurable, and you can opt in to an erase after 10 wrong PINs.
- `FLAG_SECURE` blocks screenshots and the recent-apps preview. You can turn it off.
- Nothing is sent over the network unless you turn on cloud sync (end-to-end encrypted household rows) or cloud backup (everything, encrypted with your password). ML Kit's bundled model works offline.
- Raw SMS text is never kept: imported messages sit in app-private files only until parsed, then are deleted; only the parsed fields plus a hash are stored. Only the last 4 digits of cards and accounts are kept. Captured screenshots are deleted after approval by default.
- Backups are encrypted with your passphrase (PBKDF2-SHA256 → AES-GCM). CSV export escapes formula characters.

## Build and run

Needs Node 20+, and for local builds the Android SDK and JDK 17. Expo Go won't work because ML Kit and SQLCipher are native code.

```bash
npm install
npx expo run:android            # dev build on a connected phone / emulator
# or with EAS (cloud build):
npx eas-cli@latest build -p android --profile development   # dev client
npx eas-cli@latest build -p android --profile preview       # sideloadable APK
npx eas-cli@latest build -p android --profile play          # Play Store bundle (AAB)
```

### Production APK via GitHub Actions

`.github/workflows/android-release.yml` builds the production APK on GitHub. Push a tag (`git tag v1.0.1 && git push origin v1.0.1`) and the APK is attached to a GitHub Release. You can also run the workflow manually from the Actions tab (artifact only).

**Set a signing key before relying on it.** Without one, each build gets a different debug signature. Android then refuses to update, and uninstalling deletes all on-phone data. One-time setup:

```bash
keytool -genkeypair -v -keystore expensemonster.keystore -alias expensemonster -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 expensemonster.keystore   # → secret ANDROID_KEYSTORE_BASE64
```
In **Settings → Environments → DEV**, add the secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`, plus `ANDROID_KEY_ALIAS` (`expensemonster`; a secret or a variable). `ANDROID_KEY_PASSWORD` is only needed if your key has its own password; keystores made by current `keytool` (PKCS12) use the keystore password for both. The *Check build configuration* step on each run shows which values are missing or wrong. Back up the keystore: if you lose it, you can never update the installed app.

## Checks

```bash
npm run typecheck   # tsc
npm run lint        # eslint (expo config)
npm test            # jest: domain logic (EMI, card cycles, bills, parsers, sync crypto/merge…)
```

## Project layout

```
src/app/            expo-router screens ((tabs)/ Home · Activity · Plan (route /dues) · Insights, plus flows; hub.tsx is the hub)
src/domain/         pure TypeScript business logic + tests (no React / native imports)
  parsers/          bank SMS + screenshot / bill OCR parsers
  sync/             bundle format, AES-GCM envelope, merge rules
src/db/             schema, migrations, SQLCipher client, repository, in-memory store
src/data/           app actions (mark paid, captures…) and React hooks
src/services/       OCR, pasted-SMS capture, notifications, UPI, sync/backup, secure storage
src/ui/             theme, components, charts, forms
```

## Known limitations

- Native features (OCR, biometrics, notifications, UPI, SQLCipher) have to be tested on a device. CI covers the domain logic and type/lint checks only.
- OCR and SMS parsing are heuristic. That is why everything goes through Review. Bank SMS formats change, so add new samples to `src/domain/__tests__/sms.test.ts` when one isn't recognised.
- Without cloud sync, sync is manual (file based). With it, changes arrive within about 30 s while the app is open, not while it is closed.
- Receiving `.emx` files works through *Receive*. The app only registers for shared images so it doesn't clutter every share sheet.
