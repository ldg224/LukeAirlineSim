// Who flies what after The Great Reset: every airline's flights on every route, with the player's beside them, and what a week of flying brings each of them.
// Everything here is worked out from save.living and the player's own timetables, and kept while they stay the same.
import { DAY, MINUTE, WEEK, minutesOf, mondayOf, offsetAt, weekday } from './clock.js';
import { chance } from './chance.js';
import { airportOf, landingAppeal, leavingAppeal, routeId } from './demand.js';
import { ageOf } from './aircraft-market.js';
import { craftOf } from './fleet.js';
import { flightHours } from './geo.js';
import { fareFor } from './live.js';
import { careOf, careOn, moreCrewCost, classesOn, cleansFor, enginesHour, flightOn, freightOn, fuelPrice, kindOf, officeFor, routeCalled, routesOf, sellOn, usualFare, weeklyFor } from './living-costs.js';
import { effectOn } from './service.js';
import { limitOn, limitedOn } from './living-limits.js';
import { usedBy } from './rights.js';
import { contractsOf, waysOf, keyOf, normalWeek, weeksOf } from './contract-flights.js';
import { hiredOn } from './live.js';
import { needsSlot } from './slots.js';
import { swayOf } from './systems.js';

export const YOU = 'you', WAYS = 2;
// Whether the other airlines are real players' (sim/players.js), and don't run themselves.
export const inShared = (save) => Boolean(save?.living?.shared);
// Where real players and the airlines that run themselves share the sky (sim/computers.js), living.guests has the players', as sim/players.js has them. The others compete with them and never run them.
export const whoIs = (living, id) => living.airlines[id] ?? living.guests?.[id];
const add = (list, value) => { let sum = 0; for (const x of list) sum += value(x); return sum; }, clamp = (n, from, until) => Math.min(until, Math.max(from, n));
export const luck = (world, save, name) => chance(`${save.seed}:living:${name}`, world.chance);
// The moment a day starts, as far as prices go.
export const momentOn = (day) => day * DAY;

// What is known about an airline before anything happens: where it is from, which countries it may fly from, the airports it leans on from the one that matters most, and the four things that make it itself.
const facts = new WeakMap();
export function aboutAirline(world, id) {
  if (!facts.has(world.airlines)) facts.set(world.airlines, new Map()); const known = facts.get(world.airlines); if (known.has(id)) return known.get(id);
  const x = world.airlines.airlines.find((a) => a.id === id) ?? world.airlines.guests.find((a) => a.id === id), { byKind, spread, styles } = world.living.dials, { from } = routesOf(world), dials = Object.fromEntries(Object.entries(byKind[x.kind]).map(([name, usual]) => [name, x.dials?.[name] ?? clamp(Math.round(usual + spread * (chance(`${id}:${name}`, world.chance) - 1 / 2)), 0, 100)]));
  const bases = [x.home, ...Object.entries(x.bases).sort((a, b) => b[1] - a[1]).map(([iata]) => iata).filter((iata) => iata !== x.home)].filter((iata) => from.has(iata)), nation = (c) => world.rights.countryFor[c] ?? c;
  const about = { id, home: x.home, kind: x.kind, nations: new Set(x.nations.map(nation)), bases, types: new Set(x.types), ...dials, style: styles.find((s) => dials[s.dial] >= s.from)?.style ?? world.service.usual };
  known.set(id, about); return about;
}
// Whether an airline has a bad boss just now. Each one's turns begin on days of its own.
export function badBoss(world, save, id, day) {
  const { bossDays, bossShare, safeDays } = world.living.trouble, turn = Math.floor((day - save.living.began + bossDays * luck(world, save, `${id}:turns`)) / bossDays); return day - (save.living.airlines[id]?.since ?? day) >= safeDays && luck(world, save, `${id}:${turn}:boss`) < bossShare;
}
const abroadToo = (world, me) => !world.living.look.staysHome.includes(me.kind);
export const mayFly = (world, me, r) => (r.abroad ? abroadToo(world, me) && r.nations.some((n) => me.nations.has(n)) && limitOn(world, me, r).allowed : me.nations.has(r.nations[0]));

// How long one there-and-back trip keeps an aircraft busy, in hours, with the time on the ground at both ends.
export const tripHours = (world, kind, r, style) => WAYS * (flightOn(world, kind, r).hours + turnHours(world, kind, r, style));
const turnHours = (world, kind, r, style) => world.airlines.rules.aircraftWeek[kind.body].turnHours + cleansFor(world, kind, r, style) / 60;
export const routeOfTrip = (world, plane, trip) => routeCalled(world, routeId(plane.base, trip.to));
// Flights in a week, both ways, for this many trips there and back a day.
export const flightsFor = (perDay) => perDay * WAYS * WEEK.length;

