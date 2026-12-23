import { useEffect, useRef, useState } from 'react';
import { FEATS, KINGDOMS, lastDay, th, toGameDay, type Difficulty, type KingdomId, type MapIndex, type Pace } from 'shared';
import { Kanok } from './icons.tsx';
import { readSave, type Save } from './net/save.ts';
import { createRoom, getToken, guest, joinRoom, listRooms, startRoom, type RoomInfo } from './net/online.ts';
import { FeatDialog, Medal } from './Story.tsx';
import { Chapters } from './Tale.tsx';
import { AccountBar } from './Account.tsx';
import { useAccount, takeCloud, keepLocal } from './net/account.ts';
import { HOME, REGIONS, fetchMap } from './regions.ts';
import { useGame } from './store.ts';

const capOf = (map: MapIndex, k: KingdomId) => map.def.provinces.find((p) => p.isCapitalOf === k)!;
function MiniMap({ map, pick, onPick, taken = [] }: { map: MapIndex; pick: KingdomId; onPick: (k: KingdomId) => void; taken?: KingdomId[] }) {
  const { width: w, height: h, provinces } = map.def, d = (p: (typeof provinces)[number]) => `M${p.polygon.map((q) => `${q.x} ${q.y}`).join('L')}Z`;
  return <svg className="mini" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">{provinces.filter((p) => p.terrain !== 'sea').map((p) => <path key={p.id} d={d(p)} fill={p.coreOf ? KINGDOMS[p.coreOf].color : '#b9a877'} opacity={p.coreOf ? (p.coreOf === pick ? 1 : taken.includes(p.coreOf) ? 0.2 : 0.55) : 0.5} stroke={p.coreOf === pick ? '#f6d26b' : '#3a1013'} strokeWidth={p.coreOf === pick ? 4 : 1.5} className={p.coreOf ? 'core' : undefined} onClick={() => p.coreOf && !taken.includes(p.coreOf) && onPick(p.coreOf)} style={{ cursor: p.coreOf ? 'pointer' : 'default', animationDelay: p.coreOf ? `${map.def.kingdoms.indexOf(p.coreOf) * 90}ms` : undefined }} />)}
    {map.def.kingdoms.map((k) => <text key={k} x={capOf(map, k).center.x} y={capOf(map, k).center.y} className={k === pick ? 'on' : ''}>{th.kingdom[k].replace('กรุงศรี', '')}</text>)}</svg>;
}
const Picker = ({ map, pick, onPick, taken = [] }: { map: MapIndex; pick: KingdomId; onPick: (k: KingdomId) => void; taken?: KingdomId[] }) => <>
  <div className="kingdoms" role="radiogroup" aria-label="อาณาจักร">{map.def.kingdoms.map((k) => <button key={k} role="radio" aria-checked={k === pick} disabled={taken.includes(k)} onClick={() => onPick(k)}><i className="dot" style={{ background: KINGDOMS[k].color }} />{th.kingdom[k]}</button>)}</div>
  <p className="perk"><b>{th.kingdom[pick]}</b> เมืองหลวง{capOf(map, pick).name} {th.kingdomPerk[pick]}</p></>;

