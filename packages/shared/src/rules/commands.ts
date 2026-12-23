import { z } from 'zod';
import { B } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { DAY } from '../time.ts';
import type { PlayerId, UnitKey } from '../types/index.ts';
import { disbandArmy, mergeArmies, orderRecruit, setStance, splitArmy } from './armies.ts';
import { cancelBuild, moveCapital, orderBuild, toggleBuilding } from './buildings.ts';
import { fail, newId, ok, type Result, type Sim } from './core.ts';
import { declareRelation, leaveCoalition, propose, respond, vassalizeCity } from './diplomacy.ts';
import { decide } from './events.ts';
import { TALE_FIXED, hear } from './tale.ts';
import { cancelMove, orderMove } from './movement.ts';
import { startResearch } from './research.ts';
import { hireSpy, moveSpy, startMission } from './spies.ts';
import { cancelOrder, placeOrder, portTrade, sendTradeVoyage } from './trade.ts';

const id = z.string().min(1).max(64), n = z.number().finite();
const unit = z.enum(['levy', 'swordsman', 'archer', 'musketeer', 'cavalry', 'warElephant', 'gunElephant', 'cannon', 'raftBoat', 'fireRaft', 'warGalley', 'gunship', 'junk', 'mercenary', 'general']);
const building = z.enum(['palace', 'barracks', 'smithy', 'powderWorks', 'kraal', 'shipyard', 'dike', 'market', 'temple', 'walls', 'road', 'outpost', 'granary', 'sawmill', 'ironMine', 'fishery', 'customs', 'clinic', 'drillGround', 'riverFort']);
const resource = z.enum(['rice', 'timber', 'iron', 'elephant', 'gunpowder', 'forestGoods', 'coin']);
const research = z.enum(['treatise', 'matchlock', 'gunElephant', 'siegeCannon', 'galley', 'canals', 'newForts', 'oceanJunk', 'weirs', 'fairs', 'mining', 'royalJunk', 'departments', 'provincial', 'envoys', 'tributary']);
const cost = z.object(Object.fromEntries(resource.options.map((k) => [k, n.min(0).optional()])) as Record<z.infer<typeof resource>, z.ZodOptional<z.ZodNumber>>).strict();
const c = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.object({ type: z.literal(type), ...shape });

export const commandSchema = z.discriminatedUnion('type', [
  c('moveArmy', { armyId: id, target: id }), c('cancelMove', { armyId: id }), c('splitArmy', { armyId: id, units: z.record(unit, n.int().min(0)) }),
  c('mergeArmies', { ids: z.array(id).min(2).max(50) }), c('disbandArmy', { armyId: id }), c('setStance', { armyId: id, stance: z.enum(['aggressive', 'defensive', 'retreatAt30']) }),
  c('recruit', { provinceId: id, unit, count: n.int().min(1).max(20) }), c('build', { provinceId: id, building }), c('cancelBuild', { provinceId: id }),
  c('toggleBuilding', { provinceId: id, building }), c('moveCapital', { provinceId: id }), c('research', { key: research }),
  c('setRelation', { to: id, relation: z.enum(['war', 'embargo', 'peace']) }),
  c('propose', { to: id, kind: z.enum(['peace', 'truce', 'passage', 'sharedIntel', 'becomeVassal', 'demandVassal', 'cedeProvince', 'gift', 'coalition']), terms: z.object({ tributeRate: n.optional(), provinceId: id.optional(), resources: cost.optional() }).optional() }),
  c('respondProposal', { id, accept: z.boolean() }), c('leaveCoalition', {}), c('vassalizeCity', { provinceId: id, gift: n.min(0).max(100000) }),
  c('placeOrder', { side: z.enum(['buy', 'sell']), resource, qty: n.int().min(1).max(100000), price: n.positive().max(1000) }), c('cancelOrder', { id }),
  c('sendVoyage', { armyId: id, portId: z.enum(['china', 'japan', 'malacca', 'india']), cargo: cost, buy: cost }),
  c('portTrade', { provinceId: id, resource, qty: n.int().min(-1000).max(1000) }),
  c('hireSpy', {}), c('moveSpy', { spyId: id, to: id }), c('startMission', { spyId: id, kind: z.enum(['scout', 'counterIntel', 'burnGranary', 'incite', 'sabotage', 'demoralize']) }),
  c('chat', { to: id, text: z.string().trim().min(1).max(300) }), c('setPlan', { stance: z.enum(['attack', 'defend', 'balanced']), targets: z.array(id).max(4), hold: z.array(id).max(3), note: z.string().max(400) }),
  c('hear', { n: n.int().min(0).max(99) }),
  c('decide', { id, choice: n.int().min(0).max(5) }),
  c('readNotifications', { ids: z.array(id).max(100) }),
]);
export type Command = z.infer<typeof commandSchema>;

