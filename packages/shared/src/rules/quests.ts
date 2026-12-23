/** เป้าหมายเล็ก ๆ ระหว่างรอบ: ให้เฉพาะผู้เล่นจริง มีของรางวัล พลาดแล้วไม่เสียอะไร ไม่ใช้ rng ของเกม */
import { B, RESEARCH } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { createRng } from '../rng.ts';
import { DAY, toGameDay } from '../time.ts';
import type { GameState, PlayerId, PlayerState, Quest, QuestKind, ResearchKey } from '../types/index.ts';
import { landCount } from './armies.ts';
import { armiesOf, newId, notify, provincesOf, type Sim } from './core.ts';
import { canAttackProvince, warsOf } from './diplomacy.ts';
import { applyOutcomes, outcomeText, scaled, type Outcome } from './events.ts';
import type { MapIndex } from './map.ts';
import { canResearch } from './research.ts';

const REWARD: Record<QuestKind, Outcome[]> = {
  take: [{ k: 'stock', r: 'elephant', n: 2 }, { k: 'manpower', n: 200 }],
  build: [{ k: 'stock', r: 'timber', n: 120 }, { k: 'stock', r: 'coin', n: 100 }],
  recruit: [{ k: 'stock', r: 'iron', n: 40 }, { k: 'stock', r: 'rice', n: 120 }],
  win: [{ k: 'xp', n: 1 }, { k: 'army', n: 8 }],
  study: [{ k: 'stock', r: 'coin', n: 140 }],
  hold: [{ k: 'stock', r: 'rice', n: 180 }, { k: 'morale', on: 'all', n: 3 }],
};
const Q = B.quests;
export const questReward = (q: Pick<Quest, 'kind' | 'size'>) => REWARD[q.kind].map((o) => scaled(o, q.size));
const measure = (s: GameState, p: PlayerState, kind: QuestKind): number =>
  kind === 'build' ? provincesOf(s, p.id).reduce((n, x) => n + Object.values(x.buildings).reduce((a, b) => a + b, 0), 0)
  : kind === 'recruit' ? armiesOf(s, p.id).reduce((n, a) => n + landCount(a), 0)
  : kind === 'win' ? p.tally?.won ?? 0 : kind === 'study' ? p.research.length : kind === 'hold' ? p.tally?.citiesLost ?? 0 : 0;
/** [ทำได้แล้ว, ต้องการ] */
export function questProgress(s: GameState, pid: PlayerId, q: Quest): [number, number] {
  if (q.kind === 'take') return [s.provinces[q.target!].owner === pid ? 1 : 0, 1];
  const d = measure(s, s.players[pid], q.kind) - q.base;
  return q.kind === 'hold' ? [d <= 0 && s.time >= q.until ? 1 : 0, 1] : [Math.min(q.need, Math.max(0, d)), q.need];
}
export function questText(m: MapIndex, q: Quest): string { return th.quest[q.kind].replace('{city}', q.target ? m.byId[q.target].name : '').replace('{n}', String(q.need)); }

function options(s: GameState, m: MapIndex, p: PlayerState): { kind: QuestKind; need: number; days: number; target?: string }[] {
  const own = provincesOf(s, p.id), seat = m.hops(p.capital), war = warsOf(s, p.id).length > 0, out: ReturnType<typeof options> = [];
  const near = [...new Set(own.flatMap((x) => m.adj[x.id].filter((n) => n.edge.kind !== 'sea').map((n) => n.to)))]
    .filter((id) => m.byId[id].terrain !== 'sea' && s.provinces[id].owner !== p.id && s.provinces[id].vassalOf !== p.id && m.byId[id].points <= 2 && canAttackProvince(s, p.id, s.provinces[id])).sort((a, b) => seat[a] - seat[b] || (a < b ? -1 : 1));
  if (near.length) out.push({ kind: 'take', need: 1, days: Q.days + 1, target: near[0] });
  out.push({ kind: 'build', need: 2, days: Q.days }, { kind: 'recruit', need: 5, days: Q.days });
  if (near.length || war) out.push({ kind: 'win', need: 1, days: Q.days + 1 });
  if (p.researching || (Object.keys(RESEARCH) as ResearchKey[]).some((k) => canResearch(s, p.id, k).ok)) out.push({ kind: 'study', need: 1, days: Q.days + 1 });
  if (war) out.push({ kind: 'hold', need: 1, days: Q.days - 1 });
  return out;
}
/** ตรวจผลทุกชั่วโมงและทุกครั้งที่ยึดเมือง แจกเป้าหมายใหม่ตอนขึ้นวัน */
export function questTick(sim: Sim, dawn = false) {
  const { s, m } = sim, day = toGameDay(s.time);
  if (s.tale || s.result) return;
  for (const p of Object.values(s.players)) {
    if (p.control !== 'human' || p.eliminatedAt !== undefined) continue;
    const q = p.quest;
    if (q) {
      const [a, b] = questProgress(s, p.id, q);
      if (a >= b) {
        const got = questReward(q); applyOutcomes(sim, p, got);
        delete p.quest; p.nextQuest = day + 1; p.questsDone = (p.questsDone ?? 0) + 1;
        notify(s, p.id, 'questDone', { title: questText(m, q), result: got.map((o) => outcomeText(o).text).join(' ') }, q.target);
      } else if (s.time >= q.until || (q.kind === 'take' && !canAttackProvince(s, p.id, s.provinces[q.target!])) || (q.kind === 'hold' && measure(s, p, 'hold') > q.base)) { delete p.quest; p.nextQuest = day + 1; }
      continue;
    }
    if (!dawn || day < (p.nextQuest ?? Q.firstDay)) continue;
    const list = options(s, m, p).filter((o) => o.kind !== p.lastQuest), rng = createRng(s.rng ^ Math.imul(day + 7, 0x9e3779b1)), o = list[Math.floor(rng() * list.length)];
    if (!o) continue;
    p.lastQuest = o.kind;
    p.quest = { id: newId(s, 'q'), kind: o.kind, need: o.need, base: measure(s, p, o.kind), at: s.time, until: s.time + o.days * DAY, size: +(1 + B.events.perCity * Math.max(0, provincesOf(s, p.id).length - 6)).toFixed(2), ...(o.target ? { target: o.target } : {}) };
  }
}
