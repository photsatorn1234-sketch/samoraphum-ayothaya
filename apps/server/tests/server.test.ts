import { mkdtemp } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyDelta, type PlayerView, type ViewDelta } from 'shared';
import { io, type Socket } from 'socket.io-client';
import { afterEach, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';

let stop: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const f of stop.reverse()) await f(); stop = []; });
const boot = async (dataDir: string, clock: { t: number }) => {
  const s = await createApp({ dataDir, origins: ['http://localhost:5173'], now: () => clock.t, tickMs: 1e8, snapshotMs: 1e8 });
  await s.app.listen({ port: 0 });
  const url = `http://localhost:${(s.app.server.address() as AddressInfo).port}`;
  const call = async (path: string, token?: string, body?: unknown) => { const r = await fetch(url + path, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, json: await r.json() }; };
  return { ...s, url, call };
};
const join2 = (url: string, token: string, gameId: string) => new Promise<{ s: Socket; view: () => PlayerView; deltas: () => number }>((res, rej) => {
  const s = io(url, { auth: { token, gameId }, transports: ['websocket'], reconnection: false }); let v: PlayerView, n = 0;
  s.on('snapshot', (m: { view: PlayerView }) => { v = m.view; res({ s, view: () => v, deltas: () => n }); });
  s.on('delta', (m: { delta: ViewDelta }) => { v = applyDelta(v, m.delta); n++; });
  s.on('connect_error', rej); stop.push(async () => { s.close(); });
});
const send = (s: Socket, c: object) => s.timeout(3000).emitWithAck('command', c) as Promise<{ ok: boolean; error?: string }>;
const setup = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'samo-')), clock = { t: 1_800_000_000_000 }, s = await boot(dir, clock);
  const [a, b, c] = await Promise.all(['หนึ่ง', 'สอง', 'สาม'].map(async (name) => (await s.call('/auth/guest', undefined, { name })).json.token as string));
  const game = (await s.call('/games', a, { name: 'ห้องทดสอบ', speed: 8, maxPlayers: 4, kingdomId: 'ayu' })).json;
  return { dir, clock, s, a, b, c, id: game.id as string };
};
it('ตั้งห้อง เข้าร่วม เริ่ม และกันคนนอก', async () => {
  const { s, a, b, c, id } = await setup(); stop.push(s.close);
  expect((await s.call('/games')).status).toBe(401);
  expect((await s.call(`/games/${id}/join`, b, { kingdomId: 'ayu' })).status).toBe(409);
  expect((await s.call(`/games/${id}/join`, b, { kingdomId: 'xxx' })).status).toBe(400);
  expect((await s.call(`/games/${id}/join`, b, { kingdomId: 'hon' })).status).toBe(200);
  expect((await s.call(`/games/${id}/start`, b, { x: 1 })).status).toBe(403);
  expect((await s.call(`/games/${id}/start`, a, { x: 1 })).json.status).toBe('running');
  await expect(join2(s.url, c, id)).rejects.toThrow('unauthorized');
  await expect(join2(s.url, 'bad', id)).rejects.toThrow('unauthorized');
});
it('คำสั่งซ้ำทำครั้งเดียว ไม่รั่วข้อมูลศัตรู delta ตรงกับ view จริง และจำกัดความถี่', async () => {
  const { s, a, b, id, clock } = await setup(); stop.push(s.close);
  await s.call(`/games/${id}/join`, b, { kingdomId: 'pat' }); await s.call(`/games/${id}/start`, a, { x: 1 });
  const p1 = await join2(s.url, a, id), p2 = await join2(s.url, b, id), me = p1.view().me, foe = p2.view().me;
  expect(p1.view().players[foe].stock.coin).not.toBe(p2.view().players[foe].stock.coin);
  const cmd = { cmdId: 'abcdefgh-1', type: 'recruit', provinceId: p1.view().players[me].capital, unit: 'levy', count: 1 };
  expect(await send(p1.s, cmd)).toEqual({ ok: true }); expect(await send(p1.s, cmd)).toEqual({ ok: true });
  expect(s.rooms.get(id)!.state!.provinces[cmd.provinceId].recruits).toHaveLength(1);
  // สั่งแทนเมืองคนอื่นไม่ได้
  expect((await send(p2.s, { ...cmd, cmdId: 'abcdefgh-2' })).ok).toBe(false);
  expect((await send(p1.s, { cmdId: 'abcdefgh-3', type: 'cheat' })).ok).toBe(false);
  clock.t += 3 * 3600_000; s.tick(); await send(p1.s, { cmdId: 'abcdefgh-4', type: 'cheat' });
  expect(p1.deltas()).toBeGreaterThan(0);
  expect(p1.view()).toEqual(JSON.parse(JSON.stringify(s.rooms.get(id)!.view(me))));
  clock.t += 2000;
  const many = await Promise.all(Array.from({ length: 15 }, (_, i) => send(p1.s, { cmdId: `flood-${i}-xx`, type: 'cheat' })));
  expect(many.filter((x) => x.error?.startsWith('สั่งเร็ว'))).toHaveLength(5);
});
it('เครื่องดับแล้วเปิดใหม่ เล่นบันทึกคำสั่งซ้ำได้ state เดิม', async () => {
  const { s, a, id, clock, dir } = await setup();
  await s.call(`/games/${id}/start`, a, { x: 1 });
  const p = await join2(s.url, a, id), cap = p.view().players[p.view().me].capital;
  clock.t += 3600_000;
  expect(await send(p.s, { cmdId: 'restart-1', type: 'recruit', provinceId: cap, unit: 'levy', count: 2 })).toEqual({ ok: true });
  clock.t += 2 * 3600_000; s.tick();
  const before = JSON.parse(JSON.stringify(s.rooms.get(id)!.state));
  await new Promise((r) => setTimeout(r, 200)); // จำลองไฟดับ: เปิดเซิร์ฟเวอร์ตัวที่สองโดยไม่ปิดตัวแรก จึงไม่มี snapshot ใหม่
  const t = await boot(dir, clock); stop.push(t.close); stop.push(s.close);
  t.tick();
  expect(JSON.parse(JSON.stringify(t.rooms.get(id)!.state))).toEqual(before);
  expect((await t.call('/games', a)).json).toHaveLength(1);
});
