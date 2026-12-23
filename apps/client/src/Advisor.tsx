import { useEffect, useMemo, useRef, useState } from 'react';
import { DAY } from 'shared';
import { gather, LESSONS, nextTip } from './guide.ts';
import { play } from './sound.ts';
import { useGame } from './store.ts';
import { Fold, useView } from './ui.tsx';

/** กรอบทองล้อมปุ่มที่บทสอนกำลังพูดถึง ใช้อันแรกที่มองเห็นจริงบนจอ */
function Spot({ names, onFound }: { names: string[]; onFound: (yes: boolean) => void }) {
  const box = useRef<HTMLElement>(null), key = names.join();
  useEffect(() => {
    let last: Element | null = null, was: boolean | undefined;
    const look = () => {
      const el = key.split(',').filter(Boolean).map((n) => document.querySelector(`[data-guide="${n}"]`)).find((e) => { const r = e?.getBoundingClientRect(); return !!r && r.width > 0 && r.height > 0; }), b = box.current;
      if (el && el !== last) el.scrollIntoView({ block: 'center', inline: 'nearest' });
      last = el ?? null;
      if (b) { b.hidden = !el; if (el) { const r = el.getBoundingClientRect(); b.style.cssText = `left:${r.left - 5}px;top:${r.top - 5}px;width:${r.width + 10}px;height:${r.height + 10}px`; } }
      if (was !== !!el) onFound((was = !!el));
    };
    look(); const i = setInterval(look, 150);
    return () => clearInterval(i);
  }, [key, onFound]);
  return <i ref={box} className="spot" hidden aria-hidden />;
}
/** ที่ปรึกษา: บทเรียนพื้นฐานทีละก้าว แล้วคอยเตือนเมื่อมีเรื่อง */
export function Advisor() {
  const v = useView(), s = useGame(), { guide, folded } = s, { setGuide, set } = useGame.getState(), g = useMemo(() => gather(v, s), [v, s]);
  const [found, setFound] = useState(false), over = !!v.result || v.players[v.me].eliminatedAt !== undefined;
  const story = !!v.tale, passed = story || guide.off || over ? [] : LESSONS.filter((l) => !guide.done.includes(l.id) && l.done?.(g)).map((l) => l.id).join();
  useEffect(() => {
    // เคยเล่นมาก่อนมีบทสอนนี้ ไม่ต้องเริ่มสอนกลางเกม
    if (story) return;
    if (guide.first) { setGuide(v.time > 6 * DAY ? { done: LESSONS.map((l) => l.id) } : {}); return; }
    if (!passed.length) return;
    const now = LESSONS.find((l) => !guide.done.includes(l.id)), ids = (passed as string).split(',');
    if (now && ids.includes(now.id)) play('done');
    setGuide({ done: [...guide.done, ...ids] });
  }, [passed, guide, story]); // v.time ใช้แค่ครั้งแรก
  const lesson = story || guide.off || over || guide.first ? undefined : LESSONS.find((l) => !guide.done.includes(l.id)), tip = guide.off || over || (guide.first && !story) ? undefined : nextTip(g, story || !!lesson), urgent = tip?.urgent;
  const teach = urgent ? undefined : lesson, spots = teach?.spots?.(g) ?? [], city = teach && !(found && spots.length) ? teach.city?.(g) : undefined;
  const aim = teach?.id === 'attack' && s.armies.length ? city : undefined;
  useEffect(() => { set({ mark: city }); }, [city, set]);
  useEffect(() => { if (aim) useGame.getState().look(aim); }, [aim]);
  useEffect(() => () => set({ mark: undefined }), [set]);
  if (!teach && !tip) return null;
  const at = teach ? LESSONS.indexOf(teach) : 0, go = teach ? teach.go?.(g) : tip!.go;
  const rest = (days: number) => set({ snooze: { ...useGame.getState().snooze, [tip!.id]: v.time + days * DAY } });
  const close = (acted: boolean) => { if (tip!.again) rest(acted ? Math.min(2, tip!.again) : tip!.again); else setGuide({ seen: [...guide.seen, tip!.id] }); };
  return <>{teach && spots.length > 0 && !folded.advisor && <Spot names={spots} onFound={setFound} />}
    <aside className={`advisor ${folded.advisor ? 'folded' : ''} ${teach ? 'lesson' : urgent ? 'alert' : ''}`} aria-label="ที่ปรึกษา">
      <header><b>ที่ปรึกษา</b>{teach ? <small>บทที่ {at + 1} จาก {LESSONS.length}</small> : <small>{urgent ? 'เรื่องด่วน' : 'คำแนะนำ'}</small>}<Fold k="advisor" name="ที่ปรึกษา" /></header>
      <div className="say" hidden={folded.advisor} key={teach?.id ?? tip!.id} role="status">
        <h3>{teach ? teach.title(g) : tip!.title}</h3><p>{teach ? teach.why(g) : tip!.text}</p>
        <div className="acts">
          {teach?.ok && <button className="main" onClick={() => setGuide({ done: [...guide.done, teach.id] })}>{teach.ok}</button>}
          {go && <button className={teach?.ok ? '' : 'main'} onClick={() => { go[1](); if (!teach) close(true); }}>{go[0]}</button>}
          {!teach && <button className={go ? '' : 'main'} onClick={() => close(false)}>เข้าใจแล้ว</button>}
          {!teach && tip!.topic && <button className="link" onClick={() => { set({ topic: tip!.topic, panel: undefined }); s.open('guide'); }}>อ่านเพิ่ม</button>}
          {teach && !teach.ok && <button className="link" onClick={() => setGuide({ done: [...guide.done, teach.id] })}>ข้ามบทนี้</button>}
          {teach && at < LESSONS.length - 1 && <button className="link" onClick={() => setGuide({ done: LESSONS.map((l) => l.id) })}>ข้ามทั้งหมด</button>}
        </div>
        {teach && <ol className="steps" aria-hidden>{LESSONS.map((l, i) => <li key={l.id} className={guide.done.includes(l.id) ? 'done' : i === at ? 'now' : ''} />)}</ol>}
      </div>
    </aside></>;
}
