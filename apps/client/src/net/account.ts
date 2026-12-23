/** บัญชีผู้เล่น: เล่นได้โดยไม่ต้องมี เซฟในเครื่องเป็นตัวจริงเสมอ บัญชีเป็นสำเนาที่ตามไปทุกเครื่อง */
import { create } from 'zustand';
import { mergeTale, toGameDay, type KingdomId, type TaleMemo } from 'shared';
import { keepMedals, type Medals } from '../medals.ts';
import { keepTale } from '../tale.ts';
import { useGame } from '../store.ts';
import { clearSave, readSave, writeSave, type Save, type SaveKey } from './save.ts';

declare const __ACCOUNTS__: boolean;
/** เปิดเมื่อเว็บต่อฐานข้อมูลแล้วเท่านั้น */
export const ACCOUNTS = __ACCOUNTS__;
/** รอบปกติมี kingdom เนื้อเรื่องมี chapter */
export type Info = { kingdom?: KingdomId; chapter?: string; day: number; savedAt: number };
type Cloud = { rev: number; info: Info | null };
type All = Cloud & { name: string; medals: Medals; tale: TaleMemo; taleSave: Cloud };
type Seen = { rev: number; synced: number };
/** rev = รุ่นบนบัญชีที่เครื่องนี้รู้จัก, synced = savedAt ของเซฟในเครื่องที่ส่งขึ้นหรือดึงลงมาล่าสุด (0 = ไม่มีเซฟ) */
type Kept = Seen & { token: string; name: string; tale?: Seen };
type State = { me?: Kept; busy: boolean; at?: number; problem?: string; /** บัญชีมีเกมอื่นที่ต่างจากในเครื่องนี้ */ other: Partial<Record<SaveKey, Cloud>> };
const KEY = 'samo-account';
const read = (): Kept | undefined => { try { const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Kept | null; return o && typeof o.token === 'string' && typeof o.rev === 'number' ? o : undefined; } catch { return undefined; } };
export const useAccount = create<State>(() => ({ me: ACCOUNTS ? read() : undefined, busy: false, other: {} }));
const set = useAccount.setState, get = useAccount.getState;
const keep = (me: Kept | undefined) => { try { if (me) localStorage.setItem(KEY, JSON.stringify(me)); else localStorage.removeItem(KEY); } catch { /* ไม่จำ */ } set({ me }); };
const know = (p: Partial<Kept>) => { const me = get().me; if (me) keep({ ...me, ...p }); };

