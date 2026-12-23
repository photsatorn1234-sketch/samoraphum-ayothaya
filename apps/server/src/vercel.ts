import type { IncomingMessage, ServerResponse } from 'node:http';
import { neon } from '@neondatabase/serverless';
import { createApi } from './api.ts';
import { nodeHandler } from './http.ts';
const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
const db = url ? neon(url) : undefined;
const handler = db && nodeHandler(createApi((t, p) => db.query(t, p) as Promise<Record<string, unknown>[]>, Date.now, { multi: process.env.VITE_MULTIPLAYER === '1' }));
export default (q: IncomingMessage, res: ServerResponse) => {
  if (handler) return handler(q, res);
  res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'ยังไม่ได้ต่อฐานข้อมูล' }));
};
