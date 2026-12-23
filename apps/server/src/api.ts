/**
 * API โหมดหลายคน ไม่มี process ค้าง: state อยู่ใน Postgres และเดินเวลาให้ทันนาฬิกาทุกครั้งที่มีคนเรียก
 * ทำได้เพราะ advance() ให้ผลเดิมเสมอไม่ว่าจะแบ่งเดินกี่ช่วง ทุกการเขียนเทียบ version ก่อน จึงไม่ทับกัน
 */
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { B, advance, applyCommand, loadMap, newGame, toGameDay, touch, viewFor, type GameState, type KingdomId } from 'shared';
import mapJson from 'shared/maps/ayothaya-full.json' with { type: 'json' };
import { z } from 'zod';
import { ACCOUNT_SCHEMA, createAccounts } from './accounts.ts';

export type Sql = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
export type Req = { method: string; path: string; token?: string; ip: string; body?: unknown };
type User = { id: string; name: string };
type Ack = { ok: boolean; error?: string };
type Meta = { name: string; speed: number; maxPlayers: number; host: string; players: (User & { kingdom: KingdomId })[]; seed: number; startedAt?: number };
type Room = { id: string; version: number; status: 'lobby' | 'running' | 'ended'; meta: Meta; recent: string[]; savedAt: number; state?: GameState };
export class Http extends Error { constructor(readonly status: number, message: string) { super(message); } }

const map = loadMap(mapJson as Parameters<typeof loadMap>[0]);
const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const pack = (s: GameState) => gzipSync(JSON.stringify(s)).toString('base64');
const unpack = (t: string) => JSON.parse(gunzipSync(Buffer.from(t, 'base64')).toString()) as GameState;
const kingdom = z.string().refine((k): k is KingdomId => map.def.kingdoms.includes(k as KingdomId));
const SCHEMA = () => [
  ...ACCOUNT_SCHEMA,
  'create table if not exists users (hash text primary key, id text not null, name text not null, created_at timestamptz not null default now())',
  'create table if not exists rooms (id text primary key, version int not null, status text not null, meta jsonb not null, recent jsonb not null, state text, updated_at timestamptz not null default now())',
];
/** เขียน state กลับเมื่อเดินไปไกลเกินนี้ (นาทีเกม) เพื่อไม่ให้คนถัดไปต้องคำนวณย้อนยาว */
const SAVE_EVERY = 360, TOUCH_EVERY = 120;

