import { useEffect, useRef, useState } from 'react';
import {
  B, KINGDOMS, MISSIONS, PORTS, RESEARCH, RESOURCE_KEYS, averagePrice, canResearch, cargoCap, fill, getRelation, hasFeature, hasPort, lastDay, paced, pointsToWin, missionChance, nameOf, provincesOf, quoteAtPort, quoteForeign, ranking,
  researchCost, researchHours, spyCost, spyTravelMinutes, th, toGameDay, warsOf, sameCoalition, sideNames, type BattleSide, type Cost, type MissionKind, type PlayerId, type PortId, type ProposalKind, type ResearchBranch, type ResearchKey, type ResourceKey, type UnitKey,
} from 'shared';
import { Res } from '../icons.tsx';
import { BRAIN_MODELS, BRAIN_PROBLEM, type BrainModel } from '../net/brain-config.ts';
import { Feats } from '../Story.tsx';
import { map, notifyText, useGame, type NewsTab } from '../store.ts';
import { Act, Num, Panel, Price, Progress, Tabs, dur, num, useNow, useView, why } from '../ui.tsx';

const close = () => useGame.getState().open(undefined);
const Dot = ({ id }: { id: PlayerId }) => { const v = useView(); return <i className="dot" style={{ background: KINGDOMS[v.players[id].kingdom].color }} />; };

export function ResearchPanel() {
  const v = useView(), now = useNow(), me = v.players[v.me], send = useGame.getState().send;
  return <Panel wide title="ตำรา" sub="เรียนได้ทีละเล่ม วัดช่วยให้เรียนเร็วขึ้น" onClose={close}>
    {me.researching && <Progress label={th.research[me.researching.key]} from={me.researching.finishAt - researchHours(v, v.me, me.researching.key) * 60} to={me.researching.finishAt} now={now} />}
    <div className="tree">{(['war', 'naval', 'economy', 'governance'] as ResearchBranch[]).map((b) => <div key={b}><h3>{th.branch[b]}</h3><ol>{(Object.keys(RESEARCH) as ResearchKey[]).filter((k) => RESEARCH[k].branch === b).map((k) => {
      const done = me.research.includes(k), doing = me.researching?.key === k, c = canResearch(v, v.me, k);
      return <li key={k} className={done ? 'done' : ''}><b>{th.research[k]}</b><p>{th.researchDesc[k]}</p>{done ? <span className="tag ok">เรียนแล้ว</span> : doing ? <span className="tag">กำลังเรียน</span> : <><div className="line"><Price cost={{ coin: researchCost(k) }} have={me.stock} /><span className="muted">{dur(researchHours(v, v.me, k) * 60)}</span></div><Act guide={`learn-${k}`} kind="main" why={why(c)} onClick={() => void send({ type: 'research', key: k })}>เรียน</Act></>}</li>;
    })}</ol></div>)}</div></Panel>;
}

