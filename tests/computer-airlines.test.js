// Computer airlines among real players: marked, painted, and out of everything that is only for players.
import test from 'node:test'; import assert from 'node:assert/strict'; import { json, world as raw } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js'; import { act, marketToday } from '../sim/live.js'; import { DAY, HOUR } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js';
import { worldFor } from '../sim/faces.js'; import { cardOf, idFor, meet, metBy, readCard } from '../sim/players.js'; import { airlineOf } from '../sim/airlines.js'; import { roundsOf } from '../sim/ladder.js'; import { isAirline } from '../sim/agreements.js';
import { takeListing, startWeek } from './players-help.js';
const FIRST = Date.UTC(2027, 0, 4), rules = json('data/computer-airlines.json'), base = onlyThoseIn({ ...raw, version: 1, computerAirlines: rules, living: { ...raw.living, on: true }, players: { ...raw.players, on: true } });
const begin = (name, iata, icao, home) => { const w = worldFor(base, null); return bringForward(foundAirline({ name, iata, icao, home, colour: '#07402f' }, FIRST - 2 * DAY, w), w); };
const flying = (name, iata, icao, home, to) => startWeek(base, takeListing(base, begin(name, iata, icao, home), FIRST - 2 * DAY + HOUR), to, 100);
const sent = (s) => ({ ...JSON.parse(JSON.stringify(cardOf(worldFor(base, s), s, FIRST))), rounds: [{ season: 1, round: 1, people: 9000, values: {} }], sent: { 1.1: FIRST + 8 * DAY } });

test('every computer airline is one the game has, with an account of its own that works as a player’s', () => {
  const known = new Set(json('data/airlines.json').airlines.map((x) => x.id)), accounts = rules.airlines.map((x) => x.account);
  for (const x of rules.airlines) { assert.ok(known.has(x.id), x.id); assert.ok(isAirline(`${x.account}-1`), x.account); } assert.equal(new Set(accounts).size, accounts.length);
});
test('a computer airline competes on a route, is marked, and has no part in the season', () => {
  const me = flying('First Air', 'F1', 'FST', 'MEL', 'SYD'), rival = flying('Second Air', 'S1', 'SEC', 'SYD', 'MEL'), [{ id, account }] = rules.airlines, name = idFor(account, rival), card = readCard(base, name, sent(rival));
  assert.equal(card.face.computer, true); assert.equal(card.face.player, undefined); assert.equal(card.face.square, id); assert.deepEqual(card.rounds, []);
  const w = worldFor(base, metBy(base, me, [card])), { save } = act(me, me.advancedTo, w, 'living', (_, copy, out) => meet(w, copy, out, [card])), after = worldFor(base, save);
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, after)); assert.equal(airlineOf(after, name).computer, true);
  assert.ok(marketToday(after, save, 'MEL', 'SYD').rivalFlightsAWeek > marketToday(worldFor(base, me), me, 'MEL', 'SYD').rivalFlightsAWeek);
  assert.ok(roundsOf(after, save, { number: 1 }).every(({ rows }) => rows.every((x) => x.airline !== name)));
});
test('nobody else is taken for a computer airline, whatever their card says', () => {
  const s = flying('Second Air', 'S1', 'SEC', 'SYD', 'MEL'), card = readCard(base, idFor('p1', s), { ...sent(s), computer: true, square: 'bluegum' });
  assert.equal(card.face.player, true); assert.equal(card.face.computer, undefined); assert.equal(card.face.square, undefined); assert.equal(card.rounds.length, 1);
});
