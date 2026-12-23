/** โฮสต์จำลองในเบราว์เซอร์: ทำหน้าที่เดียวกับเซิร์ฟเวอร์ ส่งออกเฉพาะ PlayerView */
import { DAY, advance, applyCommand, briefing, councilOrder, councilWeight, councilsFor, decisionCommands, loadMap, nameOf, newGame, newTale, personaPrompt, th, toGameDay, touch, viewFor, type Command, type Difficulty, type GameState, type KingdomId, type Leader, type MapDef, type MapIndex, type Pace } from 'shared';
import type { BrainConfig, BrainProblem } from './brain-config.ts';
import { clearSave, readSave, writeSave, type SaveKey } from './save.ts';

export type ToWorker =
  | { t: 'new'; map: MapDef; kingdom: KingdomId; difficulty: Difficulty; pace?: Pace; seed: number; tale?: { id: string; hero?: Leader; lost: string[] } } | { t: 'load'; map: MapDef; key: SaveKey }
  | { t: 'rate'; rate: number } | { t: 'cmd'; id: number; cmd: Command } | { t: 'save'; id: number } | { t: 'brain'; cfg?: BrainConfig };
const ME = 'me';
/** ได้มากับข้อความแรก ก่อนจะมี state เสมอ */
let map: MapIndex;
let state: GameState | undefined, rate = 0, base = 0, real = Date.now(), savedDay = 0;
const clock = () => ({ gameTime: state?.time ?? 0, realAt: Date.now(), rate });
const post = () => { if (state) postMessage({ t: 'view', view: viewFor(state, map, ME), clock: clock() }); };
const slot = (): SaveKey => (state?.tale ? 'tale' : 'solo');
const save = () => (state ? (state.result ? clearSave(slot()) : writeSave({ key: slot(), state, me: ME, kingdom: state.players[ME].kingdom, savedAt: Date.now() })) : Promise.resolve());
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

