import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { RESOURCE_KEYS, computeDailyIncome, isPlayer, lunarMonth, nameOf, pointsToWin, season, th, toGameDay, toGameHour } from 'shared';
import { Advisor } from './Advisor.tsx';
import { Cheer, Petals } from './Cheer.tsx';
import { Nav, Res } from './icons.tsx';
import { SPEEDS } from './net/connection.ts';
import { ArmyPanel, MoveBar } from './panels/Army.tsx';
import { GuidePanel } from './panels/Guide.tsx';
import { ProvincePanel } from './panels/Province.tsx';
import { DiplomacyPanel, NewsPanel, RankPanel, Ranking, ResearchPanel, SettingsPanel, SpiesPanel, TradePanel } from './panels/Realm.tsx';
import { Purse, type PurseKey } from './Purse.tsx';
import { EventCard, MedalWatch } from './Story.tsx';
import { ShareResult } from './Share.tsx';
import { QuestBar, Scene, TaleBar, TaleEnd } from './Tale.tsx';
import { map, useGame, type Panel, type Part } from './store.ts';
import { Fold, num, signed, useNow, useView } from './ui.tsx';

/** ตัวเลขทรัพยากร วาบเมื่อใช้จ่ายหรือได้ก้อนใหญ่ ไม่วาบตามรายได้ปกติ */
function Stock({ n, rate }: { n: number; rate: number }) {
  const was = useRef(n), [hit, setHit] = useState({ k: 0, tone: '' });
  useEffect(() => { const d = n - was.current; was.current = n; if (Math.abs(d) > Math.max(3, Math.abs(rate) * 0.5)) setHit((h) => ({ k: h.k + 1, tone: d < 0 ? 'spent' : 'gained' })); }, [n, rate]);
  return <b key={hit.k} className={hit.tone}>{num(n)}</b>;
}
function TopBar() {
  const v = useView(), now = useNow(), me = v.players[v.me], day = toGameDay(now), inc = useMemo(() => computeDailyIncome(v, map, v.me), [v]);
  const on = useGame((s) => s.audio.on), folded = useGame((s) => s.folded), all = ['top', 'nav', 'advisor', 'speed'].every((k) => folded[k as Part]);
  const [purse, setPurse] = useState<{ k: PurseKey; x: number }>();
  const tap = (k: PurseKey) => ({ 'aria-expanded': purse?.k === k, 'aria-haspopup': 'dialog' as const, onClick: (e: MouseEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); setPurse(purse?.k === k ? undefined : { k, x: r.left + r.width / 2 }); } });
  return <header className="top">
    <div className="when"><b>วันที่ {day}</b><span>{th.months[lunarMonth(day) - 1]} {String(toGameHour(now)).padStart(2, '0')}:00</span><span className={`season ${season(day)}`}>{th.season[season(day)]}</span></div>
    <ul className="res" hidden={folded.top}>{RESOURCE_KEYS.map((k) => <li key={k} className={inc.net[k] < -0.5 ? 'down' : ''}><button {...tap(k)}><Res k={k} /><span className="sr">{th.resource[k]}</span><Stock n={me.stock[k]} rate={inc.net[k]} /><small>{k === 'elephant' ? `+${inc.net[k].toFixed(1)}` : signed(inc.net[k])}</small></button></li>)}
      <li><button {...tap('manpower')}><Res k="manpower" /><span className="sr">ไพร่พล</span><Stock n={me.manpower} rate={inc.manpower} /><small>{signed(inc.manpower)}</small></button></li>
      {!v.tale && <li data-guide="points"><button {...tap('points')}><Res k="points" /><span className="sr">คะแนนอำนาจ</span><b>{me.points}</b><small>/ {pointsToWin(map, day, v.pace)}</small></button></li>}</ul>
    {purse && !folded.top && <Purse {...purse} inc={inc} onClose={() => setPurse(undefined)} />}
    <div className="tools"><button className="icon" aria-label="คู่มือ" title="คู่มือ" onClick={() => useGame.getState().open('guide')}><Nav k="guide" /></button><button className="icon" aria-pressed={!on} aria-label={on ? 'ปิดเสียงทั้งหมด' : 'เปิดเสียง'} title={on ? 'ปิดเสียงทั้งหมด' : 'เปิดเสียง'} onClick={() => useGame.getState().setAudio({ on: !on })}><Nav k={on ? 'sound' : 'mute'} /></button><button className="icon" aria-pressed={all} aria-label={all ? 'แสดงทุกแถบ' : 'ย่อทั้งหมด'} title={all ? 'แสดงทุกแถบ' : 'ย่อทั้งหมด ดูแผนที่เต็มจอ'} onClick={() => useGame.getState().foldAll(!all)}><Nav k={all ? 'restore' : 'clear'} /></button><Fold k="top" name="แถบทรัพยากร" up /></div>
  </header>;
}
function Speed() {
  const speed = useGame((s) => s.speed), host = useGame((s) => s.host), folded = useGame((s) => s.folded.speed), set = useGame.getState().setSpeed, skip = useGame((s) => s.skip !== undefined), later = useGame((s) => s.later), v = useView(), ask = v.players[v.me].event;
  if (host?.kind !== 'solo') return null;
  return <div className="speed" role="group" aria-label="ความเร็วเวลา">{SPEEDS.map((s, i) => (!folded || i === speed) && <button key={s.label} data-guide={`speed-${i}`} aria-pressed={i === speed && !skip} title={s.hint} onClick={() => (folded ? useGame.getState().fold('speed') : set(i))}>{s.label}</button>)}{!folded && <button className="skip" aria-pressed={skip} disabled={!!v.result || (!!ask && ask.id !== later)} title="เดินเวลาเร็วจนกว่าจะมีเรื่องเกิดขึ้น ไม่เกิน 2 วันในเกม" onClick={() => useGame.getState().skipAhead()}>ข้าม</button>}<Fold k="speed" name="ปุ่มเวลา" /></div>;
}
const NAV: [Panel, string][] = [['research', 'ตำรา'], ['diplomacy', 'การทูต'], ['trade', 'การค้า'], ['spies', 'จารชน'], ['news', 'ข่าว'], ['rank', 'อันดับ'], ['settings', 'ตั้งค่า']];
function NavBar() {
  const panel = useGame((s) => s.panel), open = useGame.getState().open, v = useView(), offers = Object.values(v.proposals).filter((p) => p.to === v.me).length, letters = useGame((s) => s.letters), folded = useGame((s) => s.folded.nav), idle = !v.players[v.me].researching;
  if (folded) return <nav className="nav"><button data-guide="menu" aria-expanded={false} aria-label="ขยายเมนู" onClick={() => useGame.getState().fold('nav')}><Nav k="menu" /><span>เมนู</span>{offers + letters > 0 ? <i className="badge">{offers + letters}</i> : idle && <i className="badge dotonly" />}</button></nav>;
  return <nav className="nav">{NAV.filter(([k]) => !v.tale || (k !== 'diplomacy' && k !== 'rank')).map(([k, l]) => <button key={k} data-guide={`nav-${k}`} aria-pressed={panel === k} onClick={() => { if (k === 'news' && letters > 0) useGame.getState().set({ newsTab: 'chat' }); open(k); }}><Nav k={k} /><span>{l}</span>{k === 'diplomacy' && offers > 0 && <i className="badge">{offers}</i>}{k === 'news' && letters > 0 && <i className="badge">{letters}</i>}{k === 'research' && idle && <i className="badge dotonly" />}</button>)}<button className="foldnav" aria-expanded aria-label="ย่อเมนู" onClick={() => useGame.getState().fold('nav')}><Nav k="unfold" /><span>ย่อ</span></button></nav>;
}
function Toasts() {
  const toasts = useGame((s) => s.toasts), { look, drop } = useGame.getState();
  return <div className="toasts" aria-live="polite">{toasts.map((t) => <button key={t.id} className={t.tone} onClick={() => { if (t.provinceId) look(t.provinceId); if (t.medal) { const g = useGame.getState(); g.set({ rankTab: 'feats', panel: undefined }); g.open('rank'); } if (t.chat) { const g = useGame.getState(); g.set({ newsTab: 'chat', panel: undefined }); g.open('news'); } drop(t.id); }}>{t.text}</button>)}</div>;
}
function End() {
  const v = useView(), seen = useGame((s) => s.endSeen), { set, leave } = useGame.getState(), r = v.result, out = v.players[v.me].eliminatedAt !== undefined;
  if (v.tale || seen || (!r && !out)) return null;
  const won = r?.winners.includes(v.me);
  return <div className="modal">{won && <Petals />}<div className="end"><h1>{r ? (won ? 'บ้านเมืองเป็นของคุณ' : `${r.winners.map((w) => nameOf(v, w)).join(' และ ')}ครองแผ่นดิน`) : 'อาณาจักรสิ้นอำนาจ'}</h1><p>{r ? `จบวันที่ ${r.day} ${r.reason === 'time' ? 'ครบกำหนดเวลา' : r.reason === 'solo' ? 'ถึงคะแนนครองแผ่นดินก่อนใคร' : 'สหพันธมิตรถึงคะแนนครองแผ่นดินร่วมกัน'}` : 'คุณเสียเมืองทั้งหมด แต่ยังดูต่อได้'}</p><ShareResult /><Ranking need={pointsToWin(map, toGameDay(v.time), v.pace)} /><div className="acts"><button onClick={leave}>กลับหน้าแรก</button><button onClick={() => set({ endSeen: true })}>ดูแผนที่ต่อ</button></div></div></div>;
}
const PANELS: Record<Panel, () => ReactNode> = { guide: GuidePanel, research: ResearchPanel, diplomacy: DiplomacyPanel, trade: TradePanel, spies: SpiesPanel, news: NewsPanel, rank: RankPanel, settings: SettingsPanel };
export function Hud() {
  const { province, armies, panel, status, pending, folded, edge } = useGame(), v = useView(), P = panel && PANELS[panel];
  return <div className={`hud ${province || armies.length || panel ? (folded.panel ? 'tucked' : 'busy') : ''} ${folded.top ? 'topfold' : ''} ${folded.nav ? 'navfold' : ''}`}>
    {edge && <i key={edge.n} className={`edge ${edge.tone}`} aria-hidden />}<TopBar /><Toasts /><Advisor /><MedalWatch /><div className="tray">{v.tale ? !v.result && <TaleBar /> : <QuestBar />}<EventCard /></div>
    {P && <P />}{province && <ProvincePanel key={province} id={province} />}{armies.length > 0 && <ArmyPanel key={armies.join()} ids={armies} />}
    <MoveBar /><Speed /><NavBar />
    {status && <p className="status">{status}</p>}{pending > 0 && useGame.getState().host?.kind === 'online' && <p className="status">กำลังส่งคำสั่ง</p>}
    {isPlayer(v, v.me) && v.players[v.me].control === 'ai-defend' && <p className="status">AI กำลังเฝ้าเมืองแทนคุณ</p>}
    {!v.result && <Cheer />}{v.tale && <><Scene /><TaleEnd key={v.tale.id} /></>}<End />
  </div>;
}
