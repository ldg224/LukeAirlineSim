// Real players in one world. Each airline is put on a card: who it is, and what it has and flies. Other players' games read the cards, and those airlines take the place of the ones that run themselves, in save.living.airlines.
// Nothing private is on a card: no cash, no bills, no email. A card comes from somebody else's game, so nothing in it is used before readCard has been through it.
// One of a player's airlines is { since, cash: 0, planes, routes, last: 0, poor: 0, stamp, face, weeks, rounds }. Its aircraft have legs (the flights of a week) where the others have trips. face is what lists show, in the shape of data/airlines.json.
import { chance } from './chance.js';
import { stateOf } from './aircraft-market.js';
import { DAY, HOUR, MINUTE, WEEK, localAt, momentOf, offsetAt, weekday } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { enginesOn } from './engines.js';
import { isUsableCabin } from './fitting.js';
import { layoutCalled } from './cabin.js';
import { typeOf } from './fleet.js';
import { flightOn, kindOf, routeCalled } from './living-costs.js';
import { YOU, inShared, yourFlights } from './living-skies.js';
import { playerWeek } from './world.js';
import { isLogo } from './systems/company.js';
import { checkFounding } from './airline.js';
import { carries } from './live.js';
import { openRoutes } from './open-routes.js';
import { isGivenId, refresh } from './shared-market.js';
import { gateKey, isForRent, mostGates } from './gates.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), whole = Number.isInteger, real = Number.isFinite, two = (n) => Math.round(n * 100) / 100;
export const idFor = (player, save) => `${player}-${save.foundedAt}`;
export { inShared };
// How full the player's flights on a route were in the last seven days, in percent, or null before any have landed.
function filledOn(save, id, now) { const flown = save.flights.filter((f) => f.route === id && f.landed && f.seats && f.landsAt > now - WEEK.length * DAY), seats = add(flown, (f) => f.seats); return seats ? Math.round((100 * add(flown, (f) => f.sold)) / seats) : null; }

