import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { addDays, toDate, todayYMD } from '@/domain/dates';
import { computeDues, computeReminders } from '@/domain/dues';
import { computeGoalReminders } from '@/domain/goalReminders';
import { summarizeHoldings } from '@/domain/investments';
import { getState } from '@/db/store';
import { logFailure } from './diagnostics';

const CHANNEL = 'dues';
/** Goal reminders have their own channel: quieter than payment alerts, and mutable on their own in Android's settings. */
const GOALS_CHANNEL = 'goals';
const CATEGORY = 'due';
/** Money coming in (lent money, expected income): "Mark received" instead of "Pay now" / "Mark paid". */
const CATEGORY_IN = 'due-in';
export const ACTION_PAY = 'pay';
export const ACTION_PAID = 'paid';
export const ACTION_SNOOZE = 'snooze';

let configured = false;

export async function configureNotifications() {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Payment reminders',
      importance: Notifications.AndroidImportance.HIGH,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(GOALS_CHANNEL, {
      name: 'Goal reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: ACTION_PAY, buttonTitle: 'Pay now', options: { opensAppToForeground: true } },
    { identifier: ACTION_PAID, buttonTitle: 'Mark paid', options: { opensAppToForeground: true } },
    { identifier: ACTION_SNOOZE, buttonTitle: 'Snooze 1 day', options: { opensAppToForeground: false } },
  ]);
  await Notifications.setNotificationCategoryAsync(CATEGORY_IN, [
    { identifier: ACTION_PAID, buttonTitle: 'Mark received', options: { opensAppToForeground: true } },
    { identifier: ACTION_SNOOZE, buttonTitle: 'Snooze 1 day', options: { opensAppToForeground: false } },
  ]);
}

export async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/**
 * Ask for notifications the first time something with a due date is saved, when the reason is
 * obvious (first run no longer asks), then build the schedule at once.
 */
export async function askForReminders(): Promise<void> {
  try {
    if (await ensurePermission()) await rescheduleAll();
  } catch (e) {
    logFailure('reminders: permission request failed', e, 'warn');
  }
}

/**
 * Local notifications only: nothing leaves the phone. We cancel and rebuild the whole
 * schedule from current data after changes, which is simpler and safer than tracking
 * individual notification ids (Android keeps scheduled alarms across reboots).
 */
export async function rescheduleAll(): Promise<number> {
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return 0;
  const { tables, settings } = getState();
  const now = new Date();
  const today = todayYMD(now);
  const dues = computeDues(
    {
      loans: tables.loans,
      cards: tables.cards,
      cardOverrides: tables.card_overrides,
      billers: tables.billers,
      bills: tables.bills,
      policies: tables.policies,
      incomes: tables.incomes,
      transactions: tables.transactions,
      oneOffs: tables.one_offs,
    },
    today,
    60,
  );
  const reminders = computeReminders(dues, today, now.getHours());

  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const r of reminders) {
    const at = toDate(r.date, r.hour);
    if (at.getTime() <= now.getTime()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: {
        title: r.title,
        body: r.body,
        data: { href: r.href, dueKey: r.dueKey },
        categoryIdentifier: r.incoming ? CATEGORY_IN : CATEGORY,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }

  // Goals the user asked to be reminded about. No Pay now / Mark paid buttons (no category), and the tap
  // carries only where to go: a goal isn't a due.
  const goalReminders = computeGoalReminders({ goals: tables.goals, summaries: summarizeHoldings(tables.holdings, tables.trades, tables.transactions), today, nowHour: now.getHours() });
  for (const r of goalReminders) {
    const at = toDate(r.date, r.hour);
    if (at.getTime() <= now.getTime()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, data: { href: r.href } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: GOALS_CHANNEL },
    });
  }

  const pending = tables.transactions.filter((t) => t.status === 'pending').length + tables.bills.filter((b) => b.status === 'draft').length;
  if (settings.reviewNudge && pending > 0) {
    const at = toDate(now.getHours() >= 21 ? addDays(today, 1) : today, 21);
    await Notifications.scheduleNotificationAsync({
      identifier: 'review-nudge',
      content: { title: `${pending} transaction${pending > 1 ? 's' : ''} to review`, body: 'Captured from screenshots & pasted SMS. Takes a few seconds.', data: { href: '/review' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
  return reminders.length + goalReminders.length;
}

export async function snooze(request: Notifications.NotificationRequest) {
  const at = new Date(Date.now() + 24 * 3600 * 1000);
  await Notifications.scheduleNotificationAsync({
    // Keeps its own buttons (pay or received); older snoozed ones had none recorded.
    content: { ...request.content, categoryIdentifier: request.content.categoryIdentifier ?? CATEGORY } as Notifications.NotificationContentInput,
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
  });
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Debounced reschedule after data changes. */
export function scheduleSoon() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    rescheduleAll().catch((e) => logFailure('reminders: reschedule failed', e));
  }, 1500);
}