export function DiplomacyPanel() {
  const v = useView(), [sel, setSel] = useState<PlayerId>(), send = useGame.getState().send, me = v.players[v.me], inbox = Object.values(v.proposals).filter((p) => p.to === v.me);
  const others = ranking(v).filter((r) => r.player !== v.me);
  return <Panel wide title="การทูต" sub={me.coalition ? v.coalitions[me.coalition]?.name : `กำลังรบ ${warsOf(v, v.me).length} ศึก`} onClose={close}>
    {inbox.map((p) => <div key={p.id} className="offer"><div><b>{nameOf(v, p.from)}</b> {th.proposal[p.kind]}{p.terms.provinceId && ` ${map.byId[p.terms.provinceId].name}`}<small>หมดเวลาใน {dur(p.expiresAt - v.time)}</small></div><div className="acts"><button className="main" onClick={() => void send({ type: 'respondProposal', id: p.id, accept: true })}>ตอบรับ</button><button onClick={() => void send({ type: 'respondProposal', id: p.id, accept: false })}>ปฏิเสธ</button></div></div>)}
    {others.map((r) => { const o = v.players[r.player], rel = getRelation(v, v.me, o.id), open = sel === o.id; return <div key={o.id} className={`realm ${open ? 'open' : ''}`}>
      <button className="row" onClick={() => setSel(open ? undefined : o.id)} aria-expanded={open} disabled={o.eliminatedAt !== undefined}><span><Dot id={o.id} />{nameOf(v, o.id)}{o.control !== 'ai' && <small> {o.name}</small>}</span><span className={`rel ${rel.status}`}>{o.eliminatedAt !== undefined ? 'สิ้นอำนาจ' : sameCoalition(v, v.me, o.id) ? 'สหพันธมิตร' : rel.status === 'vassal' ? (rel.suzerain === v.me ? 'ประเทศราชของเรา' : 'เจ้าประเทศราช') : th.relation[rel.status]}</span><b>{r.points}</b></button>
      {open && <Talk id={o.id} />}</div>; })}
    {me.coalition && <button onClick={() => void send({ type: 'leaveCoalition' })}>ออกจากสหพันธมิตร</button>}
  </Panel>;
}
function Talk({ id }: { id: PlayerId }) {
  const v = useView(), send = useGame.getState().send, rel = getRelation(v, v.me, id), st = rel.status, me = v.players[v.me], [gift, setGift] = useState(100), [rate, setRate] = useState(15), [war, setWar] = useState(false), [cede, setCede] = useState('');
  const sent = (k: ProposalKind) => Object.values(v.proposals).some((p) => p.from === v.me && p.to === id && p.kind === k);
  const P = ({ k, terms, children }: { k: ProposalKind; terms?: { tributeRate?: number; provinceId?: string }; children?: string }) => <Act why={sent(k) ? 'รอคำตอบ' : undefined} onClick={() => void send({ type: 'propose', to: id, kind: k, terms })}>{children ?? th.proposal[k]}</Act>;
  const trust = ['passage', 'sharedIntel', 'truce'].includes(st) || (st === 'vassal' && rel.suzerain === v.me), free = hasFeature(me, 'tributeRate');
  return <div className="talk">
    <div className="acts">
      {st === 'war' ? <><P k="truce" /><P k="peace" /></> : st === 'truce' ? <P k="peace" /> : <>
        {['peace', 'embargo'].includes(st) && <P k="passage" />}{['peace', 'passage', 'embargo'].includes(st) && <P k="sharedIntel" />}{!me.coalition || v.coalitions[me.coalition].members.length < B.diplomacy.coalitionMax ? !v.players[id].coalition && <P k="coalition" /> : null}
        {st === 'peace' && <button onClick={() => void send({ type: 'setRelation', to: id, relation: 'embargo' })}>ห้ามค้า</button>}
        {['embargo', 'passage', 'sharedIntel'].includes(st) && <button onClick={() => void send({ type: 'setRelation', to: id, relation: 'peace' })}>กลับเป็นปกติ</button>}</>}
      {st !== 'vassal' && <><P k="demandVassal" terms={{ tributeRate: rate / 100 }} /><P k="becomeVassal" /></>}
    </div>
    {free && st !== 'vassal' && <div className="line"><span>บรรณาการที่เรียก (%)</span><Num label="บรรณาการ" value={rate} min={10} max={25} onChange={setRate} /></div>}
    <div className="line"><span>ของกำนัล (เงิน)</span><Num label="เงินกำนัล" value={gift} min={10} step={50} max={Math.max(10, Math.floor(me.stock.coin))} onChange={(n) => setGift(Math.round(n))} /><Act why={me.stock.coin < gift ? th.err.cost : undefined} onClick={() => void send({ type: 'propose', to: id, kind: 'gift', terms: { resources: { coin: gift } } })}>ส่ง</Act></div>
    <div className="line"><select value={cede} onChange={(e) => setCede(e.target.value)} aria-label="เมืองที่จะยกให้"><option value="">ยกเมืองให้…</option>{provincesOf(v, v.me).filter((p) => p.id !== me.capital).map((p) => <option key={p.id} value={p.id}>{map.byId[p.id].name}</option>)}</select>{cede && <P k="cedeProvince" terms={{ provinceId: cede }}>เสนอยกให้</P>}</div>
    {st !== 'war' && (war ? <div><p className="warn">{trust ? 'เป็นการเสียสัตย์ ขวัญทุกเมืองของคุณ −5 นาน 3 วัน' : st === 'vassal' ? 'ประกาศแข็งเมือง ขวัญ +10 นาน 5 วัน และเข้าสู่สงคราม' : 'เข้าสู่สงครามทันที การค้าระหว่างกันหยุด'}</p><button className="danger" onClick={() => { void send({ type: 'setRelation', to: id, relation: 'war' }); setWar(false); }}>ยืนยันประกาศสงคราม</button></div> : <button className="danger" onClick={() => setWar(true)}>{st === 'vassal' && rel.suzerain === id ? 'ประกาศแข็งเมือง' : 'ประกาศสงคราม'}</button>)}
  </div>;
}