/** โหมดหลายคนต้องมีฐานข้อมูล เปิดด้วย VITE_MULTIPLAYER=1 ตอน build */
const MULTIPLAYER = import.meta.env.DEV || import.meta.env.VITE_MULTIPLAYER === '1';
/** ลิงก์สนับสนุน (ไม่บังคับ) แผน Hobby ของ Vercel ห้ามขอรับเงินบนเว็บ ให้ตั้งเมื่อย้ายไปแผนที่อนุญาตแล้ว */
const SUPPORT_URL = import.meta.env.VITE_SUPPORT_URL as string | undefined;
function ClosedDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), [shared, setShared] = useState(false);
  useEffect(() => { if (open) ref.current?.showModal(); else ref.current?.close(); }, [open]);
  const share = async () => {
    const url = location.origin;
    if (navigator.share) { await navigator.share({ title: th.title, text: 'เกมวางแผนยุคกรุงศรีอยุธยา เล่นฟรีในเบราว์เซอร์', url }).catch(() => {}); return; }
    await navigator.clipboard.writeText(url).then(() => setShared(true), () => prompt('คัดลอกลิงก์นี้', url));
  };
  return <dialog ref={ref} className="closed" onClose={onClose} aria-labelledby="closed-title"><h2 id="closed-title">โหมดเล่นกับเพื่อนยังไม่เปิด</h2>
    <p>โหมดนี้ทำเสร็จแล้ว แต่ต้องมีค่าเซิร์ฟเวอร์ทุกเดือน และตอนนี้ทุนยังไม่พอ</p>
    <p>{SUPPORT_URL ? 'ถ้าอยากให้เปิดจริง ช่วยสมทบค่าเซิร์ฟเวอร์ หรือชวนเพื่อนมาเล่นโหมดคนเดียวกันก่อนได้เลย' : 'ถ้าอยากให้เปิดจริง ช่วยได้ด้วยการชวนเพื่อนมาเล่นโหมดคนเดียวกันก่อน'}</p>
    <div className="acts">{SUPPORT_URL && <a className="button main" href={SUPPORT_URL} target="_blank" rel="noreferrer">ช่วยค่าเซิร์ฟเวอร์</a>}<button className={SUPPORT_URL ? '' : 'main'} onClick={() => void share()}>{shared ? 'คัดลอกลิงก์แล้ว' : 'ชวนเพื่อนมาเล่น'}</button><button onClick={onClose}>เล่นคนเดียวก่อน</button></div></dialog>;
}
type InstallEvent = Event & { prompt: () => Promise<void> };
let installEvent: InstallEvent | undefined;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e as InstallEvent; dispatchEvent(new Event('can-install')); });
/** ติดตั้งเป็นแอป เล่นได้แม้ไม่มีเน็ต */
function Install() {
  const [ready, setReady] = useState(!!installEvent), ios = /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;
  useEffect(() => { const f = () => setReady(true); addEventListener('can-install', f); return () => removeEventListener('can-install', f); }, []);
  if (ready) return <button onClick={() => { void installEvent?.prompt(); installEvent = undefined; setReady(false); }}>ติดตั้งเกมลงเครื่อง</button>;
  return ios ? <p className="tip">ติดตั้งบน iPhone: เปิดใน Safari กดปุ่มแชร์ แล้วเลือกเพิ่มไปยังหน้าจอโฮม</p> : null;
}

