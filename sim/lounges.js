// Airport lounges: what one costs, how good it is, who it has room for, and what a visit adds to a ticket.
import { curve } from './cabin.js';
import { airportOf, routeId } from './demand.js';
import { gatesAt } from './gates.js';
import { profileOn, routeHours } from './service.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), extrasOf = (rules, d) => rules.extras.filter((x) => d.extras.includes(x.id));
export const roleOf = (rules, id) => rules.roles.find((r) => r.id === id) ?? rules.roles[0];
// Everything a design comes to: the floor, seats, price, running costs and quality.
export function loungeFacts({ lounges: rules }, d) {
  const role = roleOf(rules, d.role), grade = rules.showerGrades[d.showerGrade], extras = extrasOf(rules, d), finish = rules.finishes[d.finish], food = rules.food[d.food], bar = rules.bar[d.bar], wifi = rules.wifi[d.wifi];
  const floor = { food: food.m2 + bar.m2, showers: d.showers * grade.m2, extras: add(extras, (x) => x.m2), reception: d.area * rules.receptionShare }; floor.seats = Math.max(0, d.area - add(Object.values(floor), (x) => x));
  const seats = Math.floor(floor.seats / d.space), washed = d.showers ? Math.min(1, (d.showers * rules.showers.guestsEach) / Math.max(1, seats)) : 0;
  const quality = Math.min(100, add([finish, food, wifi, ...extras], (x) => x.points) + bar.points * role.barTimes + curve(rules.space.points, d.space) + rules.showers.points * grade.pointsTimes * role.showerTimes * washed);
  const cost = Math.round(d.area * (finish.perM2 + wifi.perM2) + d.showers * grade.cost + add(extras, (x) => x.cost));
  return { floor, seats, quality, cost, perGuest: food.perGuest + bar.perGuest + add(extras, (x) => x.perGuest), rent: d.area * rules.rentPerM2, weekly: add(extras, (x) => x.weekly ?? 0), days: Math.ceil(rules.buildDays.least + d.area / rules.buildDays.m2ADay) };
}
export const refitCost = (world, from, to) => { const a = loungeFacts(world, from).cost, b = loungeFacts(world, to).cost; return Math.round(Math.max(0, b - a) + b * world.lounges.refitShare); };
export const designOf = ({ area, space, finish, food, bar, wifi, showers, showerGrade, extras }) => ({ area, space, finish, food, bar, wifi, showers, showerGrade, extras: [...extras] });
// The smallest floor for this design with enough seats, or the biggest there is.
export function areaFor(world, d, seats) { const { least, most, step } = world.lounges.area; let area = least; while (area < most && loungeFacts(world, { ...d, area }).seats < seats) area += step; return area; }

// Tiers are ranked from the lowest. A cabin may use the tier its service profile gives it, and any below. -1 is none.
export const tiersOf = (world, save) => save?.lounges?.tiers ?? world.lounges.tiers;
export const accessOf = (world, save, profile, kind) => { const { lounge } = profile.cabins[kind], tiers = tiersOf(world, save), usual = world.lounges.access[kind]; return lounge !== undefined ? tiers.findIndex((t) => t.id === lounge) : usual === undefined ? -1 : tiers.findLastIndex((t) => t.id <= usual); };
// The share of people who visit after or before a flight this long.
export const comesFor = ({ lounges: rules }, role, hours) => (role.comes ? curve(role.comes, hours) : rules.comesShare);

