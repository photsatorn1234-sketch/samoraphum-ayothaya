/** เนื้อหาบทสอนและคำแนะนำตามเหตุการณ์ คำนวณจากสิ่งที่ผู้เล่นมองเห็นเท่านั้น ตัวเลขดึงจาก balance */
import {
  B, KINGDOMS, armiesAt, armiesOf, armyPower, availableResearch, canBuild, canRecruit, computeDailyIncome, findPath, forecastAttack, hasPort, isCaptured, isFlooded, landCount, lastDay, nameOf, overawes, paced, pointsToWin, provincesOf, rebellionChance,
  researchCost, season, siteBlock, stockCap, th, toGameDay, unitCount, warsOf, type Army, type BuildingKey, type Forecast, type ForecastNote, type PlayerView, type ProvinceState, type ResearchKey, type ResourceKey, type UnitKey,
} from 'shared';
import { map, useGame } from './store.ts';

export const NOTE: Record<ForecastNote, string> = {
  walls: 'กำแพงหนา ใช้ทหารดาบหรือปืนใหญ่', flood: 'น้ำหลาก ฝ่ายบุกเสียเปรียบ รอน้ำลดดีกว่า', mountain: 'เมืองบนเขา ฝ่ายรับแรงขึ้น เลี่ยงทหารม้า', landing: 'ยกพลขึ้นบกจากเรือ กำลังลดลง',
  elephants: 'ข้าศึกมีช้าง ใช้ปืนทำให้ช้างตื่น', cavalry: 'ข้าศึกมีม้า ใช้ช้างศึกบุก', fort: 'มีป้อมริมน้ำ จะยิงเรือก่อนถึงฝั่ง', aboard: 'ต้องรบกันบนน้ำก่อน ทหารบนเรือสู้ได้ไม่เต็มที่ เพิ่มเรือรบ',
  tired: 'ขวัญทัพต่ำ พักในเมืองของเราก่อน', noGeneral: 'ไม่มีแม่ทัพ ถ้ามีจะแรงขึ้น 15%', noPowder: 'ดินปืนหมด ปืนยิงได้ครึ่งเดียว', unsure: 'มองไม่เห็นกำลังในเมือง ส่งจารชนสืบก่อนจะแม่นขึ้น',
};
export const oddsWord = (f: Forecast) => {
  const pct = Math.round(f.chance * 20) * 5, t = f.sure ? '' : 'น่าจะ';
  return f.empty ? { text: f.sure ? 'ไม่มีทหารเฝ้า' : 'ไม่เห็นทหารเฝ้า', tone: 'pos' } : f.chance >= 0.85 ? { text: `${t}ชนะ โอกาส ${Math.min(95, pct)}%`, tone: 'pos' } : f.chance >= 0.5 ? { text: `${t}สูสี โอกาสชนะ ${pct}%`, tone: 'mid' } : { text: `${t}แพ้ โอกาสชนะ ${Math.max(5, pct)}%`, tone: 'neg' };
};

export type G = { v: PlayerView; me: PlayerView['players'][string]; own: ProvinceState[]; armies: Army[]; day: number; s: ReturnType<typeof useGame.getState> };
export const gather = (v: PlayerView, s: G['s']): G => ({ v, s, me: v.players[v.me], own: provincesOf(v, v.me), armies: armiesOf(v, v.me), day: toGameDay(v.time) });
const name = (id: string) => map.byId[id].name;
const big = (g: G) => [...g.armies].filter((a) => !a.voyage).sort((a, b) => armyPower(b) - armyPower(a))[0] as Army | undefined;
const show = (id: string, tab: 'info' | 'build' | 'recruit' = 'info') => { const s = useGame.getState(); s.look(id); s.pickProvince(id, tab); };
const send = (id: string) => { const s = useGame.getState(), a = s.view?.armies[id]; if (a) { s.look(a.at); s.pickArmies([id]); } };

