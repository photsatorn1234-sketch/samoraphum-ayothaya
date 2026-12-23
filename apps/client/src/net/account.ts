/** บัญชีผู้เล่น: เล่นได้โดยไม่ต้องมี เซฟในเครื่องเป็นตัวจริงเสมอ บัญชีเป็นสำเนาที่ตามไปทุกเครื่อง */
import { create } from 'zustand';
import { mergeTale, toGameDay, type KingdomId, type TaleMemo } from 'shared';
import { keepMedals, type Medals } from '../medals.ts';
import { keepTale } from '../tale.ts';
import { useGame } from '../store.ts';
import { clearSave, readSave, writeSave, type Save } from './save.ts';

declare const __ACCOUNTS__: boolean;
/** เปิดเมื่อเว็บต่อฐานข้อมูลแล้วเท่านั้น */
export const ACCOUNTS = __ACCOUNTS__;
export type Info = { kingdom: KingdomId; day: number; savedAt: number };
/** rev = รุ่นบนบัญชีที่เครื่องนี้รู้จัก, synced = savedAt ของเซฟในเครื่องที่ส่งขึ้นหรือดึงลงมาล่าสุด (0 = ไม่มีเซฟ) */
type Kept = { token: string; name: string; rev: number; synced: number };
type State = { me?: Kept; busy: boolean; at?: number; problem?: string; /** บัญชีมีเกมอื่นที่ต่างจากในเครื่องนี้ */ other?: { rev: number; info: Info | null } };
const KEY = 'samo-account';
const read = (): Kept | undefined => { try { const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Kept | null; return o && typeof o.token === 'string' && typeof o.rev === 'number' ? o : undefined; } catch { return undefined; } };
export const useAccount = create<State>(() => ({ me: ACCOUNTS ? read() : undefined, busy: false }));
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
async function unpack(t: string) {
  const s = JSON.parse(await (await pipe(new Blob([Uint8Array.from(atob(t), (c) => c.charCodeAt(0))]), new DecompressionStream('gzip'))).text()) as Save;
  if (s?.key !== 'solo' || !s.state?.provinces || !s.state.players?.[s.me]) throw new AccountError(422, 'เกมในบัญชีเสีย เปิดไม่ได้');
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
async function push() {
  const me = get().me, s = await readSave(), stamp = s?.savedAt ?? 0;
  if (!me || stamp === me.synced || get().other) return;
  try {
    const { rev } = await call<{ rev: number }>('/save', { rev: me.rev, info: s ? { kingdom: s.kingdom, day: toGameDay(s.state.time), savedAt: s.savedAt } : null, save: s ? await pack(s) : null });
    know({ rev, synced: stamp }); set({ at: Date.now() });
  } catch (e) {
    if (!(e instanceof AccountError) || e.status !== 409) throw e;
    const c = await call<{ rev: number; info: Info | null }>(''); set({ other: { rev: c.rev, info: c.info } });
    if (useGame.getState().host) useGame.getState().toast({ text: 'มีเกมใหม่กว่าจากเครื่องอื่น รอบนี้บันทึกในเครื่องนี้เท่านั้น เลือกได้ที่หน้าแรก', tone: 'urgent' });
  }
}
async function pull() {
  const c = await call<{ rev: number; info: Info | null; save: string | null }>('/save'), s = c.save ? await unpack(c.save) : undefined;
  if (s) await writeSave(s); else await clearSave();
  know({ rev: c.rev, synced: s?.savedAt ?? 0 }); set({ other: undefined, at: Date.now() });
}
const work = (f: () => Promise<void>) => queue(async () => { if (!ACCOUNTS || !get().me) return; set({ busy: true }); try { await f(); if (get().me) set({ problem: undefined }); } catch (e) { failed(e); } finally { set({ busy: false }); } });
/** ระหว่างเล่น: ส่งเซฟล่าสุดขึ้นบัญชี ไม่มีอะไรเปลี่ยนก็ไม่ส่ง */
export const sync = () => work(push);
export const syncMedals = () => work(() => pushMedals());
export const syncTale = () => work(() => pushTale());
/** หน้าแรก: ดึงของใหม่จากบัญชี ถ้าทั้งสองที่มีเกมคนละเกมให้ผู้เล่นเลือกเอง */
export const refresh = () => work(async () => {
  await useGame.getState().closing;
  const c = await call<{ name: string; rev: number; info: Info | null; medals: Medals; tale: TaleMemo }>('');
  await pushMedals(c.medals); await pushTale(c.tale);
  const me = get().me!, stamp = (await readSave())?.savedAt ?? 0;
  if (c.rev === me.rev) { set({ other: undefined }); await push(); } else if (stamp === me.synced) await pull(); else set({ other: { rev: c.rev, info: c.info } });
});
/** เล่นเกมจากบัญชี ทิ้งเกมในเครื่องนี้ */
export const takeCloud = async () => { await work(pull); return !get().other; };
/** เล่นเกมในเครื่องนี้ต่อ ครั้งถัดไปที่ส่งจะทับเกมในบัญชี */
export const keepLocal = () => { const o = get().other; if (o) { know({ rev: o.rev, synced: -1 }); set({ other: undefined }); } };

type Entry = { token: string; name: string; recovery?: string };
const enter = async (path: string, body: unknown) => { const r = await call<Entry>(path, body); keep({ token: r.token, name: r.name, rev: 0, synced: 0 }); set({ other: undefined, problem: undefined }); await refresh(); return r.recovery; };
export const register = (name: string, password: string) => enter('/register', { name, password });
export const login = (name: string, password: string) => enter('/login', { name, password });
export const reset = (name: string, recovery: string, password: string) => enter('/reset', { name, recovery, password });
const forget = async () => { keep(undefined); set({ other: undefined, at: undefined, problem: undefined }); };
/** ออก: ส่งของล่าสุดขึ้นก่อน แล้วล้างเครื่องนี้ คนถัดไปที่ใช้เครื่องเดียวกันจะได้ไม่เห็นเกมของเรา */
export const logout = async () => {
  await refresh(); const s = get();
  if (!s.me) return;
  if (s.other) throw new AccountError(409, 'เลือกก่อนว่าจะเก็บเกมไหน แล้วค่อยออก');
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
