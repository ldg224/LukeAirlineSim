// What a flight costs and earns the airlines that run themselves, by the same rules as the player's flights (sim/costs.js). They look at tens of thousands of flights a week, so each part
// is worked out once and kept, and tests/living-costs.test.js holds the answers against the game's own.
import { curve } from './cabin.js';
import { averageFeel, cleaningCost, cleaningOf, seatsPerHour } from './cabin-care.js';
import { roomFor, usualRate } from './cargo.js';
import { DAY, HOUR, WEEK } from './clock.js';
import { airportWeekly, flightCosts } from './costs.js';
import { airportOf, headCharges, marketFor } from './demand.js';
import { upkeepTimes } from './engines.js';
import { craftOf, typeFacts } from './fleet.js';
import { perKg } from './fuel.js';
import { flightHours } from './geo.js';
import { fuelFor, groundTime } from './ground.js';
import { hourlyUpkeep } from './maintenance.js';
import { contractTurn, crewOn, crewWith, flyingPay, handledSeats, pilotsOn, ratingOf, tierOf } from './personnel.js';
import { wantedShares } from './seating.js';
import { ordinary, boardingOf, cabinEffect, newProfile, routeHours, seatCare, usualTimes, workShare } from './service.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0);
// Everything kept here follows from the data files alone, so it is the same for every airline and on every day it is asked for.
const kept = new WeakMap(), all = (world) => { let mine = kept.get(world.demand); if (!mine) kept.set(world.demand, (mine = {})); return mine; };
const keep = (world, name, key, make) => { const mine = (all(world)[name] ??= new Map()); let found = mine.get(key); if (found === undefined) mine.set(key, (found = make())); return found; };
const once = (world, name, make) => { const mine = all(world); return (mine[name] ??= make()); };

// Every route some airline flies today, which is where they can fly: { n, id, ends, nations, km, people, abroad, runwayM, fare }. people is both ways in a week and fare is the usual one, of both ways.
export const routesOf = (world) => once(world, 'routes', () => {
  const nation = (a) => world.rights.countryFor[a.country] ?? a.country, runway = (a) => Math.max(0, ...a.runways.map((r) => r.lengthM ?? 0)), routes = world.livingRoutes.routes.split(' ').map((id, n) => {
    const ends = id.split('-').map((x) => airportOf(world, x)), market = marketFor(world, ...ends); return { n, id, ends: ends.map((x) => x.iata), nations: ends.map(nation), km: market.km, people: market.peopleAWeek, today: market.rivalFlightsAWeek, abroad: market.abroad, runwayM: Math.min(...ends.map(runway)), hours: routeHours(world, ...id.split('-')), work: workShare(world, ...id.split('-')), market };
  });
  const from = new Map(); for (const r of routes) for (const x of r.ends) from.set(x, [...(from.get(x) ?? []), r]); for (const some of from.values()) some.sort((x, y) => y.people - x.people || x.n - y.n);
  return { routes, from, byId: new Map(routes.map((r) => [r.id, r])) };
});
export const routeCalled = (world, id) => routesOf(world).byId.get(id);

// Charges for passengers change on known dates, and so do the fares that pay for them. Between two such dates everything stays the same.
const changes = (world) => once(world, 'changes', () => world.charges.departureCharge.filter((c) => c.confirmed && c.from).map((c) => Date.parse(c.from)).sort((x, y) => x - y));
const stepOn = (world, at) => { const dates = changes(world); let n = 0; while (n < dates.length && dates[n] <= at) n++; return n; };
const startOf = (world, step) => { const dates = changes(world); return step ? dates[step - 1] : dates.length ? dates[0] - DAY : 0; };
const byStep = (world, name, step, r, make) => { const list = ((once(world, name, () => []))[step] ??= []); return (list[r.n] ??= make(startOf(world, step))); };
export const usualFare = (world, r, at) => byStep(world, 'fares', stepOn(world, at), r, (when) => add(r.ends, (x) => r.market.fare(airportOf(world, x), when)) / 2);
// What each passenger adds to a flight's costs before any service: the airports' charges and selling the ticket.
const headOf = (world, r, at) => byStep(world, 'heads', stepOn(world, at), r, (when) => (add(r.ends, (x) => headCharges(world, airportOf(world, x), r.abroad, when)) / 2) * world.economy.costTimes.airports + world.flightCosts.sellingPerPassenger * world.economy.costTimes.selling);