/** เมืองอิสระที่ทัพนี้ตีได้คุ้มสุด จำคำตอบไว้ต่อชั่วโมงในเกม */
let memo: { key: string; id?: string } = { key: '' };
export function easyTarget(g: G, a: Army | undefined): string | undefined {
  if (!a) return;
  const key = `${g.v.me}|${g.me.kingdom}|${Math.floor(g.v.time / 180)}|${a.id}|${a.leg?.to ?? a.at}|${unitCount(a)}|${g.own.length}`;
  if (memo.key === key) return memo.id;
  let best: string | undefined, top = 0;
  for (const p of Object.values(g.v.provinces)) {
    if (p.owner || p.vassalOf || map.byId[p.id].terrain === 'sea' || map.hops(p.id)[a.leg?.to ?? a.at] > 4) continue;
    const r = findPath(g.v, map, a.id, p.id); if (!r.ok) continue;
    const f = forecastAttack(g.v, map, [a.id], p.id, 6); if (!f || f.chance < 0.8) continue;
    const score = (f.left * (1 + map.byId[p.id].points)) / (600 + r.value.minutes);
    if (score > top) { top = score; best = p.id; }
  }
  memo = { key, id: best };
  return best;
}
/** ที่และสิ่งที่ควรสร้างก่อน */
function buildPick(g: G, keys: BuildingKey[]): { id: string; k: BuildingKey } | undefined {
  const at = [...g.own].sort((a, b) => Number(b.id === g.me.capital) - Number(a.id === g.me.capital));
  for (const k of keys) for (const p of at) if (canBuild(g.v, map, g.v.me, p.id, k).ok) return { id: p.id, k };
}
const recruitPick = (g: G): UnitKey | undefined => (['swordsman', 'archer', 'levy'] as UnitKey[]).find((k) => canRecruit(g.v, map, g.v.me, g.me.capital, k, 1).ok);
const learnPick = (g: G): ResearchKey | undefined => { const can = availableResearch(g.v, g.v.me); return (['weirs', 'treatise', 'departments', 'galley'] as ResearchKey[]).find((k) => can.includes(k)) ?? can[0]; };

