// Pilots, cabin crew, ground and office staff: how many are needed, what they cost and how they feel.
import { DAY, WEEK } from './clock.js';
import { chance } from './chance.js';
import { airportOf } from './demand.js';
import { craftOf, typeFacts, typeOf } from './fleet.js';
import { familyOfType } from './maintenance.js';
import { planFor } from './live.js';
import { flightsBetween } from './timetable.js';
import { isServed, profileOn, routeHours, serviceOf, bandAt } from './service.js';
import { typeRange } from './range.js';
import { flightHours } from './geo.js';

const HOUR = 60 * 60 * 1000;
export const GROUPS = ['pilots', 'crew', 'ground', 'office'];
// One licence covers every aircraft of a family, and some families share one.
export const ratingOfType = (world, type) => { const family = familyOfType(world, type); return world.personnel.sameRating[family] ?? family; };
export const ratingOf = (world, plane) => ratingOfType(world, typeOf(world, plane));
// The player's own aircraft that a licence is for, as it is said in a sentence: "A319-100", or the licence itself when they have none.
export function flownWith(world, save, rating) { const names = [...new Set(save.fleet.filter((p) => ratingOf(world, p) === rating).map((p) => typeFacts(world, typeOf(world, p)).name))].sort(); return names.length ? new Intl.ListFormat('en-AU').format(names) : rating; }
// A group after a number in a sentence: "3 cabin crew", "3 office staff".
export const staffName = (world, group) => world.personnel.groups[group].staff ?? world.personnel.groups[group].name.toLowerCase();
export const tierOf = (world, rating) => world.personnel.tiers[typeFacts(world, world.aircraftTypes.types.find((t) => ratingOfType(world, t.id) === rating).id).body];
export const pilotsOn = (world, hours) => world.personnel.pilots.long.reduce((n, x) => (hours >= x.fromHours ? x.each : n), world.personnel.pilots.each);
// The law asks for one for so many seats. Front cabins, and a free meal and bar for everyone, need more. at is { save, from, to }, and without it only the law counts.
export const crewOn = (world, craft, at) => crewWith(world, craft, at && profileOn(world, at.save, at.from, at.to), at && routeHours(world, at.from, at.to));
export function crewWith(world, craft, profile, hours) {
  const { seatsPerCrew, service } = world.personnel, least = Math.ceil(craft.seats / seatsPerCrew); if (!profile || !craft.cabins) return least;
  const { cabins } = profile, free = (kind) => service.free.every((id) => { const x = cabins[kind].items[id]; return isServed(world.service, x, hours) && !x.sale; });
  return Math.max(least, Math.ceil(count(craft.cabins.map((c) => c.seats / (world.service.cabins[c.class].posh ? service.front : free(c.class) ? service.full : seatsPerCrew)))));
}
export const isBase = (save, iata) => iata === save.airline.home || Boolean(save.personnel?.bases.includes(iata));

const count = (list) => list.reduce((n, x) => n + x, 0);
// Every pilot is one person: { id, name, rating, times, mood }. times is their pay beside the usual. The list is replaced, never changed, when anyone joins, leaves or gets other pay, so what it adds up to can be kept.
const tallies = new WeakMap();
export function tallyOf(mine) {
  if (!tallies.has(mine.people)) { const by = {}; for (const p of mine.people) { const t = (by[p.rating] ??= { n: 0, times: 0 }); t.n += 1; t.times += p.times; } tallies.set(mine.people, by); }
  return tallies.get(mine.people);
}
export const pilotsFor = (mine, rating) => tallyOf(mine)[rating]?.n ?? 0;
export const moodOf = (world, mine, group) => (group !== 'pilots' ? mine.mood[group] : mine.people.length ? count(mine.people.map((p) => p.mood)) / mine.people.length : world.personnel.mood.start);
export const nameFor = (world, save, key) => { const { given, family } = world.personnel.names, one = (list, part) => list[Math.floor(chance(`${save.seed}:${part}:${key}`, world.chance) * list.length)]; return `${one(given, 'given')} ${one(family, 'family')}`; };
// The pay of a group beside the usual. For pilots it is the pay new ones start on.
export const payTimes = (world, mine, group) => mine.pay[group] * world.economy.costTimes.crew;
export const headcount = (mine, group) => (group === 'pilots' ? mine.people.length : group === 'ground' ? count(Object.values(mine.ground)) : mine[group]);
export const neededIn = (need, group) => (group === 'pilots' ? count(Object.values(need.pilots)) : group === 'ground' ? count(Object.values(need.ground)) : need[group]);
// Handling goes by size. A freighter has no seats, so it counts as many as its type usually has.
export const handledSeats = (craft) => (craft.freight ? craft.typicalSeats : craft.seats);
export const contractTurn = (world, seats) => (world.personnel.contract.perTurn + world.personnel.contract.perSeat * seats) * world.economy.costTimes.crew;

