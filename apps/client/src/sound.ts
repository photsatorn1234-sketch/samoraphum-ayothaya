/** เสียงทั้งหมดสังเคราะห์สดด้วย Web Audio ไม่ใช้ไฟล์เสียงภายนอก ทำนองแต่งใหม่จากการสุ่มในบันไดเสียงไทย */
export type AudioPrefs = { on: boolean; music: number; fx: number; amb: number };
export type Sfx = 'click' | 'deny' | 'coin' | 'build' | 'done' | 'recruit' | 'march' | 'arrive' | 'page' | 'learned' | 'letter' | 'offer' | 'gong' | 'war' | 'peace' | 'win' | 'lose' | 'taken' | 'lost' | 'spy' | 'triumph' | 'fall' | 'clash' | 'cannon' | 'blockade' | 'seafight';
export type Scene = { play: boolean; mode: 'peace' | 'war'; battle: boolean; /** ศึกของเราเป็นศึกทางน้ำ */ naval: boolean; season: 'dry' | 'earlyRain' | 'flood' };

const KEY = 'samo-audio';
const level = (x: unknown, d: number) => (typeof x === 'number' && x >= 0 && x <= 1 ? x : d);
export const readAudio = (): AudioPrefs => { let p: Partial<AudioPrefs> = {}; try { p = (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Partial<AudioPrefs>; } catch { /* ใช้ค่าเริ่มต้น */ } return { on: p.on !== false, music: level(p.music, 0.5), fx: level(p.fx, 0.7), amb: level(p.amb, 0.5) }; };
export const keepAudio = (p: AudioPrefs) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ไม่จำ */ } };

/** บันไดเสียงไทยแบ่งหนึ่งช่วงคู่แปดเป็นเจ็ดส่วนเท่ากัน */
const tone = (n: number) => 293.7 * 2 ** (n / 7);
const PENTA = [0, 1, 2, 4, 5], step = (i: number) => PENTA[((i % 5) + 5) % 5] + 7 * Math.floor(i / 5);

