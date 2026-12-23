import type { PlayerView } from 'shared';
import type { Ack, Host, HostEvents } from './connection.ts';
import type { ToWorker } from './worker.ts';
export function soloHost(start: Extract<ToWorker, { t: 'new' | 'load' }>, ev: HostEvents): Host & { save: () => Promise<Ack> } {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), waiting = new Map<number, (a: Ack) => void>();
  let n = 0;
  const ask = (m: (id: number) => ToWorker) => new Promise<Ack>((res) => { const id = ++n; waiting.set(id, res); w.postMessage(m(id)); });
  w.onmessage = ({ data }) => {
    if (data.t === 'view') ev.onView(data.view, data.clock);
    if (data.t === 'clock') ev.onClock(data.clock);
    if (data.t === 'brain') ev.onBrain?.(data.status);
    if (data.t === 'missing') ev.onStatus('ไม่พบเกมที่บันทึกไว้');
    if (data.t === 'ack') { waiting.get(data.id)?.({ ok: data.ok, error: data.error }); waiting.delete(data.id); }
  };
  w.postMessage(start);
  return { /** ให้ชุดทดสอบบนเบราว์เซอร์จำลองสถานการณ์ ไม่มีในตัวเกมจริง */ ...(import.meta.env.DEV && { test: (v: PlayerView) => ev.onView(v, { gameTime: v.time, realAt: Date.now(), rate: 0 }) }), kind: 'solo', send: (cmd) => ask((id) => ({ t: 'cmd', id, cmd })), setRate: (rate) => w.postMessage({ t: 'rate', rate }), setBrain: (cfg) => w.postMessage({ t: 'brain', cfg }), save: () => ask((id) => ({ t: 'save', id })), close: () => ask((id) => ({ t: 'save', id })).then(() => w.terminate()) };
}
