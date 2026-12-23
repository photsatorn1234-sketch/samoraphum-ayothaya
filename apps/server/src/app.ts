import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyRequest } from 'fastify';
import { diffView, loadMap, type KingdomId, type PlayerView } from 'shared';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { Room } from './room.ts';

type User = { id: string; name: string };
type Ack = { ok: boolean; error?: string };
export type Options = { dataDir: string; origins: string[]; now?: () => number; tickMs?: number; snapshotMs?: number };
class Http extends Error { constructor(readonly statusCode: number, message: string) { super(message); } }
const map = loadMap(createRequire(import.meta.url)('shared/maps/ayothaya-full.json'));
const kingdom = z.string().refine((k): k is KingdomId => map.def.kingdoms.includes(k as KingdomId));
const hash = (t: string) => createHash('sha256').update(t).digest('hex');

export async function createApp(o: Options) {
  const now = o.now ?? Date.now, gamesDir = join(o.dataDir, 'games'), usersFile = join(o.dataDir, 'users.json');
  await mkdir(gamesDir, { recursive: true });
  const users = new Map<string, User>(Object.entries(JSON.parse(await readFile(usersFile, 'utf8').catch(() => '{}')) as Record<string, User>));
  const rooms = new Map<string, Room>();
  for (const id of await readdir(gamesDir)) { try { rooms.set(id, await Room.load(join(gamesDir, id), map, now)); } catch (e) { console.error('เปิดห้องไม่ได้', id, e); } }

  const app = Fastify({ bodyLimit: 16 * 1024 });
  await app.register(cors, { origin: o.origins });
  await app.register(rateLimit, { max: 240, timeWindow: '1 minute' });
  app.setErrorHandler((e: Error & { statusCode?: number }, _q, rep) => {
    const code = e instanceof z.ZodError ? 400 : e.statusCode ?? 500;
    if (code >= 500) console.error(e);
    void rep.code(code).send({ error: e instanceof Http ? e.message : code === 429 ? 'ส่งคำขอถี่เกินไป รอสักครู่' : code < 500 ? 'ข้อมูลไม่ถูกต้อง' : 'เซิร์ฟเวอร์ขัดข้อง' });
  });
  const auth = (q: FastifyRequest) => { const u = users.get(hash((q.headers.authorization ?? '').replace(/^Bearer /, ''))); if (!u) throw new Http(401, 'กรุณาเข้าสู่ระบบ'); return u; };
  const info = (r: Room, me: string) => ({ id: r.meta.id, name: r.meta.name, speed: r.meta.speed, status: r.status, maxPlayers: r.meta.maxPlayers, host: r.meta.host === me, day: r.day, players: r.meta.players.map((p) => ({ name: p.name, kingdom: p.kingdom, me: p.id === me })) });
  const room = (q: FastifyRequest) => { const r = rooms.get((q.params as { id: string }).id); if (!r) throw new Http(404, 'ไม่พบห้องนี้'); return r; };

  app.get('/health', () => ({ ok: true, rooms: rooms.size }));
  let writing: Promise<unknown> = Promise.resolve();
  app.post('/auth/guest', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (q) => {
    const { name } = z.object({ name: z.string().trim().min(2).max(24) }).parse(q.body), token = randomBytes(32).toString('base64url');
    users.set(hash(token), { id: randomUUID(), name });
    const body = JSON.stringify(Object.fromEntries(users));
    const mine = writing.then(async () => { await writeFile(`${usersFile}.tmp`, body); await rename(`${usersFile}.tmp`, usersFile); });
    writing = mine.catch(() => {});
    await mine;
    return { token };
  });
  app.get('/games', (q) => { const u = auth(q); return [...rooms.values()].filter((r) => r.status === 'lobby' || r.has(u.id)).map((r) => info(r, u.id)); });
  app.post('/games', async (q) => {
    const u = auth(q), b = z.object({ name: z.string().trim().min(1).max(40), speed: z.union([z.literal(1), z.literal(4), z.literal(8)]), maxPlayers: z.number().int().min(1).max(8), kingdomId: kingdom }).parse(q.body);
    if ([...rooms.values()].filter((r) => r.meta.host === u.id && r.status !== 'ended').length >= 3) throw new Http(409, 'ตั้งห้องได้ไม่เกิน 3 ห้องพร้อมกัน');
    const id = randomUUID(), r = new Room({ id, name: b.name, speed: b.speed, maxPlayers: b.maxPlayers, host: u.id, players: [{ ...u, kingdom: b.kingdomId as KingdomId }], seed: randomInt(2 ** 31) }, map, join(gamesDir, id), now);
    rooms.set(id, r); await r.save();
    return info(r, u.id);
  });
  app.post('/games/:id/join', async (q) => {
    const u = auth(q), r = room(q), { kingdomId } = z.object({ kingdomId: kingdom }).parse(q.body);
    if (r.has(u.id)) return info(r, u.id);
    if (r.status !== 'lobby') throw new Http(409, 'ห้องนี้เริ่มไปแล้ว');
    if (r.meta.players.length >= r.meta.maxPlayers) throw new Http(409, 'ห้องเต็มแล้ว');
    if (r.meta.players.some((p) => p.kingdom === kingdomId)) throw new Http(409, 'อาณาจักรนี้มีคนเลือกแล้ว');
    r.meta.players.push({ ...u, kingdom: kingdomId as KingdomId });
    await (r.meta.players.length === r.meta.maxPlayers ? r.start() : r.save());
    return info(r, u.id);
  });
  app.post('/games/:id/start', async (q) => {
    const u = auth(q), r = room(q);
    if (r.meta.host !== u.id) throw new Http(403, 'เฉพาะเจ้าของห้องเริ่มได้');
    if (r.status === 'lobby') await r.start();
    return info(r, u.id);
  });

  const io = new Server(app.server, { cors: { origin: o.origins }, maxHttpBufferSize: 16 * 1024 });
  type Conn = { socket: Socket; user: User; room: Room; last: PlayerView };
  const conns = new Set<Conn>();
  const done = new Map<string, Map<string, Ack>>(), bucket = new Map<string, { n: number; at: number }>();
  const push = (r: Room) => {
    r.dirty = false;
    const views = new Map<string, PlayerView>();
    for (const c of conns) if (c.room === r) {
      const v = views.get(c.user.id) ?? r.view(c.user.id); views.set(c.user.id, v);
      c.socket.emit('delta', { delta: diffView(c.last, v), clock: r.clock }); c.last = v;
    }
  };
  io.use((s, next) => {
    const a = s.handshake.auth as { token?: unknown; gameId?: unknown }, user = users.get(hash(String(a.token ?? ''))), r = rooms.get(String(a.gameId ?? ''));
    if (!user || !r?.has(user.id) || !r.state) return next(new Error('unauthorized'));
    s.data = { user, room: r }; next();
  });
  io.on('connection', (socket) => {
    const { user, room: r } = socket.data as { user: User; room: Room };
    r.present(user.id);
    const c: Conn = { socket, user, room: r, last: r.view(user.id) }, key = `${r.meta.id}:${user.id}`;
    conns.add(c); socket.on('disconnect', () => conns.delete(c));
    socket.emit('snapshot', { view: c.last, clock: r.clock, serverNow: now() });
    socket.on('command', (raw: unknown, reply?: unknown) => {
      const ack = (a: Ack) => { if (typeof reply === 'function') (reply as (a: Ack) => void)(a); };
      const p = z.object({ cmdId: z.string().min(8).max(64) }).passthrough().safeParse(raw);
      if (!p.success) return ack({ ok: false, error: 'คำสั่งไม่ถูกต้อง' });
      const { cmdId, ...cmd } = p.data, mine = done.get(key) ?? new Map<string, Ack>(); done.set(key, mine);
      const before = mine.get(cmdId); if (before) return ack(before);
      const t = now(), b = bucket.get(key); if (!b || t - b.at >= 1000) bucket.set(key, { n: 1, at: t }); else if (++b.n > 10) return ack({ ok: false, error: 'สั่งเร็วเกินไป รอสักครู่' });
      r.present(user.id);
      let a: Ack;
      try { a = r.command(user.id, cmd); } catch (e) { console.error('คำสั่งล้มเหลว', e); a = { ok: false, error: 'เซิร์ฟเวอร์ขัดข้อง' }; }
      mine.set(cmdId, a); if (mine.size > 200) mine.delete(mine.keys().next().value!);
      if (a.ok || r.dirty) push(r); ack(a);
    });
  });
  const tick = () => { for (const r of rooms.values()) { try { for (const c of conns) if (c.room === r) r.present(c.user.id); const was = r.status; r.tick(); if (r.dirty) push(r); if (was === 'running' && r.status === 'ended') void r.save(); } catch (e) { console.error('เดินเวลาไม่ได้', r.meta.id, e); } } };
  const timers = [setInterval(tick, o.tickMs ?? 1000), setInterval(() => { for (const r of rooms.values()) if (r.status === 'running') void r.save(); }, o.snapshotMs ?? 300000)];
  return { app, io, rooms, tick, close: async () => { timers.forEach(clearInterval); await io.close(); await app.close(); await writing; await Promise.all([...rooms.values()].filter((r) => r.status !== 'lobby').map((r) => r.save())); } };
}
