import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import { syncedNowISO, syncedNowMs } from '@/domain/clock';
import { buildBundle, bundleSize, validateBundle, type Bundle } from '@/domain/sync/bundle';
import { isPlausibleTable, type HeldRecord } from '@/domain/sync/forward';
import { isControlTable, screenIncoming, withControlRow } from '@/domain/sync/holds';
import { open, seal } from '@/domain/sync/crypto';
import { isNewer, planMerge, sameContent, type ConflictPolicy } from '@/domain/sync/merge';
import { openRecord, planRecord, type Space } from '@/domain/sync/records';
import { SYNC_TABLES, type BaseRow, type Peer, type TableName } from '@/domain/types';
import { allRows, applyRemote, dropLocal, getMeta, getSyncMarks, holdRecords, listPeers, setAside, rowsByIds, saveIdentity, setMeta, setSyncMarks, update, upsertPeer } from '@/db/repo';
import { getState } from '@/db/store';
import { logFailure, logWarn } from './diagnostics';
import { writeCacheFile } from './files';
import { HOUSEHOLD_ID, loadScreenContext, reconcileHolds } from './holds';
import { getHouseholdKey, setHouseholdKey } from './secure';

export async function collectRows(): Promise<Partial<Record<TableName, BaseRow[]>>> {
  const out: Partial<Record<TableName, BaseRow[]>> = {};
  for (const t of SYNC_TABLES) out[t] = (await allRows(t)) as BaseRow[];
  return out;
}

export async function shareFile(file: File, title: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/octet-stream', dialogTitle: title, UTI: 'public.data' });
}

export const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

/**
 * Encrypt household changes since the last send to `peer` (or everything shared, when
 * no peer is given) and open the share sheet (WhatsApp / Nearby Share / Bluetooth / email).
 */
export async function sendChanges(peer: Peer | null): Promise<{ rows: number }> {
  const key = await getHouseholdKey();
  if (!key) throw new Error('Household key missing');
  const { identity } = getState();
  const since = peer?.lastSentAt ?? null;
  const startedAt = syncedNowISO();
  const bundle = buildBundle(await collectRows(), {
    householdId: identity.householdId,
    deviceId: identity.deviceId,
    deviceName: identity.deviceName,
    since,
  });
  const file = writeCacheFile(`ExpenseMonster-${identity.deviceName.replace(/\W+/g, '')}-${stamp()}.emx`, seal(bundle, key, identity.householdId));
  await shareFile(file, peer ? `Send to ${peer.name}` : 'Send household data');
  if (peer) await upsertPeer({ ...peer, lastSentAt: startedAt });
  return { rows: bundleSize(bundle) };
}

export interface ImportResult {
  from: string;
  inserted: number;
  updated: number;
  skipped: number;
  /** Settled automatically by the chosen policy. */
  autoResolved: number;
  /** Waiting for the user to pick (policy "ask"). */
  pendingConflicts: number;
  /** Entries of a kind only a newer app version shows: kept until this phone is updated. */
  held: number;
  /** Entries set aside for the household head's review (malformed, or held by the head). */
  setAside: number;
  /** Minutes the sender's clock appeared to be ahead of ours (timestamps are UTC). */
  clockAheadMinutes: number;
}

export interface PendingConflict {
  table: TableName;
  from: string;
  local: BaseRow;
  incoming: BaseRow;
}

const CONFLICTS_KEY = 'pendingConflicts';

export async function loadConflicts(): Promise<PendingConflict[]> {
  try {
    return JSON.parse((await getMeta(CONFLICTS_KEY)) ?? '[]');
  } catch (e) {
    logFailure('sync: pending conflicts unreadable, ignoring them', e);
    return [];
  }
}

const saveConflicts = (list: PendingConflict[]) => setMeta(CONFLICTS_KEY, JSON.stringify(list));

const conflictKey = (c: { table: TableName; local: { id: string } }) => `${c.table}:${c.local.id}`;

/**
 * Re-check waiting conflicts against the rows as they are now. A conflict is only worth asking
 * about while this phone's own edit is at stake and the two versions still differ:
 * - the row is gone, or both sides now hold the same content: nothing to choose, dropped;
 * - the local copy was last saved by another phone (it arrived by file or personal backup, or an
 *   older version asked about it): settled by newest edit, dropped;
 * - otherwise kept, showing the current local version.
 */