export function TradePanel() {
  const [tab, setTab] = useState<'market' | 'port' | 'voyage'>('market');
  return <Panel wide title="การค้า" onClose={close}><Tabs value={tab} onChange={setTab} items={[['market', 'ตลาดกลาง'], ['port', 'พ่อค้าที่ท่าเรือ'], ['voyage', 'ส่งเรือสำเภา']]} />{tab === 'market' ? <Market /> : tab === 'port' ? <Port /> : <VoyageForm />}</Panel>;
}
function Market() {
  const v = useView(), send = useGame.getState().send, me = v.players[v.me], [r, setR] = useState<ResourceKey>('rice'), [side, setSide] = useState<'buy' | 'sell'>('buy'), [qty, setQty] = useState(50), [price, setPrice] = useState(1.5);
  const all = Object.values(v.market).filter((o) => o.resource === r), sells = all.filter((o) => o.side === 'sell').sort((a, b) => a.pricePerUnit - b.pricePerUnit), buys = all.filter((o) => o.side === 'buy').sort((a, b) => b.pricePerUnit - a.pricePerUnit), avg = averagePrice(v, r), tr = v.trades.filter((t) => t.resource === r && t.at > v.time - 1440);
  const hi = Math.max(1, ...tr.map((t) => t.price)), pts = tr.map((t) => `${((t.at - v.time + 1440) / 1440) * 300},${46 - (t.price / hi) * 40}`).join(' ');
  return <><div className="pick">{RESOURCE_KEYS.filter((k) => k !== 'coin').map((k) => <button key={k} aria-pressed={k === r} onClick={() => setR(k)}><Res k={k} size={18} />{th.resource[k]}</button>)}</div>
    <p className="muted">{avg ? `ราคาเฉลี่ย 24 ชม. ${avg.toFixed(2)} เงินต่อหน่วย` : 'ยังไม่มีการซื้อขายใน 24 ชม.'}</p>
    {tr.length > 1 && <svg className="spark" viewBox="0 0 300 50" role="img" aria-label="ราคา 24 ชม."><polyline points={pts} fill="none" stroke="#e2b04a" strokeWidth="2" /></svg>}
    <div className="book"><div><h3>มีคนขาย</h3>{sells.slice(0, 6).map((o) => <Order key={o.id} id={o.id} />)}{!sells.length && <p className="muted">ไม่มี</p>}</div><div><h3>มีคนรับซื้อ</h3>{buys.slice(0, 6).map((o) => <Order key={o.id} id={o.id} />)}{!buys.length && <p className="muted">ไม่มี</p>}</div></div>
    <h3>ตั้งราคาเอง</h3><div className="seg"><button aria-pressed={side === 'buy'} onClick={() => setSide('buy')}>ซื้อ</button><button aria-pressed={side === 'sell'} onClick={() => setSide('sell')}>ขาย</button></div>
    <div className="line"><span>จำนวน</span><Num label="จำนวน" value={qty} min={1} step={10} onChange={(n) => setQty(Math.round(n))} /></div><div className="line"><span>ราคาต่อหน่วย</span><Num label="ราคา" value={price} min={0.1} step={0.1} max={1000} onChange={(n) => setPrice(+n.toFixed(2))} /></div>
    <Act kind="main" why={side === 'buy' ? (me.stock.coin < qty * price ? th.err.cost : undefined) : me.stock[r] < qty ? th.err.cost : undefined} onClick={() => void send({ type: 'placeOrder', side, resource: r, qty, price })}>{side === 'buy' ? 'ตั้งซื้อ' : 'ตั้งขาย'} รวม {num(qty * price)} เงิน{side === 'sell' ? ' (หักค่าธรรมเนียม 5%)' : ''}</Act></>;
}
function Order({ id }: { id: string }) {
  const v = useView(), send = useGame.getState().send, o = v.market[id], mine = o.player === v.me, war = !mine && ['war', 'embargo'].includes(getRelation(v, v.me, o.player).status);
  return <div className="line order"><span><Dot id={o.player} />{num(o.qty)} × {o.pricePerUnit}</span>{mine ? <button onClick={() => void send({ type: 'cancelOrder', id })}>ถอน</button> : <button disabled={war} title={war ? th.err.noTrade : undefined} onClick={() => void send({ type: 'placeOrder', side: o.side === 'sell' ? 'buy' : 'sell', resource: o.resource, qty: Math.max(1, Math.min(o.qty, Math.floor(o.side === 'sell' ? v.players[v.me].stock.coin / o.pricePerUnit : v.players[v.me].stock[o.resource]))), price: o.pricePerUnit })}>{o.side === 'sell' ? 'ซื้อ' : 'ขายให้'}</button>}</div>;
}
function Port() {
  const v = useView(), send = useGame.getState().send, me = v.players[v.me], port = provincesOf(v, v.me).find((p) => hasPort(v, map, p.id)), [qty, setQty] = useState(50);
  if (!port) return <p className="tip">สร้างตลาด / ท่าค้าในเมืองที่ติดทะเล แล้วพ่อค้าต่างชาติจะแวะมารับซื้อของป่าและขายดินปืน</p>;
  const row = (r: ResourceKey, s: 1 | -1) => { const q = quoteAtPort(v, v.me, r, qty * s); return q && <div className="line" key={r + s}><span><Res k={r} size={18} />{th.resource[r]} <small>มี {num(me.stock[r])}</small></span><span>{q.price.toFixed(2)}</span><Act why={(s > 0 ? me.stock.coin < qty * q.price : me.stock[r] < qty) ? 'ไม่พอ' : undefined} onClick={() => void send({ type: 'portTrade', provinceId: port.id, resource: r, qty: qty * s })}>{s > 0 ? 'ซื้อ' : 'ขาย'} {num(qty * q.price)} เงิน</Act></div>; };
  return <><p className="muted">พ่อค้าแวะที่{map.byId[port.id].name} สะดวกแต่ราคาแย่กว่าส่งเรือสำเภาไปเอง ยิ่งขายมากราคายิ่งตก</p><div className="line"><span>จำนวนต่อครั้ง</span><Num label="จำนวน" value={qty} min={1} max={B.trade.visitMax} step={10} onChange={(n) => setQty(Math.round(n))} /></div><h3>ขายให้พ่อค้า</h3>{row('forestGoods', -1)}{row('rice', -1)}<h3>ซื้อจากพ่อค้า</h3>{row('gunpowder', 1)}{row('iron', 1)}{row('rice', 1)}</>;
}
function VoyageForm() {
  const v = useView(), send = useGame.getState().send, me = v.players[v.me], ships = Object.values(v.armies).filter((a) => a.owner === v.me && cargoCap(a) > 0), ready = ships.filter((a) => !a.leg && !a.voyage && v.provinces[a.at].owner === v.me && hasPort(v, map, a.at));
  const [ship, setShip] = useState(''), [port, setPort] = useState<PortId>('china'), [cargo, setCargo] = useState<Cost>({}), [buy, setBuy] = useState<Cost>({});
  const a = ready.find((x) => x.id === ship) ?? ready[0];
  if (!a) return <p className="tip">{ships.some((s) => s.voyage) ? 'เรือสำเภากำลังเดินทาง ดูตำแหน่งได้บนแผนที่' : 'ต้องมีเรือสำเภาจอดในเมืองท่าค้า ปลดล็อกด้วยตำราสำเภาเดินทะเล (วันที่ 20) แล้วต่อที่อู่เรือระดับ 3'}</p>;
  const cap = cargoCap(a), row = (k: ResourceKey, o: Cost, set: (c: Cost) => void, s: 1 | -1) => <div className="line" key={k}><span><Res k={k} size={18} />{th.resource[k]}</span><span>{quoteForeign(v, v.me, port, k, s * Math.max(1, o[k] ?? 1))?.toFixed(2)}</span><Num label={th.resource[k]} value={o[k] ?? 0} step={50} max={s < 0 ? Math.min(cap, Math.floor(me.stock[k])) : cap} onChange={(n) => set({ ...o, [k]: Math.round(n) })} /></div>;
  return <>{ready.length > 1 && <select value={a.id} onChange={(e) => setShip(e.target.value)} aria-label="เรือ">{ready.map((x) => <option key={x.id} value={x.id}>{map.byId[x.at].name} จุ {cargoCap(x)}</option>)}</select>}<div className="seg">{map.def.foreignPorts.map((f) => <button key={f.id} aria-pressed={port === f.id} onClick={() => { setPort(f.id); setCargo({}); setBuy({}); }}>{f.name}</button>)}</div>
    <p className="muted">ระวางบรรทุก {cap} หน่วยต่อเที่ยว ศัตรูดักปล้นกลางทะเลได้</p><h3>ขนไปขาย</h3>{(Object.keys(PORTS[port].buys) as ResourceKey[]).map((k) => row(k, cargo, setCargo, -1))}<h3>ซื้อกลับ</h3>{(Object.keys(PORTS[port].sells) as ResourceKey[]).map((k) => row(k, buy, setBuy, 1))}
    <button className="main" onClick={() => void send({ type: 'sendVoyage', armyId: a.id, portId: port, cargo, buy })}>ออกเรือ</button></>;
}

