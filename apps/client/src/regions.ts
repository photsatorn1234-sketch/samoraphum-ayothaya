/** แผนที่ที่เลือกเล่นได้ แผนที่แรกอยู่ในตัวเกม ที่เหลือโหลดเมื่อเลือก id ตรงกับ GameState.mapId ในเซฟ */
import { loadMap, type KingdomId, type MapIndex } from 'shared';
import home from 'shared/maps/ayothaya-full.json';

export type Region = { id: string; name: string; lead: string; first: KingdomId; load: () => Promise<unknown> };
export const REGIONS: Region[] = [
  { id: 'ayothaya-full', name: 'สุวรรณภูมิ', first: 'ayu', load: () => Promise.resolve(home), lead: 'ปกครองหนึ่งในแปดอาณาจักรแห่งลุ่มเจ้าพระยา อิรวดี และโขง เลี้ยงทัพด้วยข้าว รักษาขวัญราษฎร และยกทัพให้ทันก่อนน้ำหลาก' },
  { id: 'india', name: 'ชมพูทวีป', first: 'mug', load: () => import('shared/maps/india.json').then((m) => m.default), lead: 'ปกครองหนึ่งในแปดอาณาจักรแห่งชมพูทวีป ตั้งแต่ทะเลทรายราชปุต ที่ราบคงคา ถึงเกาะลังกา คุมแม่น้ำ คุมท่าเรือ และรวมแผ่นดินก่อนใคร' },
];
export const HOME = loadMap(home);
const loaded = new Map<string, MapIndex>([[REGIONS[0].id, HOME]]);
export const regionOf = (id: string) => REGIONS.find((r) => r.id === id);
/** โยน error เมื่อไม่รู้จักแผนที่หรือโหลดไม่ได้ ผู้เรียกเป็นคนบอกผู้เล่น */
export async function fetchMap(id: string): Promise<MapIndex> {
  const old = loaded.get(id), r = regionOf(id);
  if (old) return old;
  if (!r) throw new Error('ไม่รู้จักแผนที่นี้');
  const m = loadMap(await r.load()); loaded.set(id, m);
  return m;
}
