import { DAY, fill, nameOf, season, toGameDay, warsOf, th, type Command, type Difficulty, type GameNotification, type KingdomId, type Pace, type PlayerView, type TaleMemo } from 'shared';
import { create } from 'zustand';
import type { Clock, Host, HostEvents } from './net/connection.ts';
import { SPEEDS } from './net/connection.ts';
import { keepBrain, readBrain, type BrainConfig, type BrainStatus } from './net/brain-config.ts';
import { onlineHost } from './net/online.ts';
import { soloHost } from './net/solo.ts';
import { sync, syncMedals, syncTale } from './net/account.ts';
import { heroFor, keepTale, readTale, record } from './tale.ts';
import { keepMedals, readMedals, type Medals } from './medals.ts';
import { armsAt, corpsOf } from './forces.ts';
import { HOME, fetchMap } from './regions.ts';
import { readSave } from './net/save.ts';
import { play, readAudio, setAudio, setScene, type AudioPrefs, type Sfx } from './sound.ts';

/** แผนที่ของเกมที่เปิดอยู่ เปลี่ยนเฉพาะตอนเริ่มหรือเปิดเกม ค่าที่คำนวณจากแผนที่จึงห้ามเก็บไว้ระดับไฟล์ */
export let map = HOME;
export type ProvinceTab = 'info' | 'build' | 'recruit';
export type Panel = 'guide' | 'research' | 'diplomacy' | 'trade' | 'spies' | 'news' | 'rank' | 'settings';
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
/** บทสอน: จำว่าผู้เล่นคนนี้ผ่านอะไรแล้ว ไม่ผูกกับรอบที่เล่น | first: ยังไม่เคยเล่นในเครื่องนี้ */
export type GuideMemo = { done: string[]; seen: string[]; off: boolean; first?: boolean };
const GUIDE_KEY = 'samo-guide';
const readGuide = (): GuideMemo => { try { const g = JSON.parse(localStorage.getItem(GUIDE_KEY) ?? 'null') as Partial<GuideMemo> | null; if (g) return { done: Array.isArray(g.done) ? g.done : [], seen: Array.isArray(g.seen) ? g.seen : [], off: !!g.off }; } catch { /* เริ่มใหม่ */ } return { done: [], seen: [], off: false, first: true }; };
export type NewsTab = 'news' | 'alerts' | 'battles' | 'chat';
export type Toast = { id: string; text: string; tone: 'urgent' | 'normal' | 'error'; provinceId?: string; chat?: true; medal?: true };
type S = {
  host?: Host; view?: PlayerView; clock?: Clock; status?: string; speed: number; pending: number;
  province?: string; armies: string[]; target?: string; panel?: Panel; toasts: Toast[];
  brain?: BrainConfig; brainStatus?: BrainStatus; setBrain: (c?: BrainConfig) => void; letters: number; letterFrom?: string; newsTab: NewsTab;
  trails: boolean; setTrails: (on: boolean) => void; motion: boolean; setMotion: (on: boolean) => void; folded: Folded; fold: (k: Part) => void; foldAll: (on: boolean) => void;
  /** เหตุการณ์ที่ย่อไว้ก่อน */ later?: string; /** เวลาจริงที่เริ่มหรือกลับมาเล่นรอบนี้ */ began: number; rankTab: 'rank' | 'feats'; medals: Medals; award: (ids: string[]) => void;
  provinceTab: ProvinceTab; guide: GuideMemo; setGuide: (g: Partial<GuideMemo>) => void; /** คำแนะนำที่พักไว้จนถึงเวลาในเกม */ snooze: Record<string, number>; /** เมืองที่บทสอนกำลังชี้บนแผนที่ */ mark?: string; topic?: string;
  focus?: { id: string; n: number }; /** ขอบจอวาบตอนเกิดเรื่องใหญ่ */ edge?: { n: number; tone: 'bad' | 'good' }; audio: AudioPrefs; setAudio: (p: Partial<AudioPrefs>) => void; endSeen: boolean;
  /** วันที่เริ่มข้าม และความเร็วที่จะกลับไป */ skip?: number; skipFrom: number; skipAhead: () => void; cheer?: { n: number; title: string; text: string }; tale: TaleMemo;
  solo: (o: { kingdom: KingdomId; difficulty: Difficulty; pace?: Pace; mapId?: string } | { tale: string; difficulty: Difficulty } | 'load' | 'load-tale') => Promise<void>; /** กำลังเปิดแผนที่ของเกม */ opening: boolean; /** เปิดเกมไม่ได้ แสดงที่หน้าแรก */ openError?: string; online: (id: string) => void; leave: () => void; /** รอเซฟสุดท้ายของรอบที่เพิ่งออก */ closing?: Promise<void>;
  send: (c: Command) => Promise<boolean>; setSpeed: (i: number) => void;
  pickProvince: (id?: string, tab?: ProvinceTab) => void; pickArmies: (ids: string[], add?: boolean) => void; setTarget: (id?: string) => void; open: (p?: Panel) => void;
  look: (id: string) => void; toast: (t: Omit<Toast, 'id'>) => void; drop: (id: string) => void; set: (p: Partial<S>) => void;
};
let tid = 0;
export const notifyText = (n: GameNotification) => fill(th.notify[n.kind], n.params) + (n.count ? ` (${n.count} ครั้ง)` : '');

