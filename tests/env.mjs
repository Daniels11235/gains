// Testumgebung ohne Browser: kleine Nachbauten von IndexedDB, localStorage und fetch.
// So laufen die Logik-Module von GAINS direkt in Node, ohne zusätzliche Pakete.
import { readFile } from 'node:fs/promises';

const clone = (v) => (v === undefined ? undefined : structuredClone(v));

export function fakeIDB() {
  const stores = new Map();
  const later = (fn) => setTimeout(fn, 0);
  const db = {
    objectStoreNames: { contains: (n) => stores.has(n) },
    createObjectStore: (n) => { stores.set(n, new Map()); },
    transaction: (n) => {
      const m = stores.get(n), tx = {};
      const req = (fn) => { const r = {}; later(() => { r.result = fn(); r.onsuccess && r.onsuccess(); later(() => tx.oncomplete && tx.oncomplete()); }); return r; };
      tx.objectStore = () => ({
        get: (k) => req(() => clone(m.get(k))),
        put: (v, k) => { const c = clone(v); return req(() => { m.set(k, c); }); },
        delete: (k) => req(() => { m.delete(k); }),
        getAllKeys: () => req(() => [...m.keys()]),
      });
      return tx;
    },
  };
  return {
    stores,
    open: () => { const r = {}; later(() => { r.result = db; if (!stores.size) r.onupgradeneeded && r.onupgradeneeded(); r.onsuccess && r.onsuccess(); }); return r; },
  };
}

const ls = new Map();
globalThis.window = globalThis;
globalThis.addEventListener ||= () => {};
globalThis.document = { addEventListener() {}, visibilityState: 'visible', documentElement: { dataset: {} } };
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
globalThis.indexedDB = fakeIDB();
globalThis.fetch = async (u) => ({ json: async () => JSON.parse(await readFile(new URL('../' + u, import.meta.url), 'utf8')) });

export const store = await import('../js/store.js');
export const data = await import('../js/data.js');
await store.load();
await data.loadExercises();
export const { state } = store;
// Frischer Zustand für jeden Test
export const reset = () => store.resetAll();
