// What passengers thought of the flights they took, worked out from the flight itself, and what makes people choose this airline or another.
import { curve } from './cabin.js';
import { mondayOf, localAt, WEEK } from './clock.js';
import { airportOf, leavingAppeal, landingAppeal } from './demand.js';
import { craftOf } from './fleet.js';
import { marketOf } from './live.js';
import { cabinPercent } from './seating.js';
import { effectOn } from './service.js';
import { weekByRoute } from './routes.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), tidy = (x) => Math.round(x * 100) / 100;
// Who sat where. Flights from before cabins sold on their own only kept the total, so their people are spread over the seats.
const seatedOn = (craft, f) => f.by ?? craft.cabins.reduce((by, c) => ({ ...by, [c.class]: (by[c.class] ?? 0) + (f.sold * c.seats) / craft.seats }), {});

// How comfortable one cabin is, as a mark: its seats first, with how clean and how worn they are and how much a bed is worth on a flight this long, then any lounge those people may use takes it part of the way to perfect.
export function comfortMark(world, craft, effect, kind) {
  const seats = craft.cabins.filter((c) => c.class === kind), bed = curve(world.ratings.lying, effect.hours), points = add(seats, (c) => ((c.extraComfort ?? 0) + (c.lies ?? 0) * bed) * c.seats) / Math.max(1, add(seats, (c) => c.seats)) + (effect.feel ?? 0), mark = curve(world.ratings.things.find((t) => t.id === 'seat').marks, points);
  return mark + (world.ratings.marks - mark) * (effect.cabins.find((c) => c.id === kind).comfort ?? 0);
}
// The marks one flight got in each cabin: { cabin: { people, marks: { fare, time, ... } } }.
export function marksFor(world, save, f) {
  const plane = save.fleet.find((a) => a.id === f.aircraft); if (!plane || !f.sold) return null;
  const craft = craftOf(world, plane), ends = f.route.split('-'), zone = (iata) => airportOf(world, iata).zone, clock = (ms, iata) => localAt(ms, zone(iata)).minutes, effect = effectOn(world, save, craft, ...ends), usual = marketOf(world, ...ends).fare(airportOf(world, f.from), f.plannedLeavesAt);
  const facts = { time: leavingAppeal(world, clock(f.plannedLeavesAt, f.from)) * landingAppeal(world, clock(f.plannedLandsAt, f.to)), late: f.lateMinutes };
  return Object.fromEntries(Object.entries(seatedOn(craft, f)).filter(([, n]) => n > 0).map(([kind, people]) => {
    const mine = { ...facts, fare: ((f.fare / usual) * cabinPercent(save, f.route, kind)) / 100 }, whole = { seat: comfortMark(world, craft, effect, kind), service: effect.cabins.find((c) => c.id === kind).score };
    return [kind, { people, marks: Object.fromEntries(world.ratings.things.map((t) => [t.id, whole[t.id] ?? curve(t.marks, mine[t.id])])) }];
  }));
}
// The whole rating from the mark for each thing.
export const wholeOf = (world, marks) => add(world.ratings.things, (t) => t.weight * marks[t.id]) / add(world.ratings.things, (t) => t.weight);

export const newRatings = () => ({ weeks: {}, days: [] });
// Adds one landed flight. Weeks hold sums for each route and cabin, and days hold the airline's rating.
export function rate(world, save, mine, f, day) {
  const marks = marksFor(world, save, f); if (!marks) return mine; const { things, daysKept } = world.ratings, week = ((mine.weeks[mondayOf(day)] ??= {})[f.route] ??= {}); let people = 0, sum = 0;
  for (const [kind, x] of Object.entries(marks)) {
    const all = (week[kind] ??= { people: 0, missed: 0, prompt: 0, ...Object.fromEntries(things.map((t) => [t.id, 0])) }); all.people = tidy(all.people + x.people); if (f.lateMinutes < world.flying.lateAfterMinutes) all.prompt = tidy(all.prompt + x.people);
    for (const t of things) all[t.id] = tidy(all[t.id] + x.people * x.marks[t.id]); people += x.people; sum += x.people * wholeOf(world, x.marks);
  }
  const last = mine.days.at(-1); if (last?.day === day) { last.people = tidy(last.people + people); last.sum = tidy(last.sum + sum); } else mine.days = [...mine.days, { day, people: tidy(people), sum: tidy(sum) }].slice(-daysKept);
  return forget(world, mine, day);
}
// People whose flight was cancelled only have an opinion about being on time, and it is the worst there is.
export function missed(world, save, mine, gone, day) {
  const plane = save.fleet.find((a) => a.id === gone.aircraft); if (!plane || !gone.sold) return mine; const week = ((mine.weeks[mondayOf(day)] ??= {})[gone.route] ??= {});
  for (const [kind, n] of Object.entries(seatedOn(craftOf(world, plane), gone))) { const all = (week[kind] ??= { people: 0, missed: 0, prompt: 0, ...Object.fromEntries(world.ratings.things.map((t) => [t.id, 0])) }); all.missed = tidy(all.missed + n); }
  return mine;
}
export function forget(world, mine, day) { const first = mondayOf(day) - (world.ratings.weeksKept - 1) * WEEK.length; for (const monday of Object.keys(mine.weeks)) if (Number(monday) < first) delete mine.weeks[monday]; return mine; }