// What a normal week asks for, with one set of weeks or another. The pilots of one licence are counted together, so nobody is rounded up for every aircraft.
export function needOf(world, save, timetables = save.timetables) {
  const rules = world.personnel, { reserve } = rules, mine = save.personnel, hours = {}, places = {}, away = [], ratings = new Set(), classes = new Set(); let crewHours = 0, flights = 0;
  for (const t of timetables) {
    const plane = save.fleet.find((a) => a.id === t.aircraft); if (!plane || !t.legs.some((x) => x.days.length)) continue;
    const plan = planFor(world, plane, save), { craft } = plan, rating = ratingOf(world, plane), from = Math.max(save.advancedTo ?? 0, t.since ?? 0), week = flightsBetween(plan, t.legs, from, from + WEEK.length * DAY), crewed = (f) => crewOn(world, craft, { save, from: f.from, to: f.to });
    ratings.add(rating); for (const c of craft.cabins) classes.add(c.class);
    week.forEach((f, i) => {
      const pilots = pilotsOn(world, f.hours), cabin = crewed(f); hours[rating] = (hours[rating] ?? 0) + f.hours * pilots; crewHours += f.hours * cabin; flights += 1;
      const at = (places[f.from] ??= { turns: 0, seats: 0, contract: 0 }); at.turns += 1; at.seats += handledSeats(craft); at.contract += contractTurn(world, handledSeats(craft));
      const next = week[i + 1]?.leavesAt ?? week[0].leavesAt + WEEK.length * DAY; if (next - f.landsAt >= rules.nights.gapHours * HOUR) away.push({ iata: f.to, people: pilots + cabin });
    });
  }
  const nights = away.filter((n) => !isBase(save, n.iata)), awayExtra = flights ? (reserve.away * nights.length) / flights : 0;
  const pilotReserve = 1 + Math.min(reserve.most, reserve.base + reserve.perExtraRating * Math.max(0, ratings.size - 1) + awayExtra), crewReserve = 1 + Math.min(reserve.most, reserve.base + reserve.perExtraClass * Math.max(0, classes.size - 1) + awayExtra);
  const heads = (h, times) => Math.ceil((h * times) / rules.hoursAWeek), pilots = Object.fromEntries(Object.entries(hours).sort().map(([r, h]) => [r, heads(h, pilotReserve)])), crew = heads(crewHours, crewReserve);
  const { ground: g, office: o } = rules.groups, ground = Object.fromEntries(Object.keys(mine?.ground ?? {}).map((iata) => [iata, places[iata] ? g.base + Math.ceil(places[iata].seats / g.seatsEach) : 0]));
  const office = flights ? o.base + Math.floor((count(Object.values(pilots)) + crew + count(Object.values(ground))) / o.staffEach) + Math.floor(Object.keys(places).length / o.airportsEach) : 0;
  return { pilots, crew, ground, office, reserve: { pilots: pilotReserve, crew: crewReserve }, parts: { base: reserve.base, ratings: reserve.perExtraRating * Math.max(0, ratings.size - 1), classes: reserve.perExtraClass * Math.max(0, classes.size - 1), away: awayExtra }, hours, crewHours, away, places };
}
// The part worth keeping in the save: how many of each.
export const keptNeed = ({ pilots, crew, ground, office, away }) => ({ pilots, crew, ground, office, away });