async function tidyPending(pending: Map<string, PendingConflict>): Promise<void> {
  if (!pending.size) return;
  const self = getState().identity.deviceId;
  const byTable = new Map<TableName, PendingConflict[]>();
  for (const c of pending.values()) byTable.set(c.table, [...(byTable.get(c.table) ?? []), c]);
  for (const [table, list] of byTable) {
    const rows = (await rowsByIds(table, list.map((c) => c.local.id))) as Map<string, BaseRow>;
    const take: BaseRow[] = [];
    for (const c of list) {
      const now = rows.get(c.local.id);
      if (!now || sameContent(now, c.incoming)) {
        pending.delete(conflictKey(c));
      } else if (now.deviceId !== self) {
        if (isNewer(c.incoming, now)) take.push(c.incoming);
        pending.delete(conflictKey(c));
      } else {
        pending.set(conflictKey(c), { ...c, local: now });
      }
    }
    if (take.length) await applyRemote(table, take as never[]);
  }
}

/** Re-check waiting conflicts (see tidyPending) and return how many are left. */
export function tidyConflicts(): Promise<number> {
  return serialMerge(async () => {
    const pending = new Map((await loadConflicts()).map((c) => [conflictKey(c), c]));
    const before = pending.size;
    await tidyPending(pending);
    if (before) await saveConflicts([...pending.values()]);
    return pending.size;
  });
}

let mergeQueue: Promise<unknown> = Promise.resolve();

/**
 * Merges read the local rows and then write; household cloud sync, the personal backup and file
 * imports can all run at once, so they take turns.
 */
function serialMerge<T>(fn: () => Promise<T>): Promise<T> {
  const run = mergeQueue.then(fn);
  mergeQueue = run.catch(() => {});
  return run;
}

export function mergeBundle(bundle: Bundle, policy: ConflictPolicy): Promise<Omit<ImportResult, 'from' | 'clockAheadMinutes'>> {
  return serialMerge(() => mergeBundleNow(bundle, policy));
}

export interface PulledRecord {
  record_key: string;
  seq: number | string;
  payload: string;
}

/**
 * Apply one page of household records pulled from the cloud (services/cloud.ts). A record is a
 * conflict only if this phone also changed it since it last synced it; everything else the server
 * has is simply newer. Remembers each record's seq so the next push edits from the right version.
 */
