import '@/polyfills';
import * as Notifications from 'expo-notifications';
import { Stack, router, useNavigationContainerRef, usePathname } from 'expo-router';
import * as ScreenCapture from 'expo-screen-capture';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { generateFixedBills } from '@/data/actions';
import { getMeta, listPeers, setMeta } from '@/db/repo';
import { useStore } from '@/db/store';
import { bootstrap } from '@/services/bootstrap';
import { cloudConfigured, cloudSyncNow, cloudSyncSoon, type CloudResult } from '@/services/cloud';
import { publishDevice } from '@/services/holds';
import { followKeyChange } from '@/services/rotation';
import { startLiveSync } from '@/services/livesync';
import { holdSync, isSyncHeld, releaseSync, useSyncHold } from '@/services/syncHold';
import { vaultSyncSoon } from '@/services/vault';
import { ACTION_PAID, ACTION_SNOOZE, configureNotifications, rescheduleAll, scheduleSoon, snooze } from '@/services/notifications';
import { stageImage } from '@/services/files';
import { usePendingShare } from '@/services/pendingShare';
import { installErrorCapture, logError, logFailure, logInfo } from '@/services/diagnostics';
import { hasPin } from '@/services/secure';
import { checkNewBankSms, drainSmsInbox, smsCaptureAvailable, smsSummary } from '@/services/smsInbox';
import { startHomeWidgets } from '@/services/homeWidgets';
import { isOwnBiometricTransition } from '@/services/unlock';
import { Button, Txt } from '@/ui/components/core';
import { ToastHost, toast } from '@/ui/components/feedback';
import { LockScreen } from '@/ui/LockScreen';
import { space, useTheme } from '@/ui/theme';

installErrorCapture();
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Not reset on background: the biometric unlock prompt can background the app on some phones and
            would drop a screenshot shared from GPay / PhonePe / BHIM. Router clears it once handled. */}
        <ShareIntentProvider options={{ resetOnBackground: false }}>
          <App />
        </ShareIntentProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Each mount of the app's React tree gets a number. If Android recreates the activity while the JS
 * runtime keeps running, an old tree can linger briefly next to the new one, and both share Expo
 * Router's global navigation queue: only the newest may navigate.
 */
let latestRoot = 0;

