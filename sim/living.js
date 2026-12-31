// The airlines that run themselves after The Great Reset: each has its own money, aircraft, routes and fares, and plays by the player's rules. What they have is kept in save.living, which only this part writes.
// Who flies where and what a week brings in is in sim/living-skies.js, and how they decide is in sim/living-mind.js. An airline from before the reset has no save.living, and its world goes by sim/airlines.js alone.
import { airlinesIn } from './airlines.js';
import { DAY, WEEK, localAt, mondayOf } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { kindOf, routeCalled, routesOf } from './living-costs.js';
import { bringBack, listed, putUp, takeListed } from './market.js';
import { gatesWeek } from './living-gates.js';
import { letGo, offerFor, pickFrom, sitDown, sitsOn } from './living-mind.js';
import { tableAgain } from './players.js';
import { soldForUs } from './contract-flights.js';
import { YOU, inShared, aboutAirline, backOn, flyingOf, isMonday, luck, momentOn, othersOn, place, skiesOf, weekForAll, yourFlights } from './living-skies.js';

export const isLiving = (save) => Boolean(save?.living);
// The world as it is on the day everything starts again. day is a whole day at the player's home.
// shared is true in the world where the others are real players.
export const newWorld = (day, shared = false) => ({ ...(shared ? { shared } : {}), day, began: day, airlines: {}, gone: [], awake: {}, moves: [], table: [], sold: {} });
// The world with only the airlines that are in it after The Great Reset (who in data/living.json), so nothing else needs to know that there are others. The hangars of the others are shut. everyone is who flies today, for what follows from that: which gates there are to rent.
export function onlyThoseIn(world) {
  const { on, who } = world.living, players = world.players?.on; if (!on || !(who || players)) return world; const here = new Set(players ? [] : who);
  return { ...world, airlines: { ...world.airlines, airlines: world.airlines.airlines.filter((x) => here.has(x.id)), everyone: world.airlines.airlines }, maintenance: { ...world.maintenance, airlineHangars: world.maintenance.airlineHangars.filter((x) => here.has(x.airline)) } };
}
const today = (world, save, at) => localAt(at, airportOf(world, save.airline.home).zone).day;

// A save is copied before anything in it changes. What the airlines have is large, so the copy waits until something in it really does.
const ours = new WeakSet();
export const lend = (mine) => { ours.delete(mine); return mine; };
export function own(save) { if (!ours.has(save.living)) { save.living = structuredClone(save.living); ours.add(save.living); } return save.living; }

// The ids of the airlines flying now. Not every one is there at every moment.
export const airlinesNow = (world, save) => (isLiving(save) ? Object.keys(save.living.airlines) : airlinesIn(world).map((x) => x.id));
export const planesOf = (world, save, id) => save.living?.airlines[id]?.planes ?? [];

// ---- With the Used Market ----
const note = (save, day, more) => save.living.moves.push({ day, ...more });
// What the airlines offer for one aircraft when a round closes: [{ airline, weekly }], never below its listed rent. day is the same for every aircraft of a round.
export const offersFrom = (world, save, listing, day) => (inShared(save) ? [] : Object.keys(save.living.airlines).flatMap((airline) => { const weekly = offerFor(world, save, airline, listing, day); return weekly ? [{ airline, weekly }] : []; }));
// Puts an aircraft an airline has won or had delivered into its fleet, and takes the deposit. It flies a few days later.
export function giveTo(world, save, id, aircraft, day) {
  const mine = own(save).airlines[id], { readyFrom, readyWithin } = world.living.start, plane = { ...aircraft, deposit: world.leases.depositWeeks * aircraft.weekly, until: day + Math.round(world.orders.yearDays), trips: [], base: null, since: day, poor: 0, made: 0, readyAt: aircraft.readyAt ?? day + readyFrom + Math.floor(readyWithin * luck(world, save, `${id}:${aircraft.registration}:${day}:ready`)) };
  mine.cash -= plane.deposit; mine.planes.push(plane); note(save, day, { airline: id, kind: 'aircraft', type: plane.type, registration: plane.registration });
}
// Who takes which of the first aircraft on one day of the first week: [{ airline, listing }]. The player always chooses first, because nobody else sits down on the first day.
export function firstPicks(world, save, day) {
  if (inShared(save)) return [];
  const list = listed(world, save).filter((x) => !x.held), picks = [];
  for (const id of inTurn(world, save, day)) { if (save.living.airlines[id].planes.length || !sitsOn(world, save, id, day).sits) continue; const listing = pickFrom(world, save, id, list, day); if (listing) { list.splice(list.indexOf(listing), 1); picks.push({ airline: id, listing: listing.id }); } }
  return picks;
}

