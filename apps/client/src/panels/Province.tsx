import { useState } from 'react';
import {
  B, BUILDINGS, KINGDOMS, UNITS, buildCost, buildHours, canBuild, canRecruit, computeDailyIncome, getRelation, isFlooded, level, moraleTarget, nameOf, overawes, provinceOutput, rebellionChance, recruitHours, siteBlock, th, unitCost,
  unitCount, armiesAt, isPlayer, RESOURCE_KEYS, type BuildingGroup, type BuildingKey, type UnitKey,
} from 'shared';
import { Res } from '../icons.tsx';
import { Bench } from '../Story.tsx';
import { map, useGame } from '../store.ts';
import { Act, Bar, Num, Panel, Price, Progress, Tabs, dur, num, signed, useNow, useView, why } from '../ui.tsx';

export function ProvincePanel({ id }: { id: string }) {
  const v = useView(), { send, pickProvince, pickArmies } = useGame.getState(), now = useNow(), tab = useGame((s) => s.provinceTab), setTab = (provinceTab: typeof tab) => useGame.setState({ provinceTab });
  const def = map.byId[id], p = v.provinces[id], mine = p.owner === v.me, me = v.players[v.me], here = armiesAt(v, id);
  const sea = def.terrain === 'sea', owner = sea ? 'น่านน้ำ' : nameOf(v, p.owner);
  const col = p.owner ? KINGDOMS[v.players[p.owner].kingdom].color : p.vassalOf ? KINGDOMS[v.players[p.vassalOf].kingdom].color : '#77705f';
  const sub = <><i className="dot" style={{ background: col }} />{owner}{p.vassalOf && ` (ประเทศราชของ${nameOf(v, p.vassalOf)})`} <span className="tag">{th.terrain[def.terrain]}</span>{def.points > 0 && !sea && <span className="tag">{def.points} คะแนน</span>}{isFlooded(def, now) && <span className="tag wet">น้ำท่วม</span>}</>;
  return (
    <Panel title={def.name} sub={sub} onClose={() => pickProvince(undefined)}>
      {mine && <Tabs guide="tab" value={tab} onChange={setTab} items={[['info', 'เมือง'], ['build', p.build ? 'ก่อสร้าง ●' : 'ก่อสร้าง'], ['recruit', p.recruits.length ? 'เกณฑ์ทัพ ●' : 'เกณฑ์ทัพ']]} />}
      {p.capture && <p className="warn">{nameOf(v, p.capture.by)}กำลังยึดเมือง อีก {dur(p.capture.at - now)}</p>}
      {p.blockade && <p className="warn">กองเรือ{nameOf(v, p.blockade)}ปิดปากน้ำอยู่ {mine ? 'ขนอน สะพานปลา และการค้าทางเรือหยุด ส่งเรือรบไปจอดน่านน้ำที่ติดเมืองเพื่อเปิดทาง' : 'รายได้ทางน้ำของเมืองนี้หยุด'}</p>}
      {(!mine || tab === 'info') && <>
        {!sea && !p.hidden && <Morale id={id} />}
        {mine && <Output id={id} />}
        {!sea && !p.hidden && !mine && <p className="muted">สิ่งก่อสร้าง: {(Object.keys(p.buildings) as BuildingKey[]).filter((k) => p.buildings[k]).map((k) => `${th.building[k]} ${p.buildings[k]}`).join(', ') || 'ไม่มี'}</p>}
        {p.hidden && !sea && <p className="muted">อยู่ในหมอกสงคราม เห็นแค่เจ้าของเมือง ส่งทัพเข้าใกล้หรือใช้จารชนสืบข่าว</p>}
        {here.length > 0 && <><h3>ทัพในเมือง</h3>{here.map((a) => <button key={a.id} className="row" disabled={a.owner !== v.me} onClick={() => pickArmies([a.id])}><span><i className="dot" style={{ background: isPlayer(v, a.owner) ? KINGDOMS[v.players[a.owner].kingdom].color : '#77705f' }} />{nameOf(v, a.owner)}</span><b>{a.approx ? { small: 'ทัพเล็ก', medium: 'ทัพกลาง', large: 'ทัพใหญ่' }[a.approx] : `${unitCount(a)} กอง`}</b></button>)}</>}
        {!mine && !sea && !p.owner && <FreeCity id={id} />}
        {!mine && p.owner && <Foreign id={id} />}
        {mine && id !== me.capital && <Act why={me.stock.coin < 1000 ? 'ใช้เงิน 1,000' : p.build ? th.err.busy : undefined} onClick={() => void send({ type: 'moveCapital', provinceId: id })}>ย้ายวังมาที่นี่</Act>}
        {mine && id === me.capital && !p.buildings.palace && <Act why={me.stock.coin < 1000 ? 'เมืองหลวงยังไม่มีวัง ใช้เงิน 1,000' : p.build ? th.err.busy : undefined} onClick={() => void send({ type: 'moveCapital', provinceId: id })}>สร้างวังใหม่</Act>}
      </>}
      {mine && tab === 'build' && <Build id={id} now={now} />}
      {mine && tab === 'recruit' && <Recruit id={id} now={now} />}
    </Panel>
  );
}
function Morale({ id }: { id: string }) {
  const v = useView(), p = v.provinces[id], mine = p.owner === v.me, t = mine ? moraleTarget(v, map, id) : undefined, risk = mine ? rebellionChance(v, v.me, p.morale) : 0;
  return <details className="morale"><summary><span>ขวัญเมือง</span><Bar v={p.morale} tone={p.morale < 30 ? 'red' : p.morale < 55 ? 'gold' : 'jade'} /><b>{Math.round(p.morale)}{t && Math.round(t.target) !== Math.round(p.morale) && <small> ไปสู่ {Math.round(t.target)}</small>}</b></summary>
    {t && <ul>{t.lines.map((l) => <li key={l.key}><span>{th.morale[l.key] ?? l.key}</span><b className={l.value < 0 ? 'neg' : 'pos'}>{signed(l.value)}</b></li>)}</ul>}{risk > 0 && <p className="warn">เสี่ยงเกิดกบฏ {Math.round(risk * 100)}% ต่อวัน ส่งทัพมาประจำหรือสร้างวัด</p>}</details>;
}
function Output({ id }: { id: string }) {
  const v = useView(), o = provinceOutput(v, map, v.provinces[id]);
  return <><h3>ผลผลิตต่อวัน</h3><ul className="chips">{RESOURCE_KEYS.filter((k) => o[k] > 0.01).map((k) => <li key={k}><Res k={k} size={18} />{th.resource[k]} <b>{k === 'elephant' ? o[k].toFixed(2) : num(o[k])}</b></li>)}<li><Res k="manpower" size={18} />ประชากร <b>{num(v.provinces[id].pop)}</b></li></ul></>;
}
function FreeCity({ id }: { id: string }) {
  const v = useView(), { send, open } = useGame.getState(), p = v.provinces[id], force = overawes(v, map, v.me, id), coin = v.players[v.me].stock.coin;
  if (p.vassalOf === v.me) return <p className="muted">ส่งบรรณาการให้คุณ 15% ของผลผลิต</p>;
  if (p.vassalOf) return <button onClick={() => open('diplomacy')}>ดูความสัมพันธ์กับ{nameOf(v, p.vassalOf)}</button>;
  return <><h3>เมืองอิสระ</h3><p className="muted">ส่งทัพไปยึดได้เลย หรือชวนเป็นประเทศราชเพื่อรับบรรณาการโดยไม่ต้องรบ</p><div className="acts">
    <Act why={force ? undefined : 'ต้องมีทัพใกล้เมืองมากกว่า 3 เท่า'} onClick={() => void send({ type: 'vassalizeCity', provinceId: id, gift: 0 })}>ใช้กำลังข่ม</Act>
    <Act why={coin < B.diplomacy.freeCityGift ? `ใช้เงิน ${B.diplomacy.freeCityGift}` : undefined} onClick={() => void send({ type: 'vassalizeCity', provinceId: id, gift: B.diplomacy.freeCityGift })}>ส่งเงินกำนัล {B.diplomacy.freeCityGift}</Act></div></>;
}
function Foreign({ id }: { id: string }) {
  const v = useView(), open = useGame.getState().open, o = v.provinces[id].owner!;
  return <><h3>ความสัมพันธ์</h3><p>{nameOf(v, o)}: <b>{th.relation[getRelation(v, v.me, o).status]}</b></p><button onClick={() => open('diplomacy')}>เปิดหน้าการทูต</button></>;
}
function Build({ id, now }: { id: string; now: number }) {
  const v = useView(), send = useGame.getState().send, p = v.provinces[id], me = v.players[v.me];
  const keys = (Object.keys(BUILDINGS) as BuildingKey[]).filter((k) => k !== 'palace' && ((p.buildings[k] ?? 0) > 0 || !siteBlock(map, id, k)));
  return <>
    {p.build && <><Progress label={p.build.key === 'palace' ? 'สร้างวัง' : `${th.building[p.build.key]} ระดับ ${p.build.targetLevel}`} from={p.build.finishAt - (p.build.key === 'palace' ? B.build.movePalaceHours : buildHours(v, v.me, p.build.key, p.build.targetLevel)) * 60} to={p.build.finishAt} now={now} /><button onClick={() => void send({ type: 'cancelBuild', provinceId: id })}>ยกเลิก คืนของครึ่งหนึ่ง</button></>}
    {(Object.keys(th.buildingGroup) as BuildingGroup[]).map((g) => ({ g, list: keys.filter((k) => BUILDINGS[k].group === g) })).filter((x) => x.list.length).map(({ g, list }) => <section key={g} aria-label={th.buildingGroup[g]}><h3>{th.buildingGroup[g]}</h3><ul className="cards">{list.map((k) => {
      const lvl = p.buildings[k] ?? 0, max = lvl >= BUILDINGS[k].maxLevel, off = p.disabled?.includes(k), c = canBuild(v, map, v.me, id, k);
      return <li key={k}><div className="cardhead"><b>{th.building[k]}</b><span className="pips" aria-label={`ระดับ ${lvl} จาก ${BUILDINGS[k].maxLevel}`}>{Array.from({ length: BUILDINGS[k].maxLevel }, (_, i) => <i key={i} className={i < lvl ? (off ? 'off' : 'on') : ''} />)}</span></div>
        <p>{th.buildingDesc[k]}</p>
        {lvl > 0 && level(v, p, k) === 0 && !off && <p className="warn">หยุดทำงานเพราะขาดเงินค่าบำรุง</p>}
        {!max && <div className="line"><Price cost={buildCost(k, lvl + 1)} have={me.stock} /><span className="muted">{dur(buildHours(v, v.me, k, lvl + 1) * 60)}</span></div>}
        <div className="acts">{!max && <Act guide={`build-${k}`} kind="main" why={why(c)} onClick={() => void send({ type: 'build', provinceId: id, building: k })}>{lvl ? `ยกเป็นระดับ ${lvl + 1}` : 'สร้าง'}</Act>}
          {lvl > 0 && Object.keys(BUILDINGS[k].upkeep).length > 0 && <button onClick={() => void send({ type: 'toggleBuilding', provinceId: id, building: k })}>{off ? 'เปิดใช้งาน' : 'พักใช้งาน'}</button>}</div></li>;
    })}</ul></section>)}</>;
}
function Recruit({ id, now }: { id: string; now: number }) {
  const v = useView(), send = useGame.getState().send, p = v.provinces[id], me = v.players[v.me], [n, setN] = useState<Partial<Record<UnitKey, number>>>({}), inc = computeDailyIncome(v, map, v.me);
  const list = (Object.keys(UNITS) as UnitKey[]).map((k) => ({ k, count: k === 'general' ? 1 : n[k] ?? 1, c: canRecruit(v, map, v.me, id, k, k === 'general' ? 1 : n[k] ?? 1) }));
  const locked = (x: (typeof list)[number]) => !x.c.ok && (x.c.error.startsWith(th.err.needBuilding) || x.c.error.startsWith(th.err.needResearch) || x.c.error === th.err.needPort);
  return <>
    {p.recruits.map((r) => <Progress key={r.id} label={`${th.unit[r.key]} ${r.count} กอง`} from={r.finishAt - recruitHours(v, id, r.key) * 60} to={r.finishAt} now={now} />)}
    {inc.net.rice < 0 && <p className="warn">ข้าวติดลบ {num(-inc.net.rice)} ต่อวัน สร้างทำนบก่อนเกณฑ์เพิ่ม</p>}
    <ul className="cards">{list.filter((x) => !locked(x)).map(({ k, count, c }) => <li key={k}><div className="cardhead"><b>{th.unit[k]}</b><span className="muted">{UNITS[k].hp > 0 && `โจมตี ${UNITS[k].atk} ป้องกัน ${UNITS[k].def} HP ${UNITS[k].hp} เร็ว ${UNITS[k].speedKmh}`}</span></div>
      <p>{th.unitDesc[k]}</p><div className="line"><Price cost={unitCost(v, v.me, k)} have={me.stock} times={count} /><span className="muted">{dur(recruitHours(v, id, k) * 60)}</span></div>
      <div className="line"><span className="muted">ค่าเลี้ยงต่อวัน</span><Price cost={UNITS[k].upkeep} times={count} /></div>
      {k === 'general' && <Bench />}<div className="acts">{k !== 'general' && <Num label={`จำนวน${th.unit[k]}`} value={count} min={1} max={20} onChange={(q) => setN({ ...n, [k]: Math.round(q) })} />}<Act guide={`recruit-${k}`} kind="main" why={why(c)} onClick={() => void send({ type: 'recruit', provinceId: id, unit: k, count })}>เกณฑ์</Act></div></li>)}</ul>
    <h3>ยังเกณฑ์ไม่ได้</h3><ul className="plain">{list.filter(locked).map(({ k, c }) => <li key={k}><span>{th.unit[k]}</span><small>{why(c)}</small></li>)}</ul></>;
}