// ---- Who is where ----
// skies.on is route number > airline > { id, flights, kinds }, where kinds is each kind of aircraft it uses there and how many flights they make in a week. skies.used is how much of each limit between countries all of them use, and skies.moves how many landings and take-offs that need a slot each airport has in a day: { all, by: airline > how many }.
const built = new WeakMap();
export function skiesOf(world, save) {
  const { living } = save, known = built.get(living); if (known) return known;
  const skies = { on: new Map(), used: new Map(), moves: new Map(), changes: 0 }; built.set(living, skies); for (const [id, a] of Object.entries(living.airlines)) { for (const plane of a.planes) if (plane.legs) placeLegs(world, skies, id, plane, living.airlines); else place(world, skies, id, plane, 1); }
  // Once everybody's flights are in place, because some of them are flown for another airline.
  if (living.shared) for (const [id, a] of Object.entries(living.airlines)) for (const { route, plane, flights } of a.byYou ?? []) { const r = routeCalled(world, route), kind = kindOf(world, plane), here = skies.on.get(r.n) ?? skies.on.set(r.n, new Map()).get(r.n), row = here.get(id) ?? here.set(id, { id, flights: 0, kinds: new Map() }).get(id); row.flights += flights; row.kinds.set(kind.key, { kind, flights: (row.kinds.get(kind.key)?.flights ?? 0) + flights }); }
  if (living.shared) for (const [id, a] of Object.entries(living.airlines)) for (const [route, { pull, seats }] of Object.entries(a.routes)) Object.assign(skies.on.get(routeCalled(world, route)?.n)?.get(id) ?? {}, { pull, seats });
  for (const [id, a] of Object.entries(living.guests ?? {})) for (const plane of a.planes) placeLegs(world, skies, id, plane, living.guests);
  for (const [id, a] of Object.entries(living.guests ?? {})) for (const [route, { pull, seats }] of Object.entries(a.routes)) Object.assign(skies.on.get(routeCalled(world, route)?.n)?.get(id) ?? {}, { pull, seats });
  return skies;
}
// The ends of a route where every landing and take-off on it needs a slot.
export const slotEnds = (world, r) => (r.slots ??= r.ends.filter((x) => needsSlot(world, x, r.abroad)));
// What so many trips there and back a day take of a limit each week.
export const takesOf = (limit, kind, perDay) => usedBy(limit, kind.craft, perDay * WEEK.length);
// Puts an aircraft's trips on its routes, or with -1 takes them off.
export function place(world, skies, id, plane, times) {
  const kind = kindOf(world, plane), me = aboutAirline(world, id); skies.changes += 1;
  for (const trip of plane.trips) {
    const r = routeOfTrip(world, plane, trip), here = skies.on.get(r.n) ?? skies.on.set(r.n, new Map()).get(r.n), row = here.get(id) ?? here.set(id, { id, flights: 0, kinds: new Map() }).get(id), was = row.kinds.get(kind.key), flights = (was?.flights ?? 0) + times * flightsFor(trip.perDay);
    const limit = limitedOn(world, me, r); if (limit) skies.used.set(limit.group, (skies.used.get(limit.group) ?? 0) + times * takesOf(limit, kind, trip.perDay));
    for (const iata of slotEnds(world, r)) { const m = skies.moves.get(iata) ?? skies.moves.set(iata, { all: 0, by: new Map() }).get(iata), n = times * WAYS * trip.perDay; m.all += n; m.by.set(id, (m.by.get(id) ?? 0) + n); }
    row.flights += times * flightsFor(trip.perDay); if (flights > 0) row.kinds.set(kind.key, { kind, flights }); else row.kinds.delete(kind.key);
    if (!row.kinds.size) here.delete(id); if (!here.size) skies.on.delete(r.n);
  }
}
// The same for a player's aircraft, whose week has flights of its own. How strongly they draw people was worked out in that player's game, and is on the route.
// Flights made for another airline are that airline's here (by, from sim/players.js), and nobody's when they are for the player, whose own they are.
function placeLegs(world, skies, owner, plane, airlines) {
  const kind = kindOf(world, plane), me = aboutAirline(world, owner), parts = plane.legs.flatMap((x) => (x.hired ? [{ ...x, id: owner, days: x.days.filter((d) => !x.hired.days.includes(d)) }, ...(airlines[x.hired.by] ? [{ ...x, id: x.hired.by, days: x.hired.days }] : [])] : [{ ...x, id: owner }]));
  for (const { from, to, days, id } of parts) {
    const r = routeCalled(world, routeId(from, to)); if (!r || !days.length) continue; const here = skies.on.get(r.n) ?? skies.on.set(r.n, new Map()).get(r.n), row = here.get(id) ?? here.set(id, { id, flights: 0, kinds: new Map() }).get(id), n = days.length, perDay = n / flightsFor(1);
    const limit = limitedOn(world, me, r); if (limit) skies.used.set(limit.group, (skies.used.get(limit.group) ?? 0) + takesOf(limit, kind, perDay));
    for (const iata of slotEnds(world, r)) { const m = skies.moves.get(iata) ?? skies.moves.set(iata, { all: 0, by: new Map() }).get(iata), a = WAYS * perDay; m.all += a; m.by.set(id, (m.by.get(id) ?? 0) + a); }
    row.flights += n; row.kinds.set(kind.key, { kind, flights: (row.kinds.get(kind.key)?.flights ?? 0) + n });
  }
}
export const isThere = (skies, r, id) => Boolean(skies.on.get(r.n)?.has(id));

