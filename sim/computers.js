// The computer airlines among real players (data/computer-airlines.json). One job online runs them for everybody, by the rules in sim/living.js, and puts each on a card like a player's, so every game sees the same ones.
// What goes from run to run is { save, homes }: an airline with no aircraft that watches them, with all they have in save.living, and where each was based. The same start, cards and moment always give the same result.
import { bringForward, foundAirline } from './airline.js';
import { DAY, mondayOf } from './clock.js';
import { airportOf } from './demand.js';
import { worldFor } from './faces.js';
import { act, advance } from './live.js';
import { arrive, close, isNamed, own } from './living.js';
import { routeCalled, routesOf } from './living-costs.js';
import { aboutAirline, luck, pullOf, skiesOf } from './living-skies.js';
import { flightsNow } from './living-views.js';
import { freshLetters } from './market.js';
import { idFor, meet, metBy } from './players.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), two = (n) => Math.round(n * 100) / 100;
export const isComputer = (card) => card.face.computer === true;

// ---- Their world ----
// The computer airlines as they are now, with the homes they have here once there are routes to fly from them (data/living-routes.json).
function facesOf(world) {
  const plain = { ...world, players: { ...world.players, on: false } }, all = { ...plain, airlines: { ...world.airlines, airlines: world.airlines.everyone ?? world.airlines.airlines } }, { airlines } = worldFor(all, null), there = (iata) => routesOf(world).from.has(iata);
  return { plain, airlines, faces: world.computerAirlines.airlines.map(({ id, home, nations, bases, why }) => { const face = airlines.airlines.find((x) => x.id === id), known = home && there(home) && bases.filter(there); return known ? { ...face, home, nations, why, bases: Object.fromEntries(known.map((iata, i) => [iata, 1 - i / known.length])) } : face; }) };
}
// The world they run in: theirs alone, with the real players' airlines beside them as guests.
function theirWorld(world, guests) { const { plain, airlines, faces } = facesOf(world); return { ...plain, airlines: { ...airlines, airlines: faces, guests: Object.values(guests).map((x) => x.face) } }; }
const watcherIn = (world, now) => bringForward(foundAirline(world.computerAirlines.watcher, now, world), world);
// The real players' airlines as any player's game has them after reading the cards: flights that are flown for another are that one's, and what an aircraft can't reach is left out.
function meetPlayers(world, cards, now) {
  const me = watcherIn(worldFor(world, null), now), there = worldFor(world, metBy(world, me, cards)), done = act(me, now, there, 'living', (_, copy, out) => meet(there, copy, out, cards)); if (done.problem) throw new Error('the players could not be met');
  return done.save.living;
}

// ---- How big they are ----
// The most aircraft each may have: { id: aircraft }. It follows the middle one of the real airlines that fly, so neither one huge airline nor many that were given up changes it much.
export function sizesFor(world, guests, seed) {
  const { enough, usual, times, spread, least } = world.computerAirlines.size, flying = Object.values(guests).filter((x) => x.planes.some((p) => p.legs.length)).map((x) => x.planes.length);
  const all = [...flying, ...Array(Math.max(0, enough - flying.length)).fill(usual)].sort((a, b) => a - b), half = Math.floor(all.length / 2), middle = all.length % 2 ? all[half] : (all[half - 1] + all[half]) / 2;
  return Object.fromEntries(world.computerAirlines.airlines.map(({ id }) => [id, Math.max(least, Math.round(middle * times * (1 + spread * (luck(world, { seed }, `${id}:size`) - 1 / 2))))]));
}

