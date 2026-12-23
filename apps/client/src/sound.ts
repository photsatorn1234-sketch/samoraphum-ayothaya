/** ฆ้องสังเคราะห์ ไม่ใช้ไฟล์เสียงภายนอก */
let ctx: AudioContext | undefined;
export function chime() {
  try {
    ctx ??= new AudioContext();
    const t = ctx.currentTime, out = ctx.createGain();
    out.gain.setValueAtTime(0.12, t); out.gain.exponentialRampToValueAtTime(0.0001, t + 2.2); out.connect(ctx.destination);
    for (const [f, g] of [[146, 1], [219, 0.5], [311, 0.35], [402, 0.2]]) { const o = ctx.createOscillator(), a = ctx.createGain(); o.frequency.setValueAtTime(f * 1.02, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.3); a.gain.value = g; o.connect(a).connect(out); o.start(t); o.stop(t + 2.3); }
  } catch { /* เบราว์เซอร์ไม่ให้เล่นเสียงก่อนแตะจอ */ }
}