function App() {
  const [rootId] = useState(() => ++latestRoot);
  const { colors, dark } = useTheme();
  // The system font needs no loading (see theme.ts).
  const fontsLoaded = true;
  const ready = useStore((s) => s.ready);
  const identity = useStore((s) => s.identity);
  const settings = useStore((s) => s.settings);
  const version = useStore((s) => s.version);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(true);
  const [pinSet, setPinSet] = useState(false);
  const backgroundedAt = useRef<number | null>(null);
  const held = useSyncHold((s) => s.held);
  // First family sync of a cold start: running → the wait screen may show after unlock.
  const [startupSync, setStartupSync] = useState<'idle' | 'running' | 'done'>('idle');
  const unlock = useCallback(() => {
    logInfo('unlocked');
    setLocked(false);
  }, []);

  const start = useCallback(() => {
    logInfo(`opening data${rootId > 1 ? ` (screen recreated, copy ${rootId})` : ''}`);
    bootstrap()
      .then(async () => {
        const pin = await hasPin();
        setPinSet(pin);
        const st = useStore.getState();
        const lockNow = st.identity.onboarded && (pin || st.settings.biometric);
        logInfo(`app ready (${!st.identity.onboarded ? 'not set up yet' : lockNow ? 'locked' : 'no lock'})`);
        setLocked(lockNow);
        // Reminders are important but must never stop the app from opening.
        await configureNotifications().catch((e) => logFailure('reminders: setup failed', e));
      })
      .catch((e: Error) => {
        logError(`app failed to open: ${e.message}`);
        setError(e.message);
      });
  }, [rootId]);

  useEffect(start, [start]);

  useEffect(() => {
    if (fontsLoaded && (ready || error)) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, ready, error]);

  // Lock again after the configured time in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'inactive') logInfo(`app ${state === 'active' ? 'in front' : 'in background'}${isOwnBiometricTransition() ? ' (fingerprint dialog)' : ''}`);
      // The fingerprint dialog itself can background the app on some phones: that isn't leaving.
      if (isOwnBiometricTransition()) return;
      if (state === 'background') backgroundedAt.current = Date.now();
      if (state === 'active') {
        const away = backgroundedAt.current ? Date.now() - backgroundedAt.current : 0;
        backgroundedAt.current = null;
        if ((pinSet || settings.biometric) && away > settings.autoLockMinutes * 60_000) {
          logInfo(`locking (away ${Math.round(away / 1000)}s)`);
          setLocked(true);
        }
        // A new month may have started while the app was in the background.
        generateFixedBills().catch((e) => logFailure('bills: creating this cycle failed', e));
        // A short delay lets a screenshot shared from GPay / PhonePe arrive first and pause syncing.
        cloudSyncSoon(1500, onCloudResult);
        vaultSyncSoon(1500);
      }
    });
    return () => sub.remove();
  }, [pinSet, settings.biometric, settings.autoLockMinutes]);

  // FLAG_SECURE: blocks screenshots and hides content in the recent-apps switcher.
  useEffect(() => {
    if (!ready) return;
    if (settings.screenSecure) ScreenCapture.preventScreenCaptureAsync('app').catch((e) => logFailure('screenshot blocking could not be turned on', e));
    else ScreenCapture.allowScreenCaptureAsync('app').catch((e) => logFailure('screenshot blocking could not be turned off', e, 'warn'));
  }, [ready, settings.screenSecure]);

  // Rebuild local reminders whenever data changes (debounced).
  useEffect(() => {
    if (ready && identity.onboarded) scheduleSoon();
  }, [ready, version, identity.onboarded]);

  // Family phones show this phone by name (household head, review).
  useEffect(() => {
    if (ready && identity.onboarded) publishDevice().catch((e) => logFailure('could not publish this phone to the household', e, 'warn'));
  }, [ready, identity.onboarded, identity.deviceName]);

  // Optional cloud sync: upload edits shortly after they happen (no-op unless the user turned it on).
  useEffect(() => {
    if (!ready || !identity.onboarded || locked) return;
    cloudSyncSoon(10_000, onCloudResult);
    vaultSyncSoon(10_000);
  }, [ready, version, identity.onboarded, locked, settings.cloudSync, settings.vaultSync]);

  // Cold start with family phones paired: fetch their latest entries while the lock screen is up,
  // so the first screen after unlock is current. Skipped when a screenshot was shared (it syncs after).
  useEffect(() => {
    if (!ready || !identity.onboarded || startupSync !== 'idle') return;
    (async () => {
      const family = settings.cloudSync && cloudConfigured && (await listPeers()).length > 0;
      if (!family || isSyncHeld()) return setStartupSync('done');
      setStartupSync('running');
      logInfo('startup: syncing with family');
      await cloudSyncNow().then(onCloudResult, () => {});
      setStartupSync('done');
    })();
  }, [ready, identity.onboarded, startupSync, settings.cloudSync]);

  // Screenshot approved or abandoned: sync what was held back.
  const wasHeld = useRef(false);
  useEffect(() => {
    if (held) wasHeld.current = true;
    else if (wasHeld.current) {
      wasHeld.current = false;
      logInfo('screenshot flow done: syncing');
      cloudSyncSoon(0, onCloudResult);
      vaultSyncSoon(0);
    }
  }, [held]);

  // While the app is open, pick up other phones' edits without waiting for a foreground or an edit here.
  useEffect(() => {
    if (!ready || !identity.onboarded || locked || !(settings.cloudSync || settings.vaultSync)) return;
    return startLiveSync(onCloudResult);
  }, [ready, identity.onboarded, locked, settings.cloudSync, settings.vaultSync]);

  useEffect(() => {
    if (!ready || locked || !identity.onboarded) return;
    rescheduleAll().catch((e) => logFailure('reminders: reschedule failed', e));
    // Only on unlock / first ready.
  }, [ready, locked, identity.onboarded]);

  // Home-screen widgets (Spent today, This month, Due soon) follow the data while the app runs.
  useEffect(() => {
    if (!ready || !identity.onboarded) return;
    return startHomeWidgets();
  }, [ready, identity.onboarded]);

  // On unlock: read bank SMS that arrived since the last import (when the user allowed it and left
  // "check when I open the app" on), and finish any import cut short by the app closing.
  useEffect(() => {
    if (!ready || locked || !identity.onboarded || !smsCaptureAvailable) return;
    // While a shared screenshot is being handled, don't open the import screen over it.
    (isSyncHeld() ? drainSmsInbox() : checkNewBankSms())
      .then((r) => {
        if (r.added) toast(smsSummary(r), { tone: 'success' });
      })
      .catch((e) => logFailure('sms: reading copied messages failed', e));
  }, [ready, locked, identity.onboarded]);

  if (!fontsLoaded || (!ready && !error)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.heroBase, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color="#FFFFFF" />
      </View>
    );
  }

  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space(4), gap: space(2) }}>
        <Txt variant="h2">Couldn't open your data</Txt>
        <Txt tone="muted" style={{ textAlign: 'center' }}>
          {error}
        </Txt>
        <Button
          title="Try again"
          onPress={() => {
            setError(null);
            start();
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="add" options={{ presentation: 'transparentModal', animation: 'fade' }} />
        <Stack.Screen name="quick-add" options={{ presentation: 'transparentModal', animation: 'fade' }} />
        <Stack.Screen name="pay" options={{ presentation: 'transparentModal', animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
      </Stack>
      <ShareCatcher />
      {identity.onboarded && !locked ? <Router rootId={rootId} /> : null}
      {identity.onboarded && !locked ? <ShareHoldWatcher /> : null}
      {!identity.onboarded ? <OnboardingRedirect /> : null}
      <ToastHost />
      {startupSync === 'running' && identity.onboarded && !locked && !held ? <SyncGate /> : null}
      {locked && identity.onboarded ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <LockScreen hasPin={pinSet} onUnlock={unlock} />
        </View>
      ) : null}
    </View>
  );
}

// Remembered across launches: the toast is news about new conflicts, not a reminder on every
// start (the Sync screen keeps the count). Resolving some and getting new ones shows it again.
const NOTIFIED_KEY = 'conflicts.notified';
async function noteConflicts(count: number) {
  const known = Number((await getMeta(NOTIFIED_KEY)) ?? 0);
  if (count !== known) await setMeta(NOTIFIED_KEY, String(count));
  if (count <= known) return;
  const fresh = count - known;
  toast(fresh === 1 ? 'An entry was changed on two phones. Pick which version to keep.' : `${fresh} entries were changed on two phones. Pick which versions to keep.`, {
    tone: 'error',
    actionLabel: 'Review',
    onAction: () => router.push('/sync/conflicts'),
  });
}

function onCloudResult(r: CloudResult) {
  noteConflicts(r.pendingConflicts).catch((e) => logFailure('sync: could not note conflicts', e, 'warn'));
  // The head may have removed a phone: switch to the new household key, or stop if it was this one.
  followKeyChange()
    .then((s) => {
      if (s === 'switched') toast('The household head changed the family key. This phone is up to date.', { tone: 'success' });
      if (s === 'removed') toast('The household head removed this phone. Your data stays on it; cloud sync is off.', { tone: 'error' });
    })
    .catch((e) => logFailure('household: could not follow the key change', e));
}

/** Shown after unlock while the startup family sync runs: at most 8 s, and skippable. */
function SyncGate() {
  const { colors } = useTheme();
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setGone(true), 8_000);
    return () => clearTimeout(t);
  }, []);
  if (gone) return null;
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space(4), gap: space(2) }}>
      <ActivityIndicator color={colors.primary} size="large" />
      <Txt variant="bodyStrong">Getting your family's latest entries…</Txt>
      <Txt variant="small" tone="muted" style={{ textAlign: 'center' }}>
        Encrypted on their phones, opened only on yours.
      </Txt>
      <Button title="Skip" variant="ghost" size="sm" onPress={() => setGone(true)} />
    </View>
  );
}

