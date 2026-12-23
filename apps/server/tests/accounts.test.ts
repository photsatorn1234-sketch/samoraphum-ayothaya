import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, expect, it } from 'vitest';
import { createApi } from '../src/api.ts';
let db: PGlite; const clock = { t: 1_800_000_000_000 };
const boot = (multi = false) => { const api = createApi(async (t, p) => (await db.query<Record<string, unknown>>(t, p)).rows, () => clock.t, { multi }); return async (method: string, path: string, token?: string, body?: unknown, ip = '1') => { const r = await api({ method, path, token, ip, body }); return { status: r.status, json: r.body as any }; }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
beforeAll(async () => { db = await PGlite.create(); });
beforeEach(async () => { clock.t += 1e9; await db.exec('drop table if exists sessions; drop table if exists accounts; drop table if exists attempts'); });
const A = { name: 'ขุน เล่น', password: 'ความลับ-ยาว' }, info = { kingdom: 'pat', day: 4, savedAt: 5 };
it('สมัคร เข้าจากอีกเครื่อง ชื่อซ้ำไม่ได้ และรหัสผ่านไม่ถูกเก็บเป็นข้อความ', async () => {
  const c = boot(), r = await c('POST', '/account/register', undefined, A); expect(r.status).toBe(200); expect(r.json.recovery).toMatch(/^([A-Z0-9]{4}-){3}[A-Z0-9]{4}$/);
  expect((await c('POST', '/account/register', undefined, { ...A, name: ' ขุน  เล่น ' })).status).toBe(409);
  const l = await c('POST', '/account/login', undefined, A); expect(l.json.name).toBe('ขุน เล่น'); expect((await c('GET', '/account', l.json.token)).json).toEqual({ name: 'ขุน เล่น', rev: 0, info: null, medals: {}, tale: {}, taleSave: { rev: 0, info: null } });
  const bad = await c('POST', '/account/login', undefined, { ...A, password: 'ผิดแน่นอน' }), none = await c('POST', '/account/login', undefined, { name: 'ไม่มี', password: 'ผิดแน่นอน' }); expect([bad.status, none.status]).toEqual([403, 403]); expect(bad.json).toEqual(none.json);
  const dump = JSON.stringify([(await db.query('select * from accounts')).rows, (await db.query('select * from sessions')).rows]); for (const x of [A.password, r.json.recovery, r.json.recovery.replace(/-/g, ''), r.json.token, l.json.token]) expect(dump).not.toContain(x);
  for (const b of [{ name: 'ab', password: '12345678' }, { name: '<b>x</b>', password: '12345678' }, { name: 'abcd', password: '1234567' }, {}]) expect((await c('POST', '/account/register', undefined, b)).status).toBe(400);
});
it('เซฟ: เครื่องที่ตามไม่ทันเขียนทับไม่ได้ ลบได้ และข้อมูลแปลกถูกปฏิเสธ', async () => {
  const c = boot(), t = (await c('POST', '/account/register', undefined, A)).json.token, u = (await c('POST', '/account/register', undefined, { name: 'อื่นๆ', password: '12345678' })).json.token, put = (rev: number, save: string | null, i: unknown = save && info) => c('POST', '/account/save', t, { rev, save, info: i });
  expect((await put(0, 'QUJD')).json).toEqual({ rev: 1 }); expect((await put(0, 'WFla')).status).toBe(409); expect((await c('GET', '/account/save', t)).json).toEqual({ rev: 1, info, save: 'QUJD' });
  expect((await c('GET', '/account/save', u)).json.save).toBeNull(); expect((await c('GET', '/account/save')).status).toBe(401);
  expect((await Promise.all([put(1, 'AAAA'), boot()('POST', '/account/save', t, { rev: 1, save: 'BBBB', info })])).map((x) => x.status).sort()).toEqual([200, 409]);
  for (const x of [put(2, '<>'), put(2, 'A'.repeat(200001)), put(2, null, info), put(2, 'AAAA', { ...info, kingdom: 'zzz' })]) expect((await x).status).toBe(400);
  expect((await put(2, null)).json).toEqual({ rev: 3 }); expect((await c('GET', '/account', t)).json.info).toBeNull();
});
it('เซฟเนื้อเรื่องแยกช่องและแยกรุ่นจากรอบปกติ', async () => {
  const c = boot(), t = (await c('POST', '/account/register', undefined, A)).json.token, ti = { chapter: 'tale2', day: 3, savedAt: 7 }, put = (path: string, rev: number, save: string | null, i: unknown) => c('POST', path, t, { rev, save, info: i });
  expect((await put('/account/tale-save', 0, 'QUJD', ti)).json).toEqual({ rev: 1 }); expect((await put('/account/tale-save', 0, 'WFla', ti)).status).toBe(409);
  expect((await put('/account/save', 0, 'AAAA', info)).json).toEqual({ rev: 1 }); expect((await c('GET', '/account/save', t)).json).toEqual({ rev: 1, info, save: 'AAAA' }); expect((await c('GET', '/account/tale-save', t)).json).toEqual({ rev: 1, info: ti, save: 'QUJD' });
  expect((await c('GET', '/account', t)).json).toMatchObject({ rev: 1, info, taleSave: { rev: 1, info: ti } });
  for (const i of [info, { ...ti, chapter: 'ปลอม' }, null]) expect((await put('/account/tale-save', 1, 'AAAA', i)).status).toBe(400);
  expect((await put('/account/save', 1, 'AAAA', ti)).status).toBe(400); expect((await c('GET', '/account/tale-save')).status).toBe(401); expect((await c('DELETE', '/account/tale-save', t)).status).toBe(404);
  expect((await put('/account/tale-save', 1, null, null)).json).toEqual({ rev: 2 }); expect((await c('GET', '/account/save', t)).json.save).toBe('AAAA');
});
it('เหรียญรวมจากหลายเครื่อง คงวันที่ได้ครั้งแรก และทิ้งเหรียญที่ไม่มีจริง', async () => {
  const c = boot(), t = (await c('POST', '/account/register', undefined, A)).json.token, m = (at: number) => ({ kingdom: 'lan', day: 3, at });
  await c('POST', '/account/medals', t, { medals: { firstWin: m(1), ปลอม: m(1) } }); expect((await c('POST', '/account/medals', t, { medals: { firstWin: m(9), hero: m(2) } })).json.medals).toEqual({ firstWin: m(1), hero: m(2) });
});
it('เนื้อเรื่อง: รวมผลที่ดีที่สุดจากหลายเครื่อง ส่งพร้อมกันไม่หาย บัญชีเก่าใช้ได้ และข้อมูลแปลกถูกปฏิเสธ', async () => {
  await db.exec("create table accounts (id text primary key, name text not null, name_key text not null unique, pass text not null, recovery text not null, rev int not null default 0, info jsonb, save text, medals jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now())");
  const c = boot(), t = (await c('POST', '/account/register', undefined, A)).json.token, hero = (xp: number) => ({ id: 'g1', name: 'สิงขรเดช', skill: 'charger', xp, wins: 2 }), put = (tale: unknown, on = c) => on('POST', '/account/tale', t, { tale });
  const best = { stars: 3, day: 6, lost: [], hero: hero(5) };
  expect((await put({ tale1: best, ปลอม: best })).json.tale).toEqual({ tale1: best });
  expect((await put({ tale1: { ...best, stars: 2, hero: hero(99) }, tale2: { stars: 1, day: 9, lost: ['สิงขรเดช'] } })).json.tale).toEqual({ tale1: best, tale2: { stars: 1, day: 9, lost: ['สิงขรเดช'] } });
  expect((await put({ tale1: { ...best, hero: hero(8) } })).json.tale.tale1.hero.xp).toBe(8);
  await Promise.all([put({ tale3: best }), put({ tale4: best }, boot()), put({ tale5: best }, boot())]); expect(Object.keys((await c('GET', '/account', t)).json.tale).sort()).toEqual(['tale1', 'tale2', 'tale3', 'tale4', 'tale5']);
  for (const x of [{ ...best, stars: 4 }, { ...best, hero: { ...hero(1), skill: 'zzz' } }, { ...best, lost: 'x' }, { ...best, hero: { ...hero(1), name: 'ก'.repeat(61) } }]) expect((await put({ tale1: x })).status).toBe(400);
  expect((await c('POST', '/account/tale', undefined, { tale: {} })).status).toBe(401);
});
it('รหัสกู้คืนใช้ได้ครั้งเดียว ตัดเครื่องเดิมออก ออกจากระบบ หมดอายุ และลบบัญชี', async () => {
  const c = boot(), r = (await c('POST', '/account/register', undefined, A)).json, reset = (recovery: string) => c('POST', '/account/reset', undefined, { name: A.name, recovery, password: 'รหัสผ่านใหม่' });
  expect((await reset('AAAA-AAAA-AAAA-AAAA')).status).toBe(403); const n = await reset(r.recovery.toLowerCase().replace(/-/g, ' ')); expect(n.status).toBe(200); expect((await reset(r.recovery)).status).toBe(403);
  expect((await c('GET', '/account', r.token)).status).toBe(401); expect((await c('POST', '/account/login', undefined, A)).status).toBe(403); const l = (await c('POST', '/account/login', undefined, { name: A.name, password: 'รหัสผ่านใหม่' })).json.token;
  await c('POST', '/account/logout', l); expect((await c('GET', '/account', l)).status).toBe(401);
  expect((await c('POST', '/account/delete', n.json.token, { password: 'ผิด' })).status).toBe(403); expect((await c('POST', '/account/delete', n.json.token, { password: 'รหัสผ่านใหม่' })).status).toBe(200);
  expect((await c('GET', '/account', n.json.token)).status).toBe(401); expect((await db.query('select * from accounts')).rows).toHaveLength(0);
  const t = (await c('POST', '/account/register', undefined, A)).json.token; clock.t += 91 * 864e5; expect((await c('GET', '/account', t)).status).toBe(401);
});
it('เดารหัสถูกจำกัดแม้เปลี่ยน instance และโหมดหลายคนที่ปิดอยู่เรียกไม่ได้', async () => {
  await boot()('POST', '/account/register', undefined, A); let last = 0; for (let i = 0; i < 11; i++) last = (await boot()('POST', '/account/login', undefined, { ...A, password: 'เดาไปเรื่อย' })).status;
  expect(last).toBe(429); expect((await boot()('POST', '/account/login', undefined, A)).status).toBe(429); expect((await boot()('POST', '/account/login', undefined, A, '2')).status).toBe(200); clock.t += 16 * 60000; expect((await boot()('POST', '/account/login', undefined, A)).status).toBe(200);
  expect((await boot()('POST', '/auth/guest', undefined, { name: 'แขก' })).status).toBe(404); expect((await boot()('GET', '/games', 'x')).status).toBe(404); expect((await boot(true)('POST', '/auth/guest', undefined, { name: 'แขก' })).status).toBe(200);
}, 30000);
