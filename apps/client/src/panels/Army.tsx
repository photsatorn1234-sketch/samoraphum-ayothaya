import { useMemo, useState } from 'react';
import { B, UNITS, leaderTitle, armyPower, armyUpkeep, boatsOf, cargoCap, carryOf, findPath, forecastAttack, landCount, moraleMax, th, unitCount, type Forecast, type Stance, type UnitKey } from 'shared';
import { LeaderCard } from '../Story.tsx';
import { NOTE, oddsWord } from '../guide.ts';
import { map, useGame } from '../store.ts';
import { Act, Bar, Num, Panel, Price, dur, num, useNow, useView } from '../ui.tsx';

export function ArmyPanel({ ids }: { ids: string[] }) {
  const v = useView(), { send, pickArmies, open } = useGame.getState(), now = useNow(), [split, setSplit] = useState<Partial<Record<UnitKey, number>>>();
  const list = ids.map((id) => v.armies[id]).filter(Boolean), a = list[0];
  if (!a) return null;
  if (list.length > 1) return <Panel title={`เลือก ${list.length} ทัพ`} sub="แตะเมืองปลายทางเพื่อสั่งเดินพร้อมกัน" onClose={() => pickArmies([])}>
    {list.map((x) => <button key={x.id} className="row" onClick={() => pickArmies([x.id])}><span>{map.byId[x.at].name}</span><b>{unitCount(x)} กอง</b></button>)}
    <Act why={list.some((x) => x.at !== a.at || x.leg) ? th.err.sameProvince : undefined} onClick={() => void send({ type: 'mergeArmies', ids })}>รวมเป็นทัพเดียว</Act></Panel>;
  const mates = Object.values(v.armies).filter((x) => x.id !== a.id && x.owner === v.me && x.at === a.at && !x.leg && !x.voyage), max = moraleMax(v, a), battle = v.battles[a.at] && !a.leg;
  const total = unitCount(a), taken = split ? Object.entries(split).reduce((n, [k, c]) => n + (k === 'general' ? 0 : c), 0) : 0, dest = a.path.at(-1) ?? a.leg?.to;
  const ships = boatsOf(a).reduce((n, g) => n + g.count, 0), land = landCount(a), cap = carryOf(a.groups), docked = mates.reduce((n, x) => n + carryOf(x.groups), 0) - mates.reduce((n, x) => n + (boatsOf(x).length ? landCount(x) : 0), 0);
  const sub = a.leg ? `เดินทางไป${map.byId[dest!].name} ถึง${map.byId[a.leg.to].name}ใน ${dur(a.leg.arriveAt - now)}` : battle ? `กำลังรบที่${map.byId[a.at].name}` : `ประจำที่${map.byId[a.at].name}`;
  return (
    <Panel title={`ทัพ ${total} กอง`} sub={sub} onClose={() => pickArmies([])}>
      {!a.leg && !a.voyage && <p className="tip">{battle ? 'แตะเมืองอื่นเพื่อถอยทัพ' : 'แตะเมืองปลายทางบนแผนที่เพื่อสั่งเดินทัพ'}</p>}
      {a.voyage && <p className="tip">เรือค้าขาย: {a.voyage.phase === 'out' ? 'กำลังไปท่าค้าต่างแดน' : 'กำลังกลับพร้อมสินค้า'}</p>}
      {a.leader && <LeaderCard l={a.leader} owner={a.owner} />}
      <ul className="units">{a.groups.map((g) => <li key={g.key}><span>{th.unit[g.key]}</span>{g.key === 'general' ? <span className="muted">{a.leader ? leaderTitle(v, a.owner, a.leader) : `ทัพ +${Math.round(B.army.generalBonus * 100)}%`}</span> : <Bar v={(g.hpPool / (g.count * UNITS[g.key].hp)) * 100} tone="jade" />}<b>{g.count}</b>{split && <Num label={`แยก${th.unit[g.key]}`} value={split[g.key] ?? 0} max={g.count} onChange={(n) => setSplit({ ...split, [g.key]: Math.round(n) })} />}</li>)}</ul>
      {split && <div className="acts"><Act kind="main" why={taken < 1 || taken >= total ? 'เลือกจำนวนที่จะแยก และเหลือไว้อย่างน้อย 1 กอง' : undefined} onClick={async () => { if (await send({ type: 'splitArmy', armyId: a.id, units: split })) setSplit(undefined); }}>แยก {taken} กอง</Act><button onClick={() => setSplit(undefined)}>ยกเลิก</button></div>}
      <div className="line"><span>ขวัญทัพ</span><Bar v={(a.armyMorale / max) * 100} tone={a.armyMorale < 40 ? 'red' : 'gold'} /><b>{Math.round(a.armyMorale)}</b></div>
      <div className="line"><span className="muted">กำลังรบ {num(armyPower(a))}</span><span className="muted">ค่าเลี้ยง/วัน <Price cost={armyUpkeep(a)} /></span></div>
      {ships > 0 && <div className="line"><span>บรรทุก</span><Bar v={cap ? Math.min(100, (land / cap) * 100) : land ? 100 : 0} tone={land > cap ? 'red' : 'jade'} /><b>{land}/{cap} กอง</b></div>}
      {land > cap && ships > 0 && <p className="warn">คนเกินเรือ ถ้าอยู่กลางทะเลส่วนเกินจะจมน้ำ</p>}
      {!ships && !a.leg && !a.voyage && docked > 0 && <p className="tip">มีเรือจอดที่นี่ บรรทุกได้ {docked} กอง กดรวมทัพเพื่อลงเรือ</p>}
      <h3>ท่าที</h3><div className="seg">{(['aggressive', 'defensive', 'retreatAt30'] as Stance[]).map((x) => <button key={x} aria-pressed={a.stance === x} onClick={() => void send({ type: 'setStance', armyId: a.id, stance: x })}>{th.stance[x]}</button>)}</div>
      <div className="acts">
        {a.leg && !a.voyage && a.path.length > 0 && <button onClick={() => void send({ type: 'cancelMove', armyId: a.id })}>หยุดที่{map.byId[a.leg.to].name}</button>}
        {!a.leg && !a.voyage && total > 1 && !split && <button onClick={() => setSplit({})}>แยกทัพ</button>}
        {!a.leg && boatsOf(a).length > 0 && landCount(a) > 0 && <button onClick={() => void send({ type: 'splitArmy', armyId: a.id, units: Object.fromEntries(boatsOf(a).map((g) => [g.key, g.count])) })}>ขึ้นบก แยกเรือ</button>}
        {!a.leg && !a.voyage && mates.length > 0 && <button onClick={() => void send({ type: 'mergeArmies', ids: [a.id, ...mates.map((x) => x.id)] })}>รวมกับอีก {mates.length} ทัพที่นี่</button>}
        {!a.leg && !a.voyage && cargoCap(a) > 0 && <button onClick={() => open('trade')}>ส่งไปค้าขาย</button>}
        {!a.leg && !a.voyage && !battle && <Disband id={a.id} />}
      </div>
    </Panel>
  );
}
function Disband({ id }: { id: string }) {
  const [sure, set] = useState(false), send = useGame.getState().send;
  return sure ? <button className="danger" onClick={() => void send({ type: 'disbandArmy', armyId: id })}>ยืนยันสลายทัพ คืนไพร่ครึ่งหนึ่ง</button> : <button onClick={() => set(true)}>สลายทัพ</button>;
}
/** แถบยืนยันเส้นทางก่อนเดินทัพ */
export function MoveBar() {
  const v = useView(), armies = useGame((s) => s.armies), target = useGame((s) => s.target), { send, setTarget, pickProvince } = useGame.getState();
  const hour = Math.floor(v.time / 60), odds = useMemo(() => (target && armies.length && map.byId[target].terrain !== 'sea' ? forecastAttack(v, map, armies, target) : undefined), [hour, v.armies, armies, target]); // คิดใหม่ชั่วโมงละครั้งพอ
  if (!target || !armies.length) return null;
  const rs = armies.map((id) => findPath(v, map, id, target)), good = rs.filter((r) => r.ok), t = v.provinces[target], bad = rs.find((r) => !r.ok), attack = good.length > 0 && map.byId[target].terrain !== 'sea' && t.owner !== v.me && t.vassalOf !== v.me && (!t.owner || v.relations[[v.me, t.owner].sort().join('|')]?.status === 'war');
  return <div className="movebar" role="dialog" aria-label="ยืนยันการเดินทัพ"><div><b>{attack ? 'ยกไปตี' : 'เดินไป'}{map.byId[target].name}</b><span>{good.length ? `ใช้เวลา ${dur(Math.max(...good.map((r) => (r.ok ? r.value.minutes : 0))))}` : bad && !bad.ok ? bad.error : ''}</span></div>
    {attack && odds && <Odds f={odds} />}
    {good.length > 0 && <button data-guide="move" className="main" onClick={async () => { await Promise.all(armies.map((id) => send({ type: 'moveArmy', armyId: id, target }))); setTarget(undefined); }}>{attack ? 'ยกทัพ' : 'เดินทัพ'}</button>}
    <button onClick={() => pickProvince(target)}>ดูเมือง</button><button onClick={() => setTarget(undefined)}>ยกเลิก</button></div>;
}
/** โอกาสชนะและเหตุผล ก่อนกดยกทัพ */
function Odds({ f }: { f: Forecast }) {
  const w = oddsWord(f), lost = Math.round((1 - f.left) * 100);
  return <div className="odds" role="status"><p><b className={w.tone}>{w.text}</b>{!f.empty && <span>{f.chance > 0 ? `ถ้าชนะ เสียทัพราว ${lost}%` : 'เพิ่มทหารก่อน'}</span>}</p>{f.notes.slice(0, 2).map((n) => <small key={n}>{NOTE[n]}</small>)}</div>;
}