export function applyRecords(space: Space, page: PulledRecord[], policy: ConflictPolicy): Promise<{ received: number; unreadable: number; held: number; setAside: number }> {
  return serialMerge(async () => {
    const pending = new Map((await loadConflicts()).map((c) => [conflictKey(c), c]));
    const names = new Map((await listPeers()).map((p) => [p.deviceId, p.name]));
    const self = getState().identity.deviceId;
    const writes = new Map<TableName, BaseRow[]>();
    const marks: { table: TableName; id: string; seq: number; updatedAt: string }[] = [];
    let received = 0;
    let unreadable = 0;
    const held: HeldRecord[] = [];
    // Decrypt the page first, then look up local state per table in one query each.
    const opened: { seq: number; table: TableName; incoming: BaseRow }[] = [];
    for (const raw of page) {
      const seq = Number(raw.seq);
      try {
        const rec = openRecord(space, raw.record_key, raw.payload);
        if (!SYNC_TABLES.includes(rec.t)) {
          if (!isPlausibleTable(rec.t)) throw new Error(`unknown table ${rec.t}`);
          // From a newer app version: keep it for after the update instead of skipping it for good.
          // The mark means it is not downloaded again, and not seen as edited here once applied.
          held.push({ tbl: rec.t, row: rec.r });
          marks.push({ table: rec.t, id: rec.r.id, seq, updatedAt: rec.r.updatedAt });
          continue;
        }
        opened.push({ seq, table: rec.t, incoming: rec.r });
      } catch (e) {
        logWarn(`cloud sync: skipped record #${seq} this household key can't open (${(e as Error).message})`);
        unreadable++;
      }
    }
    const state = new Map<TableName, { marks: Awaited<ReturnType<typeof getSyncMarks>>; rows: Map<string, BaseRow> }>();
    for (const table of new Set(opened.map((o) => o.table))) {
      const ids = opened.filter((o) => o.table === table).map((o) => o.incoming.id);
      state.set(table, { marks: await getSyncMarks(space.id, table, ids), rows: (await rowsByIds(table, ids)) as Map<string, BaseRow> });
    }
    let ctx = await loadScreenContext();
    const aside: { tbl: string; row: BaseRow; reason: 'invalid' | 'held' }[] = [];
    let controlChanged = false;
    for (const { seq, table, incoming } of opened) {
      const mark = state.get(table)!.marks.get(incoming.id);
      // Already have this version: it was pushed from this phone, or seen before.
      if (mark && mark.seq >= seq) continue;
      const local = state.get(table)!.rows.get(incoming.id);
      const dirty = Boolean(local) && (!mark || mark.updatedAt !== local!.updatedAt);
      const screening = screenIncoming(table, incoming, ctx);
      if (screening.kind !== 'apply') {
        // Not applied (set aside for review, or a rule not made by the head): seen, so not
        // downloaded again, and an edit waiting here still counts as unsent.
        if (screening.kind === 'aside') aside.push({ tbl: table, row: incoming, reason: screening.reason });
        marks.push({ table, id: incoming.id, seq, updatedAt: dirty ? (mark?.updatedAt ?? '') : (local?.updatedAt ?? incoming.updatedAt) });
        continue;
      }
      // Changed since the last sync with this space, but not by this phone (it came by file or by
      // personal backup): not this user's edit to defend, so the newest edit wins.
      const ownEdit = dirty && local!.deviceId === self;
      const action = planRecord(local, incoming, dirty, ownEdit ? policy : 'newest');
      const k = `${table}:${incoming.id}`;
      if (action.kind !== 'conflict') pending.delete(k);
      if (action.kind === 'insert' || action.kind === 'update') {
        writes.set(table, [...(writes.get(table) ?? []), incoming]);
        received++;
        if (isControlTable(table)) {
          ctx = withControlRow(ctx, table, incoming);
          controlChanged = true;
        }
      }
      if (action.kind === 'conflict') {
        pending.set(k, { table, from: names.get(incoming.deviceId) ?? 'another phone', local: local!, incoming });
      }
      // "same": the local row already matches; anything else: the server's version is now the base.
      marks.push({ table, id: incoming.id, seq, updatedAt: action.kind === 'same' ? local!.updatedAt : incoming.updatedAt });
    }
    for (const [table, rows] of writes) await applyRemote(table, rows as never[]);
    await holdRecords(held, true);
    await setAside(aside, true);
    await setSyncMarks(space.id, marks);
    await tidyPending(pending);
    await saveConflicts([...pending.values()]);
    if (controlChanged) await reconcileHolds();
    return { received, unreadable, held: held.length, setAside: aside.length };
  });
}

async function mergeBundleNow(bundle: Bundle, policy: ConflictPolicy): Promise<Omit<ImportResult, 'from' | 'clockAheadMinutes'>> {
  const peers = await listPeers();
  const lastSync = peers.find((p) => p.deviceId === bundle.fromDeviceId)?.lastReceivedAt ?? null;
  const totals = { inserted: 0, updated: 0, skipped: 0, autoResolved: 0, pendingConflicts: 0, held: 0, setAside: 0 };
  let ctx = await loadScreenContext();
  let controlChanged = false;
  // Conflicts are kept (not applied) until the user picks; newer files replace older pending ones.
  const pending = new Map((await loadConflicts()).map((c) => [conflictKey(c), c]));
  const self = getState().identity.deviceId;
  for (const table of SYNC_TABLES) {
    const received = bundle.tables[table];
    if (!received?.length) continue;
    const incoming: BaseRow[] = [];
    const aside: { tbl: string; row: BaseRow; reason: 'invalid' | 'held' }[] = [];
    for (const row of received) {
      const screening = screenIncoming(table, row, ctx);
      if (screening.kind === 'apply') incoming.push(row);
      else if (screening.kind === 'aside') aside.push({ tbl: table, row, reason: screening.reason });
    }
    await setAside(aside, false);
    totals.setAside += aside.length;
    const local = new Map((await allRows(table)).map((r) => [r.id, r as BaseRow]));
    const plan = planMerge(local, incoming, lastSync, policy, self);
    await applyRemote(table, [...plan.inserts, ...plan.updates] as never[]);
    totals.inserted += plan.inserts.length;
    totals.updated += plan.updates.length;
    totals.skipped += plan.skipped;
    totals.autoResolved += plan.autoResolved;
    for (const c of plan.conflicts) pending.set(`${table}:${c.local.id}`, { table, from: bundle.fromName, local: c.local, incoming: c.incoming });
    // Rules or the head changed: the tables after this one are screened with them.
    if (isControlTable(table) && plan.inserts.length + plan.updates.length) {
      ctx = await loadScreenContext();
      controlChanged = true;
    }
  }
  // Tables from a newer app version (validateBundle checked the names): kept for after the update.
  const held = Object.entries(bundle.tables as Record<string, BaseRow[]>)
    .filter(([tbl]) => !SYNC_TABLES.includes(tbl as TableName))
    .flatMap(([tbl, rows]) => rows.map((row) => ({ tbl, row })));
  await holdRecords(held, false);
  totals.held = held.length;
  if (controlChanged) await reconcileHolds();
  await tidyPending(pending);
  totals.pendingConflicts = pending.size;
  await saveConflicts([...pending.values()]);
  return totals;
}