// The player's own flights in a week, by route number: { flights, seats, pull, percent }. pull is what their times, fares and service add up to when people choose, by the rules in shareOut (sim/demand.js).
const yours = new WeakMap();
export function yourFlights(world, save, day) {
  const monday = mondayOf(day), known = yours.get(save.timetables); if (known?.monday === monday && known.routes === save.routes && known.service === save.service && known.list === save.agreements?.list && known.air === save.living?.airlines) return known.on;
  const on = new Map(), { appeal, demand } = world, contracts = normalWeek(world, save, weeksOf(save), { on: day });
  for (const t of save.timetables) {
    const plane = save.fleet.find((p) => p.id === t.aircraft); if (!plane || plane.freighter) continue; const craft = craftOf(world, plane);
    for (const leg of t.legs) {
      const id = routeId(leg.from, leg.to), r = routeCalled(world, id), route = save.routes.find((x) => x.id === id); if (!r || !route || !leg.days.length) continue;
      const [from, to] = [leg.from, leg.to].map((x) => airportOf(world, x)), when = monday + WEEK.indexOf(leg.days[0]), at = momentOn(when), hours = flightHours(r.km, craft, world.flying), lands = leg.at + hours * 60 + (offsetAt(at, to.zone) - offsetAt(at, from.zone)) / MINUTE, round = 24 * 60;
      const fare = fareFor(world, save, route, leg.from, when, leg.n), sway = swayOf(world, save, { from: leg.from, to: leg.to, day: when, at, craft }), usual = r.market.fare(from, at), feels = Math.max(fare - effectOn(world, save, craft, leg.from, leg.to).fare - sway.pay, fare * demand.leastFeltShare);
      const one = sway.times * appeal.baselineTimes * leavingAppeal(world, leg.at) * landingAppeal(world, ((lands % round) + round) % round) * (usual / feels) ** appeal.farePower, x = on.get(r.n) ?? { flights: 0, seats: 0, pull: 0, percent: 0 }, n = leg.days.filter((d) => !contracts.has(keyOf(plane.id, leg.n, d))).length; if (!n) continue;
      x.flights += n; x.seats += n * craft.seats; x.pull += n * one; x.percent += (n * fare * 100) / usual; on.set(r.n, x);
    }
  }
  for (const x of hiredWeek(world, save, monday)) { const all = on.get(x.r.n) ?? { flights: 0, seats: 0, pull: 0, percent: 0 }; for (const key of ['flights', 'seats', 'pull', 'percent']) all[key] += x[key]; on.set(x.r.n, all); }
  for (const x of on.values()) x.percent /= x.flights;
  yours.set(save.timetables, { monday, routes: save.routes, service: save.service, list: save.agreements?.list, air: save.living?.airlines, on }); return on;
}
// The flights others make for this airline in the week from a Monday, by contract and route: [{ ref, r, flights, seats, pull, percent }], in the same terms, with percent added up.
export function hiredWeek(world, save, monday) {
  const out = new Map(), { appeal, demand } = world;
  for (const c of contractsOf(world, save)) if (!c.flies) for (let day = monday; day < monday + WEEK.length; day++) for (const [from, to] of waysOf(c)) for (const x of hiredOn(world, save, from, to, day, undefined, true)) {
    if (x.hired !== c.ref) continue; const r = routeCalled(world, routeId(from, to)); if (!r) continue; const usual = r.market.fare(airportOf(world, from), momentOn(day)), feels = Math.max(x.fare - x.pay, x.fare * demand.leastFeltShare), one = x.times * appeal.baselineTimes * leavingAppeal(world, x.leaves) * landingAppeal(world, x.lands) * (usual / feels) ** appeal.farePower;
    const key = `${c.ref} ${r.id}`, all = out.get(key) ?? out.set(key, { ref: c.ref, r, flights: 0, seats: 0, pull: 0, percent: 0 }).get(key); all.flights += 1; all.seats += x.seats; all.pull += one; all.percent += (x.fare * 100) / usual;
  }
  return [...out.values()];
}

