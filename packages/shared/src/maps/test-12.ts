import type { Edge, MapDef, Province, ResourceKey, Terrain } from '../types/index.ts';
/** แผนที่เล็กสำหรับเทสต์: 12 จังหวัด 2 อาณาจักร (ayu ซ้าย, hon ขวา) มีลำน้ำ ทะเล และช่องเขา */
const P = (id: string, x: number, y: number, terrain: Terrain, r: [ResourceKey, ResourceKey], more: Partial<Province> = {}): Province => ({
  id, name: id, terrain, center: { x, y }, polygon: [{ x: x - 40, y: y - 40 }, { x: x + 40, y: y - 40 }, { x: x + 40, y: y + 40 }, { x: x - 40, y: y + 40 }],
  resources: r, basePop: 5000, points: 2, riverside: false, floodable: false, ...more,
});
const E = (a: string, b: string, kind: Edge['kind'] = 'land', lengthKm = 80): Edge => ({ a, b, kind, lengthKm });
export const test12: MapDef = {
  id: 'test-12', width: 480, height: 400, kingdoms: ['ayu', 'hon'], foreignPorts: [{ id: 'china', name: 'จีน', seaProvinceId: 's2' }],
  provinces: [
    P('a1', 40, 40, 'lowland', ['rice', 'timber'], { isCapitalOf: 'ayu', coreOf: 'ayu', points: 10, basePop: 24000, riverside: true, floodable: true }),
    P('a2', 120, 40, 'forest', ['timber', 'forestGoods'], { coreOf: 'ayu' }),
    P('a3', 40, 120, 'lowland', ['rice', 'iron'], { coreOf: 'ayu', riverside: true, floodable: true }),
    P('a4', 40, 200, 'coast', ['rice', 'forestGoods'], { coreOf: 'ayu' }),
    P('f1', 200, 40, 'lowland', ['rice', 'timber'], { points: 5 }),
    P('f2', 200, 120, 'mountain', ['iron', 'timber'], { points: 1 }),
    P('b1', 360, 40, 'lowland', ['rice', 'iron'], { isCapitalOf: 'hon', coreOf: 'hon', points: 10, basePop: 24000 }),
    P('b2', 280, 40, 'forest', ['timber', 'forestGoods'], { coreOf: 'hon' }),
    P('b3', 280, 120, 'mountain', ['iron', 'timber'], { coreOf: 'hon' }),
    P('b4', 360, 120, 'coast', ['rice', 'forestGoods'], { coreOf: 'hon' }),
    P('s1', 120, 280, 'sea', ['rice', 'rice'], { basePop: 0, points: 0 }),
    P('s2', 280, 280, 'sea', ['rice', 'rice'], { basePop: 0, points: 0 }),
  ],
  // a1-a3 เชื่อมกันทางน้ำเท่านั้น
  edges: [E('a1', 'a2'), E('a1', 'a3', 'river'), E('a2', 'a3'), E('a3', 'a4'), E('a2', 'f1'), E('f1', 'f2'), E('a3', 'f2'), E('f1', 'b2'), E('f2', 'b3', 'pass'), E('b2', 'b1'), E('b2', 'b3'), E('b3', 'b4'), E('b1', 'b4'), E('a4', 's1', 'sea', 120), E('s1', 's2', 'sea', 120), E('s2', 'b4', 'sea', 120)],
};