// A rough look at the crew one aircraft of this type needs, for the order and lease pages, before it has any routes.
// craft (the fitted cabin) gives the cabin-crew count; leave it out for pilots only. Everything is an estimate: real crew follows the routes you actually fly.
export function crewToRun(world, save, type, craft) {
  const rules = world.personnel, { reserve, preview, hoursAWeek } = rules, mine = save.personnel, rating = ratingOfType(world, type.id);
  const repHours = Math.min(preview.maxHours, Math.max(preview.minHours, flightHours(preview.tripShareOfRange * typeRange(world, type), type, world.flying)));
  const weekHours = preview.hoursADay * WEEK.length, flightsAWeek = Math.max(1, Math.round(weekHours / repHours));
  const pilotsPerFlight = pilotsOn(world, repHours), service = serviceOf(world, save), profile = service.profiles.find((p) => p.id === service.bands[bandAt(world.service, repHours)]);
  const crewPerFlight = craft ? crewWith(world, craft, profile, repHours) : 0, factor = 1 + reserve.base;
  const pilots = Math.ceil((weekHours * pilotsPerFlight * factor) / hoursAWeek), crew = craft ? Math.ceil((weekHours * crewPerFlight * factor) / hoursAWeek) : 0;
  const training = courseFor(world, mine, rating);
  return { rating, have: pilotsFor(mine, rating), training, pilotsPerFlight, crewPerFlight, pilots, crew, flightsAWeek, addedWeekly: Math.round(pilots * usualWeekly(world, 'pilots', rating) + crew * weeklyEach(world, mine, 'crew')) };
}
export const hotelFor = (world, save, n) => { const { nights } = world.personnel, home = airportOf(world, save.airline.home); return nights[airportOf(world, n.iata).country === home.country ? 'home' : 'abroad'] * n.people * world.economy.costTimes.crew; };
export const hotelsWeekly = (world, save, away) => count(away.filter((n) => !isBase(save, n.iata)).map((n) => hotelFor(world, save, n)));

// What the job usually pays a week, and what one pilot gets.
export const usualWeekly = (world, group, rating) => (group === 'pilots' ? tierOf(world, rating) : world.personnel.groups[group]).weekly * world.economy.costTimes.crew;
export const pilotWeekly = (world, pilot) => usualWeekly(world, 'pilots', pilot.rating) * pilot.times;
export const weeklyEach = (world, mine, group) => world.personnel.groups[group].weekly * payTimes(world, mine, group);
export const groupWeekly = (world, mine, group) => (group === 'pilots' ? count(Object.entries(tallyOf(mine)).map(([r, t]) => t.times * usualWeekly(world, 'pilots', r))) : headcount(mine, group) * weeklyEach(world, mine, group));
// Maintenance planners are an office job the player chooses to fill. One looks after so many aircraft, the ones the airline has had longest first (sim/planner.js).
export const plannersIn = (mine) => mine?.planners ?? 0;
export const staffIn = (mine) => count(GROUPS.map((g) => headcount(mine, g))) + plannersIn(mine);
export const plannersWeekly = (world, mine) => plannersIn(mine) * world.personnel.planners.weekly;
export const caredFor = (world, save) => save.fleet.slice(0, plannersIn(save.personnel) * world.personnel.planners.aircraftEach);
export const wagesWeekly = (world, mine) => count(GROUPS.map((g) => groupWeekly(world, mine, g))) + plannersWeekly(world, mine);
// Paid for each hour flown, on top of the weekly wage.
export function flyingPay(world, save, craft, plane, hours, ends) {
  const mine = save.personnel, rating = ratingOf(world, plane), pay = (g) => (mine ? payTimes(world, mine, g) : world.economy.costTimes.crew), those = mine && tallyOf(mine)[rating], pilots = those ? (those.times / those.n) * world.economy.costTimes.crew : pay('pilots');
  return hours * (pilotsOn(world, hours) * tierOf(world, rating).perHour * pilots + crewOn(world, craft, ends && { save, ...ends }) * world.personnel.groups.crew.perHour * pay('crew'));
}