/** ประตูเดียวที่คำสั่งของผู้เล่นและ AI เข้ามาแก้ state */
export function execute(sim: Sim, pid: PlayerId, x: Command): Result<unknown> {
  const { s } = sim, p = s.players[pid];
  if (!p) return fail(th.err.invalid);
  if (x.type === 'readNotifications') { for (const k of s.notifications) if (k.playerId === pid && x.ids.includes(k.id)) k.read = true; return ok; }
  if (x.type === 'chat') {
    if (x.to !== 'all' && x.to !== 'coalition' && !s.players[x.to]) return fail(th.err.invalid);
    s.chat.push({ id: newId(s, 'h'), from: pid, to: x.to, text: x.text, at: s.time });
    if (s.chat.length > 400) s.chat.shift();
    return ok;
  }
  if (x.type === 'hear') return hear(s, x.n);
  if (s.result) return fail(th.err.ended);
  if (s.tale && TALE_FIXED.includes(x.type)) return fail(th.err.tale);
  if (p.eliminatedAt !== undefined) return fail(th.err.out);
  if (x.type === 'setPlan') {
    if ([...x.targets, ...x.hold].some((k) => !s.provinces[k])) return fail(th.err.invalid);
    p.plan = { stance: x.stance, targets: x.targets, hold: x.hold, note: x.note, until: s.time + B.ai.planDays * DAY };
    return ok;
  }
  switch (x.type) {
    case 'moveArmy': return orderMove(sim, pid, x.armyId, x.target);
    case 'cancelMove': return cancelMove(sim, pid, x.armyId);
    case 'splitArmy': return splitArmy(sim, pid, x.armyId, x.units as Partial<Record<UnitKey, number>>);
    case 'mergeArmies': return mergeArmies(sim, pid, x.ids);
    case 'disbandArmy': { if (s.battles[s.armies[x.armyId]?.at]) return fail(th.err.invalid); return disbandArmy(sim, pid, x.armyId); }
    case 'setStance': return setStance(sim, pid, x.armyId, x.stance);
    case 'recruit': return orderRecruit(sim, pid, x.provinceId, x.unit, x.count);
    case 'build': return orderBuild(sim, pid, x.provinceId, x.building);
    case 'cancelBuild': return cancelBuild(sim, pid, x.provinceId);
    case 'toggleBuilding': return toggleBuilding(sim, pid, x.provinceId, x.building);
    case 'moveCapital': return moveCapital(sim, pid, x.provinceId);
    case 'research': return startResearch(sim, pid, x.key);
    case 'setRelation': return declareRelation(sim, pid, x.to, x.relation);
    case 'propose': return propose(sim, pid, x.to, x.kind, x.terms ?? {});
    case 'respondProposal': return respond(sim, pid, x.id, x.accept);
    case 'leaveCoalition': return leaveCoalition(sim, pid);
    case 'vassalizeCity': return vassalizeCity(sim, pid, x.provinceId, x.gift);
    case 'placeOrder': return placeOrder(sim, pid, x.side, x.resource, x.qty, x.price);
    case 'cancelOrder': return cancelOrder(sim, pid, x.id);
    case 'sendVoyage': return sendTradeVoyage(sim, pid, x.armyId, x.portId, x.cargo, x.buy);
    case 'portTrade': return portTrade(sim, pid, x.provinceId, x.resource, x.qty);
    case 'hireSpy': return hireSpy(sim, pid);
    case 'moveSpy': return moveSpy(sim, pid, x.spyId, x.to);
    case 'decide': return decide(sim, pid, x.id, x.choice);
    case 'startMission': return startMission(sim, pid, x.spyId, x.kind);
  }
}
