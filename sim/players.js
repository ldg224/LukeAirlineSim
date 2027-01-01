// Real players in one world. Each airline is put on a card: who it is, and what it has and flies. Other players' games read the cards, and those airlines take the place of the ones that run themselves, in save.living.airlines.
// Nothing private is on a card: no cash, no bills, no email. A card comes from somebody else's game, so nothing in it is used before readCard has been through it.
// One of a player's airlines is { since, cash: 0, planes, routes, last: 0, poor: 0, stamp, face, weeks, rounds }. Its aircraft have legs (the flights of a week) where the others have trips. face is what lists show, in the shape of data/airlines.json.
import { chance } from './chance.js';
import { stateOf } from './aircraft-market.js';
import { DAY, HOUR, MINUTE, WEEK, localAt, mondayOf, momentOf, offsetAt, weekday } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { enginesOn } from './engines.js';
import { isUsableCabin } from './fitting.js';
import { layoutCalled } from './cabin.js';
import { craftOf, typeOf } from './fleet.js';
import { cabinPercent } from './seating.js';
import { flightOn, kindOf, routeCalled } from './living-costs.js';
import { YOU, hiredWeek, inShared, yourFlights } from './living-skies.js';
import { hiredLook, numberHired, contractsOf, covers, isMade, keyOf, laterWeeks, legsFrom, normalWeek, weeksOf } from './contract-flights.js';
import { playerWeek } from './world.js';
import { isLogo } from './systems/company.js';
import { alliedOn, isColour, isDrawing, isPainting, wearsToTell } from './systems/brand.js';
import { brandsToTell } from './regional-brands.js';
import { loungeFacts, tiersOf } from './lounges.js';
import { checkFounding, startOf } from './airline.js';
import { carries, marketOf, planFor } from './live.js';
import { farthestOf, hasStopped } from './range.js';
import { freighterOf } from './freighters.js';
import { flightsOn, refMonday } from './timetable.js';
import { resultsToSend } from './ladder.js';
import { openRoutes } from './open-routes.js';
import { sharedLook } from './codeshares.js';
import { codesToTell } from './codeshare-numbers.js';
import { isGivenId, refresh } from './shared-market.js';
import { gateKey, gatesAt, isForRent, mostGates, turnsFor } from './gates.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), whole = Number.isInteger, real = Number.isFinite, two = (n) => Math.round(n * 100) / 100;
export const idFor = (player, save) => `${player}-${startOf(save)}`;
export { inShared };
// How full the player's flights on a route were in the last seven days, in percent, or null before any have landed.
function filledOn(save, id, now) { const flown = save.flights.filter((f) => f.route === id && f.landed && f.seats && f.landsAt > now - WEEK.length * DAY), seats = add(flown, (f) => f.seats); return seats ? Math.round((100 * add(flown, (f) => f.sold)) / seats) : null; }

// The same cabin by cabin, for the seats a codeshare partner may sell: { fare, filled } for each cabin the route's aircraft have, with fare the airline's own percent for it (the last cabin's is the route's). filled is null before any have landed with it.
function cabinsTold(world, save, id, now) {
  const flown = save.flights.filter((f) => f.route === id && f.landed && f.seats && f.landsAt > now - WEEK.length * DAY), last = world.cabin.classes.at(-1).id, sums = new Map();
  const planes = new Set([...save.timetables, ...save.queued].filter((t) => t.legs.some((x) => routeId(x.from, x.to) === id)).map((t) => t.aircraft));
  for (const p of save.fleet.filter((x) => planes.has(x.id) && !x.freighter)) for (const c of craftOf(world, p).cabins) sums.set(c.class, { sold: 0, seats: 0 });
  for (const f of flown) { const plane = save.fleet.find((p) => p.id === f.aircraft); if (!plane) continue; for (const c of craftOf(world, plane).cabins) { const x = sums.get(c.class); if (!x) continue; x.seats += c.seats; x.sold += f.by ? f.by[c.class] ?? 0 : f.sold; } }
  return Object.fromEntries([...sums].map(([kind, x]) => [kind, { fare: kind === last ? 100 : cabinPercent(save, id, kind), filled: x.seats ? Math.min(100, Math.round((100 * x.sold) / x.seats)) : null }]));
}

// Only cabins the game has, with figures that make sense. A card from before v1.20.0 says nothing of them.
const readCabins = (world, raw) => Object.fromEntries(world.cabin.classes.flatMap(({ id }) => { const x = raw[id], { lowestPercent: least, highestPercent: most } = world.cabinFares; return x && Number.isFinite(x.fare) && x.fare >= least && x.fare <= most ? [[id, { fare: x.fare, ...(Number.isFinite(x.filled) && x.filled >= 0 && x.filled <= 100 && { filled: x.filled }) }]] : []; }));