// ---- Writing a card ----
function kindFor(world, planes, percent) {
  const { order, otherwise } = world.players.kinds, crafts = planes.map((p) => kindOf(world, p).craft), seats = add(crafts, (c) => c.seats), economy = world.cabin.classes.at(-1).id, front = seats ? add(crafts, (c) => add(c.cabins.filter((x) => (x.id ?? x.class) !== economy), (x) => x.seats)) / seats : 0;
  if (!crafts.length) return otherwise;
  return order.find((x) => (x.seats === undefined || crafts.every((c) => c.seats <= x.seats)) && (x.front === undefined || front >= x.front) && (x.percent === undefined || percent <= x.percent))?.kind ?? otherwise;
}
// A week that has just been started or changed begins on a later day. Until then the aircraft flies something else, often empty to where the week begins. Others are told both: since is when the week begins, and before what it flies until then. One without a week, or sent somewhere empty in the middle of one, has only before.
function startOfWeek(world, save, p, now) {
  const since = save.timetables.find((t) => t.aircraft === p.id)?.since ?? Infinity, late = now - DAY, { card } = world.players;
  const before = save.flights.filter((f) => f.aircraft === p.id && (f.leavesAt < since || !carries(f)) && f.landsAt > late && (since > late || !carries(f))).sort((a, b) => a.leavesAt - b.leavesAt).slice(0, card.before).map((f) => ({ n: f.number, from: f.from, to: f.to, leavesAt: Math.round(f.leavesAt), landsAt: Math.round(f.landsAt), ...(!carries(f) && { empty: true }) }));
  return { ...(since > late && since < Infinity && { since }), ...(before.length && { before }) };
}
// Everything others may know about one airline, as it is now.
export function cardOf(world, save, now) {
  const { name, iata, icao, home, colour, logo } = save.airline, { card, fresh } = world.players, day = localAt(now, airportOf(world, home).zone).day, week = playerWeek(world, save, now), flown = yourFlights(world, save, day), bases = {};
  const planes = save.fleet.filter((p) => !p.freighter).map((p) => {
    const { built, checkedAt } = stateOf(world, p, now), used = save.maintenance?.planes[p.id], set = enginesOn(world, save, p) ?? {}, type = typeOf(world, p), came = p.came ?? world.cabin.starts.find((s) => s.aircraft === type).id, legs = (save.timetables.find((t) => t.aircraft === p.id)?.legs ?? []).filter((x) => x.days.length).map(({ n, from, to, at, days }) => ({ n, from, to, at, days }));
    for (const x of legs) for (const iata of [x.from, x.to]) bases[iata] = (bases[iata] ?? 0) + x.days.length;
    return { registration: p.registration, type, built: Math.round(built), checkedAt: Math.round(checkedAt), hours: Math.round((p.hours ?? 0) + (used?.hours ?? 0)), cycles: Math.round((p.cycles ?? 0) + (used?.cycles ?? 0)), engines: { make: set.make ?? p.engines, built: Math.round(set.built ?? built), hours: Math.round(set.hours ?? p.hours ?? 0) }, came, ...(p.cabin ? { cabin: p.cabin } : {}), at: p.at, legs, ...startOfWeek(world, save, p, now) };
  });
  const routes = {}; for (const [n, x] of flown) { const id = [...save.routes].find((r) => routeCalled(world, r.id)?.n === n).id; routes[id] = { fare: Math.round(x.percent), flights: x.flights, seats: x.seats, pull: two(x.pull), filled: filledOn(save, id, now) }; }
  const gave = (save.market?.gave ?? []).slice(-card.gave);
  const gates = (save.gates?.list ?? []).slice(0, card.gates).map(({ at, gate }) => ({ at, gate }));
  const all = add(Object.values(routes), (x) => x.flights), percent = all ? Math.round(add(Object.values(routes), (x) => x.fare * x.flights) / all) : 100, most = Math.max(1, ...Object.values(bases));
  return {
    v: 1, founded: save.foundedAt, name, iata, icao, home, colour, ...(logo ? { logo } : {}), ...(save.company?.about ? { why: save.company.about } : {}), kind: kindFor(world, planes, percent), percent, quality: Math.round(week.liked ?? fresh.quality), onTime: Math.round(week.onTime === null ? fresh.onTime : week.onTime * 100),
    bases: Object.fromEntries(Object.entries(bases).map(([iata, n]) => [iata, two(n / most)])), planes, ...(gave.length ? { gave } : {}), ...(gates.length ? { gates } : {}), routes, awake: Object.fromEntries(Object.keys(routes).filter((id) => save.living.awake[id] !== undefined).map((id) => [id, save.living.awake[id]])),
    weeks: save.living.table.flatMap((t) => t.places.filter((x) => x.airline === YOU).map(({ aircraft, people }) => ({ week: t.week, aircraft, people }))).slice(-card.weeks),
    rounds: (save.ladder?.rounds ?? []).map(({ round, rows }) => { const { people, values } = rows.find((x) => x.airline === YOU); return { season: save.ladder.season, round, people, values }; }),
  };
}