/** เสียงของเหตุการณ์ที่เกิดกับเรา และเสียงตอบรับคำสั่ง */
const CUE: Partial<Record<GameNotification['kind'], Sfx>> = {
  buildDone: 'done', recruitDone: 'recruit', armyArrived: 'arrive', floodSoon: 'storm', mercLeft: 'deny', attacked: 'gong', battleWon: 'win', battleLost: 'lose', cityTaken: 'taken', cityLost: 'lost', rebellion: 'burn', shortage: 'deny', proposal: 'offer', proposalAccepted: 'peace', proposalRejected: 'deny',
  warDeclared: 'war', spySuccess: 'spy', spyFailed: 'spy', spyCaught: 'spy', enemySpyCaught: 'spy', researchDone: 'learned', voyageTraded: 'coin', voyageHome: 'coin', marketTrade: 'coin', vassalAttacked: 'gong', blockaded: 'blockade', blockadeEnd: 'peace', fortFire: 'cannon', event: 'offer', questDone: 'learned', leaderUp: 'learned', leaderFell: 'lose', leaderFled: 'arrive',
};
const LOUD: Sfx[] = ['blockade', 'burn', 'war', 'lost', 'taken', 'gong', 'win', 'lose'];
const SENT: Partial<Record<Command['type'], Sfx>> = { moveArmy: 'march', recruit: 'recruit', build: 'build', research: 'page', chat: 'page', propose: 'page', portTrade: 'coin', placeOrder: 'coin', sendVoyage: 'arrive', hireSpy: 'spy', moveSpy: 'spy', startMission: 'spy', mergeArmies: 'recruit', splitArmy: 'recruit' };
/** ข้ามไปเหตุการณ์ถัดไป: 1 วันในเกม = 4 วินาที ไม่เกินกี่วันต่อครั้ง */
const SKIP_RATE = 1440 / 4000, SKIP_DAYS = 2;
/** เรื่องที่ควรฉลอง: ยึดเมืองหลวง หรือชนะทั้งที่คนน้อยกว่า */
function cheerFor(v: PlayerView, was: PlayerView, fresh: GameNotification[]): { title: string; text: string } | undefined {
  const seat = fresh.find((n) => n.kind === 'cityTaken' && n.provinceId && map.byId[n.provinceId].isCapitalOf);
  if (seat) { const p = map.byId[seat.provinceId!]; return { title: `ยึด${p.name}ได้แล้ว`, text: `เมืองหลวงของ${th.kingdom[p.isCapitalOf!]}เปลี่ยนมือแล้ว` }; }
  const count = (x: { start: Partial<Record<string, number>> }) => Math.round(Object.values(x.start).reduce<number>((a, b) => a + (b ?? 0), 0));
  for (const r of v.reports) {
    if (r.winner === 'draw' || !r[r.winner].owners.includes(v.me) || was.reports.some((o) => o.id === r.id)) continue;
    const we = count(r[r.winner]), they = count(r[r.winner === 'att' ? 'def' : 'att']);
    if (they >= 6 && they >= we * 1.3) return { title: `พลิกชนะที่${map.byId[r.provinceId].name}`, text: `ทัพเรา ${we} กอง ชนะข้าศึก ${they} กอง` };
  }
}
export const useGame = create<S>((set, get) => {
  let last = '';
  const events: HostEvents = {
    onView: (view, clock) => {
      const s = get(), fresh = s.view ? view.notifications.filter((n) => !n.read && !s.view!.notifications.some((o) => o.id === n.id)) : [];
      set({ view, clock, armies: s.armies.filter((id) => view.armies[id]?.owner === view.me) });
      for (const n of fresh.filter((x) => x.priority !== 'low' && x.kind !== 'event').slice(-3)) get().toast({ text: notifyText(n), tone: n.priority === 'urgent' ? 'urgent' : 'normal', provinceId: n.provinceId });
      const mail = s.view ? view.chat.filter((c) => c.from !== view.me && !s.view!.chat.some((o) => o.id === c.id)) : [];
      if (mail.length) {
        const reading = s.panel === 'news' && s.newsTab === 'chat' && !s.folded.panel;
        set({ letterFrom: mail.at(-1)!.from, letters: reading ? 0 : s.letters + mail.length });
        if (!reading) for (const c of mail.slice(-2)) get().toast({ text: `สาส์นจาก${nameOf(view, c.from)}: ${c.text}`, tone: 'normal', chat: true });
      }
      const urgent = fresh.find((n) => n.priority === 'urgent');
      // เรื่องสำคัญที่สุดในรอบนี้ได้เสียงก่อน เปิดได้ไม่เกินสองเสียงพร้อมกัน
      const cues = [...new Set(fresh.map((n) => (n.kind === 'relationChanged' && warsOf(view, view.me).length < warsOf(s.view!, view.me).length ? 'peace' : CUE[n.kind])).filter((x): x is Sfx => !!x))];
      if (urgent && urgent.id !== last) { last = urgent.id; if (!cues.some((c) => LOUD.includes(c))) cues.unshift('gong'); }
      const has = (...k: GameNotification['kind'][]) => fresh.some((n) => k.includes(n.kind)), tone = has('cityLost', 'warDeclared', 'attacked', 'rebellion') ? 'bad' : has('cityTaken', 'battleWon', 'researchDone', 'leaderUp') ? 'good' : undefined;
      if (tone) set({ edge: { n: (s.edge?.n ?? 0) + 1, tone } });
      if (s.view && toGameDay(view.time) > toGameDay(s.view.time) && !cues.length) play('dawn');
      if (mail.length) cues.push('letter');
      cues.sort((a, b) => Number(LOUD.includes(b)) - Number(LOUD.includes(a))).slice(0, 2).forEach(play);
      const over = !!view.result || view.players[view.me].eliminatedAt !== undefined, was = !!s.view && (!!s.view.result || s.view.players[view.me].eliminatedAt !== undefined);
      if (over && view.tale && view.result && !was) { const tale = record(view, s.tale); keepTale(tale); set({ tale }); void syncTale(); }
      if (s.view && !over) { const cheer = cheerFor(view, s.view, fresh); if (cheer) { set({ cheer: { ...cheer, n: (s.cheer?.n ?? 0) + 1 } }); play('triumph'); } }
      if (over && s.view && !was) play(view.result?.winners.includes(view.me) ? 'triumph' : 'fall');
      const fights = Object.values(view.armies).filter((a) => a.owner === view.me && !a.leg && !!view.battles[a.at]).map((a) => a.at);
      setScene({ play: true, mode: warsOf(view, view.me).length ? 'war' : 'peace', battle: !over && fights.length > 0, naval: fights.some((id) => map.byId[id].terrain === 'sea' || view.battles[id].naval), arms: [...new Set(fights.flatMap((id) => armsAt(view, id)))].join(), season: season(toGameDay(view.time)) });
      // โหมดคนเดียว: ถูกโจมตีหรือเสียเมืองให้ลดความเร็วลงเพื่อให้ทันตัดสินใจ
      if (urgent && ['attacked', 'cityLost', 'warDeclared', 'blockaded'].includes(urgent.kind) && s.speed === 3 && s.host?.kind === 'solo') get().setSpeed(1);
      if (s.view && s.skip !== undefined) {
        const calm = !over && !mail.length && !fresh.some((n) => n.kind !== 'marketTrade') && view.players[view.me].event?.id === s.view.players[view.me].event?.id && view.tale?.told.length === s.view.tale?.told.length && fights.length <= Object.values(s.view.armies).filter((a) => a.owner === view.me && !a.leg && !!s.view!.battles[a.at]).length;
        if (!calm) get().setSpeed(urgent ? Math.min(1, s.skip) : s.skip); else if (view.time - s.skipFrom >= SKIP_DAYS * DAY) { get().setSpeed(s.skip); get().toast({ text: `ผ่านไป ${SKIP_DAYS} วัน ยังไม่มีเรื่องใหม่`, tone: 'normal' }); }
      }
    },
    onClock: (clock) => set({ clock }),
    onStatus: (status) => set({ status }),
    onBrain: (brainStatus) => set((s) => {
      if (!s.brain || s.brain.spent === brainStatus.spent) return { brainStatus };
      const brain = { ...s.brain, spent: brainStatus.spent }; keepBrain(brain); return { brainStatus, brain };
    }),
  };
  const begin = (host: Host) => { get().host?.close(); set({ host, view: undefined, clock: undefined, province: undefined, armies: [], target: undefined, panel: undefined, toasts: [], speed: 0, status: undefined, endSeen: false, letters: 0, letterFrom: undefined, newsTab: 'news', brainStatus: undefined, edge: undefined, snooze: {}, mark: undefined, later: undefined, skip: undefined, cheer: undefined, began: Date.now() }); host.setBrain?.(get().brain); };
  return {
    began: 0, opening: false, rankTab: 'rank', medals: readMedals(), tale: readTale(), skipFrom: 0,
    award: (ids) => {
      const v = get().view!, fresh = ids.filter((id) => !get().medals[id]);
      if (!fresh.length) return;
      const medals = { ...get().medals, ...Object.fromEntries(fresh.map((id) => [id, { kingdom: v.players[v.me].kingdom, day: toGameDay(v.time), at: Date.now() }])) };
      keepMedals(medals); set({ medals }); void syncMedals();
      for (const id of fresh.slice(0, 3)) get().toast({ text: `ได้เหรียญ ${th.feat[id][0]}: ${th.feat[id][1]}`, tone: 'normal', medal: true });
      play('learned');
    },
    provinceTab: 'info', guide: readGuide(), snooze: {},
    setGuide: (g) => { const guide = { ...get().guide, first: undefined, ...g }; try { localStorage.setItem(GUIDE_KEY, JSON.stringify(guide)); } catch { /* ไม่จำ */ } set({ guide }); },
    speed: 0, pending: 0, armies: [], toasts: [], audio: readAudio(), endSeen: false,
    setAudio: (p) => { const audio = { ...get().audio, ...p }; setAudio(audio); set({ audio }); }, folded: readFolded(), motion: showMotion(readMotion()), trails: readTrails(), brain: readBrain(), letters: 0, newsTab: 'news',
    setBrain: (brain) => { keepBrain(brain); set({ brain, brainStatus: undefined }); get().host?.setBrain?.(brain); },
    setTrails: (trails) => { try { localStorage.setItem(TRAIL_KEY, trails ? '1' : '0'); } catch { /* ไม่จำ */ } set({ trails }); },
    setMotion: (on) => { try { localStorage.setItem(MOTION_KEY, on ? '1' : '0'); } catch { /* ไม่จำ */ } set({ motion: showMotion(on) }); },
    fold: (k) => set((s) => ({ folded: keepFolded({ ...s.folded, [k]: !s.folded[k] }) })),
    foldAll: (on) => set({ folded: keepFolded({ top: on, nav: on, advisor: on, speed: on, panel: on }) }),
    solo: async (o) => {
      if (get().opening) return;
      set({ opening: true, openError: undefined });
      try {
        const m = await fetchMap(o === 'load' ? (await readSave())?.state.mapId ?? HOME.def.id : typeof o === 'object' && 'mapId' in o ? o.mapId ?? HOME.def.id : HOME.def.id);
        map = m;
        const seed = crypto.getRandomValues(new Uint32Array(1))[0];
        begin(soloHost(typeof o === 'string' ? { t: 'load', map: m.def, key: o === 'load' ? 'solo' : 'tale' } : 'tale' in o ? { t: 'new', map: m.def, kingdom: 'ayu', difficulty: o.difficulty, seed, tale: { id: o.tale, ...heroFor(o.tale, get().tale) } } : { t: 'new', map: m.def, kingdom: o.kingdom, difficulty: o.difficulty, pace: o.pace, seed }, events));
      } catch (e) { console.warn('map', e); set({ openError: 'เปิดแผนที่ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง' }); } finally { set({ opening: false }); }
    },
    online: (id) => { map = HOME; begin(onlineHost(id, events)); },
    leave: () => { setScene({ play: false, battle: false }); const closing = Promise.resolve(get().host?.close()); set({ closing, host: undefined, view: undefined, status: undefined }); void closing.then(sync); },
    send: async (c) => {
      const h = get().host;
      if (!h) return false;
      set((s) => ({ pending: s.pending + 1 }));
      const a = await h.send(c);
      set((s) => ({ pending: s.pending - 1 }));
      const cue = a.ok ? SENT[c.type] : 'deny'; if (cue) play(cue);
      const mover = a.ok && c.type === 'moveArmy' ? get().view?.armies[c.armyId] : undefined; if (mover) play(corpsOf(mover));
      if (!a.ok) get().toast({ text: a.error ?? th.err.invalid, tone: 'error' });
      return a.ok;
    },
    setSpeed: (i) => { get().host?.setRate?.(SPEEDS[i].rate); if (i !== get().speed) play(i ? 'run' : 'pause'); set({ speed: i, skip: undefined }); },
    skipAhead: () => { const s = get(); if (s.skip !== undefined) { s.setSpeed(s.skip); return; } s.host?.setRate?.(SKIP_RATE); play('run'); set({ skip: s.speed, skipFrom: s.view!.time }); },
    pickProvince: (id, tab = 'info') => { if (id) play(map.byId[id].terrain === 'sea' ? 'water' : 'tap'); set({ province: id, provinceTab: tab, armies: [], target: undefined, panel: undefined }); },
    pickArmies: (ids, add) => { const a = get().view?.armies[ids[0]]; if (a) play(corpsOf(a)); set((s) => ({ armies: add ? [...new Set([...s.armies, ...ids])] : ids, province: undefined, target: undefined, panel: undefined })); },
    setTarget: (target) => { if (target) play('tap'); set({ target }); },
    // กดเมนูคือขอดูแผง จึงขยายให้เสมอ กดซ้ำตอนแผงเต็มอยู่คือปิด
    open: (panel) => { play('open'); set((s) => ({ panel: s.panel === panel && !s.folded.panel ? undefined : panel, folded: { ...s.folded, panel: false }, province: undefined, armies: [], target: undefined })); },
    look: (id) => set((s) => ({ focus: { id, n: (s.focus?.n ?? 0) + 1 } })),
    toast: (t) => { const id = `t${++tid}`; set((s) => ({ toasts: [...s.toasts.filter((x) => x.text !== t.text), { ...t, id }].slice(-4) })); setTimeout(() => get().drop(id), t.tone === 'urgent' ? 9000 : 5000); },
    drop: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    set,
  };
});
export const gameNow = (c?: Clock) => (c ? c.gameTime + (Date.now() - c.realAt) * c.rate : 0);