export class AccountError extends Error { constructor(readonly status: number, m: string) { super(m); } }
async function call<T>(path: string, body?: unknown): Promise<T> {
  const token = get().me?.token, text = body === undefined ? undefined : JSON.stringify(body);
  let r: Response;
  try { r = await fetch(`/api/account${path}`, { method: text === undefined ? 'GET' : 'POST', headers: { ...(text === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: text, keepalive: !!text && text.length < 60000 }); } catch { throw new AccountError(0, 'ติดต่อบัญชีไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'); }
  const j = await r.json().catch(() => ({})) as T & { error?: string };
  if (!r.ok) throw new AccountError(r.status, j.error ?? 'ระบบบัญชีขัดข้อง ลองใหม่ภายหลัง');
  return j;
}
const pipe = async (b: Blob, s: CompressionStream | DecompressionStream) => new Response(b.stream().pipeThrough(s as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).blob();
async function pack(s: Save) { const u = new Uint8Array(await (await pipe(new Blob([JSON.stringify(s)]), new CompressionStream('gzip'))).arrayBuffer()); let t = ''; for (const x of u) t += String.fromCharCode(x); return btoa(t); }
async function unpack(t: string, k: SaveKey) {
  const s = JSON.parse(await (await pipe(new Blob([Uint8Array.from(atob(t), (c) => c.charCodeAt(0))]), new DecompressionStream('gzip'))).text()) as Save;
  if (s?.key !== k || !s.state?.provinces || !!s.state.tale !== (k === 'tale') || !s.state.players?.[s.me]) throw new AccountError(422, 'เกมในบัญชีเสีย เปิดไม่ได้');
  return s;
}

// ทำทีละงานเสมอ เพื่อไม่ให้การส่งสองครั้งแย่งรุ่นกันเอง
let line: Promise<unknown> = Promise.resolve();
const queue = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
const failed = (e: unknown) => {
  const x = e instanceof AccountError ? e : new AccountError(0, 'บันทึกขึ้นบัญชีไม่ได้');
  // token หมดอายุ: ออกจากบัญชีแต่ไม่แตะเซฟกับเหรียญในเครื่อง
  if (x.status === 401) { keep(undefined); set({ problem: 'หมดเวลาเข้าสู่ระบบ เข้าใหม่เพื่อบันทึกต่อ ข้อมูลในเครื่องยังอยู่' }); } else set({ problem: x.message });
};
async function pushMedals(cloud?: Medals) {
  const mine = useGame.getState().medals;
  if (cloud && Object.keys(mine).every((k) => cloud[k])) return take(cloud);
  if (Object.keys(mine).length) take((await call<{ medals: Medals }>('/medals', { medals: mine })).medals);
}
const take = (cloud: Medals) => { const medals = { ...useGame.getState().medals, ...cloud }; keepMedals(medals); useGame.setState({ medals }); };
async function pushTale(cloud?: TaleMemo) {
  const mine = useGame.getState().tale;
  if (cloud) { const all = mergeTale(cloud, mine); if (Object.keys(all).every((k) => all[k] === cloud[k])) return takeTale(cloud); }
  if (Object.keys(mine).length) takeTale((await call<{ tale: TaleMemo }>('/tale', { tale: mine })).tale);
}
/** ระหว่างรอคำตอบอาจเพิ่งผ่านด่านเพิ่ม จึงรวมกับของในเครื่องอีกครั้ง */
const takeTale = (cloud: TaleMemo) => { const tale = mergeTale(cloud, useGame.getState().tale); keepTale(tale); useGame.setState({ tale }); };
const PATH: Record<SaveKey, string> = { solo: '/save', tale: '/tale-save' };
/** รุ่นที่เครื่องนี้รู้จักของแต่ละช่อง */
const seen = (k: SaveKey): Seen => { const me = get().me!; return k === 'solo' ? { rev: me.rev, synced: me.synced } : me.tale ?? { rev: 0, synced: 0 }; };
const mark = (k: SaveKey, v: Partial<Seen>) => { if (get().me) know(k === 'solo' ? v : { tale: { ...seen(k), ...v } }); };
const clash = (k: SaveKey, c?: Cloud) => { const { [k]: _, ...rest } = get().other; void _; set({ other: c ? { ...rest, [k]: c } : rest }); };
const warn = (k: SaveKey, c: Cloud) => {
  clash(k, c); const g = useGame.getState();
  if (g.host && (k === 'tale') === !!g.view?.tale) g.toast({ text: 'มีเกมใหม่กว่าจากเครื่องอื่น รอบนี้บันทึกในเครื่องนี้เท่านั้น เลือกได้ที่หน้าแรก', tone: 'urgent' });
};
const about = (s: Save) => ({ ...(s.state.tale ? { chapter: s.state.tale.id } : { kingdom: s.kingdom }), day: toGameDay(s.state.time), savedAt: s.savedAt });
async function push(k: SaveKey) {
  if (!get().me || get().other[k]) return;
  const s = await readSave(k), stamp = s?.savedAt ?? 0, { rev, synced } = seen(k);
  if (stamp === synced) return;
  try {
    const r = await call<{ rev: number }>(PATH[k], { rev, info: s ? about(s) : null, save: s ? await pack(s) : null });
    mark(k, { rev: r.rev, synced: stamp }); set({ at: Date.now() });
  } catch (e) {
    if (!(e instanceof AccountError) || e.status !== 409) throw e;
    const c = await call<All>(''); warn(k, k === 'solo' ? { rev: c.rev, info: c.info } : c.taleSave);
  }
}
/** ask = ผู้เล่นเลือกเอง ถ้าไม่ใช่และเพิ่งเปิดเกมระหว่างรอ ต้องไม่เปลี่ยนเซฟใต้เกมที่กำลังเล่น */
async function pull(k: SaveKey, ask = false) {
  const c = await call<Cloud & { save: string | null }>(PATH[k]), s = c.save ? await unpack(c.save, k) : undefined, g = useGame.getState();
  if (!ask && (g.host || g.opening)) return warn(k, { rev: c.rev, info: c.info });
  if (s) await writeSave(s); else await clearSave(k);
  mark(k, { rev: c.rev, synced: s?.savedAt ?? 0 }); clash(k); set({ at: Date.now() });
}
const settle = async (k: SaveKey, c: Cloud) => {
  const { rev, synced } = seen(k), stamp = (await readSave(k))?.savedAt ?? 0;
  if (c.rev === rev) { clash(k); await push(k); } else if (stamp === synced) await pull(k); else warn(k, { rev: c.rev, info: c.info });
};
const work = (f: () => Promise<void>) => queue(async () => { if (!ACCOUNTS || !get().me) return; set({ busy: true }); try { await f(); if (get().me) set({ problem: undefined }); } catch (e) { failed(e); } finally { set({ busy: false }); } });
/** ระหว่างเล่น: ส่งเซฟล่าสุดขึ้นบัญชี ไม่มีอะไรเปลี่ยนก็ไม่ส่ง */
export const sync = () => work(async () => { await push('solo'); await push('tale'); });
export const syncMedals = () => work(() => pushMedals());
export const syncTale = () => work(() => pushTale());
/** หน้าแรก: ดึงของใหม่จากบัญชี ถ้าทั้งสองที่มีเกมคนละเกมให้ผู้เล่นเลือกเอง */
export const refresh = () => work(async () => {
  await useGame.getState().closing;
  const c = await call<All>('');
  await pushMedals(c.medals); await pushTale(c.tale);
  await settle('solo', c); await settle('tale', c.taleSave);
});
/** เล่นเกมจากบัญชี ทิ้งเกมในเครื่องนี้ */
export const takeCloud = async (k: SaveKey = 'solo') => { await work(() => pull(k, true)); return !get().other[k]; };
/** เล่นเกมในเครื่องนี้ต่อ ครั้งถัดไปที่ส่งจะทับเกมในบัญชี */
export const keepLocal = (k: SaveKey = 'solo') => { const o = get().other[k]; if (o) { mark(k, { rev: o.rev, synced: -1 }); clash(k); } };

type Entry = { token: string; name: string; recovery?: string };
const enter = async (path: string, body: unknown) => { const r = await call<Entry>(path, body); keep({ token: r.token, name: r.name, rev: 0, synced: 0 }); set({ other: {}, problem: undefined }); await refresh(); return r.recovery; };
export const register = (name: string, password: string) => enter('/register', { name, password });
export const login = (name: string, password: string) => enter('/login', { name, password });
export const reset = (name: string, recovery: string, password: string) => enter('/reset', { name, recovery, password });
const forget = async () => { keep(undefined); set({ other: {}, at: undefined, problem: undefined }); };
/** ออก: ส่งของล่าสุดขึ้นก่อน แล้วล้างเครื่องนี้ คนถัดไปที่ใช้เครื่องเดียวกันจะได้ไม่เห็นเกมของเรา */
export const logout = async () => {
  await refresh(); const s = get();
  if (!s.me) return;
  if (s.other.solo || s.other.tale) throw new AccountError(409, `เลือกก่อนว่าจะเก็บเกมไหนที่หน้า ${s.other.solo ? 'เล่นคนเดียว' : 'เนื้อเรื่อง'} แล้วค่อยออก`);
  if (s.problem) throw new AccountError(0, `ยังไม่ได้ออก เพราะ${s.problem}`);
  await call('/logout', {}).catch(() => {});
  await forget(); await clearSave(); await clearSave('tale'); keepMedals({}); keepTale({}); useGame.setState({ medals: {}, tale: {} });
};
/** ลบบัญชี: ข้อมูลในเครื่องนี้ยังอยู่ */
export const remove = async (password: string) => { await call('/delete', { password }); await forget(); };

if (ACCOUNTS) {
  // เกมบันทึกลงเครื่องทุกวันในเกม ส่งขึ้นบัญชีไม่เกินนาทีละครั้ง และตอนสลับแอป
  const save = () => { const h = useGame.getState().host; if (h?.kind === 'solo' && get().me) void (h as { save?: () => Promise<unknown> }).save?.().then(sync); };
  setInterval(save, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
}
