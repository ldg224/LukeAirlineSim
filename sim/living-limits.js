// What everyone shares after The Great Reset: how much each country's airlines may fly to another, and the landings and take-offs at the busiest airports.
// Before it, data/rights.json and data/slots.json say what the real airlines leave. After it nobody is there on the first day, so all of it is free, and whoever flies first has it.
import { airportOf } from './demand.js';
import { limitFor } from './rights.js';
import { rightsUsed } from './routes.js';
import { boxRoom, boxesADay, priceAt } from './slots.js';
import { WEEK } from './clock.js';

import { skiesOf } from './living-skies.js';

// ---- Between countries ----
// All of a limit, for a country's airlines together: what is left today and what they fly today (flown in data/living-routes.json).
const wholeOf = (world, limit) => (limit.allowed && !limit.unlimited ? { ...limit, left: limit.left + (world.livingRoutes.flown[limit.group] ?? 0) } : limit);
const known = new WeakMap();
// The limit an airline from some countries flies a route under. Where it is at home in both, the easier one counts.
export function limitOn(world, me, r) {
  if (!r.abroad) return null; if (!known.has(world.rights)) known.set(world.rights, new Map()); const mine = known.get(world.rights), key = `${[...me.nations].join()} ${r.id}`;
  if (!mine.has(key)) { const [a, b] = r.ends.map((x) => airportOf(world, x)), all = r.nations.filter((n) => me.nations.has(n)).map((n) => wholeOf(world, limitFor(world, n, a, b))); mine.set(key, all.find((l) => l.allowed && l.unlimited) ?? all.find((l) => l.allowed) ?? all[0] ?? { allowed: false }); }
  return mine.get(key);
}
// The same, only where there is one to keep to.
export function limitedOn(world, me, r) { const limit = limitOn(world, me, r); return limit?.group && !limit.unlimited ? limit : null; }
// What the player's own flights use, by limit. Kept while their weeks stay the same.
const yours = new WeakMap();
function yourUse(world, save) {
  if (!yours.has(save.timetables)) yours.set(save.timetables, new Map([...rightsUsed(world, save, save.timetables.map((t) => ({ plane: save.fleet.find((p) => p.id === t.aircraft), legs: t.legs })).filter((x) => x.plane))].map(([group, g]) => [group, g.used]))); return yours.get(save.timetables);
}
// How much of a limit nobody uses yet, in its own unit. The player's flights count too.
export const limitRoom = (world, save, limit) => limit.left + limit.over - (skiesOf(world, save).used.get(limit.group) ?? 0) - (yourUse(world, save).get(limit.group) ?? 0);
// A limit as the player finds it now: what the other airlines leave of it. In today's world it is the limit itself.
export function limitNow(world, save, limit) {
  if (!save?.living || limit.now || limit.unlimited || !limit.allowed) return limit; return { ...wholeOf(world, limit), left: Math.max(0, wholeOf(world, limit).left - (skiesOf(world, save).used.get(limit.group) ?? 0)), now: true };
}

// ---- Slots ----
const rooms = new WeakMap();
// How many slots an airport has for everyone in a day.
function roomIn(world, iata) { if (!rooms.has(world.slots)) rooms.set(world.slots, new Map()); const mine = rooms.get(world.slots); if (!mine.has(iata)) { let n = 0; for (let box = 0; box < boxesADay(world); box++) n += boxRoom(world, iata, box); mine.set(iata, n); } return mine.get(iata); }
const heldByYou = (save, iata) => save.slots.list.filter((s) => s.at === iata).length / WEEK.length;
// How many more landings and take-offs a day an airport has slots for. The other airlines stop a little before the last one, because the middle of the night is no use to them.
export const slotRoom = (world, save, iata) => roomIn(world, iata) * world.living.slots.fillsShare - (skiesOf(world, save).moves.get(iata)?.all ?? 0) - heldByYou(save, iata);
// What one more slot there costs an airline now, by the player's prices. The first few a day are free, as they are for the player.
export const slotCost = (world, save, iata) => priceAt(world, iata, Math.min(1, ((skiesOf(world, save).moves.get(iata)?.all ?? 0) + heldByYou(save, iata)) / roomIn(world, iata)));
const paidFor = (world, save, id, iata, more = 0) => Math.max(0, (skiesOf(world, save).moves.get(iata)?.by.get(id) ?? 0) + more - world.slots.newAirline.freeADay);
// What so many more slots a day would cost an airline for each week it is likely to use them.
export const slotsWeekly = (world, save, id, iata, had, more) => ((paidFor(world, save, id, iata, had + more) - paidFor(world, save, id, iata, had)) * WEEK.length * slotCost(world, save, iata)) / world.living.slots.overWeeks;
// Pays for the slots an airline has more of than before, and hands back the ones it has fewer of for what the player would get. mine.slots is airport > { n: paid slots a day, paid }.
export function settleSlots(world, save, id) {
  const mine = save.living.airlines[id], { moves } = skiesOf(world, save), now = {};
  for (const iata of new Set([...Object.keys(mine.slots ?? {}), ...[...moves].filter(([, m]) => m.by.get(id)).map(([x]) => x)])) {
    const was = mine.slots?.[iata] ?? { n: 0, paid: 0 }, n = paidFor(world, save, id, iata); let { paid } = was;
    if (n > was.n) { const cost = (n - was.n) * WEEK.length * slotCost(world, save, iata); paid += cost; mine.cash -= cost; } else if (n < was.n) { const back = Math.round((paid * (was.n - n)) / was.n); paid -= back; mine.cash += Math.round(back * world.slots.refund.share); }
    if (n) now[iata] = { n, paid };
  }
  mine.slots = now;
}
