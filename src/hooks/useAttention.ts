import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  buildAttentionItems,
  attentionKey,
  isMarkedDone,
  isSnoozedUntil,
  pruneSnoozeMap,
  type AttentionGroup,
  type AttentionItem,
} from '@/lib/calculations/attention';
import { addDaysISO, todayISO } from '@/lib/date';
import { useComplaints, useInvoices, useLeads, useProducts, useWorkspace } from './useData';

const ALL_GROUPS: readonly AttentionGroup[] = ['money', 'stock', 'sales', 'customers'];

/**
 * Shared notification engine hook — powers the topbar bell AND the Overview
 * "Attention required" card from the exact same derived list, so the two can
 * never contradict each other.
 *
 * Adds a local snooze layer on top: snoozed items are hidden until a local
 * date (default: tomorrow). The snooze map is an app-wide external store kept
 * in localStorage, so every hook instance (bell, dashboard, future pages)
 * stays in sync instantly — snoozing from the bell also removes the row from
 * the dashboard card and vice versa. Records themselves are never touched;
 * snooze is purely a viewing preference and expired entries prune themselves.
 */

const STORAGE_KEY = 'floww.attention.snoozed.v1';

function readSnoozeMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) out[key] = value;
    }
    return pruneSnoozeMap(out, todayISO());
  } catch {
    return {};
  }
}

function writeSnoozeMap(map: Record<string, string>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* private mode / storage full — snooze then just lives for the session */
  }
}

/* ------------------- App-wide snooze store (all hooks in sync) ------------------ */

let snoozeState: Record<string, string> = {};
let storeInitialized = false;
const listeners = new Set<() => void>();

function ensureStore(): void {
  if (storeInitialized) return;
  snoozeState = readSnoozeMap();
  storeInitialized = true;
  // Keep multiple tabs of the same workspace in sync.
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || e.newValue === null) return;
    try {
      const parsed: unknown = JSON.parse(e.newValue);
      if (parsed && typeof parsed === 'object') {
        snoozeState = pruneSnoozeMap(parsed as Record<string, string>, todayISO());
        for (const listener of listeners) listener();
      }
    } catch {
      /* ignore malformed payloads */
    }
  });
}

/** Forget every snooze (used when the signed-in account changes). */
export function resetSnoozeStore(): void {
  snoozeState = {};
  storeInitialized = true;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
  for (const listener of listeners) listener();
}

function getSnoozeSnapshot(): Record<string, string> {
  ensureStore();
  return snoozeState;
}

function commitSnoozeState(next: Record<string, string>): void {
  ensureStore();
  snoozeState = next;
  writeSnoozeMap(next);
  for (const listener of listeners) listener();
}

function subscribeSnooze(listener: () => void): () => void {
  ensureStore();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/* --------------------- Muted areas (notification preferences) ------------------ */

/**
 * Per-area mute: a muted group (e.g. Stock) is hidden from the bell, the
 * Overview card and the notifications page, without touching any records.
 * Unlike snoozes this is a browser-level viewing preference (like a theme), so
 * it deliberately survives account switches.
 */

const MUTED_KEY = 'floww.attention.muted.v1';

function parseMutedList(raw: string | null): AttentionGroup[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return ALL_GROUPS.filter((group) => parsed.includes(group));
  } catch {
    return [];
  }
}

let mutedState: AttentionGroup[] = [];
let mutedInitialized = false;
const mutedListeners = new Set<() => void>();

function ensureMutedStore(): void {
  if (mutedInitialized) return;
  mutedInitialized = true;
  try {
    mutedState = parseMutedList(window.localStorage.getItem(MUTED_KEY));
  } catch {
    mutedState = [];
  }
  window.addEventListener('storage', (e) => {
    if (e.key !== MUTED_KEY) return;
    mutedState = parseMutedList(e.newValue);
    for (const listener of mutedListeners) listener();
  });
}