// ---- Reading one ----
// Text from another player, without anything that could be taken for part of a page.
const SWAPS = { "'": '’', '"': '”', '`': '’' };
const plain = (text, most) => String(text).replace(/[<>\p{Cc}\p{Cf}]/gu, '').replace(/['"`]/g, (x) => SWAPS[x]).slice(0, most).trim();
// A copy with every text made plain, and nothing deeper or longer than it may be. Throws if it is.
function cleaned(x, { letters, deep, list }, depth = 0) {
  if (x === null || typeof x === 'boolean' || real(x)) return x; if (typeof x === 'string') return plain(x, letters); if (typeof x !== 'object' || depth > deep) throw new Error('Not a cabin');
  if (Array.isArray(x)) { if (x.length > list) throw new Error('Too long'); return x.map((y) => cleaned(y, { letters, deep, list }, depth + 1)); }
  const all = Object.entries(x); if (all.length > list || all.some(([key]) => !/^[A-Za-z][A-Za-z0-9]*$/.test(key) || key in Object.prototype)) throw new Error('Not a cabin'); return Object.fromEntries(all.map(([key, y]) => [key, cleaned(y, { letters, deep, list }, depth + 1)]));
}
// One card as this game may use it: { id, face, planes, routes, awake, weeks, rounds }, or null if it isn't an airline. What is wrong inside it is left out. Its sent says when each round first went up: "1.2" > moment.
export function readCard(world, id, raw) {
  try {
    const sent = raw.sent && typeof raw.sent === 'object' ? raw.sent : {};
    const { card: most } = world.players, figure = (x, min = 0, max = most.figure) => real(x) && x >= min && x <= max, place = (iata) => typeof iata === 'string' && Boolean(airportOf(world, iata)), group = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x) : []), rows = (x, n) => (Array.isArray(x) ? x.slice(0, n) : []).filter((y) => y && typeof y === 'object');
    const airline = { name: plain(raw.name, world.founding.name.max), iata: raw.iata, icao: raw.icao, home: raw.home, colour: raw.colour }; if (!/^[\w-]+$/.test(id) || Object.keys(checkFounding(airline, world.founding, world.airports)).length || !figure(raw.founded, 1)) return null;
    const known = (id) => typeof id === 'string' && Boolean(routeCalled(world, id)), seen = new Set(), [least, highest] = most.percent;
    // What stays with an aircraft whoever has it, or null when something about it is wrong.
    const aircraftIn = (p) => {
      try {
        const cabin = p.cabin ? cleaned(p.cabin, most) : null, registration = plain(p.registration, most.registration), type = world.aircraftTypes.types.find((t) => t.id === p.type)?.id; if (!type || !registration || !figure(p.built, -most.figure, most.figure) || !figure(p.checkedAt, -most.figure, most.figure) || ![p.hours, p.cycles, p.engines?.hours].every((x) => figure(x)) || !figure(p.engines?.built, -most.figure, most.figure)) return null;
        if (cabin ? cabin.aircraft !== type || !isUsableCabin(world, cabin) : layoutCalled(world.cabin, p.came)?.aircraft !== type) return null;
        return { registration, type, built: p.built, checkedAt: p.checkedAt, hours: p.hours, cycles: p.cycles, engines: { make: plain(p.engines.make, most.letters), built: p.engines.built, hours: p.engines.hours }, came: layoutCalled(world.cabin, p.came) ? p.came : world.cabin.starts.find((s) => s.aircraft === type).id, ...(cabin ? { cabin } : {}) };
      } catch { return null; }
    };
    const planes = rows(raw.planes, most.aircraft).flatMap((p) => {
      try {
        const fit = aircraftIn(p); if (!fit || seen.has(fit.registration)) return []; const { registration } = fit, plane = { ...fit, at: place(p.at) ? p.at : raw.home, base: null, weekly: 0, readyAt: 0, livery: null, trips: [] };
        if (!(kindOf(world, plane).seats > 0)) return [];
        plane.legs = rows(p.legs, most.legs).filter((x) => whole(x.n) && figure(x.n, 1, most.number) && place(x.from) && place(x.to) && known(routeId(x.from, x.to)) && whole(x.at) && figure(x.at, 0, 24 * 60 - 1) && Array.isArray(x.days) && x.days.length <= WEEK.length && x.days.length && x.days.every((d) => WEEK.includes(d))).map(({ n, from, to, at, days }) => ({ n, from, to, at, days: WEEK.filter((d) => days.includes(d)) }));
        if (figure(p.since, 1)) plane.since = p.since;
        const before = rows(p.before, most.before).filter((x) => whole(x.n) && figure(x.n, 1, most.number) && place(x.from) && place(x.to) && x.from !== x.to && figure(x.leavesAt, 1) && figure(x.landsAt, x.leavesAt + 1, x.leavesAt + most.hours * HOUR)).map(({ n, from, to, leavesAt, landsAt, empty }) => ({ n, from, to, leavesAt, landsAt, empty: empty === true })).sort((a, b) => a.leavesAt - b.leavesAt); if (before.length) plane.before = before;
        seen.add(registration); return [plane];
      } catch { return []; }
    });
    // Aircraft it gave back, for the Used Market (sim/shared-market.js). In what it says of their past, 'you' is this airline.
    const gave = rows(raw.gave, most.gave).flatMap((p) => {
      const x = aircraftIn(p); if (!x || !isGivenId(p.id) || !place(p.place) || !figure(p.when, 1)) return [];
      return [{ ...x, engines: { ...x.engines, first: p.engines.first === true }, past: rows(p.past, most.list).filter((y) => /^[\w-]{1,100}$/.test(y.airline) && figure(y.until)).map(({ airline: by, until }) => ({ airline: by === YOU ? id : by, until })), id: p.id, place: p.place, when: p.when }];
    });
    // The gates it rents: ones that are for rent, each once, and no more at an airport than one player can have.
    const gates = []; for (const { at, gate } of rows(raw.gates, most.gates)) if (place(at) && typeof gate === 'string' && isForRent(world, at, gate) && !gates.some((x) => x.at === at && x.gate === gate) && gates.filter((x) => x.at === at).length < mostGates(world, { living: { shared: true } }, at)) gates.push({ at, gate });
    // What it says it flies has to be what its aircraft fly.
    const flown = new Map(); for (const p of planes) for (const x of p.legs) { const id = routeId(x.from, x.to), f = flown.get(id) ?? flown.set(id, { flights: 0, seats: 0 }).get(id); f.flights += x.days.length; f.seats += x.days.length * kindOf(world, p).seats; }
    const said = new Map(group(raw.routes).slice(0, most.routes)), routes = Object.fromEntries([...flown].map(([id, f]) => { const x = said.get(id) ?? {}, fare = figure(x.fare, least, highest) ? x.fare : 100; return [id, { fare, ...f, pull: Math.min(figure(x.pull) ? x.pull : f.flights * world.demand.rivals.usualTimes, f.flights * most.pull), ...(figure(x.filled, 0, 100) ? { filled: x.filled } : {}) }]; }));
    const values = (v) => Object.fromEntries(world.ladder.measures.map(({ id }) => [id, figure(v?.[id], -100, id === 'growth' ? world.ladder.growthMost : world.ladder.outOf[id]) ? v[id] : null]));
    return {
      id, planes, gave, gates, routes, awake: Object.fromEntries(group(raw.awake).filter(([r, x]) => flown.has(r) && whole(x) && figure(x, 0, world.living.people.outOf))),
      weeks: rows(raw.weeks, most.weeks).filter((x) => figure(x.week) && figure(x.aircraft) && figure(x.people)).map(({ week, aircraft, people }) => ({ week, aircraft, people })),
      rounds: rows(raw.rounds, most.rounds).filter((x) => whole(x.season) && whole(x.round) && figure(x.round, 1, world.ladder.weeks) && figure(x.people) && figure(sent[`${x.season}.${x.round}`])).map((x) => ({ season: x.season, round: x.round, people: x.people, values: values(x.values), at: sent[`${x.season}.${x.round}`] })),
      face: { id, player: true, ...airline, kind: world.airlines.kinds[raw.kind] ? raw.kind : world.players.kinds.otherwise, nations: [airportOf(world, raw.home).country], bases: Object.fromEntries(group(raw.bases).filter(([x, n]) => place(x) && figure(n, 0, 1))), types: [...new Set(planes.map((p) => p.type))], cabins: Object.fromEntries([...planes].reverse().map((p) => [p.type, p.cabin ?? p.came])), farePercent: figure(raw.percent, least, highest) ? raw.percent : 100, quality: figure(raw.quality, 0, 100) ? raw.quality : world.players.fresh.quality, onTimePercent: figure(raw.onTime, 0, 100) ? raw.onTime : world.players.fresh.onTime, keen: 0, wants: [], lounges: [], ...(isLogo(world, raw.logo) ? { logo: raw.logo } : {}), ...(raw.why ? { why: plain(raw.why, world.airlineRules.descriptionMost) } : {}) },
    };
  } catch { return null; }
}

