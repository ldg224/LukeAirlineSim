// Rewards programs: old airlines keep their money, a strong one is worth far more than a weak one, points are a debt, and a closed game matches an open one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world as usual, json } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf, billsDue } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { statements } from '../sim/finance.js';
import { resultsOf } from '../sim/network.js';
import { swayOf } from '../sim/systems.js';
import { firstChoice, startProgram, changeProgram, closeProgram, isOpenYet, isUsableProgram, timesWith, weekBefore, settled, partsOf, strengthOf, costsOf, owedIn, endWeek } from '../sim/rewards.js';
import { DAY } from '../sim/clock.js';

const world = usual, rules = world.rewards, now = Date.UTC(2027, 4, 12, 21), week = 7 * DAY, reload = (s) => JSON.parse(JSON.stringify(s)), add = (l, f) => l.reduce((n, x) => n + f(x), 0);
function flying(times = 1) {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', now, world.leases); save.fleet[0].at = 'MEL';
  const id = routeId('MEL', 'HBA'), ends = id.split('-'), legs = fillWeek(planFor(world, save.fleet[0], save), 'MEL', 'HBA', new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), now) * times)) } };
  return startWeek(save, { aircraft: 1, legs, fares }, now, world).save;
}
const begin = (save, choice = firstChoice(world), at = now) => act(save, at, world, 'rewards', (mine, s, out) => startProgram(world, s, mine, out, choice, at));
const best = { ...firstChoice(world), back: 'generous', seats: 10, tiers: firstChoice(world).tiers.map((t) => ({ ...t, perks: rules.perks.list.map((p) => p.id) })) }, base = flying(), started = begin(base).save, later = advance(started, now + 6 * week, world);