/** เปิดจากลิงก์ชวนเพื่อน */
const INVITE = new URLSearchParams(location.search).get('room');
export function Home() {
  const { solo } = useGame.getState(), medals = useGame((s) => Object.keys(s.medals).length), [book, setBook] = useState(false), [k, setK] = useState<KingdomId>('ayu'), [diff, setDiff] = useState<Difficulty>('easy'), [pace, setPace] = useState<Pace>(), [save, setSave] = useState<Save>(), [mode, setMode] = useState<'solo' | 'online' | 'tale'>(INVITE && MULTIPLAYER ? 'online' : 'solo'), [closed, setClosed] = useState(!!INVITE && !MULTIPLAYER);
  const [map, setMap] = useState(HOME), [wait, setWait] = useState<string>(), [stuck, setStuck] = useState(false), opening = useGame((s) => s.opening), openError = useGame((s) => s.openError), region = REGIONS.find((r) => r.id === map.def.id)!;
  const go = (id: string) => { setStuck(false); setWait(id); fetchMap(id).then((m) => { setMap(m); setK(REGIONS.find((r) => r.id === id)!.first); }, () => setStuck(true)).finally(() => setWait(undefined)); };
  const other = useAccount((s) => s.other.solo), again = () => void Promise.resolve(useGame.getState().closing).then(() => readSave()).then(setSave);
  useEffect(again, []);
  return <main className="home"><div className="art"><MiniMap key={map.def.id} map={map} pick={k} onPick={setK} /></div><div className="menu">
    <Kanok /><h1>{th.title}</h1><p className="lead">{region.lead}</p>
    <div className="seg"><button aria-pressed={mode === 'tale'} onClick={() => { if (map !== HOME) go(HOME.def.id); setMode('tale'); }}>เนื้อเรื่อง</button><button aria-pressed={mode === 'solo'} onClick={() => setMode('solo')}>เล่นคนเดียว</button><button aria-pressed={mode === 'online'} aria-haspopup={MULTIPLAYER ? undefined : 'dialog'} onClick={() => { if (!MULTIPLAYER) { setClosed(true); return; } if (map !== HOME) go(HOME.def.id); setMode('online'); }}>เล่นกับเพื่อน</button></div>
    {mode === 'tale' ? <Chapters /> : mode === 'solo' ? <>
      <AccountBar onChange={again} />
      {other && <><p className="tip">เครื่องนี้กับบัญชีมีเกมคนละเกม เลือกเกมที่จะเก็บ อีกเกมจะถูกแทนที่</p>{other.info ? <button className="resume" onClick={() => void takeCloud().then((ok) => (ok ? solo('load') : undefined))}><b>เล่นเกมในบัญชี</b><span>{th.kingdom[other.info.kingdom!]} วันที่ {other.info.day}</span></button> : <button className="resume" onClick={() => void takeCloud().then(again)}><b>ลบเกมในเครื่องนี้</b><span>รอบนี้จบไปแล้วบนเครื่องอื่น</span></button>}</>}
      {save && <button className="resume" disabled={opening} onClick={() => { keepLocal(); void solo('load'); }}><b>{other ? 'เล่นเกมในเครื่องนี้' : 'เล่นต่อ'}</b><span>{th.kingdom[save.kingdom]} วันที่ {toGameDay(save.state.time)}{save.state.pace && ' รอบสั้น'}{save.state.mapId !== HOME.def.id && ` แผนที่${REGIONS.find((r) => r.id === save.state.mapId)?.name ?? ''}`}</span></button>}
      {openError && <p className="warn" role="alert">{openError}</p>}
      <h2>เลือกแผนที่</h2><div className="seg regions">{REGIONS.map((r) => <button key={r.id} aria-pressed={r === region} aria-busy={wait === r.id} disabled={!!wait} onClick={() => { if (r !== region) go(r.id); }}>{wait === r.id ? 'กำลังเปิด' : r.name}</button>)}</div>{stuck && <p className="warn" role="alert">โหลดแผนที่ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง</p>}
      <h2>เลือกอาณาจักร</h2><Picker map={map} pick={k} onPick={setK} />
      <h2>ความเก่งของอีก 7 อาณาจักร</h2><div className="seg">{([['easy', 'ง่าย'], ['normal', 'ปานกลาง'], ['hard', 'ยาก']] as const).map(([d, l]) => <button key={d} aria-pressed={d === diff} onClick={() => setDiff(d)}>{l}</button>)}</div>
      <h2>ความยาวของรอบ</h2><div className="seg"><button aria-pressed={!pace} onClick={() => setPace(undefined)}>รอบเต็ม</button><button aria-pressed={pace === 'short'} onClick={() => setPace('short')}>รอบสั้น</button></div>
      <p className="tip">{pace ? `จบภายใน ${lastDay(pace)} วันในเกม ราว 10 ถึง 35 นาที เริ่มด้วยเสบียงและทัพมากกว่า พักรบสั้นกว่า` : `จบภายใน ${lastDay(pace)} วันในเกม เล่นค่อยเป็นค่อยไป พักแล้วกลับมาต่อได้`}</p>
      <button className="main big" disabled={opening || !!wait} onClick={() => { keepLocal(); void solo({ kingdom: k, difficulty: diff, pace, mapId: map.def.id }); }}>{save || other ? 'เริ่มรอบใหม่ แทนที่เกมเดิม' : 'เริ่มเล่น'}</button><div className="extras"><button onClick={() => setBook(true)}><Medal tier={3} size={22} /> ภารกิจและเหรียญ {medals}/{FEATS.length}</button><Install /></div></> : <Lobby k={k} setK={setK} />}
    <p className="fine">{th.disclaimer}</p></div><FeatDialog open={book} kingdom={k} onClose={() => setBook(false)} /><ClosedDialog open={closed} onClose={() => setClosed(false)} /></main>;
}
function Lobby({ k, setK }: { k: KingdomId; setK: (k: KingdomId) => void }) {
  const [name, setName] = useState(''), [ready, setReady] = useState(!!getToken()), [rooms, setRooms] = useState<RoomInfo[]>([]), [err, setErr] = useState(''), [speed, setSpeed] = useState(720), [copied, setCopied] = useState(''), online = useGame.getState().online;
  const go = async (f: () => Promise<unknown>) => { setErr(''); try { await f(); setRooms(await listRooms()); } catch (e) { const m = (e as Error).message; setErr(m === 'Failed to fetch' ? 'ติดต่อเซิร์ฟเวอร์ไม่ได้' : m); if (m === 'กรุณาเข้าสู่ระบบ') setReady(false); } };
  useEffect(() => { if (!ready) return; void go(async () => {}); const i = setInterval(() => void go(async () => {}), 4000); return () => clearInterval(i); }, [ready]);
  if (!ready) return <form className="login" onSubmit={(e) => { e.preventDefault(); void go(async () => { await guest(name); setReady(true); }); }}><label>ชื่อที่ให้เพื่อนเห็น<input value={name} minLength={2} maxLength={24} required onChange={(e) => setName(e.target.value)} /></label><button className="main">เข้าเล่น</button>{err && <p className="warn">{err}</p>}</form>;
  return <><h2>เลือกอาณาจักร</h2><Picker map={HOME} pick={k} onPick={setK} /><h2>ห้องเล่น</h2>{err && <p className="warn">{err}</p>}{!rooms.length && <p className="tip">ยังไม่มีห้อง ตั้งห้องแล้วชวนเพื่อนเข้ามาได้เลย</p>}
    {[...rooms].sort((a, b) => Number(b.id === INVITE) - Number(a.id === INVITE)).map((r) => { const me = r.players.find((p) => p.me), full = r.players.length >= r.maxPlayers; return <div key={r.id} className={`room ${r.id === INVITE ? 'invite' : ''}`}><div><b>{r.name}</b><small>{r.status === 'lobby' ? 'รอผู้เล่น' : r.status === 'running' ? `วันที่ ${r.day}` : 'จบแล้ว'} {r.players.length}/{r.maxPlayers} คน เร็ว {r.speed} เท่า</small><small>{r.players.map((p) => `${p.name} (${th.kingdom[p.kingdom]})`).join(', ')}</small></div><div className="acts">
      {me && r.status !== 'lobby' && <button className="main" onClick={() => online(r.id)}>เข้าห้อง</button>}{me && r.status === 'lobby' && <button onClick={() => { void navigator.clipboard.writeText(`${location.origin}/?room=${r.id}`).then(() => setCopied(r.id), () => prompt('คัดลอกลิงก์นี้', `${location.origin}/?room=${r.id}`)); }}>{copied === r.id ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์ชวนเพื่อน'}</button>}{r.host && r.status === 'lobby' && <button onClick={() => void go(() => startRoom(r.id))}>เริ่มเลย ที่ว่างเป็น AI</button>}
      {!me && r.status === 'lobby' && <button className="main" disabled={full || r.players.some((p) => p.kingdom === k)} onClick={() => void go(() => joinRoom(r.id, k))}>{r.players.some((p) => p.kingdom === k) ? 'อาณาจักรนี้มีคนเลือกแล้ว' : 'เข้าร่วม'}</button>}</div></div>; })}
    <h2>ตั้งห้องใหม่</h2><div className="seg wrap">{([[720, 'จบใน 2 ชั่วโมง'], [48, 'จบใน 1 วัน'], [8, 'จบใน 1 สัปดาห์'], [4, 'จบใน 2 สัปดาห์'], [1, 'จบใน 2 เดือน']] as const).map(([s, l]) => <button key={s} aria-pressed={speed === s} title={`1 วันในเกม = ${s === 720 ? '2 นาที' : s === 48 ? '30 นาที' : `${24 / s} ชั่วโมง`}`} onClick={() => setSpeed(s)}>{l}</button>)}</div><button className="main big" onClick={() => void go(() => createRoom({ name: `ห้องของ${th.kingdom[k]}`, speed, maxPlayers: 8, kingdomId: k }))}>ตั้งห้อง</button></>;
}