/** Keep my version (re-stamped now, so it wins on the other phone after the next send) or take theirs. */
export async function resolveConflicts(keys: string[], choice: 'mine' | 'theirs'): Promise<number> {
  const list = await loadConflicts();
  const chosen = new Set(keys);
  const rest: PendingConflict[] = [];
  for (const c of list) {
    if (!chosen.has(`${c.table}:${c.local.id}`)) {
      rest.push(c);
      continue;
    }
    if (choice === 'theirs') await applyRemote(c.table, [c.incoming] as never[]);
    else await update(c.table, c.local.id, {} as never);
  }
  await saveConflicts(rest);
  return rest.length;
}

/** Import a .emx file received from another phone in this household. */
export async function importChanges(uri: string): Promise<ImportResult> {
  return importSealed(await new File(uri).text());
}

/** Decrypt and merge one sealed delta from a .emx file. */
export async function importSealed(text: string): Promise<ImportResult> {
  const key = await getHouseholdKey();
  if (!key) throw new Error('Household key missing');
  const { identity } = getState();
  const bundle = validateBundle(open<Bundle>(text, key, identity.householdId));
  if (bundle.kind !== 'delta') throw new Error('This is a backup file. Use Restore backup instead.');
  if (bundle.fromDeviceId === identity.deviceId) throw new Error('This file was sent from this phone');
  const result = await mergeBundle(bundle, getState().settings.syncConflictPolicy);
  await upsertPeer({ deviceId: bundle.fromDeviceId, name: bundle.fromName, lastReceivedAt: bundle.createdAt });
  // All timestamps are UTC, so only a wrong phone clock can make "newest" pick the wrong edit.
  const clockAheadMinutes = Math.max(0, Math.round((Date.parse(bundle.createdAt) - syncedNowMs()) / 60_000));
  return { from: bundle.fromName, ...result, clockAheadMinutes };
}

/** Join another phone's household (after scanning its pairing QR). */
export async function joinHousehold(p: { householdId: string; householdName: string; deviceId: string; deviceName: string }, key: Uint8Array) {
  await setHouseholdKey(key);
  await saveIdentity({ householdId: p.householdId, householdName: p.householdName });
  // This phone's own head and rules belonged to the household it is leaving; the new one's arrive with its data.
  await dropLocal('household', HOUSEHOLD_ID);
  for (const h of await allRows('sync_holds')) await dropLocal('sync_holds', h.id);
  await upsertPeer({ deviceId: p.deviceId, name: p.deviceName });
}

/** CSV export of confirmed transactions for spreadsheets / CA. */
export async function exportCsv(fromYmd: string, toYmd: string): Promise<number> {
  const { tables } = getState();
  const cat = new Map(tables.categories.map((c) => [c.id, c.name]));
  const acc = new Map(tables.accounts.map((a) => [a.id, a.name]));
  const card = new Map(tables.cards.map((c) => [c.id, c.name]));
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    // Prevent CSV formula injection when opened in Excel / Sheets.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = tables.transactions
    .filter((t) => t.status === 'confirmed' && t.occurredAt.slice(0, 10) >= fromYmd && t.occurredAt.slice(0, 10) <= toYmd)
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const lines = [
    ['Date', 'Type', 'Amount (INR)', 'Category', 'Payee', 'Method', 'Account', 'Card', 'Note', 'UPI ref'].join(','),
    ...rows.map((t) =>
      [t.occurredAt.slice(0, 10), t.type, (t.amount / 100).toFixed(2), cat.get(t.categoryId ?? '') ?? '', t.payee, t.method, acc.get(t.accountId ?? '') ?? '', card.get(t.cardId ?? '') ?? '', t.note, t.sourceRef]
        .map(esc)
        .join(','),
    ),
  ];
  const file = writeCacheFile(`ExpenseMonster-${fromYmd}-to-${toYmd}.csv`, lines.join('\n'));
  await shareFile(file, 'Export transactions');
  return rows.length;
}
