import { fill, loadMap, nameOf, th, type Command, type Difficulty, type GameNotification, type KingdomId, type PlayerView } from 'shared';
import mapJson from 'shared/maps/ayothaya-full.json';
import { create } from 'zustand';
import type { Clock, Host, HostEvents } from './net/connection.ts';
import { SPEEDS } from './net/connection.ts';
import { keepBrain, readBrain, type BrainConfig, type BrainStatus } from './net/brain-config.ts';
import { onlineHost } from './net/online.ts';
import { soloHost } from './net/solo.ts';
import { chime } from './sound.ts';

export const map = loadMap(mapJson);
export type Panel = 'research' | 'diplomacy' | 'trade' | 'spies' | 'news' | 'rank' | 'settings';
/** ส่วนของหน้าจอที่ย่อได้ จำไว้ในเครื่อง ยกเว้นแผงข้อมูลซึ่งเริ่มแบบเต็มเสมอ */
export type Part = 'top' | 'nav' | 'advisor' | 'speed' | 'panel';
export type Folded = Partial<Record<Part, boolean>>;
const FOLD_KEY = 'samo-folded';
const readFolded = (): Folded => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}') as Folded; } catch { return {}; } };
const keepFolded = (f: Folded) => { try { localStorage.setItem(FOLD_KEY, JSON.stringify({ ...f, panel: false })); } catch { /* เบราว์เซอร์ไม่ให้เก็บ ก็แค่ไม่จำ */ } return f; };
const MOTION_KEY = 'samo-motion';
/** ค่าเริ่มต้นตามที่เครื่องขอลดภาพเคลื่อนไหว ผู้เล่นเปลี่ยนเองได้ในตั้งค่า */
const readMotion = () => { let k: string | null = null; try { k = localStorage.getItem(MOTION_KEY); } catch { /* ใช้ค่าของเครื่อง */ } return k ? k === '1' : !matchMedia('(prefers-reduced-motion: reduce)').matches; };
const TRAIL_KEY = 'samo-trails';
const readTrails = () => { try { return localStorage.getItem(TRAIL_KEY) !== '0'; } catch { return true; } };
const showMotion = (on: boolean) => { document.documentElement.classList.toggle('still', !on); return on; };
export type NewsTab = 'news' | 'alerts' | 'battles' | 'chat';
export type Toast = { id: string; text: string; tone: 'urgent' | 'normal' | 'error'; provinceId?: string; chat?: true };
type S = {
  host?: Host; view?: PlayerView; clock?: Clock; status?: string; speed: number; pending: number;
  province?: string; armies: string[]; target?: string; panel?: Panel; toasts: Toast[];
  brain?: BrainConfig; brainStatus?: BrainStatus; setBrain: (c?: BrainConfig) => void; letters: number; letterFrom?: string; newsTab: NewsTab;
  trails: boolean; setTrails: (on: boolean) => void; motion: boolean; setMotion: (on: boolean) => void; folded: Folded; fold: (k: Part) => void; foldAll: (on: boolean) => void;
  focus?: { id: string; n: number }; sound: boolean; endSeen: boolean;
  solo: (o: { kingdom: KingdomId; difficulty: Difficulty } | 'load') => void; online: (id: string) => void; leave: () => void;
  send: (c: Command) => Promise<boolean>; setSpeed: (i: number) => void;
  pickProvince: (id?: string) => void; pickArmies: (ids: string[], add?: boolean) => void; setTarget: (id?: string) => void; open: (p?: Panel) => void;
  look: (id: string) => void; toast: (t: Omit<Toast, 'id'>) => void; drop: (id: string) => void; set: (p: Partial<S>) => void;
};
let tid = 0;
export const notifyText = (n: GameNotification) => fill(th.notify[n.kind], n.params) + (n.count ? ` (${n.count} ครั้ง)` : '');

