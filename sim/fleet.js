import { find, layoutCalled } from './cabin.js';
import { cabinFacts, cabinKey, isUsableCabin } from './fitting.js';
import { isUsableEquipment, withEquipment } from './equipment.js';
import { rangeOf, typeRange } from './range.js';

// The first four aircraft the game had can't be leased any more, but an older airline may still have one: plane.offer says which.

export function checkLetters(letters, prefix, rules, fleet) {
  if (!new RegExp(rules.pattern).test(letters)) return `Use ${rules.letters} letters or numbers.`;
  return fleet.some((a) => a.registration === prefix + letters) ? 'You already have an aircraft with that registration.' : '';
}

// The airline's radio code if it is free, then the next letters along. Every last letter comes first, and a big airline that uses those up moves on the letter before it. Numbers are only used after a start that has one.
export function suggestLetters(start, prefix, rules, fleet) {
  const all = [...start].every((x) => rules.alphabet.includes(x)) ? rules.alphabet : rules.typed, size = all.length, stem = start.slice(0, -1), from = all.indexOf(start.slice(-1)), stems = size ** stem.length, place = [...stem].reduce((sum, x) => sum * size + all.indexOf(x), 0);
  for (let n = 0; n < stems; n++) {
    const next = Array.from(stem, (_, i) => all[Math.floor(((place + n) % stems) / size ** (stem.length - 1 - i)) % size]).join('');
    for (let i = 0; i < size; i++) { const letters = next + all[(from + i) % size]; if (!checkLetters(letters, prefix, rules, fleet)) return letters; }
  }
  return '';
}
// Aircraft past the 26th were once registered with no letters at all, such as VH-. Gives them, and any on order, letters of their own.
export function giveLetters(save, rules) {
  const bare = new Set(Object.values(rules.prefixes)), waiting = save.orders?.waiting ?? [], taken = [...save.fleet, ...waiting]; if (!taken.some((a) => bare.has(a.registration))) return save;
  const mend = (list) => list.map((a) => { if (!bare.has(a.registration)) return a; const now = { ...a, registration: a.registration + suggestLetters(save.airline.icao, a.registration, rules, taken) }; taken.push(now); return now; });
  return { ...save, fleet: mend(save.fleet), ...(save.orders?.waiting ? { orders: { ...save.orders, waiting: mend(waiting) } } : {}) };
}

// What every aircraft of one type is like: the published facts, and what airports charge it by. Worked out once for each type.
const known = new WeakMap();
export function typeFacts(world, id) {
  if (!known.has(world)) known.set(world, new Map());
  const all = known.get(world); if (all.has(id)) return all.get(id);
  const t = find(world.aircraftTypes.types, id), { name: _, many, ...body } = world.orders.bodies[t.body], [, fireCategory] = world.orders.fireCategories.filter(([from]) => t.lengthM >= from).at(-1) ?? world.orders.fireCategories[0];
  const facts = { type: id, name: t.name, body: t.body, engines: t.engines, seats: t.typicalSeats, rangeKm: typeRange(world, t), cruiseKmh: t.cruiseKmh, runwayM: t.runwayM, fuelKgPerKm: t.fuelKgPerKm, maxTakeOffTonnes: t.maxTakeOffKg / 1000, fireCategory, aisles: t.aisles, ...body };
  all.set(id, facts); return facts;
}
// What an airline with no aircraft yet can try routes, meals and the map with: kinds that are nearly always on the market, as they come.
export const firstPlanes = (world) => world.founding.firstTypes.map((type) => ({ type, came: world.cabin.starts.find((s) => s.aircraft === type).id }));
// The facts of one aircraft in the airline: its listing if it was one of the first four, and otherwise its type with its own age and place.
export const listingOf = (world, plane) => world.leases.offers.find((o) => o.id === plane.offer) ?? { ...typeFacts(world, plane.type), id: plane.id, engines: plane.engines, hours: plane.hours, cycles: plane.cycles, built: new Date(plane.built).getUTCFullYear(), weekly: plane.weekly, at: plane.at };
// The cabin a leased aircraft came with. It belongs to the company it is leased from.
export const cameOf = (world, plane) => (plane.came ? layoutCalled(world.cabin, plane.came) : null);

