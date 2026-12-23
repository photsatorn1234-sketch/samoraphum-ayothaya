import { useEffect, useState } from 'react';
import { KINGDOMS, th, toGameDay, type Difficulty, type KingdomId } from 'shared';
import { Kanok } from './icons.tsx';
import { readSave, type Save } from './net/save.ts';
import { SERVER, createRoom, getToken, guest, joinRoom, listRooms, startRoom, type RoomInfo } from './net/online.ts';
import { map, useGame } from './store.ts';

const CAP = Object.fromEntries(map.def.provinces.filter((p) => p.isCapitalOf).map((p) => [p.isCapitalOf, p])) as Record<KingdomId, (typeof map.def.provinces)[number]>;
function MiniMap({ pick, onPick, taken = [] }: { pick: KingdomId; onPick: (k: KingdomId) => void; taken?: KingdomId[] }) {
  const { width: w, height: h, provinces } = map.def, d = (p: (typeof provinces)[number]) => `M${p.polygon.map((q) => `${q.x} ${q.y}`).join('L')}Z`;
  return <svg className="mini" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">{provinces.filter((p) => p.terrain !== 'sea').map((p) => <path key={p.id} d={d(p)} fill={p.coreOf ? KINGDOMS[p.coreOf].color : '#b9a877'} opacity={p.coreOf ? (p.coreOf === pick ? 1 : taken.includes(p.coreOf) ? 0.2 : 0.55) : 0.5} stroke={p.coreOf === pick ? '#f6d26b' : '#3a1013'} strokeWidth={p.coreOf === pick ? 4 : 1.5} onClick={() => p.coreOf && !taken.includes(p.coreOf) && onPick(p.coreOf)} style={{ cursor: p.coreOf ? 'pointer' : 'default' }} />)}
    {map.def.kingdoms.map((k) => <text key={k} x={CAP[k].center.x} y={CAP[k].center.y} className={k === pick ? 'on' : ''}>{th.kingdom[k].replace('กรุงศรี', '')}</text>)}</svg>;
}
const Picker = ({ pick, onPick, taken = [] }: { pick: KingdomId; onPick: (k: KingdomId) => void; taken?: KingdomId[] }) => <>
  <div className="kingdoms" role="radiogroup" aria-label="อาณาจักร">{map.def.kingdoms.map((k) => <button key={k} role="radio" aria-checked={k === pick} disabled={taken.includes(k)} onClick={() => onPick(k)}><i className="dot" style={{ background: KINGDOMS[k].color }} />{th.kingdom[k]}</button>)}</div>
  <p className="perk"><b>{th.kingdom[pick]}</b> เมืองหลวง{CAP[pick].name} {th.kingdomPerk[pick]}</p></>;