/** spots: ปุ่มที่จะล้อมกรอบ ใช้อันแรกที่มองเห็น | city: เมืองที่จะชี้เมื่อไม่มีปุ่มให้กด */
export type Lesson = { id: string; title: (g: G) => string; why: (g: G) => string; done?: (g: G) => boolean; ok?: string; go?: (g: G) => [string, () => void] | undefined; spots?: (g: G) => string[]; city?: (g: G) => string | undefined };
const taken = (g: G) => g.own.filter((p) => isCaptured(map, g.v, p));
const nav = (k: string) => [`nav-${k}`, 'menu'];
export const LESSONS: Lesson[] = [
  { id: 'goal', title: () => 'เป้าหมายของคุณ', ok: 'เข้าใจแล้ว', spots: () => ['points'],
    why: (g) => `ยึดเมืองเพื่อเก็บคะแนนอำนาจ ตอนนี้มี ${g.me.points} ต้องได้ ${pointsToWin(map, g.day, g.v.pace)} จึงครองแผ่นดิน หรือมีคะแนนนำเมื่อจบวันที่ ${lastDay(g.v.pace)} เวลาหยุดอยู่ ค่อย ๆ อ่านได้` },
  { id: 'city', title: (g) => `แตะ${name(g.me.capital)} เมืองหลวงของคุณ`, done: (g) => g.s.province === g.me.capital, city: (g) => g.me.capital, go: (g) => ['พาไปดู', () => useGame.getState().look(g.me.capital)],
    why: () => 'แตะเมืองไหนก็ได้เพื่อดูข้อมูล เมืองที่เป็นของคุณจะมีแท็บก่อสร้างและเกณฑ์ทัพ' },
  { id: 'build', title: (g) => { const b = buildPick(g, ['dike', 'market', 'temple']); return b ? `สร้าง${th.building[b.k]}ที่${name(b.id)}` : 'สั่งก่อสร้างในเมืองของคุณ'; },
    done: (g) => g.own.some((p) => p.build) || g.v.notifications.some((n) => n.kind === 'buildDone'), city: (g) => buildPick(g, ['dike', 'market', 'temple'])?.id ?? g.me.capital,
    spots: (g) => { const b = buildPick(g, ['dike', 'market', 'temple']); return g.s.province && g.v.provinces[g.s.province].owner === g.v.me ? [`build-${b?.k}`, 'tab-build'] : []; },
    go: (g) => ['พาไป', () => show(buildPick(g, ['dike', 'market', 'temple'])?.id ?? g.me.capital, 'build')],
    why: () => 'ทำนบเพิ่มข้าว ตลาดเพิ่มเงิน ข้าวเลี้ยงทหาร เงินใช้ทุกอย่าง แต่ละเมืองสร้างได้ทีละอย่าง จึงควรสั่งหลายเมืองพร้อมกัน' },
  { id: 'recruit', title: (g) => { const u = recruitPick(g); return u ? `เกณฑ์${th.unit[u]}เพิ่ม` : 'เกณฑ์ทหารเพิ่ม'; },
    done: (g) => g.own.some((p) => p.recruits.length) || g.v.notifications.some((n) => n.kind === 'recruitDone'), city: (g) => g.me.capital,
    spots: (g) => (g.s.province && g.v.provinces[g.s.province].owner === g.v.me ? [`recruit-${recruitPick(g)}`, 'tab-recruit'] : []), go: (g) => ['พาไป', () => show(g.me.capital, 'recruit')],
    why: () => 'ทหารดาบบุกเมืองเก่ง พลธนูยิงก่อน ไพร่ราบถูกและตั้งรับม้าดี ทหารทุกกองกินข้าวทุกวัน อย่าให้ข้าวต่อวันติดลบนาน' },
  { id: 'learn', title: (g) => { const k = learnPick(g); return k ? `เรียนตำรา${th.research[k]}` : 'เรียนตำราเล่มแรก'; }, done: (g) => !!g.me.researching || g.me.research.length > (KINGDOMS[g.me.kingdom].startResearch?.length ?? 0),
    spots: (g) => [`learn-${learnPick(g)}`, ...nav('research')], go: () => ['เปิดตำรา', () => { const s = useGame.getState(); if (s.panel !== 'research') s.open('research'); }],
    why: () => 'ตำราให้ผลถาวรและปลดล็อกทหารใหม่ เรียนได้ทีละเล่ม อย่าปล่อยว่าง จุดแดงที่เมนูตำราแปลว่ายังไม่ได้เรียนอะไร' },
  { id: 'army', title: (g) => { const a = big(g); return a ? `แตะธงทัพที่${name(a.leg?.to ?? a.at)}` : 'แตะธงทัพของคุณ'; }, done: (g) => g.s.armies.length > 0 || g.armies.some((a) => a.leg), city: (g) => big(g)?.at,
    go: (g) => { const a = big(g); return a && ['เลือกทัพนี้', () => send(a.id)]; },
    why: () => 'ธงขอบทองคือทัพของคุณ แผงทัพบอกจำนวนทหาร ขวัญทัพ และท่าที ขวัญต่ำรบไม่เก่ง พักในเมืองเราแล้วจะฟื้น' },
  { id: 'attack', title: (g) => { const t = g.s.target ?? easyTarget(g, g.v.armies[g.s.armies[0]] ?? big(g)); return t ? (g.s.target ? `ดูโอกาสชนะ แล้วกดยกทัพ` : `แตะ${name(t)} เมืองอิสระข้างเคียง`) : 'ยกทัพไปตีเมืองอิสระ'; },
    done: (g) => g.armies.some((a) => { const to = a.path.at(-1) ?? a.leg?.to, p = to && g.v.provinces[to]; return !!p && map.byId[p.id].terrain !== 'sea' && p.owner !== g.v.me; }) || taken(g).length > 0 || g.v.reports.some((r) => r.att.owners.includes(g.v.me)),
    city: (g) => { const t = easyTarget(g, g.v.armies[g.s.armies[0]] ?? big(g)); return g.s.armies.length ? (g.s.target ? undefined : t) : big(g)?.at; }, spots: (g) => (g.s.target ? ['move'] : []),
    go: (g) => { const a = g.v.armies[g.s.armies[0]] ?? big(g), t = easyTarget(g, a); return a && t && !g.s.target ? ['เลือกเมืองนี้', () => { send(a.id); useGame.getState().look(t); useGame.getState().setTarget(t); }] : undefined; },
    why: (g) => (g.s.target ? 'เกมจำลองศึกให้ล่วงหน้า บอกทั้งโอกาสชนะและจุดที่ควรระวัง ถ้าขึ้นว่าแพ้ ให้ยกเลิกแล้วเพิ่มทหารก่อน' : 'เมืองสีธรรมชาติไม่มีเจ้าของ ตีได้เลยโดยไม่ต้องประกาศสงคราม ส่วนเมืองของอาณาจักรอื่นต้องประกาศสงครามก่อน') },
  { id: 'time', title: () => 'กดให้เวลาเดิน', done: (g) => g.s.host?.kind !== 'solo' || g.s.speed > 0, spots: () => ['speed-1', 'speed-0'], go: () => ['เดินเวลา', () => useGame.getState().setSpeed(1)],
    why: () => 'งานก่อสร้าง การเดินทัพ และรายได้เกิดเมื่อเวลาเดินเท่านั้น กดหยุดเพื่อคิดหรือสั่งการได้ทุกเมื่อ' },
  { id: 'take', done: (g) => taken(g).length > 0,
    title: (g) => { const a = g.armies.find((x) => x.leg), b = Object.values(g.v.battles).find((x) => x.att.owners.includes(g.v.me)), c = Object.values(g.v.provinces).find((p) => p.capture?.by === g.v.me); return b ? `กำลังรบที่${name(b.provinceId)}` : c ? `กำลังเข้ายึด${name(c.id)}` : a ? `รอทัพถึง${name(a.path.at(-1) ?? a.leg!.to)}` : 'ยึดเมืองแรกให้ได้'; },
    why: (g) => (g.armies.some((a) => a.leg) || Object.values(g.v.battles).some((b) => b.att.owners.includes(g.v.me)) || Object.values(g.v.provinces).some((p) => p.capture?.by === g.v.me) ? 'รบชนะแล้วต้องยืนอยู่ในเมืองอีกราว 1 ชั่วโมงจึงยึดได้ อย่าเพิ่งยกทัพออก เร่งเวลาได้ตามใจ' : 'ทัพยังไม่ได้ออกเดินทาง เลือกทัพแล้วแตะเมืองอิสระที่โอกาสชนะสูง ถ้าเพิ่งแพ้ ให้เกณฑ์เพิ่มแล้วรวมทัพก่อน'),
    go: (g) => { const a = big(g), t = easyTarget(g, a); if (g.armies.some((x) => x.leg) || Object.keys(g.v.battles).length) return g.s.host?.kind === 'solo' && g.s.speed < 2 ? ['เร่งเวลา', () => useGame.getState().setSpeed(2)] : undefined; return a && t ? [`ตี${name(t)}`, () => { send(a.id); useGame.getState().look(t); useGame.getState().setTarget(t); }] : undefined; }, spots: (g) => (g.s.target ? ['move'] : []) },
  { id: 'morale', title: (g) => `ดูขวัญเมืองที่เพิ่งยึด${taken(g)[0] ? ` แตะ${name(taken(g)[0].id)}` : ''}`, done: (g) => !!g.s.province && taken(g).some((p) => p.id === g.s.province), city: (g) => taken(g)[0]?.id, go: (g) => { const p = taken(g)[0]; return p && ['พาไปดู', () => show(p.id)]; },
    why: () => `เมืองที่ยึดมาเริ่มด้วยขวัญต่ำ ถ้าต่ำกว่า ${B.morale.rebelBelow} อาจเกิดกบฏ ทิ้งทัพเล็กไว้เฝ้าและสร้างวัด ขวัญยิ่งสูงผลผลิตยิ่งมาก` },
  { id: 'talk', title: () => 'เปิดหน้าการทูต', done: (g) => g.s.panel === 'diplomacy', spots: () => nav('diplomacy'), go: () => ['เปิดการทูต', () => useGame.getState().open('diplomacy')],
    why: (g) => `เพื่อนบ้านพักรบกับคุณถึงราววันที่ ${paced(B.diplomacy.startTruce, g.v.pace)} หลังจากนั้นอาจบุก ผูกมิตรไว้ก่อน เช่น ขอผ่านแดน แบ่งปันข่าว หรือชวนเข้าสหพันธมิตร อย่ารบหลายศึกพร้อมกัน` },
  { id: 'end', title: () => 'พร้อมปกครองเองแล้ว', ok: 'เริ่มครองแผ่นดิน', go: () => ['เปิดคู่มือ', () => { const s = useGame.getState(); if (s.panel !== 'guide') s.open('guide'); }],
    why: () => 'วงจรหลักคือ ทำกิน เกณฑ์ทัพ ยึดเมือง ดูแลขวัญ จากนี้ผมจะเตือนเฉพาะเมื่อมีเรื่อง และเปิดคู่มือได้เสมอที่ปุ่มเครื่องหมายคำถามด้านบน' },
];