// The marks for some routes and cabins together, or null when nobody has flown yet: { people, prompt, marks, whole }.
export function ratingOf(world, save, { route, cabin } = {}) {
  const list = Object.values(save.ratings.weeks).flatMap((week) => Object.entries(week)).filter(([id]) => !route || id === route).flatMap(([, by]) => Object.entries(by)).filter(([kind]) => !cabin || kind === cabin).map(([, x]) => x), people = add(list, (x) => x.people), gone = add(list, (x) => x.missed); if (!people) return null;
  const marks = Object.fromEntries(world.ratings.things.map((t) => [t.id, add(list, (x) => x[t.id]) / (people + (t.id === 'late' ? gone : 0))])); return { people, missed: gone, prompt: add(list, (x) => x.prompt) / (people + gone), marks, whole: wholeOf(world, marks) };
}
// Cabins somebody has flown in lately. One with nothing but cancelled flights has no rating.
export const ratedCabins = (world, save) => { const kinds = new Set(Object.values(save.ratings.weeks).flatMap((w) => Object.values(w)).flatMap((by) => Object.entries(by)).filter(([, x]) => x.people).map(([kind]) => kind)); return world.cabin.classes.filter((c) => kinds.has(c.id)); };

// How comfortable a cabin is over a normal week of some routes, as weekByRoute gives them. Null when none of their aircraft has it.
export function comfortOver(world, save, rows, kind) {
  const all = rows.flatMap((r) => r.planes.map((a) => craftOf(world, a)).map((craft) => ({ seats: add(craft.cabins.filter((c) => c.class === kind), (c) => c.seats), craft, ends: r.route.ends }))).filter((x) => x.seats), seats = add(all, (x) => x.seats);
  return seats ? add(all, (x) => x.seats * comfortMark(world, x.craft, effectOn(world, save, x.craft, ...x.ends), kind)) / seats : null;
}
// Every route the airline flies, or has flown lately, with its rating and how many times likelier each thing makes people to choose it in a normal week.
export function routeReasons(world, save, now) {
  const week = new Map(weekByRoute(world, save, now).map((x) => [x.route.id, x])), ids = new Set([...week.keys(), ...Object.values(save.ratings.weeks).flatMap((w) => Object.keys(w))]);
  return [...ids].map((id) => {
    const x = week.get(id), rating = ratingOf(world, save, { route: id }); if (!x) return { id, rating, flights: 0 };
    const ends = id.split('-'), crafts = x.planes.map((a) => craftOf(world, a)), ask = add(x.route.fares, (v) => v) / x.route.fares.length, seat = add(crafts, (c) => effectOn(world, save, c, ...ends).seat) / crafts.length, pay = add(crafts, (c) => effectOn(world, save, c, ...ends).fare) / crafts.length, by = (more) => (ask / Math.max(ask - more, ask * world.demand.leastFeltShare)) ** world.appeal.farePower;
    return { id, rating, flights: x.flights, share: x.week.share, reasons: { fare: x.week.fareEffect, time: x.week.timeEffect, service: by(pay - seat), seat: by(seat) } };
  }).sort((a, b) => (b.rating?.people ?? 0) - (a.rating?.people ?? 0) || (a.id < b.id ? -1 : 1));
}
