// While You Were Away covers all of the time away, and pages that show the same days show the same money.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world, json } from './load.js';
import { foundAirline } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { craftOf } from '../sim/fleet.js';
import { plannerFor, fillWeek } from '../sim/timetable.js';
import { advance, inSteps, startWeek, marketOf } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { routeResults } from '../sim/routes.js';
import { inTurns } from '../app/catch-up.js';
import { forward, today, profitByDay, dayOf } from '../sim/summary.js';
import { DAY, HOUR } from '../sim/clock.js';

const add = (list, value) => list.reduce((total, x) => total + value(x), 0), began = Date.UTC(2026, 11, 26, 2), zone = 'Australia/Sydney', reload = (x) => JSON.parse(JSON.stringify(x));
// All the time away at once.
const goForward = (...from) => { const steps = forward(...from, Infinity); for (;;) { const { done, value } = steps.next(); if (done) return value; } };
// An airline whose aircraft has to fly empty to Sydney before its first real flight.
function flying(from = 'SYD', to = 'MEL') {
  const offer = world.leases.offers.find((o) => o.at !== from), save = leaseAircraft(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: from, colour: '#07402f' }, began, { economy: world.economy, version: 1 }), offer, 'VH-TST', began, world.leases);
  const legs = fillWeek(plannerFor(world, craftOf(world, save.fleet[0])), from, to, new Set(), began), id = routeId(from, to), ends = id.split('-'), fares = { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), began)) } };
  const { save: next, problem } = startWeek(save, { aircraft: 1, legs, fares }, began, world); assert.equal(problem, undefined); return next;
}

test('the report covers the whole time away, however long it was', () => {
  const start = flying(), left = began + 3 * HOUR;
  for (const days of [2, 28, 40, 100]) {
    const now = left + days * DAY, { save, report } = goForward(reload(start), left, now, world), straight = advance(reload(start), now, world);
    assert.deepEqual(save, straight, `${days} days: the airline is the same as if it had been moved forward at once`);
    const paid = -add(report.bills, (b) => b.amount), flown = straight.cash - advance(reload(start), left, world).cash + paid;
    assert.equal(report.profit, flown, `${days} days: flight profit and bills add up to the change in cash`);
    const totals = [...straight.days.filter((d) => d.seats), ...straight.flights.filter((f) => f.landed && f.seats).map((f) => ({ flights: 1, sold: f.sold }))];
    assert.equal(report.landed, add(totals, (d) => d.flights), `${days} days: flights`); assert.equal(report.passengers, add(totals, (d) => d.sold), `${days} days: passengers`);
    assert.ok(report.best.profit > 0 && report.worst.lateMinutes >= world.flying.lateAfterMinutes);
  }
});
test('going a stretch at a time gives the same airline and the same report as going at once', async () => {
  const start = flying(), left = began + 3 * HOUR, now = left + 40 * DAY, { ui } = json('config/settings.json'), busy = { ...ui, catchUpWorkMs: 0 }, heard = [];
  const once = goForward(reload(start), left, now, world), parts = await inTurns(forward(reload(start), left, now, world, ui.catchUpHours * HOUR), { ui: busy, tell: (at) => heard.push(at) });
  assert.deepEqual(parts, once); assert.ok(heard.length >= 40 && heard.every((at, i) => at <= now && (!i || at > heard[i - 1])), 'it says how far it has come, always further');
  assert.deepEqual(await inTurns(inSteps(reload(start), now, world, ui.catchUpHours * HOUR), { ui: busy }), advance(reload(start), now, world));
  let tries = 3; const before = reload(start), stopped = await inTurns(inSteps(before, now, world, HOUR), { ui: busy, still: () => (tries -= 1) > 0 });
  assert.equal(stopped, undefined, 'it stops when something else changed the airline'); assert.deepEqual(before, start, 'and leaves the airline it was given as it was');
});
test('a flight without passengers is named, and never counted as a flight landed or as late', () => {
  const start = flying(), [first] = start.flights.filter((f) => !f.seats); assert.ok(first, 'the aircraft has to get to its route');
  const landed = first.landsAt + HOUR / 2, { save, report } = goForward(start, began, landed, world), day = today(save, landed, zone, world.flying.lateAfterMinutes);
  assert.equal(report.landed, 0); assert.equal(report.passengers, 0); assert.equal(report.empty.length, 1); assert.equal(report.best, null); assert.ok(report.profit < 0); assert.equal(report.profit, save.flights.find((f) => f.id === first.id).profit);
  assert.equal(day.landed, 0); assert.equal(day.empty, dayOf(first.landsAt, zone) === dayOf(landed, zone) ? 1 : 0); assert.equal(day.left, 0); assert.equal(day.onTime, null);
});
test('the routes page and the dashboard agree on the last seven days', () => {
  const start = flying();
  for (const days of [1, 6, 28]) {
    const now = began + days * DAY, save = advance(reload(start), now, world), bars = add(profitByDay(save, now, zone, 7), (d) => d.profit);
    assert.equal(add([...save.routes.map((r) => r.id), undefined], (id) => routeResults(save, id, now, 7, zone).profit), bars, `${days} days`);
  }
});
test('places are called what is on the ticket', () => {
  const city = (iata) => airportOf(world, iata).city;
  assert.deepEqual(['KUL', 'NTL', 'MCY', 'SUV', 'NLK', 'KNO', 'ILO', 'DJJ', 'XCH', 'CRK', 'GUM'].map(city), ['Kuala Lumpur', 'Newcastle', 'Sunshine Coast', 'Suva', 'Norfolk Island', 'Medan', 'Iloilo', 'Jayapura', 'Christmas Island', 'Clark', 'Guam']);
  const named = json('data/airports.json').filter((a) => a.city && a.size === 'large').map((a) => `${a.city}, ${a.country}`), twice = named.filter((x, i) => named.indexOf(x) !== i);
  assert.ok(twice.every((x) => ['Bangkok, TH', 'Jakarta, ID', 'Yogyakarta, ID', 'Melbourne, AU', 'Buenos Aires, AR', 'São Paulo, BR', 'Seoul, KR', 'Osaka, JP', 'London, GB', 'Tokyo, JP', 'Paris, FR', 'Beijing, CN', 'Istanbul, TR', 'Shanghai, CN', 'Chengdu, CN', 'Tehran, IR', 'Taipei, TW', 'Moscow, RU', 'Rome, IT', 'Goa, IN', 'Washington, US', 'Houston, US', 'New York, US', 'Milan, IT', 'Mexico City, MX', 'Chicago, US', 'Rio de Janeiro, BR', 'Tenerife, ES'].includes(x)), twice.join());
});
