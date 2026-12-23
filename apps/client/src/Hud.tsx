import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RESOURCE_KEYS, computeDailyIncome, isPlayer, lunarMonth, nameOf, pointsToWin, season, stockCap, th, toGameDay, toGameHour, unitCount, armiesOf } from 'shared';
import { Nav, Res } from './icons.tsx';
import { SPEEDS } from './net/connection.ts';
import { ArmyPanel, MoveBar } from './panels/Army.tsx';
import { ProvincePanel } from './panels/Province.tsx';
import { DiplomacyPanel, NewsPanel, RankPanel, Ranking, ResearchPanel, SettingsPanel, SpiesPanel, TradePanel } from './panels/Realm.tsx';
import { map, useGame, type Panel, type Part } from './store.ts';
import { Fold, num, signed, useNow, useView } from './ui.tsx';

/** ตัวเลขทรัพยากร วาบเมื่อใช้จ่ายหรือได้ก้อนใหญ่ ไม่วาบตามรายได้ปกติ */
function Stock({ n, rate }: { n: number; rate: number }) {
  const was = useRef(n), [hit, setHit] = useState({ k: 0, tone: '' });
  useEffect(() => { const d = n - was.current; was.current = n; if (Math.abs(d) > Math.max(3, Math.abs(rate) * 0.5)) setHit((h) => ({ k: h.k + 1, tone: d < 0 ? 'spent' : 'gained' })); }, [n, rate]);
  return <b key={hit.k} className={hit.tone}>{num(n)}</b>;
}
function TopBar() {
  const v = useView(), now = useNow(), me = v.players[v.me], day = toGameDay(now), inc = useMemo(() => computeDailyIncome(v, map, v.me), [v]), cap = useMemo(() => stockCap(v, v.me), [v]);
  const on = useGame((s) => s.audio.on), folded = useGame((s) => s.folded), all = ['top', 'nav', 'advisor', 'speed'].every((k) => folded[k as Part]);
  return <header className="top">
    <div className="when"><b>วันที่ {day}</b><span>{th.months[lunarMonth(day) - 1]} {String(toGameHour(now)).padStart(2, '0')}:00</span><span className={`season ${season(day)}`}>{th.season[season(day)]}</span></div>
    <ul className="res" hidden={folded.top}>{RESOURCE_KEYS.map((k) => <li key={k} title={`${th.resource[k]} ความจุ ${num(cap[k])}`} className={inc.net[k] < -0.5 ? 'down' : ''}><Res k={k} /><span className="sr">{th.resource[k]}</span><Stock n={me.stock[k]} rate={inc.net[k]} /><small>{k === 'elephant' ? `+${inc.net[k].toFixed(1)}` : signed(inc.net[k])}</small></li>)}
      <li title="ไพร่พลที่เกณฑ์ได้"><Res k="manpower" /><span className="sr">ไพร่พล</span><Stock n={me.manpower} rate={inc.manpower} /><small>{signed(inc.manpower)}</small></li>
      <li title="คะแนนอำนาจ"><Res k="points" /><span className="sr">คะแนนอำนาจ</span><b>{me.points}</b><small>/ {pointsToWin(map, day)}</small></li></ul>
    <div className="tools"><button className="icon" aria-pressed={!on} aria-label={on ? 'ปิดเสียงทั้งหมด' : 'เปิดเสียง'} title={on ? 'ปิดเสียงทั้งหมด' : 'เปิดเสียง'} onClick={() => useGame.getState().setAudio({ on: !on })}><Nav k={on ? 'sound' : 'mute'} /></button><button className="icon" aria-pressed={all} aria-label={all ? 'แสดงทุกแถบ' : 'ย่อทั้งหมด'} title={all ? 'แสดงทุกแถบ' : 'ย่อทั้งหมด ดูแผนที่เต็มจอ'} onClick={() => useGame.getState().foldAll(!all)}><Nav k={all ? 'restore' : 'clear'} /></button><Fold k="top" name="แถบทรัพยากร" up /></div>
  </header>;
}
function Speed() {
  const speed = useGame((s) => s.speed), host = useGame((s) => s.host), folded = useGame((s) => s.folded.speed), set = useGame.getState().setSpeed;
  if (host?.kind !== 'solo') return null;
  return <div className="speed" role="group" aria-label="ความเร็วเวลา">{SPEEDS.map((s, i) => (!folded || i === speed) && <button key={s.label} aria-pressed={i === speed} title={s.hint} onClick={() => (folded ? useGame.getState().fold('speed') : set(i))}>{s.label}</button>)}<Fold k="speed" name="ปุ่มเวลา" /></div>;
}
const NAV: [Panel, string][] = [['research', 'ตำรา'], ['diplomacy', 'การทูต'], ['trade', 'การค้า'], ['spies', 'จารชน'], ['news', 'ข่าว'], ['rank', 'อันดับ'], ['settings', 'ตั้งค่า']];
function NavBar() {
  const panel = useGame((s) => s.panel), open = useGame.getState().open, v = useView(), offers = Object.values(v.proposals).filter((p) => p.to === v.me).length, letters = useGame((s) => s.letters), folded = useGame((s) => s.folded.nav), idle = !v.players[v.me].researching;
  if (folded) return <nav className="nav"><button aria-expanded={false} aria-label="ขยายเมนู" onClick={() => useGame.getState().fold('nav')}><Nav k="menu" /><span>เมนู</span>{offers + letters > 0 ? <i className="badge">{offers + letters}</i> : idle && <i className="badge dotonly" />}</button></nav>;
  return <nav className="nav">{NAV.map(([k, l]) => <button key={k} aria-pressed={panel === k} onClick={() => { if (k === 'news' && letters > 0) useGame.getState().set({ newsTab: 'chat' }); open(k); }}><Nav k={k} /><span>{l}</span>{k === 'diplomacy' && offers > 0 && <i className="badge">{offers}</i>}{k === 'news' && letters > 0 && <i className="badge">{letters}</i>}{k === 'research' && idle && <i className="badge dotonly" />}</button>)}<button className="foldnav" aria-expanded aria-label="ย่อเมนู" onClick={() => useGame.getState().fold('nav')}><Nav k="unfold" /><span>ย่อ</span></button></nav>;
}
function Toasts() {
  const toasts = useGame((s) => s.toasts), { look, drop } = useGame.getState();
  return <div className="toasts" aria-live="polite">{toasts.map((t) => <button key={t.id} className={t.tone} onClick={() => { if (t.provinceId) look(t.provinceId); if (t.chat) { const g = useGame.getState(); g.set({ newsTab: 'chat', panel: undefined }); g.open('news'); } drop(t.id); }}>{t.text}</button>)}</div>;
}
/** ที่ปรึกษา: ก้าวแรกของผู้เล่นใหม่ หายไปเมื่อทำครบ */
function Advisor() {
  const v = useView(), speed = useGame((s) => s.speed), folded = useGame((s) => s.folded.advisor), host = useGame((s) => s.host), { pickProvince, pickArmies, look, open } = useGame.getState(), me = v.players[v.me], own = Object.values(v.provinces).filter((p) => p.owner === v.me), armies = armiesOf(v, v.me);
  if (v.time > 6 * 1440) return null;
  const main = [...armies].sort((a, b) => unitCount(b) - unitCount(a))[0];
  const steps: [boolean, string, () => void][] = [
    [!!me.researching || me.research.length > 0, 'เรียนตำราเล่มแรก', () => open('research')],
    [own.some((p) => p.build || (p.buildings.dike ?? 0) + (p.buildings.market ?? 0) > (p.id === me.capital ? 1 : 0)), 'สร้างทำนบหรือตลาดสักแห่ง', () => { look(me.capital); pickProvince(me.capital); }],
    [own.length > 10 || armies.some((a) => a.leg), 'ยกทัพไปตีเมืองอิสระข้างเคียง (เมืองสีธรรมชาติ)', () => { if (main) { look(main.at); pickArmies([main.id]); } }],
    [host?.kind !== 'solo' || speed > 0 || v.time > 60, 'กดเดินเวลา มุมล่างขวา', () => useGame.getState().setSpeed(1)],
  ];
  const next = steps.findIndex((s) => !s[0]);
  return next < 0 ? null : <aside className={`advisor ${folded ? 'folded' : ''}`}><header><b>ที่ปรึกษา</b>{folded && <small>ทำแล้ว {steps.filter((s) => s[0]).length}/{steps.length}</small>}<Fold k="advisor" name="ที่ปรึกษา" /></header><ol hidden={folded}>{steps.map((s, i) => <li key={s[1]} className={s[0] ? 'done' : i === next ? 'now' : ''}><button onClick={s[2]} disabled={s[0]}>{s[1]}</button></li>)}</ol></aside>;
}
function End() {
  const v = useView(), seen = useGame((s) => s.endSeen), { set, leave } = useGame.getState(), r = v.result, out = v.players[v.me].eliminatedAt !== undefined;
  if (seen || (!r && !out)) return null;
  const won = r?.winners.includes(v.me);
  return <div className="modal">{won && <div className="petals" aria-hidden>{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${-((i * 0.83) % 7)}s`, animationDuration: `${6 + (i % 5)}s`, scale: String(0.7 + (i % 4) * 0.2) }} />)}</div>}<div className="end"><h1>{r ? (won ? 'บ้านเมืองเป็นของคุณ' : `${r.winners.map((w) => nameOf(v, w)).join(' และ ')}ครองแผ่นดิน`) : 'อาณาจักรสิ้นอำนาจ'}</h1><p>{r ? `จบวันที่ ${r.day} ${r.reason === 'time' ? 'ครบกำหนดเวลา' : r.reason === 'solo' ? 'ถึงคะแนนครองแผ่นดินก่อนใคร' : 'สหพันธมิตรถึงคะแนนครองแผ่นดินร่วมกัน'}` : 'คุณเสียเมืองทั้งหมด แต่ยังดูต่อได้'}</p><Ranking need={pointsToWin(map, toGameDay(v.time))} /><div className="acts"><button className="main" onClick={leave}>กลับหน้าแรก</button><button onClick={() => set({ endSeen: true })}>ดูแผนที่ต่อ</button></div></div></div>;
}
const PANELS: Record<Panel, () => ReactNode> = { research: ResearchPanel, diplomacy: DiplomacyPanel, trade: TradePanel, spies: SpiesPanel, news: NewsPanel, rank: RankPanel, settings: SettingsPanel };
export function Hud() {
  const { province, armies, panel, status, pending, folded, edge } = useGame(), v = useView(), P = panel && PANELS[panel];
  return <div className={`hud ${province || armies.length || panel ? (folded.panel ? 'tucked' : 'busy') : ''} ${folded.top ? 'topfold' : ''} ${folded.nav ? 'navfold' : ''}`}>
    {edge && <i key={edge.n} className={`edge ${edge.tone}`} aria-hidden />}<TopBar /><Toasts /><Advisor />
    {P && <P />}{province && <ProvincePanel key={province} id={province} />}{armies.length > 0 && <ArmyPanel key={armies.join()} ids={armies} />}
    <MoveBar /><Speed /><NavBar />
    {status && <p className="status">{status}</p>}{pending > 0 && useGame.getState().host?.kind === 'online' && <p className="status">กำลังส่งคำสั่ง</p>}
    {isPlayer(v, v.me) && v.players[v.me].control === 'ai-defend' && <p className="status">AI กำลังเฝ้าเมืองแทนคุณ</p>}
    <End />
  </div>;
}
