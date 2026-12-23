/** โฮสต์จำลองในเบราว์เซอร์: ทำหน้าที่เดียวกับเซิร์ฟเวอร์ ส่งออกเฉพาะ PlayerView */
import { DAY, advance, applyCommand, loadMap, newGame, toGameDay, touch, viewFor, type Command, type Difficulty, type GameState, type KingdomId } from 'shared';
import mapJson from 'shared/maps/ayothaya-full.json';
import { clearSave, readSave, writeSave } from './save.ts';

export type ToWorker =
  | { t: 'new'; kingdom: KingdomId; difficulty: Difficulty; seed: number } | { t: 'load' }
  | { t: 'rate'; rate: number } | { t: 'cmd'; id: number; cmd: Command } | { t: 'save'; id: number };
const map = loadMap(mapJson), ME = 'me';
let state: GameState | undefined, rate = 0, base = 0, real = Date.now(), savedDay = 0;
const clock = () => ({ gameTime: state?.time ?? 0, realAt: Date.now(), rate });
const post = () => { if (state) postMessage({ t: 'view', view: viewFor(state, map, ME), clock: clock() }); };
const save = () => (state ? (state.result ? clearSave() : writeSave({ key: 'solo', state, me: ME, kingdom: state.players[ME].kingdom, savedAt: Date.now() })) : Promise.resolve());
const rebase = () => { base = state?.time ?? 0; real = Date.now(); };

function tick() {
  if (!state || !rate) return;
  // ถ้าเครื่องช้าหรือแท็บหลับ ไม่กระโดดข้ามเกินครึ่งวันในเกมต่อครั้ง
  let to = base + (Date.now() - real) * rate;
  if (to - state.time > DAY / 2) { to = state.time + DAY / 2; base = to; real = Date.now(); }
  // ผู้เล่นคนเดียวอยู่หน้าจอเสมอ จึงไม่นับว่าขาดเกม
  state = touch(state, ME);
  let events = 0;
  state = advance(state, map, to, () => events++);
  if (events) post();
  const d = toGameDay(state.time);
  if (d !== savedDay) { savedDay = d; void save(); }
}
setInterval(tick, 200);
onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.t === 'new') { state = newGame(map, data.seed, [{ id: ME, name: 'ผู้เล่น', kingdom: data.kingdom, control: 'human' }], data.difficulty); rebase(); await save(); post(); }
  if (data.t === 'load') { state = (await readSave())?.state; rebase(); if (state) post(); else postMessage({ t: 'missing' }); }
  if (data.t === 'rate') { tick(); rate = data.rate; rebase(); postMessage({ t: 'clock', clock: clock() }); }
  if (data.t === 'save') { await save(); postMessage({ t: 'ack', id: data.id, ok: true }); }
  if (data.t === 'cmd' && state) {
    tick();
    const r = applyCommand(state, map, ME, data.cmd);
    state = r.state;
    postMessage({ t: 'ack', id: data.id, ok: r.result.ok, error: r.result.ok ? undefined : r.result.error });
    post();
  }
};