// ---- Day by day ----
// Nobody always goes first: the order changes every day.
const inTurn = (world, save, day) => Object.keys(save.living.airlines).map((id) => ({ id, turn: luck(world, save, `${id}:${day}:turn`) })).sort((a, b) => a.turn - b.turn || (a.id < b.id ? -1 : 1)).map((x) => x.id);
// The airlines near the player start on the same day. The ones further away join one at a time.
const isFar = (world, id) => world.demand.overseas.asia.includes(world.airlines.airlines.find((x) => x.id === id).nations[0]);
function join(world, save, id, day, why = 'first-day', facts = {}) {
  own(save).airlines[id] = { since: day, cash: world.economy.startingCash, planes: [], routes: {}, last: 0, poor: 0 }; note(save, day, { airline: id, kind: 'started', because: { id: why, facts } });
}
// One that starts later finds aircraft that suit its home held for it, and takes the best of them.
export function arrive(world, save, id, day, why, facts) {
  join(world, save, id, day, why, facts); const held = bringBack(world, save, { airline: id, home: aboutAirline(world, id).home, day }), best = pickFrom(world, save, id, held, day) ?? held[0]; if (best) takeListed(world, save, { id: best.id, airline: id, day });
}
// Whether a real player it would share the sky with has its name or one of its codes.
export const isNamed = (world, id) => { const x = world.airlines.airlines.find((a) => a.id === id); return (world.airlines.guests ?? []).some((g) => g.iata === x.iata || g.icao === x.icao || g.name.toLowerCase() === x.name.toLowerCase()); };
// One that was let in later stays away when the player took its code.
const notYet = (world, { airline, living: { airlines, gone } }) => airlinesIn(world).filter((x) => x.iata !== airline.iata && x.icao !== airline.icao).map((x) => x.id).filter((id) => !airlines[id] && !isNamed(world, id) && !gone.some((x) => x.id === id));
// The first day: every airline near the player is there, with money and nothing else.
// Another airline of the same player starts in the same world, as it is that day, without what is only the first one's. Aircraft that suit its home are held for it, as for everyone who starts.
export function sameWorld(world, from, save) {
  if (!isLiving(from)) return {}; const { living, market, gates } = structuredClone({ living: from.living, market: from.market, gates: from.gates }), others = (list, who) => list.filter((x) => who(x) !== YOU);
  const mine = { living: { ...living, table: living.table.map((week) => ({ ...week, places: others(week.places, (x) => x.airline) })), sold: {} }, gates: { moved: Object.fromEntries(others(Object.entries(gates?.moved ?? {}), ([, who]) => who)) },
    market: { ...market, had: Object.fromEntries(others(Object.entries(market.had ?? {}), ([who]) => who)), list: others(market.list, (x) => x.by).map((x) => (x.held?.airline === YOU ? { ...x, held: null } : x)), offers: [], results: others(market.results, (x) => x.winner.airline).map((x) => ({ ...x, yours: null })) } };
  // Among real players, what is held for one airline is only ever its own, and what the first one took is taken.
  if (inShared(from)) Object.assign(mine.market, { list: mine.market.list.filter((x) => Number(x.id) < world.market.shared.ownFrom), taken: [...(market.taken ?? []), ...(market.took ?? [])], took: [] });
  bringBack(world, { ...save, ...mine }, { airline: YOU, home: save.airline.home, day: living.day }); return mine;
}
export function firstDay(world, save) { const { living } = save; if (inShared(save)) return living; if (!Object.keys(living.airlines).length && !living.gone.length) for (const id of notYet(world, save)) if (!isFar(world, id)) join(world, save, id, living.began); return save.living; }
function newcomers(world, save, day) {
  const { living } = save, { joinEveryDays } = world.living.start, waiting = notYet(world, save), age = day - living.began;
  if (!age || age % joinEveryDays) return; const next = waiting.map((id) => ({ id, turn: luck(world, save, `${id}:joins`) })).sort((a, b) => a.turn - b.turn)[0]; if (!next) return;
  arrive(world, save, next.id, day);
}
// ---- When it goes wrong ----
// What an airline's owners leave in it: what it began with, and the deposits on its aircraft a little more than once.
const leaves = (world, mine) => world.economy.startingCash + world.living.trouble.ownersLeave * mine.planes.reduce((sum, p) => sum + world.leases.depositWeeks * p.weekly, 0);
// Monday, after the money: owners take out what isn't needed, an airline that owes money gives its worst aircraft back, and one that can't be saved closes.
function reckon(world, save, day) {
  const { ownersEveryWeeks, givesBack, brokeWeeks, emptyWeeks } = world.living.trouble, living = own(save), week = Math.floor((day - living.began) / WEEK.length);
  for (const [id, mine] of Object.entries(living.airlines)) {
    if (!(week % ownersEveryWeeks)) mine.cash = Math.min(mine.cash, Math.round(leaves(world, mine))); const owes = mine.cash < 0; mine.poor = owes || !mine.planes.length ? mine.poor + 1 : 0; if (!mine.poor) continue;
    if (mine.poor >= (owes ? brokeWeeks : emptyWeeks)) { close(world, save, id, day, { id: owes ? 'cannot-pay' : 'losing-money', facts: {} }); continue; }
    if (owes) { if (mine.poor === 1) note(save, day, { airline: id, kind: 'trouble', because: { id: 'cannot-pay', facts: {} } }); for (const plane of [...mine.planes].sort((a, b) => a.made - b.made).slice(0, givesBack)) letGo(world, save, id, plane, day, { id: 'cannot-pay', facts: {} }); }
  }
}
// It is gone: its aircraft are for sale in its colours, and its routes are free for everyone.
export function close(world, save, id, day, because) {
  const { planes } = save.living.airlines[id], { returnsShare, returnsFrom, returnsUntil } = world.living.trouble, skies = skiesOf(world, save), roll = (what) => luck(world, save, `${id}:${day}:${what}`);
  for (const plane of planes) { if (plane.trips.length) place(world, skies, id, plane, -1); putUp(world, save, { aircraft: plane, airline: id, day, because: { id: 'closed', facts: { airline: id } } }); }
  delete save.living.airlines[id]; note(save, day, { airline: id, kind: 'closed', because: { ...because, facts: { aircraft: planes.length } } }); save.living.gone.push({ id, day, planes: planes.length, because, back: roll('returns') < returnsShare ? day + returnsFrom + Math.floor((returnsUntil - returnsFrom) * roll('back')) : null });
}
// One with more aircraft than it may have gives back the one that earns least, one a week.
function slimDown(world, save, day) { const { most, airlines } = save.living; for (const [id, n] of Object.entries(most ?? {})) if (airlines[id]?.planes.length > n) letGo(world, save, id, [...airlines[id].planes].sort((a, b) => a.made - b.made)[0], day, { id: 'losing-money', facts: {} }); }
// New owners start it again, from nothing.
function comebacks(world, save, day) { const { gone } = save.living; for (const { id, day: since } of gone.filter((x) => x.back && x.back <= day && !isNamed(world, x.id))) { own(save).gone = save.living.gone.filter((x) => x.id !== id); arrive(world, save, id, day, 'new-owners', { since }); } }
// The order of The Race: most aircraft, then most people.
export const byStanding = (a, b) => b.aircraft - a.aircraft || b.people - a.people || (a.airline < b.airline ? -1 : 1);
// Monday: last week's money for everyone, how full they flew, who came back to flying and the table.
function newWeek(world, save, day) {
  const living = own(save), { work, keep } = world.living, { airlines, filled } = weekForAll(world, save, day - 1), skies = skiesOf(world, save), you = yourFlights(world, save, day - 1), rows = [], gates = gatesWeek(world, save, day);
  for (const [id, week] of airlines) {
    const mine = living.airlines[id]; mine.last = week.profit + (gates.get(id) ?? 0); mine.cash += mine.last; mine.planes.forEach((plane, i) => { plane.made = week.planes[i]; if (plane.trips.length) plane.poor = plane.made < work.poorShare * plane.weekly ? plane.poor + 1 : 0; flown(world, plane, day); });
    rows.push({ airline: id, aircraft: mine.planes.length, people: week.people, profit: mine.last });
  }
  for (const [n, fill] of filled) for (const [id, percent] of fill) { const route = living.airlines[id].routes[routesOf(world).routes[n].id]; route.filled = percent; delete route.seen; }
  wakeUp(world, save, day, skies, you);
  rows.push({ airline: YOU, ...yourWeek(world, save, day) }); rows.sort(byStanding);
  living.table = [...living.table, { week: mondayOf(day) / WEEK.length - 1, places: rows }].slice(-keep.tables); living.moves = living.moves.filter((x) => x.day > day - keep.movesDays);
}
// Who came back to flying in the week before a Monday, on every route.
function wakeUp(world, save, day, skies, you) {
  const { living } = save, { people: p } = world.living;
  for (const n of new Set([...skies.on.keys(), ...you.keys()])) {
    const r = routesOf(world).routes[n], flights = [...(skies.on.get(n)?.values() ?? [])].reduce((sum, x) => sum + x.flights, 0) + (you.get(n)?.flights ?? 0), was = backOn(world, living, r, day - 1); living.awake[r.id] = Math.round(p.outOf * (was + (1 - was) * Math.max(p.driftAWeek, p.wakeAWeek * Math.min(1, flights / p.fullFlights))));
  }
  // Nobody flew these last week, so only a few more came back by themselves.
  for (const [id, share] of Object.entries(living.awake)) { const { n } = routeCalled(world, id); if (!skies.on.has(n) && !you.has(n)) living.awake[id] = Math.round(share + (p.outOf - share) * p.driftAWeek); }
}
// Monday where the others are players: they work out their own weeks, and those go in the table as they come (sim/players.js).
function sharedWeek(world, save, day) {
  const living = own(save), { keep } = world.living; wakeUp(world, save, day, skiesOf(world, save), yourFlights(world, save, day - 1));
  living.table = [...living.table, { week: mondayOf(day) / WEEK.length - 1, places: [{ airline: YOU, ...yourWeek(world, save, day) }] }].slice(-keep.tables); living.moves = living.moves.filter((x) => x.day > day - keep.movesDays); tableAgain(save);
}
// What a week of flying leaves on an aircraft. Its big check is done when it is due, and is paid for week by week.
function flown(world, plane, day) {
  const { hours, flights } = flyingOf(world, plane), { body } = kindOf(world, plane), since = Math.round(world.orders.heavyCheck[body] * world.orders.yearDays * DAY), now = momentOn(day); plane.hours += Math.round(hours); plane.cycles += flights; plane.engines = { ...plane.engines, hours: plane.engines.hours + Math.round(hours) }; if (plane.checkedAt + since <= now) plane.checkedAt = now;
}
// The player's own last week, with the seats it sold on others' flights: aircraft, passengers and what was left after every bill.
function yourWeek(world, save, day) {
  const { zone } = airportOf(world, save.airline.home), from = day - WEEK.length, flown = save.flights.filter((f) => f.landed && f.seats && localAt(f.landsAt, zone).day >= from), books = Object.entries(save.books).filter(([d]) => Number(d) >= from && Number(d) < day);
  return { aircraft: save.fleet.length, people: flown.reduce((sum, f) => sum + f.sold, 0) + soldForUs(save, from, day).people, profit: Math.round(books.reduce((sum, [, book]) => sum + Object.values(book).reduce((all, x) => all + x, 0), 0)) };
}
// One day for every airline. Anything that changes who the player's passengers can choose from puts those flights back on sale.
export function liveDay(world, save, at, out) {
  const day = today(world, save, at), living = own(save); if (day <= living.day) return; living.day = day;
  if (inShared(save)) { if (isMonday(day) && day > living.began) sharedWeek(world, save, day); if (isMonday(day)) sellAgainWhere(world, save, day, out); return; }
  if (isMonday(day) && day - living.began > 0) { newWeek(world, save, day); reckon(world, save, day); slimDown(world, save, day); }
  newcomers(world, save, day); comebacks(world, save, day);
  for (const id of inTurn(world, save, day)) { const { sits, first } = sitsOn(world, save, id, day); if (sits) sitDown(world, save, id, day, first); }
  if (isMonday(day)) sellAgainWhere(world, save, day, out);
}
function sellAgainWhere(world, save, day, out) {
  const { living } = save, { noticePercent } = world.living.people, changed = save.routes.filter(({ id }) => { const r = routeCalled(world, id); if (!r) return false; const now = Math.round(othersOn(world, save, r, YOU, day).pull * 100), was = living.sold[id] ?? 0; if (Math.abs(now - was) * 100 <= noticePercent * Math.max(was, 1)) return false; living.sold[id] = now; return true; });
  if (changed.length) out.resell(...changed.map((x) => x.id));
}

