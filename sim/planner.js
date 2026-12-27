// The maintenance planner, an office job the player can fill in Personnel: books every medium and big check in the hangar bay that costs least in all, swaps weeks with an aircraft of the same kind, or moves one booking out of the way, whichever saves most.
// Bookings the player makes are left alone, and so are the player's own limits and airport rules. The figures are under planners in data/personnel.json, and checks under stays in data/maintenance.json.
import { bestOf, dropStay, order, putStay, stayDue, swapWeeks, swapsFor, waysFor } from './hangars.js';
import { recordOf, stayOf } from './maintenance.js';
import { caredFor } from './personnel.js';
import { soldUntil } from './systems/maintenance.js';

const BY = 'planner', good = (way) => way && !way.barred;
// The airline with its bookings copied, to try something in without changing anything.
const trying = (save) => ({ ...save, maintenance: { ...save.maintenance, planes: Object.fromEntries(Object.entries(save.maintenance.planes).map(([id, r]) => [id, { ...r }])) } });
// Whether a booking can be moved to make room: not the player's own, not close, and with no days kept off sale for it yet.
const canMove = (world, save, plane, now) => { const { stay } = recordOf(save, plane); return stay && stay.by !== 'you' && stay.startsAt >= soldUntil(world, save, now); };

// What it would do for one check, or null when no bay is free: { way, swap } or { way, moved: { plane, way } }, and saves, what that is cheaper than the best without it.
export function bestPlan(world, save, plane, kind, now, cared = caredFor(world, save)) {
  const { ways, blocked } = waysFor(world, save, plane, kind, now), alone = bestOf(ways), mine = new Set(cared.map((p) => p.id)); let best = good(alone) ? { way: alone, cost: alone } : null;
  const offer = (plan) => { if (!best || order(plan.cost, best.cost) < 0) best = plan; };
  // One that fits its week, where the aircraft already is and in the player's own bay if there is one, can't do better.
  const { hangars, contracts } = save.maintenance, held = [...hangars.map((h) => `hangar-${h.id}`), ...contracts.map((c) => c.shop)]; if (good(alone) && !alone.late && !alone.out && !alone.trip && (!held.length || held.includes(alone.job.place))) return { ...best, saves: 0 };
  const swap = swapsFor(world, save, plane, kind, now, alone).find((x) => mine.has(x.other.id)); if (swap) offer({ way: swap.way, cost: swap.way, swap });
  for (const id of new Set(blocked.flatMap((b) => b.by))) {
    const other = save.fleet.find((p) => p.id === id); if (!mine.has(id) || id === plane.id || !canMove(world, save, other, now)) continue;
    const { stay } = recordOf(save, other), was = waysFor(world, save, other, stay.kind, now).ways.find((w) => w.job.place === stay.place && w.job.startsAt === stay.startsAt), next = trying(save); dropStay(world, next, other);
    const way = bestOf(waysFor(world, next, plane, kind, now).ways); if (!good(way) || !was) continue; putStay(world, next, plane, way.job, now); const after = bestOf(waysFor(world, next, other, stay.kind, now).ways); if (!good(after) || after.late) continue;
    const more = after.total + after.early - was.total - was.early; offer({ way, cost: { ...way, total: way.total + more }, moved: { plane: other, way: after } });
  }
  return best && { ...best, saves: alone ? Math.round(alone.total - best.cost.total) : 0 };
}
// Books one check that is coming up, at midnight, and says what was done and why. Returns whether it did.
export function planStay(world, save, plane, at, out, cared) {
  const need = stayDue(world, save, plane, at), plan = need && bestPlan(world, save, plane, need.kind, at, cared); if (!plan) return false; const { way, swap, moved, saves } = plan;
  if (swap) swapWeeks(world, save, plane, swap.other, swap.at); if (moved) dropStay(world, save, moved.plane);
  const { job } = putStay(world, save, plane, { ...way.job, by: BY }, at); if (moved) putStay(world, save, moved.plane, { ...moved.way.job, by: BY }, at);
  out.tell('planned', { check: need.kind, registration: plane.registration, name: job.name, iata: job.iata, startsAt: job.startsAt, cost: way.total, out: way.out, saves, ...(swap ? { swap: { registration: swap.other.registration, at: swap.at } } : {}), ...(moved ? { moved: { registration: moved.plane.registration, at: moved.way.job.startsAt } } : {}) }); return true;
}
// Every check of the aircraft that are looked after, the soonest due first.
export function planAll(world, save, at, out) {
  const cared = caredFor(world, save), needs = cared.filter((p) => !recordOf(save, p).bare && !stayOf(world, recordOf(save, p))).map((plane) => ({ plane, need: stayDue(world, save, plane, at) })).filter((x) => x.need).sort((a, b) => a.need.due - b.need.due || a.plane.id - b.plane.id);
  for (const { plane } of needs) if (!stayOf(world, recordOf(save, plane))) planStay(world, save, plane, at, out, cared);
}
