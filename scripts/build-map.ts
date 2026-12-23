/**
 * สร้าง MapDef จากรายชื่อจังหวัด + แนวชายฝั่งและแม่น้ำ Natural Earth (public domain)
 * ใช้: pnpm build:map [ayothaya|india] ไม่ระบุคือสร้างทุกแผนที่ เพิ่มภูมิภาคใหม่ได้ที่ตาราง REGIONS
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Delaunay } from 'd3-delaunay';
import pcModule from 'polygon-clipping';
import { loadMap } from '../packages/shared/src/rules/map.ts';
import type { Edge, KingdomId, MapDef, PortId, Province, ResourceKey, Terrain, Pt } from '../packages/shared/src/types/index.ts';

const pc = ((pcModule as unknown as { default?: typeof pcModule }).default ?? pcModule) as typeof pcModule;
const dir = new URL('./data/', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, dir), 'utf8');

type Region = {
  id: string; provinces: string; land: string; rivers: string; box: [lon0: number, lon1: number, lat0: number, lat1: number]; scale: number; midLat: number;
  /** จำนวนผืนดินที่มีเมือง เรียงจากใหญ่ไปเล็ก ที่เหลือวาดเป็นเกาะประดับ */ lands: number;
  /** ย่อระยะทางของแผนที่กว้าง ให้เวลาเดินทัพระหว่างเมืองใกล้เคียงกันทุกแผนที่ */ km: number;
  kingdoms: KingdomId[]; ports: [PortId, name: string, at: string][];
};
const REGIONS: Record<string, Region> = {
  ayothaya: {
    id: 'ayothaya-full', provinces: 'provinces.txt', land: 'land-crop.json', rivers: 'rivers-crop.json', box: [92, 111, 3.9, 24.7], scale: 90, midLat: 14, lands: 1, km: 1,
    kingdoms: ['ayu', 'hon', 'ava', 'lan', 'lxg', 'kam', 'nst', 'pat'], ports: [['china', 'จีน', 'ท่าค้าจีน'], ['japan', 'ญี่ปุ่น', 'ท่าค้าญี่ปุ่น'], ['malacca', 'มะละกา', 'ท่าค้ามะละกา'], ['india', 'อินเดีย', 'ท่าค้าอินเดีย']],
  },
  india: {
    id: 'india', provinces: 'india-provinces.txt', land: 'india-land.json', rivers: 'india-rivers.json', box: [66.2, 93.9, 5, 33], scale: 68, midLat: 20, lands: 2, km: 0.75,
    kingdoms: ['mug', 'raj', 'guj', 'ahm', 'gol', 'vij', 'ben', 'slk'], ports: [['china', 'จีน', 'ท่าค้าจีน'], ['japan', 'ฮอร์มุซ', 'ท่าค้าฮอร์มุซ'], ['malacca', 'มะละกา', 'ท่าค้ามะละกา'], ['india', 'อาหรับ', 'ท่าค้าอาหรับ']],
  },
};
for (const name of process.argv[2] ? [process.argv[2]] : Object.keys(REGIONS)) build(REGIONS[name]);

function build(R: Region) {
const [LON0, LON1, LAT0, LAT1] = R.box, SCALE = R.scale;
const kx = Math.cos((R.midLat * Math.PI) / 180) * SCALE;
const px = ([lon, lat]: number[]): [number, number] => [(lon - LON0) * kx, (LAT1 - lat) * SCALE];
const W = Math.round((LON1 - LON0) * kx), H = Math.round((LAT1 - LAT0) * SCALE);
const r1 = (n: number) => Math.round(n * 10) / 10;
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
};

