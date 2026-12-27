// More than one airline for one player: starting, switching, moving money and aircraft, sharing a route, and closing the page at the worst moment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, world as data } from './load.js';
const world = { ...data, settings: json('config/settings.json') };
const kept = new Map(); let room = Infinity, writes = 0, stopAfter = Infinity;
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem(k, v) { if (v.length + [...kept].reduce((n, [key, x]) => n + (key === k ? 0 : x.length), 0) > room) throw new Error('full'); if (writes >= stopAfter) throw new Error('closed'); writes++; kept.set(k, v); }, removeItem(k) { if (writes >= stopAfter) throw new Error('closed'); writes++; kept.delete(k); } };
const { foundAirline, bringForward, isUsableSave } = await import('../sim/airline.js'), { leaseAircraft } = await import('./first-four.js'), { fillWeek } = await import('../sim/timetable.js'), { act, advance, marketAt, marketOf, planFor, startWeek } = await import('../sim/live.js'), { airportOf, routeId } = await import('../sim/demand.js'), { fillAll } = await import('../sim/systems.js');
const { forecast, whoCarries } = await import('../sim/routes.js'), { everyAirline, rankingOf } = await import('../sim/world.js'), { takenFrom, takenInWeek } = await import('../sim/sister-routes.js'), { boardAt, busyness, timetableAt } = await import('../sim/boards.js'), { tripsFor } = await import('../sim/trips.js'), { boardGates, everyoneAt } = await import('../sim/gates.js'), { whoFlies } = await import('../sim/markets.js'), { localAt } = await import('../sim/clock.js');
const { cantClose, cantMove, cantStart, idOf, mayLiveIn, overlapOf, planned, receive, summaryOf } = await import('../sim/systems/sisters.js'), { backupOf, makeSisters, openBackup, wrongBackup } = await import('../app/sisters.js'), { pack } = await import('../app/pack.js');

const DAY = 24 * 60 * 60 * 1000, start = Date.parse('2026-12-07T00:00:00Z'), { game } = world.settings, copy = (x) => JSON.parse(JSON.stringify(x)), input = { name: 'Second Air', iata: 'Z9', icao: 'SEC', home: 'BNE', colour: '#07402f' };
// An airline with a week on one route, and spare aircraft on the ground.
function airline(pair = ['MEL', 'SYD'], spare = 5, cash = 1e8) {
  let save = bringForward(foundAirline({ name: 'First Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { economy: { ...world.economy, startingCash: cash }, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', start, world.leases); const [one] = save.fleet; save.fleet = Array.from({ length: 1 + spare }, (_, i) => ({ ...structuredClone(one), id: i + 1, registration: `VH-TS${'ABCDEFGH'[i]}`, at: pair[0] })); save.nextAircraftId = 2 + spare; save = fillAll(world, save);
  const legs = fillWeek(planFor(world, save.fleet[0], save), ...pair, new Set(), start), id = routeId(...pair), ends = id.split('-'), next = startWeek(save, { aircraft: 1, legs, fares: { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), start))) } } }, start, world); assert.equal(next.problem, undefined); return next.save;
}
// The game as main.js runs it: one airline on the screen, and the rest in the browser.
function open(save, at) { let g, screen = save, time = at; const told = [], s = makeSisters({ world, now: () => time, opening: () => Boolean(g?.opening), current: () => screen, swap: (next) => { if (next.sisters.sent.length) g.moving = true; screen = Object.assign(screen, next); }, changed: (flown) => { told.push(flown === true); g.on?.(); }, unread: () => assert.fail('unreadable') }); g = { s, told, get save() { return screen; }, tick: (ms) => { time += ms; }, async load() { s.again(); screen = await s.read(); } }; return g; }
const fresh = (save) => { kept.clear(); room = Infinity; stopAfter = Infinity; writes = 0; kept.set(game.saveKey, pack(save, game.packFromLetters)); return open(copy(save), start + DAY); };
const every = async (g) => (await g.s.all()).map((x) => x.save), total = (all) => all.reduce((n, s) => n + s.cash, 0), planes = (all) => all.flatMap((s) => s.fleet.map((a) => a.registration)).sort(), saved = async () => { const g = open(null, start + DAY); await g.load(); return g; };

