import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Req, createApi } from './api.ts';
/** แปลงคำขอ Node เป็นรูปที่ API ใช้ ใช้ทั้งบน Vercel และตอนพัฒนา */
export const nodeHandler = (api: ReturnType<typeof createApi>) => async (q: IncomingMessage, res: ServerResponse) => {
  const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  let text = '';
  for await (const c of q) { text += c; if (text.length > 16384) return send(413, { error: 'ข้อมูลใหญ่เกินไป' }); }
  let body: Req['body'];
  try { body = text ? JSON.parse(text) : undefined; } catch { return send(400, { error: 'ข้อมูลไม่ถูกต้อง' }); }
  const r = await api({ method: q.method ?? 'GET', path: new URL(q.url ?? '/', 'http://x').pathname.replace(/^\/api/, ''), token: q.headers.authorization?.replace(/^Bearer /, ''), ip: String(q.headers['x-real-ip'] ?? q.socket?.remoteAddress ?? ''), body });
  send(r.status, r.body);
};