// One kind of aircraft with one cabin: what it is, and its seats by class from the front.
export const kindOf = (world, plane) => keep(world, 'kind', [plane.type, plane.cabin ? JSON.stringify(plane.cabin) : plane.came, plane.engines?.make ?? plane.engines, plane.freighter ? 'freighter' : ''].join(), () => {
  const body = { ...plane, id: plane.type, engines: plane.engines?.make ?? plane.engines, weekly: plane.weekly ?? 0, hours: plane.hours ?? 0, cycles: plane.cycles ?? 0, at: plane.at ?? null, registration: plane.registration ?? '' }, craft = craftOf(world, body), facts = typeFacts(world, plane.type), seats = new Map(), comfort = new Map();
  for (const c of craft.cabins) { seats.set(c.class, (seats.get(c.class) ?? 0) + c.seats); comfort.set(c.class, c.extraComfort ?? 0); }
  const landings = new Map(), { economy: { costTimes }, maintenance: { shares } } = world, airports = (to, km) => flightCosts(world, craft, { from: to, to, km, abroad: false, hours: 0, leavesAt: 0 }, 0).airports, [any] = world.airports, still = airports(any, 0);
  const perHour = new Map(), crewFor = (hours) => { const n = pilotsOn(world, hours); if (!perHour.has(n)) perHour.set(n, flyingPay(world, {}, craft, body, hours) / hours); return perHour.get(n) * hours; }, upkeepHour = hourlyUpkeep(world, craft);
  return { flights: [], care: {}, parts: {}, routes: keep(world, 'cabins', plane.cabin ? JSON.stringify(plane.cabin) : plane.came, () => ({})), ground: contractTurn(world, handledSeats(craft)), upkeepHour, everydayHour: upkeepHour * shares.everyday, crewFor, wayKm: airports(any, 1) - still, landing: (iata) => { if (!landings.has(iata)) landings.set(iata, airports(airportOf(world, iata), 0)); return landings.get(iata); }, fuel: (km) => fuelFor(world, craft, km) * costTimes.fuel,
    key: `${plane.type} ${plane.cabin ? JSON.stringify(plane.cabin) : plane.came} ${body.engines}${plane.freighter ? ' freighter' : ''}`, type: plane.type, body: facts.body, plane: body, craft, seats: craft.seats, rangeKm: craft.rangeKm ?? facts.rangeKm, runwayM: facts.runwayM, classes: world.cabin.classes.filter((c) => seats.has(c.id)).map((c) => ({ id: c.id, seats: seats.get(c.id), comfort: comfort.get(c.id) })) };
});
export const reaches = (world, kind, r) => r.km <= kind.rangeKm / world.airlines.rules.rangeSpareTimes && r.runwayM >= kind.runwayM;

