/** สร้าง .vercel/output (Build Output API): หน้าเกมเป็นไฟล์นิ่ง และ /api เป็นฟังก์ชันเดียวที่รวมกติกากับแผนที่ไว้ในไฟล์เดียว */
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
const out = '.vercel/output', fn = `${out}/functions/api.func`;
/** ไม่มีฐานข้อมูล = ไม่มีบัญชีและไม่มีโหมดหลายคน ได้เว็บนิ่งล้วน */
const api = process.env.VITE_MULTIPLAYER === '1' || !!(process.env.DATABASE_URL ?? process.env.POSTGRES_URL);
await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
await cp('apps/client/dist', `${out}/static`, { recursive: true });
if (api) {
  await mkdir(fn, { recursive: true });
  await build({ entryPoints: ['apps/server/src/vercel.ts'], outfile: `${fn}/index.mjs`, bundle: true, platform: 'node', target: 'node22', format: 'esm', minify: true, legalComments: 'none', banner: { js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);" } });
  await writeFile(`${fn}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60, regions: ['sin1'] }));
}
await writeFile(`${out}/config.json`, JSON.stringify({ version: 3, routes: [
  { src: '/assets/(.*)', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
  ...(api ? [{ src: '/api(/.*)?', dest: '/api' }] : []), { handle: 'filesystem' },
] }));
