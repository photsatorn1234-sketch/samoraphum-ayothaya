import { z } from 'zod';
import type { Edge, MapDef, Province, ProvinceId, EdgeKind } from '../types/index.ts';

const pt = z.object({ x: z.number(), y: z.number() });
const res = z.enum(['rice', 'timber', 'iron', 'elephant', 'gunpowder', 'forestGoods', 'coin']);
const kid = z.enum(['ayu', 'hon', 'ava', 'lan', 'lxg', 'kam', 'nst', 'pat', 'mug', 'raj', 'guj', 'ahm', 'gol', 'vij', 'ben', 'slk']);
const mapSchema = z.object({
  id: z.string(), width: z.number(), height: z.number(),
  provinces: z.array(z.object({
    id: z.string(), name: z.string(), terrain: z.enum(['lowland', 'forest', 'mountain', 'coast', 'sea']), center: pt, polygon: z.array(pt).min(3),
    resources: z.tuple([res, res]), basePop: z.number(), points: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(5), z.literal(10)]),
    isCapitalOf: kid.optional(), coreOf: kid.optional(), riverside: z.boolean(), floodable: z.boolean(),
  })),
  edges: z.array(z.object({ a: z.string(), b: z.string(), kind: z.enum(['land', 'river', 'sea', 'pass']), lengthKm: z.number().positive() })),
  foreignPorts: z.array(z.object({ id: z.enum(['china', 'japan', 'malacca', 'india']), name: z.string(), seaProvinceId: z.string() })),
  kingdoms: z.array(kid),
  decor: z.object({ rivers: z.array(z.object({ name: z.string(), line: z.array(pt) })), islands: z.array(z.array(pt)) }).optional(),
});

export type MapIndex = {
  def: MapDef; byId: Record<ProvinceId, Province>; adj: Record<ProvinceId, { to: ProvinceId; edge: Edge }[]>;
  hops: (from: ProvinceId) => Record<ProvinceId, number>;
};

/** ตรวจแผนที่แล้วสร้างดัชนี โยน error ถ้าเส้นทางชี้ผิดหรือกราฟไม่ต่อกัน */
export function loadMap(json: unknown): MapIndex {
  const def = mapSchema.parse(json) as MapDef;
  const byId: MapIndex['byId'] = {}, adj: MapIndex['adj'] = {};
  for (const p of def.provinces) {
    if (byId[p.id]) throw new Error(`จังหวัดซ้ำ: ${p.id}`);
    if (p.terrain === 'sea' && (p.coreOf || p.isCapitalOf)) throw new Error(`เขตทะเลมีเจ้าของ: ${p.id}`);
    byId[p.id] = p; adj[p.id] = [];
  }
  for (const e of def.edges) {
    if (!byId[e.a] || !byId[e.b]) throw new Error(`เส้นทางชี้จังหวัดที่ไม่มีจริง: ${e.a}-${e.b}`);
    adj[e.a].push({ to: e.b, edge: e }); adj[e.b].push({ to: e.a, edge: e });
  }
  for (const f of def.foreignPorts) if (byId[f.seaProvinceId]?.terrain !== 'sea') throw new Error(`ท่าค้าต้องอยู่ในทะเล: ${f.id}`);
  const cache = new Map<string, Record<string, number>>();
  const hops = (from: ProvinceId) => {
    let d = cache.get(from);
    if (!d) {
      d = { [from]: 0 };
      const q = [from];
      for (let i = 0; i < q.length; i++) for (const { to } of adj[q[i]]) if (d[to] === undefined) { d[to] = d[q[i]] + 1; q.push(to); }
      cache.set(from, d);
    }
    return d;
  };
  const lost = def.provinces.filter((p) => hops(def.provinces[0].id)[p.id] === undefined);
  if (lost.length) throw new Error(`แผนที่ไม่ต่อกัน: ${lost.map((p) => p.name).join(', ')}`);
  return { def, byId, adj, hops };
}
export const neighbors = (m: MapIndex, id: ProvinceId, kinds?: EdgeKind[]) =>
  [...new Set(m.adj[id].filter((n) => !kinds || kinds.includes(n.edge.kind)).map((n) => n.to))];
export const hopDistance = (m: MapIndex, a: ProvinceId, b: ProvinceId) => m.hops(a)[b] ?? Infinity;