// ---- Writing a card ----
function kindFor(world, planes, percent) {
  const { order, otherwise } = world.players.kinds, crafts = planes.map((p) => kindOf(world, p).craft), seats = add(crafts, (c) => c.seats), economy = world.cabin.classes.at(-1).id, front = seats ? add(crafts, (c) => add(c.cabins.filter((x) => (x.id ?? x.class) !== economy), (x) => x.seats)) / seats : 0;
  if (!crafts.length) return otherwise;
  return order.find((x) => (x.seats === undefined || crafts.every((c) => c.seats <= x.seats)) && (x.front === undefined || front >= x.front) && (x.percent === undefined || percent <= x.percent))?.kind ?? otherwise;
}
// The legs of a week as others are told them: at is when it really leaves by the clock there, mins how long it takes, with any time to spare in it, and seats how many it sells: fewer than there are where it would be too heavy.
function weekOf(world, save, p, now, hired) {
  const legs = (save.timetables.find((t) => t.aircraft === p.id)?.legs ?? []).filter((x) => x.days.length); if (!legs.length) return [];
  const sold = new Map(save.flights.filter((f) => f.aircraft === p.id && f.seats).map((f) => [f.number, f.seats])), monday = refMonday(now), flights = flightsOn(planFor(world, p, save), legs, monday, monday + WEEK.length - 1);
  return legs.map(({ n, from, to, at, days }) => { const f = flights.find((x) => x.n === n); return { n, from, to, at: f ? localAt(f.leavesAt, f.zones[0]).minutes : at, days, ...(f && { mins: Math.round((f.landsAt - f.leavesAt) / MINUTE) }), ...(sold.has(n) && { seats: sold.get(n) }), ...forOther(hired, p, n, days) }; });
}
// Which days a leg is flown for another airline, and under which contract.
function forOther(hired, p, n, days) { const mine = days.filter((d) => hired.has(keyOf(p.id, n, d))); return mine.length ? { hired: { ref: hired.get(keyOf(p.id, n, mine[0])).ref, days: mine } } : {}; }
// What an aircraft flies for others once a week that waits for its date begins, there or on another aircraft: [{ day, part, legs }], each only when it differs from what went before (legsFrom in sim/contract-flights.js).
function nextFor(world, save, p, legs, later) {
  if (!later.length) return []; const plan = planFor(world, p, save), inOrder = (list) => list.sort((a, b) => a.n - b.n || a.at - b.at), only = inOrder(legs.filter((x) => x.hired).map(({ n, from, to, at, mins, hired }) => ({ n, from, to, at, days: hired.days, mins, hired }))), out = []; let last = JSON.stringify(only);
  for (const { day, part, flights } of later) {
    const flown = new Map(), found = new Map(); for (const f of flights) { if (f.aircraft !== p.id) continue; let { at, mins } = f; if (f.legs) { if (!flown.has(f.legs)) flown.set(f.legs, flightsOn(plan, f.legs, day, day + WEEK.length - 1)); const x = flown.get(f.legs).find((y) => y.n === f.n); if (!x) continue; at = localAt(x.leavesAt, x.zones[0]).minutes; mins = Math.round((x.landsAt - x.leavesAt) / MINUTE); } const key = [f.n, f.from, f.to, f.ref, at].join(' '); (found.get(key) ?? found.set(key, { n: f.n, from: f.from, to: f.to, at, mins, ref: f.ref, on: new Set() }).get(key)).on.add(WEEK[f.i]); }
    const now = inOrder([...found.values()].map(({ n, from, to, at, mins, ref, on }) => { const days = WEEK.filter((d) => on.has(d)); return { n, from, to, at, days, mins, hired: { ref, days } }; })), text = JSON.stringify(now);
    if (text === last) { if (!part && out.length) delete out.at(-1).part; continue; } last = text; out.push({ day, ...(part && { part }), legs: now });
  }
  return out.slice(0, world.players.card.changes);
}
// The days one of those flights doesn't go, among the ones that are on sale: it was called off, or its aircraft is in the hangar.
function notGoing(world, save, next, now) {
  if (!next.length) return []; const until = save.onSaleUntil ?? now, there = new Set(save.flights.filter((f) => f.contract).map((f) => `${f.contract} ${f.number} ${f.day}`)), all = new Map(contractsOf(world, save).map((c) => [c.ref, c])), out = [];
  next.forEach(({ day: from, legs }, i) => { for (let day = Math.max(from, save.living.day - 1); day < (next[i + 1]?.day ?? Infinity) && day * DAY < until + DAY; day++) for (const { n, from: place, at, hired } of legs) if (hired.days.includes(weekday(day)) && covers(all.get(hired.ref), day) && momentOf(day, at, airportOf(world, place).zone) < until && !there.has(`${hired.ref} ${n} ${day}`)) out.push({ n, day }); }); return out;
}
// What an aircraft really does, where that isn't what its week says: from a day ago until the last flight on sale. Whatever the reason, others only need the difference.
// since is when a week that has just started begins. off are flights of the week that it doesn't fly, called when they were cancelled. extra are flights, cancelled ones too, that others wouldn't expect, or not at that time: due is when it should have been, empty when nobody is on board.
function differences(world, save, p, legs, now, next) {
  const { card } = world.players, from = now - DAY, until = Math.max(now, save.onSaleUntil ?? now), begins = save.timetables.find((t) => t.aircraft === p.id)?.since, since = begins > from ? begins : undefined, first = Math.floor(from / DAY) - 1, last = Math.floor(until / DAY) + 1, off = [], extra = [];
  const expected = new Map(); if (legs.length) for (let day = first; day <= last; day++) for (const x of planned(world, { legs, since }, day)) if (x.landsAt > from && x.leavesAt < until) expected.set(`${x.n} ${day}`, x);
  for (const f of save.flights) {
    if (f.aircraft !== p.id || f.landsAt <= from) continue; const day = localAt(f.plannedLeavesAt, airportOf(world, f.from).zone).day, key = `${f.number} ${day}`, x = expected.get(key); expected.delete(key);
    if (x && x.from === f.from && x.to === f.to && carries(f) && Math.abs(x.leavesAt - f.leavesAt) < MINUTE && Math.abs(x.landsAt - f.landsAt) < MINUTE && (f.contract || (x.seats ?? f.seats) === f.seats)) continue; const due = [f.plannedLeavesAt, f.plannedLandsAt].map(Math.round), is = [f.leavesAt, f.landsAt].map(Math.round);
    extra.push({ n: f.number, from: f.from, to: f.to, leavesAt: is[0], landsAt: is[1], ...(is.some((x, i) => x !== due[i]) && { due }), ...(!carries(f) ? { empty: true } : f.contract ? {} : { seats: f.seats }) });
  }
  // A cancelled flight that is still in the week is only marked. One from a week that has changed since is told whole.
  for (const f of save.cancelled ?? []) {
    if (f.aircraft !== p.id || f.plannedLandsAt <= from) continue; const day = localAt(f.plannedLeavesAt, airportOf(world, f.from).zone).day, key = `${f.number} ${day}`, x = expected.get(key); expected.delete(key);
    if (x && x.from === f.from && x.to === f.to && Math.abs(x.leavesAt - f.plannedLeavesAt) < MINUTE) off.push({ n: f.number, day, called: true }); else extra.push({ n: f.number, from: f.from, to: f.to, leavesAt: Math.round(f.plannedLeavesAt), landsAt: Math.round(f.plannedLandsAt), called: true });
  }
  for (const { n, day } of expected.values()) off.push({ n, day }); for (const x of notGoing(world, save, next, now)) if (!off.some((y) => y.n === x.n && y.day === x.day)) off.push(x); if (next.length) off.sort((a, b) => a.day - b.day);
  const soonest = (list) => list.slice(0, card.differences); return { ...(since && { since }), ...(off.length && { off: soonest(off) }), ...(extra.length && { extra: soonest(extra.sort((a, b) => a.leavesAt - b.leavesAt)) }) };
}
// What an airline's own week says of it (playerWeek in sim/world.js), so that everybody is shown the same figures. null is one that isn't known yet.
const WEEKLY = ['aircraft', 'routes', 'flights', 'seats', 'passengers', 'filled', 'liked', 'onTime'];
// The departures lounges its alliance may use, each with the kind it is nearest to: { airport, tier }.
function loungesToTell(world, save) {
  if (!world.agreements?.on) return []; const open = new Set(tiersOf(world, save).filter((t) => t.allies).map((t) => t.id)), kinds = Object.entries(world.partnerships.lounges.tiers).sort((a, b) => a[1].quality - b[1].quality);
  return (save.lounges?.list ?? []).filter((x) => x.open && x.role === 'departures' && open.has(x.tier)).slice(0, world.players.card.lounges).map((x) => ({ airport: x.at, tier: (kinds.findLast(([, k]) => k.quality <= loungeFacts(world, x).quality) ?? kinds[0])[0] }));
}
// Everything others may know about one airline, as it is now.
export function cardOf(world, save, now) {
  const { name, iata, icao, home, colour, logo } = save.airline, { card, fresh } = world.players, day = localAt(now, airportOf(world, home).zone).day, week = playerWeek(world, save, now), flown = yourFlights(world, save, day), bases = {}, hired = normalWeek(world, save, weeksOf(save), { from: day }), theirs = hiredWeek(world, save, mondayOf(day)), later = laterWeeks(world, save);
  // Freighters are told apart: they carry nobody, so they aren't in the week that passengers choose from.
  const told = (p) => {
    const { built, checkedAt } = stateOf(world, p, now), used = save.maintenance?.planes[p.id], set = enginesOn(world, save, p) ?? {}, type = typeOf(world, p), came = p.came ?? world.cabin.starts.find((s) => s.aircraft === type).id, legs = weekOf(world, save, p, now, hired), next = p.freighter ? [] : nextFor(world, save, p, legs, later);
    if (!p.freighter) for (const x of legs) for (const iata of [x.from, x.to]) bases[iata] = (bases[iata] ?? 0) + x.days.length;
    return { registration: p.registration, type, built: Math.round(built), checkedAt: Math.round(checkedAt), hours: Math.round((p.hours ?? 0) + (used?.hours ?? 0)), cycles: Math.round((p.cycles ?? 0) + (used?.cycles ?? 0)), engines: { make: set.make ?? p.engines, built: Math.round(set.built ?? built), hours: Math.round(set.hours ?? p.hours ?? 0) }, came, ...(p.cabin ? { cabin: p.cabin } : {}), at: p.at, held: p.lease?.deal ? 'rent' : p.bought ? 'own' : 'lease', ...(p.dealt && { dealt: Math.round(p.dealt) }), ...(save.regionalBrands?.aircraft[p.id] !== undefined && { brand: save.regionalBrands.aircraft[p.id] }), ...(wearsToTell(save, p) !== undefined && { wears: wearsToTell(save, p) }), legs, ...(next.length && { next }), ...differences(world, save, p, legs, now, next) };
  }, planes = save.fleet.filter((p) => !p.freighter).map(told), freight = save.fleet.filter((p) => p.freighter).map(told);
  const routes = {}; for (const [n, all] of flown) { const x = withoutHired(all, theirs.filter((y) => y.r.n === n)); if (!x.flights) continue; const id = [...save.routes].find((r) => routeCalled(world, r.id)?.n === n).id; routes[id] = { fare: Math.round(x.percent), flights: x.flights, seats: x.seats, pull: two(x.pull), filled: filledOn(save, id, now), cabins: cabinsTold(world, save, id, now) }; }
  // What others fly for it, and what the weeks of its own contracts came to: the other side goes by those.
  const hires = theirs.map((x) => ({ ref: x.ref, route: x.r.id, fare: Math.round(x.percent / x.flights), pull: two(x.pull) })), contracts = contractsOf(world, save).filter((c) => c.flies && save.agreements.settled[c.ref]?.length).map((c) => ({ ref: c.ref, weeks: save.agreements.settled[c.ref].map(({ week, flown, by, made }) => ({ week, flown, ...(by && { by }), ...(made && { made }) })) }));
  const gave = (save.market?.gave ?? []).slice(-card.gave), returned = (save.deals?.returned ?? []).slice(-card.gave), handed = (save.deals?.handed ?? []).slice(-card.gave);
  const gates = (save.gates?.list ?? []).slice(0, card.gates).map(({ at, gate }) => ({ at, gate }));
  const lounges = loungesToTell(world, save), allied = alliedOn(save), codes = codesToTell(save).slice(0, card.codes), turns = [...new Set(planes.flatMap((p) => p.legs.flatMap((x) => [x.from, x.to])))].flatMap((iata) => turnsFor(world, save, iata, now));
  const all = add(Object.values(routes), (x) => x.flights), percent = all ? Math.round(add(Object.values(routes), (x) => x.fare * x.flights) / all) : 100, most = Math.max(1, ...Object.values(bases));
  return {
    v: 1, founded: startOf(save), name, iata, icao, home, colour, ...(logo ? { logo } : {}), ...(save.company?.about ? { why: save.company.about } : {}), kind: kindFor(world, planes, percent), percent, quality: Math.round(week.liked ?? fresh.quality), onTime: Math.round(week.onTime === null ? fresh.onTime : week.onTime * 100),
    bases: Object.fromEntries(Object.entries(bases).map(([iata, n]) => [iata, two(n / most)])), planes, ...(freight.length ? { freight } : {}), ...(hires.length ? { hires } : {}), ...(contracts.length ? { contracts } : {}), ...brandsToTell(world, save, day), week: Object.fromEntries(WEEKLY.map((key) => [key, week[key]])), ...(gave.length ? { gave } : {}), ...(returned.length ? { returned } : {}), ...(handed.length ? { handed } : {}), ...(gates.length ? { gates } : {}), ...(lounges.length ? { lounges } : {}), ...(allied?.aircraft ? { allied } : {}), ...(codes.length ? { codes } : {}), turns, routes, awake: Object.fromEntries(Object.keys(routes).filter((id) => save.living.awake[id] !== undefined).map((id) => [id, save.living.awake[id]])),
    weeks: save.living.table.flatMap((t) => t.places.filter((x) => x.airline === YOU).map(({ aircraft, people }) => ({ week: t.week, aircraft, people }))).slice(-card.weeks),
    rounds: resultsToSend(save),
  };
}

