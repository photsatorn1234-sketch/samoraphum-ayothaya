/** ห้องหนึ่งห้อง: ถือ GameState ตัวจริง เดินเวลาตามนาฬิกาเซิร์ฟเวอร์ และเก็บ snapshot กับบันทึกคำสั่งลงดิสก์ */
import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { advance, applyCommand, newGame, toGameDay, touch, viewFor, type GameState, type KingdomId, type MapIndex, type PlayerId, type PlayerView } from 'shared';

export type RoomMeta = { id: string; name: string; speed: number; maxPlayers: number; host: PlayerId; players: { id: PlayerId; name: string; kingdom: KingdomId }[]; seed: number; startedAt?: number };
type LogEntry = { at: number; pid: PlayerId; cmd?: unknown };
export class Room {
  state?: GameState;
  /** ลำดับไฟล์บันทึกคำสั่ง เปลี่ยนทุกครั้งที่เขียน snapshot เพื่อไม่ให้เล่นคำสั่งเดิมซ้ำหลังเปิดเครื่องใหม่ */
  private epoch = 0;
  private io: Promise<unknown> = Promise.resolve();
  /** มีเหตุการณ์ที่ยังไม่ได้ส่งให้ผู้เล่น */
  dirty = false;
  private seen = new Map<PlayerId, number>();
  constructor(readonly meta: RoomMeta, private map: MapIndex, private dir: string, private now: () => number) {}

  get rate() { return this.state && !this.state.result ? this.meta.speed / 60000 : 0; }
  get clock() { return { gameTime: this.state?.time ?? 0, realAt: this.now(), rate: this.rate }; }
  get status() { return !this.state ? 'lobby' as const : this.state.result ? 'ended' as const : 'running' as const; }
  get day() { return this.state ? toGameDay(this.state.time) : 0; }
  has(pid: PlayerId) { return this.meta.players.some((p) => p.id === pid); }

  start() {
    this.meta.startedAt = this.now();
    this.state = newGame(this.map, this.meta.seed, this.meta.players.map((p) => ({ ...p, control: 'human' as const })));
    return this.save();
  }
  /** เดินเวลาให้ทันนาฬิกา */
  tick() {
    if (!this.state || this.state.result) return;
    this.state = advance(this.state, this.map, (this.now() - this.meta.startedAt!) * (this.meta.speed / 60000), () => { this.dirty = true; });
  }
  command(pid: PlayerId, cmd: unknown) {
    if (!this.state) return { ok: false, error: 'ห้องยังไม่เริ่ม' };
    this.tick();
    const r = applyCommand(this.state, this.map, pid, cmd);
    this.state = r.state;
    if (r.result.ok) this.log({ at: this.state.time, pid, cmd });
    return r.result.ok ? { ok: true } : { ok: false, error: r.result.error };
  }
  /** ผู้เล่นยังอยู่หน้าจอ บันทึกไม่ถี่กว่านาทีละครั้ง */
  present(pid: PlayerId) {
    if (!this.state || this.now() - (this.seen.get(pid) ?? 0) < 60000) return;
    this.seen.set(pid, this.now()); this.tick();
    this.state = touch(this.state, pid); this.log({ at: this.state.time, pid });
  }
  view(pid: PlayerId): PlayerView { return viewFor(this.state!, this.map, pid); }

  private log(e: LogEntry) { const f = join(this.dir, `log-${this.epoch}.jsonl`); this.queue(() => appendFile(f, `${JSON.stringify(e)}\n`)); }
  private queue(f: () => Promise<unknown>) { return (this.io = this.io.then(f).catch((e) => console.error('บันทึกห้องไม่สำเร็จ', this.meta.id, e))); }
  save() {
    const old = this.epoch++, body = JSON.stringify({ epoch: this.epoch, meta: this.meta, state: this.state });
    return this.queue(async () => {
      await mkdir(this.dir, { recursive: true });
      const tmp = join(this.dir, 'snapshot.tmp');
      await writeFile(tmp, body); await rename(tmp, join(this.dir, 'snapshot.json'));
      await rm(join(this.dir, `log-${old}.jsonl`), { force: true });
    });
  }
  static async load(dir: string, map: MapIndex, now: () => number) {
    const s = JSON.parse(await readFile(join(dir, 'snapshot.json'), 'utf8')) as { epoch: number; meta: RoomMeta; state?: GameState };
    const r = new Room(s.meta, map, dir, now);
    r.epoch = s.epoch; r.state = s.state;
    const lines = (await readFile(join(dir, `log-${s.epoch}.jsonl`), 'utf8').catch(() => '')).split('\n').filter(Boolean);
    for (const l of lines) {
      let e: LogEntry;
      try { e = JSON.parse(l) as LogEntry; } catch { break; /* บรรทัดสุดท้ายเขียนไม่จบตอนเครื่องดับ */ }
      r.state = advance(r.state!, map, e.at);
      r.state = e.cmd === undefined ? touch(r.state, e.pid) : applyCommand(r.state, map, e.pid, e.cmd).state;
    }
    return r;
  }
}