// ---- One run ----
// Flies them from where they were up to now, among these cards (what readCard gave), and gives { state, cards }. state is null the first time. Each card is { account, id, card }, with card null for one that isn't flying just now.
export function runComputers(world, state, cards, now) {
  const met = meetPlayers(world, cards.filter((c) => !isComputer(c)), now), guests = met.airlines, w = theirWorld(world, guests), homes = Object.fromEntries(w.airlines.airlines.map((x) => [x.id, x.home])), before = state ? bringForward(state.save, w) : watcherIn({ ...w, airlines: { ...w.airlines, airlines: [] } }, now);
  const save = { ...before, market: structuredClone(before.market), living: { ...before.living, guests, most: sizesFor(world, guests, before.seed) } }; const living = own(save), { day } = living;
  // People a player's flights brought back to flying are back for these too.
  for (const [route, share] of Object.entries(met.awake)) living.awake[route] = Math.max(share, living.awake[route] ?? 0);
  // One whose home has moved starts again there, and one whose name or code a player has now stays away until it is free.
  const fresh = Object.keys(homes).filter((id) => !state || (state.homes[id] !== homes[id])); for (const id of fresh) { delete living.airlines[id]; living.gone = living.gone.filter((x) => x.id !== id); save.market.makers = save.market.makers.filter((m) => m.airline !== id); }
  for (const id of Object.keys(living.airlines)) if (isNamed(w, id)) { close(w, save, id, day, { id: 'closed', facts: {} }); living.gone = living.gone.filter((x) => x.id !== id); }
  for (const id of fresh) if (!isNamed(w, id)) arrive(w, save, id, day);
  // No two aircraft have the same registration: a player's keeps it.
  const taken = new Set(Object.values(guests).flatMap((x) => [...x.planes, ...(x.freight ?? [])]).map((p) => p.registration)); for (const [id, a] of Object.entries(living.airlines)) for (const p of a.planes) if (taken.has(p.registration)) p.registration = freshLetters(w, save, homes[id], `${id}:${p.registration}`);
  // Looked at again from here, because what was worked out is kept by the object.
  const flown = advance({ ...save, living: { ...living } }, now, w), sent = w.airlines.airlines.map(({ id }) => { const { account } = world.computerAirlines.airlines.find((x) => x.id === id), card = flown.living.airlines[id] ? cardFor(w, flown, id) : null; return { account, id: card && idFor(account, { foundedAt: card.founded }), card }; });
  const { guests: _, most: __, ...rest } = flown.living; return { state: { save: { ...flown, living: rest }, homes }, cards: sent };
}

// ---- Their cards ----
// One of them as a player's card (cardOf in sim/players.js), with nothing on it that only players have.
function cardFor(world, save, id) {
  const { living } = save, mine = living.airlines[id], face = world.airlines.airlines.find((x) => x.id === id), { style } = aboutAirline(world, id), monday = mondayOf(living.day), legs = new Map(), bases = {}, routes = {}, round = 24 * 60, skies = skiesOf(world, save);
  for (const [route, { fare, filled }] of Object.entries(mine.routes)) {
    const flights = flightsNow(world, save, route, monday).filter((x) => x.airline === id), r = routeCalled(world, route), row = skies.on.get(r.n)?.get(id); if (!row) continue;
    for (const x of flights) { legs.set(x.registration, [...(legs.get(x.registration) ?? []), { n: Number(x.number.slice(face.iata.length)), from: x.from, to: x.to, at: ((Math.round(x.leaves) % round) + round) % round, days: [...x.days], mins: Math.round(x.minutes) }]); bases[x.from] = (bases[x.from] ?? 0) + x.days.length; }
    const usual = r.market.fare(airportOf(world, r.ends[0]), living.day * DAY), kinds = [...row.kinds.values()]; routes[route] = { fare: Math.round(fare), flights: row.flights, seats: add(kinds, (k) => k.flights * k.kind.seats), pull: two(add(kinds, (k) => k.flights * pullOf(world, k.kind, r, style, (usual * fare) / 100, usual))), ...(filled !== undefined && { filled: Math.round(filled) }) };
  }
  const start = (type) => world.cabin.starts.find((s) => s.aircraft === type).id, all = Object.values(routes), flights = add(all, (x) => x.flights), seats = add(all, (x) => x.seats), most = Math.max(1, ...Object.values(bases)), weeks = living.table.flatMap((t) => t.places.filter((x) => x.airline === id).map(({ aircraft, people }) => ({ week: t.week, aircraft, people: Math.round(people) }))), told = all.filter((x) => x.filled !== undefined);
  return {
    v: 1, founded: mine.since * DAY, name: face.name, iata: face.iata, icao: face.icao, home: face.home, colour: face.colour, why: face.why, kind: face.kind, percent: flights ? Math.round(add(all, (x) => x.fare * x.flights) / flights) : 100, quality: face.quality, onTime: face.onTimePercent, bases: Object.fromEntries(Object.entries(bases).map(([iata, n]) => [iata, two(n / most)])),
    planes: mine.planes.map((p) => ({ registration: p.registration, type: p.type, built: Math.round(p.built), checkedAt: Math.round(p.checkedAt), hours: Math.round(p.hours), cycles: Math.round(p.cycles), engines: { make: p.engines.make, built: Math.round(p.engines.built), hours: Math.round(p.engines.hours) }, came: p.came ?? start(p.type), ...(p.cabin && { cabin: p.cabin }), at: p.base ?? face.home, held: 'lease', legs: legs.get(p.registration) ?? [] })),
    routes, awake: Object.fromEntries(Object.keys(routes).filter((route) => living.awake[route] !== undefined).map((route) => [route, living.awake[route]])), turns: [], weeks, rounds: [],
    week: { aircraft: mine.planes.length, routes: all.length, flights, seats, passengers: weeks.at(-1)?.people ?? null, filled: told.length ? add(told, (x) => x.filled * x.seats) / add(told, (x) => x.seats) / 100 : null, liked: face.quality, onTime: face.onTimePercent / 100 },
  };
}
