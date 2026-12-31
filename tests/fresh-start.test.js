// Everyone starts again together: an airline from before that moment can't be opened or seen, and one from after it can.
import test from 'node:test'; import assert from 'node:assert/strict'; import { json, world as raw } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { worldFor } from '../sim/faces.js'; import { onlyThoseIn } from '../sim/living.js'; import { cardOf, readCard } from '../sim/players.js'; import { isFromBefore, openBackup } from '../app/sisters.js';
const { since } = json('data/players.json'), START = Date.parse(since), w = onlyThoseIn({ ...raw, version: 1, computerAirlines: json('data/computer-airlines.json'), living: { ...raw.living, on: true }, players: { ...raw.players, on: true, since }, settings: json('config/settings.json') });
const begin = (at) => { const x = worldFor(w, null); return bringForward(foundAirline({ name: 'First Air', iata: '0Z', icao: 'FTZ', home: 'LHR', colour: '#07402f' }, at, x), x); }, sent = (s, at) => JSON.parse(JSON.stringify(cardOf(worldFor(w, s), s, at)));

test('an airline from before is recognised, kept from opening, and nobody sees its card', () => {
  const old = begin(START - 1), fresh = begin(START); for (const s of [old, fresh]) assert.ok(isUsableSave(s, 1, w)); assert.equal(isFromBefore(w, old), true); assert.equal(isFromBefore(w, fresh), false);
  assert.equal(readCard(w, `p1-${START - 1}`, sent(old, START)), null); assert.ok(readCard(w, `p1-${START}`, sent(fresh, START)));
  assert.throws(() => openBackup(w, JSON.stringify(old)), (error) => error.isOld === true); assert.equal(openBackup(w, JSON.stringify(fresh)).length, 1);
});