type Seed = { id: string; name: string; lon: number; lat: number; t: Terrain; k?: string; pts: number };
const T: Record<string, Terrain> = { L: 'lowland', F: 'forest', M: 'mountain', C: 'coast', S: 'sea' };
const seeds: Seed[] = read(R.provinces).split('\n').filter((l) => l && !l.startsWith('#')).map((l, i) => {
  const [name, lon, lat, t, k, pts] = l.split('|');
  return { id: `p${String(i + 1).padStart(3, '0')}`, name, lon: +lon, lat: +lat, t: T[t], k: k === '-' ? undefined : k, pts: +pts };
});
const land = seeds.filter((s) => s.t !== 'sea'), sea = seeds.filter((s) => s.t === 'sea');

type Ring = [number, number][];
const landRings = (JSON.parse(read(R.land)) as number[][][]).map((r) => r.map(px) as Ring);
const box: Ring = [[0, 0], [W, 0], [W, H], [0, H], [0, 0]];
const area = (r: Ring) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const clipped = landRings.flatMap((r) => pc.intersection([r], [box]).map((p) => p[0] as Ring)).sort((a, b) => area(b) - area(a));
const lands = clipped.slice(0, R.lands);
const islands = clipped.slice(R.lands).filter((r) => area(r) > 25);

const inside = (p: number[], r: Ring) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};

// ทำเส้นเขตให้คดเคี้ยวแบบแผนที่วาดมือ โดยเพื่อนบ้านสองฝั่งได้เส้นเดียวกันเสมอ
function roughen(a: number[], b: number[], out: number[][], depth = 0) {
  const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (len < 7 || depth > 5) { out.push(b); return; }
  const flip = a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  const [p, q] = flip ? [b, a] : [a, b];
  const n = (hash(`${r1(p[0])},${r1(p[1])},${r1(q[0])},${r1(q[1])}`) - 0.5) * 0.3;
  const m = [r1((p[0] + q[0]) / 2 + (q[1] - p[1]) * n), r1((p[1] + q[1]) / 2 - (q[0] - p[0]) * n)];
  roughen(a, m, out, depth + 1);
  roughen(m, b, out, depth + 1);
}
const rough = (r: Ring): Pt[] => {
  const pts = r.slice(0, -1).map((p) => [r1(p[0]), r1(p[1])]);
  const out: number[][] = [];
  pts.forEach((p, i) => roughen(p, pts[(i + 1) % pts.length], out));
  return out.map(([x, y]) => ({ x, y }));
};

const landXY = land.map((s) => px([s.lon, s.lat])), seaXY = sea.map((s) => px([s.lon, s.lat]));
/** ผืนดินของแต่ละเมือง เมืองคนละผืนไม่แบ่งเขตกัน จึงมีแต่ทางทะเลเชื่อมถึงกัน */
const ground = landXY.map((p, i) => { const g = lands.findIndex((r) => inside(p, r)); if (g < 0) console.warn('ไม่อยู่บนแผ่นดิน:', land[i].name); return Math.max(0, g); });
const parts = lands.map((ring, g) => { const at = land.map((_, i) => i).filter((i) => ground[i] === g), D = Delaunay.from(at.map((i) => landXY[i])); return { ring, at, D, V: D.voronoi([0, 0, W, H]), find: (x: number, y: number) => at[D.find(x, y)] }; });
const dry = (p: number[]) => lands.some((r) => inside(p, r));
const seaD = Delaunay.from(seaXY), seaV = seaD.voronoi([0, 0, W, H]);

const rivers = (JSON.parse(read(R.rivers)) as { name: string; line: number[][] }[]).map((r) => ({ name: r.name, line: r.line.map(px) }));

const polys: Pt[][] = land.map((s, i) => {
  const g = parts[ground[i]], own = pc.intersection([g.V.cellPolygon(g.at.indexOf(i)) as Ring], [g.ring]).map((p) => p[0] as Ring).sort((a, b) => area(b) - area(a));
  if (!inside(landXY[i], own[0])) console.warn('จุดเมืองอยู่นอกเขตของตัวเอง:', s.name);
  return rough(own[0]);
});