test('a save from before rewards programs has none, and is changed by nothing', () => {
  const old = reload(base); delete old.rewards; const save = bringForward(old, world); assert.equal(save.rewards.program, null); assert.ok(isUsableSave(reload(save), 1, world));
  assert.equal(swayOf(world, save, { from: 'MEL', to: 'HBA', day: Math.floor(now / DAY), at: now }).times, swayOf(world, { ...save, rewards: undefined }, { from: 'MEL', to: 'HBA', day: Math.floor(now / DAY), at: now }).times);
  assert.equal(statements(world, save, now).points, 0);
});
test('programs open in the break before Season 2, and not a day sooner', () => {
  const { firstMonday, weeks } = json('data/ladder.json'), over = Date.parse(firstMonday) + weeks * week; assert.equal(Date.parse(rules.opensOn), over); const opens = over - 11 * DAY / 24;
  assert.equal(isOpenYet(world, base, opens - 1), false); assert.equal(isOpenYet(world, base, opens), true);
  const early = startProgram(world, base, { program: null, weeks: [] }, { canPay: () => true, pay: () => assert.fail('paid') }, firstChoice(world), opens - 1); assert.equal(early.problem.kind, 'early');
});
test('starting costs money once, and a wrong program is refused', () => {
  assert.equal(base.cash - started.cash, rules.start); assert.equal(begin(started).problem.kind, 'have');
  for (const bad of [{ name: ' ' }, { back: 'huge' }, { seats: 50 }, { tiers: [] }, { tiers: [{ name: 'A', perks: ['yacht'] }, { name: 'B', perks: [] }] }]) assert.equal(isUsableProgram(world, { ...firstChoice(world), ...bad }), false, JSON.stringify(bad));
  assert.equal(isUsableSave({ ...reload(later), rewards: { ...later.rewards, program: { ...later.rewards.program, owed: null } } }, 1, world), false);
});
test('members join, points are owed, and a closed game matches an open one', () => {
  const { program: p, weeks } = later.rewards; assert.ok(p.members > 0.05 && p.members < 1 && p.felt > 10 && p.owed > 0); assert.equal(weeks.length, 6);
  let open = started; for (let at = now; at < now + 6 * week; at += 31 * 36e5) open = reload(advance(open, at, world)); assert.deepEqual(advance(open, now + 6 * week, world).rewards, later.rewards); assert.ok(isUsableSave(reload(later), 1, world));
});
test('the bill each Monday is what the week cost, and one is foretold', () => {
  const paid = later.ledger.filter((x) => x.bill === 'rewards' && x.kind === 'bill'); assert.deepEqual(paid.map((x) => -x.amount), later.rewards.weeks.map((w) => Math.round(w.cost)));
  assert.equal(billsDue(world, later, now + 6 * week, now + 7 * week).filter((x) => x.bill === 'rewards').length, 1); assert.equal(billsDue(world, base, now, now + week).filter((x) => x.bill === 'rewards').length, 0);
});
test('points owed are a debt, and the accounts still add up', () => {
  const at = now + 6 * week, s = statements(world, later, at); assert.equal(s.points, owedIn(later)); assert.ok(Math.abs(s.equity - (s.assets - s.debt - s.points)) < 1e-6); assert.ok(Math.abs(s.kept - s.earned) < 60, `${s.kept} ${s.earned}`);
});
test('points are never made or lost: what is earned is used or still owed', () => {
  const p = { ...later.rewards.program }, w = weekBefore(world, later, now + 6 * week, p.seats), c = costsOf(world, p, w); assert.ok(c.used <= p.owed && c.flew <= w.spare); const price = w.sales / w.people; assert.ok(Math.abs(c.cards + c.flew * price - c.used) < 1e-6);
});
test('reward seats are never sold seats, so they earn no season points', () => {
  // The week's reward seats are handed out here, and nothing the season counts may change: not a flight, a seat sold or the people carried.
  const save = reload(later), before = reload(save), day = Math.floor((now + 6 * week) / DAY); endWeek(world, save, day, now + 6 * week); assert.ok(save.rewards.weeks.at(-1).flew > 0);
  assert.deepEqual({ ...save, rewards: null }, { ...before, rewards: null }); assert.deepEqual(resultsOf(world, save.flights.filter((f) => f.landed)), resultsOf(world, before.flights.filter((f) => f.landed)));
});
test('a really well made program is worth far more than an ordinary one', () => {
  const at = (n) => timesWith(world, n, rules.members.full, 0.35) - 1; assert.ok(at(90) > 3 * at(50) && at(50) > 3 * at(20)); assert.ok(at(100) > 0.3);
  const w = weekBefore(world, later, now + 6 * week, 10), good = settled(world, later, best, w), plain = settled(world, later, { ...firstChoice(world), back: 'light', seats: 0, tiers: firstChoice(world).tiers.map((t) => ({ ...t, perks: [] })) }, w); assert.ok(good.strength > plain.strength + 25 && good.cost > plain.cost && good.members > plain.members);
  const most = add(partsOf(world, later, { ...best, owed: 0 }, w), (x) => x.most); assert.equal(most, rules.strength.most);
});
test('a perk nobody can use adds nothing: lounge visits need a lounge', () => {
  const w = { ...weekBefore(world, later, now + 6 * week, 10), lounge: 0 }, perks = (x) => partsOf(world, later, { ...best, owed: 0 }, x).find((p) => p.id === 'perks').points; assert.ok(perks({ ...w, lounge: 1 }) > perks(w)); assert.ok(costsOf(world, { ...best, members: 0.3, owed: 0 }, { ...w, lounge: 1 }).perks > costsOf(world, { ...best, members: 0.3, owed: 0 }, w).perks);
});
test('a program can be changed, and closing one pays out its points and ends it', () => {
  const at = now + 6 * week, changed = act(later, at, world, 'rewards', (mine) => changeProgram(world, mine, { ...best, name: ' Test Club ' })).save; assert.equal(changed.rewards.program.name, 'Test Club'); assert.equal(changed.rewards.program.members, later.rewards.program.members);
  const closing = act(later, at, world, 'rewards', (mine, s, out) => closeProgram(world, s, mine, out, at)).save; assert.equal(swayOf(world, closing, { from: 'MEL', to: 'HBA', day: Math.floor(at / DAY), at }).times, swayOf(world, { ...closing, rewards: { program: null, weeks: [], due: null } }, { from: 'MEL', to: 'HBA', day: Math.floor(at / DAY), at }).times);
  const over = advance(closing, at + (rules.closing.weeks + 1) * week, world); assert.equal(over.rewards.program, null); assert.equal(owedIn(over), 0); assert.ok(over.notes.some((x) => x.kind === 'closed')); assert.ok(isUsableSave(reload(over), 1, world)); const s = statements(world, over, at + (rules.closing.weeks + 1) * week); assert.ok(Math.abs(s.kept - s.earned) < 80);
  const used = add(over.rewards.weeks.slice(-rules.closing.weeks), (w) => w.cost); assert.ok(used > rules.weekly * rules.closing.weeks); assert.ok(begin(over, firstChoice(world), at + (rules.closing.weeks + 1) * week).save.rewards.program);
});
