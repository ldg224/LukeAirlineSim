// Lounges: quality, crowds, what they bring in, their bills, wear, refits, and that a closed game matches an open one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { craftOf } from '../sim/fleet.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf, billsDue } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { effectOn, routeHours, usualTimes } from '../sim/service.js';
import { weekProfit } from '../sim/routes.js';
import { comfortMark, marksFor, routeReasons } from '../sim/ratings.js';
import { loungeFacts, guestsFor, qualityNow, refitCost, designOf, loungeFor, accessOf, tiersOf, terminalsAt, roleOf, comesFor, areaFor } from '../sim/lounges.js';
import { buildLounge, refitLounge, closeLounge, addTier, changeTier, moveTier, deleteTier } from '../sim/systems/lounges.js';
import { DAY } from '../sim/clock.js';

const now = Date.UTC(2027, 4, 12, 21), rules = world.lounges, [small, hub, flagship] = rules.starts, reload = (s) => JSON.parse(JSON.stringify(s)), top = rules.tiers.at(-1).id, middle = rules.tiers[1].id, low = rules.tiers[0].id, base = { tier: middle, role: 'departures', terminal: null };
function flying(cash = 1e8) {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: cash }, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', now, world.leases); save.fleet[0].at = 'MEL';
  const id = routeId('MEL', 'HBA'), ends = id.split('-'), legs = fillWeek(planFor(world, save.fleet[0], save), 'MEL', 'HBA', new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), now))) } };
  return startWeek(save, { aircraft: 1, legs, fares }, now, world).save;
}
const build = (save, design, more = {}) => act(save, now, world, 'lounges', (mine, s, out) => buildLounge(world, s, mine, out, { at: 'MEL', name: 'Test Lounge', ...base, ...more, design })), later = (s, days) => advance(s, now + days * DAY, world);

