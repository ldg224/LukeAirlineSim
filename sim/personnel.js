// Pilots, cabin crew, ground and office staff: how many are needed, what they cost and how they feel.
import { DAY, WEEK } from './clock.js';
import { chance } from './chance.js';
import { airportOf } from './demand.js';
import { craftOf, typeFacts, typeOf } from './fleet.js';
import { find } from './cabin.js';
import { familyOfType } from './maintenance.js';
import { planFor } from './live.js';
import { flightsBetween } from './timetable.js';

const HOUR = 60 * 60 * 1000;
export const GROUPS = ['pilots', 'crew', 'ground', 'office'];
// One licence covers every aircraft of a family, and some families share one.
export const ratingOfType = (world, type) => { const family = familyOfType(world, type); return world.personnel.sameRating[family] ?? family; };
export const ratingOf = (world, plane) => ratingOfType(world, typeOf(world, plane));
export const tierOf = (world, rating) => world.personnel.tiers[typeFacts(world, world.aircraftTypes.types.find((t) => ratingOfType(world, t.id) === rating).id).body];
export const pilotsOn = (world, hours) => world.personnel.pilots.long.reduce((n, x) => (hours >= x.fromHours ? x.each : n), world.personnel.pilots.each);
export const crewOn = (world, craft) => Math.ceil(craft.seats / world.personnel.seatsPerCrew);
export const isBase = (save, iata) => iata === save.airline.home || Boolean(save.personnel?.bases.includes(iata));

const count = (list) => list.reduce((n, x) => n + x, 0);
export const payTimes = (world, mine, group) => find(world.personnel.pay, mine.pay[group]).times * world.economy.costTimes.crew;
export const headcount = (mine, group) => (group === 'pilots' ? count(Object.values(mine.pilots)) : group === 'ground' ? count(Object.values(mine.ground)) : mine[group]);
export const neededIn = (need, group) => (group === 'pilots' ? count(Object.values(need.pilots)) : group === 'ground' ? count(Object.values(need.ground)) : need[group]);
export const contractTurn = (world, seats) => (world.personnel.contract.perTurn + world.personnel.contract.perSeat * seats) * world.economy.costTimes.crew;

// What a normal week asks for, with one set of weeks or another. The pilots of one licence are counted together, so nobody is rounded up for every aircraft.
export function needOf(world, save, timetables = save.timetables) {
  const rules = world.personnel, { reserve } = rules, mine = save.personnel, hours = {}, places = {}, away = [], ratings = new Set(), classes = new Set(); let crewHours = 0, flights = 0;
  for (const t of timetables) {
    const plane = save.fleet.find((a) => a.id === t.aircraft); if (!plane || !t.legs.some((x) => x.days.length)) continue;
    const plan = planFor(world, plane, save), { craft } = plan, rating = ratingOf(world, plane), from = Math.max(save.advancedTo ?? 0, t.since ?? 0), week = flightsBetween(plan, t.legs, from, from + WEEK.length * DAY), cabin = crewOn(world, craft);
    ratings.add(rating); for (const c of craft.cabins) classes.add(c.class);
    week.forEach((f, i) => {
      const pilots = pilotsOn(world, f.hours); hours[rating] = (hours[rating] ?? 0) + f.hours * pilots; crewHours += f.hours * cabin; flights += 1;
      const at = (places[f.from] ??= { turns: 0, seats: 0, contract: 0 }); at.turns += 1; at.seats += craft.seats; at.contract += contractTurn(world, craft.seats);
      const next = week[i + 1]?.leavesAt ?? week[0].leavesAt + WEEK.length * DAY; if (next - f.landsAt >= rules.nights.gapHours * HOUR) away.push({ iata: f.to, people: pilots + cabin });
    });
  }
  const nights = away.filter((n) => !isBase(save, n.iata)), awayExtra = flights ? (reserve.away * nights.length) / flights : 0;
  const pilotReserve = 1 + Math.min(reserve.most, reserve.base + reserve.perExtraRating * Math.max(0, ratings.size - 1) + awayExtra), crewReserve = 1 + Math.min(reserve.most, reserve.base + reserve.perExtraClass * Math.max(0, classes.size - 1) + awayExtra);
  const heads = (h, times) => Math.ceil((h * times) / rules.hoursAWeek), pilots = Object.fromEntries(Object.entries(hours).sort().map(([r, h]) => [r, heads(h, pilotReserve)])), crew = heads(crewHours, crewReserve);
  const { ground: g, office: o } = rules.groups, ground = Object.fromEntries(Object.keys(mine?.ground ?? {}).map((iata) => [iata, places[iata] ? g.base + Math.ceil(places[iata].seats / g.seatsEach) : 0]));
  const office = flights ? o.base + Math.floor((count(Object.values(pilots)) + crew + count(Object.values(ground))) / o.staffEach) + Math.floor(Object.keys(places).length / o.airportsEach) : 0;
  return { pilots, crew, ground, office, reserve: { pilots: pilotReserve, crew: crewReserve }, away, places };
}
// The part worth keeping in the save: how many of each.
export const keptNeed = ({ pilots, crew, ground, office, away }) => ({ pilots, crew, ground, office, away });
export const hotelFor = (world, save, n) => { const { nights } = world.personnel, home = airportOf(world, save.airline.home); return nights[airportOf(world, n.iata).country === home.country ? 'home' : 'abroad'] * n.people * world.economy.costTimes.crew; };
export const hotelsWeekly = (world, save, away) => count(away.filter((n) => !isBase(save, n.iata)).map((n) => hotelFor(world, save, n)));

