import type { HealthMetric, HealthStatus } from './health';
import type { SafetyMetric } from './checkup';
import { formatINR, type FormatOptions, type Paise } from './money';
import { deflate, growSavings, inflate } from './planning';

/**
 * Money lessons (docs/PLANNING_PLAN.md §6). Short, evergreen, offline. Nothing here quotes a tax rate,
 * a slab, or a rate the government revises: those go stale, and the app has the Tax screen for them.
 * Every figure that comes from arithmetic is worked out below by the same functions the planner uses,
 * so a lesson can't disagree with the app. General education, never a product recommendation.
 */

export const LESSON_IDS = [
  'pay-yourself-first',
  'emergency-fund',
  'tax-regimes',
  'term-insurance',
  'health-insurance',
  'financial-risks',
  'emis',
  'credit-cards',
  'inflation',
  'compounding',
  'sip-and-falls',
  'asset-classes',
  'gold',
  'how-much-is-enough',
  'epf-ppf-nps',
  'upi-fraud',
] as const;
export type LessonId = (typeof LESSON_IDS)[number];

export type LessonGroup = 'basics' | 'protect' | 'debt' | 'grow' | 'retire' | 'safe';

export const LESSON_GROUPS: { id: LessonGroup; label: string }[] = [
  { id: 'basics', label: 'Money basics' },
  { id: 'protect', label: 'Protect yourself' },
  { id: 'debt', label: 'Borrowing' },
  { id: 'grow', label: 'Growing money' },
  { id: 'retire', label: 'Retirement' },
  { id: 'safe', label: 'Stay safe' },
];

export const LEARN_DISCLAIMER = 'General education, not financial, tax or legal advice. Rules and rates change, so check the current ones before acting.';

/** What the app knows about the household, so a lesson can show the reader's own numbers. */
export interface LearnContext {
  /** What the app measures, by key: savings_rate, emi_to_income, card_utilisation, emergency_fund, life_cover, health_cover. */
  metrics: Record<string, { value: string; status: HealthStatus; reason: string } | undefined>;
  /** Usual monthly spending, loan EMIs included. */
  monthlySpend: Paise | null;
  /** One sentence on the retirement plan, if there is one. */
  retirement: string | null;
  /** The risk check in a sentence or two (describeRisks), if it was worked out. */
  risks?: string | null;
  money: (p: Paise, opts?: FormatOptions) => string;
}

export function buildLearnContext(health: HealthMetric[], safety: SafetyMetric[], monthlySpend: Paise | null, retirement: string | null, money: LearnContext['money'], risks: string | null = null): LearnContext {
  const metrics: LearnContext['metrics'] = {};
  for (const m of [...health, ...safety]) metrics[m.key] = { value: m.value, status: m.status, reason: m.reason };
  return { metrics, monthlySpend, retirement, money, risks };
}

/** A metric the app could actually measure (not "unknown"). */
const known = (c: LearnContext, key: string) => {
  const m = c.metrics[key];
  return m && m.status !== 'unknown' ? m : null;
};

export interface Lesson {
  id: LessonId;
  group: LessonGroup;
  title: string;
  /** One line on the list. */
  hook: string;
  /** Short paragraphs, in order. */
  points: string[];
  tryThis?: { label: string; href: string };
  /** The metric this lesson is about: when it is at risk or worth watching, the lesson is suggested first. */
  watch?: string;
  /** The reader's own numbers, or null when there is nothing to say yet. */
  standing?: (c: LearnContext) => string | null;
}

// ── figures worked out, not typed ─────────────────────────────────────────────

/** To the nearest whole rupee, in paise: an example's figure shouldn't show stray paise. */
const whole = (paise: number): Paise => Math.round(paise / 100) * 100;
const compact = (paise: number) => formatINR(whole(paise), { compact: true });
// Rounded, not left to formatINR: its `decimals: 'never'` drops the paise, so ₹49,696.90 would read ₹49,696.
const rupees = (paise: number) => formatINR(whole(paise), { decimals: 'never' });