export function SpiesPanel() {
  const v = useView(), now = useNow(), { send, look } = useGame.getState(), me = v.players[v.me], cost = spyCost(v, v.me), spies = Object.values(v.spies), [dest, setDest] = useState<Record<string, string>>({});
  const targets = map.def.provinces.filter((p) => p.terrain !== 'sea').sort((a, b) => a.name.localeCompare(b.name, 'th'));
  return <Panel wide title="จารชน" sub={`ค่าจ้างคนละ ${B.spy.wage} เงินต่อวัน`} onClose={close}><Act kind="main" why={me.stock.coin < cost ? `ใช้เงิน ${cost}` : undefined} onClick={() => void send({ type: 'hireSpy' })}>จ้างจารชน {cost} เงิน</Act>
    {!spies.length && <p className="tip">จ้างแล้วส่งไปเมืองเป้าหมาย จากนั้นเลือกภารกิจ</p>}
    <ul className="cards">{spies.map((s) => { const own = v.provinces[s.location].owner === v.me, d = dest[s.id] ?? ''; return <li key={s.id}><div className="cardhead"><button className="link" onClick={() => look(s.location)}>{map.byId[s.location].name}</button><span className="muted">ฝีมือ {s.skill}/{B.spy.maxSkill}</span></div>
      {s.travel ? <p>เดินทางไป{map.byId[s.travel.to].name} อีก {dur(s.travel.arriveAt - now)}</p> : s.mission && s.mission.kind !== 'counterIntel' ? <p>{th.mission[s.mission.kind]} อีก {dur(s.mission.endsAt - now)}</p> : <>
        {s.mission && <p>กำลังต่อต้านจารชนในเมืองนี้</p>}
        <div className="acts">{(Object.keys(MISSIONS) as MissionKind[]).filter((k) => (k === 'counterIntel') === own && (own || k === 'scout' || !!v.provinces[s.location].owner)).map((k) => <button key={k} title={th.missionDesc[k]} onClick={() => void send({ type: 'startMission', spyId: s.id, kind: k })}>{s.mission ? 'เลิกเฝ้า' : th.mission[k]}{k !== 'counterIntel' && ` ${Math.round(missionChance(v, s.id, k) * 100)}%`}</button>)}</div>
        {!s.mission && <div className="line"><select value={d} onChange={(e) => setDest({ ...dest, [s.id]: e.target.value })} aria-label="เมืองปลายทาง"><option value="">ส่งไปเมือง…</option>{targets.filter((p) => p.id !== s.location).map((p) => <option key={p.id} value={p.id}>{p.name} ({nameOf(v, v.provinces[p.id].owner)})</option>)}</select>{d && <button onClick={() => void send({ type: 'moveSpy', spyId: s.id, to: d })}>ส่ง {dur(spyTravelMinutes(map, s.location, d))}</button>}</div>}</>}</li>; })}</ul></Panel>;
}

