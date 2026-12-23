/** เรื่องราวของรอบ: การ์ดเหตุการณ์ แม่ทัพ และภารกิจ */
import { useEffect, useRef, useState } from 'react';
import { B, FEATS, canChoose, choicesOf, eventText, featDone, leaderLevel, leaderTitle, outcomeText, skillPower, th, type Feat, type KingdomId, type Leader, type Outcome, type PlayerView } from 'shared';
import { Nav, Res } from './icons.tsx';
import { map, useGame } from './store.ts';
import { Bar, dur, num, useNow, useView } from './ui.tsx';

type Pic = { nav: Parameters<typeof Nav>[0]['k'] } | { res: Parameters<typeof Res>[0]['k'] };
const PIC: Record<string, Pic> = {
  plague: { res: 'forestGoods' }, merchant: { nav: 'trade' }, schemer: { nav: 'spies' }, harvest: { res: 'rice' }, refugees: { res: 'manpower' }, whiteElephant: { res: 'elephant' }, fire: { res: 'timber' }, deserters: { res: 'manpower' }, smith: { res: 'iron' }, comet: { res: 'points' },
  dam: { res: 'rice' }, bandits: { res: 'forestGoods' }, veteran: { nav: 'guide' }, monks: { res: 'points' }, envoy: { nav: 'diplomacy' }, tax: { res: 'coin' }, wreck: { nav: 'trade' }, scholar: { nav: 'research' }, festival: { res: 'points' }, guild: { res: 'coin' },
};
const Icon = ({ k }: { k: string }) => { const p = PIC[k] ?? { nav: 'news' }; return <span className="seal" aria-hidden>{'nav' in p ? <Nav k={p.nav} size={30} /> : <Res k={p.res} size={30} />}</span>; };
const Bits = ({ list }: { list: Outcome[] }) => <>{list.map((o, i) => { if (o.k === 'luck') return <span key={i} className="luck"><span>โอกาส {Math.round(o.p * 100)}%: <Bits list={o.good} /></span><span>ถ้าพลาด: {o.bad.length ? <Bits list={o.bad} /> : 'ไม่มีผล'}</span></span>; const t = outcomeText(o); return <em key={i} className={t.good ? 'pos' : 'neg'}>{t.text}</em>; })}</>;

/** เหตุการณ์: หยุดเวลาให้คิด ย่อเก็บไว้ดูแผนที่ก่อนได้ */
export function EventCard() {
  const v = useView(), now = useNow(), later = useGame((s) => s.later), host = useGame((s) => s.host), { set, send, look } = useGame.getState();
  const e = v.players[v.me].event, over = !!v.result || v.players[v.me].eliminatedAt !== undefined, was = useRef(0), [busy, setBusy] = useState(false), id = over ? undefined : e?.id, small = later === id;
  useEffect(() => {
    if (!id) return;
    const s = useGame.getState();
    if (s.host?.kind === 'solo' && s.later !== id) { was.current = s.speed; if (s.speed) s.setSpeed(0); }
  }, [id]);
  if (!e || over) return null;
  const t = eventText(v, map, e), left = dur(e.expiresAt - now);
  if (small) return <button className="event-chip" onClick={() => set({ later: undefined })}><Nav k="bell" size={18} /><span>{t.title}</span><small>เหลือ {left}</small></button>;
  const go = async (i: number) => {
    setBusy(true); const ok = await send({ type: 'decide', id: e.id, choice: i }); setBusy(false);
    // กลับไปเดินเวลาเท่าเดิมถ้าผู้เล่นยังไม่ได้ปรับเอง
    const s = useGame.getState(); if (ok && s.host?.kind === 'solo' && !s.speed && was.current) s.setSpeed(was.current); if (ok) was.current = 0;
  };
  return <div className="event" role="dialog" aria-label="เหตุการณ์"><header><Icon k={e.key} /><h2>{t.title}</h2><button className="icon" aria-label="ย่อเหตุการณ์" title="ย่อ ดูแผนที่ก่อน" onClick={() => set({ later: e.id })}><Nav k="unfold" /></button></header>
    <p>{t.text}</p>
    <ul>{choicesOf(e).map((c, i) => { const r = canChoose(v, v.me, i), bad = r.ok ? '' : r.error; return <li key={i}><button disabled={busy || !r.ok} onClick={() => void go(i)}><b>{t.choices[i]}</b><span className="effects"><Bits list={c} /></span>{bad && <small>{bad}</small>}</button></li>; })}</ul>
    <footer><small>{host?.kind === 'solo' ? 'เวลาหยุดรออยู่' : `ตัดสินใจใน ${left}`} ถ้าไม่เลือกภายใน {B.events.expireDays} วัน จะเป็นไปตามข้อสุดท้าย</small>{e.provinceId && <button className="link" onClick={() => { look(e.provinceId!); set({ later: e.id }); }}>ดูเมือง</button>}</footer></div>;
}