/** Ends the sync pause once the user leaves the shared-screenshot flow (scan → approve), saved or not. */
function ShareHoldWatcher() {
  const held = useSyncHold((s) => s.held);
  const path = usePathname();
  const entered = useRef(false);
  useEffect(() => {
    if (!held) {
      entered.current = false;
      return;
    }
    const inFlow = path === '/scan' || path === '/review' || path.startsWith('/txn/');
    if (inFlow) entered.current = true;
    else if (entered.current) releaseSync();
  }, [held, path]);
  return null;
}

function OnboardingRedirect() {
  const navReady = useNavigationReady();
  useEffect(() => {
    if (!navReady) return;
    router.replace('/onboarding');
  }, [navReady]);
  return null;
}

/**
 * Takes a screenshot shared from GPay / PhonePe / BHIM the moment it arrives, even while the app is
 * locked, copies it to its own file and holds it until Router can open it.
 */
function ShareCatcher() {
  const { isReady, hasShareIntent, shareIntent, resetShareIntent, error } = useShareIntentContext();
  const setPending = usePendingShare((s) => s.set);
  // resetShareIntent is a new function every render, so this effect re-runs until the reset lands:
  // remember the share already taken so one screenshot isn't queued twice.
  const handled = useRef<typeof shareIntent | null>(null);

  useEffect(() => {
    logInfo(`share module ${isReady ? 'ready' : 'NOT ready (share sheet cannot reach the app)'}`);
  }, [isReady]);

  useEffect(() => {
    if (!hasShareIntent || handled.current === shareIntent) return;
    handled.current = shareIntent;
    const files = shareIntent.files ?? [];
    const scheme = (p?: string | null) => p?.match(/^[a-z]+:/)?.[0] ?? (p ? 'path' : 'none');
    logInfo(
      `share received: type=${shareIntent.type ?? '?'} files=${files.length}${files.map((f) => ` [${f.mimeType ?? 'no-mime'} ${scheme(f.path)}]`).join('')}${shareIntent.text ? ' +text' : ''}`,
    );
    const isImage = (f: (typeof files)[number]) => f.mimeType?.startsWith('image/') || /\.(?:png|jpe?g|webp|heic)$/i.test(f.fileName ?? f.path ?? '');
    const file = files.find((f) => f.fileName?.endsWith('.emx')) ?? files.find(isImage);
    resetShareIntent();
    if (!file?.path) {
      logInfo('no readable picture in the share');
      toast("That share didn't include a picture ExpenseMonster can read", { tone: 'error' });
      return;
    }
    // Pause automatic syncing until this screenshot is approved, so scanning gets the phone's full attention.
    if (!file.fileName?.endsWith('.emx')) holdSync();
    const uri = file.path.startsWith('file://') || file.path.startsWith('content://') ? file.path : `file://${file.path}`;
    if (file.fileName?.endsWith('.emx')) return setPending({ kind: 'backup', uri, extra: 0 });
    // Copy now: the share library reuses the sender's file name, so the next share would overwrite it.
    stageImage(uri).then((staged) => {
      logInfo(staged === uri ? 'copy failed: using the shared file as is' : 'screenshot copied');
      setPending({ kind: 'image', uri: staged, extra: files.length - 1 });
      logInfo('waiting to open Scan (opens when unlocked)');
    });
  }, [hasShareIntent, shareIntent, resetShareIntent, setPending]);

  useEffect(() => {
    if (!error) return;
    logError(`share module error: ${error}`);
    toast(`Couldn't receive the shared screenshot: ${error}`, { tone: 'error' });
  }, [error]);

  return null;
}

