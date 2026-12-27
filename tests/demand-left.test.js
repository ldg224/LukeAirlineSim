import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { airline, week, start } from './made-up.js';
import { demandLeft } from '../sim/demand-left.js';
import { forecast } from '../sim/routes.js';
import { marketOf } from '../sim/live.js';
import { routeId } from '../sim/demand.js';

const now = Date.UTC(2027, 4, 12, 21), id = routeId('MEL', 'HBA'), close = (a, b) => Math.abs(a - b) < 1e-6;
const empty = airline('MEL', [world.leases.offers[0].id, world.leases.offers[0].id], now);
const plan = week(empty, 1, 'MEL', 'HBA', now, { trips: 1 }), planned = (legs, fares = plan.fares, save = empty) => demandLeft(world, save, id, now, { timetables: [{ aircraft: 1, legs }], fares });

test('before anything is flown, the whole market is there, and only part of it can be won with a flight a day', () => {
  const { km, ways } = demandLeft(world, empty, id, now), market = marketOf(world, 'MEL', 'HBA');
  assert.equal(km, market.km); assert.deepEqual(ways.map((w) => `${w.from}-${w.to}`).sort(), ['HBA-MEL', 'MEL-HBA']);
  for (const w of ways) { assert.equal(w.yours, 0); assert.ok(w.left > 0 && w.left < w.people); assert.ok(close(w.left, w.first), 'the bar starts full'); assert.ok(close(w.cabins.reduce((n, c) => n + c.people, 0), w.people), 'the cabins add up'); assert.ok(w.people > 0); }
});
test('a flight takes people off what is left, and more flights take more', () => {
  const none = demandLeft(world, empty, id, now), one = planned(plan.legs), some = planned(plan.legs.map((x) => ({ ...x, days: x.days.slice(0, 2) })));
  for (const [i, w] of one.ways.entries()) {
    assert.ok(w.yours > 0 && w.left < none.ways[i].left, 'fewer are left');
    assert.ok(some.ways[i].left > w.left, 'fewer days take fewer people');
    for (const c of w.cabins) assert.ok(c.left >= 0 && c.yours >= 0);
  }
});
test('a dearer fare carries fewer people and the number moves with it', () => {
  const usual = planned(plan.legs), dear = planned(plan.legs, { [id]: { ...plan.fares[id], fares: plan.fares[id].fares.map((v) => v * 2) } });
  for (const [i, w] of dear.ways.entries()) { assert.ok(w.yours < usual.ways[i].yours); assert.ok(w.people < usual.ways[i].people, 'and fewer travel at all'); }
});
test('fares may be given by airport code, and a started week counts without a plan', () => {
  const { ends, fares } = plan.fares[id], byCode = planned(plan.legs, Object.fromEntries(ends.map((c, i) => [c, fares[i]])));
  assert.deepEqual(byCode, planned(plan.legs));
  const flying = start(empty, plan, now);
  assert.deepEqual(demandLeft(world, flying, id, now), demandLeft(world, flying, id, now, { timetables: flying.timetables }));
  assert.ok(demandLeft(world, flying, id, now).ways.every((w) => w.yours > 0));
});
test('what the airline carries is what the forecast says it sells', () => {
  const sold = forecast(world, empty, plan, id, now), found = planned(plan.legs);
  assert.ok(close(found.ways[0].yours + found.ways[1].yours, sold.sold - sold.changing), 'the same rules, so the same people');
});
// A route nobody else flies: once our flights have a seat for everyone, another flight has nobody new to carry.
test('where our flights already take everyone, the demand is used up, though the market is still there', () => {
  const short = world.airports.find((a) => a.country === 'AU' && a.iata !== 'MEL' && marketOf(world, 'MEL', a.iata).rivalFlightsAWeek === 0 && marketOf(world, 'MEL', a.iata).km < 800 && marketOf(world, 'MEL', a.iata).peopleAWeek > 20);
  assert.ok(short, 'a quiet route to try'); const pair = routeId('MEL', short.iata), before = demandLeft(world, empty, pair, now);
  const daily = week(empty, 1, 'MEL', short.iata, now, { trips: 1 }), after = demandLeft(world, empty, pair, now, { timetables: [{ aircraft: 1, legs: daily.legs }], fares: daily.fares });
  for (const [i, w] of after.ways.entries()) {
    assert.ok(w.left < w.first * 0.1 && w.left < before.ways[i].left * 0.1, `${short.iata}: ${w.left.toFixed(1)} left of ${w.first.toFixed(1)}`);
    assert.ok(w.people > w.left, 'the market itself is still shown');
  }
});
test('each further flight a day wins fewer new people, and what is left is what the next one brings', () => {
  const twice = week(empty, 1, 'MEL', 'HBA', now, { trips: 2 }), [none, one, two] = [demandLeft(world, empty, id, now), planned(plan.legs), planned(twice.legs, twice.fares)];
  for (const i of [0, 1]) {
    assert.ok(one.ways[i].left < none.ways[i].left && two.ways[i].left < one.ways[i].left);
    const gained = two.ways[i].yours - one.ways[i].yours; assert.ok(gained > one.ways[i].left * 0.5 && gained < one.ways[i].left * 1.5, `${gained.toFixed(0)} won, ${one.ways[i].left.toFixed(0)} was left`);
  }
});
