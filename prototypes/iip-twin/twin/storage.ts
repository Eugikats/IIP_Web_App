// Some frames give a page no storage at all, and reading it then throws. Keep values in memory instead, so the
// twin still runs; test changes then last until the page is reloaded. Must stay the first import of main.tsx.
for (const name of ["localStorage", "sessionStorage"] as const) {
  try {
    window[name].getItem("iip.twin");
  } catch {
    const held = new Map<string, string>();
    const memory: Storage = {
      get length() { return held.size; },
      key: (i) => [...held.keys()][i] ?? null,
      getItem: (k) => held.get(k) ?? null,
      setItem: (k, v) => { held.set(k, String(v)); },
      removeItem: (k) => { held.delete(k); },
      clear: () => held.clear(),
    };
    Object.defineProperty(window, name, { configurable: true, value: memory });
  }
}
try { void document.cookie; } catch { Object.defineProperty(document, "cookie", { configurable: true, get: () => "", set: () => {} }); }
export {};