/**
 * True once Expo Router can navigate. Navigating earlier throws "Attempted to navigate before
 * mounting the Root Layout component", and a throw inside an effect crashes a release build: that
 * crash is what made shared screenshots "do nothing" right after unlocking.
 */
function useNavigationReady(): boolean {
  const navigation = useNavigationContainerRef();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    const check = () => {
      if (navigation.isReady()) setReady(true);
    };
    const timer = setInterval(check, 100);
    const first = setTimeout(check, 0);
    return () => {
      clearInterval(timer);
      clearTimeout(first);
    };
  }, [ready, navigation]);
  return ready;
}

/** Deep links from notifications, and opening a shared screenshot once the app is unlocked. */
function Router({ rootId }: { rootId: number }) {
  const lastResponse = Notifications.useLastNotificationResponse();
  const pending = usePendingShare((s) => s.pending);
  const clearPending = usePendingShare((s) => s.clear);
  const navReady = useNavigationReady();

  useEffect(() => {
    if (!pending) return;
    if (rootId !== latestRoot) {
      logInfo('an older copy of the app left the screenshot for the current one');
      return;
    }
    if (!navReady) {
      logInfo('screenshot waiting for navigation to be ready');
      return;
    }
    logInfo(`opening ${pending.kind === 'backup' ? 'Sync' : 'Scan'}`);
    // router.push only queues: Expo Router checks readiness later, in its own effect, where a throw
    // can't be caught here and crashes the app. Hence the navReady / newest-tree checks above.
    if (pending.kind === 'backup') router.push({ pathname: '/sync', params: { file: pending.uri } });
    else router.push({ pathname: '/scan', params: { uri: pending.uri } });
    clearPending();
    if (pending.kind === 'image' && pending.extra) toast('Scanning the first screenshot; share the others one at a time');
  }, [pending, clearPending, navReady, rootId]);

  useEffect(() => {
    if (!lastResponse || !navReady || rootId !== latestRoot) return;
    const data = lastResponse.notification.request.content.data as { href?: string; dueKey?: string } | undefined;
    if (lastResponse.actionIdentifier === ACTION_SNOOZE) {
      snooze(lastResponse.notification.request).then(() => toast('Snoozed for a day'));
    } else if (lastResponse.actionIdentifier === ACTION_PAID && data?.dueKey) {
      router.push({ pathname: '/pay', params: { due: data.dueKey } });
    } else if (data?.dueKey && lastResponse.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
      router.push({ pathname: '/pay', params: { due: data.dueKey, upi: '1' } });
    } else if (data?.href) {
      router.push(data.href as never);
    }
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
  }, [lastResponse, navReady, rootId]);

  return null;
}
