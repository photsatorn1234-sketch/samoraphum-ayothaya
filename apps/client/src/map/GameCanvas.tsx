import { useEffect, useRef } from 'react';
export function GameCanvas() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let game: { destroy: (x: boolean) => void } | undefined, dead = false;
    void import('./scene.ts').then((m) => { if (!dead && ref.current) game = m.startMap(ref.current); });
    return () => { dead = true; game?.destroy(true); };
  }, []);
  return <div ref={ref} className="canvas" aria-label="แผนที่" role="application" />;
}
