// The plug-in points: a made-up part of the airline uses every one of them at once, and must end the same however the game is played.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world as real } from './load.js';
import { marketing } from '../sim/systems/marketing.js';
import { orders } from '../sim/systems/orders.js';
import { systems, wordsFor } from '../sim/systems.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf, billsDue, nextMidnight } from '../sim/live.js';
import { forecast } from '../sim/routes.js';
import { airportOf, routeId } from '../sim/demand.js';
import { chance } from '../sim/chance.js';
import { HOUR, DAY } from '../sim/clock.js';

const world = real, add = (list, value) => list.reduce((n, x) => n + value(x), 0), roll = (save, name) => chance(`${save.seed}:test:${name}`, world.chance);
// Marketing for the test: it wins people over a little more each day, costs money each week, wears aircraft out and grounds them, moves one day's fare and tells the player about it.
Object.assign(marketing, {
  fill: (_, save, mine) => mine ?? { pull: 1, hours: {}, landed: 0, seen: [] }, usable: (_, mine) => mine.pull > 0,
  daily: (w, save, at, out) => { const mine = save.marketing; mine.pull *= 1.004; if (out.day % 3 === 0) out.resell(); if (out.day % 5 === 0 && out.canPay(1000)) out.pay('marketing', 1000.4); if (out.day === 11) out.tell('launch', { pull: mine.pull }); if (mine.hours[1] > 60) { mine.hours[1] = 0; mine.shed = { until: at + 9 * HOUR }; } },
  bills: (_, save, at, day) => (day % 7 === 0 ? [{ bill: 'wages', amount: 100 + save.marketing.landed }] : []),
  left: (_, save, f) => { save.marketing.hours[f.aircraft] = (save.marketing.hours[f.aircraft] ?? 0) + (f.landsAt - f.leavesAt) / HOUR; },
  landed: (_, save, f, out) => { save.marketing.landed += 1; if (save.marketing.landed % 40 === 0) { save.marketing.pull *= 0.97; out.resell(f.route); } },
  changed: (_, save, what) => { save.marketing.seen.push(what.kind); },
  sway: (_, save, { at }) => ({ pay: at % 2 ? 1 : 3, times: save.marketing.pull }),
  market: (_, save, market, { day }) => ({ ...market, rivalFlightsAWeek: market.rivalFlightsAWeek * (day % 9 === 0 ? 0.5 : 1) }),
  fare: (_, save, route, from, day, fare) => (day % 10 === 0 ? fare + 25 : fare),
  earns: (_, save, f, sold) => ({ extras: 5 * sold }), costs: (_, save, f) => ({ crew: 40 * f.hours, marketing: 3 }), replaces: ['extras', 'crew'],
  holds: (_, save, plane, f) => { const x = roll(save, f.id), { shed } = save.marketing; return plane.id === 1 && shed?.until > f.leavesAt ? { until: shed.until, why: 'In the Hangar' } : x < 0.02 ? { cancel: 'No Pilots' } : x < 0.05 ? { until: f.leavesAt + 50 * 60000, why: 'Fault' } : null; },
  tells: { launch: (_, save, note, fmt) => ({ title: 'Launched', text: fmt(note.pull), page: 'marketing' }) },
});
// Orders for the test: a second aircraft turns up by itself, and leaves again.
Object.assign(orders, { daily: (w, save, at, out) => { const offer = w.leases.offers.find((o) => o.id === 'atr72-chc'); if (out.day === 6) save.fleet.push({ id: save.nextAircraftId++, offer: offer.id, registration: 'VH-NEW', leasedAt: at, deposit: 0, weekly: 7000, at: offer.at }); if (out.day === 30) save.fleet = save.fleet.filter((a) => a.registration !== 'VH-NEW'); } });

const week = (save, plane, from, to, now) => { const id = routeId(from, to), ends = id.split('-'); return { aircraft: plane.id, legs: fillWeek(planFor(world, plane, save), from, to, new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), now), fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) } } }; };
const begun = Date.UTC(2027, 8, 9, 21), reload = (s) => JSON.parse(JSON.stringify(s));
function open() { const save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, begun, { economy: world.economy, version: 1 }), world); return leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', begun, world.leases); }
const things = [
  { day: 0.2, do: (s, now) => startWeek(s, week(s, s.fleet[0], 'MEL', 'HBA', now), now, world) },
  { day: 7.4, do: (s, now) => startWeek(s, week(s, s.fleet.find((a) => a.registration === 'VH-NEW'), 'CHC', 'WLG', now), now, world) },
  { day: 13.77, do: (s, now) => act(s, now, world, 'marketing', (mine, save, out) => { mine.pull += 0.1; out.pay('marketing', 5000); out.receive('loans', 9000); out.resell(); }) },
  { day: 21.3, do: (s, now) => act(s, now, world, 'orders', (_, save) => { save.fleet[0].registration = 'VH-TSZ'; }) },
];
function play(hop) {
  let save = open(); const go = (until) => { while (save.advancedTo < until) { save = advance(save, hop ? Math.min(until, save.advancedTo + hop()) : until, world); if (hop) save = reload(save); } };
  for (const x of things) { const now = begun + Math.round(x.day * DAY); go(now); const done = x.do(save, now); assert.equal(done.problem, undefined, `day ${x.day}`); save = done.save; }
  go(begun + 42 * DAY); return reload(save);
}
const once = play();