export const useGame = create<S>((set, get) => {
  let last = '';
  const events: HostEvents = {
    onView: (view, clock) => {
      const s = get(), fresh = s.view ? view.notifications.filter((n) => !n.read && !s.view!.notifications.some((o) => o.id === n.id)) : [];
      set({ view, clock, armies: s.armies.filter((id) => view.armies[id]?.owner === view.me) });
      for (const n of fresh.filter((x) => x.priority !== 'low').slice(-3)) get().toast({ text: notifyText(n), tone: n.priority === 'urgent' ? 'urgent' : 'normal', provinceId: n.provinceId });
      const mail = s.view ? view.chat.filter((c) => c.from !== view.me && !s.view!.chat.some((o) => o.id === c.id)) : [];
      if (mail.length) {
        const reading = s.panel === 'news' && s.newsTab === 'chat' && !s.folded.panel;
        set({ letterFrom: mail.at(-1)!.from, letters: reading ? 0 : s.letters + mail.length });
        if (!reading) for (const c of mail.slice(-2)) get().toast({ text: `สาส์นจาก${nameOf(view, c.from)}: ${c.text}`, tone: 'normal', chat: true });
      }
      const urgent = fresh.find((n) => n.priority === 'urgent');
      if (urgent && urgent.id !== last && s.sound) { last = urgent.id; chime(); }
      // โหมดคนเดียว: ถูกโจมตีหรือเสียเมืองให้ลดความเร็วลงเพื่อให้ทันตัดสินใจ
      if (urgent && ['attacked', 'cityLost', 'warDeclared'].includes(urgent.kind) && s.speed === 3 && s.host?.kind === 'solo') get().setSpeed(1);
    },
    onClock: (clock) => set({ clock }),
    onStatus: (status) => set({ status }),
    onBrain: (brainStatus) => set((s) => {
      if (!s.brain || s.brain.spent === brainStatus.spent) return { brainStatus };
      const brain = { ...s.brain, spent: brainStatus.spent }; keepBrain(brain); return { brainStatus, brain };
    }),
  };
  const begin = (host: Host) => { get().host?.close(); set({ host, view: undefined, clock: undefined, province: undefined, armies: [], target: undefined, panel: undefined, toasts: [], speed: 0, status: undefined, endSeen: false, letters: 0, letterFrom: undefined, newsTab: 'news', brainStatus: undefined }); host.setBrain?.(get().brain); };
  return {
    speed: 0, pending: 0, armies: [], toasts: [], sound: true, endSeen: false, folded: readFolded(), motion: showMotion(readMotion()), trails: readTrails(), brain: readBrain(), letters: 0, newsTab: 'news',
    setBrain: (brain) => { keepBrain(brain); set({ brain, brainStatus: undefined }); get().host?.setBrain?.(brain); },
    setTrails: (trails) => { try { localStorage.setItem(TRAIL_KEY, trails ? '1' : '0'); } catch { /* ไม่จำ */ } set({ trails }); },
    setMotion: (on) => { try { localStorage.setItem(MOTION_KEY, on ? '1' : '0'); } catch { /* ไม่จำ */ } set({ motion: showMotion(on) }); },
    fold: (k) => set((s) => ({ folded: keepFolded({ ...s.folded, [k]: !s.folded[k] }) })),
    foldAll: (on) => set({ folded: keepFolded({ top: on, nav: on, advisor: on, speed: on, panel: on }) }),
    solo: (o) => begin(soloHost(o === 'load' ? { t: 'load' } : { t: 'new', ...o, seed: crypto.getRandomValues(new Uint32Array(1))[0] }, events)),
    online: (id) => begin(onlineHost(id, events)),
    leave: () => { get().host?.close(); set({ host: undefined, view: undefined, status: undefined }); },
    send: async (c) => {
      const h = get().host;
      if (!h) return false;
      set((s) => ({ pending: s.pending + 1 }));
      const a = await h.send(c);
      set((s) => ({ pending: s.pending - 1 }));
      if (!a.ok) get().toast({ text: a.error ?? th.err.invalid, tone: 'error' });
      return a.ok;
    },
    setSpeed: (i) => { get().host?.setRate?.(SPEEDS[i].rate); set({ speed: i }); },
    pickProvince: (id) => set({ province: id, armies: [], target: undefined, panel: undefined }),
    pickArmies: (ids, add) => set((s) => ({ armies: add ? [...new Set([...s.armies, ...ids])] : ids, province: undefined, target: undefined, panel: undefined })),
    setTarget: (target) => set({ target }),
    // กดเมนูคือขอดูแผง จึงขยายให้เสมอ กดซ้ำตอนแผงเต็มอยู่คือปิด
    open: (panel) => set((s) => ({ panel: s.panel === panel && !s.folded.panel ? undefined : panel, folded: { ...s.folded, panel: false }, province: undefined, armies: [], target: undefined })),
    look: (id) => set((s) => ({ focus: { id, n: (s.focus?.n ?? 0) + 1 } })),
    toast: (t) => { const id = `t${++tid}`; set((s) => ({ toasts: [...s.toasts.filter((x) => x.text !== t.text), { ...t, id }].slice(-4) })); setTimeout(() => get().drop(id), t.tone === 'urgent' ? 9000 : 5000); },
    drop: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    set,
  };
});
export const gameNow = (c?: Clock) => (c ? c.gameTime + (Date.now() - c.realAt) * c.rate : 0);
