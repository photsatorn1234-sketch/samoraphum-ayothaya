/**
 * บัญชีผู้เล่นโหมดคนเดียว: ชื่อผู้ใช้กับรหัสผ่าน ไม่เก็บอีเมล เก็บเซฟสองช่อง (รอบปกติ ด่านเนื้อเรื่อง) กับเหรียญและผลเนื้อเรื่อง
 * รหัสผ่านเก็บเป็น scrypt รหัสกู้คืนกับ token เป็นค่าสุ่มยาวจึงเก็บเป็น sha256
 */
import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { CHAPTERS, FEATS, KINGDOMS, SKILLS, mergeTale, type LeaderSkill, type TaleMemo } from 'shared';
import { z } from 'zod';
import { Http, type Req, type Sql } from './api.ts';

export const ACCOUNT_SCHEMA = [
  'create table if not exists accounts (id text primary key, name text not null, name_key text not null unique, pass text not null, recovery text not null, rev int not null default 0, info jsonb, save text, medals jsonb not null default \'{}\'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now())',
  'alter table accounts add column if not exists tale jsonb not null default \'{}\'::jsonb',
  'alter table accounts add column if not exists tale_rev int not null default 0, add column if not exists tale_info jsonb, add column if not exists tale_save text',
  'create table if not exists sessions (hash text primary key, account_id text not null references accounts(id) on delete cascade, expires bigint not null)',
  'create table if not exists attempts (key text primary key, n int not null, until bigint not null)',
];
const DAY = 86400000, SESSION = 90 * DAY, WINDOW = 15 * 60000;
/** เซฟที่บีบแล้ววัดได้ราว 26 KB ในรูป base64 เผื่อไว้หลายเท่า */
export const MAX_SAVE = 200000;
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const derive = (p: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(p.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 5, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
const seal = async (p: string) => { const salt = randomBytes(16); return `${salt.toString('base64')}.${(await derive(p, salt)).toString('base64')}`; };
const matches = async (p: string, sealed: string) => { const [salt, key] = sealed.split('.').map((x) => Buffer.from(x, 'base64')); return timingSafeEqual(await derive(p, salt), key); };
/** ชื่อที่ไม่มีอยู่จริงต้องใช้เวลาเท่ากัน จะได้เดาไม่ออกว่าชื่อไหนมีบัญชี */
const NOBODY = `${Buffer.alloc(16).toString('base64')}.${Buffer.alloc(32).toString('base64')}`;
const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const makeCode = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-');
const codeKey = (c: string) => sha(c.toUpperCase().replace(/[^A-Z0-9]/g, ''));

const name = z.string().transform((s) => s.normalize('NFKC').trim().replace(/\s+/g, ' ')).pipe(z.string().min(3).max(20).regex(/^[\p{L}\p{M}\p{N} _.-]+$/u));
const password = z.string().min(8).max(128);
const given = z.string().min(1).max(128);
const medals = z.record(z.object({ kingdom: z.string().refine((k) => k in KINGDOMS), day: z.number().int().min(0).max(999), at: z.number().int().min(0).max(9e15) }).strict())
  .transform((m) => Object.fromEntries(Object.entries(m).filter(([k]) => FEATS.some((f) => f.id === k))));
const person = z.string().min(1).max(60);
const tale = z.record(z.object({ stars: z.number().int().min(1).max(3), day: z.number().int().min(0).max(99), lost: z.array(person).max(10), hero: z.object({ id: person, name: person, skill: z.enum(SKILLS as [LeaderSkill, ...LeaderSkill[]]), xp: z.number().min(0).max(1e5), wins: z.number().int().min(0).max(1e4) }).optional() }))
  .transform((t): TaleMemo => Object.fromEntries(Object.entries(t).filter(([k]) => CHAPTERS.some((c) => c.id === k))));
const info = z.object({ kingdom: z.string().refine((k) => k in KINGDOMS), day: z.number().int().min(1).max(999), savedAt: z.number().int().min(0).max(9e15) }).strict();
const taleInfo = z.object({ chapter: z.string().refine((k) => CHAPTERS.some((c) => c.id === k)), day: z.number().int().min(1).max(999), savedAt: z.number().int().min(0).max(9e15) }).strict();
/** ช่องเซฟแต่ละช่องมีรุ่นของตัวเอง ชื่อคอลัมน์มาจากตารางนี้เท่านั้น */
const SLOTS = { '/account/save': { col: '', info }, '/account/tale-save': { col: 'tale_', info: taleInfo } };
const BAD = 'ชื่อหรือรหัสผ่านไม่ถูกต้อง';

export function createAccounts(sql: Sql, now: () => number) {
  /** นับครั้งในฐานข้อมูล เพราะแต่ละคำขออาจไปคนละเครื่อง */
  const guard = async (key: string, max: number, ms = WINDOW) => {
    const t = now(), [r] = await sql('insert into attempts (key, n, until) values ($1, 1, $2) on conflict (key) do update set n = case when attempts.until <= $3 then 1 else attempts.n + 1 end, until = case when attempts.until <= $3 then $2 else attempts.until end returning n', [sha(key), t + ms, t]);
    if ((r.n as number) > max) throw new Http(429, 'ลองหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่');
  };
  const open = async (id: string) => {
    const token = randomBytes(32).toString('base64url');
    await sql('delete from sessions where expires <= $1', [now()]); await sql('delete from attempts where until <= $1', [now()]);
    await sql('insert into sessions (hash, account_id, expires) values ($1, $2, $3)', [sha(token), id, now() + SESSION]);
    return token;
  };
  const who = async (q: Req) => {
    const [a] = q.token ? await sql('select a.id, a.name, a.pass, a.rev, a.info, a.medals, a.tale, a.tale_rev, a.tale_info from sessions s join accounts a on a.id = s.account_id where s.hash = $1 and s.expires > $2', [sha(q.token), now()]) : [];
    if (!a) throw new Http(401, 'กรุณาเข้าสู่ระบบ');
    return a as { id: string; name: string; pass: string; rev: number; info: unknown; medals: Record<string, { at: number }>; tale: TaleMemo; tale_rev: number; tale_info: unknown };
  };
  return async (q: Req): Promise<unknown> => {
    const at = `${q.method} ${q.path}`;
    if (at === 'POST /account/register') {
      const x = z.object({ name, password }).parse(q.body); await guard(`new:${q.ip}`, 20, 3600000);
      const recovery = makeCode(), id = randomUUID();
      const [r] = await sql('insert into accounts (id, name, name_key, pass, recovery) values ($1, $2, $3, $4, $5) on conflict (name_key) do nothing returning id', [id, x.name, x.name.toLowerCase(), await seal(x.password), codeKey(recovery)]);
      if (!r) throw new Http(409, 'ชื่อนี้มีคนใช้แล้ว ลองชื่ออื่น');
      return { token: await open(id), name: x.name, recovery };
    }
    if (at === 'POST /account/login') {
      const x = z.object({ name: z.string().max(60), password: given }).parse(q.body), key = x.name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
      await guard(`ip:${q.ip}`, 60); await guard(`in:${key}:${q.ip}`, 10);
      const [a] = await sql('select id, name, pass from accounts where name_key = $1', [key]);
      if (!(await matches(x.password, (a?.pass as string) ?? NOBODY)) || !a) throw new Http(403, BAD);
      return { token: await open(a.id as string), name: a.name };
    }
    if (at === 'POST /account/reset') {
      const x = z.object({ name: z.string().max(60), recovery: z.string().max(40), password }).parse(q.body), key = x.name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
      await guard(`ip:${q.ip}`, 60); await guard(`re:${key}:${q.ip}`, 10);
      const recovery = makeCode(), [a] = await sql('update accounts set pass = $3, recovery = $4 where name_key = $1 and recovery = $2 returning id, name', [key, codeKey(x.recovery), await seal(x.password), codeKey(recovery)]);
      if (!a) throw new Http(403, 'ชื่อหรือรหัสกู้คืนไม่ถูกต้อง');
      // เปลี่ยนรหัสผ่านแล้ว เครื่องอื่นต้องเข้าใหม่ทั้งหมด
      await sql('delete from sessions where account_id = $1', [a.id]);
      return { token: await open(a.id as string), name: a.name, recovery };
    }
    if (at === 'POST /account/logout') { if (q.token) await sql('delete from sessions where hash = $1', [sha(q.token)]); return { ok: true }; }
    const a = await who(q);
    if (at === 'GET /account') return { name: a.name, rev: a.rev, info: a.info, medals: a.medals, tale: a.tale, taleSave: { rev: a.tale_rev, info: a.tale_info } };
    const slot = SLOTS[q.path as keyof typeof SLOTS] as (typeof SLOTS)[keyof typeof SLOTS] | undefined, c = slot?.col;
    if (slot && q.method === 'GET') { const [r] = await sql(`select ${c}rev as rev, ${c}info as info, ${c}save as save from accounts where id = $1`, [a.id]); return r; }
    if (slot && q.method === 'POST') {
      await guard(`${c}save:${a.id}`, 60);
      const x = z.object({ rev: z.number().int().min(0), info: (slot.info as z.ZodTypeAny).nullable(), save: z.string().max(MAX_SAVE).regex(/^[A-Za-z0-9+/=]+$/).nullable() }).refine((v) => !v.info === !v.save).parse(q.body);
      const [r] = await sql(`update accounts set ${c}rev = ${c}rev + 1, ${c}info = $3::text::jsonb, ${c}save = $4, updated_at = now() where id = $1 and ${c}rev = $2 returning ${c}rev as rev`, [a.id, x.rev, x.info && JSON.stringify(x.info), x.save]);
      if (!r) throw new Http(409, 'มีเกมใหม่กว่าจากเครื่องอื่น');
      return { rev: r.rev };
    }
    if (at === 'POST /account/medals') {
      await guard(`medal:${a.id}`, 60);
      const mine = z.object({ medals }).parse(q.body).medals;
      // jsonb || ให้ฝั่งขวาชนะ เหรียญที่เคยได้ก่อนจึงคงวันเดิม และสองเครื่องส่งพร้อมกันไม่หาย
      const [r] = await sql('update accounts set medals = $2::text::jsonb || medals where id = $1 returning medals', [a.id, JSON.stringify(mine)]);
      return { medals: r.medals };
    }
    if (at === 'POST /account/tale') {
      await guard(`tale:${a.id}`, 60);
      const mine = z.object({ tale }).parse(q.body).tale; let old = a.tale;
      // เขียนเมื่อของเดิมยังไม่เปลี่ยนเท่านั้น สองเครื่องส่งพร้อมกันจึงไม่ทับกัน
      for (let i = 0; i < 5; i++) {
        const [r] = await sql('update accounts set tale = $2::text::jsonb where id = $1 and tale = $3::text::jsonb returning tale', [a.id, JSON.stringify(mergeTale(old, mine)), JSON.stringify(old)]);
        if (r) return { tale: r.tale };
        const [now] = await sql('select tale from accounts where id = $1', [a.id]); if (!now) throw new Http(401, 'กรุณาเข้าสู่ระบบ'); old = now.tale as TaleMemo;
      }
      throw new Http(409, 'บันทึกเนื้อเรื่องไม่ทัน ลองใหม่');
    }
    if (at === 'POST /account/delete') {
      const x = z.object({ password: given }).parse(q.body); await guard(`del:${a.id}`, 10);
      if (!(await matches(x.password, a.pass))) throw new Http(403, 'รหัสผ่านไม่ถูกต้อง');
      await sql('delete from accounts where id = $1', [a.id]);
      return { ok: true };
    }
    throw new Http(404, 'ไม่พบหน้านี้');
  };
}