// One flight, as the average of both ways: how long it is, what it costs before anyone boards, and the fuel it burns, whose price changes from day to day.
export const flightOn = (world, kind, r) => (kind.flights[r.n] ??= flightFor(world, kind, r));
function flightFor(world, kind, r) {
  const hours = flightHours(r.km, kind.craft, world.flying), airports = (kind.landing(r.ends[0]) + kind.landing(r.ends[1])) / 2 + kind.wayKm * r.km;
  return { hours, fuelKg: kind.fuel(r.km), fixed: airports + kind.crewFor(hours) + kind.ground + kind.everydayHour * hours, room: [0, kind.seats].map((people) => roomFor(world, kind.craft, people, r.km)) };
}
// How an airline's style of service keeps this cabin: level is how it cleans, boards whether passengers use the back door too, seatsHour what new seats cost for each hour in the air, lost the share of a week spent fitting them for each hour flown, and feel what passengers think of it all, on average.
export const careOf = (world, kind, style) => (kind.care[style] ??= careFor(world, kind, style));
function careFor(world, kind, style) {
  const profile = newProfile(world, 1, style, style), level = cleaningOf(world, profile), { cost, ground } = seatsPerHour(world, kind.type, kind.plane.cabin ?? world.cabin.starts.find((s) => s.id === kind.plane.came), level); return { level, boards: boardingOf(world, profile).rear, seatsHour: cost, lost: ground / (WEEK.length * 24), feel: averageFeel(world, level), costs: [], turns: [], crew: [] };
}
// What seats and cleaning add to one flight, and how many minutes longer or shorter than usual the aircraft is on the ground after it.
export function careOn(world, kind, r, style) { const care = careOf(world, kind, style), { hours } = flightOn(world, kind, r); return (care.costs[r.n] ??= hours * care.seatsHour + cleaningCost(world, care.level, kind.seats, hours)); }
// Cabin crew this style needs above the legal least, whom every flight already pays for. They cost their hours in the air and their part of the weekly wages.
export const moreCrew = (world, kind, r, style) => crewWith(world, kind.craft, profileOf(world, style), r.hours) - crewOn(world, kind.craft);
export function moreCrewCost(world, kind, r, style) { const care = careOf(world, kind, style), { hours } = flightOn(world, kind, r), { reserve, hoursAWeek, groups: { crew, office } } = world.personnel, weekly = ((1 + reserve.base) / hoursAWeek) * (crew.weekly + office.weekly / office.staffEach); return (care.crew[r.n] ??= moreCrew(world, kind, r, style) * hours * (crew.perHour + weekly) * world.economy.costTimes.crew); }
export function cleansFor(world, kind, r, style) {
  const care = careOf(world, kind, style), doors = care.boards ? kind.craft.passengerDoors + (kind.craft.rearDoors ?? 0) : kind.craft.passengerDoors; if (care.level.takes === 1 && doors === kind.craft.passengerDoors) return 0; const flight = { ms: flightOn(world, kind, r).hours * HOUR, km: r.km, abroad: r.abroad }, minutes = (times, open) => groundTime(world, kind.craft, flight, flight, 1, times, open, open).minutes; return (care.turns[r.n] ??= minutes(care.level.takes, doors) - minutes(1));
}
const lastPrice = new WeakMap();
export function fuelPrice(world, at) { const last = lastPrice.get(world.flightCosts); if (last?.at === at) return last.price; const price = perKg(world, at); lastPrice.set(world.flightCosts, { at, price }); return price; }
// What an hour costs more, or less, for engines older or younger than the usual ones: they go to the workshop more often, or less.
export const enginesHour = (world, kind, built, at) => kind.upkeepHour * (upkeepTimes(world, { type: kind.type, built }, at) - 1);