test('better lounges cost more and score more, and the floor always adds up', () => {
  const [a, b, c] = [small, hub, flagship].map((d) => loungeFacts(world, d)); assert.ok(a.quality < b.quality && b.quality < c.quality && c.quality <= 100 && a.cost < b.cost && b.cost < c.cost);
  for (const [d, f] of [[small, a], [hub, b], [flagship, c]]) { assert.ok(f.seats > 0); assert.ok(Math.abs(Object.values(f.floor).reduce((x, y) => x + y) - d.area) < 1); }
});
test('guests from flights close together share the room, and crowds or wear lower the quality', () => {
  const g = guestsFor([{ at: 600, n: 10 }, { at: 660, n: 10 }, { at: 2000, n: 10 }], rules.roles[0].stayMinutes); assert.deepEqual(g, { week: 30, peak: 20, at: 600 });
  assert.equal(qualityNow(world, 80, { seats: 50, peak: 100, condition: 100 }), 40); assert.ok(qualityNow(world, 80, { seats: 50, peak: 10, condition: 40 }) < 80);
});
test('a lounge takes days to build, then only the cabins with that tier feel it', () => {
  const plain = flying(), done = build(plain, small); assert.ok(!done.problem); const save = done.save, craft = craftOf(world, save.fleet[0]), { days, cost } = loungeFacts(world, small); assert.equal(plain.cash - save.cash, cost);
  const see = (s) => effectOn(world, s, craft, 'HBA', 'MEL'); assert.deepEqual(see(save), see(plain)); const open = later(save, days + 1), before = later(plain, days + 1); assert.ok(open.lounges.list[0].open && open.lounges.list[0].guests > 0); assert.ok(open.notes.some((n) => n.kind === 'opened'));
  const [mine, old] = [see(open).cabins, see(before).cabins]; assert.ok(mine[0].pay > old[0].pay && mine[0].comfort > 0 && mine[0].comfort <= 1); assert.equal(mine[0].score, old[0].score); assert.equal(mine.at(-1).pay, old.at(-1).pay); assert.equal(mine.at(-1).comfort, 0);
  assert.ok(billsDue(world, open, now + (days + 1) * DAY, now + (days + 12) * DAY).some((b) => b.bill === 'lounges')); const flown = later(open, days + 4).flights.filter((f) => f.landed && f.from === 'MEL' && f.leftAt !== null); assert.ok(flown.some((f) => f.money.lounges));
});
test('nothing is built without the cash, or with no room for seats', () => {
  assert.equal(build({ ...flying(), cash: 1000 }, small).problem.kind, 'cash'); assert.equal(build(flying(), { ...small, area: rules.area.least, showers: rules.showers.most }).problem.kind, 'design');
});
test('a refit makes a worn lounge new, and closing one ends its bills', () => {
  let save = later(build(flying(), small).save, 20); save.lounges.list[0].condition = 60; const at = now + 20 * DAY, used = save.cash;
  const again = act(save, at, world, 'lounges', (mine, s, out) => refitLounge(world, s, mine, out, 1, { name: 'New', ...base, design: designOf(hub) })).save; assert.equal(used - again.cash, refitCost(world, small, hub)); assert.equal(again.lounges.list[0].condition, 100); assert.equal(again.lounges.list[0].open, false);
  assert.equal(act(save, at, world, 'lounges', (mine, s, out) => closeLounge(world, s, mine, out, 1)).save.lounges.list.length, 0);
});
test('closed for weeks with a lounge gives the same airline as playing, and it can be opened again', () => {
  const save = build(flying(), small, { tier: low }).save; let live = save; for (let h = 9; h <= 24 * 24; h += 9) live = reload(advance(live, now + h * 36e5, world)); live = later(live, 24); const shut = later(save, 24); assert.deepEqual(reload(live), reload(shut)); assert.ok(isUsableSave(reload(shut), 1, world)); assert.ok(Number.isFinite(weekProfit(world, shut, now + 24 * DAY, false)));
  const old = reload(save); delete old.lounges; assert.deepEqual(bringForward(old, world).lounges.list, []);
});
const classes = world.cabin.classes.map((c) => c.id), last = classes.at(-1), opened = (design, more, days = 1) => { const s = build(flying(), design, more).save; return later(s, loungeFacts(world, { ...design, role: more?.role }).days + days); }, rankNow = (s, kind) => accessOf(world, s, s.service.profiles[0], kind);
test('a cabin uses its own tier and those below, and a service profile can change it', () => {
  const save = opened(small, { tier: low }), gets = (s, kind) => loungeFor(world, s, { at: 'MEL', role: 'departures', kind, ends: ['MEL', 'HBA'] }); assert.ok(gets(save, classes[0]) && gets(save, classes[1])); assert.equal(gets(save, last), null);
  const open = reload(save); open.service.profiles[0].cabins[last].lounge = low; assert.ok(gets(open, last)); open.service.profiles[0].cabins[classes[0]].lounge = null; assert.equal(gets(open, classes[0]), null);
  const high = opened(small, { tier: top }); assert.ok(gets(high, classes[0])); assert.equal(gets(high, classes[1]), null);
});
test('guests go to the highest tier they may use, share lounges of the same tier, and come only from its own terminal', () => {
  const save = opened(small, { tier: middle }), [spot] = Object.values(save.lounges.spots.MEL.departures)[0], names = terminalsAt(world, 'MEL').map((t) => t.name); assert.ok(names.includes(spot[0]));
  const other = names.find((t) => !Object.values(save.lounges.spots.MEL.departures)[0].some(([x]) => x === t)); assert.equal(opened(small, { terminal: other }).lounges.list[0].guests, 0); assert.ok(opened(small, { terminal: spot[0] }).lounges.list[0].guests > 0);
  const two = (spare) => act(save, save.advancedTo, world, 'lounges', (mine, s, out) => buildLounge(world, s, mine, out, { at: 'MEL', name: 'Second', ...base, tier: spare, design: small })).save, both = (spare) => later(two(spare), 2 * loungeFacts(world, small).days + 9).lounges.list.map((x) => x.guests); const [a, b] = both(middle); assert.ok(a > 0 && Math.abs(a - b) <= 1 && a < save.lounges.list[0].guests); const [c, d] = both(low); assert.ok(c > a && d === 0);
});
test('each terminal has room for only so many', () => {
  let save = flying(1e9); const [a, b] = terminalsAt(world, 'MEL'); for (let i = 0; i < rules.mostAtTerminal; i++) save = build(save, small, { terminal: a.name }).save; assert.equal(build(save, small, { terminal: a.name }).problem.kind, 'most'); assert.ok(!build(save, small, { terminal: b.name }).problem);
});
test('an arrivals lounge serves people who land, and matters more after a long flight', () => {
  const role = roleOf(rules, 'arrivals'), arrivals = rules.starts.find((x) => x.role === 'arrivals'); assert.ok(comesFor(world, role, 12) > comesFor(world, role, 1) * 10); const as = loungeFacts(world, { ...arrivals, showers: 1 }), more = loungeFacts(world, arrivals); assert.ok(more.quality > as.quality);
  const save = opened(arrivals, { role: 'arrivals' }), [x] = save.lounges.list; assert.ok(x.guests > 0 && x.guests < opened(small, {}).lounges.list[0].guests); assert.equal(loungeFor(world, save, { at: 'MEL', role: 'departures', kind: classes[0], ends: ['MEL', 'HBA'] }), null);
});
test('ranks can move and go without anyone losing a lounge by accident', () => {
  const save = opened(small, { tier: middle }), does = (s, change) => act(s, s.advancedTo, world, 'lounges', change), was = classes.map((k) => tiersOf(world, save)[rankNow(save, k)]?.id ?? null);
  assert.equal(does(save, (mine, s, out) => deleteTier(world, s, mine, out, middle)).problem.kind, 'used'); const gone = does(save, (mine, s, out) => deleteTier(world, s, mine, out, top)).save; assert.equal(gone.lounges.tiers.length, rules.tiers.length - 1); assert.equal(tiersOf(world, gone)[rankNow(gone, classes[0])].id, middle); assert.equal(rankNow(gone, last), -1);
  const moved = does(save, (mine, s, out) => moveTier(world, s, mine, out, top, -1)).save; assert.deepEqual(moved.lounges.tiers.map((t) => t.id), [low, top, middle]); assert.deepEqual(classes.map((k) => tiersOf(world, moved)[rankNow(moved, k)]?.id ?? null), was);
  const added = does(save, (mine) => addTier(world, mine, ' Gold ')).save; assert.equal(added.lounges.tiers.at(-1).name, 'Gold'); assert.equal(does(save, (mine) => addTier(world, mine, ' ')).problem.kind, 'name'); assert.ok(isUsableSave(reload(added), 1, world));
});
test('a tier open to the alliance brings paying guests, and none otherwise', () => {
  const save = opened(small, { tier: middle }); save.alliance = { ...save.alliance, joined: 'crosswind', since: 0 }; const on = act(save, save.advancedTo, world, 'lounges', (mine, s, out) => changeTier(world, s, mine, out, middle, { allies: true })).save; assert.ok(on.lounges.list[0].allied >= 0); assert.equal(save.lounges.list[0].allied, 0);
  const free = world.airlines.airlines.filter((a) => !a.lounges.some((l) => l.airport === 'MEL')).map((a) => a.id); save.alliance = { ...save.alliance, joined: null, own: { name: 'Test', motto: '', colour: '#07402f', members: free } }; const many = act(save, save.advancedTo, world, 'lounges', (mine, s, out) => changeTier(world, s, mine, out, middle, { allies: true })).save; assert.ok(many.lounges.list[0].allied > 0 && many.lounges.list[0].guests > save.lounges.list[0].guests);
});
test('a lounge from before tiers keeps the same people', () => {
  for (const cabins of [classes.slice(0, 2), classes, [last], classes.slice(0, 1)]) { const save = reload(opened(small, {})), [x] = save.lounges.list; delete x.tier; delete x.role; delete x.terminal; delete x.showerGrade; for (const k of ['tiers', 'nextTier', 'spots']) delete save.lounges[k]; x.cabins = cabins; assert.ok(isUsableSave(reload(save), 1, world)); const now2 = bringForward(save, world), [y] = now2.lounges.list, rank = tiersOf(world, now2).findIndex((t) => t.id === y.tier); assert.deepEqual(classes.filter((k) => rankNow(now2, k) >= rank), cabins); assert.equal(y.cabins, undefined); }
});
test('the size advice seats the busiest time', () => { const area = areaFor(world, small, 60); assert.ok(loungeFacts(world, { ...small, area }).seats >= 60 && loungeFacts(world, { ...small, area: area - rules.area.step }).seats < 60); });
test('a terminal says which flights use it', () => {
  const at = (iata) => terminalsAt(world, iata), find = (iata, name) => at(iata).find((t) => t.name === name);
  assert.ok(at('ADL').every((t) => t.home && t.abroad)); assert.deepEqual(find('MEL', 'T2'), { name: 'T2', home: false, abroad: true }); assert.deepEqual(find('MEL', 'T3'), { name: 'T3', home: true, abroad: false });
});
const front = (s) => craftOf(world, s.fleet[0]).cabins[0].class, seesOn = (s) => effectOn(world, s, craftOf(world, s.fleet[0]), 'HBA', 'MEL'), letIn = (s, tier, kind = last) => { const next = reload(s); for (const p of next.service.profiles) p.cabins[kind].lounge = tier; return next; };
test('a lounge lifts the comfort of the cabins it lets in, and the more it lets in the less each gets', () => {
  const plain = later(flying(), 9), save = opened(small, { tier: low }), mark = (s, kind) => comfortMark(world, craftOf(world, s.fleet[0]), seesOn(s), kind), some = mark(save, front(save)), usual = mark(plain, front(save));
  assert.ok(some > usual && some <= world.ratings.marks); assert.equal(mark(save, last), mark(plain, last)); const all = letIn(save, low); assert.ok(mark(all, front(save)) < some && mark(all, front(save)) > usual && mark(all, last) > mark(plain, last));
  const [a, b, c] = [small, hub, flagship].map((d) => mark(opened(d, { tier: low }), front(save))); assert.ok(a < b && b < c);
});
test('a cabin with a lounge of its own takes nothing from the one in front', () => {
  const save = opened(small, { tier: middle }), two = later(act(save, save.advancedTo, world, 'lounges', (mine, s, out) => buildLounge(world, s, mine, out, { at: 'MEL', name: 'Second', ...base, tier: low, design: small })).save, 2 * loungeFacts(world, small).days + 9);
  const apart = seesOn(letIn(two, low)).cabins, alone = seesOn(two).cabins; assert.ok(apart.at(-1).comfort > 0 && alone.at(-1).comfort === 0); assert.equal(apart[0].comfort, alone[0].comfort);
});
test('people on a flight mark comfort higher with a lounge, and the page says it draws them', () => {
  const save = opened(small, { tier: middle }, 6), f = save.flights.find((x) => x.landed && x.by?.[front(save)]), at = (s) => marksFor(world, s, f)[front(save)].marks, bare = { ...reload(save), lounges: { ...reload(save).lounges, list: [], spots: {} } };
  assert.ok(at(save).seat > at(bare).seat); assert.equal(at(save).service, at(bare).service); const [mine] = routeReasons(world, save, save.advancedTo), [none] = routeReasons(world, bare, save.advancedTo); assert.ok(mine.reasons.seat > none.reasons.seat); assert.ok(Math.abs(mine.reasons.service - none.reasons.service) < 0.01);
});
test('what a lounge is worth in fares is counted for each cabin by itself, however many share it, and loading food takes as long', () => {
  const save = letIn(opened(small, { tier: low }), low), ends = ['HBA', 'MEL'], got = seesOn(save), bare = seesOn({ ...save, lounges: { ...save.lounges, list: [], spots: {} } }), hours = routeHours(world, ...ends);
  got.cabins.forEach((c, i) => {
    const worth = rules.roles.flatMap((role) => ends.map((at) => (rules.worth[c.id] * role.worthTimes * comesFor(world, role, hours) * (loungeFor(world, save, { at, role: role.id, kind: c.id, ends })?.quality ?? 0)) / 100 / 2)).reduce((x, y) => x + y);
    assert.ok(worth > 0 && Math.abs(c.pay - bare.cabins[i].pay - worth) < 1e-9);
  });
  const mean = (value) => got.cabins.reduce((n, c) => n + c.seats * value(c), 0), times = (c) => usualTimes(world, c.id, ...ends); assert.ok(Math.abs(got.fare - mean((c) => c.pay) / mean(times)) < 1e-9); assert.equal(got.foodTimes, bare.foodTimes);
});