/** เครื่องดนตรีและเสียงประกอบ ใช้ได้ทั้งเล่นสดและเรนเดอร์ออฟไลน์เพื่อตรวจ */
export function createKit(ctx: BaseAudioContext) {
  const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const env = (to: AudioNode, t: number, peak: number, len: number, attack = 0.003) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len); g.connect(to); return g; };
  const osc = (to: AudioNode, t: number, f: number, peak: number, len: number, o: { type?: OscillatorType; to?: number; bend?: number; attack?: number } = {}) => {
    const n = ctx.createOscillator(); n.type = o.type ?? 'sine'; n.frequency.setValueAtTime(f, t); if (o.to) n.frequency.exponentialRampToValueAtTime(o.to, t + (o.bend ?? len));
    n.connect(env(to, t, peak, len, o.attack)); n.start(t); n.stop(t + len + (o.attack ?? 0.003) + 0.05); return n;
  };
  const hiss = (to: AudioNode, t: number, type: BiquadFilterType, f: number, peak: number, len: number, o: { q?: number; attack?: number; to?: number } = {}) => {
    const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(); n.buffer = noise; n.loop = true; b.type = type; b.Q.value = o.q ?? 0.8; b.frequency.setValueAtTime(f, t); if (o.to) b.frequency.exponentialRampToValueAtTime(o.to, t + len);
    n.connect(b).connect(env(to, t, peak, len, o.attack)); n.start(t, Math.random() * 2); n.stop(t + len + (o.attack ?? 0.003) + 0.05);
  };
  const I = {
    ranat: (to: AudioNode, t: number, n: number, v = 1) => { const f = tone(n); osc(to, t, f, 0.22 * v, 0.55); osc(to, t, f * 3.93, 0.06 * v, 0.14); hiss(to, t, 'bandpass', 1900, 0.05 * v, 0.02); },
    khong: (to: AudioNode, t: number, n: number, v = 1) => { const f = tone(n) / 2; osc(to, t, f, 0.18 * v, 1.7); osc(to, t, f * 2.01, 0.08 * v, 1.1); osc(to, t, f * 2.74, 0.04 * v, 0.6); },
    khlui: (to: AudioNode, t: number, n: number, len: number, v = 1) => {
      const f = tone(n), o = osc(to, t, f * 0.97, 0.085 * v, len, { type: 'triangle', to: f, bend: 0.09, attack: 0.09 }), l = ctx.createOscillator(), g = ctx.createGain(); l.frequency.value = 5.2; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(f * 0.011, t + 0.45); l.connect(g).connect(o.frequency); l.start(t); l.stop(t + len + 0.2); hiss(to, t, 'bandpass', f * 2, 0.012 * v, len, { q: 3, attack: 0.08 });
    },
    ching: (to: AudioNode, t: number, open: boolean, v = 1) => { const len = open ? 1.1 : 0.09; osc(to, t, 3120, 0.03 * v, len); osc(to, t, 4710, 0.02 * v, len * 0.8); osc(to, t, 6630, 0.01 * v, len * 0.5); },
    drum: (to: AudioNode, t: number, low: boolean, v = 1) => { osc(to, t, low ? 150 : 260, 0.42 * v, low ? 0.42 : 0.2, { to: low ? 62 : 165, bend: 0.09 }); hiss(to, t, 'lowpass', low ? 700 : 1800, 0.13 * v, 0.06); },
    gong: (to: AudioNode, t: number, v = 1) => { for (const [f, g] of [[146, 1], [219, 0.5], [311, 0.35], [402, 0.2]]) osc(to, t, f * 1.02, 0.17 * g * v, 2.6, { to: f, bend: 0.3 }); },
    horn: (to: AudioNode, t: number, f: number, len: number, v = 1) => { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.setValueAtTime(350, t); b.frequency.linearRampToValueAtTime(1100, t + 0.25); b.connect(to); osc(b, t, f * 0.94, 0.15 * v, len, { type: 'sawtooth', to: f, bend: 0.14, attack: 0.08 }); osc(b, t, f * 1.006, 0.1 * v, len, { type: 'sawtooth', attack: 0.1 }); },
    knock: (to: AudioNode, t: number, v = 1) => { osc(to, t, 720, 0.2 * v, 0.07, { to: 520 }); hiss(to, t, 'bandpass', 2300, 0.18 * v, 0.03); },
    blade: (to: AudioNode, t: number, v = 1) => { const f = 1500 + Math.random() * 900; for (const [k, g] of [[1, 1], [1.52, 0.7], [2.31, 0.4]]) osc(to, t, f * k, 0.05 * g * v, 0.28); hiss(to, t, 'highpass', 4200, 0.07 * v, 0.05); },
    cannon: (to: AudioNode, t: number, v = 1) => { osc(to, t, 95, 0.4 * v, 0.7, { to: 36, bend: 0.3 }); hiss(to, t, 'lowpass', 1300, 0.4 * v, 0.8, { to: 160 }); },
    splash: (to: AudioNode, t: number, v = 1) => { hiss(to, t, 'bandpass', 900, 0.22 * v, 0.5, { attack: 0.03, to: 2600 }); hiss(to, t + 0.08, 'highpass', 3200, 0.05 * v, 0.6, { attack: 0.05 }); },
    bird: (to: AudioNode, t: number, v = 1) => { const f = 2300 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) osc(to, t + i * 0.13, f, 0.035 * v, 0.08, { to: f * (1.15 + Math.random() * 0.25), attack: 0.015 }); },
    thunder: (to: AudioNode, t: number, v = 1) => hiss(to, t, 'lowpass', 260, 0.3 * v, 3.2, { to: 70, attack: 0.25 }),
  };
  const S: Record<Sfx, (to: AudioNode, t: number) => void> = {
    click: (o, t) => I.knock(o, t, 0.22), deny: (o, t) => { I.drum(o, t, false, 0.5); I.drum(o, t + 0.12, true, 0.5); },
    coin: (o, t) => [0, 0.07, 0.15].forEach((d, i) => { osc(o, t + d, 2700 + i * 420, 0.06, 0.22); osc(o, t + d, 4300 + i * 510, 0.03, 0.16); }),
    build: (o, t) => [0, 0.19, 0.38].forEach((d, i) => I.knock(o, t + d, 0.8 + i * 0.15)),
    done: (o, t) => [2, 4, 7].forEach((n, i) => I.ranat(o, t + i * 0.1, n, 1.1)),
    recruit: (o, t) => [0, 0.16, 0.32, 0.4].forEach((d, i) => I.drum(o, t + d, i !== 2, 0.75)),
    march: (o, t) => { I.horn(o, t, 220, 0.55, 0.8); [0.1, 0.38, 0.66, 0.94].forEach((d, i) => I.drum(o, t + d, i % 2 === 0, 0.6)); },
    arrive: (o, t) => { I.drum(o, t, true, 0.6); I.drum(o, t + 0.2, false, 0.5); I.ching(o, t + 0.2, true, 0.8); },
    page: (o, t) => { hiss(o, t, 'bandpass', 1700, 0.13, 0.22, { attack: 0.06, to: 4200 }); hiss(o, t + 0.2, 'bandpass', 3000, 0.08, 0.12, { attack: 0.03 }); },
    learned: (o, t) => [0, 2, 4, 5, 7].forEach((n, i) => I.khong(o, t + i * 0.12, n + 7, 0.8)),
    letter: (o, t) => { hiss(o, t, 'bandpass', 2400, 0.09, 0.18, { attack: 0.05 }); I.khlui(o, t + 0.15, 4, 0.3, 1.6); I.khlui(o, t + 0.45, 7, 0.7, 1.6); },
    offer: (o, t) => { I.khong(o, t, 9, 1.1); I.khong(o, t + 0.22, 11, 1.1); I.ching(o, t + 0.22, true); },
    gong: (o, t) => I.gong(o, t), war: (o, t) => { I.gong(o, t, 1.1); I.horn(o, t + 0.25, 147, 1, 1); [0.5, 0.75, 1, 1.12, 1.25].forEach((d) => I.drum(o, t + d, true, 0.8)); },
    peace: (o, t) => { [7, 5, 4, 2].forEach((n, i) => I.khong(o, t + i * 0.2, n + 5, 0.9)); I.khlui(o, t + 0.8, 7, 1.1, 1.2); },
    win: (o, t) => { [0, 2, 4, 7].forEach((n, i) => I.ranat(o, t + i * 0.11, n + 2, 1.2)); I.ching(o, t + 0.45, true, 1.3); I.drum(o, t + 0.45, true, 0.7); },
    lose: (o, t) => { [5, 4, 2, 0].forEach((n, i) => I.khong(o, t + i * 0.26, n, 1)); I.drum(o, t + 0.8, true, 0.6); },
    taken: (o, t) => { I.horn(o, t, 294, 0.45, 0.9); I.horn(o, t + 0.35, 396, 0.8, 0.9); I.gong(o, t + 0.35, 0.6); [0, 0.18, 0.35].forEach((d) => I.drum(o, t + d, true, 0.7)); },
    lost: (o, t) => { I.gong(o, t, 1); I.horn(o, t + 0.2, 196, 0.6, 0.8); I.horn(o, t + 0.75, 147, 1.1, 0.8); },
    spy: (o, t) => { I.khlui(o, t, 0, 0.25, 1.1); I.khlui(o, t + 0.28, 1, 0.5, 1.1); I.knock(o, t + 0.6, 0.35); },
    triumph: (o, t) => { [0, 2, 4, 7, 9, 11, 14].forEach((n, i) => { I.ranat(o, t + i * 0.16, n, 1.2); I.khong(o, t + i * 0.16, n, 0.7); }); [0.96, 1.4, 1.84].forEach((d) => { I.drum(o, t + d, true, 0.8); I.ching(o, t + d, true, 1.2); }); I.gong(o, t + 1.84, 1); },
    fall: (o, t) => { [7, 5, 4, 2, 0].forEach((n, i) => I.khlui(o, t + i * 0.5, n - 2, 0.6, 1.5)); I.gong(o, t + 2.5, 0.9); },
    clash: (o, t) => { for (let i = 0; i < 4; i++) I.blade(o, t + Math.random() * 1.1, 0.9); I.drum(o, t + Math.random() * 0.4, true, 0.35); if (Math.random() < 0.4) I.cannon(o, t + Math.random(), 0.55); },
    cannon: (o, t) => { I.cannon(o, t, 0.9); I.splash(o, t + 0.55, 0.9); I.cannon(o, t + 0.8, 0.7); I.splash(o, t + 1.4, 0.7); },
    blockade: (o, t) => { I.horn(o, t, 165, 0.7, 0.9); I.horn(o, t + 0.8, 165, 0.7, 0.9); I.cannon(o, t + 0.5, 0.7); I.splash(o, t + 1.1, 0.8); I.gong(o, t + 1.5, 0.7); },
    seafight: (o, t) => { const d = Math.random() * 0.5; I.cannon(o, t + d, 0.6); I.splash(o, t + d + 0.5, 0.8); if (Math.random() < 0.5) I.cannon(o, t + d + 0.9, 0.45); I.blade(o, t + Math.random(), 0.6); I.drum(o, t + Math.random() * 0.4, true, 0.35); },
  };
  /** เสียงก้องของลานวัง */
  const hall = () => { const c = ctx.createConvolver(), b = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate); for (let k = 0; k < 2; k++) { const x = b.getChannelData(k); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 3.2; } c.buffer = b; return c; };
  return { I, S, noise, hall };
}
type Kit = ReturnType<typeof createKit>;