// What one passenger in one class adds besides the fare, with one style of service, and how many usual fares that class pays. worth is how much more or less people would pay for that service than for the usual one.
const profileOf = (world, style) => keep(world, 'style', style, () => newProfile(world, 1, style, style));
// The game's own answer for one class on a flight of some hours, with this share of people flying for work. It changes at whole steps of the day's service and runs straight between them, so it is worked out at both ends of a short stretch of hours and read off in between.
// The figures come with a meal for everyone and with none, because an aircraft may not have room for them all.
const partFor = (world, style, id, screens, wifi, hours, work) => {
  const share = world.economy.costTimes.service, at = { hours, work, screens, wifi }, [all, none] = [1, 0].map((covered) => cabinEffect(world, profileOf(world, style), id, { ...at, covered })), net = (e) => e.sold + e.fees - (e.food + e.other) * share - (e.sell - 1) * world.flightCosts.sellingPerPassenger * world.economy.costTimes.selling;
  return { net: net(all), bare: net(none), worth: all.worth, plain: none.worth, better: all.better, meals: all.meals };
};
// Every cabin with the same screens and wifi shares these, so each kind keeps its own way to them.
const partsOf = (world, style, kind) => (kind.parts[style] ??= kind.classes.map((c) => keep(world, 'parts', `${style} ${c.id} ${kind.craft.screens} ${kind.craft.wifi}`, () => [])));
function readPart(world, r, style, screens, wifi, id) {
  const { stretchHours, justUnder } = world.living.costs, { hours, work } = r, n = Math.floor(hours / stretchHours), from = n * stretchHours, to = from + stretchHours - justUnder;
  const ends = keep(world, 'class', `${n} ${style} ${id} ${screens} ${wifi}`, () => [from, to].map((h) => [0, 1].map((w) => partFor(world, style, id, screens, wifi, h, w)))), along = (hours - from) / (to - from);
  const read = (what) => { const [a, b] = ends.map(([rest, every]) => rest[what] + (every[what] - rest[what]) * work); return a + (b - a) * along; }; return { net: read('net'), bare: read('bare'), worth: read('worth'), plain: read('plain'), better: read('better'), meals: read('meals') };
}
// What each class brings in for one passenger besides the fare, and what its service is worth to them, once the meals there is room for are shared out.
function serviceOn(world, r, style, kind) {
  const { screens, wifi } = kind.craft, parts = partsOf(world, style, kind).map((known, i) => (known[r.n] ??= readPart(world, r, style, screens, wifi, kind.classes[i].id))); let meals = 0; for (let i = 0; i < parts.length; i++) meals += parts[i].meals * kind.classes[i].seats; const covered = meals > kind.craft.meals ? kind.craft.meals / meals : 1;
  return parts.map(({ net, bare, worth, plain, better }) => ({ net: bare + (net - bare) * covered, worth: plain + (worth - plain) * covered, better }));
}
// What is the same for every cabin on a route: how many people want each class, what it costs beside the lowest one, and how much a better seat is worth there.
const classFacts = (world, r) => (once(world, 'classFacts', () => [])[r.n] ??= { shares: new Map(wantedShares(world, ...r.ends).map((x) => [x.id, x.share])), times: new Map(world.cabin.classes.map((c) => [c.id, usualTimes(world, c.id, ...r.ends)])), seat: curve(world.cabinFares.seatWorth, r.hours) });

// The classes of one kind of aircraft on one route: { id, seats, share, times, net }. share is the part of the people choosing this flight who want that class. Anyone whose class it doesn't have takes the next one back, as in cabinsOn (sim/seating.js),
// and so do some of those who find a class worth less than another for what it costs. worth is how much lower the fare feels for what the airline gives.
export const classesOn = (world, kind, r, style) => ((kind.routes[style] ??= [])[r.n] ??= classesFor(world, kind, r, style));
function classesFor(world, kind, r, style) {
  const { shares, times, seat } = classFacts(world, r), mine = serviceOn(world, r, style, kind), theirs = style === world.service.usual ? mine : serviceOn(world, r, world.service.usual, kind), { feel } = careOf(world, kind, style);
  const list = kind.classes.map((c, i) => ({ ...c, times: times.get(c.id), net: mine[i].net, worth: mine[i].worth - ordinary(theirs[i]) + (c.comfort + feel) * seat * seatCare(world, c.id, r.work) })), here = new Map(list.map((c) => [c.id, c])), worth = add(list, (c) => c.seats * c.worth) / add(list, (c) => c.seats * c.times);
  const { classes, movesShare } = world.cabinFares, fare = usualFare(world, r, 0), feels = (price, more) => Math.max(price - more, price * world.demand.leastFeltShare), usual = feels(fare, worth); let waiting = 0;
  for (const { id } of world.cabin.classes) { const c = here.get(id), wanted = (shares.get(id) ?? 0) + waiting; if (!c) { waiting = wanted; continue; } c.share = Math.max(0, wanted * (usual / (feels(fare * c.times, c.worth) / c.times)) ** classes[id].power); waiting = (wanted - c.share) * movesShare; }
  if (list.length === 1 && list[0].id === world.cabin.classes.at(-1).id) list[0].share = 1;
  return { list, worth };
}