const withoutHired = (all, list) => { const x = { ...all, percent: all.percent * all.flights }; for (const y of list) for (const key of ['flights', 'seats', 'pull', 'percent']) x[key] -= y[key]; return x.flights > 0 ? { ...x, percent: x.percent / x.flights } : { flights: 0 }; };

// ---- Reading one ----
// Text from another player, without anything that could be taken for part of a page.
const SWAPS = { "'": '’', '"': '”', '`': '’' };
export const plain = (text, most) => String(text).replace(/[<>\p{Cc}\p{Cf}]/gu, '').replace(/['"`]/g, (x) => SWAPS[x]).slice(0, most).trim();
// A copy with every text made plain, and nothing deeper or longer than it may be. Throws if it is.
function cleaned(x, { letters, deep, list }, depth = 0) {
  if (x === null || typeof x === 'boolean' || real(x)) return x; if (typeof x === 'string') return plain(x, letters); if (typeof x !== 'object' || depth > deep) throw new Error('Not a cabin');
  if (Array.isArray(x)) { if (x.length > list) throw new Error('Too long'); return x.map((y) => cleaned(y, { letters, deep, list }, depth + 1)); }
  const all = Object.entries(x); if (all.length > list || all.some(([key]) => !/^[A-Za-z][A-Za-z0-9]*$/.test(key) || key in Object.prototype)) throw new Error('Not a cabin'); return Object.fromEntries(all.map(([key, y]) => [key, cleaned(y, { letters, deep, list }, depth + 1)]));
}
// What stays with an aircraft whoever has it, or null when something about it is wrong.
export function aircraftFrom(world, p) {
  const { card: most } = world.players, figure = (x, min = 0, max = most.figure) => real(x) && x >= min && x <= max;
  try {
    const cabin = p.cabin ? cleaned(p.cabin, most) : null, registration = plain(p.registration, most.registration), type = world.aircraftTypes.types.find((t) => t.id === p.type)?.id; if (!type || !registration || !figure(p.built, -most.figure, most.figure) || !figure(p.checkedAt, -most.figure, most.figure) || ![p.hours, p.cycles, p.engines?.hours].every((x) => figure(x)) || !figure(p.engines?.built, -most.figure, most.figure)) return null;
    if (cabin ? cabin.aircraft !== type || !isUsableCabin(world, cabin) : layoutCalled(world.cabin, p.came)?.aircraft !== type) return null;
    return { registration, type, built: p.built, checkedAt: p.checkedAt, hours: p.hours, cycles: p.cycles, engines: { make: plain(p.engines.make, most.letters), built: p.engines.built, hours: p.engines.hours }, came: layoutCalled(world.cabin, p.came) ? p.came : world.cabin.starts.find((s) => s.aircraft === type).id, ...(cabin ? { cabin } : {}) };
  } catch { return null; }
}
// The computer airline a card belongs to, by the account it came from, or undefined for a real player's.
const computerFor = (world, id) => world.computerAirlines?.airlines.find((x) => x.account === id.slice(0, id.lastIndexOf('-')));
// Whether an airline is from before every player started again (data/players.json).
export const isBeforeStart = (world, founded) => Boolean(world.players?.since) && founded < Date.parse(world.players.since);
// One card as this game may use it: { id, face, planes, routes, awake, weeks, rounds }, or null if it isn't an airline. What is wrong inside it is left out. Its sent says when each round first went up: "1.2" > moment.
export function readCard(world, id, raw) {
  try {
    if (isBeforeStart(world, raw.founded) && !computerFor(world, id)) return null;
    const sent = raw.sent && typeof raw.sent === 'object' ? raw.sent : {};
    const { card: most } = world.players, figure = (x, min = 0, max = most.figure) => real(x) && x >= min && x <= max, place = (iata) => typeof iata === 'string' && Boolean(airportOf(world, iata)), group = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x) : []), rows = (x, n) => (Array.isArray(x) ? x.slice(0, n) : []).filter((y) => y && typeof y === 'object');
    const airline = { name: plain(raw.name, world.founding.name.max), iata: raw.iata, icao: raw.icao, home: raw.home, colour: raw.colour }; if (!/^[\w-]+$/.test(id) || Object.keys(checkFounding(airline, world.founding, world.airports)).length || !figure(raw.founded, 1)) return null;
    const computer = computerFor(world, id), longest = most.hours * HOUR, times = (a, b) => figure(a, 1) && figure(b, a + 1, a + longest);
    const known = (id) => typeof id === 'string' && Boolean(routeCalled(world, id)), seen = new Set(), [least, highest] = most.percent;
    const aircraftIn = (p) => aircraftFrom(world, p);
    const brands = readBrands(world, raw.brands), paint = readPaint(world, raw.paint);
    const readPlanes = (list, freighter) => rows(list, most.aircraft).flatMap((p) => {
      try {
        const fit = aircraftIn(p); if (!fit || seen.has(fit.registration)) return []; const { registration } = fit, plane = { ...fit, at: place(p.at) ? p.at : raw.home, base: null, weekly: 0, readyAt: 0, livery: null, trips: [], ...(freighter && { freighter: true }) }; if (freighter && !freighterOf(world, fit.type)) return [];
        const has = kindOf(world, plane).seats, fits = (x) => whole(x) && figure(x, 1, has); if (!freighter && !(has > 0)) return [];
        const legsIn = (list) => rows(list, most.legs).filter((x) => whole(x.n) && figure(x.n, 1, most.number) && place(x.from) && place(x.to) && known(routeId(x.from, x.to)) && whole(x.at) && figure(x.at, 0, 24 * 60 - 1) && Array.isArray(x.days) && x.days.length <= WEEK.length && x.days.length && x.days.every((d) => WEEK.includes(d))).map(({ n, from, to, at, days, mins, seats, hired }) => ({ n, from, to, at, days: WEEK.filter((d) => days.includes(d)), ...(whole(mins) && figure(mins, 1, longest / MINUTE) && { mins }), ...(fits(seats) && { seats }), ...(isRef(hired?.ref) && Array.isArray(hired.days) && WEEK.some((d) => days.includes(d) && hired.days.includes(d)) && { hired: { ref: hired.ref, days: WEEK.filter((d) => days.includes(d) && hired.days.includes(d)) } }) })); plane.legs = legsIn(p.legs);
        const next = rows(p.next, most.changes).filter((x) => whole(x.day) && figure(x.day) && mondayOf(x.day) === x.day).map(({ day, part, legs }) => ({ day, ...(part === true && { part }), legs: legsIn(legs).filter((x) => x.hired) })).sort((a, b) => a.day - b.day); if (next.length) plane.next = next;
        if (figure(p.since, 1)) plane.since = p.since; if (figure(p.dealt, 1)) plane.dealt = p.dealt; if (['own', 'lease', 'rent'].includes(p.held)) plane.held = p.held; if (brands.some((b) => b.id === p.brand)) plane.brand = p.brand; if (isLivery(p.wears) || (typeof p.wears === 'string' && /^[\w-]{1,100}$/.test(p.wears))) plane.wears = p.wears;
        const off = rows(p.off, most.differences).filter((x) => whole(x.n) && whole(x.day)).map(({ n, day, called }) => ({ n, day, called: called === true })); if (off.length) plane.off = off;
        // Cards sent by v1.1.19 have before in place of extra.
        const extra = rows(p.extra ?? p.before, most.differences).filter((x) => whole(x.n) && figure(x.n, 1, most.number) && place(x.from) && place(x.to) && x.from !== x.to && times(x.leavesAt, x.landsAt)).map(({ n, from, to, leavesAt, landsAt, due, empty, called, seats }) => ({ n, from, to, leavesAt, landsAt, due: Array.isArray(due) && times(...due) ? due.slice(0, 2) : [leavesAt, landsAt], empty: empty === true, ...(called === true && { called }), ...(fits(seats) && { seats }) })); if (extra.length) plane.extra = extra;
        seen.add(registration); return [plane];
      } catch { return []; }
    }), planes = readPlanes(raw.planes, false), freight = readPlanes(raw.freight, true);
    const week = raw.week && typeof raw.week === 'object' && WEEKLY.every((key) => raw.week[key] === null || figure(raw.week[key])) ? Object.fromEntries(WEEKLY.map((key) => [key, raw.week[key]])) : null;
    // Aircraft it gave back, for the Used Market (sim/shared-market.js). In what it says of their past, 'you' is this airline.
    const gave = rows(raw.gave, most.gave).flatMap((p) => {
      const x = aircraftIn(p); if (!x || !isGivenId(p.id) || !place(p.place) || !figure(p.when, 1)) return [];
      return [{ ...x, engines: { ...x.engines, first: p.engines.first === true }, past: rows(p.past, most.list).filter((y) => /^[\w-]{1,100}$/.test(y.airline) && figure(y.until)).map(({ airline: by, until }) => ({ airline: by === YOU ? id : by, until })), id: p.id, place: p.place, when: p.when }];
    });
    // What aircraft it rented from other players were like when they went back (sim/aircraft-deals.js).
    const returned = rows(raw.returned, most.gave).filter((x) => isRef(x.ref) && place(x.at) && [x.hours, x.cycles].every((n) => figure(n)) && figure(x.checkedAt, -most.figure)).map(({ ref, hours, cycles, checkedAt, at }) => ({ ref, hours, cycles, checkedAt, at }));
    // What the ones other players asked for were like when they left.
    const handed = rows(raw.handed, most.gave).flatMap(({ ref, at, aircraft }) => { const x = isRef(ref) && place(at) && aircraft && aircraftIn(aircraft); return x ? [{ ref, at, aircraft: { ...x, engines: { ...x.engines, first: aircraft.engines.first === true }, ...(aircraft.winglets === true && { winglets: true }), ...(whole(aircraft.tanks) && figure(aircraft.tanks, 1) && { tanks: aircraft.tanks }) } }] : []; });
    // The gates it rents: ones that are for rent, each once, and no more at an airport than one player can have.
    const gates = []; for (const { at, gate } of rows(raw.gates, most.gates)) if (place(at) && typeof gate === 'string' && isForRent(world, at, gate) && !gates.some((x) => x.at === at && x.gate === gate) && gates.filter((x) => x.at === at).length < mostGates(world, { living: { shared: true } }, at)) gates.push({ at, gate });
    // Where its aircraft park: only at a gate that is there, between two flights of one aircraft that both fly there. A card from before v1.1.21 says nothing of it.
    const byNumber = new Map(planes.flatMap((p) => p.legs.map((x) => [x.n, { ...x, type: p.type, plane: p }]))), turns = Array.isArray(raw.turns) ? rows(raw.turns, most.turns).flatMap(({ at, n, next, lands, stays, gate, days }) => { const a = byNumber.get(n), b = byNumber.get(next); return a && b && a.plane === b.plane && a.to === at && b.from === at && whole(lands) && figure(lands, 0, 24 * 60 - 1) && figure(stays, 0, (WEEK.length * DAY) / MINUTE) && (gate === null || gatesAt(world, at).some((g) => g.id === gate)) && Array.isArray(days) && days.length <= WEEK.length ? [{ at, n, next, lands, stays, gate, days: WEEK.filter((d) => days.includes(d)), type: a.type, from: a.from, to: b.to }] : []; }) : null;
    // What it says it flies has to be what its aircraft fly.
    const flown = new Map(); for (const p of planes) for (const x of p.legs) { const id = routeId(x.from, x.to), f = flown.get(id) ?? flown.set(id, { flights: 0, seats: 0 }).get(id); const n = x.days.length - (x.hired?.days.length ?? 0); if (!n) { if (!f.flights) flown.delete(id); continue; } f.flights += n; f.seats += n * (x.seats ?? kindOf(world, p).seats); }
    const said = new Map(group(raw.routes).slice(0, most.routes)), routes = Object.fromEntries([...flown].map(([id, f]) => { const x = said.get(id) ?? {}, fare = figure(x.fare, least, highest) ? x.fare : 100; return [id, { fare, ...f, pull: Math.min(figure(x.pull) ? x.pull : f.flights * world.demand.rivals.usualTimes, f.flights * most.pull), ...(figure(x.filled, 0, 100) ? { filled: x.filled } : {}), ...(x.cabins && { cabins: readCabins(world, x.cabins) }) }]; }));
    const hires = rows(raw.hires, most.contracts * world.agreements.terms.network.mostRoutes).filter((x) => isRef(x.ref) && known(x.route) && figure(x.fare, least, highest) && figure(x.pull)).map(({ ref, route, fare, pull }) => ({ ref, route, fare, pull }));
    const contracts = rows(raw.contracts, most.contracts).filter((x) => isRef(x.ref)).map((x) => ({ ref: x.ref, weeks: rows(x.weeks, most.contractWeeks).filter((y) => whole(y.week) && figure(y.week) && whole(y.flown) && figure(y.flown)).map(({ week, flown, by, made }) => ({ week, flown, ...(Array.isArray(made) && made.length <= most.legs && made.every((y) => isMade(y) && known(y[0])) && { made: made.map((y) => [...y]) }), ...(Array.isArray(by) && by.length <= world.agreements.terms.network.mostRoutes && by.every((n) => whole(n) && figure(n)) && { by: [...by] }) })) }));
    const sells = rows(raw.sells, most.contracts).filter((x) => isRef(x.ref)).map((x) => ({ ref: x.ref, ...(brands.some((b) => b.id === x.brand) && { brand: x.brand }), ...(x.plain === true && { plain: true }), numbers: Object.fromEntries(group(x.numbers).slice(0, most.legs).filter(([n, now]) => /^\d+$/.test(n) && whole(now) && figure(now, 1, most.number))) }));
    const branded = rows(raw.flown, most.contracts).filter((x) => isRef(x.ref) && brands.some((b) => b.id === x.brand)).map(({ ref, brand }) => ({ ref, brand }));
    // The numbers it puts on its codeshare partners' flights.
    const codes = rows(raw.codes, most.codes).filter((x) => isRef(x.ref) && [x.n, x.code].every((n) => whole(n) && figure(n, 1, most.number))).map(({ ref, n, code }) => ({ ref, n, code }));
    const values = (v) => Object.fromEntries(world.ladder.measures.map(({ id }) => [id, figure(v?.[id], 0, world.ladder.outOf[id]) ? v[id] : null]));
    return {
      id, planes, freight, week, turns, gave, gates, routes, ...(hires.length && { hires }), ...(contracts.length && { contracts }), ...(brands.length && { brands }), ...(sells.length && { sells }), ...(branded.length && { flown: branded }), ...(returned.length && { returned }), ...(handed.length && { handed }), ...(codes.length && { codes }), ...(paint && { paint }), awake: Object.fromEntries(group(raw.awake).filter(([r, x]) => flown.has(r) && whole(x) && figure(x, 0, world.living.people.outOf))),
      weeks: rows(raw.weeks, most.weeks).filter((x) => figure(x.week) && figure(x.aircraft) && figure(x.people)).map(({ week, aircraft, people }) => ({ week, aircraft, people })),
      rounds: rows(computer ? [] : raw.rounds, most.rounds).filter((x) => whole(x.season) && whole(x.round) && figure(x.round, 1, world.ladder.weeks) && figure(x.people) && figure(sent[`${x.season}.${x.round}`])).map((x) => ({ season: x.season, round: x.round, people: x.people, values: values(x.values), ...(whole(x.away) && figure(x.away, 1) && { away: x.away }), at: sent[`${x.season}.${x.round}`] })),
      face: { id, ...(computer ? { computer: true, square: computer.id } : { player: true }), ...airline, kind: world.airlines.kinds[raw.kind] ? raw.kind : world.players.kinds.otherwise, nations: [airportOf(world, raw.home).country], bases: Object.fromEntries(group(raw.bases).filter(([x, n]) => place(x) && figure(n, 0, 1))), types: [...new Set(planes.map((p) => p.type))], cabins: Object.fromEntries([...planes].reverse().map((p) => [p.type, p.cabin ?? p.came])), farePercent: figure(raw.percent, least, highest) ? raw.percent : 100, quality: figure(raw.quality, 0, 100) ? raw.quality : world.players.fresh.quality, onTimePercent: figure(raw.onTime, 0, 100) ? raw.onTime : world.players.fresh.onTime, keen: 0, wants: [], lounges: rows(raw.lounges, most.lounges).filter((x) => place(x.airport) && Object.hasOwn(world.partnerships.lounges.tiers, x.tier)).map(({ airport, tier }) => ({ airport, tier })), ...(isLogo(world, raw.logo) ? { logo: raw.logo } : {}), ...(typeof raw.allied?.group === 'string' && /^[\w-]{1,100}$/.test(raw.allied.group) && whole(raw.allied.aircraft) && figure(raw.allied.aircraft, 1, planes.length + freight.length) ? { allied: { group: raw.allied.group, aircraft: raw.allied.aircraft } } : {}), ...(raw.why ? { why: plain(raw.why, world.airlineRules.descriptionMost) } : {}) },
    };
  } catch { return null; }
}

