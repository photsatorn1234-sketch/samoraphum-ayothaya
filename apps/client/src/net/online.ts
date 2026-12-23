import type { KingdomId, PlayerView } from 'shared';
import type { Ack, Clock, Host, HostEvents } from './connection.ts';

export type RoomInfo = { id: string; name: string; speed: number; status: 'lobby' | 'running' | 'ended'; maxPlayers: number; host: boolean; players: { name: string; kingdom: KingdomId; me: boolean }[]; day: number };

class ApiError extends Error { constructor(readonly status: number, m: string) { super(m); } }
const TOKEN = 'samoraphum-token';
export const getToken = () => { try { return localStorage.getItem(TOKEN) ?? undefined; } catch { return undefined; } };
async function call<T>(path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const r = await fetch(`/api${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, j.error ?? 'ติดต่อเซิร์ฟเวอร์ไม่ได้');
  return j as T;
}
export const guest = async (name: string) => { const r = await call<{ token: string }>('/auth/guest', { name }); localStorage.setItem(TOKEN, r.token); };
export const listRooms = () => call<RoomInfo[]>('/games');
export const createRoom = (b: { name: string; speed: number; maxPlayers: number; kingdomId: KingdomId }) => call<RoomInfo>('/games', b);
export const joinRoom = (id: string, kingdomId: KingdomId) => call<RoomInfo>(`/games/${id}/join`, { kingdomId });
export const startRoom = (id: string) => call<RoomInfo>(`/games/${id}/start`, {});

type Snap = { view: PlayerView; clock: Clock; serverNow: number };
/** ถามสถานะล่าสุดเป็นระยะ ช่วงระหว่างนั้นหน้าจอเดินนาฬิกาและทัพเองจาก clock */
const POLL = 3000, POLL_HIDDEN = 30000;
export function onlineHost(gameId: string, ev: HostEvents): Host {
  let dead = false, busy = false, fails = 0, order = 0, shown = 0, timer: ReturnType<typeof setTimeout> | undefined;
  // คำตอบที่ถามก่อนแต่มาทีหลังต้องไม่ทับของใหม่
  const show = (m: Snap, n: number) => { if (dead || n < shown) return; shown = n; ev.onStatus(undefined); ev.onView(m.view, { ...m.clock, realAt: Date.now() - (m.serverNow - m.clock.realAt) }); };
  const poll = async () => {
    clearTimeout(timer); if (dead || busy) return;
    busy = true; const n = ++order;
    try { show(await call<Snap>(`/games/${gameId}/view`), n); fails = 0; } catch (e) {
      const s = e instanceof ApiError ? e.status : 0;
      if ([401, 403, 404].includes(s)) { ev.onStatus((e as Error).message); dead = true; } else if (++fails > 1) ev.onStatus('ขาดการเชื่อมต่อ กำลังต่อใหม่');
    }
    busy = false;
    if (!dead) timer = setTimeout(() => void poll(), document.hidden ? POLL_HIDDEN : POLL * Math.min(8, 1 + fails));
  };
  const wake = () => { if (!document.hidden) void poll(); };
  document.addEventListener('visibilitychange', wake); void poll();
  return {
    kind: 'online', close: () => { dead = true; clearTimeout(timer); document.removeEventListener('visibilitychange', wake); },
    // cmdId เดิมส่งซ้ำได้ เซิร์ฟเวอร์ทำงานครั้งเดียว
    send: async (cmd) => {
      const cmdId = crypto.randomUUID();
      for (let i = 0; ; i++) {
        const n = ++order;
        try { const r = await call<Snap & { ack: Ack }>(`/games/${gameId}/command`, { cmdId, cmd }); show(r, n); return r.ack; } catch (e) {
          if (e instanceof ApiError && e.status < 500 && e.status !== 409) return { ok: false, error: e.message };
          if (i >= 2) return { ok: false, error: 'เซิร์ฟเวอร์ไม่ตอบ' };
          await new Promise((ok) => setTimeout(ok, 600));
        }
      }
    },
  };
}
