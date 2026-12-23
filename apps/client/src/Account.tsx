import { useEffect, useRef, useState, type FormEvent } from 'react';
import { th } from 'shared';
import { Nav } from './icons.tsx';
import { ACCOUNTS, login, logout, refresh, register, remove, reset, useAccount } from './net/account.ts';

type Page = 'login' | 'register' | 'reset' | 'code' | 'me' | 'delete';
const TITLE: Record<Page, string> = { login: 'เข้าสู่ระบบ', register: 'สมัครบัญชี', reset: 'ตั้งรหัสผ่านใหม่', code: 'เก็บรหัสกู้คืนไว้', me: 'บัญชีของคุณ', delete: 'ลบบัญชี' };
export function AccountBar({ onChange }: { onChange: () => void }) {
  const { me, busy, problem, at } = useAccount(), [open, setOpen] = useState(false);
  useEffect(() => { void refresh().then(onChange); }, []);
  if (!ACCOUNTS) return null;
  return <div className="account"><div>{me ? <b>{me.name}</b> : <b>เล่นได้เลยโดยไม่ต้องมีบัญชี</b>}<small className={problem ? 'warn' : ''} role="status">{problem ?? (me ? (busy ? 'กำลังซิงก์' : at ? 'เกมและเหรียญบันทึกในบัญชีแล้ว' : 'เข้าสู่ระบบอยู่') : 'มีบัญชีแล้วเซฟและเหรียญจะตามไปทุกเครื่อง')}</small></div>
    <button onClick={() => setOpen(true)}>{me ? 'บัญชี' : 'เข้าสู่ระบบ'}</button>{open && <AccountDialog onClose={() => { setOpen(false); onChange(); }} />}</div>;
}
function AccountDialog({ onClose }: { onClose: () => void }) {
  const me = useAccount((s) => s.me), ref = useRef<HTMLDialogElement>(null), [page, setPage] = useState<Page>(me ? 'me' : 'login'), [name, setName] = useState(''), [pass, setPass] = useState(''), [code, setCode] = useState(''), [show, setShow] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [kept, setKept] = useState(false), [copied, setCopied] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  const go = (p: Page) => { setErr(''); setPass(''); setPage(p); };
  const run = async (f: () => Promise<unknown>) => { setErr(''); setBusy(true); try { await f(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    if (page === 'login') { await login(name, pass); onClose(); }
    if (page === 'register') { setCode((await register(name, pass))!); go('code'); }
    if (page === 'reset') { setCode((await reset(name, code, pass))!); go('code'); }
    if (page === 'delete') { await remove(pass); onClose(); }
  }); };
  const fresh = page === 'register' || page === 'reset';
  return <dialog ref={ref} className="closed accountbox" aria-labelledby="account-title" onCancel={(e) => { if (page === 'code' && !kept) e.preventDefault(); }} onClose={onClose}>
    <header><h2 id="account-title">{TITLE[page]}</h2>{page !== 'code' && <button className="icon" aria-label="ปิด" onClick={onClose}><Nav k="close" /></button>}</header>
    {page === 'code' ? <><p>ถ้าลืมรหัสผ่าน ต้องใช้รหัสนี้เท่านั้น เราไม่เก็บอีเมลจึงส่งให้ใหม่ไม่ได้ รหัสแสดงครั้งเดียว</p><output className="code">{code}</output>
      <button onClick={() => void navigator.clipboard.writeText(`${th.title} ชื่อ ${me?.name ?? name} รหัสกู้คืน ${code}`).then(() => setCopied(true), () => setErr('คัดลอกไม่ได้ จดหรือถ่ายภาพหน้าจอไว้'))}>{copied ? 'คัดลอกแล้ว' : 'คัดลอกรหัส'}</button>
      <label className="check"><input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} /><span>เก็บรหัสไว้แล้ว</span></label>{err && <p className="warn">{err}</p>}<button className="main big" disabled={!kept} onClick={onClose}>เสร็จแล้ว</button></>
    : page === 'me' ? <><p><b>{me?.name}</b></p><p>เกมล่าสุด ด่านที่เล่นค้าง เหรียญ ดาว และแม่ทัพบันทึกขึ้นบัญชีเองระหว่างเล่น เปิดเครื่องอื่นแล้วเข้าสู่ระบบเพื่อเล่นต่อ</p><p className="muted">เมื่อออกจากระบบ เกมและเหรียญในเครื่องนี้จะถูกล้าง ของในบัญชียังอยู่ครบ</p>{err && <p className="warn" role="alert">{err}</p>}
      <div className="acts"><button className="main" disabled={busy} onClick={() => void run(async () => { await logout(); onClose(); })}>ออกจากระบบ</button><button className="danger" onClick={() => go('delete')}>ลบบัญชี</button></div></>
    : <form onSubmit={submit}>
      {page === 'delete' ? <p>ชื่อ เกม เหรียญ และความคืบหน้าเนื้อเรื่องในบัญชีจะถูกลบถาวร กู้คืนไม่ได้ ของที่อยู่ในเครื่องนี้ยังเล่นต่อได้</p> : <label className="field"><span>ชื่อผู้ใช้</span><input name="username" autoComplete="username" autoCapitalize="none" required minLength={3} maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />{page === 'register' && <small>3 ถึง 20 ตัว ใช้ชื่อเล่นได้ ไม่ต้องใช้ชื่อจริง</small>}</label>}
      {page === 'reset' && <label className="field"><span>รหัสกู้คืน</span><input required autoComplete="off" spellCheck={false} maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EFGH-JKMN-PQRS" /></label>}
      <label className="field"><span>{page === 'reset' ? 'รหัสผ่านใหม่' : 'รหัสผ่าน'}</span><input name="password" type={show ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} required minLength={fresh ? 8 : 1} maxLength={128} value={pass} onChange={(e) => setPass(e.target.value)} />{fresh && <small>อย่างน้อย 8 ตัว อย่าใช้ซ้ำกับเว็บอื่น</small>}</label>
      <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /><span>แสดงรหัสผ่าน</span></label>
      {err && <p className="warn" role="alert">{err}</p>}<button className={`main big ${page === 'delete' ? 'danger' : ''}`} disabled={busy}>{busy ? 'รอสักครู่' : page === 'delete' ? 'ลบบัญชีถาวร' : page === 'reset' ? 'ตั้งรหัสผ่าน' : TITLE[page]}</button>
      {page === 'register' && <p className="muted">เราเก็บชื่อผู้ใช้ รหัสผ่านแบบเข้ารหัสทางเดียว เกมล่าสุด เหรียญ และความคืบหน้าเนื้อเรื่อง ไม่ขออีเมลหรือเบอร์โทร ลบบัญชีได้ทุกเมื่อ</p>}
      <div className="acts">{page === 'login' ? <><button type="button" className="link" onClick={() => go('register')}>ยังไม่มีบัญชี สมัครเลย</button><button type="button" className="link" onClick={() => go('reset')}>ลืมรหัสผ่าน</button></> : <button type="button" className="link" onClick={() => go(page === 'delete' ? 'me' : 'login')}>{page === 'delete' ? 'ไม่ลบแล้ว' : 'กลับไปเข้าสู่ระบบ'}</button>}</div></form>}
  </dialog>;
}
