import '@fontsource/sarabun/thai-400.css'; import '@fontsource/sarabun/thai-700.css'; import '@fontsource/sarabun/latin-400.css'; import '@fontsource/sarabun/latin-700.css';
import '@fontsource/charm/thai-700.css'; import '@fontsource/charm/latin-700.css';
import './styles.css';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Home } from './Home.tsx';
import { Hud } from './Hud.tsx';
import { GameCanvas } from './map/GameCanvas.tsx';
import { useGame } from './store.ts';

function App() {
  const host = useGame((s) => s.host), ready = useGame((s) => !!s.view), status = useGame((s) => s.status);
  useEffect(() => {
    // เล่นคนเดียว: หยุดเวลาเมื่อสลับไปแท็บอื่น
    const f = () => { const s = useGame.getState(); if (document.hidden && s.host?.kind === 'solo' && (s.speed || s.skip !== undefined)) s.setSpeed(0); };
    document.addEventListener('visibilitychange', f);
    const key = (e: KeyboardEvent) => {
      const s = useGame.getState();
      if (!s.host || (e.target as HTMLElement).matches('input,select,textarea')) return;
      if (e.key === 'Escape') { if (s.target) s.setTarget(undefined); else { s.pickArmies([]); s.pickProvince(undefined); } }
      if (e.code === 'Space' && s.host.kind === 'solo' && !(e.target as HTMLElement).matches('button')) { e.preventDefault(); s.setSpeed(s.speed ? 0 : 1); }
    };
    addEventListener('keydown', key);
    return () => { document.removeEventListener('visibilitychange', f); removeEventListener('keydown', key); };
  }, []);
  if (!host) return <Home />;
  if (!ready) return <div className="loading"><p>{status ?? 'กำลังเปิดแผนที่'}</p>{status && <button onClick={() => useGame.getState().leave()}>กลับหน้าแรก</button>}</div>;
  return <><GameCanvas /><Hud /></>;
}
createRoot(document.getElementById('root')!).render(<App />);
if (import.meta.env.DEV) (window as unknown as { game: unknown }).game = useGame;
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