export function NewsPanel() {
  const v = useView(), tab = useGame((s) => s.newsTab), setTab = (newsTab: NewsTab) => useGame.getState().set({ newsTab }), look = useGame.getState().look, mine = [...v.notifications].reverse();
  return <Panel wide title="ใบบอกข่าว" onClose={close}><Tabs value={tab} onChange={setTab} items={[['news', 'ข่าวรายวัน'], ['alerts', 'แจ้งเตือน'], ['battles', 'รายงานการรบ'], ['chat', 'จดหมายทูต']]} />
    {tab === 'news' && ([...v.news].reverse().map((n) => <article key={n.day} className="issue"><h3>วันที่ {n.day} {th.months[(n.day - 1) % 12]}</h3>{n.items.length ? <ul>{n.items.map((i, k) => <li key={k}>{fill(th.news[i.kind] ?? '', i.params)}</li>)}</ul> : <p className="muted">บ้านเมืองสงบ</p>}</article>))}
    {tab === 'news' && !v.news.length && <p className="tip">ใบบอกข่าวฉบับแรกออกเมื่อขึ้นวันใหม่</p>}
    {tab === 'alerts' && (mine.length ? mine.map((n) => <button key={n.id} className={`row ${n.priority}`} disabled={!n.provinceId} onClick={() => n.provinceId && look(n.provinceId)}><span>{notifyText(n)}</span><small>วันที่ {toGameDay(n.createdAt)}</small></button>) : <p className="tip">ยังไม่มีการแจ้งเตือน</p>)}
    {tab === 'battles' && ([...v.reports].reverse().map((r) => <article key={r.id} className="issue"><h3><button className="link" onClick={() => look(r.provinceId)}>ศึก{map.byId[r.provinceId].name}</button> {r.naval && <span className="tag wet">ทางน้ำ</span>} <small>วันที่ {toGameDay(r.at)} รบ {r.rounds} ชม.</small></h3><div className="book"><Side s={r.att} role="ฝ่ายบุก" won={r.winner === 'att'} /><Side s={r.def} role="ฝ่ายรับ" won={r.winner === 'def'} /></div></article>))}
    {tab === 'battles' && !v.reports.length && <p className="tip">ยังไม่มีศึก</p>}
    {tab === 'chat' && <Chat />}</Panel>;
}
function Side({ s, role, won }: { s: BattleSide; role: string; won: boolean }) {
  const v = useView();
  return <div><b>{role} {sideNames(v, s)}</b> {won && <span className="tag ok">ชนะ</span>}<ul className="plain">{(Object.keys(s.start) as UnitKey[]).map((k) => <li key={k}><span>{th.unit[k]} {s.start[k]}</span><small className="neg">เสีย {s.losses[k] ?? 0}</small></li>)}</ul></div>;
}
function Chat() {
  const v = useView(), { send, set } = useGame.getState(), solo = useGame((s) => s.host?.kind === 'solo'), brain = useGame((s) => s.brain), status = useGame((s) => s.brainStatus), letters = useGame((s) => s.letters);
  const [to, setTo] = useState(useGame.getState().letterFrom ?? 'all'), [text, setText] = useState(''), me = v.players[v.me], list = useRef<HTMLUListElement>(null), writing = status?.writing ?? [];
  useEffect(() => { if (letters) set({ letters: 0 }); }, [letters, set]);
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [v.chat.length, writing.length]);
  return <><ul className="plain chat" ref={list}>{v.chat.map((c) => <li key={c.id} className={c.from === v.me ? 'mine' : ''}><span><Dot id={c.from} /><b>{nameOf(v, c.from)}</b><small> {c.to === 'all' ? 'ถึงทุกเมือง' : c.to === 'coalition' ? 'ถึงสหพันธ์' : `ถึง${nameOf(v, c.to)}`} วันที่ {toGameDay(c.at)}</small><q>{c.text}</q></span></li>)}</ul>
    {!v.chat.length && <p className="tip">ยังไม่มีจดหมาย</p>}
    {writing.length > 0 && <p className="tip" role="status">{writing.map((id) => nameOf(v, id)).join(' และ ')}กำลังร่างสาส์นตอบ…</p>}
    {solo && !brain && <p className="tip">กษัตริย์ AI จะตอบจดหมายเมื่อใส่คีย์ในหน้าตั้งค่า <button onClick={() => useGame.getState().open('settings')}>ไปตั้งค่า</button></p>}
    {solo && brain && status?.problem && <p className="warn">{BRAIN_PROBLEM[status.problem]}</p>}
    <form className="line" onSubmit={async (e) => { e.preventDefault(); if (text.trim() && (await send({ type: 'chat', to, text }))) setText(''); }}><select value={to} onChange={(e) => setTo(e.target.value)} aria-label="ผู้รับ"><option value="all">ทุกคน</option>{me.coalition && <option value="coalition">สหพันธ์</option>}{Object.keys(v.players).filter((p) => p !== v.me).map((p) => <option key={p} value={p}>{nameOf(v, p)}</option>)}</select><input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} aria-label="ข้อความ" /><button>ส่ง</button></form></>;
}

