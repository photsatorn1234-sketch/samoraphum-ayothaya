/** เซิร์ฟเวอร์ตอนพัฒนา ใช้ Postgres ในตัว (PGlite) เก็บใน apps/server/data */
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { createApi } from './api.ts';
import { nodeHandler } from './http.ts';
const dir = process.env.DATA_DIR ?? './data/pg';
mkdirSync(dir, { recursive: true });
const db = await PGlite.create(dir), port = Number(process.env.PORT ?? 3001);
createServer(nodeHandler(createApi(async (t, p) => (await db.query<Record<string, unknown>>(t, p)).rows))).listen(port, '127.0.0.1', () => console.log(`API พร้อมที่ http://localhost:${port}/api`));
