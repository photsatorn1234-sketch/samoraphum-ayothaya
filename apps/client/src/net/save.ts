import type { GameState, KingdomId } from 'shared';
export type SaveKey = 'solo' | 'tale';
export type Save = { /** รอบปกติกับเนื้อเรื่องเก็บคนละช่อง */ key: SaveKey; state: GameState; me: string; kingdom: KingdomId; savedAt: number };
const db = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open('samoraphum', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('saves', { keyPath: 'key' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await db();
  return new Promise<T>((res, rej) => { const q = f(d.transaction('saves', mode).objectStore('saves')); q.onsuccess = () => { res(q.result); d.close(); }; q.onerror = () => { rej(q.error); d.close(); }; });
};
export const writeSave = (s: Save) => run('readwrite', (o) => o.put(s)).then(() => {}, () => {});
export const readSave = (key: SaveKey = 'solo') => run<Save | undefined>('readonly', (o) => o.get(key)).catch(() => undefined);
export const clearSave = (key: SaveKey = 'solo') => run('readwrite', (o) => o.delete(key)).then(() => {}, () => {});
