// What flies at one airport: a week's timetable, and the board of flights leaving or landing now. The player's flights are in with everyone else's.
import { DAY, HOUR, MINUTE, WEEK, localAt, mondayOf, momentOf, weekday } from './clock.js';
import { airlineOf, flightsOn, weekOf } from './airlines.js';
import { airportOf } from './demand.js';
import { flightsOn as legsOn } from './timetable.js';
import { planFor } from './live.js';
import { chance } from './chance.js';
import { idOf } from './systems/sisters.js';
import { reallyFlown } from './players.js';
import { kindOf } from './living-costs.js';
import { contractsOf, covers, hiredLegs, keyOf, normalWeek, waysOf, weeksOf } from './contract-flights.js';
import { freightersAt } from './living-views.js';
import { inShared } from './living-skies.js';

const planeOf = (save, id) => save.fleet.find((a) => a.id === id);
// others are the saves of the player's other airlines, wherever they are asked for here. Their flights have idOf as airline.
const everyOne = (save, others) => [[save, null], ...others.map((s) => [s, idOf(s)])];
// Every airport's flights and airlines in one week, counted once. flights are the ones that leave.
export function busyness(world, save, day, others = []) {
  const all = new Map(), at = (iata) => { if (!all.has(iata)) all.set(iata, { flights: 0, seats: 0, places: new Map(), airlines: new Map() }); return all.get(iata); };
  const count = (from, to, airline, flights, seats) => { const x = at(from), own = x.airlines.get(airline) ?? { airline, flights: 0, seats: 0, places: new Set() }; x.flights += flights; x.seats += seats; x.places.set(to, (x.places.get(to) ?? 0) + flights); own.flights += flights; own.seats += seats; own.places.add(to); x.airlines.set(airline, own); };
  for (const [id, list] of weekOf(world, save, day).routes) { const [a, b] = id.split('-'); for (const x of list) { count(a, b, x.airline, x.flights, x.flights * x.seats); count(b, a, x.airline, x.flights, x.flights * x.seats); } }
  for (const [s, airline] of everyOne(save, others)) { const away = normalWeek(world, s, weeksOf(s), { on: day }); for (const t of s.timetables) { const plane = planeOf(s, t.aircraft); if (plane) for (const x of t.legs) { const n = x.days.filter((d) => !away.has(keyOf(t.aircraft, x.n, d))).length; if (n) count(x.from, x.to, airline, n, n * planFor(world, plane, s).craft.seats); } } }
  // Flights others make for this airline are its own here.
  for (const c of contractsOf(world, save)) if (!c.flies) for (const [from, to] of waysOf(c)) { const list = WEEK.flatMap((_, i) => (covers(c, mondayOf(day) + i) ? hiredLegs(save, c, from, to, mondayOf(day) + i, true) : [])); if (list.length) count(from, to, null, list.length, list.reduce((sum, { plane }) => sum + kindOf(world, plane).seats, 0)); }
  return all;
}

// Whose seats are on a flight made under a contract.
const forContract = (world, save, ref) => { const c = ref && contractsOf(world, save).find((x) => x.ref === ref); return c ? { for: c.other, ref } : {}; };
// The brand one of the player's own aircraft is in.
const ownBrand = (save, airline, plane) => { const brand = airline ? undefined : save.regionalBrands?.aircraft[plane]; return brand === undefined ? {} : { brand }; };
// The player's own week, in the same shape as the other airlines'. airline is null for the player.
function mine(world, save, iata, day, airline = null) {
  const monday = mondayOf(day), away = normalWeek(world, save, weeksOf(save), { from: day });
  return save.timetables.filter((t) => planeOf(save, t.aircraft)).flatMap((t) => {
    const plan = planFor(world, planeOf(save, t.aircraft), save), legs = t.legs.filter((x) => x.from === iata || x.to === iata), sold = (n) => save.flights.find((x) => x.aircraft === t.aircraft && x.number === n && x.seats)?.seats; // Some seats stay empty where it would be too heavy.
    return legsOn(plan, t.legs, monday, monday + WEEK.length - 1).filter((f) => legs.some((x) => x.n === f.n)).reduce((rows, f) => {
      const known = rows.find((x) => x.n === f.n), leaves = localAt(f.leavesAt, f.zones[0]), lands = localAt(f.landsAt, f.zones[1]);
      if (known) known.days.push(weekday(leaves.day)); else rows.push({ airline, n: f.n, number: `${save.airline.iata}${f.n}`, from: f.from, to: f.to, leaves: leaves.minutes, lands: lands.minutes + (lands.day - leaves.day) * (DAY / MINUTE), minutes: (f.landsAt - f.leavesAt) / MINUTE, name: plan.craft.name, seats: sold(f.n) ?? plan.craft.seats, days: [weekday(leaves.day)], ...ownBrand(save, airline, t.aircraft), ...forContract(world, save, away.get(keyOf(t.aircraft, f.n, weekday(leaves.day)))?.ref) });
      return rows;
    }, []);
  });
}

