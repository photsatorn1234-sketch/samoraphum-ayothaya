import { PGlite } from '@electric-sql/pglite';
import type { PlayerView } from 'shared';
import { beforeAll, beforeEach, expect, it } from 'vitest';
import { createApi } from '../src/api.ts';
type Snap = { view: PlayerView; ack?: { ok: boolean; error?: string }; error?: string };
let db: PGlite; const clock = { t: 1_800_000_000_000 };
const boot = () => { const api = createApi(async (t, p) => (await db.query<Record<string, unknown>>(t, p)).rows, () => clock.t); return async (method: string, path: string, token?: string, body?: unknown) => { const r = await api({ method, path, token, ip: '1', body }); return { status: r.status, json: r.body as any }; }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
beforeAll(async () => { db = await PGlite.create(); });
beforeEach(async () => { clock.t += 1e9; await db.exec('drop table if exists users; drop table if exists rooms'); });
const setup = async () => {
  const c = boot(), [a, b, x] = await Promise.all(['หนึ่ง', 'สอง', 'สาม'].map(async (name) => (await c('POST', '/auth/guest', undefined, { name })).json.token as string));
  const id = (await c('POST', '/games', a, { name: 'ห้อง', speed: 8, maxPlayers: 4, kingdomId: 'ayu' })).json.id as string;
  return { c, a, b, x, id };
};
const cmd = (cmdId: string, c: object) => ({ cmdId, cmd: c });
it('ตั้งห้อง เข้าร่วม เริ่ม และกันคนนอก', async () => {
  const { c, a, b, x, id } = await setup();
  expect((await c('GET', '/games')).status).toBe(401);
  expect((await c('GET', '/games', x)).json).toHaveLength(1);
  expect((await c('POST', `/games/${id}/join`, b, { kingdomId: 'ayu' })).status).toBe(409);
  expect((await c('POST', `/games/${id}/join`, b, { kingdomId: 'xxx' })).status).toBe(400);
  expect((await c('POST', `/games/${id}/join`, b, { kingdomId: 'hon' })).status).toBe(200);
  expect((await c('GET', `/games/${id}/view`, a)).status).toBe(409);
  expect((await c('POST', `/games/${id}/start`, b)).status).toBe(403);
  expect((await c('POST', `/games/${id}/start`, a)).json.status).toBe('running');
  expect((await c('GET', `/games/${id}/view`, x)).status).toBe(403);
  expect((await c('POST', `/games/${id}/command`, x, cmd('abcdefgh', { type: 'cancelMove' }))).status).toBe(403);
  expect((await c('GET', '/games', x)).json).toHaveLength(0);
  expect((await c('GET', '/games/nope/view', a)).status).toBe(404);
});
it('แย่งอาณาจักรเดียวกันพร้อมกัน ได้คนเดียว', async () => {
  const { b, x, id } = await setup(), r = await Promise.all([boot()('POST', `/games/${id}/join`, b, { kingdomId: 'hon' }), boot()('POST', `/games/${id}/join`, x, { kingdomId: 'hon' })]);
  expect(r.map((q) => q.status).sort()).toEqual([200, 409]);
});
it('สั่งพร้อมกันจากหลาย instance ไม่หาย คำสั่งซ้ำทำครั้งเดียว และไม่เห็นข้อมูลศัตรู', async () => {
  const { c, a, b, id } = await setup();
  await c('POST', `/games/${id}/join`, b, { kingdomId: 'pat' }); await c('POST', `/games/${id}/start`, a);
  const va = ((await c('GET', `/games/${id}/view`, a)).json as Snap).view, vb = ((await c('GET', `/games/${id}/view`, b)).json as Snap).view, cap = va.players[va.me].capital;
  expect(va.players[vb.me].stock.coin).toBe(0); expect(vb.players[vb.me].stock.coin).toBeGreaterThan(0);
  const levy = (k: string, v: PlayerView) => cmd(k, { type: 'recruit', provinceId: v.players[v.me].capital, unit: 'levy', count: 1 });
  const r = await Promise.all([boot()('POST', `/games/${id}/command`, a, levy('same-cmd-1', va)), boot()('POST', `/games/${id}/command`, a, levy('same-cmd-1', va)), boot()('POST', `/games/${id}/command`, b, levy('other-cmd-1', vb))]);
  expect(r.map((x) => x.json.ack?.ok)).toEqual([true, true, true]);
  const now = ((await c('GET', `/games/${id}/view`, a)).json as Snap).view, nb = ((await c('GET', `/games/${id}/view`, b)).json as Snap).view;
  expect(now.provinces[cap].recruits).toHaveLength(1); expect(nb.provinces[vb.players[vb.me].capital].recruits).toHaveLength(1);
  expect(((await c('POST', `/games/${id}/command`, b, cmd('steal-cmd-1', { type: 'recruit', provinceId: cap, unit: 'levy', count: 1 }))).json as Snap).ack!.ok).toBe(false);
  expect(((await c('POST', `/games/${id}/command`, b, cmd('cheat-cmd-1', { type: 'cheat' }))).json as Snap).ack!.ok).toBe(false);
});
it('ไม่มีใครเรียกหลายวัน แล้วกลับมา โลกเดินต่อเท่ากับคนที่เรียกตลอด', async () => {
  const { c, a, id } = await setup(); await c('POST', `/games/${id}/start`, a);
  const t0 = clock.t, row = (await db.query<{ state: string; version: number }>('select state, version from rooms')).rows[0];
  // ผลลัพธ์จากการเดินทีละชั่วโมง โดยไม่บันทึกกลับ เทียบกับ instance ใหม่ที่ตามทีเดียว
  const read = createApi(async (q, p) => (await db.query<Record<string, unknown>>(q, p)).rows, () => clock.t);
  let step: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  for (let h = 1; h <= 6; h++) { clock.t = t0 + h * 3600_000; step = (await read({ method: 'GET', path: `/games/${id}/view`, token: a, ip: '1' })).body; }
  await db.query('update rooms set state = $1, version = $2', [row.state, row.version + 100]);
  const jump = (await boot()('GET', `/games/${id}/view`, a)).json;
  expect(jump.view.time).toBe(step.view.time); expect(jump.view.time).toBe(2880);
  expect(jump.view.provinces).toEqual(step.view.provinces); expect(jump.view.armies).toEqual(step.view.armies);
});
