import { useEffect, useRef } from 'react';
import { useGame } from '../store.ts';
export function GameCanvas() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let game: { destroy: (x: boolean) => void } | undefined, dead = false;
    // เน็ตสะดุดหรือการ์ดจอไม่ว่าง ลองใหม่อีกสองครั้งก่อนบอกผู้เล่น
    const start = (left: number) => { import('./scene.ts').then((m) => { if (!dead && ref.current) game = m.startMap(ref.current); }).catch((e: unknown) => { if (dead) return; console.warn('map', e); if (left) setTimeout(() => start(left - 1), 1500); else useGame.getState().toast({ text: 'เปิดแผนที่ไม่สำเร็จ ลองเปิดเกมใหม่อีกครั้ง', tone: 'error' }); }); };
    start(2);
    return () => { dead = true; game?.destroy(true); };
  }, []);
  return <div ref={ref} className="canvas" aria-label="แผนที่" role="application" />;
}