test('an airline from before there could be two opens the same, with the same money', () => {
  const save = airline(), { sisters: _, ...old } = copy(save); assert.ok(isUsableSave(copy(old), 1, world)); const opened = bringForward(copy(old), world); assert.deepEqual(opened.sisters, { others: [], sent: [], got: {}, next: 1 }); assert.equal(opened.cash, save.cash); assert.deepEqual(advance(opened, start + 9 * DAY, world).ledger, advance(save, start + 9 * DAY, world).ledger);
});
test('with one airline nothing new is saved', async () => { const g = fresh(airline()); await g.s.settle(); await g.s.write(g.save); assert.deepEqual([...kept.keys()], [game.saveKey]); assert.equal(g.s.count(), 1); });
test('another needs enough aircraft and money, and a home where the first may fly', () => {
  assert.equal(cantStart(world, airline(['MEL', 'SYD'], 1), 1).kind, 'aircraft'); assert.equal(cantStart(world, { ...airline(), cash: 1e6 }, 1).kind, 'cash'); assert.equal(cantStart(world, airline(), 1), null); assert.equal(cantStart(world, airline(), world.sisters.most).kind, 'most');
  assert.ok(mayLiveIn(world, 'MEL', 'BNE')); assert.ok(mayLiveIn(world, 'MEL', 'AKL')); assert.ok(!mayLiveIn(world, 'MEL', 'SIN'));
});
test('starting one moves the money, and both open again', async () => {
  const g = fresh(airline()), before = advance(g.save, start + DAY, world).cash, done = await g.s.start(input, 7e6); assert.equal(done.at, 2); const all = await every(g); assert.equal(all.length, 2); assert.equal(total(all), before); assert.equal(all[1].cash, 7e6); assert.equal(all[1].seed, all[0].seed);
  for (const s of all) { assert.ok(isUsableSave(copy(s), 1, world)); assert.equal(s.sisters.sent.length, 0); } g.s.choose(2); const again = await saved(); assert.equal(again.save.airline.name, 'Second Air'); await again.s.settle(); assert.deepEqual(again.save.sisters.others.map((x) => x.name), ['First Air']);
});
test('money and aircraft are never lost or doubled, wherever the page closes', async () => {
  const base = fresh(airline()); await base.s.start(input, 7e6); const safe = new Map(kept), [a, b] = await every(base), cash = total(await every(base)), regs = planes([a, b]);
  for (const what of [{ amount: 3e6 }, { aircraft: 4 }]) {
    kept.clear(); for (const [k, v] of safe) kept.set(k, v); writes = 0; stopAfter = Infinity; const full = await saved(); await full.s.move(idOf(a), idOf(b), what); const steps = writes; assert.ok(steps >= 3);
    for (let stop = 0; stop <= steps; stop++) {
      kept.clear(); for (const [k, v] of safe) kept.set(k, v); writes = 0; stopAfter = Infinity; const g = await saved(); writes = 0; stopAfter = stop; await g.s.move(idOf(a), idOf(b), what).catch(() => {}); stopAfter = Infinity;
      const next = await saved(); await next.s.settle(); const all = await every(next); assert.equal(total(all), cash, `money, closed after ${stop}`); assert.deepEqual(planes(all), regs, `aircraft, closed after ${stop}`); assert.ok(all.every((s) => s.sisters.sent.length === 0 && isUsableSave(copy(s), 1, world)));
    }
  }
});
test('starting an airline is finished too, wherever the page closes', async () => {
  const save = airline(), cash = advance(save, start + DAY, world).cash; for (let stop = 0; stop < 6; stop++) { const g = fresh(save); writes = 0; stopAfter = stop; await g.s.start(input, 7e6).catch(() => {}); stopAfter = Infinity; const next = await saved(); await next.s.settle(); const all = await every(next); assert.equal(total(all.map((s) => advance(s, start + DAY, world))), cash, `closed after ${stop}`); assert.ok(all.length === 1 || all.length === 2); }
});
test('an aircraft moves with its care and history, and gets the next number there', async () => {
  const g = fresh(airline()); await g.s.start(input, 7e6); const [a, b] = await every(g), plane = a.fleet.find((x) => x.id === 3), care = structuredClone(a.maintenance.planes[3]); assert.equal(cantMove(world, a, 1, start + DAY).kind, 'busy'); assert.equal((await g.s.move(idOf(a), idOf(b), { aircraft: 1 })).problem.kind, 'busy'); await g.s.move(idOf(a), idOf(b), { aircraft: 3 });
  const [one, two] = await every(g), [moved] = two.fleet; assert.equal(moved.id, 1); assert.equal(two.nextAircraftId, 2); assert.equal(moved.registration, plane.registration); assert.equal(moved.weekly, plane.weekly); assert.deepEqual(two.maintenance.planes[1], care); assert.ok(!one.fleet.some((x) => x.id === 3) && !one.maintenance.planes[3]); assert.equal(one.seats.store.length, a.seats.store.length);
});
test('two alike take each other’s passengers, and two that differ mostly don’t', () => {
  const save = airline(), at = start + 20 * DAY, day = Math.floor(at / DAY), rivals = (s) => marketAt(world, s, 'MEL', 'SYD', at, day).rivalFlightsAWeek, twin = { ...summaryOf(world, save), id: '1' }, id = routeId('MEL', 'SYD'), with_ = (change) => ({ ...save, sisters: { ...save.sisters, others: [{ ...twin, routes: { [id]: { ...twin.routes[id], ...change } } }] } });
  const none = rivals(save), alike = rivals(with_({})) - none, comfy = rivals(with_({ front: 0.25 })) - none, mine = twin.routes[id]; assert.ok(alike > 0 && comfy > 0 && comfy < alike / 2); assert.equal(overlapOf(world, mine, mine, 'MEL'), 1); assert.equal(overlapOf(world, mine, { ...mine, fares: { MEL: mine.fares.MEL * 5, SYD: 1 } }, 'MEL'), world.sisters.leastOverlap);
  const sold = (s) => advance(fillAll(world, s), start + 28 * DAY, world).flights.concat(advance(s, start + 28 * DAY, world).days).reduce((n, x) => n + (x.sold ?? 0), 0); assert.ok(sold(with_({ flights: 300 })) < sold(save));
});
test('a receipt counts once, and an airline only closes when it is empty', async () => {
  const save = airline(), note = { n: 1, to: 'x', at: start, amount: 5 }, once = act(save, start, world, 'sisters', (_, c, out) => receive(world, c, out, 'y', note)).save, twice = act(once, start, world, 'sisters', (_, c, out) => receive(world, c, out, 'y', note)).save; assert.equal(once.cash, save.cash + 5); assert.equal(twice.cash, once.cash);
  assert.equal(cantClose(save).kind, 'aircraft'); const g = fresh(save); await g.s.start(input, 7e6); const all = await every(g), cash = total(all); await g.s.close(idOf(all[1])); assert.equal(g.s.count(), 1); assert.equal(g.save.cash, cash); assert.deepEqual([...kept.keys()], [game.saveKey]);
});
test('if the first airline goes, the next takes its place under the first name', async () => {
  const g = fresh(airline()); await g.s.start(input, 7e6); g.s.drop(); assert.deepEqual([...kept.keys()], [game.saveKey]); const next = await saved(); assert.equal(next.save.airline.name, 'Second Air');
});
// The player leaves the open airline, or opens the other one, at each moment a move between the two saves something. What is left must be as if the page had closed just then.
for (const [what, act2] of [['leaving an airline', (g) => g.s.drop()], ['opening the other airline', (g) => g.s.choose(2)]]) test(`${what} while money is still moving never brings one back or mixes the two up`, async () => {
  let stopped = 0; for (let n = 1; n < 6; n++) {
    const g = fresh(airline()); await g.s.start(input, 7e6); const [a, b] = await every(g), before = total([a, b]); let calls = 0, then; g.on = () => { calls += 1; if (calls === n) { g.on = null; act2(g); then = g.load(); } }; await g.s.move(idOf(a), idOf(b), { amount: 1e6 }); g.on = null; if (calls < n) break; stopped++; await then; await g.s.settle();
    const left = await every(await saved()), names = left.map((s) => s.airline.name); if (what === 'leaving an airline') { assert.deepEqual(names, ['Second Air'], `moment ${n}`); assert.ok([b.cash, b.cash + 1e6].includes(left[0].cash)); } else { assert.deepEqual(names, ['First Air', 'Second Air'], `moment ${n}`); assert.equal(total(left), before); assert.deepEqual(left.map((s) => s.fleet.length), [a, b].map((s) => s.fleet.length)); } assert.equal(g.save.airline.name, 'Second Air');
  } assert.ok(stopped >= 3);
});
test('a second move waiting its turn, or asked for while the other airline is still opening, changes nothing', async () => {
  const g = fresh(airline()); await g.s.start(input, 7e6); const [a, b] = await every(g), before = total([a, b]), ids = [idOf(a), idOf(b)], third = []; g.on = () => { g.on = null; g.opening = true; g.s.choose(2); third.push(g.s.move(...ids, { amount: 3e6 }), g.s.settle()); };
  const both = await Promise.all([g.s.move(...ids, { amount: 1e6 }), g.s.move(...ids, { amount: 2e6 })]); assert.equal(both[1].problem.kind, 'gone'); assert.equal((await third[0]).problem.kind, 'gone'); await third[1]; await g.load(); g.opening = false; await g.s.settle();
  const left = await every(await saved()); assert.deepEqual(left.map((s) => s.airline.name), ['First Air', 'Second Air']); assert.equal(total(left), before); assert.equal(left[1].cash, b.cash + 1e6);
});
test('opening an airline while it is being closed never loses its money', async () => {
  let stopped = 0; for (let n = 1; n < 6; n++) {
    const g = fresh(airline()); await g.s.start(input, 7e6); const all = await every(g), before = total(all); let calls = 0, then; g.on = () => { calls += 1; if (calls === n) { g.on = null; g.s.choose(g.s.count()); then = g.load(); } }; await g.s.close(idOf(all[1])); g.on = null; if (calls < n) break; stopped++; await then; await g.s.settle(); assert.equal(total(await every(await saved())), before, `moment ${n}`);
  } assert.ok(stopped >= 3);
});
test('an airline removed while it is being squashed never leaves a move waiting for ever', async () => {
  const was = game.squashFromLetters; try { game.squashFromLetters = 1; const g = fresh(airline()); await g.s.start(input, 7e6); const [a, b] = await every(g); g.moving = false; const moved = g.s.move(idOf(a), idOf(b), { amount: 1e6 }); let done = false; moved.finally(() => { done = true; }).catch(() => {}); while (!g.moving) await new Promise(setImmediate); g.s.drop(); await g.load(); for (let i = 0; i < 400 && !done; i++) await new Promise((next) => setTimeout(next, 5)); assert.ok(done); await g.s.settle(); assert.deepEqual((await every(await saved())).map((s) => s.airline.name), ['Second Air']); } finally { game.squashFromLetters = was; }
});
test('a backup holds them all, an old one still opens, and one that doesn’t fit changes nothing', async () => {
  const g = fresh(airline()); await g.s.start(input, 7e6); const all = await every(g), text = backupOf(all); assert.deepEqual(openBackup(world, text).map((s) => s.airline.name), ['First Air', 'Second Air']); assert.equal(openBackup(world, backupOf([all[0]])).length, 1); assert.throws(() => openBackup(world, '{"airlines":[]}')); assert.throws(() => openBackup(world, JSON.stringify({ airlines: [all[0], all[0]] })));
  const parts = JSON.stringify({ parts: Object.fromEntries(kept) }); assert.equal(openBackup(world, parts).length, 2); await g.s.replace(openBackup(world, text)); assert.equal((await saved()).save.airline.name, 'First Air'); const before = [...kept]; room = before.reduce((n, [, x]) => n + x.length, 0) + 9; await assert.rejects(g.s.replace(openBackup(world, backupOf([all[1], { ...all[0], extra: 'x'.repeat(room) }])))); room = Infinity; assert.equal((await saved()).save.airline.name, 'First Air'); assert.equal(kept.size, before.length);
});
test('three airlines full of pictures fit in one browser, and one too many changes nothing', async () => {
  const LETTERS = 1.3e6, BROWSER = 5.2e6, noise = (seed) => { let x = seed, out = ''; while (out.length < LETTERS) { x = (x * 1103515245 + 12345) % 2147483648; out += x.toString(36); } return out.slice(0, LETTERS); };
  const g = fresh({ ...airline(), pictures: noise(1) }); room = BROWSER; await g.s.settle(); await g.s.write(g.save); await g.s.start(input, 7e6); let all = await every(g); const cash = total(all);
  const big = all.map((s, i) => ({ ...s, pictures: noise(i + 2) })), third = { ...copy(big[1]), foundedAt: big[1].foundedAt + 1, airline: { ...big[1].airline, name: 'Third Air', iata: 'Z8', icao: 'THR' }, pictures: noise(9) }; await g.s.replace([...big, third]);
  const next = await saved(); await next.s.settle(); all = await every(next); assert.equal(all.length, 3); assert.equal(total(all), cash + third.cash); for (const s of all) assert.equal(s.pictures.length, LETTERS);
  await next.s.move(idOf(all[0]), idOf(all[2]), { amount: 1e6 }); const after = await every(await saved()); assert.equal(total(after), cash + third.cash); room = Infinity;
});
// Two airlines on one route, each knowing the other. The second is a copy that was founded a moment later.
function pair(ends, change = (s) => s) { const one = airline(ends, 0), two = change({ ...copy(one), foundedAt: one.foundedAt + 1, airline: { ...one.airline, name: 'Second Air', iata: 'Z9', icao: 'SEC' } }), knows = (a, b) => ({ ...a, sisters: { ...a.sisters, others: [summaryOf(world, b)] } }); return { one, two, both: [knows(one, two), knows(two, one)] }; }
const weekOf = (s) => ({ aircraft: 1, legs: s.timetables[0].legs, fares: Object.fromEntries(s.routes.map((r) => [r.id, r])) }), cheaper = (s) => ({ ...s, routes: s.routes.map((r) => ({ ...r, fares: r.fares.map((v) => Math.round(v * 0.6)) })) });
test('before a week is saved, the passengers it takes from the other airline are close to what that airline’s own forecast loses', () => {
  for (const ends of [['MEL', 'HBA'], ['BNE', 'MKY']]) {
    const { one, two, both: [mine, theirs] } = pair(ends), id = routeId(...ends), idle = { ...mine, timetables: [], routes: [] }, [{ sister, people }] = takenFrom(world, idle, weekOf(one), id, start), lost = forecast(world, two, weekOf(two), id, start).sold - forecast(world, theirs, weekOf(two), id, start).sold;
    assert.equal(sister.name, 'Second Air'); assert.ok(lost > 100 && Math.abs(people / lost - 1) < 0.15, `${id}: ${people} beside ${lost}`); assert.deepEqual(takenInWeek(world, idle, weekOf(one), start).map((x) => [x.sister.name, x.routes, x.people]), [['Second Air', [id], people]]);
    const [apart] = takenFrom(world, pair(ends, cheaper).both[0], weekOf(one), id, start); assert.ok(apart.people < people, `a much cheaper airline loses fewer: ${apart.people} beside ${people}`);
  }
  const alone = airline(); assert.deepEqual(takenFrom(world, alone, weekOf(alone), routeId('MEL', 'SYD'), start), []); assert.equal(planned(alone, weekOf(alone)), alone); assert.deepEqual(takenInWeek(world, pair(['MEL', 'HBA']).both[0], weekOf(alone), start), [], 'a route the other doesn’t fly');
});
test('all of the player’s airlines are in the list of airlines and in every ranking, once each', () => {
  const { one, two } = pair(['MEL', 'SYD']), now = start + 9 * DAY, [a, b] = [one, two].map((s) => advance(s, now, world)), plain = everyAirline(world, a, now), all = everyAirline(world, a, now, [b]);
  assert.equal(all.length, plain.length + 1); assert.deepEqual(all.filter((x) => x.yours).map((x) => [x.airline.name, x.own]), [['First Air', true], ['Second Air', false]]); assert.deepEqual(all.filter((x) => !x.sister), plain); assert.ok(all[1].passengers > 0); assert.equal(all[1].passengers, everyAirline(world, b, now)[0].passengers);
  for (const by of ['aircraft', 'passengers']) { const list = rankingOf(world, a, now, by, [b]); assert.equal(list.length, rankingOf(world, a, now, by).length + 1); assert.deepEqual(list.map((x) => x.place), list.map((_, i) => i + 1)); assert.equal(list.filter((x) => x.sister === idOf(b)).length, 1); }
});
test('a plan is forecast the same before and after it is started, and with one airline nothing changes', () => {
  const ends = ['MEL', 'HBA'], id = routeId(...ends), { one, both: [mine] } = pair(ends, cheaper), idle = { ...mine, timetables: [], routes: [] }, before = forecast(world, idle, weekOf(one), id, start), after = forecast(world, mine, weekOf(one), id, start); assert.equal(before.sold, after.sold); assert.equal(before.profit, after.profit);
  const alone = forecast(world, one, weekOf(one), id, start); assert.ok(before.sold < alone.sold); assert.equal(forecast(world, { ...one, sisters: undefined }, weekOf(one), id, start).profit, alone.profit);
});
test('who flies a route lists the player’s other airline, even where nobody else does', () => {
  const ends = ['MEL', 'HBA'], id = routeId(...ends), { one, both: [mine] } = pair(ends), fares = one.routes[0].fares, plain = whoCarries(world, one, id, forecast(world, one, weekOf(one), id, start), fares, start), list = whoCarries(world, mine, id, forecast(world, mine, weekOf(one), id, start), fares, start), [theirs] = list.filter((x) => x.yours);
  assert.equal(list.length, plain.length + 1); assert.equal(theirs.airline.name, 'Second Air'); assert.equal(theirs.flights, list[0].flights); assert.deepEqual(theirs.cabins, list[0].cabins); assert.ok(theirs.passengers > 0); for (const key of ['passengers', 'room']) assert.ok(Math.abs(total(list.map((x) => ({ cash: x[key] }))) - 1) < 1e-9, key);
  const quiet = ['PBO', 'SYD'], there = { ...mine.sisters.others[0], routes: { [routeId(...quiet)]: Object.values(mine.sisters.others[0].routes)[0] } }, x = { ...mine.sisters.others[0].routes[id], fares: { PBO: 400, SYD: 400 } }; there.routes[routeId(...quiet)] = x; const known = { ...one, sisters: { ...one.sisters, others: [there] } };
  assert.deepEqual(whoCarries(world, one, routeId(...quiet), null, null, start), []); assert.deepEqual(whoCarries(world, known, routeId(...quiet), null, null, start).map((y) => [y.airline.name, y.passengers, y.room]), [['Second Air', 1, 1]]); assert.ok(marketAt(world, known, ...quiet, start, Math.floor(start / DAY)).flown);
});
test('only what the player does counts as a change, not what opening the game finishes by itself', async () => {
  const g = fresh(airline()); await g.s.start(input, 7e6); assert.ok(g.told.length && !g.told.includes(true)); const [a, b] = await every(g);
  g.told.length = 0; await g.s.move(idOf(a), idOf(b), { amount: 1e6 }); assert.deepEqual(g.told, [false, false, false]);
  // Closed after the first step: the player's own change is counted by then, and the next opening does the rest.
  g.told.length = 0; writes = 0; stopAfter = 1; await g.s.move(idOf(a), idOf(b), { amount: 1e6 }).catch(() => {}); stopAfter = Infinity; assert.deepEqual(g.told, [false]); const next = await saved(); await next.s.settle(); assert.ok(next.told.length > 1 && !next.told.includes(false)); assert.equal((await every(next))[1].cash, b.cash + 2e6);
});
test('the player’s other airline is on airport boards, in the timetable and in Flight Search with its own flights, and nobody else’s change', () => {
  const { one, two } = pair(['MEL', 'SYD'], cheaper), now = start + 9 * DAY, [a, b] = [one, two].map((s) => advance(s, now, world)), id = idOf(b), hours = world.airportPages.board, day = localAt(now, airportOf(world, 'SYD').zone).day, rest = (list) => list.filter((x) => x.airline !== id);
  for (const arriving of [false, true]) { const plain = boardAt(world, a, 'SYD', now, arriving, hours), all = boardAt(world, a, 'SYD', now, arriving, hours, [b]), theirs = all.filter((f) => f.airline === id); assert.ok(theirs.length && theirs.every((f) => f.number.startsWith('Z9') && f.name)); assert.deepEqual(rest(all), plain); assert.deepEqual(theirs.map((f) => [f.number, f.at, f.state]), boardAt(world, b, 'SYD', now, arriving, hours).filter((f) => !f.airline).map((f) => [f.number, f.at, f.state])); }
  const week = timetableAt(world, a, 'SYD', day, [b]), busy = busyness(world, a, day, [b]).get('SYD'), before = busyness(world, a, day).get('SYD'); assert.deepEqual(rest(week), timetableAt(world, a, 'SYD', day)); assert.equal(busy.airlines.size, before.airlines.size + 1); assert.equal(busy.flights - before.flights, busy.airlines.get(id).flights); assert.equal(week.filter((f) => f.airline === id && f.from === 'SYD').reduce((n, f) => n + f.days.length, 0), busy.airlines.get(id).flights);
  const asked = { from: 'SYD', to: 'MEL', day: day + 1, cabin: 'economy', people: 1, sort: 'earliest', straight: true, full: true }; if (!world.cabin.classes.some((c) => c.id === asked.cabin)) asked.cabin = world.cabin.classes.at(-1).id;
  const plain = tripsFor(world, a, asked, now).list, all = tripsFor(world, a, asked, now, [b]).list, theirs = all.filter((x) => x.airline === id), own = (list) => list.filter((x) => !x.airline); assert.equal(all.length, plain.length + theirs.length); assert.ok(theirs.length); assert.deepEqual(own(all).map((x) => [x.number, x.fare, x.left]), own(plain).map((x) => [x.number, x.fare, x.left])); assert.deepEqual(theirs.map((x) => [x.number, x.fare, x.left]), own(tripsFor(world, b, asked, now).list).map((x) => [x.number, x.fare, x.left])); assert.ok(Math.abs(all.reduce((n, x) => n + x.share, 0) - 1) < 1e-9);
});
test('looking at another airline again only flies the time since, and gives the same', async () => {
  const g = fresh(airline()); await g.s.start(input, 7e6); const [a] = await every(g); g.s.choose(2); const h = await saved(); h.tick(5 * DAY); const once = (await h.s.all())[0].save; h.tick(4 * DAY); const later = (await h.s.all())[0].save, straight = advance(a, start + 10 * DAY, world); assert.ok(later.advancedTo > once.advancedTo); assert.equal(later.cash, straight.cash); assert.deepEqual(later.flights, straight.flights); assert.equal((await h.s.all())[0].save.cash, later.cash);
});
test('the player’s other airline has gates on the board, never one the open airline is at, and nothing changes without it', () => {
  const { one, two } = pair(['MEL', 'SYD']), now = start + 9 * DAY, [a, b] = [one, two].map((s) => advance(s, now, world)), id = idOf(b), hours = world.airportPages.board, day = localAt(now, airportOf(world, 'SYD').zone).day, all = everyoneAt(world, a, 'SYD', day, now, [b]).stops, plain = everyoneAt(world, a, 'SYD', day, now).stops, ours = (list) => list.filter((t) => !t.airline), theirs = all.filter((t) => t.airline === id);
  assert.deepEqual(everyoneAt(world, a, 'SYD', day, now, []).stops, plain); assert.deepEqual(ours(all), ours(plain)); assert.ok(theirs.length && theirs.every((t) => t.gate)); for (const t of all) for (const o of all) if (t !== o && t.gate && t.gate.id === o.gate?.id && (t.airline === id || !t.airline)) assert.ok(t.times.every(([p, q]) => o.times.every(([x, y]) => q <= x || p >= y)), `${t.number} and ${o.number} at ${t.gate.name}`);
  const gate = boardGates(world, a, 'SYD', now, [b]), list = boardAt(world, a, 'SYD', now, false, hours, [b]).filter((f) => f.airline === id && f.state !== 'cancelled'); assert.ok(list.length && list.every((f) => gate(f, false)));
});
test('Market Overview counts the other airline by its own flights, and everyone’s share still adds up', () => {
  const ends = ['MEL', 'HBA'], { one, two } = pair(ends), now = start + 9 * DAY, [a, b] = [one, two].map((s) => advance(s, now, world)), [A, B] = ends.map((c) => airportOf(world, c)), plain = whoFlies(world, a, A, B, now, 7), all = whoFlies(world, a, A, B, now, 7, [b]), [theirs] = all.rivals.filter((x) => x.yours), alone = whoFlies(world, b, A, B, now, 7);
  assert.deepEqual([theirs.share, theirs.flights], [alone.share, alone.flights]); assert.ok(theirs.share > 0 && Math.abs(theirs.fareTimes - 1) < 0.1); assert.equal(all.rivals.length, plain.rivals.length + 1); assert.ok(Math.abs(all.share + all.rivals.reduce((n, x) => n + x.share, 0) - 1) < 1e-9); assert.deepEqual(whoFlies(world, a, A, B, now, 7, []), plain);
});
test('an airline from before The Great Reset is recognised, and stays until another one is started', async () => {
  const after = { ...world, living: { ...world.living, on: true } }, save = airline(); let name = null; kept.clear(); room = Infinity; stopAfter = Infinity; kept.set(game.saveKey, pack(save, game.packFromLetters)); const was = new Map(kept);
  const s = makeSisters({ world: after, now: () => start + DAY, current: () => null, swap: () => {}, changed: () => {}, unread: () => assert.fail('unreadable'), past: (x) => { name = x; } });
  assert.equal(await s.read(), null); assert.equal(name, 'First Air'); assert.deepEqual([...kept], [...was]); s.clear(); assert.equal(kept.size, 0);
  assert.throws(() => openBackup(after, backupOf([save])), (e) => wrongBackup(after, e).includes('before The Great Reset')); assert.throws(() => openBackup(after, '{}'), (e) => !wrongBackup(after, e).includes('Reset'));
  const now = foundAirline(input, start, { economy: world.economy, version: 1, living: after.living, airports: world.airports }); assert.equal(openBackup(after, backupOf([bringForward(now, after)])).length, 1);
});