/** ท่อนละ 32 จังหวะย่อย เรียงแบบ ก ก ข ก แล้วแต่งท่อนใหม่ */
export function composer() {
  const phrase = (at: number) => { let i = at; return Array.from({ length: 32 }, (_, k) => { if (k % 8 === 7) i = Math.round((i + at) / 2); else i += [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]; i = Math.max(-2, Math.min(9, i)); return k % 2 === 0 || Math.random() < 0.38 ? i : undefined; }); };
  let a = phrase(3), b = phrase(6), n = 0;
  return (kit: Kit, to: AudioNode, t: number, war: boolean) => {
    const k = n % 32, part = Math.floor(n / 32) % 4, line = part === 2 ? b : a, m = line[k], s = war ? 0.155 : 0.27, { I } = kit;
    if (m !== undefined && (war || part !== 1 || k % 4 === 0)) { I.ranat(to, t, step(m), k % 8 === 0 ? 1 : 0.72); if (war && k % 4 === 0) I.ranat(to, t, step(m) - 7, 0.6); }
    if (k % 4 === 0) I.khong(to, t, step(m ?? 0) - (k % 8 ? 0 : 7), war ? 0.6 : 0.8);
    if (!war && (part === 1 || part === 2) && k % 8 === 0) I.khlui(to, t, step(line[k] ?? 2) + 7, s * 7, 0.8);
    // ฉิ่งกับฉับสลับกัน ฉับลงจังหวะหนัก
    if (k % 8 === 4) I.ching(to, t, true, 0.8); if (k % 8 === 0) I.ching(to, t, false, 1);
    if (war ? [0, 3, 4, 6].includes(k % 8) : [0, 5].includes(k % 8)) I.drum(to, t, k % 8 === 0 || k % 8 === 4, war ? 0.55 : 0.22);
    n++; if (n % 128 === 0) { a = phrase(2 + Math.floor(Math.random() * 3)); b = phrase(5 + Math.floor(Math.random() * 3)); }
    return s;
  };
}

