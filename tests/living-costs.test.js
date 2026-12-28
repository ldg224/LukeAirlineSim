// The quick sums the other airlines go by, held against the game's own: they must pay what the player would for the same flight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { bringForward, foundAirline } from '../sim/airline.js';
import { airportOf, likelySold } from '../sim/demand.js';
import { freightOn as gameFreight } from '../sim/cargo.js';
import { flightMoney, total } from '../sim/costs.js';
import { advance, marketOf, planFor, startWeek } from '../sim/live.js';
import { cabinsOn } from '../sim/seating.js';
import { fillWeek } from '../sim/timetable.js';
import { cleaningCost, seatsPerHour } from '../sim/cabin-care.js';
import { flownNow, limitsFlown } from '../tools/living-routes.mjs';
import { DAY, WEEK } from '../sim/clock.js';
import { careOn, classesOn, cleansFor, enginesHour, filled, flightOn, freightOn, fuelPrice, kindOf, moreCrew, officeFor, reaches, routesOf, sellOn, usualFare, weeklyFor } from '../sim/living-costs.js';

const START = Date.UTC(2027, 0, 4), save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, START, world), world), { routes } = routesOf(world);
const kinds = world.cabin.starts.map((s) => kindOf(world, { type: s.aircraft, came: s.id, engines: world.aircraftMarket.types.find((t) => t.id === s.aircraft).engines[0], built: START, checkedAt: START, hours: 0, cycles: 0 }));
// Every cabin there is, each on routes spread over the whole region, so every type, length of flight and country comes up.
const pairs = kinds.flatMap((kind, i) => { const able = routes.filter((r) => reaches(world, kind, r)), each = 8; return Array.from({ length: Math.min(each, able.length) }, (_, j) => ({ kind, r: able[(i * 31 + Math.floor((j * able.length) / each)) % able.length] })); });
const close = (mine, game, by, words) => assert.ok(Math.abs(mine - game) <= by, `${words}: ${mine.toFixed(4)}, and the game says ${game.toFixed(4)}`);
// The game's money for one flight, as the average of both ways.
const both = ({ kind, r }, by, what) => [0, 1].reduce((sum, x) => { const [from, to] = x ? [...r.ends].reverse() : r.ends, people = Object.values(by).reduce((a, n) => a + n, 0); return sum + what(flightMoney(world, save, { plane: kind.plane, craft: kind.craft, number: 1, from, to, km: r.km, abroad: r.abroad, hours: flightOn(world, kind, r).hours, leavesAt: START, by }, people, 0), airportOf(world, from)) / 2; }, 0);

