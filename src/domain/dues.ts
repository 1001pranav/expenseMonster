import { autopayMissing, billerMeta, nextExpectedBillDate, prepaidStatus, predictNextLpg, viewBill } from './bills';
import { buildCardLedger } from './creditCard';
import { addDays, diffDays, todayYMD, type YMD } from './dates';
import { loanProgress, scheduleFor } from './emi';
import { formatINR, type Paise } from './money';
import { LATE_REPEAT_DAYS, oneOffMeta, oneOffSubtitle, oneOffTitle, viewOneOff } from './oneOffs';
import type { Bill, Biller, CardStatementOverride, CreditCard, Loan, OneOff, Policy, RecurringIncome, Transaction } from './types';

export type DueKind = 'emi' | 'lent' | 'card' | 'bill' | 'enter_bill' | 'prepaid' | 'lpg' | 'policy' | 'income' | 'autopay_check' | 'oneoff';
export type DueState = 'overdue' | 'due' | 'upcoming';

export interface DueItem {
  key: string;
  kind: DueKind;
  title: string;
  subtitle: string;
  amount: Paise | null;
  date: YMD;
  state: DueState;
  /** Route to open for details. */
  href: string;
  /** Entity the "Mark paid" action links to. */
  link: { type: 'loan' | 'card' | 'bill' | 'policy' | 'income' | 'biller' | 'oneoff'; id: string } | null;
  upiId: string | null;
  icon: string;
  /** Money coming in rather than going out. */
  incoming: boolean;
  /** Days before the due date to remind, when not the kind's usual ones (a one-time due's own choice). */
  remindOffsets?: number[];
}

export interface DuesInput {
  loans: Loan[];
  cards: CreditCard[];
  cardOverrides: CardStatementOverride[];
  billers: Biller[];
  bills: Bill[];
  policies: Policy[];
  incomes: RecurringIncome[];
  transactions: Transaction[];
  /** One-time payments and money borrowed or lent (optional: older callers and tests leave it out). */
  oneOffs?: OneOff[];
}

const live = <T extends { deletedAt: string | null }>(rows: T[]) => rows.filter((r) => !r.deletedAt);

export function linkedCount(transactions: Transaction[], type: Transaction['linkType'], id: string): number {
  return transactions.filter((t) => !t.deletedAt && t.status === 'confirmed' && t.linkType === type && t.linkId === id).length;
}

export function linkedTotal(transactions: Transaction[], type: Transaction['linkType'], id: string): Paise {
  return transactions
    .filter((t) => !t.deletedAt && t.status === 'confirmed' && t.linkType === type && t.linkId === id)
    .reduce((a, t) => a + t.amount, 0);
}

function stateFor(date: YMD, today: YMD, soonDays = 7): DueState {
  if (date < today) return 'overdue';
  return diffDays(date, today) <= soonDays ? 'due' : 'upcoming';
}

export function loanEmisPaid(loan: Loan, transactions: Transaction[], today: YMD = todayYMD()): number {
  // A card EMI is paid through the card's bill: count the instalments already billed.
  if (loan.cardId) return scheduleFor(loan).filter((r) => r.date <= today).length;
  if (loan.interestType === 'none' && loan.direction === 'lent') return 0;
  const paidAmount = linkedTotal(transactions, 'loan', loan.id);
  const byAmount = loan.emi > 0 ? Math.floor((paidAmount + 99) / loan.emi) : 0;
  return loan.paidBeforeTracking + byAmount;
}

/**
 * Everything payable (or receivable) up to `today + horizonDays`, plus anything overdue.
 * This single list drives the Dues tab, the Home "due soon" strip and local notifications.
 */