export function RankPanel() {
  const tab = useGame((s) => s.rankTab), pace = useView().pace, now = useNow(), day = toGameDay(now), need = pointsToWin(map, day, pace), next = pointsToWin(map, day + 1, pace);
  return <Panel title="อันดับอำนาจ" sub={`ชนะเมื่อถึง ${need} คะแนน หรือนำอยู่เมื่อจบวันที่ ${lastDay(pace)}`} onClose={close}><Tabs value={tab} onChange={(rankTab) => useGame.getState().set({ rankTab })} items={[['rank', 'อันดับ'], ['feats', 'ภารกิจและเหรียญ']]} />{tab === 'feats' ? <Feats /> : <><p className="tip">{next < need ? `ยิ่งนานยิ่งชนะง่ายขึ้น พรุ่งนี้ใช้ ${next} คะแนน` : day < paced(B.victory.easeFrom, pace) ? `หลังวันที่ ${paced(B.victory.easeFrom, pace)} คะแนนที่ต้องใช้จะลดลงทุกวัน` : 'คะแนนที่ต้องใช้ลดถึงขั้นต่ำแล้ว'}</p><Ranking need={need} /></>}</Panel>;
}
export function Ranking({ need }: { need: number }) {
  const v = useView();
  return <ol className="ranks">{ranking(v).map((r) => <li key={r.player} className={r.player === v.me ? 'me' : ''}><span><Dot id={r.player} />{nameOf(v, r.player)}</span><small>{r.provinces} เมือง</small><b>{r.points}</b><i className="meter"><i style={{ width: `${Math.min(100, (r.points / need) * 100)}%`, background: KINGDOMS[v.players[r.player].kingdom].color }} /></i></li>)}</ol>;
}
export function SettingsPanel() {
  const { audio, setAudio, motion, trails, host, setMotion, setTrails, leave } = useGame();
  return <Panel title="ตั้งค่า" onClose={close}><label className="line"><span>เสียงทั้งหมด</span><input type="checkbox" checked={audio.on} onChange={(e) => setAudio({ on: e.target.checked })} /></label>
    {([['music', 'ดนตรี'], ['fx', 'เสียงเหตุการณ์'], ['amb', 'เสียงธรรมชาติ']] as const).map(([k, l]) => <label key={k} className="line volume"><span>{l}</span><input type="range" min={0} max={100} step={5} disabled={!audio.on} value={Math.round(audio[k] * 100)} aria-valuetext={`${Math.round(audio[k] * 100)}%`} onChange={(e) => setAudio({ [k]: Number(e.target.value) / 100 })} /></label>)}
    <label className="line"><span>ภาพเคลื่อนไหว <small>ปิดเพื่อประหยัดแบต</small></span><input type="checkbox" checked={motion} onChange={(e) => setMotion(e.target.checked)} /></label>
    <label className="line"><span>รอยเท้าทัพ <small>สีตามอาณาจักร</small></span><input type="checkbox" checked={trails} onChange={(e) => setTrails(e.target.checked)} /></label>
    <GuideSettings />
    {host?.kind === 'solo' && <BrainSettings />}
    <h3>ควบคุมแผนที่</h3><ul className="plain"><li>แตะธงทัพแล้วแตะเมืองปลายทางเพื่อสั่งเดิน</li><li>เมาส์: คลิกขวาที่เมืองเพื่อสั่งเดินทันที</li><li>กด Shift แล้วลากเพื่อเลือกหลายทัพ</li><li>ล้อเมาส์หรือสองนิ้วเพื่อซูม</li></ul>
    <p className="muted">{th.disclaimer}</p><button onClick={leave}>{host?.kind === 'solo' ? 'บันทึกแล้วกลับหน้าแรก' : 'กลับหน้าแรก'}</button></Panel>;
}

