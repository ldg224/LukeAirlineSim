// Freight under the floor: how much room each flight has, how much people want to send, and what it earns.
import { curve } from './cabin.js';
import { DAY, HOUR, WEEK, weekday } from './clock.js';
import { airportOf, isAbroad, marketFor, routeId } from './demand.js';
import { craftOf } from './fleet.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0);
export const rateShare = (save, id) => (save.cargo?.rates[id] ?? 100) / 100;
export const usualRate = (world, km) => world.cargo.usualRate.base + world.cargo.usualRate.perKm * km;
// The room left for freight once the passengers and their bags are on, in kilograms.
export function roomFor(world, craft, people) {
  const { cargo: rules } = world, other = rules.otherTypes.find((x) => craft.seats <= x.upToSeats), hold = rules.holds[craft.type] ?? { m3: other.m3PerSeat * craft.seats, payloadKg: other.kgPerSeat * craft.seats }, bags = people * rules.bagsPerPerson;
  return Math.max(0, Math.min((hold.m3 * rules.fillsShare - bags * rules.bagM3) * rules.kgPerM3, hold.payloadKg - people * rules.personKg - bags * rules.bagKg));
}
// Kilograms a week people want to send one way.
export function wantedAWeek(world, a, b) { const m = marketFor(world, airportOf(world, a), airportOf(world, b)), { home, abroad } = world.cargo.kgPerPerson; return { ...m, kg: (m.peopleAWeek / 2) * (isAbroad(world, airportOf(world, a), airportOf(world, b)) ? abroad : home), theirs: m.rivalFlightsAWeek / 2 }; }
const flightsOneWay = (save, from, to) => add(save.timetables, (t) => add(t.legs, (x) => (x.from === from && x.to === to ? x.days.length : 0)));
const drawOf = (world, share) => share ** -world.cargo.ratePower;
// The airline's share of the freight on a route, one way in a normal week.
export function freightShare(world, save, from, to) { const { theirs } = wantedAWeek(world, from, to), ours = flightsOneWay(save, from, to) * drawOf(world, rateShare(save, routeId(from, to))); return ours ? ours / (ours + theirs) : 0; }
// One flight: { asked, room, kg, rate, sales, handling }. day is the day it leaves; without one it is an average day.
export function freightOn(world, save, { craft, from, to, km, day }, people) {
  const { cargo: rules } = world, market = wantedAWeek(world, from, to), share = rateShare(save, routeId(from, to)), draw = drawOf(world, share), ours = Math.max(1, flightsOneWay(save, from, to)), when = day === undefined ? 1 : rules.weekday[weekday(day)] * rules.months[new Date(day * DAY).getUTCMonth()];
  // Where nobody else flies, a dearer rate still means less is sent.
  const asked = (market.kg * draw * when) / Math.max(ours * draw + market.theirs, ours * Math.max(1, draw)), room = roomFor(world, craft, people), kg = Math.min(asked, room), rate = usualRate(world, km) * share;
  return { asked, room, kg, rate, sales: kg * rate, handling: kg * rules.handlingPerKg };
}
// A normal week on every route the airline flies, both ways together.
export function freightByRoute(world, save, weeks) {
  return weeks.map(({ route, planes, week, flights }) => {
    const seats = add(WEEK, (d) => week.days[d].seats), fill = seats ? week.sold / seats : 0, [a, b] = route.ends, km = marketFor(world, ...route.ends.map((x) => airportOf(world, x))).km, list = planes.flatMap((p) => { const craft = craftOf(world, p), legs = save.timetables.find((t) => t.aircraft === p.id).legs.filter((x) => routeId(x.from, x.to) === route.id); return legs.map((x) => ({ n: x.days.length, ...freightOn(world, save, { craft, from: x.from, to: x.to, km }, craft.seats * fill) })); });
    const sum = (key) => add(list, (x) => x.n * x[key]); return { route, km, flights, kg: sum('kg'), asked: sum('asked'), room: sum('room'), sales: sum('sales'), profit: sum('sales') - sum('handling'), share: (freightShare(world, save, a, b) + freightShare(world, save, b, a)) / 2, usual: usualRate(world, km), rate: usualRate(world, km) * rateShare(save, route.id) };
  });
}
export const bookedShare = (world, leavesAt, now) => curve(world.cargo.bookedBy, Math.max(0, leavesAt - now) / HOUR);