export const pilotWeekly = (world, mine, rating) => tierOf(world, rating).weekly * payTimes(world, mine, 'pilots');
export const weeklyEach = (world, mine, group) => world.personnel.groups[group].weekly * payTimes(world, mine, group);
export const groupWeekly = (world, mine, group) => (group === 'pilots' ? count(Object.entries(mine.pilots).map(([r, n]) => n * pilotWeekly(world, mine, r))) : headcount(mine, group) * weeklyEach(world, mine, group));
export const wagesWeekly = (world, mine) => count(GROUPS.map((g) => groupWeekly(world, mine, g)));
// Paid for each hour flown, on top of the weekly wage.
export function flyingPay(world, save, craft, plane, hours) {
  const mine = save.personnel, pay = (g) => (mine ? payTimes(world, mine, g) : world.economy.costTimes.crew);
  return hours * (pilotsOn(world, hours) * tierOf(world, ratingOf(world, plane)).perHour * pay('pilots') + crewOn(world, craft) * world.personnel.groups.crew.perHour * pay('crew'));
}

export const schoolOf = (world, mine) => world.personnel.schools[mine.school];
export const placesFree = (world, mine) => Math.max(0, schoolOf(world, mine).places - count(mine.courses.map((c) => c.count)));
export const courseFor = (world, mine, rating) => { const t = tierOf(world, rating), s = schoolOf(world, mine); return { cost: t.course * s.price, days: Math.max(1, Math.round(t.days * s.days)) }; };
export const inTraining = (mine, rating) => count(mine.courses.filter((c) => c.rating === rating).map((c) => c.count));
// Pilots with a licence who are looking for a job. The list is new every week.
export function lookingFor(world, save, rating, day) {
  const mine = save.personnel, week = Math.floor(day / WEEK.length), { least, most } = world.personnel.market, all = Math.round(least + (most - least) * chance(`${save.seed}:pilots:${rating}:${week}`, world.chance));
  return Math.max(0, all - (mine.hired.week === week ? mine.hired.by[rating] ?? 0 : 0));
}
export const joiningCost = (world, mine, rating, n) => Math.max(0, n - mine.free) * tierOf(world, rating).joining;

export const shortOf = (have, need) => (need > 0 ? Math.max(0, 1 - have / need) : 0);
export const shortageIn = (mine, group) => { const { need } = mine; if (group === 'pilots' || group === 'ground') { const all = neededIn(need, group); return all ? count(Object.entries(need[group]).map(([k, n]) => Math.max(0, n - (mine[group][k] ?? 0)))) / all : 0; } return shortOf(mine[group], need[group]); };
export const moodTarget = (world, mine, group) => { const { mood, pay } = world.personnel; return Math.min(mood.most, Math.max(0, mood.start + (find(pay, mine.pay[group]).times - 1) * mood.perPay - (shortageIn(mine, group) + shortageIn(mine, 'office')) * mood.perShortage)); };
export const lookOf = (world, v) => world.personnel.mood.looks.find((x) => v >= x.from);
// What passengers notice: the cabin crew, and your own people at the airports.
export const servingMood = (mine) => (headcount(mine, 'ground') ? (mine.mood.crew + mine.mood.ground) / 2 : mine.mood.crew);