function commitMutedState(next: AttentionGroup[]): void {
  ensureMutedStore();
  mutedState = next;
  try {
    window.localStorage.setItem(MUTED_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — mute then just lives for the session */
  }
  for (const listener of mutedListeners) listener();
}

function getMutedSnapshot(): AttentionGroup[] {
  ensureMutedStore();
  return mutedState;
}

function subscribeMuted(listener: () => void): () => void {
  ensureMutedStore();
  mutedListeners.add(listener);
  return () => {
    mutedListeners.delete(listener);
  };
}

/* --------------------------- Done (dismissed) store --------------------------- */

/**
 * "Done" dismissals: kind:entityId → the item's state signature when it was
 * marked done. A done item stays hidden while the signature matches; once the
 * record changes (payment, restock, new follow-up, priority change) the new
 * signature alerts again. Same external-store shape as the snooze map.
 */

const DONE_KEY = 'floww.attention.done.v1';

function readDoneMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(DONE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

let doneState: Record<string, string> = {};
let doneInitialized = false;
const doneListeners = new Set<() => void>();

function ensureDoneStore(): void {
  if (doneInitialized) return;
  doneInitialized = true;
  doneState = readDoneMap();
  window.addEventListener('storage', (e) => {
    if (e.key !== DONE_KEY || e.newValue === null) return;
    try {
      const parsed: unknown = JSON.parse(e.newValue);
      if (parsed && typeof parsed === 'object') {
        doneState = readDoneMap();
        for (const listener of doneListeners) listener();
      }
    } catch {
      /* ignore malformed payloads */
    }
  });
}

/** Forget every done dismissal (used when the signed-in account changes). */
export function resetDoneStore(): void {
  doneState = {};
  doneInitialized = true;
  try {
    window.localStorage.removeItem(DONE_KEY);
  } catch {
    /* storage unavailable */
  }
  for (const listener of doneListeners) listener();
}

function commitDoneState(next: Record<string, string>): void {
  ensureDoneStore();
  doneState = next;
  try {
    window.localStorage.setItem(DONE_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — done then just lives for the session */
  }
  for (const listener of doneListeners) listener();
}

function getDoneSnapshot(): Record<string, string> {
  ensureDoneStore();
  return doneState;
}

function subscribeDone(listener: () => void): () => void {
  ensureDoneStore();
  doneListeners.add(listener);
  return () => {
    doneListeners.delete(listener);
  };
}

/* --------------------------------- The hook -------------------------------- */

export interface AttentionCounts {
  all: number;
  money: number;
  stock: number;
  sales: number;
  customers: number;
}

export function useAttention() {
  const invoices = useInvoices();
  const products = useProducts();
  const leads = useLeads();
  const complaints = useComplaints();
  const workspace = useWorkspace();

  // Recomputed on every render so a tab left open overnight rolls over to the new day.
  const today = todayISO();
  const loading =
    invoices.isLoading || products.isLoading || leads.isLoading || complaints.isLoading || workspace.isLoading;

  const all = useMemo(() => {
    if (!invoices.data || !products.data || !leads.data || !complaints.data || !workspace.data) return [];
    return buildAttentionItems({
      invoices: invoices.data,
      products: products.data,
      leads: leads.data,
      complaints: complaints.data,
      workspace: workspace.data,
      today,
    });
  }, [invoices.data, products.data, leads.data, complaints.data, workspace.data, today]);

  const snoozeMap = useSyncExternalStore(subscribeSnooze, getSnoozeSnapshot, getSnoozeSnapshot);
  const mutedGroups = useSyncExternalStore(subscribeMuted, getMutedSnapshot, getMutedSnapshot);
  const doneMap = useSyncExternalStore(subscribeDone, getDoneSnapshot, getDoneSnapshot);

  const mutedSet = useMemo(() => new Set(mutedGroups), [mutedGroups]);

  const items = useMemo(
    () =>
      all.filter(
        (item) =>
          !mutedSet.has(item.group) &&
          !isMarkedDone(doneMap, item) &&
          !isSnoozedUntil(snoozeMap, attentionKey(item), today),
      ),
    [all, snoozeMap, today, mutedSet, doneMap],
  );
  const hidden = useMemo(
    () =>
      all.filter(
        (item) =>
          !mutedSet.has(item.group) &&
          !isMarkedDone(doneMap, item) &&
          isSnoozedUntil(snoozeMap, attentionKey(item), today),
      ),
    [all, snoozeMap, today, mutedSet, doneMap],
  );
  /** Live items hidden by "Done" — listed in the notification center's Done manager. */
  const doneItems = useMemo(() => all.filter((item) => isMarkedDone(doneMap, item)), [all, doneMap]);
  /** Live items hidden purely by the mute preference (shown in Settings). */
  const mutedItems = useMemo(() => all.filter((item) => mutedSet.has(item.group)), [all, mutedSet]);

  const counts = useMemo<AttentionCounts>(() => {
    const byGroup: Record<AttentionGroup, number> = { money: 0, stock: 0, sales: 0, customers: 0 };
    for (const item of items) byGroup[item.group] += 1;
    return { all: items.length, ...byGroup };
  }, [items]);

  /** True when at least one active notification is critical (overdue invoice / stock-out). */
  const urgent = useMemo(() => items.some((item) => item.severity <= 1), [items]);

  const snooze = useCallback((keys: readonly string[], days = 1) => {
    const next = { ...getSnoozeSnapshot() };
    const until = addDaysISO(todayISO(), days);
    for (const key of keys) next[key] = until;
    commitSnoozeState(next);
  }, []);

  const restore = useCallback((keys: readonly string[]) => {
    const next = { ...getSnoozeSnapshot() };
    for (const key of keys) delete next[key];
    commitSnoozeState(next);
  }, []);

  const restoreAll = useCallback(() => {
    commitSnoozeState({});
  }, []);

  const snoozeItem = useCallback((item: AttentionItem, days = 1) => snooze([attentionKey(item)], days), [snooze]);

  const markDone = useCallback((itemsToDone: readonly AttentionItem[]) => {
    const next = { ...getDoneSnapshot() };
    for (const item of itemsToDone) next[attentionKey(item)] = item.signature;
    commitDoneState(next);
  }, []);
  const restoreDone = useCallback((keys: readonly string[]) => {
    const next = { ...getDoneSnapshot() };
    for (const key of keys) delete next[key];
    commitDoneState(next);
  }, []);
  const restoreAllDone = useCallback(() => commitDoneState({}), []);

  const isGroupMuted = useCallback((group: AttentionGroup) => getMutedSnapshot().includes(group), []);
  const toggleGroupMuted = useCallback((group: AttentionGroup) => {
    const current = getMutedSnapshot();
    const next = current.includes(group) ? current.filter((g) => g !== group) : [...current, group];
    commitMutedState(next);
  }, []);

  return {
    /** Active (non-snoozed, non-done, non-muted) notifications, sorted by severity. */
    items,
    /** Currently snoozed notifications still matching live records. */
    hidden,
    /** Live notifications dismissed with "Done" (notification center lists them). */
    doneItems,
    /** Live notifications hidden by the mute preference (Settings shows these). */
    mutedItems,
    /** Groups currently muted — hidden everywhere notifications appear. */
    mutedGroups,
    isGroupMuted,
    toggleGroupMuted,
    counts,
    urgent,
    loading,
    snooze,
    snoozeItem,
    markDone,
    restoreDone,
    restoreAllDone,
    restore,
    restoreAll,
    /** Keys currently snoozed (for undo toasts). */
    hiddenKeys: useMemo(() => hidden.map((item) => attentionKey(item)), [hidden]),
  } as const;
}

export type UseAttentionReturn = ReturnType<typeof useAttention>;
