/** โหมดเนื้อเรื่อง: ฉากพูด แถบเป้าหมาย หน้าจบด่าน และหน้าเลือกด่าน */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CAST, CHAPTERS, TALE_TEXT, TALE_TITLE, chapterOf, heroFell, leaderLevel, questProgress, questReward, questText, outcomeText, taleGoals, taleStars, toGameDay, type Difficulty, type Line, type Speaker, type TaleGoal } from 'shared';
import { Nav } from './icons.tsx';
import { AccountBar } from './Account.tsx';
import { keepLocal, takeCloud, useAccount } from './net/account.ts';
import { readSave, type Save } from './net/save.ts';
import { map, useGame } from './store.ts';
import { cleared, heroFor, unlocked } from './tale.ts';
import { Bar, dur, useNow, useView } from './ui.tsx';

const LOOK: Record<Exclude<Speaker, 'teller'>, { back: string; robe: string; trim: string; skin: string; hair: string; top: ReactNode }> = {
  hero: { back: '#7d2b23', robe: '#b23a2a', trim: '#f6d26b', skin: '#c98f62', hair: '#1c1110', top: <><path d="M27 34q21-19 42 0l-3 8q-18-9-36 0Z" fill="#e2b04a" /><path d="M48 9l6 14H42Z" fill="#f6d26b" /><path d="M29 35q19-10 38 0" fill="none" stroke="#7d4a27" strokeWidth="2" /></> },
  chan: { back: '#28566b', robe: '#2f8f86', trim: '#f7ebd0', skin: '#d9a377', hair: '#20130f', top: <><path d="M27 48q-3-30 21-30t21 30l-2 12-5-19q-14-7-28 0l-5 19Z" fill="#20130f" /><circle cx="48" cy="15" r="8" fill="#20130f" /><path d="M54 12l12-5" stroke="#f6d26b" strokeWidth="3" strokeLinecap="round" /><circle cx="67" cy="35" r="4.5" fill="#fff4dc" /><circle cx="67" cy="35" r="1.8" fill="#e2b04a" /></> },
  elder: { back: '#5b4a2a', robe: '#f0e3c4', trim: '#a8741c', skin: '#b98259', hair: '#e8e2d6', top: <><path d="M28 38q2-18 20-18t20 18q-20-9-40 0Z" fill="#e8e2d6" /><path d="M41 60q7 5 14 0l-3 14q-4 5-8 0Z" fill="#e8e2d6" /></> },
  chon: { back: '#2b3558', robe: '#3e4f86', trim: '#c0c9d8', skin: '#c79468', hair: '#15151c', top: <><path d="M27 39q1-22 21-22t21 22q-21-7-42 0Z" fill="#26304f" /><path d="M26 39q22-8 44 0" fill="none" stroke="#c0c9d8" strokeWidth="3" /><path d="M41 57q7-4 14 0" fill="none" stroke="#15151c" strokeWidth="2.4" strokeLinecap="round" /></> },
  foe: { back: '#3a2440', robe: '#5a2f63', trim: '#d98a3c', skin: '#a9714a', hair: '#130d14', top: <><path d="M25 40q23-13 46 0l-4-19-11 9-8-16-8 16-11-9Z" fill="#d98a3c" /><circle cx="48" cy="31" r="3" fill="#c8402c" /><path d="M39 57q9 7 18 0 2 11-9 15-11-4-9-15Z" fill="#130d14" /></> },
};
function Face({ who }: { who: Speaker }) {
  if (who === 'teller') return null;
  const l = LOOK[who], sharp = who === 'foe' || who === 'chon' ? 2 : 0;
  return <svg className="face" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="46" fill={l.back} /><circle cx="48" cy="48" r="46" fill="none" stroke="#e2b04a" strokeWidth="3" /><clipPath id={`f-${who}`}><circle cx="48" cy="48" r="44" /></clipPath><g clipPath={`url(#f-${who})`}>
    <path d="M10 98q2-26 26-29h24q24 3 26 29Z" fill={l.robe} /><path d="M36 69l12 15 12-15" fill="none" stroke={l.trim} strokeWidth="5" strokeLinejoin="round" /><rect x="41" y="58" width="14" height="15" rx="5" fill={l.skin} /><ellipse cx="48" cy="45" rx="17" ry="20" fill={l.skin} />
    <g fill="#1c1110"><ellipse cx="41" cy="46" rx="2.1" ry="2.6" /><ellipse cx="55" cy="46" rx="2.1" ry="2.6" /></g><path d={`M36.5 ${40 - sharp}l8 ${1 + sharp}M59.5 ${40 - sharp}l-8 ${1 + sharp}`} stroke={l.hair} strokeWidth="2.2" strokeLinecap="round" /><path d="M44 55q4 2.5 8 0" fill="none" stroke="#7a3f2a" strokeWidth="1.8" strokeLinecap="round" />{l.top}</g></svg>;
}
/** กล่องพูดทีละบรรทัด แตะที่ไหนก็ไปต่อ */
function Talk({ lines, hero, onDone, last }: { lines: Line[]; hero: string; onDone: () => void; last: string }) {
  const [i, setI] = useState(0), box = useRef<HTMLButtonElement>(null), [who, raw] = lines[Math.min(i, lines.length - 1)], end = i >= lines.length - 1, cast = who === 'teller' ? undefined : CAST[who];
  useEffect(() => box.current?.focus({ preventScroll: true }), [i]);
  const go = () => (end ? onDone() : setI(i + 1));
  return <div className="talk" onClick={go}><section role="dialog" aria-modal="true" aria-label="บทสนทนา" className={who === 'teller' ? 'teller' : ''}>
    <Face who={who} /><div key={i} className="line-in">{cast && <header><b>{cast.name.replace('{hero}', hero)}</b><small>{cast.role}</small></header>}<p aria-live="polite">{raw.replaceAll('{hero}', hero)}</p></div>
    <footer>{!end && <button className="link" onClick={(e) => { e.stopPropagation(); onDone(); }}>ข้ามบทพูด</button>}<small>{i + 1}/{lines.length}</small><button ref={box} className="main" onClick={(e) => { e.stopPropagation(); go(); }}>{end ? last : 'ต่อไป'}</button></footer></section></div>;
}
/** ฉากที่ยังไม่ได้ฟัง หยุดเวลาไว้จนฟังจบ */
export function Scene() {
  const v = useView(), t = v.tale!, id = v.result ? undefined : t.told[t.read], was = useRef(0), text = TALE_TEXT[t.id];
  useEffect(() => {
    if (!id) return;
    const s = useGame.getState(); was.current = s.skip ?? s.speed; if (s.speed || s.skip !== undefined) s.setSpeed(0);
    if (id === 'open') s.look(chapterOf(t.id)!.view);
  }, [id, t.id]);
  if (!id) return null;
  const heard = async () => { const more = t.told.length > t.read + 1; await useGame.getState().send({ type: 'hear', n: t.read + 1 }); const s = useGame.getState(); if (!more && !s.speed && was.current) s.setSpeed(was.current); };
  return <Talk key={id} lines={text.beats[id]} hero={heroFell(v, v.me) ? 'รองแม่ทัพ' : t.hero} onDone={() => void heard()} last={id === 'open' ? 'รับภารกิจ' : 'สั่งการต่อ'} />;
}
const Goal = ({ g, star }: { g: TaleGoal; star?: boolean }) => <li className={g.done ? 'done' : ''}><i aria-hidden>{star ? (g.done ? '★' : '☆') : g.done ? '✓' : ''}</i><span>{g.text}</span>{g.need > 1 && <small>{g.at}/{g.need}</small>}<span className="sr">{g.done ? 'ทำได้แล้ว' : 'ยังไม่ได้'}</span></li>;
/** แถบเป้าหมายของด่าน แตะเพื่อดูครบ */
export function TaleBar() {
  const v = useView(), now = useNow(), [open, setOpen] = useState(false), t = v.tale!, ch = chapterOf(t.id)!, g = taleGoals(v, v.me)!, next = g.goals.find((x) => !x.done) ?? g.goals[0];
  return <div className={`goal ${open ? 'open' : ''}`}><button aria-expanded={open} onClick={() => setOpen(!open)}><Nav k="guide" size={18} /><span>{next.text}{next.need > 1 && ` (${next.at}/${next.need})`}</span><small>เหลือ {dur(ch.days * 1440 - now)}</small></button>
    {open && <div className="goalbody"><b>ด่าน {CHAPTERS.indexOf(ch) + 1} {TALE_TEXT[t.id].name}</b><ul>{g.goals.map((x) => <Goal key={x.text} g={x} />)}</ul><b>ดาวเพิ่ม</b><ul>{g.stars.map((x) => <Goal key={x.text} g={x} star />)}</ul><p className="tip">คำใบ้: {TALE_TEXT[t.id].hint}</p></div>}</div>;
}
/** เป้าหมายเล็ก ๆ ในรอบปกติ */
export function QuestBar() {
  const v = useView(), now = useNow(), [open, setOpen] = useState(false), p = v.players[v.me], q = p.quest;
  if (!q || v.result || p.eliminatedAt !== undefined) return null;
  const [a, b] = questProgress(v, v.me, q);
  return <div className={`goal ${open ? 'open' : ''}`} key={q.id}><button aria-expanded={open} onClick={() => setOpen(!open)}><Nav k="rank" size={18} /><span>{questText(map, q)}{b > 1 && ` (${a}/${b})`}</span><small>เหลือ {dur(q.until - now)}</small></button>
    {open && <div className="goalbody"><b>ทำสำเร็จได้</b><p className="effects">{questReward(q).map((o, i) => <em key={i} className="pos">{outcomeText(o).text}</em>)}</p>{b > 1 && <Bar v={(a / b) * 100} tone="gold" />}<p className="tip">ไม่ทันก็ไม่เสียอะไร จะมีเป้าหมายใหม่วันถัดไป{p.questsDone ? ` รอบนี้ทำได้แล้ว ${p.questsDone}` : ''}</p>{q.target && <button onClick={() => { useGame.getState().look(q.target!); setOpen(false); }}>ดูเมืองบนแผนที่</button>}</div>}</div>;
}
export const Stars = ({ n, big }: { n: number; big?: boolean }) => <span className={`stars ${big ? 'big3' : ''}`} role="img" aria-label={`${n} จาก 3 ดาว`}>{[1, 2, 3].map((i) => <i key={i} className={i <= n ? 'on' : ''} style={{ animationDelay: `${i * 0.25}s` }}>★</i>)}</span>;
export function TaleEnd() {
  const v = useView(), [talked, setTalked] = useState(false), t = v.tale!, text = TALE_TEXT[t.id], { leave, solo } = useGame.getState(), i = CHAPTERS.findIndex((c) => c.id === t.id), next = CHAPTERS[i + 1];
  if (!v.result) return null;
  const won = v.result.winners.includes(v.me), fell = heroFell(v, v.me), g = taleGoals(v, v.me)!;
  if (!talked) return <Talk lines={won ? text.won : text.lost} hero={fell ? 'รองแม่ทัพ' : t.hero} onDone={() => setTalked(true)} last="ดูผลด่าน" />;
  const start = (id: string) => { leave(); void Promise.resolve(useGame.getState().closing).then(() => solo({ tale: id, difficulty: v.startedDifficulty })); };
  return <div className="modal"><div className="end tale-end"><h1>{won ? `ผ่านด่าน ${text.name}` : 'ด่านนี้ยังไม่ผ่าน'}</h1>{won && <Stars n={taleStars(v, v.me)} big />}
    <ul className="goals">{g.goals.map((x) => <Goal key={x.text} g={x} />)}{g.stars.map((x) => <Goal key={x.text} g={won ? x : { ...x, done: false }} star />)}</ul>
    {fell && won && <p className="warn">{t.hero}สิ้นชีพในด่านนี้ ด่านต่อไปจะมีคนใหม่รับช่วง ถ้าอยากให้เขารอด เล่นด่านนี้อีกครั้งได้</p>}{!won && <p className="tip">คำใบ้: {text.hint}</p>}{won && !next && <p className="tip">จบเล่มหนึ่งแล้ว กลับไปเก็บดาวให้ครบ หรือเริ่มรอบเต็มของคุณเองได้เลย</p>}
    <div className="acts">{won && next && <button className="main" onClick={() => start(next.id)}>ไปด่าน {i + 2} {TALE_TEXT[next.id].name}</button>}<button className={won ? '' : 'main'} onClick={() => start(t.id)}>เล่นด่านนี้อีกครั้ง</button><button onClick={leave}>กลับหน้าแรก</button></div></div></div>;
}
/** หน้าเลือกด่านบนหน้าแรก */
export function Chapters() {
  const { tale, medals, opening, openError } = useGame(), { solo } = useGame.getState(), [diff, setDiff] = useState<Difficulty>('easy'), [save, setSave] = useState<Save>();
  const other = useAccount((s) => s.other.tale), again = () => void Promise.resolve(useGame.getState().closing).then(() => readSave('tale')).then(setSave);
  useEffect(again, []);
  return <><AccountBar onChange={again} /><h2>{TALE_TITLE} เล่มหนึ่ง</h2><p className="tip">ห้าด่านต่อเนื่องกัน แม่ทัพคู่ใจตามไปทุกด่านพร้อมประสบการณ์ที่สะสมไว้</p>
    {other && <><p className="tip">เครื่องนี้กับบัญชีเล่นค้างไว้คนละที่ เลือกอันที่จะเก็บ อีกอันจะถูกแทนที่</p>{other.info ? <button className="resume" disabled={opening} onClick={() => void takeCloud('tale').then((ok) => (ok ? solo('load-tale') : undefined))}><b>เล่นด่านในบัญชี</b><span>{TALE_TEXT[other.info.chapter!].name} วันที่ {other.info.day}</span></button> : <button className="resume" onClick={() => void takeCloud('tale').then(again)}><b>ลบด่านที่ค้างในเครื่องนี้</b><span>ด่านนี้จบไปแล้วบนเครื่องอื่น</span></button>}</>}
    {save?.state.tale && <button className="resume" disabled={opening} onClick={() => { keepLocal('tale'); void solo('load-tale'); }}><b>{other ? 'เล่นด่านในเครื่องนี้' : 'เล่นต่อ'}</b><span>{TALE_TEXT[save.state.tale.id].name} วันที่ {toGameDay(save.state.time)}</span></button>}
    {openError && <p className="warn" role="alert">{openError}</p>}
    <h2>ความเก่งของข้าศึก</h2><div className="seg">{([['easy', 'ง่าย'], ['normal', 'ปานกลาง'], ['hard', 'ยาก']] as const).map(([d, l]) => <button key={d} aria-pressed={d === diff} onClick={() => setDiff(d)}>{l}</button>)}</div>
    <ol className="chapters">{CHAPTERS.map((c, i) => { const t = TALE_TEXT[c.id], ok = unlocked(c.id, tale, medals), done = cleared(c.id, tale, medals), h = heroFor(c.id, tale).hero; return <li key={c.id}><button disabled={!ok || opening} onClick={() => { keepLocal('tale'); void solo({ tale: c.id, difficulty: diff }); }}><b>{i + 1}</b><span><strong>{ok ? t.name : 'ยังไม่เปิด'}</strong><small>{ok ? t.tease : `ผ่านด่าน ${i} ก่อน`}</small>{ok && h && <small className="pos">{h.name} ขั้น {leaderLevel(h)} ชนะมา {h.wins} ศึก</small>}</span>{done && <Stars n={tale[c.id]?.stars ?? 1} />}</button></li>; })}</ol>
    <p className="tip">ดาว แม่ทัพ และด่านที่เล่นค้างเก็บในเครื่องนี้ ถ้าเข้าสู่ระบบจะตามไปทุกเครื่อง เริ่มด่านใหม่จะแทนที่ด่านที่ค้าง เกมรอบปกติของคุณไม่ถูกแทนที่</p></>;
}