// Your campuses together: how many can be on a course, what they cost a week, and which licences have a simulator.
export function schoolOf(world, mine) {
  const { outside, campus, room, simulator, bigger } = world.personnel.training, all = mine.campuses, sum = (value) => count(all.map(value));
  return { places: outside.places + sum((c) => campus.places + c.rooms * room.places + c.simulators.length * simulator.places), weekly: sum((c) => campus.weekly + c.rooms * room.weekly + c.simulators.length * simulator.weekly + (c.big ? bigger.weekly : 0)), simulators: new Set(all.flatMap((c) => c.simulators)) };
}
export const roomIn = (world, c) => { const { campus, bigger } = world.personnel.training, of = (key) => campus[key] + (c.big ? bigger[key] : 0); return { rooms: of('rooms') - c.rooms, simulators: of('simulators') - c.simulators.length }; };
export const placesFree = (world, mine) => Math.max(0, schoolOf(world, mine).places - count(mine.courses.map((c) => c.count)));
export function courseFor(world, mine, rating) {
  const t = tierOf(world, rating), { campus, simulator } = world.personnel.training, own = schoolOf(world, mine).simulators.has(rating), off = (mine.campuses.length ? campus.saves : 0) + (own ? simulator.saves : 0);
  return { cost: Math.round(t.course * (1 - off)), days: Math.max(1, Math.round(t.days * (own ? 1 - simulator.faster : 1))) };
}
export const inTraining = (mine, rating) => count(mine.courses.filter((c) => c.rating === rating).map((c) => c.count));
// Pilots with a licence who are looking for a job. They never run out: someone new takes the place of everyone hired, and the list is new every week. want is for when more are needed than are usually shown.
export function marketFor(world, save, rating, day, want = 0) {
  const mine = save.personnel, week = Math.floor(day / WEEK.length), { market, pay } = world.personnel, roll = (key) => chance(`${save.seed}:pilots:${rating}:${week}${key}`, world.chance), between = ([from, to], share) => from + (to - from) * share;
  const taken = new Set(mine.hired.week === week ? mine.hired.by[rating] ?? [] : []), usual = tierOf(world, rating);
  const list = Array.from({ length: taken.size + Math.max(market.looking, want) }, (_, n) => n).filter((n) => !taken.has(n)).map((n) => {
    const lost = roll(`:${n}:from`) < market.outOfWork, asks = Math.round(between(market.asks, roll(`:${n}:asks`)) / pay.step) * pay.step, times = Math.max(asks, mine.pay.pilots), fee = lost ? 0 : Math.round(usual.joining * between(market.fees, roll(`:${n}:fee`)));
    return { n, name: nameFor(world, save, `${rating}:${week}:${n}`), rating, lost, times, fee, weekly: usualWeekly(world, 'pilots', rating) * times };
  });
  // The best value first. While pilots still join for nothing, only their pay counts.
  const worth = (x) => yearOf(world, mine.free ? 0 : x.fee, x.weekly); return { week, list: list.sort((a, b) => worth(a) - worth(b) || a.n - b.n) };
}
// What someone costs in their first year: the fee or course, then their pay from the day they can fly.
export const yearOf = (world, first, weekly, days = 0) => first + (weekly * (world.orders.yearDays - days)) / WEEK.length;
// The first pilots of a new airline join for nothing. That covers the dearest fees first.
export const joiningCost = (mine, list) => count(list.map((x) => x.fee).sort((a, b) => b - a).slice(mine.free));
// Who a standing order would put on a course now: enough for its spare pilots, or the number it trains each week.
export function wantedBy(mine, order, day) {
  const learning = count(mine.courses.filter((c) => c.order === order.id).map((c) => c.count));
  return Math.max(0, order.kind === 'spare' ? (mine.need.pilots[order.rating] ?? 0) + order.count - pilotsFor(mine, order.rating) - inTraining(mine, order.rating) : day % WEEK.length ? 0 : order.count - learning);
}

export const shortOf = (have, need) => (need > 0 ? Math.max(0, 1 - have / need) : 0);
export const shortageIn = (mine, group) => { const { need } = mine; if (group === 'pilots' || group === 'ground') { const all = neededIn(need, group); return all ? count(Object.entries(need[group]).map(([k, n]) => Math.max(0, n - (group === 'pilots' ? pilotsFor(mine, k) : mine[group][k] ?? 0)))) / all : 0; } return shortOf(mine[group], need[group]); };
export const moodTarget = (world, mine, group, times = mine.pay[group]) => { const { mood } = world.personnel; return Math.min(mood.most, Math.max(0, mood.start + (times - 1) * mood.perPay - (shortageIn(mine, group) + shortageIn(mine, 'office')) * mood.perShortage)); };
export const lookOf = (world, v) => world.personnel.mood.looks.find((x) => v >= x.from);
// What passengers notice: the cabin crew, and your own people at the airports.
export const servingMood = (mine) => (headcount(mine, 'ground') ? (mine.mood.crew + mine.mood.ground) / 2 : mine.mood.crew);