const edges: Edge[] = [];
const km = (a: Seed, b: Seed) => {
  const r = Math.PI / 180, la = a.lat * r, lb = b.lat * r;
  const h = Math.sin((lb - la) / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return Math.max(20, Math.round(2 * 6371 * Math.asin(Math.sqrt(h))));
};
const has = new Set<string>();
const add = (a: Seed, b: Seed, kind: Edge['kind']) => {
  const k = [a.id, b.id].sort().join() + kind;
  if (has.has(k) || a === b) return;
  has.add(k);
  edges.push({ a: a.id, b: b.id, kind, lengthKm: R.km === 1 ? km(a, b) : Math.max(20, Math.round(km(a, b) * R.km)) });
};
/** เดินสำรวจเส้นแบ่งเซลล์ร่วม แล้วนับว่าส่วนไหนอยู่บนบก (หรือในน้ำ) */
function shared(V: typeof seaV, i: number, j: number) {
  const A = V.cellPolygon(i) as Ring, B = new Set((V.cellPolygon(j) as Ring).map((p) => p.map((n) => n.toFixed(3)).join()));
  const c = A.slice(0, -1).filter((p) => B.has(p.map((n) => n.toFixed(3)).join()));
  if (c.length < 2) return { land: 0, water: 0 };
  let l = 0;
  for (let t = 0; t < 40; t++) if (dry([c[0][0] + ((c[1][0] - c[0][0]) * (t + 0.5)) / 40, c[0][1] + ((c[1][1] - c[0][1]) * (t + 0.5)) / 40])) l++;
  const len = Math.hypot(c[0][0] - c[1][0], c[0][1] - c[1][1]);
  return { land: (len * l) / 40, water: (len * (40 - l)) / 40 };
}
for (const { at, D, V } of parts) at.forEach((i, x) => { for (const y of D.neighbors(x)) if (x < y && shared(V, x, y).land > 5)
  add(land[i], land[at[y]], land[i].t === 'mountain' && land[at[y]].t === 'mountain' ? 'pass' : 'land'); });
sea.forEach((s, i) => { for (const j of seaD.neighbors(i)) if (i < j && shared(seaV, i, j).water > 10) add(s, sea[j], 'sea'); });
// จังหวัดติดทะเล: ไล่ตามแนวชายฝั่งจริง
const coastal = new Map<string, number>();
for (const { ring, find } of parts) for (let i = 0; i < ring.length - 1; i++) {
  const [a, b] = [ring[i], ring[i + 1]], n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 4));
  for (let t = 0; t < n; t++) {
    const p = [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n];
    if (p[0] < 3 || p[1] < 3 || p[0] > W - 3 || p[1] > H - 3) continue;
    const k = `${find(p[0], p[1])},${seaD.find(p[0], p[1])}`;
    coastal.set(k, (coastal.get(k) ?? 0) + 1);
  }
}
for (const [k, n] of coastal) if (n >= 3) { const [i, j] = k.split(',').map(Number); add(land[i], sea[j], 'sea'); }
// ลำน้ำ: จังหวัดที่แม่น้ำสายเดียวกันไหลผ่านต่อเนื่องกัน
const riverside = new Set<number>();
for (const { line } of rivers) {
  let prev = -1;
  for (let i = 0; i < line.length - 1; i++) for (let t = 0; t < 4; t++) {
    const p = [line[i][0] + ((line[i + 1][0] - line[i][0]) * t) / 4, line[i][1] + ((line[i + 1][1] - line[i][1]) * t) / 4];
    const g = parts.find((x) => inside(p, x.ring));
    if (!g) { prev = -1; continue; }
    const c = g.find(p[0], p[1]);
    riverside.add(c);
    if (prev >= 0 && prev !== c) add(land[prev], land[c], 'river');
    prev = c;
  }
}

