// Busy and quiet times of the year: how many more or fewer people want a route on one date than on an average day.
import { airportOf, routeId } from './demand.js';
import { workShare } from './service.js';
import { DAY } from './clock.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), read = (day) => new Date(day * DAY), dayOf = (text) => Date.parse(text) / DAY;
const kept = new WeakMap(), remember = (owner, key, make) => { if (!kept.has(owner)) kept.set(owner, new Map()); const known = kept.get(owner); if (!known.has(key)) known.set(key, make()); return known.get(key); };

// Does this holiday cover a day at an airport? One that comes every year is given as a month and a day, and may run past New Year.
function covers(rules, h, airport, day) {
  if (!(h.countries?.includes(airport.country) || h.places?.some((p) => rules.places[p].includes(airport.zone)))) return false;
  if (!h.every) return day >= dayOf(h.from) && day <= dayOf(h.until);
  const [from, until] = h.every, at = read(day).toISOString().slice('yyyy-'.length, 'yyyy-mm-dd'.length); return from <= until ? at >= from && at <= until : at >= from || at <= until;
}
// The holidays at either end of a route on one day, the one that moves the most people first.
export function holidaysOn(world, a, b, day) {
  const { seasons: rules } = world, ends = [a, b].map((x) => airportOf(world, x)), found = rules.holidays.map((h) => ({ name: h.name, kind: h.kind, ends: ends.filter((e) => covers(rules, h, e, day)).map((e) => e.iata) })).filter((h) => h.ends.length);
  return found.sort((x, y) => rules.kinds[y.kind].rest - rules.kinds[x.kind].rest);
}

// One whole year of a route, day by day.
function yearOf(world, a, b, year) {
  const { seasons: rules } = world, work = workShare(world, a, b), ends = [a, b].map((x) => airportOf(world, x)), climates = ends.flatMap((e) => rules.climates.find((c) => (c.airports ? c.airports.includes(e.iata) : e.lat >= c.fromLat && e.lat <= c.toLat)) ?? []), share = rules.monthsWorkShare;
  const first = Date.UTC(year, 0, 1) / DAY, days = Array.from({ length: Date.UTC(year + 1, 0, 1) / DAY - first }, (_, i) => {
    const day = first + i, holidays = holidaysOn(world, a, b, day), times = (kind) => add(ends, (e) => { const h = holidays.find((x) => x.ends.includes(e.iata)); return h ? rules.kinds[h.kind][kind] : 1; }) / ends.length;
    return { month: read(day).getUTCMonth(), work: times('work'), rest: times('rest') };
  });
  // Holidays move people within a month, and the month keeps the total it had.
  const list = rules.months.map((all, m) => {
    const mine = days.filter((d) => d.month === m), mean = (kind) => add(mine, (d) => d[kind]) / mine.length, climate = climates.length ? add(climates, (c) => c.months[m]) / climates.length : 1;
    const forWork = (work * rules.work[m]) / mean('work'), forRest = ((1 - work) * ((all - share * rules.work[m]) / (1 - share)) * climate) / mean('rest'); return mine.map((d) => forWork * d.work + forRest * d.rest);
  }).flat(), average = add(list, (x) => x) / list.length;
  return { first, list: list.map((x) => x / average) };
}
// 1 is an average day, and 1.2 is a day when 20% more people want to fly.
export function seasonOn(world, a, b, day) {
  const year = read(day).getUTCFullYear(), { first, list } = remember(world, `${routeId(a, b)} ${year}`, () => yearOf(world, a, b, year)); return list[day - first];
}
