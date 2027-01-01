import { parseRoster, validateRoster, type Roster } from 'rotawerk';
import { useSyncExternalStore } from 'react';

const KEY = 'rotawerk.roster';
const LIMIT = 100;

interface Snapshot {
  roster: Roster | undefined;
  canUndo: boolean;
  canRedo: boolean;
  storageFailed: boolean;
}

/** Saved data that could not be read. It is kept, so that nobody loses a roster without knowing. */
export let damaged: string | undefined;

let past: (Roster | undefined)[] = [];
let future: (Roster | undefined)[] = [];
let snapshot: Snapshot = { roster: load(), canUndo: false, canRedo: false, storageFailed: false };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

function load(): Roster | undefined {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
    return saved ? parseRoster(saved) : undefined;
  } catch {
    if (saved) damaged = saved;
    return undefined;
  }
}

function persist(): void {
  clearTimeout(timer);
  timer = undefined;
  let failed = false;
  try {
    if (snapshot.roster) localStorage.setItem(KEY, JSON.stringify(snapshot.roster));
    else localStorage.removeItem(KEY);
  } catch {
    failed = true;
  }
  if (failed !== snapshot.storageFailed) emit({ ...snapshot, storageFailed: failed });
}
window.addEventListener('pagehide', () => timer && persist());
// Another tab changed the roster. Follow it, so that two tabs don't overwrite each other.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try {
    const roster = parseRoster(e.newValue);
    past = [...past.slice(-LIMIT), snapshot.roster];
    future = [];
    clearTimeout(timer);
    timer = undefined;
    emit({ ...snapshot, roster, canUndo: true, canRedo: false });
  } catch { /* keep what is shown here */ }
});

function emit(next: Snapshot): void {
  snapshot = next;
  listeners.forEach((l) => l());
}

function show(roster: Roster | undefined): void {
  emit({ ...snapshot, roster, canUndo: past.length > 0, canRedo: future.length > 0 });
  clearTimeout(timer);
  timer = setTimeout(persist, 400);
}

let lastTag = '';
let lastTime = 0;

/**
 * Every change makes a new roster object, which is all undo needs. Changes with
 * the same tag in quick succession, such as typing in one field, count as one.
 */
export function update(change: Roster | undefined | ((s: Roster) => Roster), tag = ''): void {
  const now = Date.now();
  const next = typeof change === 'function' ? (snapshot.roster ? change(snapshot.roster) : undefined) : change;
  // The last guard: nothing may be stored that could not be opened again.
  if (next === snapshot.roster || (next && validateRoster(next).length)) return;
  if (!tag || tag !== lastTag || now - lastTime > 1500) past = [...past.slice(-LIMIT), snapshot.roster];
  lastTag = tag;
  lastTime = now;
  future = [];
  show(next);
}
export function undo(): void {
  if (!past.length) return;
  future = [snapshot.roster, ...future];
  const previous = past[past.length - 1];
  past = past.slice(0, -1);
  lastTag = '';
  show(previous);
}
export function redo(): void {
  if (!future.length) return;
  past = [...past, snapshot.roster];
  const next = future[0];
  future = future.slice(1);
  lastTag = '';
  show(next);
}

export const currentRoster = (): Roster | undefined => snapshot.roster;
export const useStore = (): Snapshot =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );

export const newId = (prefix: string): string => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function download(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const fileName = (roster: Roster): string => roster.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'roster';