// ---- Meeting them ----
// Puts the airlines of the cards in the world, as they are now, and says what changed: the routes they opened and left, who started and who is gone. cards are what readCard gave, stamp is their version, and mine is when the player's own rounds went up.
// me is { id, sent, kin }: what this airline is called on its own card, and the cards of the player's other airlines, which are on the ladder too. They compete by sim/systems/sisters.js, so they are kept apart. taken are the used aircraft others have.
// For act(…, 'living', …): the third thing given is out. stamp says which cards these were.
export function meet(world, save, out, cards, { id: me, sent = {}, kin = [], taken, stamp } = {}) {
  // A new object, because what was worked out from the old one is kept by it.
  const living = save.living = structuredClone(save.living), { day } = living, here = new Map(cards.map((c) => [c.id, c])), yours = new Set(openRoutes(save).map((r) => r.id)), touched = new Set(), first = !living.met, tell = (kind, airline, more = {}) => living.moves.push({ day, airline, kind, ...more });
  const next = { ...living.airlines }, gone = { ...living.past }; living.met = true;
  const flying = (a, id) => a?.routes[id], differs = (a, b) => ['fare', 'flights', 'seats', 'pull'].some((key) => a?.[key] !== b?.[key]);
  for (const id of Object.keys(next)) if (!here.has(id)) { for (const r of Object.keys(next[id].routes)) if (yours.has(r)) touched.add(r); gone[id] = faceOnly(next[id].face); tell('closed', id, { because: { id: 'player', facts: {} } }); delete next[id]; }
  for (const { id, face, planes, routes, awake, weeks, rounds } of cards) {
    const was = next[id]; if (!was && !first) tell('started', id, { because: { id: 'player', facts: {} } });
    for (const r of new Set([...Object.keys(routes), ...Object.keys(was?.routes ?? {})])) {
      const now = flying({ routes }, r), before = flying(was, r); if (differs(now, before) && yours.has(r)) touched.add(r); if (Boolean(now) === Boolean(before) || first) continue;
      tell(now ? 'opened' : 'left', id, { route: r }); if (yours.has(r)) out.tell(now ? 'joined' : 'left', { airline: id, route: r, ...(now ? { flights: Math.round(now.flights / 2) } : {}) });
    }
    for (const [r, share] of Object.entries(awake)) if (share > (living.awake[r] ?? 0)) living.awake[r] = share;
    next[id] = { since: was?.since ?? day, cash: 0, last: 0, poor: 0, planes, routes, face, weeks, rounds }; delete gone[id];
  }
  living.airlines = next; living.past = gone; living.kin = kinOf(kin); living.me = me; living.stamp = stamp; living.faces = facesKey(world, next, gone, living.kin);
  if (save.ladder) save.ladder.sent = { ...save.ladder.sent, ...sent };
  const mineAgain = (x) => ({ ...x, past: x.past.map((y) => (y.airline === me ? { ...y, airline: YOU } : y)) });
  if (save.market) save.market.given = [...cards, ...kin].flatMap((c) => c.gave ?? []).map(mineAgain);
  if (save.gates) {
    const had = new Set(save.gates.list.map((x) => gateKey(x.at, x.gate))), moved = Object.fromEntries(Object.entries(save.gates.moved).filter(([, who]) => who === YOU || who === 'offered'));
    for (const c of [...cards, ...kin].sort((a, b) => (a.id < b.id ? 1 : -1))) for (const x of c.gates ?? []) if (!had.has(gateKey(x.at, x.gate))) moved[gateKey(x.at, x.gate)] = c.id; save.gates.moved = moved;
  }
  refresh(world, save, save.advancedTo, taken); tableAgain(save); if (touched.size) out.resell(...touched); return {};
}
// What is still said of an airline that is gone, so that old news and old ladders can name it.
const faceOnly = ({ lounges, wants, why, cabins, ...face }) => ({ ...face, lounges: [], wants: [], gone: true });
// Changes whenever anything a list shows does, and only then: everything worked out from the airlines is kept until it changes.
const kinOf = (cards) => Object.fromEntries(cards.map(({ id, face, rounds }) => [id, { face: faceOnly(face), rounds }]));
function facesKey(world, airlines, gone, kin) { const text = JSON.stringify([...[airlines, kin].map((all) => Object.values(all).map((x) => x.face)), Object.values(gone)]); return `${text.length}.${chance(text, world.chance)}`; }
// The airline as far as names go once it has met these cards. The world has to know them before meet is asked: worldFor(world, metBy(world, save, cards)).
export function metBy(world, save, cards, { kin = [] } = {}) {
  const airlines = Object.fromEntries([...Object.keys(save.living.airlines).flatMap((id) => cards.filter((c) => c.id === id)), ...cards.filter((c) => !save.living.airlines[c.id])].map((c) => [c.id, { face: c.face }])), past = { ...save.living.past };
  for (const [id, { face }] of Object.entries(save.living.airlines)) if (!airlines[id]) past[id] = faceOnly(face); for (const id of Object.keys(airlines)) delete past[id];
  const mine = kinOf(kin); return { living: { shared: true, airlines, past, kin: mine, faces: facesKey(world, airlines, past, mine) } };
}
export const facesOf = (save) => ({ here: Object.values(save.living.airlines).map((x) => x.face), gone: [...Object.values(save.living.past ?? {}), ...Object.values(save.living.kin ?? {}).map((x) => x.face)] });
// The same for somebody who has no airline yet, so that nobody can start with a name or a code that is taken.
export const facesIn = (world, cards) => { const airlines = Object.fromEntries(cards.map((c) => [c.id, c])); return { here: cards.map((c) => c.face), gone: [], faces: facesKey(world, airlines, {}, {}) }; };
// Others' weeks go into Monday's tables as they come in.
export function tableAgain(save) {
  const { living } = save; living.table = living.table.map((t) => ({ ...t, places: [...t.places.filter((x) => x.airline === YOU), ...Object.entries(living.airlines).flatMap(([airline, x]) => x.weeks.filter((w) => w.week === t.week).map(({ aircraft, people }) => ({ airline, aircraft, people })))].sort((a, b) => b.aircraft - a.aircraft || b.people - a.people || (a.airline < b.airline ? -1 : 1)) }));
}