type Live = { ctx: AudioContext; kit: Kit; all: GainNode; music: GainNode; fx: GainNode; amb: GainNode; rain: GainNode; meter: AnalyserNode };
let live: Live | undefined, prefs = readAudio(), scene: Scene = { play: false, mode: 'peace', battle: false, naval: false, season: 'dry' }, next = 0, clashAt = 0, natureAt = 0;
const beat = composer(), last: Partial<Record<Sfx, number>> = {};
const glide = (g: GainNode, x: number, s = 0.4) => g.gain.setTargetAtTime(x, g.context.currentTime, s);
function mix() {
  if (!live) return;
  glide(live.all, prefs.on ? 0.9 : 0, 0.05); glide(live.fx, prefs.fx, 0.05); glide(live.music, scene.play ? prefs.music * (scene.battle ? 0.6 : 0.8) : 0, 0.5); glide(live.amb, scene.play ? prefs.amb : 0, 0.6);
  glide(live.rain, scene.season === 'flood' ? 0.13 : scene.season === 'earlyRain' ? 0.06 : 0, 1.5);
}
/** เบราว์เซอร์ให้เริ่มเสียงได้หลังผู้เล่นแตะครั้งแรกเท่านั้น */
function wake() {
  if (!prefs.on || document.hidden) return;
  try {
    if (!live) {
      const ctx = new AudioContext(), kit = createKit(ctx), G = (to: AudioNode, x = 0) => { const g = ctx.createGain(); g.gain.value = x; g.connect(to); return g; };
      const cap = ctx.createDynamicsCompressor(), meter = ctx.createAnalyser(); cap.threshold.value = -14; cap.ratio.value = 8; cap.connect(meter).connect(ctx.destination);
      const all = G(cap, 0.9), music = G(all), fx = G(all, prefs.fx), amb = G(all), hall = kit.hall(), wet = G(all, 0.22); music.connect(hall); fx.connect(hall); hall.connect(wet);
      const bed = (type: BiquadFilterType, f: number, to: AudioNode) => { const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(); n.buffer = kit.noise; n.loop = true; b.type = type; b.frequency.value = f; n.connect(b).connect(to); n.start(); };
      const river = G(amb, 0.06), swell = ctx.createOscillator(), depth = G(river.gain as unknown as AudioNode, 0.03), rain = G(amb); swell.frequency.value = 0.11; swell.connect(depth); swell.start(); bed('lowpass', 420, river); bed('highpass', 2600, rain);
      live = { ctx, kit, all, music, fx, amb, rain, meter }; next = 0; mix();
      setInterval(pump, 120);
    }
    if (live.ctx.state !== 'running') void live.ctx.resume();
  } catch { /* เครื่องนี้เล่นเสียงไม่ได้ เกมเล่นต่อแบบเงียบ */ }
}
function pump() {
  if (!live || !prefs.on || live.ctx.state !== 'running' || !scene.play) return;
  const { ctx, kit, music, fx, amb } = live, t = ctx.currentTime, war = scene.mode === 'war' || scene.battle;
  if (next < t) next = t + 0.1;
  while (next < t + 0.45) { if (prefs.music > 0) next += beat(kit, music, next, war); else next += 0.3; }
  if (scene.battle && t > clashAt) { (scene.naval ? kit.S.seafight : kit.S.clash)(fx, t + 0.05); clashAt = t + 1.6 + Math.random() * 2.2; }
  if (t > natureAt) { if (natureAt && prefs.amb > 0) { if (scene.season === 'dry') kit.I.bird(amb, t + 0.05); else if (Math.random() < (scene.season === 'flood' ? 0.45 : 0.2)) kit.I.thunder(amb, t + 0.05); } natureAt = t + 5 + Math.random() * 9; }
}
export function play(k: Sfx) {
  if (!live || !prefs.on || !prefs.fx || live.ctx.state !== 'running') return;
  const t = live.ctx.currentTime;
  if (t - (last[k] ?? -9) < (k === 'click' ? 0.05 : 0.6)) return; // เร่งเวลาแล้วเหตุการณ์มาพร้อมกันหลายเรื่อง ไม่ให้เสียงซ้อนจนดังลั่น
  last[k] = t; live.kit.S[k](live.fx, t + 0.01);
}
export function setAudio(p: AudioPrefs) { prefs = p; keepAudio(p); if (p.on) wake(); mix(); }
export function setScene(s: Partial<Scene>) { const old = scene; scene = { ...scene, ...s }; if ((Object.keys(s) as (keyof Scene)[]).some((k) => old[k] !== scene[k])) mix(); }
/** ความดังตอนนี้ ใช้ในเทสต์ */
export const loudness = () => { if (!live) return 0; const b = new Float32Array(live.meter.fftSize); live.meter.getFloatTimeDomainData(b); return Math.sqrt(b.reduce((n, x) => n + x * x, 0) / b.length); };

if (typeof document !== 'undefined') {
  for (const e of ['pointerup', 'keydown', 'touchend']) addEventListener(e, wake, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) void live?.ctx.suspend(); else wake(); });
  addEventListener('click', (e) => { if ((e.target as HTMLElement).closest?.('button:not(:disabled), input[type=checkbox], input[type=radio]')) play('click'); });
}
