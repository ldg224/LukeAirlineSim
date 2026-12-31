// What a player sets for the whole airline: home, hubs, logo, fleet numbers and travel agents.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave, startOf } from '../sim/airline.js';
import { flightMoney } from '../sim/costs.js';

import { act, advance, daysSince, planFor, startWeek, marketOf } from '../sim/live.js';
import { takeUsed } from '../sim/systems/orders.js';
import { usedOn, usedTerms } from '../sim/aircraft-market.js';
import { swayOf } from '../sim/systems.js';
import { fillWeek } from '../sim/timetable.js';
import { moveHome } from '../sim/systems/company.js';
import { cardOf, idFor, isBeforeStart } from '../sim/players.js';
import { idOf } from '../sim/systems/sisters.js';
import { onlyThoseIn } from '../sim/living.js';
import { worldFor } from '../sim/faces.js';
import { readFileSync } from 'node:fs';
const players = JSON.parse(readFileSync(new URL('../data/players.json', import.meta.url), 'utf8')), shared = onlyThoseIn({ ...world, version: 1, living: { ...world.living, on: true }, players: { ...players, on: true } });
const DAY = 24 * 60 * 60 * 1000, now = Date.UTC(2026, 11, 28, 2), late = Date.UTC(2026, 11, 28, 14), copy = (x) => JSON.parse(JSON.stringify(x));
const blank = (home = 'MEL') => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 5e8 }, version: 1 }), world);
const set = (save, change, at = save.advancedTo) => act(save, at, world, 'company', change), ok = (done) => { assert.equal(done.problem, undefined); return done.save; };
const lease = (save, i, letters) => ok(act(save, save.advancedTo, world, 'orders', (_, s, out) => { const x = usedOn(world, s, save.advancedTo)[i]; return takeUsed(world, s, out, { id: x.id, finance: 'lease', years: usedTerms(world, x)[0].years, letters }, save.advancedTo); }));
const flying = () => { let save = blank(); save = lease(save, 0, 'TSA'); save.fleet[0].at = 'MEL'; const plane = save.fleet[0], ends = ['HBA', 'MEL'], fare = marketOf(world, ...ends).fare(ends[0], now); return ok(startWeek(save, { aircraft: plane.id, legs: fillWeek(planFor(world, plane, save), 'MEL', 'HBA', new Set(), now), fares: { 'HBA-MEL': { ends, fares: [fare, fare] } } }, now, world)); };
const billed = (save) => save.ledger.filter((x) => x.kind === 'bill' && x.bill !== 'crew').map((x) => x.bill);

test('home moves inside the country, keeps the old one as a station, and no day is run twice or missed', () => {
  const save = advance(flying(), now + 3 * DAY, world); for (const to of ['MEL', 'AKL', 'ZZZ']) assert.equal(set(save, (_, s) => moveHome(world, s, to, save.advancedTo)).problem.kind, 'place');
  const moved = ok(set(save, (_, s) => moveHome(world, s, 'PER', save.advancedTo))); assert.equal(moved.airline.home, 'PER'); assert.equal(moved.airline.began, 'MEL'); assert.ok(moved.stations.some((s) => s.iata === 'MEL')); assert.equal(moved.cash, save.cash); assert.ok(isUsableSave(copy(moved), 1, world));
  for (let d = 0; d < 15; d++) assert.equal(daysSince(world, moved, moved.advancedTo + d * DAY), daysSince(world, save, save.advancedTo + d * DAY));
  const until = save.advancedTo + 21 * DAY; // Crew hotels start, because crews now sleep away from home. Every other bill comes as often as before.
  assert.deepEqual(billed(advance(moved, until, world)), billed(advance(save, until, world)));
});
test('an airline is still the same one online after its home moves, however often, and is never taken for one from before the reset', () => {
  const since = Date.parse(players.since), at = since + 5 * 60 * 1000 + 22875, W = worldFor(shared, null), save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'CGK', colour: '#07402f' }, at, W), W);
  const who = (s) => [idFor('someone', s), idOf(s), cardOf(worldFor(W, s), s, at + DAY).founded, isBeforeStart(W, startOf(s))], move = (s, to) => ok(act(s, at + DAY, W, 'company', (_, x) => moveHome(W, x, to, at + DAY))), bali = move(save, 'DPS'), back = move(copy(bali), 'CGK');
  assert.ok(bali.foundedAt < since, 'its clock did move'); assert.equal(who(save)[3], false); assert.deepEqual(who(bali), who(save)); assert.deepEqual(who(back), who(save)); assert.ok(isUsableSave(copy(bali), 1, W)); assert.ok(!isUsableSave({ ...bali, startedAt: 'x' }, 1, W));
});
test('home cannot move while the two places have different dates', () => { const save = advance(blank(), late, world); assert.equal(set(save, (_, s) => moveHome(world, s, 'PER', late)).problem.kind, 'day'); });
test('new aircraft are numbered the way the player chose, and the others keep theirs', () => {
  let save = lease(blank(), 0, 'TSA'); assert.equal(save.fleet[0].number, undefined); save = ok(set(save, (mine) => { mine.numbers = { id: 'code' }; })); save = lease(save, 1, 'TSB'); save = lease(save, 2, 'TSC');
  assert.deepEqual(save.fleet.map((a) => a.number), [undefined, 'T7-01', 'T7-02']); save = lease(ok(set(save, (mine) => { mine.numbers = { id: 'own', start: 'much too long' }; })), 3, 'TSD'); assert.equal(save.fleet[3].number, undefined);
});
test('without travel agents tickets cost less to sell and fewer people choose us, most of all overseas', () => {
  const save = flying(), alone = ok(set(save, (mine) => { mine.noAgents = true; })), craft = planFor(world, save.fleet[0], save).craft, flight = { plane: save.fleet[0], craft, number: 101, from: 'MEL', to: 'HBA', km: 600, abroad: false, hours: 1.2, leavesAt: now, day: 20000, by: { economy: 100 } };
  const cost = (s) => flightMoney(world, s, flight, 100, 15000).spent.selling, pull = (s, to) => swayOf(world, s, { from: 'MEL', to, day: 20000, at: now, craft }).times; assert.ok(cost(alone) > 0 && cost(alone) < cost(save)); assert.ok(pull(alone, 'HBA') < pull(save, 'HBA')); assert.ok(pull(alone, 'AKL') / pull(save, 'AKL') < pull(alone, 'HBA') / pull(save, 'HBA'));
});
test('a save with a bad logo, hub or number is refused', () => {
  const save = blank(), logo = 'data:image/png;base64,AAAA', opens = ({ logo: pic, ...more }) => isUsableSave({ ...save, airline: { ...save.airline, ...(pic ? { logo: pic } : {}) }, company: { ...save.company, ...more } }, 1, world); assert.ok(opens({ logo, hubs: ['MEL', 'HBA'], numbers: { id: 'year' }, about: 'Hello' }));
  for (const bad of [{ logo: 'https://example.com/a.png' }, { logo: 'data:image/svg+xml;base64,AAAA' }, { logo: `${logo}" onerror="x` }, { logo: logo + 'A'.repeat(world.airlineRules.logoMost) }, { hubs: ['ZZZ'] }, { numbers: { id: 'no' } }, { about: 7 }]) assert.ok(!opens(bad));
});
