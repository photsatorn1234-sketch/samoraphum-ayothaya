import { applyDelta, type KingdomId, type PlayerView, type ViewDelta } from 'shared';
import { io } from 'socket.io-client';
import type { Ack, Clock, Host, HostEvents } from './connection.ts';

/** ที่อยู่เซิร์ฟเวอร์เกม ตั้งด้วย VITE_SERVER_URL ตอน build ถ้าไม่ตั้ง โหมดหลายคนจะไม่แสดง */
export const SERVER = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? (import.meta.env.DEV ? 'http://localhost:3001' : undefined);
export type RoomInfo = { id: string; name: string; speed: number; status: 'lobby' | 'running' | 'ended'; maxPlayers: number; host: boolean; players: { name: string; kingdom: KingdomId; me: boolean }[]; day: number };

const TOKEN = 'samoraphum-token';
export const getToken = () => { try { return localStorage.getItem(TOKEN) ?? undefined; } catch { return undefined; } };
async function call<T>(path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const r = await fetch(SERVER + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'ติดต่อเซิร์ฟเวอร์ไม่ได้');
  return j as T;
}
export const guest = async (name: string) => { const r = await call<{ token: string }>('/auth/guest', { name }); localStorage.setItem(TOKEN, r.token); };
export const listRooms = () => call<RoomInfo[]>('/games');
export const createRoom = (b: { name: string; speed: number; maxPlayers: number; kingdomId: KingdomId }) => call<RoomInfo>('/games', b);
export const joinRoom = (id: string, kingdomId: KingdomId) => call<RoomInfo>(`/games/${id}/join`, { kingdomId });
export const startRoom = (id: string) => call<RoomInfo>(`/games/${id}/start`, {});

export function onlineHost(gameId: string, ev: HostEvents): Host {
  const s = io(SERVER!, { auth: { token: getToken(), gameId } });
  let view: PlayerView | undefined, offset = 0;
  const local = (c: Clock): Clock => ({ ...c, realAt: c.realAt - offset });
  s.on('snapshot', (m: { view: PlayerView; clock: Clock; serverNow: number }) => { offset = m.serverNow - Date.now(); view = m.view; ev.onStatus(undefined); ev.onView(view, local(m.clock)); });
  s.on('delta', (m: { delta: ViewDelta; clock: Clock }) => { if (view) { view = applyDelta(view, m.delta); ev.onView(view, local(m.clock)); } });
  s.on('disconnect', () => ev.onStatus('ขาดการเชื่อมต่อ กำลังต่อใหม่'));
  s.on('connect_error', (e) => ev.onStatus(e.message === 'unauthorized' ? 'เข้าห้องนี้ไม่ได้' : 'ติดต่อเซิร์ฟเวอร์ไม่ได้ กำลังลองใหม่'));
  return {
    kind: 'online', close: () => s.close(),
    // cmdId เดิมส่งซ้ำได้ เซิร์ฟเวอร์ทำงานครั้งเดียว
    send: async (cmd) => {
      const msg = { cmdId: crypto.randomUUID(), ...cmd };
      for (let i = 0; i < 3; i++) { try { return (await s.timeout(5000).emitWithAck('command', msg)) as Ack; } catch { /* ลองส่งซ้ำ */ } }
      return { ok: false, error: 'เซิร์ฟเวอร์ไม่ตอบ' };
    },
  };
}