// The paintings of one livery whose small copies are here and right. room is { pictures, letters, total }, what may still come, and goes down with each. art gets the pictures, and one that two paintings share counts once.
function readPainted(world, livery, from, room, art) {
  const painted = {}, reg = livery?.registration; for (const [drawing, p] of Object.entries(livery?.painted ?? {})) {
    if (!isDrawing(world, drawing) || !/^a\d+$/.test(p?.picture)) continue;
    if (!Object.hasOwn(art, p.picture)) { const data = Object.hasOwn(from ?? {}, p.picture) ? from[p.picture] : null; if (!room.pictures || !isPainting(data, Math.min(room.letters, room.total))) continue; room.pictures -= 1; room.total -= data.length; art[p.picture] = data; }
    painted[drawing] = { picture: p.picture, dark: p.dark === true, whole: p.whole === true };
  }
  return Object.keys(painted).length ? { painted, ...(reg && { registration: { show: reg.show !== false, colour: isColour(reg.colour) ? reg.colour : null } }) } : null;
}
// The airline's own paint: { liveries: { number: livery }, art }, or null. It is never put in a save, which would then hold everybody's pictures: only which livery each aircraft wears is. app/plane.js draws from the cards themselves.
const isLivery = (x) => whole(x) && x > 0;
function readPaint(world, raw) {
  if (!raw || typeof raw !== 'object') return null; const { pictures, letters, total } = world.players.paint, room = { pictures, letters, total }, art = {}, liveries = {};
  for (const l of Array.isArray(raw.liveries) ? raw.liveries.slice(0, pictures) : []) { const livery = isLivery(l?.id) ? readPainted(world, l, raw.art, room, art) : null; if (livery) liveries[l.id] = livery; } return Object.keys(liveries).length ? { liveries, art } : null;
}