test('the routes in the file are the ones flown today: if this fails, run node tools/living-routes.mjs', async () => { const now = await flownNow(world); assert.deepEqual(routes.map((r) => r.id), now); assert.deepEqual(world.livingRoutes.flown, await limitsFlown(world, now)); assert.ok(routes.every((r) => r.people > 0 && r.market.peopleAWeek === marketOf(world, ...r.ends).peopleAWeek)); });
test('an empty flight costs exactly what it costs the player, for every cabin there is', () => {
  assert.ok(pairs.length > 1500);
  for (const p of pairs) { const f = flightOn(world, p.kind, p.r), game = both(p, {}, ({ spent }) => total(spent)) - gameFreight(world, save, { craft: p.kind.craft, from: p.r.ends[0], to: p.r.ends[1], km: p.r.km }, 0).handling; const engines = f.hours * enginesHour(world, p.kind, START, START); close((f.fixed + engines + f.fuelKg * fuelPrice(world, START) + moreCrew(world, p.kind, p.r, world.service.usual) * f.hours * world.personnel.groups.crew.perHour * world.economy.costTimes.crew) / game, 1, 1e-9, `${p.kind.key} on ${p.r.id}`); }
});
test('a full aircraft brings in what it does for the player besides its fares', () => {
  const money = ({ made, spent }) => made.extras - spent.service - spent.selling - spent.airports, crowd = 1e6;
  for (const p of pairs) { const { kind, r } = p, game = both(p, Object.fromEntries(kind.classes.map((c) => [c.id, c.seats])), money) - both(p, {}, money), mine = sellOn(world, kind, r, world.service.usual, crowd, 0, START); close(mine.sold, kind.seats, 1e-6, kind.key); close(mine.made / kind.seats, game / kind.seats, 0.35, `${kind.key} on ${r.id}`); }
});
test('the same share of people want each class, at the same number of usual fares', () => {
  for (const { kind, r } of pairs) { const game = cabinsOn(world, save, kind.craft, r.id, usualFare(world, r, START)), mine = classesOn(world, kind, r, world.service.usual).list; assert.deepEqual(mine.map((c) => c.id), game.map((c) => c.id)); mine.forEach((c, i) => { close(c.share, game[i].share, 0.003, `${kind.key} ${c.id} on ${r.id}`); close(c.times, game[i].fare / usualFare(world, r, START), 0.02, `${kind.key} ${c.id} on ${r.id}`); }); }
});
test('seats fill as they do for the player over a week of busy and quiet days', () => {
  for (const want of [10, 60, 100, 130, 150, 170, 200, 300, 700]) { const game = WEEK.reduce((sum, d) => sum + likelySold(world, 150, want * world.demand.weekdayTimes[d]), 0) / WEEK.length; close(filled(world, 150, want), game, 0.6, `${want} people for 150 seats`); }
});
test('freight pays the same when the same number of flights share it, and fares are the usual ones', () => {
  for (const [i, { kind, r }] of pairs.entries()) { const some = Math.round((kind.seats * (i % 5)) / 4);
    const game = gameFreight(world, save, { craft: kind.craft, from: r.ends[0], to: r.ends[1], km: r.km }, some), theirs = r.today / 2; close(freightOn(world, kind, r, some, 1 + theirs), game.sales - game.handling, 0.01, `${kind.key} on ${r.id}`);
    const m = marketOf(world, ...r.ends); close(usualFare(world, r, START), r.ends.reduce((sum, x) => sum + m.fare(airportOf(world, x), START), 0) / 2, 0.01, r.id);
  }
});
test('five weeks flown for real, with every bill, come to what the quick sums say', () => {
  const years = 10, built = START - years * 365 * DAY, type = 'a320-200', ends = ['ADL', 'MEL'], weeks = 5, plane = { id: 1, type, came: world.cabin.starts.find((s) => s.aircraft === type).id, engines: world.aircraftMarket.types.find((t) => t.id === type).engines[0], built, hours: 25000, cycles: 14000, checkedAt: START - 200 * DAY, registration: 'VH-TSA', leasedAt: START, deposit: 0, weekly: 0, at: ends[0], lease: { until: START + years * 365 * DAY } };
  let now = bringForward({ ...structuredClone(save), nextAircraftId: 2, fleet: [plane], cash: 1e8 }, world); const market = marketOf(world, ...ends), legs = fillWeek(planFor(world, plane, now), ...ends, new Set(), START);
  now = advance(startWeek(now, { aircraft: 1, legs, fares: { 'ADL-MEL': { ends, fares: ends.map((c) => market.fare(airportOf(world, c), START)) } } }, START, world).save, START + (weeks + 1) * 7 * DAY, world);
  const from = now.advancedTo - 4 * 7 * DAY, at = now.advancedTo - 2 * 7 * DAY, flown = now.flights.filter((f) => f.landed && f.landsAt > from), real = (flown.reduce((sum, f) => sum + total(f.money), 0) + now.ledger.filter((x) => x.at > from && x.kind === 'bill').reduce((sum, x) => sum + x.amount, 0)) / 4;
  const kind = kindOf(world, plane), r = routesOf(world).byId.get('ADL-MEL'), f = flightOn(world, kind, r), n = flown.length / 4, them = r.today * world.demand.rivals.usualTimes, one = sellOn(world, kind, r, world.service.usual, r.people / (n * world.demand.rivals.usualTimes + them), usualFare(world, r, at), at);
  const week = weeklyFor(world, kind, n * f.hours, n, years), mine = n * (one.made + freightOn(world, kind, r, one.sold, (n + r.today) / 2) - f.fixed - f.hours * enginesHour(world, kind, built, at) - f.fuelKg * fuelPrice(world, at)) - week.wages - week.checks - officeFor(world, ends);
  assert.ok(Math.abs(mine / real - 1) < 0.05, `${Math.round(mine)} a week, and the game really made ${Math.round(real)}`);
});
test('an airline pays for new seats and for its own way of cleaning, and its passengers feel both', () => {
  const type = 'a320-200', kind = kinds.find((k) => k.type === type), r = routes.find((x) => x.id === 'ADL-MEL'), start = world.cabin.starts.find((s) => s.aircraft === type), { hours } = flightOn(world, kind, r);
  for (const [style, clean] of Object.entries(world.cabinCare.byStyle)) {
    const level = world.cabinCare.cleaning.find((x) => x.id === clean), { cost } = seatsPerHour(world, type, start, level); assert.ok(Math.abs(careOn(world, kind, r, style) - (hours * cost + cleaningCost(world, level, kind.seats, hours))) < 1e-6, style);
    const more = cleansFor(world, kind, r, style); assert.ok(level.takes === 1 ? more === 0 : level.takes > 1 ? more > 0 : more <= 0, style);
  }
});
