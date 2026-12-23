/** วาดรูปสรุปรอบ 1080x1350 ในเครื่องผู้เล่น ไม่ส่งข้อมูลออกไปไหน */
import { FEATS, KINGDOMS, provincesOf, ranking, th, toGameDay, type PlayerView } from 'shared';
import { paintBase, paintPolitical } from './map/paint.ts';
import type { Medals } from './medals.ts';
import { map } from './store.ts';

const W = 1080, H = 1350, GOLD = '#f6d26b', IVORY = '#f7ebd0', MUTE = '#d0b299', LAC = '#3a1013';
const LEVEL = { easy: 'ง่าย', normal: 'ปานกลาง', hard: 'ยาก' } as const, METAL = { 1: '#c98654', 2: '#dfe3e6', 3: GOLD } as const;
export function headline(v: PlayerView) {
  const me = v.players[v.me], k = th.kingdom[me.kingdom], won = v.result?.winners.includes(v.me), place = ranking(v).findIndex((r) => r.player === v.me) + 1, day = v.result?.day ?? toGameDay(me.eliminatedAt ?? v.time);
  return { won: !!won, title: won ? `${k}ครองแผ่นดิน` : me.eliminatedAt !== undefined ? `${k}สิ้นอำนาจ` : `${k}จบอันดับที่ ${place}`, day, sub: `${won ? 'ชนะใน' : 'ยืนหยัดได้'} ${day} วัน ระดับ${LEVEL[v.startedDifficulty]}${v.pace ? ' รอบสั้น' : ''}` };
}
export const caption = (v: PlayerView) => { const h = headline(v); return `${h.title} ใน ${h.day} วัน เล่นสมรภูมิอโยธยาได้ฟรีที่`; };
export const newMedals = (m: Medals, since: number) => FEATS.filter((f) => m[f.id] && m[f.id].at >= since).sort((a, b) => b.tier - a.tier);

export async function drawResult(v: PlayerView, medals: Medals, since: number): Promise<Blob> {
  await Promise.all([document.fonts.load('700 80px Charm', 'กA1'), document.fonts.load('700 34px Sarabun', 'กA1'), document.fonts.load('400 34px Sarabun', 'กA1')]);
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!, d = map.def, me = v.players[v.me], h = headline(v), t = me.tally;
  cv.width = W; cv.height = H; c.fillStyle = LAC; c.fillRect(0, 0, W, H);
  // แผนที่: เปิดหมอกทั้งหมดเพราะรอบจบแล้ว
  const clear: PlayerView = { ...v, provinces: Object.fromEntries(Object.entries(v.provinces).map(([k, p]) => [k, { ...p, hidden: undefined }])) };
  const land = document.createElement('canvas'), top = document.createElement('canvas'); for (const x of [land, top]) { x.width = d.width; x.height = d.height; }
  paintBase(land.getContext('2d')!, d); paintPolitical(top.getContext('2d')!, d, clear);
  const mh = 690, s = Math.max(W / d.width, mh / d.height), own = provincesOf(v, v.me).map((p) => map.byId[p.id].center), mid = own.length ? own : [map.byId[me.capital].center];
  const sw = W / s, sh = mh / s, cx = mid.reduce((n, p) => n + p.x, 0) / mid.length, cy = mid.reduce((n, p) => n + p.y, 0) / mid.length, sx = Math.min(d.width - sw, Math.max(0, cx - sw / 2)), sy = Math.min(d.height - sh, Math.max(0, cy - sh / 2));
  for (const x of [land, top]) c.drawImage(x, sx, sy, sw, sh, 0, 0, W, mh);
  const fade = c.createLinearGradient(0, mh - 200, 0, mh); fade.addColorStop(0, 'rgba(58,16,19,0)'); fade.addColorStop(1, LAC); c.fillStyle = fade; c.fillRect(0, mh - 200, W, 200);
  const say = (x: string, px: number, y: number, size: number, color: string, font = '700', face = 'Sarabun', max = W - 128) => { let z = size; do { c.font = `${font} ${z}px ${face}`; z -= 2; } while (c.measureText(x).width > max && z > 18); c.fillStyle = color; c.fillText(x, px, y); };
  c.textAlign = 'center';
  c.fillStyle = KINGDOMS[me.kingdom].color; c.beginPath(); c.arc(W / 2, 655, 40, 0, 7); c.fill(); c.lineWidth = 6; c.strokeStyle = GOLD; c.stroke();
  c.fillStyle = GOLD; c.beginPath(); c.moveTo(W / 2, 628); c.bezierCurveTo(W / 2 + 3, 650, W / 2 + 14, 655, W / 2 + 16, 676); c.lineTo(W / 2 - 16, 676); c.bezierCurveTo(W / 2 - 14, 655, W / 2 - 3, 650, W / 2, 628); c.fill();
  say(h.title, W / 2, 805, 88, GOLD, '700', 'Charm'); say(h.sub, W / 2, 880, 34, IVORY, '400');
  const boxes: [string, string][] = [[String(provincesOf(v, v.me).length), 'เมืองที่ครอง'], [String(t?.taken ?? 0), 'เมืองที่ยึดได้'], [String(t?.won ?? 0), 'ศึกที่ชนะ'], [String(me.points), 'คะแนนอำนาจ']];
  boxes.forEach(([n, l], i) => { const x = 64 + (i + 0.5) * ((W - 128) / 4); say(n, x, 974, 68, IVORY, '700', 'Sarabun', 220); say(l, x, 1014, 27, MUTE, '400', 'Sarabun', 220); });
  c.strokeStyle = 'rgba(226,176,74,.4)'; c.lineWidth = 2; c.beginPath(); c.moveTo(64, 1048); c.lineTo(W - 64, 1048); c.stroke();
  if (t?.best) say(`แม่ทัพคู่ใจ ${t.best.name} ชนะ ${t.best.wins} ศึก`, W / 2, 1104, 36, IVORY);
  const list = newMedals(medals, since).slice(0, 3), y = t?.best ? 1168 : 1130, col = (W - 128) / Math.max(1, list.length);
  list.forEach((f, i) => { const x = 64 + (i + 0.5) * col; c.fillStyle = METAL[f.tier]; c.beginPath(); c.arc(x, y - 6, 17, 0, 7); c.fill(); c.lineWidth = 4; c.strokeStyle = 'rgba(44,12,14,.55)'; c.stroke(); say(th.feat[f.id][0], x, y + 48, 30, GOLD, '700', 'Sarabun', col - 20); });
  c.fillStyle = '#4d181a'; c.fillRect(0, H - 104, W, 104); c.fillStyle = '#e2b04a'; c.fillRect(0, H - 106, W, 3);
  c.textAlign = 'left'; say('สมรภูมิอโยธยา', 64, H - 36, 40, GOLD, '700', 'Charm', 400); c.textAlign = 'right'; say(`เล่นฟรี ${location.host}`, W - 64, H - 42, 28, IVORY, '400', 'Sarabun', 540);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('วาดรูปไม่สำเร็จ'))), 'image/png'));
}
