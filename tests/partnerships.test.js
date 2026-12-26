// Deals with other airlines and alliances: who agrees, what they bring, what they cost, and that a closed game matches an open one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from '../sim/fleet.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { weekByRoute } from '../sim/routes.js';
import { chanceOf, feedTimes, regionalWeek, operatorsFor, commissionFrom, gatePrice } from '../sim/partnerships.js';
import { propose, askProblem, endDeal, signingFor } from '../sim/systems/partnerships.js';
import { askToJoin, found, inviteAirline, leave } from '../sim/systems/alliance.js';
import { playerAlliance, needsOf } from '../sim/alliance.js';
import { loungeFor } from '../sim/lounges.js';
import { othersGates } from '../sim/gates.js';
import { DAY, HOUR } from '../sim/clock.js';

const now = Date.UTC(2027, 4, 12, 21), day = Math.floor(now / DAY), reload = (s) => JSON.parse(JSON.stringify(s)), id = routeId('MEL', 'HBA'), { partnerships: rules, allianceRules } = world;
function flying() {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 5e7 }, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', now, world.leases); save.fleet[0].at = 'MEL';
  const ends = id.split('-'), legs = fillWeek(planFor(world, save.fleet[0], save), 'MEL', 'HBA', new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), now))) } };
  return startWeek(save, { aircraft: 1, legs, fares }, now, world).save;
}
const save = flying(), profit = (s) => weekByRoute(world, s, now)[0].week.profit;
const withDeal = (deal) => ({ ...save, partnerships: { ...save.partnerships, deals: [{ id: 1, since: 0, ...deal }] } }), change = (s, part, f, at = now) => act(s, at, world, part, f);
// The first airline that will say yes to an ask, or no.
const answer = (kind, yes) => { for (const a of world.airlines.airlines) { const done = change(save, 'partnerships', (mine, s, out) => propose(world, s, mine, out, { kind, airline: a.id }, day)); if (done.save?.partnerships.asks[0]?.yes === yes) return { airline: a.id, save: done.save }; } throw new Error('nobody'); };