// The regional brands on a card, with small copies of the paintings that its partners' aircraft wear. A painting that isn't right is left out, and the brand stays.
function readBrands(world, list) {
  const { most, art: { letters, pictures } } = world.regionalBrands, out = [], room = { pictures, letters, total: pictures * letters };
  for (const b of Array.isArray(list) ? list.slice(0, most) : []) {
    const name = plain(b?.name ?? '', world.founding.name.max); if (!whole(b?.id) || name.length < world.founding.name.min || out.some((x) => x.id === b.id)) continue;
    const art = {}, livery = readPainted(world, b.livery, b.art, room, art); out.push({ id: b.id, name, ...(isLogo(world, b.logo) && { logo: b.logo }), ...(livery && { livery, art }) });
  }
  return out;
}

// As much of one of this airline's own aircraft as others' have on their cards.
const lookOf = (world, p) => { const type = typeOf(world, p); return { type, came: p.came ?? world.cabin.starts.find((s) => s.aircraft === type).id, ...(p.cabin && { cabin: p.cabin }) }; };
const isRef = (x) => typeof x === 'string' && /^[\w-]+\.\d+$/.test(x);
// Flights one of the others makes for another, or for this airline, once both cards say so. The one they are for has them among its own on the route, and the one that flies them doesn't. mine are the contracts others fly for this airline, by ref.
// yours are the ones it flies itself: { flights, seats } a week, by contract and route.
const hireKey = (ref, route) => `${ref} ${route}`;
function joinHired(world, cards, me, mine, yours) {
  const by = new Map(); for (const c of cards) for (const h of c.hires ?? []) by.set(hireKey(h.ref, h.route), { ...h, id: c.id, routes: c.routes }); const most = world.players.card.pull;
  const joined = (c, legs) => legs.map((x) => { if (!x.hired) return x; const h = by.get(hireKey(x.hired.ref, routeId(x.from, x.to))); return { ...x, hired: { ...x.hired, ...(mine.has(x.hired.ref) ? { by: me } : h && h.id !== c.id ? { by: h.id } : {}) } }; });
  return cards.map((c) => (c.planes.some((p) => p.next || p.legs.some((x) => x.hired)) ? { ...c, planes: c.planes.map((p) => ({ ...p, legs: joined(c, p.legs), ...(p.next && { next: p.next.map((x) => ({ ...x, legs: joined(c, x.legs) })) }) })) } : c)).map((c, _, all) => {
    if (!c.hires?.length) return c; const routes = { ...c.routes };
    for (const h of c.hires) { let { flights, seats } = yours.get(hireKey(h.ref, h.route)) ?? { flights: 0, seats: 0 }; for (const o of all) if (o.id !== c.id) for (const p of o.planes) for (const x of p.legs) if (x.hired?.ref === h.ref && x.hired.by === c.id && routeId(x.from, x.to) === h.route) { flights += x.hired.days.length; seats += x.hired.days.length * (x.seats ?? kindOf(world, p).seats); } if (!flights) continue; const was = routes[h.route], pull = Math.min(h.pull, flights * most); routes[h.route] = was ? { ...was, flights: was.flights + flights, seats: was.seats + seats, pull: was.pull + pull } : { fare: h.fare, flights, seats, pull }; }
    // The ones this airline flies itself aren't on anybody's aircraft here, so they are listed.
    const byYou = c.hires.filter((h) => yours.has(hireKey(h.ref, h.route))).map((h) => ({ route: h.route, ...yours.get(hireKey(h.ref, h.route)) })); return { ...c, routes, ...(byYou.length && { byYou }) };
  });
}