export function createApi(sql: Sql, now: () => number = Date.now, { multi = true }: { multi?: boolean } = {}) {
  const accounts = createAccounts(sql, now);
  let ready: Promise<unknown> | undefined;
  const init = () => (ready ??= (async () => { for (const q of SCHEMA()) await sql(q).catch(() => sql(q)); })().catch((e) => { ready = undefined; throw e; }));
  /** state ที่เดินแล้วของห้องที่เพิ่งใช้ ลดการอ่านฐานข้อมูล ใช้ได้เฉพาะเมื่อ version ยังตรง */
  const cache = new Map<string, Room>();
  const hits = new Map<string, { n: number; at: number }>();
  /** จำกัดความถี่ต่อ instance เป็นด่านแรกเท่านั้น */
  const limit = (key: string, max: number, ms: number) => {
    const t = now(), h = hits.get(key);
    if (!h || t - h.at >= ms) { if (hits.size > 5000) hits.clear(); hits.set(key, { n: 1, at: t }); } else if (++h.n > max) throw new Http(429, 'ส่งคำขอถี่เกินไป รอสักครู่');
  };
  const auth = async (q: Req): Promise<User> => {
    const [u] = q.token ? await sql('select id, name from users where hash = $1', [hash(q.token)]) : [];
    if (!u) throw new Http(401, 'กรุณาเข้าสู่ระบบ');
    return { id: u.id as string, name: u.name as string };
  };
  const load = async (id: string): Promise<Room> => {
    const c = cache.get(id), [r] = await sql('select version, status, meta, recent, case when version = $2 then null else state end as state from rooms where id = $1', [id, c?.version ?? -1]);
    if (!r) throw new Http(404, 'ไม่พบห้องนี้');
    if (c && c.version === r.version) return { ...c };
    const state = r.state ? unpack(r.state as string) : undefined;
    return { id, version: r.version as number, status: r.status as Room['status'], meta: r.meta as Meta, recent: r.recent as string[], savedAt: state?.time ?? 0, state };
  };
  const keep = (r: Room) => { cache.delete(r.id); cache.set(r.id, { ...r }); if (cache.size > 20) cache.delete(cache.keys().next().value!); };
  /** เขียนเฉพาะเมื่อยังไม่มีใครเขียนตัดหน้า คืน false ถ้าต้องอ่านใหม่ */
  const save = async (r: Room) => {
    r.status = !r.state ? 'lobby' : r.state.result ? 'ended' : 'running';
    const rows = await sql('update rooms set version = version + 1, status = $3, meta = $4::text::jsonb, recent = $5::text::jsonb, state = $6, updated_at = now() where id = $1 and version = $2 returning version',
      [r.id, r.version, r.status, JSON.stringify(r.meta), JSON.stringify(r.recent), r.state ? pack(r.state) : null]);
    if (!rows.length) return false;
    r.version++; r.savedAt = r.state?.time ?? 0; keep(r);
    return true;
  };
  const change = async <T>(id: string, f: (r: Room) => { value: T; write: boolean }): Promise<{ room: Room; value: T }> => {
    for (let i = 0; i < 6; i++) {
      const r = await load(id); r.meta = structuredClone(r.meta); r.recent = [...r.recent];
      const { value, write } = f(r);
      if (!write || (await save(r))) return { room: r, value };
      await new Promise((ok) => setTimeout(ok, 20 + randomInt(80)));
    }
    throw new Http(409, 'มีคนสั่งพร้อมกันหลายคน ลองอีกครั้ง');
  };
  const rate = (r: Room) => (r.state && !r.state.result ? r.meta.speed / 60000 : 0);
  const catchUp = (r: Room) => { if (r.state && !r.state.result) r.state = advance(r.state, map, (now() - r.meta.startedAt!) * (r.meta.speed / 60000)); };
  const begin = (r: Room) => { r.meta.startedAt = now(); r.state = newGame(map, r.meta.seed, r.meta.players.map((p) => ({ id: p.id, name: p.name, kingdom: p.kingdom, control: 'human' as const }))); };
  const present = (r: Room, u: User) => { const p = r.state!.players[u.id]; if (r.state!.result || (p.control === 'human' && r.state!.time - p.lastSeen < TOUCH_EVERY)) return false; r.state = touch(r.state!, u.id); return true; };
  const info = (r: Pick<Room, 'id' | 'status' | 'meta'>, me: string) => ({
    id: r.id, name: r.meta.name, speed: r.meta.speed, status: r.status, maxPlayers: r.meta.maxPlayers, host: r.meta.host === me,
    day: r.meta.startedAt ? Math.min(B.victory.lastDay, toGameDay(((now() - r.meta.startedAt) * r.meta.speed) / 60000)) : 0,
    players: r.meta.players.map((p) => ({ name: p.name, kingdom: p.kingdom, me: p.id === me })),
  });
  const snapshot = (r: Room, u: User) => ({ view: viewFor(r.state!, map, u.id), clock: { gameTime: r.state!.time, realAt: now(), rate: rate(r) }, serverNow: now() });
  const member = (r: Room, u: User) => { if (!r.meta.players.some((p) => p.id === u.id)) throw new Http(403, 'คุณไม่ได้อยู่ในห้องนี้'); if (!r.state) throw new Http(409, 'ห้องยังไม่เริ่ม'); };

  async function route(q: Req): Promise<unknown> {
    const [, a, b, c] = q.path.split('/'), at = `${q.method} ${a}${b ? '/:id' : ''}${c ? `/${c}` : ''}`;
    await init();
    if (at === 'GET health') { await sql('select 1'); return { ok: true }; }
    if (a === 'account') return accounts(q);
    if (!multi) throw new Http(404, 'โหมดเล่นกับเพื่อนยังไม่เปิด');
    if (q.method === 'POST' && q.path === '/auth/guest') {
      limit(`guest:${q.ip}`, 10, 600000);
      const { name } = z.object({ name: z.string().trim().min(2).max(24) }).parse(q.body), token = randomBytes(32).toString('base64url');
      await sql('insert into users (hash, id, name) values ($1, $2, $3)', [hash(token), randomUUID(), name]);
      return { token };
    }
    const u = await auth(q), mine = JSON.stringify([{ id: u.id }]);
    limit(`user:${u.id}`, 40, 10000);
    if (at === 'GET games') {
      const rows = await sql("select id, status, meta from rooms where status = 'lobby' or meta->'players' @> $1::text::jsonb order by updated_at desc limit 30", [mine]);
      return rows.map((r) => info(r as unknown as Room, u.id));
    }
    if (at === 'POST games') {
      const x = z.object({ name: z.string().trim().min(1).max(40), speed: z.union([z.literal(1), z.literal(4), z.literal(8), z.literal(48), z.literal(720)]), maxPlayers: z.number().int().min(1).max(8), kingdomId: kingdom }).parse(q.body);
      // ห้องที่รอเกิน 7 วัน และห้องที่ไม่มีใครเข้าเกิน 90 วัน หมดอายุ
      await sql("delete from rooms where (status = 'lobby' and updated_at < now() - interval '7 days') or updated_at < now() - interval '90 days'");
      const [n] = await sql("select count(*)::int as n from rooms where meta->>'host' = $1 and status <> 'ended'", [u.id]);
      if ((n.n as number) >= 3) throw new Http(409, 'ตั้งห้องได้ไม่เกิน 3 ห้องพร้อมกัน');
      const id = randomBytes(9).toString('base64url'), meta: Meta = { name: x.name, speed: x.speed, maxPlayers: x.maxPlayers, host: u.id, players: [{ ...u, kingdom: x.kingdomId as KingdomId }], seed: randomInt(2 ** 31) };
      await sql("insert into rooms (id, version, status, meta, recent) values ($1, 0, 'lobby', $2::text::jsonb, '[]'::jsonb)", [id, JSON.stringify(meta)]);
      return info({ id, status: 'lobby', meta }, u.id);
    }
    if (at === 'POST games/:id/join') {
      const { kingdomId } = z.object({ kingdomId: kingdom }).parse(q.body);
      const { room } = await change(b, (r) => {
        if (r.meta.players.some((p) => p.id === u.id)) return { value: 0, write: false };
        if (r.state) throw new Http(409, 'ห้องนี้เริ่มไปแล้ว');
        if (r.meta.players.length >= r.meta.maxPlayers) throw new Http(409, 'ห้องเต็มแล้ว');
        if (r.meta.players.some((p) => p.kingdom === kingdomId)) throw new Http(409, 'อาณาจักรนี้มีคนเลือกแล้ว');
        r.meta.players.push({ ...u, kingdom: kingdomId as KingdomId });
        if (r.meta.players.length === r.meta.maxPlayers) begin(r);
        return { value: 0, write: true };
      });
      return info(room, u.id);
    }
    if (at === 'POST games/:id/start') {
      const { room } = await change(b, (r) => { if (r.meta.host !== u.id) throw new Http(403, 'เฉพาะเจ้าของห้องเริ่มได้'); if (r.state) return { value: 0, write: false }; begin(r); return { value: 0, write: true }; });
      return info(room, u.id);
    }
    if (at === 'GET games/:id/view') {
      const { room } = await change(b, (r) => {
        member(r, u); const was = r.status; catchUp(r);
        const seen = present(r, u), write = seen || r.state!.time - r.savedAt > SAVE_EVERY || (was === 'running' && !!r.state!.result);
        if (!write) keep(r);
        return { value: 0, write };
      });
      return snapshot(room, u);
    }
    if (at === 'POST games/:id/command') {
      const { cmdId, cmd } = z.object({ cmdId: z.string().min(8).max(64), cmd: z.record(z.unknown()) }).parse(q.body), key = `${u.id}:${cmdId}`;
      const { room, value } = await change<Ack>(b, (r) => {
        member(r, u); catchUp(r);
        if (r.recent.includes(key)) return { value: { ok: true }, write: false };
        present(r, u);
        const x = applyCommand(r.state!, map, u.id, cmd);
        if (!x.result.ok) return { value: { ok: false, error: x.result.error }, write: false };
        r.state = x.state; r.recent = [...r.recent, key].slice(-100);
        return { value: { ok: true }, write: true };
      });
      return { ack: value, ...snapshot(room, u) };
    }
    throw new Http(404, 'ไม่พบหน้านี้');
  }
  return async (q: Req): Promise<{ status: number; body: unknown }> => {
    try { return { status: 200, body: await route(q) }; } catch (e) {
      if (e instanceof Http) return { status: e.status, body: { error: e.message } };
      if (e instanceof z.ZodError) return { status: 400, body: { error: 'ข้อมูลไม่ถูกต้อง' } };
      console.error(e);
      return { status: 500, body: { error: 'เซิร์ฟเวอร์ขัดข้อง' } };
    }
  };
}