const pc = (n: number) => `${Math.round(n * 100)}%`;
export function skillText(l: Leader): string {
  const p = skillPower(l), up = B.leader.morale + B.leader.moralePerLevel * (leaderLevel(l) - 1);
  return { charger: `บุกเมืองอื่น แรงขึ้น ${pc(p)}`, guardian: `รบในเมืองเรา แรงขึ้น ${pc(p)}`, breaker: `ตีเมืองที่มีกำแพง แรงขึ้น ${pc(p * 1.5)}`, ranger: `รบในป่าและภูเขา แรงขึ้น ${pc(p * 1.5)}`, admiral: `รบในทะเลหรือมีเรือในทัพ แรงขึ้น ${pc(p * 1.5)}`, swift: `เดินทัพเร็วขึ้น ${pc(p * 2)}`, beloved: `ขวัญทัพสูงสุดเพิ่ม ${up}`, frugal: `ทัพกินข้าวน้อยลง ${pc(p * 2)}` }[l.skill];
}
const Stars = ({ n }: { n: number }) => <span className="pips" role="img" aria-label={`ขั้น ${n}`}>{B.leader.xp.map((_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</span>;
export function LeaderCard({ l, owner }: { l: Leader; owner: string }) {
  const v = useView(), n = leaderLevel(l), from = B.leader.xp[n - 1], to = B.leader.xp[n];
  return <section className="leader" aria-label="แม่ทัพ"><div className="cardhead"><b>{leaderTitle(v, owner, l)}</b><Stars n={n} /></div><p><b>{th.leaderSkill[l.skill]}</b> {skillText(l)}</p>
    <div className="line"><small>ชนะ {l.wins} ศึก</small><Bar v={to === undefined ? 100 : ((l.xp - from) / (to - from)) * 100} tone="gold" /><small>{to === undefined ? 'ขั้นสูงสุด' : `อีก ${to - l.xp} จะเลื่อนขั้น`}</small></div></section>;
}
/** แม่ทัพที่รอดกลับมา รออยู่ในเมืองหลวง */
export function Bench() {
  const v = useView(), l = [...(v.players[v.me].bench ?? [])].sort((a, b) => b.xp - a.xp)[0];
  return l ? <p className="pos">{leaderTitle(v, v.me, l)} ({th.leaderSkill[l.skill]}) รออยู่ จะกลับมาคุมทัพเมื่อเกณฑ์</p> : null;
}

const METAL = { 1: ['#c98654', '#7d4a27'], 2: ['#dfe3e6', '#7f8890'], 3: ['#f6d26b', '#a8741c'] } as const;
export const Medal = ({ tier, off, size = 38 }: { tier: 1 | 2 | 3; off?: boolean; size?: number }) => <svg className="medal" viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" opacity={off ? 0.32 : 1}>
  <path d="M12 2h7l3 12h-6zM28 2h-7l-3 12h6z" fill={off ? '#8a7466' : '#c8402c'} /><circle cx="20" cy="25" r="12" fill={off ? '#5a3a34' : METAL[tier][0]} stroke={off ? '#8a7466' : METAL[tier][1]} strokeWidth="2" />
  <path d="M20 17c.3 3 1 4.500 2.500 6 1 1.200 1.500 2.500 1.600 3.500H26V29H14v-2.500h1.900c.1-1 .6-2.300 1.600-3.500 1.500-1.500 2.200-3 2.500-6z" fill={off ? '#8a7466' : METAL[tier][1]} /></svg>;
function Row({ f, v }: { f: Feat; v?: PlayerView }) {
  const got = useGame((s) => s.medals[f.id]), [name, what] = th.feat[f.id], live = !got && v && (!f.kingdom || f.kingdom === v.players[v.me].kingdom), [a, b] = live ? f.progress(v, map) : [0, 1];
  return <li className={got ? 'got' : ''}><Medal tier={f.tier} off={!got} /><div><b>{name}</b><p>{what}</p>{got ? <small className="pos">ได้แล้ว ด้วย{th.kingdom[got.kingdom]} วันที่ {got.day}</small> : live && b > 1 && <div className="line"><Bar v={(a / b) * 100} tone="gold" /><small>{num(Math.min(a, b))}/{num(b)}</small></div>}</div></li>;
}
/** ในเกมแสดงของอาณาจักรที่เล่นอยู่ก่อน หน้าแรกแสดงของอาณาจักรที่เลือก */
export function Feats({ kingdom }: { kingdom?: KingdomId }) {
  const v = useGame((s) => s.view), k = kingdom ?? v!.players[v!.me].kingdom, medals = useGame((s) => s.medals), view = kingdom ? undefined : v;
  const mine = FEATS.filter((f) => f.kingdom === k), tales = FEATS.filter((f) => f.tale), rest = FEATS.filter((f) => !f.kingdom && !f.tale), others = FEATS.filter((f) => f.kingdom && f.kingdom !== k);
  return <div className="feats"><p className="tip">ได้แล้ว {Object.keys(medals).length} จาก {FEATS.length} เหรียญ</p>
    <h3>ภารกิจของ{th.kingdom[k]}</h3><ul>{mine.map((f) => <Row key={f.id} f={f} v={view} />)}</ul><h3>จากโหมดเนื้อเรื่อง</h3><ul>{tales.map((f) => <Row key={f.id} f={f} v={view} />)}</ul><h3>ทำด้วยอาณาจักรไหนก็ได้</h3><ul>{rest.map((f) => <Row key={f.id} f={f} v={view} />)}</ul><h3>ภารกิจของอาณาจักรอื่น</h3><ul>{others.map((f) => <Row key={f.id} f={f} />)}</ul></div>;
}
export function FeatDialog({ open, kingdom, onClose }: { open: boolean; kingdom: KingdomId; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) ref.current?.showModal(); else ref.current?.close(); }, [open]);
  return <dialog ref={ref} className="closed featbook" onClose={onClose} aria-labelledby="feat-title"><header><h2 id="feat-title">ภารกิจและเหรียญ</h2><button className="icon" aria-label="ปิด" onClick={onClose}><Nav k="close" /></button></header>{open && <Feats kingdom={kingdom} />}</dialog>;
}
/** คอยดูว่าทำภารกิจไหนสำเร็จ เซฟที่เล่นค้างไว้ก็นับ */
export function MedalWatch() {
  const v = useView(), medals = useGame((s) => s.medals);
  const got = FEATS.filter((f) => !medals[f.id] && featDone(f, v, map)).map((f) => f.id).join();
  useEffect(() => { if (got) useGame.getState().award(got.split(',')); }, [got]);
  return null;
}