// ---- Passengers and money ----
// How many are back on the first day, on a route with this many people a week today.
export const firstBack = (world, people) => Math.min(1, (world.living.people.startPeople / people) ** world.living.people.startPower);
// The share of today's passengers who are back on a route, from 0 to 1. Everyone was used to staying home, so people come back as somebody flies there, and very slowly by themselves.
export function backOn(world, living, r, day = living.day) {
  const { driftAWeek, outOf } = world.living.people, first = firstBack(world, r.people), weeks = Math.floor((mondayOf(day) - mondayOf(living.began)) / WEEK.length);
  // A route somebody has flown never has fewer than one nobody has, even if it was flown while the world started with fewer people.
  return Math.max((living.awake[r.id] ?? 0) / outOf, 1 - (1 - first) * (1 - driftAWeek) ** weeks);
}
// How strongly one flight draws people, beside a flight at the usual fare: by what its fare feels like once its service is counted.
export function pullOf(world, kind, r, style, fare, usual) {
  const { appeal, demand } = world; return demand.rivals.usualTimes * (usual / Math.max(fare - classesOn(world, kind, r, style).worth, fare * demand.leastFeltShare)) ** appeal.farePower;
}
export const fareOf = (living, id, r) => whoIs(living, id).routes[r.id]?.fare ?? 100;
// Everyone else on a route: how strongly they draw people, how many seats they have and how many flights they make in a week. The player is one of them, unless it is the player who asks.
export function othersOn(world, save, r, id, day) {
  const usual = usualFare(world, r, momentOn(day)), here = skiesOf(world, save).on.get(r.n), you = id === YOU ? null : yourFlights(world, save, day).get(r.n), all = { pull: you?.pull ?? 0, seats: you?.seats ?? 0, flights: you?.flights ?? 0, lowest: you?.percent ?? Infinity, who: you ? YOU : null };
  if (here) for (const row of here.values()) if (row.id !== id) {
    const percent = fareOf(save.living, row.id, r); if (row.pull !== undefined) { all.pull += row.pull; all.seats += row.seats; all.flights += row.flights; if (percent < all.lowest) { all.lowest = percent; all.who = row.id; } continue; }
    const { style } = aboutAirline(world, row.id), fare = (usual * percent) / 100; for (const { kind, flights } of row.kinds.values()) { all.pull += flights * pullOf(world, kind, r, style, fare, usual); all.seats += flights * kind.seats; }
    all.flights += row.flights; if (percent < all.lowest) { all.lowest = percent; all.who = row.id; }
  }
  return all;
}
// A week on one route for one airline: { made, sold, seats }. kinds is [{ kind, flights }], others is what othersOn gives and made is before what the flights themselves cost.
// People choose between everyone there, by the player's rules. Whoever finds the others full tries this airline too.
export function weekOn(world, { r, people, kinds, others, percent, style, at }) {
  const usual = usualFare(world, r, at), fare = (usual * percent) / 100, pulls = kinds.map(({ kind }) => pullOf(world, kind, r, style, fare, usual)), mine = add(kinds.keys(), (i) => kinds[i].flights * pulls[i]), flights = add(kinds, (k) => k.flights), all = { made: 0, sold: 0, seats: 0 }; if (!mine) return all;
  const total = mine + others.pull, mood = (usual / fare) ** world.demand.totalDemandFarePower, want = people * (1 + (mine / total) * (mood - 1)), left = Math.max(0, (want * others.pull) / total - others.seats) * world.living.people.triesOthers, back = people / r.people;
  kinds.forEach(({ kind, flights: n }, i) => { const { sold, made } = sellOn(world, kind, r, style, ((want / total) + left / mine) * pulls[i], fare, at); all.sold += n * sold; all.seats += n * kind.seats; all.made += n * (made + freightOn(world, kind, r, sold, (flights + others.flights) / WAYS, back)); });
  return all;
}
// What one flight costs before anyone boards, today.
export const costOf = (world, kind, r, engines, at, style, extra = enginesHour(world, kind, engines, at)) => { const f = flightOn(world, kind, r); return f.fixed + f.fuelKg * fuelPrice(world, at) + f.hours * extra + careOn(world, kind, r, style) + moreCrewCost(world, kind, r, style); };
// What is left of a week's flying after the days an aircraft spends having new seats fitted.
export const fliesFor = (world, kind, style, hours) => 1 - careOf(world, kind, style).lost * hours;
// The hours an aircraft flies and the flights it makes in a week.
export const flyingOf = (world, plane) => { const kind = kindOf(world, plane); let hours = 0, flights = 0; for (const trip of plane.trips) { const n = flightsFor(trip.perDay); flights += n; hours += n * flightOn(world, kind, routeOfTrip(world, plane, trip)).hours; } return { hours, flights }; };
export const yearsOld = (world, plane, at) => ageOf(world, plane.built, at);

