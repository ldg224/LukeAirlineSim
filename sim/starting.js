// Help with starting an airline: free codes that suit a name, and airports that make a good home.
import { airlinesIn, whoHasCode } from './airlines.js';
import { airportPeople, marketFor } from './demand.js';
import { airportWeekly } from './costs.js';
import { gatesAt, holderOf } from './gates.js';
import { needsSlot } from './slots.js';
import { typeFacts } from './fleet.js';
import { firstBack } from './living-skies.js';

// Codes made from the letters of a name that no airline has, best first. kind is 'iata' or 'icao'.
export function codesFor(world, name, kind) {
  const rules = world.founding, size = rules[`${kind}Length`], fits = new RegExp(rules[`${kind}Pattern`]), words = String(name).normalize('NFD').toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(Boolean), all = words.join(''), list = [words.map((w) => w[0]).join('').slice(0, size)]; if (!all) return [];
  // The first letter, then later letters in order. A flight code can end in a number too.
  const after = (code, from) => { if (code.length === size) { list.push(code); return; } for (let i = from; i < all.length; i++) after(code + all[i], i + 1); }; after(all[0], 1);
  if (kind === 'iata') for (const letter of new Set(all)) for (let n = 1; String(n).length === 1; n++) list.push(`${letter}${n}`);
  return [...new Set(list)].filter((code) => fits.test(code) && !whoHasCode(world, code));
}

const kept = new WeakMap(), longest = (a) => Math.max(0, ...a.runways.map((r) => r.lengthM));
// The airports of one part of the world ranked by how many routes a new airline could fill with its first aircraft. Every route from them is looked at, so it is worked out once.
// After The Great Reset that is on the first day, when nobody else flies yet and few people do. The last part is everywhere the others leave out.
function homesIn(world, area) {
  if (!kept.has(world.living)) kept.set(world.living, new Map()); const done = kept.get(world.living); if (done.has(area)) return done.get(area); const { on } = world.living;
  const { homes: rules } = world.founding, first = typeFacts(world, world.founding.firstTypes[0]), named = new Set(rules.areas.flatMap((x) => x.countries ?? [])), { countries } = rules.areas.find((x) => x.name === area), isIn = (a) => (countries ? countries.includes(a.country) : !named.has(a.country));
  const busy = world.airports.filter((a) => longest(a) >= first.runwayM).map((a) => ({ a, ...airportPeople(world, a) })).sort((x, y) => y.people - x.people), seats = rules.flightsAWeek * first.seats;
  const list = busy.filter(({ a }) => isIn(a)).slice(0, rules.busiest).map(({ a, people, known, domestic }) => {
    let routes = 0, room = 0;
    for (const { a: b } of busy) {
      if (a === b) continue; const m = marketFor(world, a, b); if (m.km > first.rangeKm || m.km < rules.shortestKm) continue;
      const full = Math.min(1, (on ? m.peopleAWeek * firstBack(world, m.peopleAWeek) : (m.peopleAWeek * rules.flightsAWeek) / (rules.flightsAWeek + m.rivalFlightsAWeek)) / seats); room += full; if (full >= rules.fullShare) routes += 1;
    }
    return { airport: a, people, known, domestic, routes, room, based: airlinesIn(world).filter((x) => x.bases?.[a.iata]).length, slots: needsSlot(world, a.iata, false), gates: gatesAt(world, a.iata).filter((g) => holderOf(world, a.iata, g, on ? { living: {} } : null) === 'offered').length, weekly: airportWeekly(world, a) };
  }).sort((x, y) => y.routes - x.routes || y.room - x.room);
  done.set(area, list); return list;
}
// The best homes in one part of the world.
export const homesFor = (world, area) => homesIn(world, area).slice(0, world.founding.homes.shown);