const SIP = 5_000_00;
const sipGrows = (years: number) => growSavings({ start: 0, monthly: SIP, ratePa: 10, months: years * 12 });
/** The example in "Compounding": ₹5,000 a month at 10%, for 20 years and for 10. */
export const COMPOUNDING = {
  monthly: SIP,
  twenty: { grows: sipGrows(20), paid: SIP * 240 },
  ten: { grows: sipGrows(10), paid: SIP * 120 },
};
/** The example in "Inflation": 6% for 12 years. */
export const INFLATION = { ratePa: 6, years: 12, hundred: inflate(100_00, 6, 12), lakhToday: deflate(1_00_000_00, 6, 12) };

export const LESSONS: Lesson[] = [
  {
    id: 'pay-yourself-first',
    group: 'basics',
    title: 'Pay yourself first',
    hook: 'Save when the money arrives, not from what is left.',
    points: [
      'Money left at the end of the month is usually money already spent. Move your saving out on salary day, before anything else can claim it.',
      'Make it automatic: a standing instruction or a SIP on the day after salary arrives. Saving that needs a decision each month gets skipped.',
      'Aim for a share of income, not a fixed rupee amount, so saving grows when your pay does. 20% is a common target, and any steady habit beats a big plan that does not last.',
      'Rules such as 50/30/20 are starting points. Rent and EMIs take very different shares in different cities, so adjust them to your life.',
    ],
    tryThis: { label: 'Set a monthly budget', href: '/dues?view=budgets' },
    watch: 'savings_rate',
    standing: (c) => {
      const m = known(c, 'savings_rate');
      return m ? `Your savings rate is ${m.value}. ${m.reason}` : null;
    },
  },
  {
    id: 'emergency-fund',
    group: 'basics',
    title: 'Keep an emergency fund',
    hook: 'Months of spending you can reach in a day, kept for bad luck.',
    points: [
      'A job loss, a hospital bill or a car repair should not force you to break investments or borrow at high interest. An emergency fund is the shock absorber.',
      'A common target is 6 months of spending, loan EMIs included, because EMIs fall due whatever happens. Aim for 9 to 12 months if only one person earns or income is irregular. 3 months is the least.',
      'Keep it where you can reach it the same day and where it cannot fall in value: a savings account, a liquid fund or a short fixed deposit. Not shares, and not gold.',
      'Use it only for real emergencies, then refill it before going back to other goals.',
    ],
    tryThis: { label: 'Add an emergency fund goal', href: '/goals/new?kind=emergency' },
    watch: 'emergency_fund',
    standing: (c) => {
      const m = known(c, 'emergency_fund');
      if (m) return `Your emergency fund covers ${m.value}. ${m.reason}`;
      return c.monthlySpend ? `Your usual spending is ${c.money(whole(c.monthlySpend))} a month, so 6 months would be ${c.money(whole(c.monthlySpend * 6))}.` : null;
    },
  },
  {
    id: 'tax-regimes',
    group: 'basics',
    title: 'Old or new tax regime',
    hook: 'Neither is always cheaper. Compare with your own figures.',
    points: [
      'There are two ways to work out your income tax. The new regime has lower rates and allows almost no deductions. The old regime has higher rates and allows deductions such as home-loan interest, insurance premiums and some savings.',
      'Which is cheaper depends on how much you can actually claim, so compare both with your own numbers each year, not once.',
      'Do not buy a product just to save tax. A policy or lock-in that does not fit your needs costs more than the tax it saves.',
      'Salaried people usually tell their employer which regime to use at the start of the year, and can often switch when they file. Check the current rules.',
    ],
    tryThis: { label: 'See your deductions', href: '/tax' },
  },
  {
    id: 'term-insurance',
    group: 'protect',
    title: 'Term insurance, simply',
    hook: 'Cover for the people who depend on your income.',
    points: [
      'Term insurance pays your family a lump sum if you die during the term. It pays nothing if you outlive it, which is why it costs far less than other life policies.',
      'Who needs it: anyone whose death would leave others without income, or with debts to pay. With no dependants you may not need it.',
      'How much: planners often suggest 10 to 15 times your yearly income, more if you have loans, less if you have large savings.',
      'Policies that mix insurance with saving (endowment, money-back) usually give you less cover and a lower return than buying term insurance and investing the difference.',
      'Be exact about health, smoking and income when you apply. A claim can be refused if something was left out.',
    ],
    tryThis: { label: 'Add a policy', href: '/policy/new' },
    watch: 'life_cover',
    standing: (c) => {
      const m = known(c, 'life_cover');
      return m ? `Your life cover: ${m.value}. ${m.reason}` : null;
    },
  },
  {
    id: 'health-insurance',
    group: 'protect',
    title: 'Health insurance before you need it',
    hook: 'One hospital stay can use up years of savings.',
    points: [
      'Medical costs rise faster than prices in general. A cover that looks big today shrinks in real terms, so review the amount every few years.',
      'Buy early. Premiums rise with age, and illnesses you already have are usually excluded for a waiting period of a few years.',
      'A family floater covers everyone under one amount; individual plans give each person their own. A super top-up adds a large amount above a deductible for a small premium, which is often better value than a bigger base plan.',
      'Read three things before buying: the room-rent limit, any co-payment, and the waiting periods. They decide how much of a bill you pay yourself.',
      'Cover from an employer usually ends with the job. Keep a policy of your own, especially for your parents.',
    ],
    tryThis: { label: 'Add a policy', href: '/policy/new' },
    watch: 'health_cover',
    standing: (c) => {
      const m = known(c, 'health_cover');
      return m ? `Your health cover: ${m.value}. ${m.reason}` : null;
    },
  },
  {
    id: 'financial-risks',
    group: 'protect',
    title: 'Know your financial risks',
    hook: 'Name what could go wrong before it does.',
    points: [
      'A financial risk is anything that can take money away or stop it arriving: losing income, a hospital bill, a fall in the market, a loan you can no longer pay, or prices rising faster than your savings.',
      'You cannot remove them, but you can decide how each is handled: keep a cushion, insure what you could not afford to lose, spread what you invest, and match each investment to when you need the money.',
      'Insure against what would ruin you, not against small losses: health, life if others depend on your income, and anything the law or a lender requires, such as a vehicle.',
      'Test the plan against a bad year, not an average one. Ask what happens if income falls by a third, or if shares fall by a third just before you need the money.',
      'A clean check is not a clear future. The risk check can only see what you have entered, and lists at the bottom what it cannot see.',
    ],
    tryThis: { label: 'Open the risk check', href: '/risks' },
    standing: (c) => c.risks ?? null,
  },
  {
    id: 'emis',
    group: 'debt',
    title: 'How much EMI is too much',
    hook: 'The share of income that goes to loans decides how much room you have.',
    points: [
      'Add up every EMI, including card purchases converted to EMI, and divide by your monthly income. That share is what lenders look at, and what stretches you.',
      'Under 30% is comfortable. Between 30% and 50% leaves little room for anything new. Above 50%, most lenders treat you as overstretched.',
      'A reducing-balance loan charges interest on what you still owe, so prepaying early saves the most. Check for prepayment charges first.',
      'Borrowing makes sense for things that last or that earn, such as a home or an education. Borrowing for things that lose value, or for daily spending, costs more than it gives.',
      'A "no-cost EMI" on a card still carries GST on the interest and any processing fee.',
    ],
    tryThis: { label: 'Add a loan', href: '/loan/new' },
    watch: 'emi_to_income',
    standing: (c) => {
      const m = known(c, 'emi_to_income');
      return m ? `EMIs take ${m.value} of your income. ${m.reason}` : null;
    },
  },
  {
    id: 'credit-cards',
    group: 'debt',
    title: 'Credit cards without the trap',
    hook: 'Pay the full bill and a card costs nothing. Pay the minimum and it costs a lot.',
    points: [
      'Paying the full statement amount by the due date means no interest. Paying only the minimum leaves the rest to attract interest, often around 3% a month, which is over 40% a year.',
      'Once you carry a balance, interest usually runs from the purchase date and the interest-free period is lost. Pay in full, even if that means spending less next month.',
      'Using more than about 30% of your limit can lower your credit score. Spread spending across cards, or ask for a higher limit, rather than running close to the limit.',
      'Cash withdrawals on a card cost a fee and interest from day one.',
      'Your credit score (300 to 900) rises with a record of paying on time and falls with missed payments. Set reminders, or autopay for at least the minimum, so a due date is never missed.',
    ],
    tryThis: { label: 'Add a card', href: '/card/new' },
    watch: 'card_utilisation',
    standing: (c) => {
      const m = known(c, 'card_utilisation');
      return m ? `Your cards are ${m.value} used. ${m.reason}` : null;
    },
  },
  {
    id: 'inflation',
    group: 'grow',
    title: 'Inflation: the quiet cost',
    hook: 'Prices rise every year, so money that only sits still gets poorer.',
    points: [
      `At ${INFLATION.ratePa}% a year, prices double in about ${INFLATION.years} years. ${rupees(100_00)} of groceries today costs about ${rupees(INFLATION.hundred)} then, and ${rupees(1_00_000_00)} today will buy what ${rupees(INFLATION.lakhToday)} buys now.`,
      'Divide 72 by the yearly rate to find the doubling time: 72 ÷ 6 = 12 years. This is the rule of 72, and it works for returns as well as for prices.',
      'A savings account often pays less than inflation, so its buying power slowly falls. Money you will not need for many years has to earn more than prices rise, or it shrinks.',
      'That is why the retirement planner shows long-term amounts twice: in the rupees of the day, and in today’s rupees so you can judge them.',
    ],
    standing: (c) => (c.monthlySpend ? `Your usual spending of ${c.money(whole(c.monthlySpend))} a month would cost about ${c.money(whole(inflate(c.monthlySpend, INFLATION.ratePa, 20)))} a month in 20 years at ${INFLATION.ratePa}% a year.` : null),
  },
  {
    id: 'compounding',
    group: 'grow',
    title: 'Compounding rewards starting early',
    hook: 'Returns earn returns, and time does most of the work.',
    points: [
      `${rupees(COMPOUNDING.monthly)} a month for 20 years at 10% a year grows to about ${compact(COMPOUNDING.twenty.grows)}, from ${compact(COMPOUNDING.twenty.paid)} put in.`,
      `Start 10 years later with the same ${rupees(COMPOUNDING.monthly)} a month and you reach about ${compact(COMPOUNDING.ten.grows)}: half the time, and less than a third of the result.`,
      'So an early start beats a bigger amount later. If you can only save a little now, start with that and raise it every year.',
      '10% is an assumption for the example, not a promise. Real returns vary a lot from year to year.',
    ],
  },
  {
    id: 'sip-and-falls',
    group: 'grow',
    title: 'SIPs, and living with falls',
    hook: 'Regular investing helps. It does not remove risk.',
    points: [
      'A SIP invests a fixed amount on a fixed date each month. When prices fall your money buys more units, and when they rise, fewer. Over years that smooths out the price you pay.',
      'A SIP does not promise a profit. It makes saving regular and takes timing guesses out of it.',
      'Shares fall, sometimes hard: in 2008 and again in early 2020, Indian share indices dropped by more than a third. A fall is only a loss if you sell, and stopping a SIP in a crash gives up the cheap units.',
      'So money you need within about 3 years does not belong in shares. Shares are for goals that are many years away.',
    ],
  },
  {
    id: 'asset-classes',
    group: 'grow',
    title: 'Where money can go',
    hook: 'Match the kind of investment to when you need the money.',
    points: [
      'Shares (equity) grow the most over long periods and swing the most. Debt (deposits, bonds, debt funds) is steadier and earns less. Gold tends to hold up when shares fall and pays no income. Property is large, slow to sell and costly to trade.',
      'Match the asset to the date. Needed in under 3 years: deposits or debt. 7 years or more away: shares can take a large share. In between, a mix.',
      'Do not put everything in one thing: one company, one property, one product. Spreading across kinds that do not move together limits the damage from any one of them.',
      'Look at the split once a year. If shares have grown to much more than you meant, move some back. That is called rebalancing.',
      'Past returns do not predict future ones, and anything promising high returns with no risk is a warning sign.',
    ],
    tryThis: { label: 'See your investments', href: '/investments' },
  },
  {
    id: 'gold',
    group: 'grow',
    title: 'Gold: a hedge, not a plan',
    hook: 'Useful in small amounts, and costly as jewellery.',
    points: [
      'Gold tends to hold its value when shares fall, which makes a small share of your money useful. It pays no interest or dividend, so its return comes only from the price rising.',
      'Jewellery is the costly way to hold it. Making charges and GST, often 10 to 25% on top of the metal’s price, are not recovered when you sell.',
      'Coins, bars, gold funds and digital gold avoid making charges, though each has its own costs and rules. Check how it is stored and how you would sell it.',
      'A common rule of thumb is a small share of your investments, such as 5 to 10%. Jewellery you wear is for wearing: do not count it as retirement money.',
    ],
    tryThis: { label: 'See your investments', href: '/investments' },
  },
  {
    id: 'how-much-is-enough',
    group: 'retire',
    title: 'How much is enough to retire',
    hook: 'Work it out month by month. Do not trust a rule of thumb.',
    points: [
      'Retirement money has to pay for every month of retirement while prices keep rising. Two things decide how much: how many years it must last, and how much of your spending is still there.',
      'Rules like "25 times yearly spending" were made for countries with lower inflation and shorter retirements. With Indian inflation and 30 years or more of retirement, many planners use a first-year draw nearer 3 to 3.5% than 4%.',
      'Plan to an age you are unlikely to outlive, such as 90. Running out is worse than leaving some behind.',
      'Three things move the answer: save more, retire later, spend less in retirement. Retiring 5 years later helps twice: 5 more years of saving and 5 fewer years to fund. The by-age table in the planner shows how fast the saving falls.',
      'The result rests on guesses about returns and inflation, so look at the range rather than one number, and revisit it every year.',
    ],
    tryThis: { label: 'Open the retirement planner', href: '/retirement' },
    standing: (c) => c.retirement,
  },
  {
    id: 'epf-ppf-nps',
    group: 'retire',
    title: 'EPF, PPF and NPS',
    hook: 'Three government-run ways to build a retirement base.',
    points: [
      'EPF is for salaried people. You and your employer put in a share of pay each month, and it earns a rate the government declares each year. Taking it out when you change jobs breaks the compounding, so leave it if you can.',
      'PPF is open to anyone. It has a 15-year term, a limit on how much you can put in each year, and a rate the government sets from time to time.',
      'NPS is a pension account invested in a mix of shares and debt, with low costs. Part of what you build must be used to buy an annuity at retirement, and withdrawals before then are limited.',
      'The rules, rates and tax treatment of all three have changed over the years. Check the current ones before relying on them, and record each under Investments so it counts towards your retirement.',
    ],
    tryThis: { label: 'Record an investment', href: '/investments/new' },
  },
  {
    id: 'upi-fraud',
    group: 'safe',
    title: 'Keep your money safe from fraud',
    hook: 'Most losses come from being tricked into approving, not from hacking.',
    points: [
      'You never need your UPI PIN, an OTP or your card’s CVV to receive money. Anyone asking for them, including someone who says they are from your bank, is a fraud.',
      'A "collect request" asks you to pay. If someone says they are sending you money and a request arrives, decline it.',
      'Never install a screen-sharing app (such as AnyDesk or TeamViewer) because someone on the phone asks you to. It lets them see and use your phone.',
      'Do not search for customer-care numbers. Use the one printed on your card or in the bank’s own app, because fake numbers show up in search results.',
      'If it happens, call your bank at once and report it on 1930, the national cyber-crime helpline, or at cybercrime.gov.in. Speed matters: money can sometimes be recovered in the first hours.',
    ],
    tryThis: { label: 'Check your app lock', href: '/settings' },
  },
];