function GuideSettings() {
  const guide = useGame((s) => s.guide), { setGuide, open, set } = useGame.getState();
  return <section className="guideset"><label className="line"><span>คำแนะนำจากที่ปรึกษา <small>บทสอนและคำเตือน</small></span><input type="checkbox" checked={!guide.off} onChange={(e) => setGuide({ off: !e.target.checked })} /></label>
    <div className="acts"><button onClick={() => open('guide')}>เปิดคู่มือ</button><button onClick={() => { setGuide({ done: [], seen: [], off: false }); set({ snooze: {} }); close(); }}>เริ่มบทสอนใหม่</button></div></section>;
}
/** ใส่คีย์ให้กษัตริย์ AI คิดและพูดเอง คีย์อยู่ในเบราว์เซอร์นี้เท่านั้น */
function BrainSettings() {
  const brain = useGame((s) => s.brain), status = useGame((s) => s.brainStatus), setBrain = useGame.getState().setBrain, [key, setKey] = useState(''), [model, setModel] = useState<BrainModel | ''>(brain?.model ?? ''), [cap, setCap] = useState(brain?.cap ?? 1);
  const save = () => { if (model && (key.trim() || brain)) { setBrain({ key: key.trim() || brain!.key, model, cap, spent: brain?.spent ?? 0 }); setKey(''); } };
  return <section className="brain"><h3>สมองของกษัตริย์ AI</h3>
    <p className="muted">ใส่คีย์ Claude API ของคุณ แล้วกษัตริย์ทุกเมืองจะวางแผนรุกรับ ทำสัญญา และตอบจดหมายตามนิสัยของตน ถ้าไม่ใส่ AI แบบเดิมเล่นตามปกติ</p>
    {brain && <p role="status">{status?.problem ? <span className="neg">{BRAIN_PROBLEM[status.problem]}</span> : <span className="pos">เปิดใช้ {BRAIN_MODELS[brain.model].name}</span>} ใช้ไปประมาณ ${brain.spent.toFixed(3)} จากงบ ${brain.cap}</p>}
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label className="field"><span>คีย์ API</span><input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder={brain ? 'บันทึกไว้แล้ว ใส่ใหม่เพื่อเปลี่ยน' : 'sk-ant-…'} /></label>
      <fieldset><legend>โมเดล</legend>{(Object.keys(BRAIN_MODELS) as BrainModel[]).map((k) => <label key={k}><input type="radio" name="brain-model" checked={model === k} onChange={() => setModel(k)} /><span>{BRAIN_MODELS[k].name} <small>{BRAIN_MODELS[k].hint}</small></span></label>)}</fieldset>
      <div className="line"><span>หยุดเมื่อใช้ครบ (ดอลลาร์)</span><Num label="งบ" value={cap} min={0.5} max={50} step={0.5} onChange={setCap} /></div>
      <div className="acts"><button className="main" disabled={!model || !(key.trim() || brain)}>{brain ? 'บันทึก' : 'เปิดใช้'}</button>{brain && <><button type="button" onClick={() => setBrain({ ...brain, spent: 0 })}>เริ่มนับงบใหม่</button><button type="button" className="danger" onClick={() => { setBrain(undefined); setModel(''); }}>ลบคีย์</button></>}</div>
    </form>
    <p className="muted">ค่าใช้จ่ายคิดกับบัญชีของคุณ คีย์และข้อมูลในเกมส่งตรงไปที่ Anthropic ไม่ผ่านเว็บนี้ คีย์เก็บในเบราว์เซอร์นี้ อย่าใส่บนเครื่องที่ใช้ร่วมกับคนอื่น</p>
  </section>;
}