// People who come in a week, the most there at once and when. visits is [{ at: minutes into the week, n: people }].
export function guestsFor(visits, stayMinutes) {
  const list = visits.filter((v) => v.n), busiest = list.map((v) => ({ at: v.at, n: add(list.filter((x) => x.at >= v.at && x.at < v.at + stayMinutes), (x) => x.n) })).reduce((most, x) => (x.n > most.n ? x : most), { at: null, n: 0 });
  return { week: add(list, (v) => v.n), peak: busiest.n, at: busiest.at };
}
export const staffFor = ({ lounges: rules }, guests) => Math.max(rules.staff.least, Math.ceil(guests / rules.staff.guestsEach));
// Too many people or worn furniture bring the quality down.
export const qualityNow = ({ lounges: rules }, quality, { seats, peak, condition }) => quality * Math.min(1, seats / Math.max(1, peak)) * Math.min(1, condition / rules.wornBelow);
export const weeklyCost = (world, facts, guests) => facts.rent + facts.weekly + staffFor(world, guests) * world.lounges.staff.weekly;

// Other airlines' lounges our people may use, through a deal or the alliance: { airline, tier, facts, quality }.
const alliedTo = (world, save) => { const a = save?.alliance; return a?.own ? a.own.members : a?.joined ? world.alliances.alliances.find((x) => x.id === a.joined)?.members ?? [] : []; };
const roomsOf = (world, airline) => world.airlines.airlines.find((a) => a.id === airline)?.lounges ?? [];
export function guestRooms(world, save, iata, kind, rank = 0) {
  const { tiers, openTo } = world.partnerships.lounges, room = (airline, perGuest) => roomsOf(world, airline).filter((x) => x.airport === iata).map((x) => ({ airline, tier: x.tier, facts: { perGuest: perGuest ?? tiers[x.tier].perGuest }, quality: tiers[x.tier].quality })), front = world.cabin.classes.slice(0, openTo).some((c) => c.id === kind);
  return [...(save?.partnerships?.deals ?? []).filter((d) => d.kind === 'lounge' && d.at === iata && d.cabins.includes(kind)).flatMap((d) => room(d.airline)), ...(front && rank >= 0 ? alliedTo(world, save).flatMap((id) => room(id, world.partnerships.allianceGuest)) : [])];
}
// The terminals at an airport, with whether each has flights at home and abroad, and the terminal with most gates for flights like this. Where the gates aren't known it is one terminal with no name: null.
export const terminalsAt = (world, iata) => [...Map.groupBy(gatesAt(world, iata), (g) => g.terminal)].map(([name, gates]) => ({ name, home: gates.some((g) => g.either || !g.abroad), abroad: gates.some((g) => g.either || g.abroad) }));
export function usualTerminal(world, iata, abroad) { const count = new Map(); for (const g of gatesAt(world, iata)) if (g.either || g.abroad === abroad) count.set(g.terminal, (count.get(g.terminal) ?? 0) + 1); return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; }
// Which terminals a route uses at one end: [[terminal, share of its flights]]. Counted when the week changes, and kept in the save.
const spotsOf = (world, save, at, role, ends) => save?.lounges?.spots?.[at]?.[role]?.[routeId(...ends)] ?? [[usualTerminal(world, at, airportOf(world, ends[0]).country !== airportOf(world, ends[1]).country), 1]];
// The airline's own lounges that people with this rank go to from their terminal: the highest tier they may use. Lounges of the same tier share them by seats: [{ lounge, facts, share }].
export function ownFor(world, save, { at, role, terminal, rank }) {
  const tiers = tiersOf(world, save), can = (save?.lounges?.list ?? []).filter((x) => x.open && x.at === at && x.role === role && (x.terminal === null || x.terminal === terminal)).map((lounge) => ({ lounge, tier: tiers.findIndex((t) => t.id === lounge.tier) })).filter((x) => x.tier <= rank);
  return sharedBy(world, can.filter((x) => x.tier === Math.max(...can.map((y) => y.tier))).map((x) => x.lounge));
}
export function sharedBy(world, list) { const all = list.map((lounge) => ({ lounge, facts: loungeFacts(world, lounge) })), seats = add(all, (x) => Math.max(1, x.facts.seats)); return all.map((x) => ({ ...x, share: Math.max(1, x.facts.seats) / seats })); }
// What one cabin gets at one end of a route, averaged over the terminals its flights use: { quality, perGuest, lounges } or null. Peak people are counted when the week changes and kept with the lounge.
export function loungeFor(world, save, { at, role, kind, ends }) {
  const rank = accessOf(world, save, profileOn(world, save, ...ends), kind), rooms = role === 'departures' ? guestRooms(world, save, at, kind, rank) : []; if (rank < 0 && !rooms.length) return null;
  const parts = spotsOf(world, save, at, role, ends).map(([terminal, share]) => {
    const mine = ownFor(world, save, { at, role, terminal, rank }), own = mine.length ? { lounges: mine.map((x) => x.lounge.id), facts: { perGuest: add(mine, (x) => x.share * x.facts.perGuest) }, quality: add(mine, ({ lounge: l, facts: f, share: part }) => part * qualityNow(world, f.quality, { seats: f.seats, peak: l.peak, condition: l.condition })) } : null;
    return { share, best: [...rooms, ...(own ? [own] : [])].sort((a, b) => b.quality - a.quality)[0] };
  }).filter((p) => p.best);
  return parts.length ? { quality: add(parts, (p) => p.share * p.best.quality), perGuest: add(parts, (p) => p.share * p.best.facts.perGuest), lounges: parts.flatMap((p) => p.best.lounges ?? []) } : null;
}
// What lounges at both ends add for each cabin of an aircraft, for an average passenger flying either way: what more they would pay, and how far their comfort goes from where it is to perfect, 0 to 1.
// The more of the aircraft that shares a lounge, the less comfort each of them gets from it.
export function loungeLift(world, save, craft, a, b) {
  const { lounges: rules } = world, ends = [a, b], hours = routeHours(world, a, b), lifts = craft.cabins.map(() => ({ pay: 0, comfort: 0 })), together = (x, y) => (x.lounges.length ? y.lounges.some((id) => x.lounges.includes(id)) : !y.lounges.length);
  for (const role of rules.roles) {
    const comes = comesFor(world, role, hours);
    for (const at of ends) {
      const by = new Map(craft.cabins.map((c) => c.class).map((kind) => [kind, loungeFor(world, save, { at, role: role.id, kind, ends })])), rooms = craft.cabins.map((c) => by.get(c.class));
      rooms.forEach((room, i) => {
        if (!room) return; const q = room.quality / 100, inside = add(craft.cabins.filter((_, n) => rooms[n] && together(room, rooms[n])), (c) => c.seats) / craft.seats;
        lifts[i].pay += (rules.worth[craft.cabins[i].class] * role.worthTimes * comes * q) / 2; lifts[i].comfort += (((role.worthTimes * comes) / rules.comesShare) * q ** rules.comfort.power * curve(rules.comfort.spread, inside)) / 2;
      });
    }
  }
  return lifts.map((x) => ({ ...x, comfort: Math.min(1, x.comfort) }));
}
export const hasLounge = (world, save, a, b) => Boolean(save?.lounges?.list.some((x) => x.open && (x.at === a || x.at === b))) || Boolean(save?.partnerships?.deals.some((d) => d.kind === 'lounge' && (d.at === a || d.at === b))) || alliedTo(world, save).some((id) => roomsOf(world, id).some((x) => x.airport === a || x.airport === b));

export const isUsableDesign = ({ lounges: rules }, d) => { const within = (v, list) => Number.isInteger(v) && v >= 0 && v < list.length, between = (v, { least, most }) => Number.isFinite(v) && v >= least && v <= most; return between(d.area, rules.area) && between(d.space, rules.space) && within(d.finish, rules.finishes) && within(d.food, rules.food) && within(d.bar, rules.bar) && within(d.wifi, rules.wifi) && Number.isInteger(d.showers) && d.showers >= 0 && d.showers <= rules.showers.most && (d.showerGrade === undefined || within(d.showerGrade, rules.showerGrades)) && Array.isArray(d.extras) && d.extras.every((id) => rules.extras.some((x) => x.id === id)); };