// ---- กษัตริย์ AI ที่คิดด้วยโมเดลภาษา: เรียกทีละอาณาจักร ถ้าเรียกไม่ได้ AI แบบกฎเล่นต่อเอง ----
const REST = 60000, RETRY = 60000, MAX = 2;
let cfg: BrainConfig | undefined, problem: BrainProblem | undefined, blockedUntil = 0, lastRound = 0;
const urgent = new Map<string, string>(), busy = new Map<string, boolean>(), met = new Map<string, number>(), failed = new Map<string, string[]>(), tries = new Map<string, number>();
const tell = () => postMessage({ t: 'brain', status: { spent: cfg?.spent ?? 0, thinking: [...busy.keys()], writing: [...new Set([...urgent.keys(), ...[...busy].filter(([, w]) => w).map(([k]) => k)])], problem } });
const halt = (p: BrainProblem) => { problem = p; if (p === 'busy' || p === 'network' || p === 'reply') blockedUntil = Date.now() + (p === 'reply' ? 5000 : RETRY); else { blockedUntil = Infinity; urgent.clear(); } };
async function council(id: string, reason?: string) {
  if (!state || !cfg) return;
  const seed = cfg, view = viewFor(state, map, id);
  busy.set(id, !!reason); met.set(id, Date.now()); tell();
  try {
    const { BrainError, askKing } = await import('./brain.ts');
    let cost = 0;
    try {
      const r = await askKing(seed, personaPrompt(view), briefing(view, map, failed.get(id)), reason);
      cost = r.cost;
      if (state.players[id].eliminatedAt === undefined && !state.result) {
        tick();
        const miss: string[] = [];
        for (const c of decisionCommands(viewFor(state, map, id), map, r.decision)) {
          const x = applyCommand(state, map, id, c);
          state = x.state;
          if (!x.result.ok) miss.push(`${c.type === 'propose' ? `${th.proposal[c.kind]} ถึง ${nameOf(state, c.to)}` : c.type === 'setRelation' ? `${th.relation[c.relation]}กับ${nameOf(state, c.to)}` : c.type}: ${x.result.error}`);
        }
        failed.set(id, miss); tries.delete(id); problem = undefined; post();
      }
    } catch (e) { cost = e instanceof BrainError ? e.cost : 0; if (cfg?.key === seed.key && cfg.model === seed.model) {
      halt(e instanceof BrainError ? e.problem : 'reply');
      // สาส์นที่ยังไม่ได้ตอบ: ลองใหม่ไม่เกินสองครั้ง
      const n = (tries.get(id) ?? 0) + 1;
      if (reason && blockedUntil !== Infinity && n <= 2 && !urgent.has(id)) { tries.set(id, n); urgent.set(id, reason); } else tries.delete(id);
    } }
    if (cfg) { cfg.spent += cost; if (cfg.spent >= cfg.cap) halt('cap'); }
  } catch { halt('network'); }
  busy.delete(id); tell();
}
function convene() {
  if (!cfg || !state || state.result || state.tale || Date.now() < blockedUntil || busy.size >= MAX) return;
  const next = [...urgent].find(([k]) => !busy.has(k));
  if (next) { urgent.delete(next[0]); void council(next[0], next[1]); return; }
  // ประชุมตามรอบเฉพาะตอนเวลาเดิน อาณาจักรที่เกี่ยวกับผู้เล่นได้คิดบ่อยกว่า
  if (!rate || Date.now() - lastRound < REST) return;
  const v = viewFor(state, map, ME), now = Date.now(), id = councilOrder(v, map).filter((k) => !busy.has(k)).sort((a, b) => (now - (met.get(b) ?? 0)) * councilWeight(v, map, b) - (now - (met.get(a) ?? 0)) * councilWeight(v, map, a))[0];
  lastRound = now;
  if (id) void council(id);
}
const summon = (c: Command) => {
  if (!cfg || !state || state.tale || blockedUntil === Infinity) return;
  const v = viewFor(state, map, ME), me = `${nameOf(v, ME)}[${ME}]`;
  const why = c.type === 'chat' ? `เพิ่งมีสาส์นจาก ${me} ถึง${c.to === 'all' ? 'ทุกเมือง' : 'คุณ'}: ${JSON.stringify(c.text)} ตอบกลับถึง ${c.to === 'all' ? `all หรือ ${me}` : me} ใน letters อย่างน้อยหนึ่งฉบับ และปรับแผนถ้าสาส์นนี้ทำให้ต้องเปลี่ยน`
    : c.type === 'propose' ? `${me} เพิ่ง${c.kind === 'gift' ? 'ส่งของกำนัลให้คุณ' : `ยื่นข้อเสนอ: ${th.proposal[c.kind]} ตัดสินใจใน answers`} แล้วส่งสาส์นตอบเขาหนึ่งฉบับ`
    : c.type === 'setRelation' ? `${me} เพิ่งเปลี่ยนความสัมพันธ์กับคุณเป็น ${th.relation[c.relation]} ปรับแผนแล้วส่งสาส์นตอบเขาหนึ่งฉบับ` : '';
  for (const id of councilsFor(v, map, c)) urgent.set(id, why);
  if (urgent.size) { blockedUntil = 0; tell(); convene(); }
};
setInterval(tick, 200);
setInterval(convene, 500);
onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.t === 'new' || data.t === 'load') map = loadMap(data.map);
  if (data.t === 'new') { const seat = { id: ME, name: 'ผู้เล่น', kingdom: data.kingdom, control: 'human' } as const; state = data.tale ? newTale(map, data.seed, data.tale.id, seat, data.difficulty, data.tale.hero, data.tale.lost) : newGame(map, data.seed, [seat], data.difficulty, data.pace); rebase(); await save(); post(); }
  if (data.t === 'load') { state = (await readSave(data.key))?.state; rebase(); if (state && state.mapId !== map.def.id) state = undefined; if (state) post(); else postMessage({ t: 'missing' }); }
  if (data.t === 'brain') { cfg = data.cfg; problem = undefined; blockedUntil = 0; urgent.clear(); if (cfg && cfg.spent >= cfg.cap) halt('cap'); tell(); }
  if (data.t === 'rate') { tick(); rate = data.rate; rebase(); postMessage({ t: 'clock', clock: clock() }); }
  if (data.t === 'save') { await save(); postMessage({ t: 'ack', id: data.id, ok: true }); }
  if (data.t === 'cmd' && state) {
    tick();
    const r = applyCommand(state, map, ME, data.cmd);
    state = r.state;
    if (r.result.ok) summon(data.cmd);
    postMessage({ t: 'ack', id: data.id, ok: r.result.ok, error: r.result.ok ? undefined : r.result.error });
    post();
  }
};
