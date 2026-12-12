// The twin's router. The page address can only carry a plain #name, so a path is written as p--app--claims--<id>
// and the query string is kept in memory.
import { useSyncExternalStore } from "react";

export type Location = { pathname: string; search: string; params: Record<string, string | string[]> };

const listeners = new Set<() => void>();
let current: Location = { pathname: "/app", search: "", params: {} };
const past: string[] = [];

const toHash = (pathname: string) => "#p" + pathname.replace(/\/+$/, "").replace(/\//g, "--");
const fromHash = (hash: string) => (hash.startsWith("#p--") ? hash.slice(2).replace(/--/g, "/") : hash === "#p" ? "/" : null);

export function navigate(to: string, replace = false) {
  if (/^https?:|^mailto:|^tel:/.test(to)) return;
  const url = new URL(to, "http://twin" + current.pathname);
  if (!replace) past.push(current.pathname + current.search);
  current = { pathname: url.pathname.replace(/(.)\/+$/, "$1"), search: url.search, params: {} };
  try { window.history.replaceState(null, "", toHash(current.pathname)); } catch { /* the address stays */ }
  listeners.forEach((fn) => fn());
}

export function back() {
  const previous = past.pop();
  if (previous) navigate(previous, true);
}

export function setParams(params: Location["params"]) { current.params = params; }
export const location_ = () => current;
export const useLocation = () =>
  useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => current);

export function install(start: string) {
  current = { pathname: fromHash(window.location.hash) ?? start, search: "", params: {} };
  const w = window as unknown as Record<string, unknown>;
  w.__loc = {
    get pathname() { return current.pathname; },
    get search() { return current.search; },
    get hash() { return ""; },
    get href() { return "http://twin" + current.pathname + current.search; },
    set href(to: string) { navigate(to); },
    get origin() { return window.location.origin; },
    get host() { return window.location.host; },
    get hostname() { return window.location.hostname; },
    get protocol() { return window.location.protocol; },
    assign: (to: string) => navigate(to),
    replace: (to: string) => navigate(to, true),
    reload: () => listeners.forEach((fn) => fn()),
    toString() { return this.href; },
  };
  w.__history = {
    get state() { return null; },
    pushState: (_s: unknown, _t: string, to?: string) => to && navigate(to),
    replaceState: (_s: unknown, _t: string, to?: string) => {
      if (!to) return;
      const url = new URL(to, "http://twin" + current.pathname);
      current.pathname = url.pathname;
      current.search = url.search;
    },
    back,
    forward: () => undefined,
  };
  window.addEventListener("hashchange", () => {
    const path = fromHash(window.location.hash);
    if (path && path !== current.pathname) navigate(path);
  });
  // Plain links in the portal (not next/link) stay inside the twin.
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    const a = (event.target as HTMLElement).closest?.("a[href]");
    const href = a?.getAttribute("href");
    if (!href || !href.startsWith("/")) return;
    event.preventDefault();
    if (!href.startsWith("/api/")) navigate(href);
  });
}