/** Where a lesson opens. Typed, so a link to a lesson that doesn't exist fails the build. */
export const lessonHref = (id: LessonId) => `/learn/${id}`;

export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);

/** Lessons about what the app finds at risk or worth watching, at risk first: where to start reading. */
export function suggestedLessons(c: LearnContext, max = 3): Lesson[] {
  const rank = (l: Lesson) => {
    const s = l.watch ? c.metrics[l.watch]?.status : undefined;
    return s === 'risk' ? 0 : s === 'watch' ? 1 : null;
  };
  return LESSONS.map((l) => ({ l, r: rank(l) }))
    .filter((x): x is { l: Lesson; r: number } => x.r !== null)
    .sort((a, b) => a.r - b.r)
    .slice(0, max)
    .map((x) => x.l);
}

// ── glossary ──────────────────────────────────────────────────────────────────

export interface Term {
  term: string;
  meaning: string;
}

/** In alphabetical order. */
export const GLOSSARY: Term[] = [
  { term: 'Annuity', meaning: 'A regular income paid for life, or for a set time, in exchange for a lump sum.' },
  { term: 'Asset allocation', meaning: 'How your money is split between kinds of investment, such as shares, debt and gold. It drives your risk more than which fund you pick.' },
  { term: 'CAGR', meaning: 'Compound annual growth rate: the steady yearly rate that would take an investment from its starting value to its end value. It smooths out the ups and downs.' },
  { term: 'Co-payment', meaning: 'A share of every health claim that you pay yourself, such as 10%, in return for a lower premium.' },
  { term: 'Corpus', meaning: 'A lump sum set aside for a purpose, such as retirement.' },
  { term: 'Credit score', meaning: 'A number from 300 to 900, from bureaus such as CIBIL, that sums up how reliably you repay. Higher is better.' },
  { term: 'Credit utilisation', meaning: 'The share of your card limit that you are using. Staying under about 30% helps your score.' },
  { term: 'Deductible', meaning: 'On a super top-up health plan, the amount of a claim that you or your base policy pay before the top-up starts paying.' },
  { term: 'Demat account', meaning: 'An account that holds your shares and other securities in electronic form.' },
  { term: 'ELSS', meaning: 'Equity-linked savings scheme: a share-based mutual fund with a 3-year lock-in, which can count for a tax deduction under the old regime.' },
  { term: 'ETF', meaning: 'Exchange-traded fund: a fund whose units trade on the stock exchange like a share, often tracking an index.' },
  { term: 'Expense ratio', meaning: 'The yearly fee a fund charges, as a share of what you have invested in it. A small difference compounds into a large one over decades.' },
  { term: 'FD', meaning: 'Fixed deposit: money lent to a bank for a fixed time at a fixed rate.' },
  { term: 'FOIR', meaning: 'Fixed obligation to income ratio: your monthly EMIs as a share of your monthly income. Lenders use it to decide how much more you can borrow.' },
  { term: 'Index fund', meaning: 'A fund that simply copies an index such as the Nifty 50, usually at low cost.' },
  { term: 'Inflation', meaning: 'The rise in prices over time, which makes each rupee buy less.' },
  { term: 'KYC', meaning: 'Know your customer: the identity check needed to open bank, investment and insurance accounts.' },
  { term: 'Liquid', meaning: 'Easy to turn into cash quickly without losing value. A savings balance is liquid; a house is not.' },
  { term: 'Lock-in', meaning: 'A period when you cannot withdraw an investment, or can only do so with a penalty.' },
  { term: 'Mutual fund', meaning: 'A pool of many people’s money, run by a professional manager who invests it in shares, bonds or other assets. You own units of the pool.' },
  { term: 'NAV', meaning: 'Net asset value: the price of one unit of a mutual fund, worked out each day after markets close.' },
  { term: 'Net worth', meaning: 'What you own minus what you owe.' },
  { term: 'Nominee', meaning: 'The person named to receive the money from a policy, account or investment. Keep it up to date.' },
  { term: 'Premium', meaning: 'What you pay to keep an insurance policy running.' },
  { term: 'Real return', meaning: 'A return after taking off inflation. 9% a year with 6% inflation is about 2.8% real.' },
  { term: 'Rebalancing', meaning: 'Moving money back to your planned split after some investments have grown more than others.' },
  { term: 'Rule of 72', meaning: 'Divide 72 by a yearly rate to estimate how many years it takes to double. At 6%, about 12 years.' },
  { term: 'SIP', meaning: 'Systematic investment plan: a fixed amount invested on a fixed date each month, usually in a mutual fund.' },
  { term: 'Sum assured', meaning: 'The amount a life policy pays on death. On a health policy the matching term is sum insured: the most it pays in a year.' },
  { term: 'Term insurance', meaning: 'Life cover for a fixed period that pays your family only if you die within it. There is no payout at the end, which is why it costs little.' },
  { term: 'XIRR', meaning: 'Like CAGR, but for money put in on different dates, as in a SIP: the yearly return of your actual cash flows.' },
];