const RES: Record<Terrain, ResourceKey[][]> = {
  lowland: [['rice', 'timber'], ['rice', 'forestGoods'], ['rice', 'iron']],
  forest: [['timber', 'forestGoods'], ['forestGoods', 'timber'], ['timber', 'rice'], ['timber', 'iron']],
  mountain: [['iron', 'timber'], ['iron', 'forestGoods'], ['timber', 'iron']],
  coast: [['rice', 'forestGoods'], ['forestGoods', 'rice'], ['timber', 'rice']],
  sea: [['rice', 'rice']],
};
const perK: Record<string, Record<string, number>> = {};
const provinces: Province[] = [...land.map((s, i): Province => {
  const c = landXY[i], opts = RES[s.t], n = (perK[s.k ?? `-${i % 9}`] ??= {});
  // หมุนเวียนคู่ทรัพยากรในอาณาจักรเดียวกันให้ทุกฝ่ายมีของครบใกล้เคียงกัน
  const pick = opts[(n[s.t] = (n[s.t] ?? -1) + 1) % opts.length];
  const pop = (s.pts === 10 ? 24000 : s.pts === 5 ? 12000 : 5000) + Math.round(hash(s.name) * 30) * 100;
  return {
    id: s.id, name: s.name, terrain: s.t, center: { x: r1(c[0]), y: r1(c[1]) }, polygon: polys[i],
    resources: pick as [ResourceKey, ResourceKey], basePop: pop, points: s.pts as Province['points'],
    ...(s.pts === 10 ? { isCapitalOf: s.k as Province['isCapitalOf'] } : {}), ...(s.k ? { coreOf: s.k as Province['coreOf'] } : {}),
    riverside: riverside.has(i), floodable: s.t === 'lowland' && riverside.has(i),
  };
}), ...sea.map((s, i): Province => ({
  id: s.id, name: s.name, terrain: 'sea', center: { x: r1(seaXY[i][0]), y: r1(seaXY[i][1]) },
  polygon: (seaV.cellPolygon(i) as Ring).slice(0, -1).map(([x, y]) => ({ x: r1(x), y: r1(y) })),
  resources: ['rice', 'rice'], basePop: 0, points: 1, riverside: false, floodable: false,
}))];

const port = ([id, name, p]: Region['ports'][number]) => ({ id, name, seaProvinceId: sea.find((s) => s.name === p)!.id });
const toPt = ([x, y]: number[]): Pt => ({ x: r1(x), y: r1(y) });
const map: MapDef = {
  id: R.id, width: W, height: H, provinces, edges,
  foreignPorts: R.ports.map(port),
  kingdoms: R.kingdoms,
  decor: {
    rivers: rivers.map((r) => ({ name: r.name, line: r.line.filter((p, i, a) => i === 0 || i === a.length - 1 || i % 2 === 0).filter((p) => p[0] >= -5 && p[1] >= -5 && p[0] <= W + 5).map(toPt) })).filter((r) => r.line.length > 1),
    islands: islands.map((r) => r.map(toPt)),
  },
};
loadMap(map);
writeFileSync(new URL(`../packages/shared/src/maps/${R.id}.json`, import.meta.url), JSON.stringify(map));
const cnt = (f: (p: Province) => boolean) => provinces.filter(f).length;
const mean = edges.filter((e) => e.kind === 'land').reduce((n, e, _, a) => n + e.lengthKm / a.length, 0);
console.log(`${R.id}: จังหวัด ${provinces.length} (บก ${land.length} ทะเล ${sea.length}) ริมน้ำ ${cnt((p) => p.riverside)} น้ำท่วม ${cnt((p) => p.floodable)} เส้นทาง`,
  Object.entries(edges.reduce<Record<string, number>>((a, e) => ((a[e.kind] = (a[e.kind] ?? 0) + 1), a), {})), `${W}x${H} ทางบกเฉลี่ย ${Math.round(mean)} กม. คะแนนรวม ${provinces.reduce((n, p) => n + (p.terrain === 'sea' ? 0 : p.points), 0)}`);
}