test('partners bring people, a codeshare more than an interline deal, and never without limit', () => {
  const big = 'bluegum', one = feedTimes(world, withDeal({ kind: 'interline', airline: big }), 'MEL', 'HBA', day), two = feedTimes(world, withDeal({ kind: 'codeshare', airline: big }), 'MEL', 'HBA', day); assert.equal(feedTimes(world, save, 'MEL', 'HBA', day), 1); assert.ok(one > 1 && two > one);
  const all = { ...save, partnerships: { ...save.partnerships, deals: world.airlines.airlines.map((a, i) => ({ id: i + 1, kind: 'codeshare', airline: a.id, since: 0 })) } }; assert.ok(feedTimes(world, all, 'MEL', 'HBA', day) <= 1 + rules.feedMost + 1e-9); assert.ok(profit(all) < profit(save) * 1.2, 'the money level holds'); assert.ok(commissionFrom(world, save, big, day) > 0);
});
test('a yes signs and pays, a no costs nothing and can be asked again later', () => {
  const good = answer('interline', true), after = advance(good.save, now + 6 * DAY, world); assert.equal(after.partnerships.deals.length, 1); assert.equal(after.partnerships.asks.length, 0);
  const bad = answer('interline', false), later = advance(bad.save, now + 6 * DAY, world); assert.equal(later.partnerships.deals.length, 0); const ask = { kind: 'interline', airline: bad.airline }; assert.equal(askProblem(world, later, ask), 'refused'); assert.equal(askProblem(world, advance(later, now + 40 * DAY, world), ask), null);
  assert.ok(signingFor(world, { ...ask, generous: true }) > signingFor(world, ask)); assert.ok(chanceOf(world, save, { ...ask, generous: true, day }).percent >= chanceOf(world, save, { ...ask, day }).percent);
});
test('a codeshare takes the place of an interline deal, and ending a deal stops what it brings', () => {
  const s = withDeal({ kind: 'interline', airline: 'longreach' }); assert.equal(askProblem(world, s, { kind: 'interline', airline: 'longreach' }), 'have'); assert.equal(askProblem(world, s, { kind: 'codeshare', airline: 'longreach' }), null);
  s.partnerships = { ...s.partnerships, nextId: 9, asks: [{ id: 8, kind: 'codeshare', airline: 'longreach', answers: 1, yes: true }] }; const after = advance(s, now + 3 * DAY, world); assert.deepEqual(after.partnerships.deals.map((d) => d.kind), ['codeshare']);
  const ended = change(after, 'partnerships', (mine, x, out) => { endDeal(world, x, mine, out, after.partnerships.deals[0].id); }, now + 3 * DAY).save; assert.equal(feedTimes(world, ended, 'MEL', 'HBA', day), 1);
});
test('a small airline can fly a route for us, but not one we fly, and too many flights lose money', () => {
  const [o] = operatorsFor(world, 'MEL', 'MQL'), of = (flights) => regionalWeek(world, save, { ...o, from: 'MEL', to: 'MQL', flights }, day); assert.ok(of(7).load > of(28).load && of(28).profit < 0); assert.equal(operatorsFor(world, 'MEL', 'SIN').length, 0);
  assert.equal(askProblem(world, save, { kind: 'regional', ...operatorsFor(world, 'MEL', 'HBA')[0], from: 'MEL', to: 'HBA', flights: 7 }), 'own');
  const s = withDeal({ kind: 'regional', ...o, from: 'MEL', to: 'MQL', flights: 7 }), after = advance(s, now + 8 * DAY, world), plain = advance(save, now + 8 * DAY, world); assert.ok(Math.abs(after.cash - plain.cash - of(7).profit) < Math.abs(of(7).sales) * 0.1, `${after.cash - plain.cash} ${of(7).profit}`);
});
test('partner lounges open to our front cabins, through a deal or an alliance', () => {
  const [front] = world.cabin.classes, last = world.cabin.classes.at(-1); assert.equal(loungeFor(world, save, 'MEL', front.id), null);
  assert.ok(loungeFor(world, withDeal({ kind: 'lounge', airline: 'bluegum', at: 'MEL', cabins: [front.id] }), 'MEL', front.id).quality > 0); const s = { ...save, alliance: { ...save.alliance, joined: 'crosswind' } }; assert.ok(loungeFor(world, s, 'MEL', front.id)); assert.equal(loungeFor(world, s, 'MEL', last.id), null);
});
test('joining an alliance needs a big enough airline, and dues are paid every week', () => {
  assert.ok(needsOf(world, save).some((n) => !n.ok)); assert.equal(change(save, 'alliance', (mine, s, out) => askToJoin(world, s, mine, out, 'crosswind', day)).problem.kind, 'needs');
  const asked = { ...save, alliance: { ...save.alliance, asks: [{ id: 'crosswind', answers: 1, yes: true }] } }, joined = advance(asked, now + 2 * DAY, world); assert.equal(joined.alliance.joined, 'crosswind'); assert.ok(feedTimes(world, joined, 'MEL', 'HBA', day) > 1); assert.equal(playerAlliance(world, joined).own, false);
  const without = change(joined, 'alliance', (mine, s, out) => leave(mine, out), now + 2 * DAY).save; assert.equal(playerAlliance(world, without), null); assert.equal(feedTimes(world, without, 'MEL', 'HBA', day), 1);
});
test('the player can start an alliance and invite airlines that have none', () => {
  const a = change(save, 'alliance', (mine, s, out) => found(world, mine, out, { name: ' Southern Sky ', motto: '', colour: allianceRules.colours[0] })).save; assert.equal(playerAlliance(world, a).name, 'Southern Sky'); assert.equal(a.cash, save.cash - allianceRules.founding);
  assert.equal(change(a, 'alliance', (mine, s, out) => inviteAirline(world, s, mine, out, 'bluegum')).problem.kind, 'have'); const asked = change(a, 'alliance', (mine, s, out) => inviteAirline(world, s, mine, out, 'longreach')).save; asked.alliance.asks[0].yes = true; assert.deepEqual(advance(asked, now + 7 * DAY, world).alliance.own.members, ['longreach']);
});
test('older saves open with no deals and the same money, and a closed game matches an open one', () => {
  const old = reload(save); delete old.partnerships; delete old.alliance; const open = bringForward(old, world); assert.equal(profit(open), profit(save)); assert.ok(isUsableSave(reload(open), 1, world));
  const start = { ...withDeal({ kind: 'codeshare', airline: 'longreach' }), alliance: { ...save.alliance, joined: 'crosswind' } }; let live = reload(start); for (let h = 11; h <= 24 * 15; h += 11) live = reload(advance(live, now + h * HOUR, world)); live = advance(live, now + 15 * DAY, world); const shut = advance(reload(start), now + 15 * DAY, world); assert.deepEqual(reload(live), reload(shut)); assert.ok(isUsableSave(reload(shut), 1, world));
});
test('gates can be borrowed and lent for some hours, and lending never pays the whole rent', () => {
  const theirs = othersGates(world, 'MEL').find((g) => g.freeHoursADay >= 5), hours = { from: '06:00', until: '11:00' }, cost = gatePrice(world, theirs.weekly, 5, false), d = { kind: 'gate', airline: theirs.airline, airport: 'MEL', gate: theirs.id, hours, weekly: cost };
  const s = withDeal(d), after = advance(s, now + 8 * DAY, world), plain = advance(save, now + 8 * DAY, world); assert.ok(after.gates.share.MEL > 0 && !plain.gates.share.MEL); assert.ok(isUsableSave(reload(after), 1, world)); assert.equal(askProblem(world, s, d), 'have');
  const rent = theirs.weekly; assert.ok(gatePrice(world, rent, world.gates.othersUse.hoursADay, true) < rent && gatePrice(world, rent, 5, true) < cost);
  const lend = { kind: 'gate', lent: true, airline: 'longreach', airport: 'MEL', gate: theirs.id, hours, weekly: 1 }; assert.equal(askProblem(world, save, lend), 'gate');
  const held = { ...save, gates: { ...save.gates, list: [{ id: 1, at: 'MEL', gate: theirs.id, since: 0, weekly: rent }] } }; assert.equal(askProblem(world, held, lend), null); const lent = { ...held, partnerships: { ...held.partnerships, deals: [{ id: 1, since: 0, ...lend }] } }; assert.equal(askProblem(world, lent, { ...lend, airline: 'bluegum' }), 'clash'); assert.equal(askProblem(world, lent, { ...lend, hours: { from: '11:00', until: '14:00' } }), null);
  const waiting = { ...save, partnerships: { ...save.partnerships, asks: [{ id: 8, answers: 1, yes: true, ...lend }], nextId: 9 } }; assert.equal(advance(waiting, now + 2 * DAY, world).partnerships.deals.length, 0);
});
