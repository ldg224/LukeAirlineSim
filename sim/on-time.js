// How likely a flight is to be held up on the day, by how well it is run: the condition of its aircraft, the mood of its crews, its own ground staff and having enough people. Every figure is in data/lateness.json.
// An ordinary airline has the usual chance. Everything here is read once, just before the flight leaves, and the delay is kept on the flight, so later changes never rewrite it. Every airline goes by the same rule.
import { chance } from './chance.js';
import { curve } from './cabin.js';
import { healthOf, recordOf } from './maintenance.js';
import { moodOf, pilotsFor, ratingOf, shortOf } from './personnel.js';

const add = (list) => list.reduce((sum, x) => sum + x, 0), isLong = (world, x) => x.fromMinutes >= world.lateness.lateAfterMinutes;
// The usual share of flights with a delay of their own that counts as late.
export const usualChance = (world) => add(world.lateness.ownDelay.filter((x) => isLong(world, x)).map((x) => x.share));
export const chanceWith = (world, points) => { const { least, most } = world.lateness.run.limits; return points ? Math.min(most, Math.max(least, usualChance(world) + points / 100)) : usualChance(world); };
// What each thing does for one flight: { id: { points, value } }. points are flights in every hundred more (or fewer, below zero) that are held up, and value is what they were read from. A part of the airline that isn't there yet changes nothing.
export function helpOn(world, save, plane, f, at) {
  const { run } = world.lateness, mine = save.personnel, need = mine?.need, all = {}, put = (id, value, points = curve(run[id], value)) => { all[id] = { points, value }; };
  if (save.maintenance && recordOf(save, plane)) put('condition', healthOf(world, save, plane, at));
  if (!need) return all;
  const rating = ratingOf(world, plane), people = !f.freight;
  put('pilots', moodOf(world, mine, 'pilots')); if (people) put('crew', moodOf(world, mine, 'crew'));
  // A contractor is the usual. Your own people only count where there are enough of them.
  const have = mine.ground[f.from], own = have > 0 && !shortOf(have, need.ground[f.from]); put('ground', Number(own), own ? curve(run.ground, moodOf(world, mine, 'ground')) : 0);
  put('staff', Math.max(shortOf(pilotsFor(mine, rating), need.pilots[rating]), people ? shortOf(mine.crew, need.crew) : 0, shortOf(mine.office, need.office)));
  return all;
}
const pointsOf = (help) => add(Object.values(help).map((x) => x.points));
// The delay for one flight, with some chance of it being long. The same flight always has the same luck, so running it better never makes it later.
export function delayWith(world, save, f, late) {
  const { ownDelay } = world.lateness, usual = usualChance(world), share = (x) => (late === usual ? x.share : x.share * (isLong(world, x) ? late / usual : (1 - late) / (1 - usual)));
  let at = chance(`${save.seed}:${f.id}:delay`, world.chance); const part = ownDelay.find((x) => { if (at < share(x)) return true; at -= share(x); return false; }) ?? ownDelay[0];
  return Math.floor(part.fromMinutes + (part.toMinutes - part.fromMinutes) * chance(`${save.seed}:${f.id}:minutes`, world.chance));
}
export const ownDelay = (world, save, plane, f) => delayWith(world, save, f, chanceWith(world, pointsOf(helpOn(world, save, plane, f, f.plannedLeavesAt))));
// The delay a flight had. Flights from before it was kept all had the usual chance.
export const delayOf = (world, save, f) => f.own ?? delayWith(world, save, f, usualChance(world));

// The same over a normal week of the whole airline, for the player: { chance, usual, parts: [{ id, points, value }] }, or null when nothing is planned.
export function weekOnTime(world, save, now) {
  const flights = save.timetables.flatMap((t) => { const plane = save.fleet.find((a) => a.id === t.aircraft); return plane ? t.legs.filter((x) => x.days.length).map((x) => { const help = helpOn(world, save, plane, { from: x.from, freight: Boolean(plane.freighter) }, now); return { times: x.days.length, help, late: chanceWith(world, pointsOf(help)) }; }) : []; });
  const all = add(flights.map((x) => x.times)); if (!all) return null; const over = (list, value) => add(list.map((x) => x.times * value(x))) / add(list.map((x) => x.times));
  return { chance: over(flights, (x) => x.late), usual: usualChance(world), parts: world.lateness.run.shown.map(({ id }) => { const list = flights.filter((x) => x.help[id]); return list.length ? { id, points: add(list.map((x) => x.times * x.help[id].points)) / all, value: over(list, (x) => x.help[id].value) } : null; }).filter(Boolean) };
}