// The facts of a type, with the range the cabin in this one gives it.
export function factsWith(world, x) { const facts = typeFacts(world, x.type), cabin = x.cabin ?? cameOf(world, x); return cabin && !x.freighter ? { ...facts, rangeKm: rangeOf(world, { ...facts, seats: cabinFacts(world, cabin).seats }) } : facts; }

// Everything known about one aircraft: the listing it came from, what it costs to run, the cabin fitted to it and which one it is.
export function craftOf(world, plane) {
  const cabin = plane.cabin ?? cameOf(world, plane);
  const { makes } = world.maintenance.engines, facts = listingOf(world, plane), base = plane.engines && makes[world.aircraftMarket.types.find((t) => t.id === typeOf(world, plane)).engines[0]], now = makes[plane.engines], times = (key) => (plane.engines ? (now?.[key] ?? 1) / (base?.[key] ?? 1) : 1);
  const craft = { ...world.aircraftRunning.aircraft.find((a) => a.id === plane.offer), ...facts, ...(plane.engines ? { engines: plane.engines } : {}), fuelKgPerKm: (world.aircraftRunning.aircraft.find((a) => a.id === plane.offer)?.fuelKgPerKm ?? facts.fuelKgPerKm) * times('fuel'), engineUpkeep: times('upkeep'), ...(cabin && !plane.freighter ? cabinFacts(world, cabin) : {}), plane: plane.id, registration: plane.registration };
  // A freighter has no seats, whatever cabin it had. Its upkeep still goes by how many its type usually has.
  if (plane.freighter) Object.assign(craft, { freight: true, name: `${craft.name} Freighter`, m3: world.freighters.types[typeOf(world, plane)].m3, seats: 0, cabins: [], typicalSeats: world.aircraftTypes.types.find((t) => t.id === typeOf(world, plane)).typicalSeats });
  // How many people it is built for changes how much fuel it can lift.
  craft.rangeKm = rangeOf(world, { ...craft, type: typeOf(world, plane) }); return withEquipment(world, craft, typeOf(world, plane), plane);
}
// Two aircraft with the same key are flown, filled and turned round in the same way, so what is worked out for one is kept for the other. Put in anything craftOf reads.
export const craftKey = (plane) => [plane.id, plane.offer ?? plane.type, plane.engines, plane.came, plane.cabin ? cabinKey(plane.cabin) : '', plane.winglets, plane.tanks || '', plane.freighter ? 'freight' : ''].join();
export const typeOf = (world, plane) => plane.type ?? world.leases.offers.find((o) => o.id === plane.offer)?.type;
// Is this an aircraft the game saved? One of the first four has a listing, and any other has its own type, age and engines.
export function isUsableAircraft(world, a) {
  const { airports, leases, aircraftTypes, cabin } = world, real = (...list) => list.every(Number.isFinite), type = typeOf(world, a), or = (x, test) => x === undefined || test(x);
  const own = a.offer ? leases.offers.some((o) => o.id === a.offer) : aircraftTypes.types.some((t) => t.id === a.type) && real(a.built, a.hours, a.cycles, a.checkedAt) && typeof a.engines === 'string' && (a.cabin != null || layoutCalled(cabin, a.came)?.aircraft === a.type || a.freighter) && Boolean(a.lease || a.bought);
  return own && Number.isInteger(a.id) && typeof a.registration === 'string' && a.registration.trim() !== '' && airports.some((x) => x.iata === a.at) && real(a.leasedAt, a.deposit, a.weekly) && or(a.readyAt, real) && or(a.lease, (l) => real(l.until)) && or(a.bought, (b) => real(b.price)) && or(a.freighter, (f) => real(f.at, f.price) && Boolean(world.freighters.types[type])) && or(a.number, (n) => typeof n === 'string') && or(a.log, Array.isArray) && isUsableEquipment(world, type, a)
    && (a.cabin == null || (a.cabin.aircraft === type && isUsableCabin(world, a.cabin)));
}
// An aircraft from the Used Market keeps the paint it came in: wears is whose it is, and wearsDesign which of the player's own. Once it is painted, it looks like the rest of the fleet.
export const inOldPaint = (plane) => plane.wears !== undefined;
export function paint(plane) { delete plane.wears; delete plane.wearsDesign; }
