import { useEffect } from 'react';
import { useGame } from './store.ts';
export const Petals = () => <div className="petals" aria-hidden>{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${-((i * 0.83) % 7)}s`, animationDuration: `${6 + (i % 5)}s`, scale: String(0.7 + (i % 4) * 0.2) }} />)}</div>;
/** ฉลองสั้น ๆ ตอนยึดเมืองหลวงหรือพลิกชนะ ไม่บังการกดแผนที่ */
export function Cheer() {
  const c = useGame((s) => s.cheer), motion = useGame((s) => s.motion);
  useEffect(() => { if (!c) return; const t = setTimeout(() => useGame.getState().set({ cheer: undefined }), 4500); return () => clearTimeout(t); }, [c]);
  return c ? <div className="cheer" key={c.n} role="status">{motion && <Petals />}<div><h2>{c.title}</h2><p>{c.text}</p></div></div> : null;
}
