// The twin's records: the recorded answers of the mock API, changed as people act. Changes are kept in this
// browser so a reload does not lose a test run. "Start again" clears them.
import { useSyncExternalStore } from "react";

export type Answer = { s: number; b: any };
export const db: Record<string, Answer> = {};
const changed = new Set<string>();
const SAVED = "iip.twin.changes.v1";

export type LogEntry = { at: string; text: string; kind: "action" | "rule" | "missing" };
export const log: LogEntry[] = [];

let version = 0;
let activity = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const emit = () => listeners.forEach((fn) => fn());

/** Screens reload when the version moves. Only changes made outside the portal (chat, reset) move it. */
export const useVersion = () => useSyncExternalStore(subscribe, () => version);
export const useActivity = () => useSyncExternalStore(subscribe, () => activity);
export function refreshScreens() { version++; emit(); }

export function note(text: string, kind: LogEntry["kind"] = "action") {
  log.unshift({ at: new Date().toISOString(), text, kind });
  log.length = Math.min(log.length, 200);
  activity++;
  emit();
}

export const extra: Record<string, any> = {};

export function save() {
  try {
    const records = Object.fromEntries([...changed].map((k) => [k, db[k] ?? null]));
    localStorage.setItem(SAVED, JSON.stringify({ records, extra, log: log.slice(0, 60) }));
  } catch { /* storage is full or unavailable; the run still works until the page is closed */ }
  activity++;
  emit();
}

export function put(key: string, body: any, status = 200) {
  db[key] = { s: status, b: body };
  changed.add(key);
}

export function patch(key: string, fn: (body: any) => any) {
  if (!db[key]) return;
  const copy = structuredClone(db[key].b);
  put(key, fn(copy) ?? copy, db[key].s);
}

export function remove(key: string) {
  delete db[key];
  changed.add(key);
}

export function reset() {
  try { localStorage.removeItem(SAVED); } catch { /* nothing kept */ }
  window.location.reload();
}

export async function load() {
  Object.assign(db, await (await fetch("fixtures.json")).json());
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED) || "null");
    if (!saved) return;
    for (const [k, v] of Object.entries(saved.records as Record<string, Answer | null>)) {
      if (v) db[k] = v; else delete db[k];
      changed.add(k);
    }
    Object.assign(extra, saved.extra);
    log.push(...saved.log);
  } catch { /* start from the recorded records */ }
}

export const uid = () =>
  "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
export const now = () => new Date().toISOString();