// ---- Their flights ----
// Whether a flight of its week is really flown on a day: a week that begins later has none before then. Flights from anywhere else have no since, and always are.
export function isFlown(world, flight, day) { const since = flight.since ?? flight.plane?.since; return !since || momentOf(day, flight.leaves, airportOf(world, flight.from).zone) >= since; }
// What players' aircraft fly before their weeks begin, at one moment: the flights in the air that no timetable has.
export const earlyAt = (world, save, now) => (inShared(save) ? Object.entries(save.living.airlines).flatMap(([airline, a]) => a.planes.flatMap((p) => (p.before ?? []).filter((x) => x.leavesAt <= now && x.landsAt > now).map((x) => ({ id: `${a.face.iata}${x.n}-${x.leavesAt}`, airline, number: `${a.face.iata}${x.n}`, from: x.from, to: x.to, leavesAt: x.leavesAt, landsAt: x.landsAt, lateMinutes: 0, type: p.type, seats: x.empty ? 0 : kindOf(world, p).seats, registration: p.registration })))) : []);
// The flights an aircraft makes on one day, in order: times are minutes on the clocks of the two places, counted from midnight where each flight starts.
export function legsOf(world, id, code, plane, day) {
  const noon = day * DAY + DAY / 2, kind = kindOf(world, plane), step = world.flying.stepMinutes, offset = (iata) => offsetAt(noon, airportOf(world, iata).zone) / MINUTE;
  return plane.legs.filter((x) => x.days.includes(weekday(day))).map((x) => { const route = routeId(x.from, x.to), minutes = Math.round((flightOn(world, kind, routeCalled(world, route)).hours * 60) / step) * step; return { airline: id, plane, route, from: x.from, to: x.to, leaves: x.at, lands: x.at + minutes + offset(x.to) - offset(x.from), minutes, number: `${code}${x.n}`, days: x.days }; })
    .sort((a, b) => a.leaves - offset(a.from) - b.leaves + offset(b.from));
}