// An aircraft that went from one player to another is in the fleet of whoever got it last. The one that had it may not have opened the game since, and its card still shows it.
function lastHolders(save, cards) {
  const last = new Map(), hold = (p) => { if (p.dealt > (last.get(p.registration) ?? 0)) last.set(p.registration, p.dealt); }; for (const p of [...save.fleet, ...cards.flatMap((c) => [...c.planes, ...c.freight])]) hold(p); if (!last.size) return cards;
  const has = (p) => (p.dealt ?? 0) >= (last.get(p.registration) ?? 0); return cards.map((c) => (c.planes.every(has) ? c : { ...c, planes: c.planes.filter(has) }));
}
// Leaves out the flights an aircraft can't reach, once they have stopped: the player they belong to may not have opened the game since.
function inReach(world, cards) {
  return cards.map((c) => {
    const off = new Set(), less = new Map(), planes = c.planes.map((p) => {
      if (!p.legs.length && !p.next) return p; const kind = kindOf(world, p), far = farthestOf(world, { ...kind.craft, type: p.type }), fits = (x) => marketOf(world, x.from, x.to).km <= far; if (p.legs.every(fits) && (p.next ?? []).every((x) => x.legs.every(fits))) return p;
      for (const x of p.legs) if (!fits(x)) { off.add(x.n); const id = routeId(x.from, x.to), n = x.days.length - (x.hired?.days.length ?? 0), was = less.get(id) ?? { flights: 0, seats: 0 }; less.set(id, { flights: was.flights + n, seats: was.seats + n * (x.seats ?? kind.seats) }); }
      return { ...p, legs: p.legs.filter(fits), ...(p.next && { next: p.next.map((x) => ({ ...x, legs: x.legs.filter(fits) })) }) };
    });
    if (planes.every((p, i) => p === c.planes[i])) return c;
    const routes = Object.fromEntries(Object.entries(c.routes).flatMap(([id, r]) => { const x = less.get(id); if (!x) return [[id, r]]; const flights = r.flights - x.flights; return flights > 0 ? [[id, { ...r, flights, seats: Math.max(0, r.seats - x.seats), pull: (r.pull * flights) / r.flights }]] : []; }));
    return { ...c, planes, routes, ...(c.turns && { turns: c.turns.filter((x) => !off.has(x.n) && !off.has(x.next)) }) };
  });
}

