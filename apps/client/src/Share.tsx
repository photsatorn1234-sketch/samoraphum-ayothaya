import { useEffect, useState } from 'react';
import { caption, drawResult } from './share.ts';
import { useGame } from './store.ts';
import { useView } from './ui.tsx';

/** รูปสรุปรอบ พร้อมปุ่มแชร์ เครื่องที่แชร์รูปไม่ได้จะบันทึกรูปและคัดลอกข้อความแทน */
export function ShareResult() {
  const v = useView(), medals = useGame((s) => s.medals), began = useGame((s) => s.began), [pic, setPic] = useState<{ file: File; url: string }>(), [note, setNote] = useState('');
  const count = Object.keys(medals).length;
  useEffect(() => {
    let gone = false, url = '';
    // รอเหรียญของตอนจบเข้าก่อนจึงวาด
    const t = setTimeout(() => void drawResult(v, medals, began).then((b) => { if (gone) return; url = URL.createObjectURL(b); setPic({ file: new File([b], 'samoraphum-ayothaya.png', { type: 'image/png' }), url }); }, () => setNote('เครื่องนี้สร้างรูปไม่ได้ แต่ยังคัดลอกลิงก์ชวนเพื่อนได้')), 250);
    return () => { gone = true; clearTimeout(t); if (url) URL.revokeObjectURL(url); };
  }, [count, !!v.result]); // หลังจบรอบไม่มีอะไรเปลี่ยนนอกจากเหรียญ
  const text = `${caption(v)} ${location.origin}`;
  const copy = () => navigator.clipboard.writeText(text).then(() => true, () => false);
  const save = () => { if (!pic) return; const a = document.createElement('a'); a.href = pic.url; a.download = pic.file.name; a.click(); };
  const share = async () => {
    if (pic && navigator.canShare?.({ files: [pic.file] })) {
      try { await navigator.share({ files: [pic.file], text }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    save(); const ok = await copy();
    setNote(`${pic ? 'บันทึกรูปลงเครื่องแล้ว ' : ''}${ok ? 'คัดลอกข้อความพร้อมลิงก์แล้ว นำไปวางให้เพื่อนได้เลย' : `ลิงก์เกม: ${location.origin}`}`);
  };
  return <div className="sharebox">{pic && <img src={pic.url} alt="รูปสรุปผลรอบนี้" width={1080} height={1350} />}<div><div className="acts"><button className="main" disabled={!pic && !note} onClick={() => void share()}>แชร์ผล</button><button disabled={!pic} onClick={save}>บันทึกรูป</button></div><p className="tip" role="status">{note || 'ส่งรูปนี้ให้เพื่อนดู แล้วชวนมาเล่นด้วยกัน'}</p></div></div>;
}
