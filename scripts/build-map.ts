/**
 * สร้าง MapDef จากรายชื่อจังหวัด (data/provinces.txt) + แนวชายฝั่งและแม่น้ำ Natural Earth (public domain)
 * ใช้: pnpm build:map
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Delaunay } from 'd3-delaunay';
import pcModule from 'polygon-clipping';
import { loadMap } from '../packages/shared/src/rules/map.ts';
import type { Edge, MapDef, Province, ResourceKey, Terrain, Pt } from '../packages/shared/src/types/index.ts';

const pc = ((pcModule as unknown as { default?: typeof pcModule }).default ?? pcModule) as typeof pcModule;
const dir = new URL('./data/', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, dir), 'utf8');

const LON0 = 92, LON1 = 111, LAT0 = 3.9, LAT1 = 24.7, SCALE = 90;
const kx = Math.cos((14 * Math.PI) / 180) * SCALE;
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
const seeds: Seed[] = read('provinces.txt').split('\n').filter((l) => l && !l.startsWith('#')).map((l, i) => {
  const [name, lon, lat, t, k, pts] = l.split('|');
  return { id: `p${String(i + 1).padStart(3, '0')}`, name, lon: +lon, lat: +lat, t: T[t], k: k === '-' ? undefined : k, pts: +pts };
});
const land = seeds.filter((s) => s.t !== 'sea'), sea = seeds.filter((s) => s.t === 'sea');

type Ring = [number, number][];
const landRings = (JSON.parse(read('land-crop.json')) as number[][][]).map((r) => r.map(px) as Ring);
const box: Ring = [[0, 0], [W, 0], [W, H], [0, H], [0, 0]];
const area = (r: Ring) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const clipped = landRings.flatMap((r) => pc.intersection([r], [box]).map((p) => p[0] as Ring)).sort((a, b) => area(b) - area(a));
const main = clipped[0];
const islands = clipped.slice(1).filter((r) => area(r) > 25);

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
land.forEach((s, i) => { if (!inside(landXY[i], main)) console.warn('ไม่อยู่บนแผ่นดิน:', s.name); });
const landD = Delaunay.from(landXY), seaD = Delaunay.from(seaXY);
const landV = landD.voronoi([0, 0, W, H]), seaV = seaD.voronoi([0, 0, W, H]);

const rivers = (JSON.parse(read('rivers-crop.json')) as { name: string; line: number[][] }[]).map((r) => ({ name: r.name, line: r.line.map(px) }));

const polys: Pt[][] = land.map((s, i) => {
  const parts = pc.intersection([landV.cellPolygon(i) as Ring], [main]).map((p) => p[0] as Ring);
  const own = parts.sort((a, b) => area(b) - area(a));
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
  edges.push({ a: a.id, b: b.id, kind, lengthKm: km(a, b) });
};
/** เดินสำรวจเส้นแบ่งเซลล์ร่วม แล้วนับว่าส่วนไหนอยู่บนบก (หรือในน้ำ) */
function shared(V: typeof landV, i: number, j: number) {
  const A = V.cellPolygon(i) as Ring, B = new Set((V.cellPolygon(j) as Ring).map((p) => p.map((n) => n.toFixed(3)).join()));
  const c = A.slice(0, -1).filter((p) => B.has(p.map((n) => n.toFixed(3)).join()));
  if (c.length < 2) return { land: 0, water: 0 };
  let l = 0;
  for (let t = 0; t < 40; t++) if (inside([c[0][0] + ((c[1][0] - c[0][0]) * (t + 0.5)) / 40, c[0][1] + ((c[1][1] - c[0][1]) * (t + 0.5)) / 40], main)) l++;
  const len = Math.hypot(c[0][0] - c[1][0], c[0][1] - c[1][1]);
  return { land: (len * l) / 40, water: (len * (40 - l)) / 40 };
}
land.forEach((s, i) => { for (const j of landD.neighbors(i)) if (i < j && shared(landV, i, j).land > 5)
  add(s, land[j], s.t === 'mountain' && land[j].t === 'mountain' ? 'pass' : 'land'); });
sea.forEach((s, i) => { for (const j of seaD.neighbors(i)) if (i < j && shared(seaV, i, j).water > 10) add(s, sea[j], 'sea'); });
// จังหวัดติดทะเล: ไล่ตามแนวชายฝั่งจริง
const coastal = new Map<string, number>();
for (let i = 0; i < main.length - 1; i++) {
  const [a, b] = [main[i], main[i + 1]], n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 4));
  for (let t = 0; t < n; t++) {
    const p = [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n];
    if (p[0] < 3 || p[1] < 3 || p[0] > W - 3 || p[1] > H - 3) continue;
    const k = `${landD.find(p[0], p[1])},${seaD.find(p[0], p[1])}`;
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
    if (!inside(p, main)) { prev = -1; continue; }
    const c = landD.find(p[0], p[1]);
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

const port = (id: 'china' | 'japan' | 'malacca' | 'india', name: string, p: string) => ({ id, name, seaProvinceId: sea.find((s) => s.name === p)!.id });
const toPt = ([x, y]: number[]): Pt => ({ x: r1(x), y: r1(y) });
const map: MapDef = {
  id: 'ayothaya-full', width: W, height: H, provinces, edges,
  foreignPorts: [port('china', 'จีน', 'ท่าค้าจีน'), port('japan', 'ญี่ปุ่น', 'ท่าค้าญี่ปุ่น'), port('malacca', 'มะละกา', 'ท่าค้ามะละกา'), port('india', 'อินเดีย', 'ท่าค้าอินเดีย')],
  kingdoms: ['ayu', 'hon', 'ava', 'lan', 'lxg', 'kam', 'nst', 'pat'],
  decor: {
    rivers: rivers.map((r) => ({ name: r.name, line: r.line.filter((p, i, a) => i === 0 || i === a.length - 1 || i % 2 === 0).filter((p) => p[0] >= -5 && p[1] >= -5 && p[0] <= W + 5).map(toPt) })).filter((r) => r.line.length > 1),
    islands: islands.map((r) => r.map(toPt)),
  },
};
loadMap(map);
writeFileSync(new URL('../packages/shared/src/maps/ayothaya-full.json', import.meta.url), JSON.stringify(map));
const cnt = (f: (p: Province) => boolean) => provinces.filter(f).length;
console.log(`จังหวัด ${provinces.length} (บก ${land.length} ทะเล ${sea.length}) ริมน้ำ ${cnt((p) => p.riverside)} น้ำท่วม ${cnt((p) => p.floodable)} เส้นทาง`,
  Object.entries(edges.reduce<Record<string, number>>((a, e) => ((a[e.kind] = (a[e.kind] ?? 0) + 1), a), {})), `${W}x${H}`);
