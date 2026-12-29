// Freight under the floor and on freighters: how much room each flight has, how much people want to send, and what it earns.
import { curve } from './cabin.js';
import { airlineOf, airlinesOn, flightsOnDate } from './airlines.js';
import { chance } from './chance.js';
import { loadLimit } from './payload.js';
import { DAY, HOUR, WEEK, weekday } from './clock.js';
import { airportOf, isAbroad, marketFor, routeId } from './demand.js';
import { craftOf } from './fleet.js';
import { marketNow } from './living.js';
import { freighterOf } from './freighters.js';
import { freightTimes } from './partnerships.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0);
// Rates pass down: one flight's own, then its route's, then the airline's, as a share of the usual rate.
export const flightKey = (number, day) => `${number} ${day}`;
export const rateShare = (save, id, number, day) => ((number && save.cargo?.flights?.[flightKey(number, day)]) ?? save.cargo?.rates[id] ?? save.cargo?.base ?? 100) / 100;
export const usualRate = (world, km) => world.cargo.usualRate.base + world.cargo.usualRate.perKm * km;
// The room left for freight once the passengers and their bags are on, in kilograms. A long flight carries more fuel, so less freight.
export function roomFor(world, craft, people, km) {
  const { cargo: rules } = world; if (craft.freight) return Math.min(freighterOf(world, craft.type).m3 * rules.fillsShare * rules.kgPerM3, loadLimit(world, craft, km));
  const other = rules.otherTypes.find((x) => craft.seats <= x.upToSeats), hold = rules.holds[craft.type] ?? { m3: other.m3PerSeat * craft.seats }, bags = people * rules.bagsPerPerson;
  return Math.max(0, Math.min((hold.m3 * rules.fillsShare - bags * rules.bagM3) * rules.kgPerM3, loadLimit(world, craft, km) - people * rules.personKg - bags * rules.bagKg));
}
// Kilograms a week people want to send one way.
// After The Great Reset it follows the people who are back and the flights others really make there.
export function wantedAWeek(world, a, b, save) { const usual = marketFor(world, airportOf(world, a), airportOf(world, b)), m = save?.living ? marketNow(world, save, usual, { from: a, to: b }, save.living.day) : usual, { home, abroad } = world.cargo.kgPerPerson; return { ...m, kg: (m.peopleAWeek / 2) * (isAbroad(world, airportOf(world, a), airportOf(world, b)) ? abroad : home), theirs: (m.rivalsFly ?? m.rivalFlightsAWeek) / 2 + freightersThere(world, save, routeId(a, b)) }; }
// What other players' freighters count for on a route, one way in a week.
const freightersThere = (world, save, id) => add(Object.values(save?.living?.airlines ?? {}), (x) => add(x.freight ?? [], (p) => add(p.legs, (y) => (routeId(y.from, y.to) === id ? y.days.length : 0)) * countsFor(world, { freight: true, type: p.type }))) / 2;
// Freight is shared out by flights, and a freighter counts for as many usual flights as it has times their room.
export const countsFor = (world, craft) => (craft.freight ? Math.max(1, freighterOf(world, craft.type).m3 / world.cargo.freighters.usualHoldM3) : 1);
const planeCounts = (world, save, id) => { const plane = save.fleet.find((a) => a.id === id); return plane?.freighter ? countsFor(world, craftOf(world, plane)) : 1; };
const flightsOneWay = (world, save, from, to) => add(save.timetables, (t) => { const n = add(t.legs, (x) => (x.from === from && x.to === to ? x.days.length : 0)); return n && n * planeCounts(world, save, t.aircraft); });
const drawOf = (world, share) => share ** -world.cargo.ratePower;
// How many times likelier shippers are to choose the airline for what they think of it.
const shipperTimes = (world, save) => curve(world.marketing.freight.shippers, save.marketing?.image?.freight ?? world.marketing.usual);
// That, and what the other members of its alliance pass on at either end. Without a day it is as things are now.
const pullOf = (world, save, from, to, day = Math.floor((save.advancedTo ?? save.foundedAt) / DAY)) => shipperTimes(world, save) * freightTimes(world, save, from, to, day);
// The airline's share of the freight on a route, one way in a normal week.
export function freightShare(world, save, from, to) { const { theirs } = wantedAWeek(world, from, to, save), ours = flightsOneWay(world, save, from, to) * drawOf(world, rateShare(save, routeId(from, to))) * pullOf(world, save, from, to); return ours ? ours / (ours + theirs) : 0; }
// How many shippers a rate brings against the usual one: 0.18 is 18% more.
export const shippersAt = (world, percent) => drawOf(world, percent / 100) - 1;
// Freight that only goes by freighter, for one flight with this much room. It is shared by room with the player's other freighters and with other freight airlines, who have enough room to be as full as others usually are.
function freighterOnly(world, save, from, to, kg, room, draw) {
  const { freighters, othersFull } = world.cargo, all = kg * freighters.onlyTimes, ours = add(save.timetables, (t) => { const n = add(t.legs, (x) => (x.from === from && x.to === to ? x.days.length : 0)), plane = n && save.fleet.find((a) => a.id === t.aircraft); return plane?.freighter ? n * roomFor(world, craftOf(world, plane), 0, wantedAWeek(world, from, to, save).km) : 0; });
  return room ? (all * room * draw) / (Math.max(ours, room) * Math.max(1, draw) + all / othersFull) : 0;
}
// Some flights draw more freight than others.
const luckOf = (world, save, number, day) => (number && day !== undefined ? 1 + world.cargo.flightLuck * (2 * chance(`${save.seed}:freight:${number}:${day}`, world.chance) - 1) : 1);
// One flight: { asked, room, kg, rate, sales, handling }. day is the day it leaves; without one it is an average day.
export function freightOn(world, save, { craft, from, to, km, day, number }, people) {
  const { cargo: rules } = world, market = wantedAWeek(world, from, to, save), share = rateShare(save, routeId(from, to), number, day), draw = drawOf(world, share) * pullOf(world, save, from, to, day), counts = countsFor(world, craft), ours = Math.max(counts, flightsOneWay(world, save, from, to)), when = day === undefined ? 1 : rules.weekday[weekday(day)] * rules.months[new Date(day * DAY).getUTCMonth()] * luckOf(world, save, number, day);
  // Where nobody else flies, a dearer rate still means less is sent.
  const room = roomFor(world, craft, people, km), asked = (counts * market.kg * draw * when) / Math.max(ours * draw + market.theirs, ours * Math.max(1, draw)) + (craft.freight ? freighterOnly(world, save, from, to, market.kg, room, draw) * when : 0), kg = Math.min(asked, room), rate = usualRate(world, km) * share;
  return { asked, room, kg, rate, sales: kg * rate, handling: kg * rules.handlingPerKg };
}
// A normal week on every route the airline flies, both ways together.
export function freightByRoute(world, save, weeks) {
  return weeks.map(({ route, planes, week, flights }) => {
    const seats = add(WEEK, (d) => week.days[d].seats), fill = seats ? week.sold / seats : 0, [a, b] = route.ends, km = marketFor(world, ...route.ends.map((x) => airportOf(world, x))).km, list = planes.flatMap((p) => { const craft = craftOf(world, p), legs = save.timetables.find((t) => t.aircraft === p.id).legs.filter((x) => routeId(x.from, x.to) === route.id); return legs.map((x) => ({ n: x.days.length, ...freightOn(world, save, { craft, from: x.from, to: x.to, km }, craft.seats * fill) })); });
    const sum = (key) => add(list, (x) => x.n * x[key]); return { route, km, flights, kg: sum('kg'), asked: sum('asked'), room: sum('room'), sales: sum('sales'), profit: sum('sales') - sum('handling'), share: (freightShare(world, save, a, b) + freightShare(world, save, b, a)) / 2, usual: usualRate(world, km), rate: usualRate(world, km) * rateShare(save, route.id) };
  });
}
// How a flight's bookings compare with the usual flight there: 1 is usual, or null while it is too early to tell.
export function paceOf(world, save, flight, now) { const { from, to, number, day, leavesAt } = flight; if (bookedShare(world, leavesAt, now) < world.cargo.readFrom) return null; const share = rateShare(save, routeId(from, to), number, day), { theirs } = wantedAWeek(world, from, to, save), ours = Math.max(1, flightsOneWay(world, save, from, to)), draw = drawOf(world, share); return (luckOf(world, save, number, day) * draw * (ours + theirs)) / Math.max(ours * draw + theirs, ours * Math.max(1, draw)); }
// Every flight with freight space between two airports on one day, ours and others', and trips with one stop on the same airline.
export function spaceOn(world, save, from, to, day, now) {
  const id = routeId(from, to), kindOf = (a) => world.airlines.kinds[a.kind].cargo, usual = usualRate(world, wantedAWeek(world, from, to, save).km);
  const theirs = (a, b, airline) => flightsOnDate(world, save, routeId(a, b), day).filter((f) => f.from === a && f.to === b && (!airline || f.airline === airline)), space = (f) => roomFor(world, { type: f.type, seats: f.seats, ...(f.freight && { freight: true }), fuelKgPerKm: world.aircraftTypes.types.find((t) => t.id === f.type).fuelKgPerKm }, f.seats * world.cargo.othersFull, wantedAWeek(world, f.from, f.to).km);
  const others = theirs(from, to).map((f) => { const k = kindOf(airlineOf(world, f.airline)); return { airline: f.airline, number: f.number, leaves: f.leaves, minutes: f.minutes, type: f.type, room: space(f), rate: (usual * k.ratePercent) / 100, quality: k.quality }; });
  const ours = save.flights.filter((f) => f.from === from && f.to === to && f.day === day && (f.seats || f.freight) && !f.left && f.leavesAt > now).map((f) => { const craft = craftOf(world, save.fleet.find((a) => a.id === f.aircraft)), x = freightOn(world, save, { craft, from, to, km: f.km, day, number: f.number }, f.sold); return { flight: f, minutes: (f.landsAt - f.leavesAt) / (60 * 1000), type: craft.type, room: Math.max(0, x.room - Math.min(x.room, x.asked * bookedShare(world, f.leavesAt, now, f.freight))), rate: x.rate, quality: null }; });
  const pull = (x) => (x.quality ?? world.airlines.kinds.full.cargo.quality) * (x.rate / usual) ** -world.cargo.ratePower, direct = [...ours, ...others], all = add(direct, pull), list = direct.map((x) => ({ ...x, share: pull(x) / all }));
  // One stop: the quickest two flights of each airline through each of its other airports.
  const { least, most } = world.cargo.connect, links = [], places = world.airports.map((x) => x.iata), first = new Map(); for (const via of places) if (via !== from && via !== to) { const a = airlinesOn(world, save, routeId(from, via), day); if (a.length) for (const x of airlinesOn(world, save, routeId(via, to), day)) if (a.some((y) => y.airline === x.airline)) first.set(`${via} ${x.airline}`, [via, x.airline]); }
  for (const [via, airline] of first.values()) for (const one of theirs(from, via, airline)) for (const two of theirs(via, to, airline)) { const wait = two.leaves - one.lands; if (wait < least * 60 || wait > most * 60) continue; const k = kindOf(airlineOf(world, airline)); links.push({ airline, via, number: `${one.number}, ${two.number}`, leaves: one.leaves, minutes: one.minutes + wait + two.minutes, room: Math.min(space(one), space(two)), rate: (usual * k.ratePercent) / 100, type: two.type }); }
  const best = new Map(); for (const x of links.sort((a, b) => a.minutes - b.minutes)) if (!best.has(`${x.airline} ${x.via}`)) best.set(`${x.airline} ${x.via}`, x); return { direct: list, links: [...best.values()].slice(0, world.cargo.connectionsShown), id };
}
// How much is booked by now. A freighter takes bookings later than a passenger flight does, so its last ones come closer to when it leaves.
export function bookedShare(world, leavesAt, now, freight = false) { const { bookedBy, closesHours, freighters } = world.cargo, early = freight ? closesHours - freighters.closesHours : 0; return curve(bookedBy, Math.max(0, leavesAt - now) / HOUR + early); }