// ---- What the player finds on a route ----
// The people who are back, and the other airlines as they really are there: how strongly they draw people, in flights at the usual fare, and how many seats they have.
// How full the others on a route were last week, or null before anyone has flown a whole week there.
export function filledNow(world, save, id) {
  const r = routeCalled(world, id), rows = [...((r && skiesOf(world, save).on.get(r.n)?.values()) ?? [])].map((row) => ({ filled: save.living.airlines[row.id].routes[id]?.filled, seats: [...row.kinds.values()].reduce((sum, k) => sum + k.flights * k.kind.seats, 0) })).filter((x) => x.filled !== undefined), seats = rows.reduce((sum, x) => sum + x.seats, 0);
  return seats ? rows.reduce((sum, x) => sum + x.filled * x.seats, 0) / seats / 100 : null;
}
// How far a route has come back: the people a week there now and once everyone is back, both ways, and whether last week's kind of flying brings them back at full speed. null where nobody is missing.
export function comingBack(world, save, id) {
  const r = isLiving(save) && routeCalled(world, id); if (!r) return null; const { fullFlights } = world.living.people, now = r.people * backOn(world, save.living, r), flights = othersOn(world, save, r, YOU, save.living.day).flights + (yourFlights(world, save, save.living.day).get(r.n)?.flights ?? 0);
  return Math.round(now) < Math.round(r.people) ? { now, all: r.people, flights, fullFlights } : null;
}
export function marketNow(world, save, usual, { from, to }, day) {
  const r = routeCalled(world, routeId(from, to)); if (!r) return { ...usual, rivalFlightsAWeek: 0, rivalsFly: 0, flown: false }; const others = othersOn(world, save, r, YOU, day);
  return { ...usual, peopleAWeek: r.people * backOn(world, save.living, r, day), rivalFlightsAWeek: others.pull / world.demand.rivals.usualTimes, rivalSeatsAWeek: others.seats, rivalsFly: others.flights, flown: others.flights > 0 };
}
