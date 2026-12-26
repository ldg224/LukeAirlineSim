// Lounges: quality, crowds, what they bring in, their bills, wear, refits, and that a closed game matches an open one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft, craftOf } from '../sim/fleet.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf, billsDue } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { effectOn } from '../sim/service.js';
import { weekProfit } from '../sim/routes.js';
import { loungeFacts, guestsFor, qualityNow, refitCost, designOf } from '../sim/lounges.js';
import { buildLounge, refitLounge, closeLounge } from '../sim/systems/lounges.js';
import { DAY } from '../sim/clock.js';

const now = Date.UTC(2027, 4, 12, 21), rules = world.lounges, [small, hub, flagship] = rules.starts, reload = (s) => JSON.parse(JSON.stringify(s)), front = world.cabin.classes.slice(0, rules.openTo).map((c) => c.id), all = world.cabin.classes.map((c) => c.id);
function flying(cash = 1e8) {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: cash }, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', now, world.leases); save.fleet[0].at = 'MEL';
  const id = routeId('MEL', 'HBA'), ends = id.split('-'), legs = fillWeek(planFor(world, save.fleet[0], save), 'MEL', 'HBA', new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), now))) } };
  return startWeek(save, { aircraft: 1, legs, fares }, now, world).save;
}
const build = (save, design, cabins = front) => act(save, now, world, 'lounges', (mine, s, out) => buildLounge(world, s, mine, out, { at: 'MEL', name: 'Test Lounge', cabins, design })), later = (s, days) => advance(s, now + days * DAY, world);

test('better lounges cost more and score more, and the floor always adds up', () => {
  const [a, b, c] = [small, hub, flagship].map((d) => loungeFacts(world, d)); assert.ok(a.quality < b.quality && b.quality < c.quality && c.quality <= 100 && a.cost < b.cost && b.cost < c.cost);
  for (const [d, f] of [[small, a], [hub, b], [flagship, c]]) { assert.ok(f.seats > 0); assert.ok(Math.abs(Object.values(f.floor).reduce((x, y) => x + y) - d.area) < 1); }
});
test('guests from flights close together share the room, and crowds or wear lower the quality', () => {
  const g = guestsFor(world, [{ at: 600, cabins: { [front[1]]: 10 } }, { at: 660, cabins: { [front[1]]: 10 } }, { at: 2000, cabins: { [front[1]]: 10 } }], front); assert.equal(g.week, 30 * rules.comesShare); assert.equal(g.peak, 20 * rules.comesShare);
  assert.equal(qualityNow(world, 80, { seats: 50, peak: 100, condition: 100 }), 40); assert.ok(qualityNow(world, 80, { seats: 50, peak: 10, condition: 40 }) < 80);
});
test('a lounge takes days to build, then only the cabins let in feel it', () => {
  const plain = flying(), done = build(plain, small); assert.ok(!done.problem); const save = done.save, craft = craftOf(world, save.fleet[0]), { days, cost } = loungeFacts(world, small); assert.equal(plain.cash - save.cash, cost);
  const see = (s) => effectOn(world, s, craft, 'HBA', 'MEL'); assert.deepEqual(see(save), see(plain)); const open = later(save, days + 1), before = later(plain, days + 1); assert.ok(open.lounges.list[0].open && open.lounges.list[0].guests > 0); assert.ok(open.notes.some((n) => n.kind === 'opened'));
  const [mine, old] = [see(open).cabins, see(before).cabins]; assert.ok(mine[0].pay > old[0].pay && mine[0].score > old[0].score && mine[0].score <= world.service.marks); assert.equal(mine.at(-1).pay, old.at(-1).pay);
  assert.ok(billsDue(world, open, now + (days + 1) * DAY, now + (days + 12) * DAY).some((b) => b.bill === 'lounges')); const flown = later(open, days + 4).flights.filter((f) => f.landed && f.from === 'MEL' && f.leftAt !== null); assert.ok(flown.some((f) => f.money.lounges));
});
test('nothing is built without the cash, or with no room for seats', () => {
  assert.equal(build({ ...flying(), cash: 1000 }, small).problem.kind, 'cash'); assert.equal(build(flying(), { ...small, area: rules.area.least, showers: rules.showers.most }).problem.kind, 'design');
});
test('a refit makes a worn lounge new, and closing one ends its bills', () => {
  let save = later(build(flying(), small).save, 20); save.lounges.list[0].condition = 60; const at = now + 20 * DAY, used = save.cash;
  const again = act(save, at, world, 'lounges', (mine, s, out) => refitLounge(world, s, mine, out, 1, { name: 'New', cabins: front, design: designOf(hub) })).save; assert.equal(used - again.cash, refitCost(world, small, hub)); assert.equal(again.lounges.list[0].condition, 100); assert.equal(again.lounges.list[0].open, false);
  assert.equal(act(save, at, world, 'lounges', (mine, s, out) => closeLounge(s, mine, out, 1)).save.lounges.list.length, 0);
});
test('closed for weeks with a lounge gives the same airline as playing, and it can be opened again', () => {
  const save = build(flying(), small, all).save; let live = save; for (let h = 9; h <= 24 * 24; h += 9) live = reload(advance(live, now + h * 36e5, world)); live = later(live, 24); const shut = later(save, 24); assert.deepEqual(reload(live), reload(shut)); assert.ok(isUsableSave(reload(shut), 1, world)); assert.ok(Number.isFinite(weekProfit(world, shut, now + 24 * DAY, false)));
  const old = reload(save); delete old.lounges; assert.deepEqual(bringForward(old, world).lounges.list, []);
});
