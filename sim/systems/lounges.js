// Lounges. What this can plug into is listed at the top of sim/systems.js.
import { airportOf } from '../demand.js';
import { craftOf } from '../fleet.js';
import { WEEK } from '../clock.js';
import { hasLounge, loungeFacts, guestsFor, weeklyCost, loungeFor, isUsableDesign, refitCost, designOf } from '../lounges.js';

const whole = Number.isInteger, due = (x, day) => x.open && day > x.since && !((day - x.since) % WEEK.length);
// A normal week of flights out of one airport, each with the people likely to be in every cabin.
export function departuresFrom(world, save, iata) {
  const out = [];
  for (const t of save.timetables) {
    const plane = save.fleet.find((a) => a.id === t.aircraft), legs = t.legs.filter((x) => x.from === iata); if (!plane || !legs.length) continue;
    const cabins = {}; for (const c of craftOf(world, plane).cabins) cabins[c.class] = (cabins[c.class] ?? 0) + c.seats * world.lounges.fullShare;
    for (const x of legs) for (const d of x.days) out.push({ at: WEEK.indexOf(d) * 24 * 60 + x.at, cabins });
  }
  return out;
}
const count = (world, save, x) => { const g = guestsFor(world, departuresFrom(world, save, x.at), x.cabins); const others = hostedIn(world, save, x.id); Object.assign(x, { peak: Math.round(g.peak + others * world.partnerships.lounges.peakShare), guests: Math.round(g.week + others) }); };
// Guests a week from airlines that pay to use one of our lounges.
export const hostedIn = (world, save, id) => (save.partnerships?.deals ?? []).filter((d) => d.kind === 'host' && d.lounge === id).reduce((n, d) => n + d.guests, 0);
export const recount = count;

export const lounges = {
  data: ['lounges'],
  fill: (world, save, mine) => ({ list: [], nextId: 1, ...mine }),
  usable: (world, mine) => whole(mine.nextId) && Array.isArray(mine.list) && mine.list.every((x) => whole(x.id) && Boolean(airportOf(world, x.at)) && typeof x.name === 'string' && [x.opens, x.since, x.condition, x.peak, x.guests].every(Number.isFinite) && Array.isArray(x.cabins) && isUsableDesign(world, x)),
  daily(world, save, at, out) {
    for (const x of save.lounges?.list ?? []) {
      if (!x.open && out.day >= x.opens) { x.open = true; x.since = out.day; count(world, save, x); out.tell('opened', { lounge: x.id, name: x.name, place: x.at }); out.resell(...save.routes.filter((r) => r.ends.includes(x.at)).map((r) => r.id)); }
      else if (due(x, out.day)) { const was = x.condition; x.condition = Math.max(0, x.condition - world.lounges.wearAWeek); count(world, save, x); if (was >= world.lounges.tellBelow && x.condition < world.lounges.tellBelow) out.tell('worn', { lounge: x.id, name: x.name, place: x.at }); }
    }
  },
  bills: (world, save, at, day) => (save.lounges?.list ?? []).filter((x) => due(x, day)).map((x) => ({ bill: 'lounges', amount: weeklyCost(world, loungeFacts(world, x), x.guests) })),
  // Food and drink for the people from this flight who come in. sold may be a guess.
  costs(world, save, f, sold) {
    if (!hasLounge(world, save, f.from, f.to)) return null;
    const { craft } = f, kinds = [...new Set(craft.cabins.map((c) => c.class))], cost = kinds.reduce((n, kind) => { const best = loungeFor(world, save, f.from, kind), people = f.by?.[kind] ?? (sold * craft.cabins.filter((c) => c.class === kind).reduce((m, c) => m + c.seats, 0)) / craft.seats; return n + (best ? best.facts.perGuest * people * world.lounges.comesShare : 0); }, 0);
    return cost ? { lounges: cost * world.economy.costTimes.service } : null;
  },
  notices: (world, save) => (save.lounges?.list ?? []).filter((x) => x.open && x.condition < world.lounges.tellBelow).map((x) => ({ title: `${x.name} Is Worn`, text: 'Guests notice. A refit makes it new again.', page: 'lounges' })),
  tells: {
    opened: (world, save, note) => ({ title: 'Lounge Open', text: `${note.name} in ${airportOf(world, note.place).city} has opened its doors.`, page: 'lounges' }),
    worn: (world, save, note) => ({ title: 'Lounge Getting Worn', text: `${note.name} in ${airportOf(world, note.place).city} needs a refit.`, page: 'lounges' }),
  },
};
const roomFor = (world, mine, at) => mine.list.filter((x) => x.at === at).length < world.lounges.mostAtAirport, sold = (save, at, out) => out.resell(...save.routes.filter((r) => r.ends.includes(at)).map((r) => r.id));
export function buildLounge(world, save, mine, out, { at, name, cabins, design }) {
  const { cost, days, seats } = loungeFacts(world, design); if (!isUsableDesign(world, design) || !seats) return { problem: { kind: 'design' } }; if (!roomFor(world, mine, at)) return { problem: { kind: 'most' } }; if (!out.canPay(cost)) return { problem: { kind: 'cash' } };
  mine.list.push({ id: mine.nextId, at, name, cabins, ...designOf(design), built: out.day, opens: out.day + days, since: out.day, open: false, condition: 100, peak: 0, guests: 0 }); mine.nextId += 1; out.pay('lounges', cost); return {};
}
export function refitLounge(world, save, mine, out, id, { name, cabins, design }) {
  const x = mine.list.find((l) => l.id === id), cost = refitCost(world, x, design), { days, seats } = loungeFacts(world, design); if (!isUsableDesign(world, design) || !seats) return { problem: { kind: 'design' } }; if (!out.canPay(cost)) return { problem: { kind: 'cash' } };
  Object.assign(x, designOf(design), { name, cabins, open: false, opens: out.day + days, condition: 100 }); out.pay('lounges', cost); sold(save, x.at, out); return {};
}
export function closeLounge(save, mine, out, id) { const x = mine.list.find((l) => l.id === id); mine.list = mine.list.filter((l) => l !== x); sold(save, x.at, out); }
// Who may come in, and its name, can change on any day.
export function admit(world, save, mine, out, id, { name, cabins }) { const x = mine.list.find((l) => l.id === id); Object.assign(x, { name, cabins }); count(world, save, x); sold(save, x.at, out); }
