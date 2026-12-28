// Aircraft a player hands back or sells: they go on the shared Used Market for everybody.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance } from '../sim/live.js'; import { DAY, HOUR } from '../sim/clock.js';
import { onlyThoseIn } from '../sim/living.js'; import { YOU } from '../sim/living-skies.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, idFor, meet, metBy, readCard } from '../sim/players.js';
import { takeNow } from '../sim/systems/market.js'; import { giveUp } from '../sim/systems/orders.js'; import { claimName, claimedId, isGivenId } from '../sim/shared-market.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY;
const begin = (iata, home) => { const w = worldFor(base, null); return bringForward(foundAirline({ name: `Air ${iata}`, iata, icao: `X${iata[0]}R`, home, colour: '#07402f' }, T, w), w); };
const run = (save, now, job) => { const w = worldFor(base, save), done = act(save, now, w, 'market', (_, copy, out) => job(w, copy, out, now)); assert.equal(done.problem, undefined); return done.save; };
const buy = (save, id, now) => run(save, now, (w, copy, out) => takeNow(w, copy, out, { id, kind: 'lease' }, now)), handBack = (save, now) => run(save, now, (w, copy, out) => giveUp(w, copy, out, save.fleet[0].id, now));
const card = (save, uid, now, change = (x) => x) => readCard(base, idFor(uid, save), change(JSON.parse(JSON.stringify({ ...cardOf(worldFor(base, save), save, now), sent: {} }))));
const meets = (save, uid, cards, now, more = []) => { const w = worldFor(base, metBy(base, save, cards)); return act(save, now, w, 'living', (_, copy, out) => meet(w, copy, out, cards, { id: idFor(uid, save), taken: [wanted.id, ...more] })).save; };
const first = begin('A1', 'BNE'), wanted = first.market.list.find((x) => !x.held), had = buy(first, wanted.id, T + HOUR), back = handBack(had, T + 2 * HOUR), offered = (s) => s.market.list.find((x) => x.registration === wanted.registration);

test('one handed back is for sale to everybody, the same for all', () => {
  assert.equal(back.fleet.length, 0); const c = card(back, 'a', T + 2 * HOUR); assert.equal(c.gave.length, 1); assert.equal(c.gave[0].past.at(-1).airline, idFor('a', back));
  const b = meets(begin('B1', 'PER'), 'b', [c], T + 3 * HOUR), d = meets(begin('C1', 'SYD'), 'd', [c], T + 3 * HOUR), x = offered(b); assert.ok(x && isGivenId(x.id)); assert.equal(x.at, had.fleet[0].at); assert.deepEqual({ ...offered(d), past: 0 }, { ...x, past: 0 }); assert.equal(claimedId(base, claimName(base, x)), x.id); assert.match(claimName(base, x), /^[a-z0-9]{1,20}-[0-9]{1,6}$/);
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(b)), 1, worldFor(base, b))); const own = meets(back, 'a', [], T + 3 * HOUR); assert.equal(offered(own).id, x.id); assert.equal(offered(own).past.at(-1).airline, YOU);
  const got = buy(b, x.id, T + 4 * HOUR); assert.equal(got.fleet[0].registration, wanted.registration); assert.equal(offered(meets(got, 'b', [c], T + 5 * HOUR)), undefined);
});
test('once somebody has it, or its time is up, it is gone', () => {
  const c = card(back, 'a', T + 2 * HOUR), b = meets(begin('B1', 'PER'), 'b', [c], T + 3 * HOUR), { id } = offered(b); assert.equal(offered(meets(b, 'b', [c], T + 4 * HOUR, [id])), undefined);
  assert.ok(offered(advance(b, T + 20 * DAY, worldFor(base, b)))); assert.equal(offered(advance(b, T + 30 * DAY, worldFor(base, b))), undefined);
});
test('a made-up one harms nobody', () => {
  const now = T + 2 * HOUR, one = (more) => card(back, 'a', now, (x) => ({ ...x, gave: [{ ...x.gave[0], ...more }] })).gave;
  assert.equal(one({}).length, 1); for (const wrong of [{ id: 'one-3' }, { id: '<b>' }, { place: 'XXX' }, { when: 'x' }, { type: 'x' }, { hours: 1e99 }, { engines: null }]) assert.equal(one(wrong).length, 0, JSON.stringify(wrong));
  assert.equal(card(back, 'a', now, (x) => ({ ...x, gave: 'x' })).gave.length, 0); assert.equal(one({ past: [{ airline: '<b>', until: 1 }] })[0].past.length, 0);
  const later = one({ when: now + 9 * DAY }); assert.equal(offered(meets(begin('B1', 'PER'), 'b', [{ ...card(back, 'a', now), gave: later }], now)), undefined);
});