// Every flight at an airport in the week a day falls in, there and back.
export function timetableAt(world, save, iata, day, others = []) {
  const theirs = [...new Set([...weekOf(world, save, day).routes.keys(), ...contractsOf(world, save).filter((c) => !c.flies).flatMap((c) => c.routes.map((x) => x.id))])].filter((id) => id.split('-').includes(iata)).flatMap((id) => flightsOn(world, save, id, day)).concat(freightersAt(world, save, iata, day));
  return [...everyOne(save, others).flatMap(([s, airline]) => mine(world, s, iata, day, airline)), ...theirs].sort((a, b) => a.leaves - b.leaves || (a.number < b.number ? -1 : 1));
}

// How many passengers each airline has flown out of one airport in the last seven days. The other airlines are worked out by the week, so theirs is part of last week and part of this one.
export function flownFrom(world, save, iata, now, others = []) {
  const all = new Map(), more = (airline, n) => all.set(airline, (all.get(airline) ?? 0) + n), { day, minutes } = localAt(now, airportOf(world, iata).zone), gone = (day - mondayOf(day) + (minutes * MINUTE) / DAY) / WEEK.length;
  for (const [when, part] of [[day - WEEK.length, 1 - gone], [day, gone]]) for (const [id, list] of weekOf(world, save, when).routes) if (id.split('-').includes(iata)) for (const x of list) more(x.airline, x.passengers * part);
  for (const [s, airline] of everyOne(save, others)) for (const f of s.flights) if (f.from === iata && f.seats && f.leavesAt <= now && f.leavesAt > now - WEEK.length * DAY) more(airline, f.sold);
  return new Map([...all].map(([airline, n]) => [airline, Math.round(n)]));
}

// How a flight of an airline that runs itself goes on one day: minutes late, or null if it is cancelled. Always the same for the same flight and day.
export function howItGoes(world, save, flight, day) {
  const { late } = world.airlines.rules, luck = (what) => chance(`${save.seed}:${what}:${flight.number}:${day}`, world.chance);
  if (luck('cancelled') * 100 < world.lateness.publishedCancelledPercent) return null;
  return luck('late') * 100 < airlineOf(world, flight.airline).onTimePercent ? 0 : Math.round(late.from + (late.until - late.from) * luck('minutes') ** late.power);
}

// The flights that leave (or land) here from one moment until another, in time order. state is what the board says.
export function boardAt(world, save, iata, now, arriving, hours, others = []) {
  const here = airportOf(world, iata), from = now - hours.before * HOUR, until = now + hours.after * HOUR, first = localAt(from, here.zone).day - 1, last = localAt(until, here.zone).day + 1, list = [];
  // Real players say themselves how late a flight is, or that it is cancelled.
  if (inShared(save)) { for (const f of reallyFlown(world, save, first, last)) if ((arriving ? f.to : f.from) === iata) list.push(f); }
  else for (let day = first; day <= last; day++) for (const f of timetableAt(world, save, iata, day)) {
    if (!f.airline || (arriving ? f.to : f.from) !== iata || !f.days.includes(weekday(day))) continue;
    const leavesAt = momentOf(day, f.leaves, airportOf(world, f.from).zone), late = howItGoes(world, save, f, day); list.push({ ...f, leavesAt, landsAt: leavesAt + f.minutes * MINUTE, late });
  }
  const own = (s, airline, f, late) => { const plane = planeOf(s, f.aircraft); return { airline, id: f.id, n: f.number, number: `${s.airline.iata}${f.number}`, from: f.from, to: f.to, leavesAt: f.plannedLeavesAt, landsAt: f.plannedLandsAt, late, name: plane ? planFor(world, plane, s).craft.name : null, ...ownBrand(s, airline, f.aircraft), ...forContract(world, s, f.contract) }; };
  for (const [s, airline] of everyOne(save, others)) for (const [flights, late] of [[s.flights, (f) => f.lateMinutes], [s.cancelled ?? [], () => null]]) for (const f of flights) if ((arriving ? f.to : f.from) === iata) list.push(own(s, airline, f, late(f)));
  return list.map((f) => {
    const at = arriving ? f.landsAt : f.leavesAt, really = at + (f.late ?? 0) * MINUTE;
    return { ...f, at, really, state: stateOf(world, f.late, really, now, arriving) };
  }).filter((f) => f.really >= from && f.at <= until).sort((a, b) => a.at - b.at || (a.number < b.number ? -1 : 1));
}
function stateOf(world, late, really, now, arriving) {
  if (late === null) return 'cancelled';
  if (really <= now) return arriving ? 'landed' : 'departed';
  // Nobody knows a flight will be late until a while before it.
  if (late > world.flying.lateAfterMinutes && really - now < world.lateness.knownMinutesBefore * MINUTE + late * MINUTE) return 'late';
  return !arriving && really - now <= world.flying.boardingMinutes * MINUTE ? 'boarding' : 'onTime';
}