test('one long step and many short ones end the same, with every hook in use', () => {
  let i = 0; const luck = () => chance(`hop/${i++}`, world.chance);
  assert.deepEqual(play(() => 1 + Math.floor(luck() ** 3 * 3 * DAY)), once); assert.deepEqual(play(() => 5 * HOUR + 1), once);
});
test('everything a part does shows up in the save, and the money adds up', () => {
  assert.equal(add(once.ledger, (x) => x.amount), once.cash); assert.ok(isUsableSave(once, 1, world));
  const why = new Set(once.cancelled.map((f) => f.why)); for (const x of ['No Pilots', world.flying.cancelled.away]) assert.ok(why.has(x), x);
  for (const kind of ['aircraft-joined', 'route-opened', 'aircraft-left', 'route-closed', 'cancelled']) assert.ok(once.marketing.seen.includes(kind), kind);
  assert.ok(once.flights.some((f) => f.why === 'Fault' && f.lateMinutes >= 50)); assert.ok(!once.fleet.some((a) => a.registration === 'VH-NEW') && !once.timetables.some((t) => t.aircraft === 2) && !once.flights.some((f) => f.aircraft === 2 && !f.left));
  assert.deepEqual(once.ledger.filter((x) => x.bill === 'loans').map((x) => [x.kind, x.amount]), [['income', 9000]]); assert.ok(once.ledger.some((x) => x.bill === 'wages') && once.ledger.some((x) => x.bill === 'marketing' && x.amount === -1000));
  for (const f of once.flights.filter((x) => x.landed)) assert.equal(add(Object.values(f.money), (x) => x), f.profit, f.id);
  assert.equal(add(Object.values(once.books).flatMap((b) => Object.values(b)), (x) => x), add(once.ledger.filter((x) => x.kind === 'flight'), (x) => x.amount), 'the books hold every flight');
  const flight = once.flights.find((f) => f.landed && f.sold); assert.equal(flight.money.extras, 5 * flight.sold, 'the estimate has gone'); assert.equal(flight.money.marketing, -3);
  const note = once.notes.find((x) => x.kind === 'launch'); assert.deepEqual(wordsFor(world, once, note, (x) => x.toFixed(2)), { title: 'Launched', text: note.pull.toFixed(2), page: 'marketing' });
});
test('bills to come are the bills that get paid', () => {
  const now = once.advancedTo, due = billsDue(world, once, now, now + 7 * DAY); assert.ok(due.some((x) => x.system === 'marketing' || x.bill === 'wages'));
  for (const { at, bill } of due) { assert.equal(nextMidnight(world, once, at - 1), at); assert.ok(advance(once, at, world).ledger.some((x) => x.at === at && x.bill === bill), bill); }
});
test('forecasts use the same money and the same passengers as real flights', () => {
  const { save } = { save: once }, [t] = save.timetables, id = save.routes[0].id, f = forecast(world, save, { aircraft: 1, legs: t.legs, fares: { [id]: save.routes[0] } }, id, save.advancedTo);
  assert.ok(Math.abs(f.made.extras - 5 * f.sold) < 1e-6); assert.ok(f.sums.marketing > 0 && Math.abs(f.sums.marketing - 3 * f.flights) < 1e-6); assert.ok(Math.abs(add(Object.values(f.made), (x) => x) - add(Object.values(f.sums), (x) => x) - f.profit) < 1e-6);
});
test('a change that breaks something changes nothing', () => {
  assert.equal(act(once, once.advancedTo, world, 'marketing', () => ({ problem: 'no' })).save, once);
  const flying = advance(once, once.flights.find((f) => !f.left && f.known !== false && f.seats).leavesAt + HOUR, world);
  if (flying.flights.some((f) => f.left && !f.landed)) assert.equal(act(flying, flying.advancedTo, world, 'orders', (_, save) => { save.fleet = []; }).problem.kind, 'flying');
});
test('no part shares its name with something the save already keeps', () => {
  const core = Object.keys(foundAirline({ name: 'x', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, 1, { economy: world.economy, version: 1 })); for (const [id] of systems()) assert.ok(!core.includes(id) && id !== 'service', id);
});