export function Home() {
  const { solo } = useGame.getState(), [k, setK] = useState<KingdomId>('ayu'), [diff, setDiff] = useState<Difficulty>('easy'), [save, setSave] = useState<Save>(), [mode, setMode] = useState<'solo' | 'online'>('solo');
  useEffect(() => { void readSave().then(setSave); }, []);
  return <main className="home"><div className="art"><MiniMap pick={k} onPick={setK} /></div><div className="menu">
    <Kanok /><h1>{th.title}</h1><p className="lead">ปกครองหนึ่งในแปดอาณาจักรแห่งลุ่มเจ้าพระยา อิรวดี และโขง เลี้ยงทัพด้วยข้าว รักษาขวัญราษฎร และยกทัพให้ทันก่อนน้ำหลาก</p>
    {SERVER && <div className="seg"><button aria-pressed={mode === 'solo'} onClick={() => setMode('solo')}>เล่นคนเดียว</button><button aria-pressed={mode === 'online'} onClick={() => setMode('online')}>เล่นกับเพื่อน</button></div>}
    {mode === 'solo' ? <>
      {save && <button className="resume" onClick={() => solo('load')}><b>เล่นต่อ</b><span>{th.kingdom[save.kingdom]} วันที่ {toGameDay(save.state.time)}</span></button>}
      <h2>เลือกอาณาจักร</h2><Picker pick={k} onPick={setK} />
      <h2>ความเก่งของอีก 7 อาณาจักร</h2><div className="seg">{([['easy', 'ง่าย'], ['normal', 'ปานกลาง'], ['hard', 'ยาก']] as const).map(([d, l]) => <button key={d} aria-pressed={d === diff} onClick={() => setDiff(d)}>{l}</button>)}</div>
      <button className="main big" onClick={() => solo({ kingdom: k, difficulty: diff })}>{save ? 'เริ่มรอบใหม่ แทนที่เกมเดิม' : 'เริ่มเล่น'}</button></> : <Lobby k={k} setK={setK} />}
    <p className="fine">{th.disclaimer}</p></div></main>;
}
function Lobby({ k, setK }: { k: KingdomId; setK: (k: KingdomId) => void }) {
  const [name, setName] = useState(''), [ready, setReady] = useState(!!getToken()), [rooms, setRooms] = useState<RoomInfo[]>([]), [err, setErr] = useState(''), [speed, setSpeed] = useState(4), online = useGame.getState().online;
  const go = async (f: () => Promise<unknown>) => { setErr(''); try { await f(); setRooms(await listRooms()); } catch (e) { const m = (e as Error).message; setErr(m === 'Failed to fetch' ? 'ติดต่อเซิร์ฟเวอร์ไม่ได้' : m); if (m === 'กรุณาเข้าสู่ระบบ') setReady(false); } };
  useEffect(() => { if (!ready) return; void go(async () => {}); const i = setInterval(() => void go(async () => {}), 4000); return () => clearInterval(i); }, [ready]);
  if (!ready) return <form className="login" onSubmit={(e) => { e.preventDefault(); void go(async () => { await guest(name); setReady(true); }); }}><label>ชื่อที่ให้เพื่อนเห็น<input value={name} minLength={2} maxLength={24} required onChange={(e) => setName(e.target.value)} /></label><button className="main">เข้าเล่น</button>{err && <p className="warn">{err}</p>}</form>;
  return <><h2>เลือกอาณาจักร</h2><Picker pick={k} onPick={setK} /><h2>ห้องเล่น</h2>{err && <p className="warn">{err}</p>}{!rooms.length && <p className="tip">ยังไม่มีห้อง ตั้งห้องแล้วชวนเพื่อนเข้ามาได้เลย</p>}
    {rooms.map((r) => { const me = r.players.find((p) => p.me), full = r.players.length >= r.maxPlayers; return <div key={r.id} className="room"><div><b>{r.name}</b><small>{r.status === 'lobby' ? 'รอผู้เล่น' : r.status === 'running' ? `วันที่ ${r.day}` : 'จบแล้ว'} {r.players.length}/{r.maxPlayers} คน เร็ว {r.speed} เท่า</small><small>{r.players.map((p) => `${p.name} (${th.kingdom[p.kingdom]})`).join(', ')}</small></div><div className="acts">
      {me && r.status !== 'lobby' && <button className="main" onClick={() => online(r.id)}>เข้าห้อง</button>}{r.host && r.status === 'lobby' && <button onClick={() => void go(() => startRoom(r.id))}>เริ่มเลย ที่ว่างเป็น AI</button>}
      {!me && r.status === 'lobby' && <button className="main" disabled={full || r.players.some((p) => p.kingdom === k)} onClick={() => void go(() => joinRoom(r.id, k))}>{r.players.some((p) => p.kingdom === k) ? 'อาณาจักรนี้มีคนเลือกแล้ว' : 'เข้าร่วม'}</button>}</div></div>; })}
    <h2>ตั้งห้องใหม่</h2><div className="seg">{[1, 4, 8].map((s) => <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{24 / s} ชม. ต่อวันในเกม</button>)}</div><button className="main big" onClick={() => void go(() => createRoom({ name: `ห้องของ${th.kingdom[k]}`, speed, maxPlayers: 8, kingdomId: k }))}>ตั้งห้อง</button></>;
}
