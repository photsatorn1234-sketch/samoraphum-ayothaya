import { useEffect, useRef, type CSSProperties } from 'react';
import { B, dailyLedger, lastDay, pointsToWin, provincesOf, ranking, stockCap, th, toGameDay, type BuildingKey, type Income, type LedgerLine, type ResourceKey, type UnitKey } from 'shared';
import { Nav, Res } from './icons.tsx';
import { FROM } from './resinfo.ts';
import { map } from './store.ts';
import { Bar, num, useNow, useView } from './ui.tsx';

export type PurseKey = ResourceKey | 'manpower' | 'points';
/** เลขเล็กต้องเห็นทศนิยม ไม่อย่างนั้นช้างวันละ 0.3 จะกลายเป็น 0 */
const amt = (n: number) => { const a = Math.abs(n); return a < 10 ? String(+a.toFixed(1)) : num(Math.round(a)); };
const name = (l: LedgerLine, gain: boolean, k: PurseKey) => l.kind === 'land' ? (k === 'coin' ? 'ภาษีจากเมือง' : k === 'manpower' ? 'ชาวเมือง' : 'ผลผลิตของเมือง') : l.kind === 'building' ? th.building[l.key as BuildingKey] : l.kind === 'unit' ? th.unit[l.key as UnitKey] : l.kind === 'care' ? 'ค่าดูแลสิ่งก่อสร้าง' : l.kind === 'spy' ? 'ค่าจ้างจารชน' : gain ? 'บรรณาการที่ได้รับ' : 'บรรณาการที่ต้องส่ง';
const count = (l: LedgerLine) => l.kind === 'land' ? `${l.n} เมือง` : l.kind === 'building' || l.kind === 'care' ? `${l.n} แห่ง` : l.kind === 'unit' ? `${num(l.n)} กอง` : l.kind === 'spy' ? `${l.n} คน` : '';
const SHOW = 5;
function Lines({ title, lines, gain, k, none }: { title: string; lines: LedgerLine[]; gain: boolean; k: PurseKey; none: string }) {
  const sum = lines.reduce((n, l) => n + l.amount, 0), rest = lines.slice(SHOW), sign = gain ? '+' : '−', tone = gain ? 'plus' : 'minus';
  return <div><h3>{title}{sum > 0 && <b className={tone}>{sign}{amt(sum)}</b>}</h3>{lines.length ? <ul className="plain">{lines.slice(0, SHOW).map((l) => <li key={l.kind + l.key}><span>{name(l, gain, k)} <small>{count(l)}</small></span><b>{sign}{amt(l.amount)}</b></li>)}{rest.length > 0 && <li><span>อื่น ๆ <small>{rest.length} รายการ</small></span><b>{sign}{amt(rest.reduce((n, l) => n + l.amount, 0))}</b></li>}</ul> : <p className="about">{none}</p>}</div>;
}
const HAVE = 'คนที่พร้อมเกณฑ์เป็นทหาร เมืองใหญ่และขวัญดีให้มาก เพิ่มด้วยค่ายทหาร';
function Goods({ k, inc }: { k: ResourceKey | 'manpower'; inc: Income }) {
  const v = useView(), me = v.players[v.me], man = k === 'manpower', { gain, use } = dailyLedger(v, map, v.me, k);
  const have = man ? me.manpower : me.stock[k], cap = man ? B.economy.manpowerCap : stockCap(v, v.me)[k], net = man ? inc.manpower : inc.net[k], days = (n: number) => (n < 1 ? 'ไม่ถึง 1 วัน' : `อีกราว ${num(n)} วัน`);
  const soon = have >= cap - 0.5 && net > 0 ? 'เต็มแล้ว ส่วนที่เกินทิ้งเปล่า รีบใช้หรือขาย' : net < -0.05 ? `${have < 1 ? 'หมดแล้ว' : `จะหมดใน${days(have / -net)}`}${k === 'rice' ? ' ถ้าหมด ทหารจะอดตาย' : k === 'coin' ? ' ถ้าหมด สิ่งก่อสร้างจะหยุดทำงาน' : ''}` : net > 0.05 ? `จะเต็มใน${days((cap - have) / net)}` : '';
  return <><p className="about">{man ? HAVE : `มาจาก${FROM.find(([r]) => r === k)![1]}`}</p>
    <div><p>มี {num(have)} จากที่เก็บได้ {num(cap)}</p><Bar v={(have / cap) * 100} tone="gold" /></div>
    <Lines title="ได้ต่อวัน" lines={gain} gain k={k} none="ยังไม่มีที่มา" />
    <Lines title="ใช้ต่อวัน" lines={use} gain={false} k={k} none={man ? 'ไม่มี ใช้เฉพาะตอนเกณฑ์ทหาร' : 'ไม่มี ใช้เฉพาะตอนสร้าง เกณฑ์ทัพ หรือขาย'} />
    <div><p className="sum"><span>เหลือสุทธิต่อวัน</span><span className={net < -0.05 ? 'minus' : 'plus'}>{net < -0.05 ? '−' : net > 0.05 ? '+' : ''}{amt(net)}</span></p>{soon && <p className={net < -0.05 ? 'minus' : 'about'}>{soon}</p>}</div></>;
}
function Points() {
  const v = useView(), now = useNow(), me = v.players[v.me], day = toGameDay(now), need = pointsToWin(map, day, v.pace), own = provincesOf(v, v.me).map((p) => map.byId[p.id]).sort((a, b) => b.points - a.points), rest = own.slice(SHOW);
  return <><p className="about">ทุกเมืองที่ครองมีคะแนน เมืองใหญ่ได้มาก ใครถึงเกณฑ์ก่อนครองแผ่นดิน หรือคะแนนนำเมื่อจบวันที่ {lastDay(v.pace)}</p>
    <div><p>มี {me.points} จาก {need} คะแนน ขาดอีก {Math.max(0, need - me.points)}</p><Bar v={(me.points / need) * 100} tone="gold" /></div>
    <div><h3>ได้จาก {own.length} เมือง<b className="plus">{me.points}</b></h3><ul className="plain">{own.slice(0, SHOW).map((p) => <li key={p.id}><span>{p.name}</span><b>{p.points}</b></li>)}{rest.length > 0 && <li><span>อื่น ๆ <small>{rest.length} เมือง</small></span><b>{rest.reduce((n, p) => n + p.points, 0)}</b></li>}</ul></div>
    <p className="sum"><span>อันดับตอนนี้</span><span>{ranking(v).findIndex((r) => r.player === v.me) + 1} จาก {Object.keys(v.players).length}</span></p></>;
}
/** หน้าต่างเล็กที่ห้อยลงจากช่องบนแถบทรัพยากร แตะที่อื่น กด Escape หรือแตะช่องเดิมเพื่อปิด */
export function Purse({ k, x, inc, onClose }: { k: PurseKey; x: number; inc: Income; onClose: () => void }) {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const out = (e: PointerEvent) => { if (!(e.target as Element).closest?.('.purse, .res')) close.current(); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); }, turn = () => close.current();
    document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', key); addEventListener('resize', turn);
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key); removeEventListener('resize', turn); };
  }, []);
  const w = Math.min(310, innerWidth - 16), left = Math.min(innerWidth - w - 8, Math.max(8, x - w / 2)), title = k === 'points' ? 'คะแนนอำนาจ' : k === 'manpower' ? 'ไพร่พล' : th.resource[k];
  return <div key={k} className="purse" role="dialog" aria-label={`รายละเอียด${title}`} style={{ left, '--tip': `${Math.min(w - 16, Math.max(16, x - left))}px` } as CSSProperties}>
    <header><Res k={k} size={22} /><b>{title}</b><button className="icon" aria-label="ปิดรายละเอียด" onClick={onClose}><Nav k="close" /></button></header>
    <div className="in">{k === 'points' ? <Points /> : <Goods k={k} inc={inc} />}</div>
  </div>;
}
