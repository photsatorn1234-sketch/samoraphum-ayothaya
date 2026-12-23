import { useEffect, useState, type ReactNode } from 'react';
import { DAY, HOUR, th, type Cost, type ResourceKey } from 'shared';
import { Kanok, Nav, Res } from './icons.tsx';
import { gameNow, useGame, type Part } from './store.ts';

export const num = (n: number) => Math.floor(n + 1e-6).toLocaleString('th-TH');
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('th-TH')}`;
export const dur = (min: number) => { const m = Math.max(0, Math.round(min)), d = Math.floor(m / DAY), h = Math.floor((m % DAY) / HOUR); return d ? `${d} วัน${h ? ` ${h} ชม.` : ''}` : h ? `${h} ชม.${m % 60 && h < 3 ? ` ${m % 60} นาที` : ''}` : `${m} นาที`; };
/** เวลาในเกมปัจจุบัน อัปเดตหน้าจอวินาทีละ 2 ครั้ง */
export function useNow() {
  const clock = useGame((s) => s.clock), [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(i); }, []);
  return gameNow(clock);
}
export const useView = () => useGame((s) => s.view!);
export const Price = ({ cost, have, times = 1 }: { cost: Cost; have?: Record<ResourceKey, number>; times?: number }) => (
  <span className="price">{(Object.keys(cost) as ResourceKey[]).filter((k) => cost[k]).map((k) => <span key={k} className={have && have[k] < cost[k]! * times ? 'short' : ''} title={th.resource[k]}><Res k={k} size={15} /><span className="sr">{th.resource[k]}</span>{num(cost[k]! * times)}</span>)}</span>
);
/** ปุ่มย่อหรือขยายส่วนหนึ่งของหน้าจอ up คือส่วนที่เกาะขอบบน */
export function Fold({ k, name, up }: { k: Part; name: string; up?: boolean }) {
  const folded = !!useGame((s) => s.folded[k]);
  return <button className="icon fold" aria-expanded={!folded} aria-label={`${folded ? 'ขยาย' : 'ย่อ'}${name}`} title={folded ? 'ขยาย' : 'ย่อ'} onClick={() => useGame.getState().fold(k)}><Nav k={folded === !!up ? 'unfold' : 'fold'} /></button>;
}
export function Panel({ title, sub, onClose, children, wide }: { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const folded = useGame((s) => s.folded.panel);
  return (
    <section className={`panel ${wide ? 'wide' : ''} ${folded ? 'folded' : ''}`} aria-label={typeof title === 'string' ? title : undefined}>
      <header><Kanok /><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><Fold k="panel" name="แผง" up /><button className="icon" onClick={onClose} aria-label="ปิด"><Nav k="close" /></button></header>
      <div className="body" hidden={folded}>{children}</div>
    </section>
  );
}
export function Tabs<T extends string>({ value, onChange, items, guide }: { value: T; onChange: (v: T) => void; items: [T, ReactNode][]; guide?: string }) {
  return <div className="tabs" role="tablist">{items.map(([k, l]) => <button key={k} data-guide={guide && `${guide}-${k}`} role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{l}</button>)}</div>;
}
export const Bar = ({ v, tone }: { v: number; tone?: string }) => <span className="bar"><i style={{ width: `${Math.min(100, Math.max(0, v))}%` }} className={tone} /></span>;
export function Progress({ from, to, now, label }: { from: number; to: number; now: number; label: ReactNode }) {
  return <div className="progress"><span>{label}</span><b>{dur(to - now)}</b><Bar v={((now - from) / Math.max(1, to - from)) * 100} tone="gold" /></div>;
}
export function Num({ value, onChange, min = 0, max = 99999, step = 1, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; label: string }) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, Number.isFinite(n) ? n : min)));
  return <span className="num"><button type="button" onClick={() => set(value - step)} aria-label={`ลด ${label}`} disabled={value <= min}>−</button><input type="number" inputMode="decimal" value={value} aria-label={label} onChange={(e) => set(Number(e.target.value))} /><button type="button" onClick={() => set(value + step)} aria-label={`เพิ่ม ${label}`} disabled={value >= max}>+</button></span>;
}
/** ปุ่มที่กดไม่ได้ต้องบอกเหตุผลเสมอ */
export const Act = ({ why, onClick, children, kind, guide }: { guide?: string; why?: string; onClick: () => void; children: ReactNode; kind?: 'main' | 'danger' }) => (
  <span className="act"><button data-guide={guide} className={kind} disabled={!!why} onClick={onClick}>{children}</button>{why && <small>{why}</small>}</span>
);
export const why = (r: { ok: boolean; error?: string }) => (r.ok ? undefined : r.error);