// Over a week some flights are asked for more than others, by the day and by luck, so a flight as full as its seats on average still leaves people behind on some days and seats empty on others.
const tableOf = (world) => once(world, 'table', () => {
  const { weekdayTimes, flightVariationPercent } = world.demand, { spreadSteps: steps, spreadPoints: points, spreadMost: most } = world.living.costs;
  const luck = WEEK.flatMap((d) => Array.from({ length: steps }, (_, i) => weekdayTimes[d] * (1 + (flightVariationPercent / 100) * (2 * (i + 1 / 2) / steps - 1))));
  return Array.from({ length: points + 2 }, (_, i) => add(luck, (x) => Math.min(1, (x * i * most) / points)) / luck.length);
});
export function filled(world, seats, want, table = tableOf(world)) {
  const { spreadPoints: points, spreadMost: most } = world.living.costs, at = (Math.min(most, want / seats) / most) * points, i = Math.floor(at);
  return seats * (table[i] + (table[i + 1] - table[i]) * (at - i));
}

// One flight with this many people wanting it at this fare: { sold, made, over }. made is before what the flight itself costs, and over is how many found no seat.
export function sellOn(world, kind, r, style, want, fare, at) {
  const { list } = classesOn(world, kind, r, style), head = headOf(world, r, at), stays = world.cabinFares.stepsDownShare, table = tableOf(world), last = list.length - 1; let down = 0, sold = 0, made = 0, over = 0;
  for (let i = 0; i <= last; i++) { const c = list[i], asked = want * c.share + down, some = filled(world, c.seats, asked, table), left = asked - some; down = i === last ? 0 : left * stays; over += left - down; sold += some; made += some * (fare * c.times + c.net - head); }
  return { sold, made, over };
}
// The room for freight with so many people on board, as roomFor (sim/cargo.js) has it: either the hold is full, which each person's bags bring closer, or the aircraft is as heavy as it may be. Knowing it for an empty flight and a full one is enough.
function roomOn(world, kind, r, people) {
  const { cargo: c } = world, [empty, full] = flightOn(world, kind, r).room; if (!full) return roomFor(world, kind.craft, people, r.km);
  const fills = c.bagsPerPerson * c.bagM3 * c.kgPerM3, weighs = c.personKg + c.bagsPerPerson * c.bagKg; return Math.max(0, Math.min(empty - people * Math.min(fills, weighs), full + (kind.seats - people) * Math.max(fills, weighs)));
}
// Freight under the floor on one flight, when this many flights share what people send that way in a week. people is what share of the usual passengers fly.
export function freightOn(world, kind, r, sold, flightsOneWay, people = 1) {
  const { cargo } = world, kg = (r.people / 2) * cargo.kgPerPerson[r.abroad ? 'abroad' : 'home'];
  return Math.min((kg * people) / Math.max(1, flightsOneWay), roomOn(world, kind, r, sold)) * (usualRate(world, r.km) - cargo.handlingPerKg);
}

// What one aircraft costs each week besides its flights and its rent: wages and checks, by the same rules as the player's staff and hangar. Checks cost more on an older aircraft.
export function weeklyFor(world, kind, hours, flights, years) {
  const { personnel: p, economy, maintenance: { ageing } } = world, times = (1 + p.reserve.base) / p.hoursAWeek, pilots = hours * pilotsOn(world, flights ? hours / flights : 0) * times, crew = hours * crewOn(world, kind.craft) * times, old = Math.min(Math.max(years - ageing.from, 0), ageing.until - ageing.from);
  return { wages: (pilots * tierOf(world, ratingOf(world, kind.plane)).weekly + crew * p.groups.crew.weekly + ((pilots + crew) / p.groups.office.staffEach) * p.groups.office.weekly) * economy.costTimes.crew, checks: (kind.upkeepHour - kind.everydayHour) * hours * (1 + ageing.eachYear * old) };
}
// And what the airline costs each week for being there: its first office staff, more for its airports, and what each airport charges.
export function officeFor(world, airports) { const { base, airportsEach, weekly } = world.personnel.groups.office; return (base + airports.length / airportsEach) * weekly * world.economy.costTimes.crew + add(airports, (x) => airportWeekly(world, airportOf(world, x))); }