// One week for everybody, on every route: { airlines: id > { profit, people, planes: [profit of each aircraft] }, filled: route number > id > percent of seats sold }. The airlines' own passengers come from the same people the player's do.
export function weekForAll(world, save, day) {
  const { living } = save, at = momentOn(day), skies = skiesOf(world, save), per = new Map(), airlines = new Map(), filled = new Map();
  for (const [n, here] of skies.on) {
    const r = routesOf(world).routes[n], people = r.people * backOn(world, living, r, day), fill = new Map(); filled.set(n, fill);
    for (const row of here.values()) { if (!living.airlines[row.id]) continue; const x = weekOn(world, { r, people, kinds: [...row.kinds.values()], others: othersOn(world, save, r, row.id, day), percent: fareOf(living, row.id, r), style: aboutAirline(world, row.id).style, at }); fill.set(row.id, Math.round((100 * x.sold) / x.seats)); per.set(`${row.id} ${n}`, x); }
  }
  for (const [id, a] of Object.entries(living.airlines)) {
    const places = new Set(), { style } = aboutAirline(world, id); let people = 0;
    const planes = a.planes.map((plane) => {
      const kind = kindOf(world, plane), { hours, flights } = flyingOf(world, plane), { wages, checks } = weeklyFor(world, kind, hours, flights, yearsOld(world, plane, at)); let flown = 0;
      for (const trip of plane.trips) { const r = routeOfTrip(world, plane, trip), x = per.get(`${id} ${r.n}`), part = (flightsFor(trip.perDay) * kind.seats) / x.seats; flown += x.made * part - flightsFor(trip.perDay) * costOf(world, kind, r, plane.engines.built, at, style); people += x.sold * part; for (const e of r.ends) places.add(e); }
      return Math.round(flown * fliesFor(world, kind, style, hours) - plane.weekly - wages - checks);
    });
    airlines.set(id, { planes, people: Math.round(people), profit: Math.round(add(planes, (x) => x) - (places.size ? officeFor(world, [...places]) : 0)) });
  }
  return { airlines, filled };
}
export const isMonday = (day) => weekday(day) === WEEK[0];

// ---- Times of day ----
// One day of an aircraft: its flights in order, with the minutes on the clock of each place counted from midnight where the flight starts. They follow from its trips, so nothing about times is saved.
export function dayOf(world, save, id, plane, day) {
  const { from, spreadMinutes } = world.living.day, kind = kindOf(world, plane), step = world.flying.stepMinutes, { style } = aboutAirline(world, id), noon = momentOn(day) + DAY / 2, neat = (m) => Math.round(m / step) * step, base = airportOf(world, plane.base), legs = [];
  let clock = minutesOf(from) + neat(spreadMinutes * luck(world, save, `${plane.registration}:first`));
  // The longest trips come first, and shorter ones to one place are spread between the others.
  const trips = [...plane.trips].sort((a, b) => routeOfTrip(world, plane, b).km - routeOfTrip(world, plane, a).km || (a.to < b.to ? -1 : 1)), rounds = Math.max(0, ...trips.map((t) => t.perDay));
  for (let i = 0; i < rounds; i++) for (const t of trips) if (i < t.perDay) {
    const r = routeOfTrip(world, plane, t), there = airportOf(world, t.to), minutes = neat(flightOn(world, kind, r).hours * 60), ahead = (offsetAt(noon, there.zone) - offsetAt(noon, base.zone)) / MINUTE, turn = neat(turnHours(world, kind, r, style) * 60), back = clock + minutes + turn;
    legs.push({ airline: id, plane, route: r.id, from: plane.base, to: t.to, leaves: clock, lands: clock + minutes + ahead, minutes }, { airline: id, plane, route: r.id, from: t.to, to: plane.base, leaves: back + ahead, lands: back + minutes, minutes }); clock = back + minutes + turn;
  }
  return legs;
}