/** again: กี่วันในเกมจึงเตือนซ้ำได้ ไม่ใส่คือสอนครั้งเดียว | urgent: แทรกบทเรียนได้ */
export type Tip = { id: string; title: string; text: string; go?: [string, () => void]; topic?: string; urgent?: boolean; again?: number };
type Maker = (g: G) => Omit<Tip, 'id'> | undefined | false;
/** เหลืออีกกี่วันจึงหมดคลัง */
const daysLeft = (g: G, k: ResourceKey, net: number) => (net < -0.5 ? g.me.stock[k] / -net : Infinity);
const left = (d: number) => (d < 1 ? 'ภายในวันนี้' : `ในอีกราว ${Math.floor(d)} วัน`);
const helper = (g: G, id: string) => g.armies.filter((a) => a.at !== id && !a.leg && !a.voyage && !g.v.battles[a.at] && unitCount(a) > 2 && findPath(g.v, map, a.id, id).ok).sort((a, b) => map.hops(id)[a.at] - map.hops(id)[b.at])[0] as Army | undefined;
const march = (a: Army, to: string): [string, () => void] => [`ยกทัพจาก${name(a.at)}ไปช่วย`, () => { send(a.id); useGame.getState().look(to); useGame.getState().setTarget(to); }];
const TIPS: [string, Maker][] = [
  ['attacked', (g) => { const p = g.own.find((x) => g.v.battles[x.id] && g.v.battles[x.id].defender !== undefined && !g.v.battles[x.id].att.owners.includes(g.v.me)); if (!p) return; const a = helper(g, p.id); return { title: `${name(p.id)}ถูกโจมตี`, text: 'ฝ่ายรับได้กำแพงช่วยลดความเสียหาย ส่งทัพใกล้ที่สุดไปสมทบได้ หรือเลือกทัพในเมืองแล้วแตะเมืองอื่นเพื่อถอยรักษากำลัง', go: a ? march(a, p.id) : ['ดูเมือง', () => show(p.id)], topic: 'battle', urgent: true, again: 2 }; }],
  ['losing', (g) => { const p = g.own.find((x) => x.capture && x.capture.by !== g.v.me); if (!p) return; const a = helper(g, p.id); return { title: `${name(p.id)}กำลังถูกยึด`, text: 'ต้องมีทัพของเราไปถึงก่อนครบเวลา การยึดจึงจะหยุด ถ้าไปไม่ทัน ให้เก็บกำลังไว้ตีคืน ช่วงแรกขวัญเมืองจะยังต่ำ', go: a ? march(a, p.id) : ['ดูเมือง', () => show(p.id)], topic: 'battle', urgent: true, again: 2 }; }],
  ['blockade', (g) => { const p = g.own.find((x) => x.blockade); return p && { title: `ปากน้ำ${name(p.id)}ถูกปิด`, text: `กองเรือ${nameOf(g.v, p.blockade)}ทำให้ขนอน สะพานปลา และการค้าทางเรือหยุด แก้ได้โดยส่งเรือรบไปไล่ในน่านน้ำที่ติดเมือง สร้างป้อมปืนริมน้ำไว้ยิง หรือเจรจาสงบศึก`, go: siteBlock(map, p.id, 'riverFort') ? ['ดูเมือง', () => show(p.id)] : ['สร้างป้อมริมน้ำ', () => show(p.id, 'build')], topic: 'navy', urgent: true, again: 6 }; }],
  ['rice', (g) => { const net = computeDailyIncome(g.v, map, g.v.me).net.rice, d = daysLeft(g, 'rice', net); if (d > 5) return; const b = buildPick(g, ['dike', 'fishery']); return { title: g.me.stock.rice <= 0 ? 'ข้าวหมด ทหารกำลังอด' : `ข้าวจะหมด${left(d)}`, text: `ข้าวติดลบ ${Math.round(-net)} ต่อวัน สร้างทำนบหรือสะพานปลา ซื้อข้าวจากหน้าการค้า และหยุดเกณฑ์ก่อน ถ้าไม่ทันให้สลายไพร่ราบบางกอง ข้าวหมดแล้วทัพจะเสียทั้งคนและขวัญ`, go: b ? [`สร้าง${th.building[b.k]}`, () => show(b.id, 'build')] : ['ไปซื้อข้าว', () => useGame.getState().open('trade')], topic: 'stock', urgent: true, again: 4 }; }],
  ['coin', (g) => { const net = computeDailyIncome(g.v, map, g.v.me).net.coin, d = daysLeft(g, 'coin', net); if (d > 4) return; const b = buildPick(g, ['market', 'customs']); return { title: g.me.stock.coin <= 0 ? 'เงินหมดคลัง' : `เงินจะหมด${left(d)}`, text: `เงินติดลบ ${Math.round(-net)} ต่อวัน ขายของป่าหรือข้าวส่วนเกินที่หน้าการค้า สร้างตลาดหรือขนอน และพักสิ่งก่อสร้างที่กินค่าบำรุงได้`, go: b ? [`สร้าง${th.building[b.k]}`, () => show(b.id, 'build')] : ['ไปค้าขาย', () => useGame.getState().open('trade')], topic: 'stock', urgent: true, again: 4 }; }],
  ['rebel', (g) => { const p = g.own.filter((x) => rebellionChance(g.v, g.v.me, x.morale) > 0).sort((a, b) => a.morale - b.morale)[0]; if (!p) return; const here = armiesAt(g.v, p.id).some((a) => a.owner === g.v.me), b = canBuild(g.v, map, g.v.me, p.id, 'temple').ok; return { title: `${name(p.id)}เสี่ยงเกิดกบฏ`, text: `ขวัญเมืองเหลือ ${Math.round(p.morale)} ${here ? 'มีทัพเฝ้าแล้ว อย่าเพิ่งยกออก' : 'ส่งทัพเล็กไปประจำ'} และสร้างวัด ในหน้าเมืองกดที่ขวัญเมืองเพื่อดูว่าอะไรฉุดอยู่`, go: [b ? 'สร้างวัด' : 'ดูเมือง', () => show(p.id, b ? 'build' : 'info')], topic: 'city', urgent: true, again: 6 }; }],
  ['war', (g) => { const w = warsOf(g.v, g.v.me)[0]; return w && { title: `ทำศึกกับ${nameOf(g.v, w.id)}`, text: 'รวมทัพให้ใหญ่ก่อนบุก แล้วทิ้งทัพเฝ้าเมืองหลวง ยิ่งรบหลายศึกขวัญทุกเมืองยิ่งลด ถ้าไม่ไหวให้ขอพักรบหรือสงบศึกที่หน้าการทูต', go: ['เปิดการทูต', () => useGame.getState().open('diplomacy')], topic: 'talk', urgent: true, again: 15 }; }],
  ['offer', (g) => { const p = Object.values(g.v.proposals).find((x) => x.to === g.v.me); return p && { title: `${nameOf(g.v, p.from)}ส่งข้อเสนอมา`, text: 'อ่านและตอบได้ในหน้าการทูต ถ้าไม่ตอบใน 1 วันข้อเสนอจะหมดอายุ สัญญามิตรช่วยให้ชายแดนด้านนั้นสงบ', go: ['ดูข้อเสนอ', () => useGame.getState().open('diplomacy')], topic: 'talk' }; }],
  ['lost', (g) => { const n = g.v.notifications.find((x) => x.kind === 'battleLost' && x.createdAt > g.v.time - 1440); return n && { title: 'พ่ายศึก ลองดูว่าแพ้เพราะอะไร', text: 'หน้าข่าว แท็บรายงานการรบ บอกว่าแต่ละฝ่ายมีอะไรและเสียเท่าไร มักแพ้เพราะยกไปทีละกอง ขวัญทัพต่ำ หรือเจอกำแพงโดยไม่มีทหารดาบ', go: ['ดูรายงานศึก', () => { const s = useGame.getState(); s.set({ newsTab: 'battles', panel: undefined }); s.open('news'); }], topic: 'units', again: 6 }; }],
  ['flood', (g) => { const soon = season(g.day) !== 'flood' && season(g.day + 2) === 'flood', now = season(g.day) === 'flood', out = g.armies.find((a) => !a.leg && landCount(a) > 2 && map.byId[a.at].floodable); return (soon || (now && !!out && isFlooded(map.byId[out.at], g.v.time))) && { title: soon ? 'อีกไม่กี่วันน้ำจะหลาก' : 'น้ำหลากแล้ว', text: 'ทัพบกในที่ลุ่มเดินช้าลงครึ่งหนึ่งและเสียกำลังทุกวัน ฝ่ายบุกอ่อนลง 30% ส่วนเรือเร็วขึ้น เป็นช่วงที่ควรตั้งรับ ก่อสร้าง หรือไปทางน้ำ', topic: 'season', again: 11 }; }],
  ['truce', (g) => { const r = Object.values(g.v.relations).find((x) => (x.a === g.v.me || x.b === g.v.me) && x.status === 'truce' && x.truceUntil !== undefined && x.truceUntil > g.v.time && x.truceUntil < g.v.time + 3 * 1440), o = r && (r.a === g.v.me ? r.b : r.a); return !!o && { title: `ใกล้หมดเวลาพักรบกับ${nameOf(g.v, o)}`, text: 'หลังจากนี้เขาบุกได้ ยกกำแพงเมืองชายแดน วางทัพไว้ใกล้ ๆ และลองเสนอสงบศึกหรือขอผ่านแดน', go: ['เปิดการทูต', () => useGame.getState().open('diplomacy')], topic: 'talk', again: 10 }; }],
  ['study', (g) => { const k = !g.me.researching && learnPick(g); return !!k && g.me.stock.coin >= researchCost(k) * 1.3 && { title: 'ยังไม่ได้เรียนตำรา', text: 'มีเงินพอเรียนเล่มต่อไปแล้ว ตำราขั้นสูงเปิดตามวัน และต้องเรียนขั้นก่อนหน้าให้ครบ', go: ['เปิดตำรา', () => useGame.getState().open('research')], topic: 'learn', again: 3 }; }],
  ['idle', (g) => { if (g.me.stock.coin < 500 || g.own.filter((p) => p.build).length > g.own.length / 4) return; const b = buildPick(g, ['dike', 'market', 'granary', 'temple', 'road', 'walls']); return b && { title: 'เงินเหลือ แต่เมืองว่างงาน', text: `มี ${g.own.filter((p) => !p.build).length} เมืองที่ไม่ได้สร้างอะไร ลงทุนเร็วได้คืนเร็ว ลอง${th.building[b.k]}ที่${name(b.id)} (${th.buildingDesc[b.k]})`, go: [`ไป${name(b.id)}`, () => show(b.id, 'build')], topic: 'build', again: 8 }; }],
  ['full', (g) => { const cap = stockCap(g.v, g.v.me), k = (['rice', 'timber', 'coin', 'forestGoods'] as ResourceKey[]).find((x) => g.me.stock[x] >= cap[x] * 0.96); return k && { title: `คลัง${th.resource[k]}เต็ม`, text: `ส่วนที่เกินจะทิ้งเปล่า ${k === 'coin' ? 'ใช้เกณฑ์ทัพ ก่อสร้าง หรือส่งของกำนัลผูกมิตร' : `ขายที่หน้าการค้า ${k === 'rice' ? 'หรือสร้างยุ้งฉางเพิ่มความจุ' : 'หรือใช้ก่อสร้าง'}`}`, go: k === 'coin' ? undefined : ['ไปค้าขาย', () => useGame.getState().open('trade')], topic: 'stock', again: 5 }; }],
  ['tired', (g) => { const a = big(g); return !!a && a.armyMorale < 45 && !g.v.battles[a.at] && { title: 'ทัพหลักขวัญตก', text: `ขวัญทัพเหลือ ${Math.round(a.armyMorale)} พลังรบลดตาม จอดพักในเมืองของเราแล้วจะฟื้นวันละ ${B.army.restMorale} การรบชนะก็ช่วยเพิ่ม`, go: ['ดูทัพ', () => send(a.id)], topic: 'battle', again: 6 }; }],
  ['general', (g) => { const a = big(g); return !!a && unitCount(a) >= 6 && !a.groups.some((x) => x.key === 'general') && canRecruit(g.v, map, g.v.me, g.me.capital, 'general', 1).ok && { title: 'ทัพหลักยังไม่มีแม่ทัพ', text: 'แม่ทัพทำให้ทั้งทัพแรงขึ้น 15% เกณฑ์ได้ที่เมืองหลวง แล้วกดรวมทัพในเมืองเดียวกัน ทัพหนึ่งมีได้คนเดียว', go: ['เกณฑ์แม่ทัพ', () => show(g.me.capital, 'recruit')], topic: 'units' }; }],
  ['merge', (g) => { const n: Record<string, number> = {}; for (const a of g.armies) if (!a.leg && !a.voyage && landCount(a)) n[a.at] = (n[a.at] ?? 0) + 1; const id = Object.keys(n).find((k) => n[k] >= 3), a = id && g.armies.find((x) => x.at === id && !x.leg); return !!a && { title: 'รวมทัพก่อนยกไป', text: `ที่${name(a.at)}มี ${n[a.at]} ทัพ เปิดแผงทัพแล้วกดรวม จะได้ไม่แพ้ทีละกอง แต่ทหารชนิดเดียวเกิน 8 กองในทัพเดียวจะออกแรงได้ลดลง จึงควรผสมหลายชนิด`, go: ['เลือกทัพ', () => send(a.id)], topic: 'battle' }; }],
  ['spread', (g) => { const a = big(g), t = g.day >= 3 && a && !a.leg && !g.v.battles[a.at] ? easyTarget(g, a) : undefined; return !!t && !!a && { title: `${name(t)}ตีได้ไม่ยาก`, text: `ทัพที่${name(a.at)}ว่างอยู่และมีโอกาสชนะสูง เมืองนี้ได้ ${map.byId[t].points} คะแนน รีบยึดก่อนอาณาจักรอื่น`, go: ['วางเส้นทาง', () => { send(a.id); useGame.getState().look(t); useGame.getState().setTarget(t); }], again: 7 }; }],
  ['vassal', (g) => { const p = g.me.stock.coin > B.diplomacy.freeCityGift * 1.4 && g.day >= 4 && Object.values(g.v.provinces).find((x) => !x.owner && !x.vassalOf && !x.hidden && map.byId[x.id].terrain !== 'sea' && overawes(g.v, map, g.v.me, x.id)); return !!p && { title: 'ได้เมืองโดยไม่ต้องรบ', text: `${name(p.id)}เกรงกำลังของคุณ กดใช้กำลังข่มแล้วเมืองจะส่งบรรณาการ 15% ให้ทุกวัน หรือใช้เงินกำนัล ${B.diplomacy.freeCityGift} กับเมืองที่ทัพยังไปไม่ถึง`, go: ['ดูเมือง', () => show(p.id)], topic: 'talk' }; }],
  ['trade', (g) => (g.day >= 3 && (g.me.stock.forestGoods > 250 || g.own.some((p) => hasPort(g.v, map, p.id)))) && { title: 'เปลี่ยนของเหลือเป็นเงิน', text: `ของป่า ${Math.round(g.me.stock.forestGoods)} หน่วยขายพ่อค้าต่างชาติได้ราคาดี ถ้ามีท่าค้าชายฝั่งหรือขนอนก็ขายที่ท่าได้ทันที ไม่มีท่าก็ตั้งขายในตลาดกลางได้`, go: ['ไปค้าขาย', () => useGame.getState().open('trade')], topic: 'trade' }],
  ['spy', (g) => g.day >= 6 && g.me.stock.coin > B.spy.cost * 2 && !Object.values(g.v.spies).some((x) => x.owner === g.v.me) && { title: 'ลองใช้จารชน', text: `จ้างคนละ ${B.spy.cost} เงิน ส่งไปสืบข่าวก่อนบุกจะเห็นกำลังจริงในเมือง ทำให้คำนวณโอกาสชนะแม่นขึ้น หรือใช้ก่อกวนข้าศึกก็ได้`, go: ['เปิดจารชน', () => useGame.getState().open('spies')], topic: 'spy' }],
  ['navy', (g) => { const p = g.day >= 9 && !g.own.some((x) => (x.buildings.shipyard ?? 0) > 0) && g.own.find((x) => canBuild(g.v, map, g.v.me, x.id, 'shipyard').ok); return !!p && { title: 'ยังไม่มีอู่เรือ', text: 'เรือขนทหารข้ามน้ำ เร็วกว่าเดินบก และกันข้าศึกปิดปากน้ำ อู่ระดับ 1 ต่อเรือแซได้ ระดับ 2 พร้อมตำราเรือกราบจึงออกทะเลรบได้', go: [`สร้างที่${name(p.id)}`, () => show(p.id, 'build')], topic: 'navy' }; }],
  ['rival', (g) => { const need = pointsToWin(map, g.day, g.v.pace), r = Object.values(g.v.players).filter((p) => p.id !== g.v.me && p.eliminatedAt === undefined).sort((a, b) => b.points - a.points)[0]; return !!r && r.points >= need * 0.75 && { title: g.me.points >= need * 0.75 ? 'ใกล้ถึงเส้นชัยกันแล้ว' : `${nameOf(g.v, r.id)}ใกล้ครองแผ่นดิน`, text: `${nameOf(g.v, r.id)}มี ${r.points} จาก ${need} คะแนน คุณมี ${g.me.points} ตีเมืองคะแนนสูงของเขา ชวนอาณาจักรอื่นรุม หรือเข้าสหพันธมิตรเพื่อชนะร่วมกัน`, go: ['ดูอันดับ', () => useGame.getState().open('rank')], topic: 'goal', again: 8 }; }],
];
/** คำแนะนำที่สำคัญที่สุดตอนนี้ */
export function nextTip(g: G, onlyUrgent: boolean): Tip | undefined {
  if (g.v.result || g.me.eliminatedAt !== undefined || !g.own.length) return;
  for (const [id, make] of TIPS) {
    if (g.v.tale && ['war', 'offer', 'truce', 'vassal'].includes(id)) continue; // เนื้อเรื่องกำหนดคู่ศึกไว้แล้ว
    if (g.s.guide.seen.includes(id) || (g.s.snooze[id] ?? 0) > g.v.time) continue;
    const t = make(g);
    if (t && (!onlyUrgent || t.urgent)) return { id, ...t };
  }
}