export function computeDues(input: DuesInput, today: YMD, horizonDays = 45): DueItem[] {
  const horizon = addDays(today, horizonDays);
  const tx = live(input.transactions);
  const items: DueItem[] = [];

  for (const loan of live(input.loans)) {
    // Card EMIs are billed on the card, whose bill already has its own due date and reminder.
    if (loan.closed || loan.cardId) continue;
    const schedule = scheduleFor(loan);
    const progress = loanProgress(schedule, loanEmisPaid(loan, tx, today), today);
    const next = progress.nextDue;
    if (!next || next.date > horizon) continue;
    const borrowed = loan.direction === 'borrowed';
    items.push({
      key: `loan:${loan.id}:${next.n}`,
      kind: borrowed ? 'emi' : 'lent',
      title: borrowed ? `${loan.name} EMI` : `${loan.name} repayment`,
      subtitle: `${next.n}/${schedule.length}${progress.overdueCount > 1 ? ` · ${progress.overdueCount} overdue` : ''}`,
      amount: next.emi,
      date: next.date,
      state: stateFor(next.date, today),
      href: `/loan/${loan.id}`,
      link: { type: 'loan', id: loan.id },
      upiId: loan.upiId,
      icon: borrowed ? 'trending-down' : 'trending-up',
      incoming: !borrowed,
    });
  }

  for (const card of live(input.cards)) {
    const ledger = buildCardLedger(card, tx, input.cardOverrides, today, undefined, live(input.loans));
    // One item per card: unpaid statements are summed (payments clear the oldest first anyway).
    const unpaid = ledger.cycles.filter((c) => c.status !== 'unbilled' && c.remaining > 0);
    if (unpaid.length) {
      const first = unpaid[0];
      const minDue = unpaid.reduce((a, c) => a + Math.min(c.minDue, c.remaining), 0);
      const emi = unpaid.reduce((a, c) => a + c.emi, 0);
      items.push({
        key: `card:${card.id}:${first.statementDate}`,
        kind: 'card',
        title: `${card.name} bill`,
        subtitle: `${unpaid.length > 1 ? `${unpaid.length} statements unpaid · min ${formatINR(minDue)}` : first.status === 'partly_paid' ? `Part paid · min ${formatINR(minDue)}` : `Min due ${formatINR(minDue)}`}${emi ? ` · includes EMI ${formatINR(emi)}` : ''}`,
        amount: unpaid.reduce((a, c) => a + c.remaining, 0),
        date: first.dueDate,
        state: stateFor(first.dueDate, today),
        href: `/card/${card.id}`,
        link: { type: 'card', id: card.id },
        upiId: null,
        icon: 'card',
        incoming: false,
      });
    }
  }

  const bills = live(input.bills);
  for (const biller of live(input.billers)) {
    if (!biller.active) continue;
    const meta = billerMeta(biller.type);
    const mine = bills.filter((b) => b.billerId === biller.id);

    if (biller.amountMode === 'prepaid') {
      const st = prepaidStatus(mine, biller.id, today);
      if (st.validUntil && st.validUntil <= horizon) {
        items.push({
          key: `prepaid:${biller.id}:${st.validUntil}`,
          kind: 'prepaid',
          title: `${biller.name} recharge`,
          subtitle: st.state === 'expired' ? 'Plan expired' : `Plan expires ${st.daysLeft === 0 ? 'today' : `in ${st.daysLeft} days`}`,
          amount: biller.fixedAmount,
          date: st.validUntil,
          state: stateFor(st.validUntil, today, 5),
          href: `/biller/${biller.id}`,
          link: { type: 'biller', id: biller.id },
          upiId: biller.upiId,
          icon: meta.icon,
          incoming: false,
        });
      }
      continue;
    }

    if (biller.amountMode === 'on_demand') {
      const p = predictNextLpg(mine.map((b) => b.billDate));
      if (p && p.nextDate <= horizon) {
        items.push({
          key: `lpg:${biller.id}:${p.nextDate}`,
          kind: 'lpg',
          title: `Book ${biller.name}`,
          subtitle: `Usually lasts ${p.averageDays} days`,
          amount: biller.fixedAmount,
          date: p.nextDate,
          state: stateFor(p.nextDate, today, 3),
          href: `/biller/${biller.id}`,
          link: { type: 'biller', id: biller.id },
          upiId: biller.upiId,
          icon: meta.icon,
          incoming: false,
        });
      }
      continue;
    }

    for (const bill of mine) {
      if (bill.status === 'draft' || bill.status === 'skipped') continue;
      const view = viewBill(bill, tx, today);
      if (view.state === 'paid' || bill.dueDate > horizon) continue;
      if (biller.autopay && !autopayMissing(biller, view, today)) {
        if (view.daysToDue < 0) continue;
      }
      const missing = autopayMissing(biller, view, today);
      items.push({
        key: `bill:${bill.id}`,
        kind: missing ? 'autopay_check' : 'bill',
        title: biller.name,
        subtitle: missing
          ? 'Autopay debit not seen — check'
          : biller.autopay
            ? 'Autopay'
            : view.paid > 0
              ? `Part paid ${formatINR(view.paid)}`
              : meta.label,
        amount: view.remaining,
        date: bill.dueDate,
        state: stateFor(bill.dueDate, today),
        href: `/biller/${biller.id}`,
        link: { type: 'bill', id: bill.id },
        upiId: biller.upiId,
        icon: meta.icon,
        incoming: false,
      });
    }

    if (biller.amountMode === 'variable') {
      const expected = nextExpectedBillDate(biller, mine, today);
      const hasOpen = mine.some((b) => b.billDate >= addDays(expected, -10));
      if (!hasOpen && expected <= addDays(today, 3)) {
        items.push({
          key: `enter:${biller.id}:${expected}`,
          kind: 'enter_bill',
          title: `Enter ${biller.name} bill`,
          subtitle: 'New bill expected',
          amount: null,
          date: expected,
          state: expected < today ? 'due' : 'upcoming',
          href: `/bill/new?billerId=${biller.id}`,
          link: { type: 'biller', id: biller.id },
          upiId: null,
          icon: meta.icon,
          incoming: false,
        });
      }
    }
  }

  for (const p of live(input.policies)) {
    if (!p.active || p.nextDueDate > horizon) continue;
    items.push({
      key: `policy:${p.id}:${p.nextDueDate}`,
      kind: 'policy',
      title: `${p.name} premium`,
      subtitle: p.autopay ? `${p.insurer} · autopay` : p.insurer,
      amount: p.premium,
      date: p.nextDueDate,
      state: stateFor(p.nextDueDate, today, 30),
      href: `/policy/${p.id}`,
      link: { type: 'policy', id: p.id },
      upiId: null,
      icon: 'shield-checkmark',
      incoming: false,
    });
  }

  for (const inc of live(input.incomes)) {
    if (!inc.active || inc.nextDate > horizon) continue;
    items.push({
      key: `income:${inc.id}:${inc.nextDate}`,
      kind: 'income',
      title: inc.name,
      subtitle: 'Expected income',
      amount: inc.amount,
      date: inc.nextDate,
      state: stateFor(inc.nextDate, today, 3),
      href: `/income/${inc.id}`,
      link: { type: 'income', id: inc.id },
      upiId: null,
      icon: 'wallet',
      incoming: true,
    });
  }

  for (const o of live(input.oneOffs ?? [])) {
    if (o.dueDate > horizon) continue;
    const item = oneOffDue(o, tx, today);
    if (item) items.push(item);
  }

  return items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/** A one-time due as a due item, or null once settled. Also used to open one that is beyond the horizon. */
export function oneOffDue(o: OneOff, transactions: Transaction[], today: YMD): DueItem | null {
  const v = viewOneOff(o, transactions, today);
  if (v.state === 'settled') return null;
  return {
    key: `oneoff:${o.id}`,
    kind: 'oneoff',
    title: oneOffTitle(o),
    subtitle: oneOffSubtitle(v),
    amount: v.remaining,
    date: o.dueDate,
    state: v.state,
    href: `/reminder/${o.id}`,
    link: { type: 'oneoff', id: o.id },
    upiId: o.kind === 'collect' ? null : o.upiId,
    icon: oneOffMeta(o.kind).icon.replace('-outline', ''),
    incoming: v.incoming,
    remindOffsets: Array.from(new Set([Math.max(0, o.remindDays), 0])).sort((a, b) => b - a),
  };
}

export interface Reminder {
  id: string;
  title: string;
  body: string;
  /** Local date + hour to fire. */
  date: YMD;
  hour: number;
  href: string;
  dueKey: string;
  /** Money coming in: offer "Mark received", not "Pay now". Goal reminders leave it out. */
  incoming?: boolean;
}

/** Reminder offsets (days before due) per kind. */
const OFFSETS: Record<DueKind, number[]> = {
  emi: [3, 0],
  lent: [0],
  card: [5, 1, 0],
  bill: [3, 0],
  enter_bill: [0],
  prepaid: [3, 0],
  lpg: [0],
  policy: [30, 7, 1],
  income: [0],
  autopay_check: [0],
  oneoff: [1, 0],
};

/** Turn dues into dated notifications, skipping any whose time has passed. Overdue items get one reminder today. */
export function computeReminders(dues: DueItem[], today: YMD, nowHour: number, max = 60): Reminder[] {
  const out: Reminder[] = [];
  for (const d of dues) {
    const amount = d.amount ? formatINR(d.amount) : '';
    if (d.state === 'overdue') {
      if (d.kind === 'oneoff') {
        // Keeps nagging until settled, even if the app isn't opened: today (or tomorrow), then 3, 7 and 14 days on.
        const first = nowHour < 19 ? today : addDays(today, 1);
        for (const n of LATE_REPEAT_DAYS) {
          out.push({ id: `${d.key}:late:${n}`, title: `Overdue: ${d.title}`, body: `${amount || 'Payment'} was due ${d.date}`, date: addDays(first, n), hour: 19, href: d.href, dueKey: d.key, incoming: d.incoming });
        }
        continue;
      }
      if (nowHour < 19) out.push({ id: `${d.key}:overdue`, title: `Overdue: ${d.title}`, body: `${amount || 'Payment'} was due ${d.date}`, date: today, hour: 19, href: d.href, dueKey: d.key, incoming: d.incoming });
      continue;
    }
    let reminded = false;
    for (const offset of d.remindOffsets ?? OFFSETS[d.kind]) {
      const date = addDays(d.date, -offset);
      const hour = 9;
      if (date < today || (date === today && nowHour >= hour)) continue;
      const when = offset === 0 ? 'today' : offset === 1 ? 'tomorrow' : `in ${offset} days`;
      out.push({
        id: `${d.key}:${offset}`,
        title: d.incoming ? `${d.title} expected ${when}` : `${d.title} due ${when}`,
        body: `${amount ? `${amount} · ` : ''}${d.subtitle}`,
        date,
        hour,
        href: d.href,
        dueKey: d.key,
        incoming: d.incoming,
      });
      reminded = true;
    }
    // A one-time due added on its due day after the 9:00 reminder: one this evening rather than none.
    if (!reminded && d.kind === 'oneoff' && d.date === today && nowHour < 19) {
      out.push({ id: `${d.key}:evening`, title: d.incoming ? `${d.title} expected today` : `${d.title} due today`, body: `${amount ? `${amount} · ` : ''}${d.subtitle}`, date: today, hour: 19, href: d.href, dueKey: d.key, incoming: d.incoming });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, max);
}