// ---- Meeting them ----
// Puts the airlines of the cards in the world, as they are now, and says what changed: the routes they opened and left, who started and who is gone. cards are what readCard gave, stamp is their version, and mine is when the player's own rounds went up.
// me is { id, sent, kin }: what this airline is called on its own card, and the cards of the player's other airlines, which are on the ladder too. They compete by sim/systems/sisters.js, so they are kept apart. taken are the used aircraft others have.
// For act(…, 'living', …): the third thing given is out. stamp says which cards these were.
export function meet(world, save, out, raw, { id: me, sent = {}, told = {}, kin = [], taken, stamp } = {}) {
  // A new object, because what was worked out from the old one is kept by it.
  const signed = new Set((save.agreements?.list ?? []).filter((a) => a.state === 'signed').map((a) => a.ref)), hired = new Map(); for (const [key, c] of normalWeek(world, save, weeksOf(save), { from: save.living.day })) { const [id, n] = key.split(' ').map(Number), leg = save.timetables.find((t) => t.aircraft === id).legs.find((x) => x.n === n), on = hireKey(c.ref, routeId(leg.from, leg.to)), x = hired.get(on) ?? hired.set(on, { flights: 0, seats: 0 }).get(on), plane = save.fleet.find((p) => key.startsWith(`${p.id} `)); x.flights += 1; x.seats += craftOf(world, plane).seats; x.plane = lookOf(world, plane); }
  const cards = joinHired(world, lastHolders(save, hasStopped(world, save.living.day) ? inReach(world, raw) : raw), me, signed, hired);
  const living = save.living = structuredClone(save.living), { day } = living, here = new Map(cards.map((c) => [c.id, c])), yours = new Set(openRoutes(save).map((r) => r.id)), touched = new Set(), first = !living.met, tell = (kind, airline, more = {}) => living.moves.push({ day, airline, kind, ...more });
  const next = { ...living.airlines }, gone = { ...living.past }; living.met = true;
  const looked = hiredLook(world, save), sharedWas = sharedLook(world, save), flying = (a, id) => a?.routes[id], differs = (a, b) => ['fare', 'flights', 'seats', 'pull'].some((key) => a?.[key] !== b?.[key]);
  for (const id of Object.keys(next)) if (!here.has(id)) { for (const r of Object.keys(next[id].routes)) if (yours.has(r)) touched.add(r); gone[id] = faceOnly(next[id].face); tell('closed', id, { because: { id: 'player', facts: {} } }); delete next[id]; }
  for (const { id, face, planes, freight, week, turns, routes, awake, weeks, rounds, contracts, byYou, brands, sells, flown, returned, handed, codes } of cards) {
    const was = next[id]; if (!was && !first) tell('started', id, { because: { id: 'player', facts: {} } });
    for (const r of new Set([...Object.keys(routes), ...Object.keys(was?.routes ?? {})])) {
      const now = flying({ routes }, r), before = flying(was, r); if (differs(now, before) && yours.has(r)) touched.add(r); if (Boolean(now) === Boolean(before) || first) continue;
      tell(now ? 'opened' : 'left', id, { route: r }); if (yours.has(r)) out.tell(now ? 'joined' : 'left', { airline: id, route: r, ...(now ? { flights: Math.round(now.flights / 2) } : {}) });
    }
    for (const [r, share] of Object.entries(awake)) if (share > (living.awake[r] ?? 0)) living.awake[r] = share;
    next[id] = { since: was?.since ?? day, cash: 0, last: 0, poor: 0, planes, ...(freight.length && { freight }), ...(week && { week }), ...(turns && { turns }), ...(contracts && { contracts }), ...(byYou && { byYou }), ...(brands && { brands }), ...(sells && { sells }), ...(flown && { flown }), ...(returned && { returned }), ...(handed && { handed }), ...(codes && { codes }), routes, face, weeks, rounds }; delete gone[id];
  }
  living.airlines = next; living.past = gone; living.kin = kinOf(kin); living.me = me; living.stamp = stamp; living.faces = facesKey(world, next, gone, living.kin);
  if (save.ladder) { save.ladder.sent = { ...save.ladder.sent, ...sent }; if (Object.keys(told).length) save.ladder.told = { ...save.ladder.told, ...told }; }
  const mineAgain = (x) => ({ ...x, past: x.past.map((y) => (y.airline === me ? { ...y, airline: YOU } : y)) });
  if (save.market) save.market.given = [...cards, ...kin].flatMap((c) => c.gave ?? []).map(mineAgain);
  if (save.gates) {
    const had = new Set(save.gates.list.map((x) => gateKey(x.at, x.gate))), moved = Object.fromEntries(Object.entries(save.gates.moved).filter(([, who]) => who === YOU || who === 'offered'));
    for (const c of [...cards, ...kin].sort((a, b) => (a.id < b.id ? 1 : -1))) for (const x of c.gates ?? []) if (!had.has(gateKey(x.at, x.gate))) moved[gateKey(x.at, x.gate)] = c.id; save.gates.moved = moved;
  }
  if (save.agreements) save.agreements = { ...save.agreements, numbers: numberHired(world, save) };
  const look = hiredLook(world, save); for (const id of new Set([...looked.keys(), ...look.keys()])) if (looked.get(id) !== look.get(id)) touched.add(id);
  // A partner's flights that changed at one of our airports: people change to and from those.
  const sharedNow = sharedLook(world, save), moved = new Set([...sharedWas.keys(), ...sharedNow.keys()].filter((x) => sharedWas.get(x) !== sharedNow.get(x))); if (moved.size) for (const r of openRoutes(save)) if (r.ends.some((x) => moved.has(x))) touched.add(r.id);
  refresh(world, save, save.advancedTo, taken); tableAgain(save); if (touched.size) out.resell(...touched); return {};
}
// What is still said of an airline that is gone, so that old news and old ladders can name it.
const faceOnly = ({ lounges, wants, why, cabins, ...face }) => ({ ...face, lounges: [], wants: [], gone: true });
// Changes whenever anything a list shows does, and only then: everything worked out from the airlines is kept until it changes.
const kinOf = (cards) => Object.fromEntries(cards.map(({ id, face, rounds, turns }) => [id, { face: faceOnly(face), rounds, ...(turns && { turns }) }]));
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
// What a week says for one day, with the moments: flights before the week begins are left out.
const planned = (world, plane, day) => plane.legs.filter((x) => x.days.includes(weekday(day))).map((x) => { const leavesAt = momentOf(day, x.at, airportOf(world, x.from).zone); return { ...x, day, leavesAt, landsAt: leavesAt + x.mins * MINUTE }; }).filter((x) => !(x.leavesAt < plane.since));
// What one aircraft really flies on one day, as far as its card says. Each is in the shape flightsNow gives (sim/living-views.js), with leavesAt and landsAt as they were planned, outAt and inAt as they are, and late in minutes, or null for one that is cancelled.
// Whose seats are on a flight, when it isn't the airline that flies it. Only once both of them say so.
const forOn = (leg, day) => (leg?.hired?.by && leg.hired.days.includes(weekday(day)) ? { for: leg.hired.by, ref: leg.hired.ref } : {});
// The same on a date, when what it flies for others changes.
const forThen = (plane, n, day) => legsFrom(plane, day).filter((x) => x.n === n).map((x) => forOn(x, day)).find((x) => x.for) ?? {};
const inBrand = ({ brand }) => (brand === undefined ? {} : { brand }), days = new WeakMap();
function reallyOn(world, id, code, plane, day) {
  if (!days.has(plane)) days.set(plane, new Map()); const known = days.get(plane); if (known.has(day)) return known.get(day);
  const { type, registration } = plane, seats = kindOf(world, plane).seats, off = new Map((plane.off ?? []).filter((x) => x.day === day).map((x) => [x.n, x])), local = (ms, iata) => localAt(ms, airportOf(world, iata).zone), about = (n, from, to) => ({ airline: id, plane, n, number: `${code}${n}`, from, to, route: routeId(from, to), day, days: [weekday(day)], type, registration, ...(plane.freighter && { freight: true }), ...inBrand(plane), ...forThen(plane, n, day) });
  const extra = (plane.extra ?? []).filter((x) => local(x.due[0], x.from).day === day).map(({ n, from, to, leavesAt: outAt, landsAt: inAt, due: [leavesAt, landsAt], empty, called, seats: sells = seats }) => { const a = local(leavesAt, from), b = local(landsAt, to); const { freight, ...is } = about(n, from, to); return { ...is, ...(freight && !empty && { freight }), leaves: a.minutes, lands: b.minutes + ((b.day - a.day) * DAY) / MINUTE, minutes: Math.round((landsAt - leavesAt) / MINUTE), leavesAt, landsAt, outAt, inAt, late: called ? null : Math.max(0, Math.round((outAt - leavesAt) / MINUTE)), seats: empty ? 0 : sells }; }), moved = new Set(extra.map((x) => x.n));
  const usual = legsOf(world, id, code, plane, day).filter((x) => !moved.has(x.n)).map(({ for: usually, ref, ...x }) => { const leavesAt = momentOf(day, x.leaves, airportOf(world, x.from).zone), landsAt = leavesAt + x.minutes * MINUTE; return { ...x, ...about(x.n, x.from, x.to), leavesAt, landsAt, outAt: leavesAt, inAt: landsAt, late: off.has(x.n) ? null : 0, seats: x.seats ?? seats }; }).filter((x) => !(x.leavesAt < plane.since) && (x.late !== null || off.get(x.n).called));
  const all = [...usual, ...extra].sort((a, b) => a.outAt - b.outAt); known.set(day, all); return all;
}
// Every flight of the other players, or of one of them, that leaves on these days by the clocks where they leave.
export const reallyFlown = (world, save, first, last, only) => (only ? [only] : Object.keys(save.living.airlines)).flatMap((id) => { const { face, planes, freight = [] } = save.living.airlines[id], list = []; for (const p of [...planes, ...freight]) for (let day = first; day <= last; day++) list.push(...reallyOn(world, id, face.iata, p, day)); return list; });
// The flights an aircraft makes on one day, in order: times are minutes on the clocks of the two places, counted from midnight where each flight starts.
export function legsOf(world, id, code, plane, day) {
  const noon = day * DAY + DAY / 2, kind = kindOf(world, plane), step = world.flying.stepMinutes, offset = (iata) => offsetAt(noon, airportOf(world, iata).zone) / MINUTE;
  return plane.legs.filter((x) => x.days.includes(weekday(day))).map((x) => { const route = routeId(x.from, x.to), minutes = x.mins ?? Math.round((flightOn(world, kind, routeCalled(world, route)).hours * 60) / step) * step; return { airline: id, plane, n: x.n, route, from: x.from, to: x.to, leaves: x.at, lands: x.at + minutes + offset(x.to) - offset(x.from), minutes, number: `${code}${x.n}`, days: x.days, ...(x.seats && { seats: x.seats }), ...inBrand(plane), ...forOn(x, day) }; })
    .sort((a, b) => a.leaves - offset(a.from) - b.leaves + offset(b.from));
}
