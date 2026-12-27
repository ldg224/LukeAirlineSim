// Gates: every stop gets one that fits, two aircraft never share one at once, and renting costs what it says and stops when it ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek, refMonday } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY, MINUTE, localAt } from '../sim/clock.js';
import { boardAt } from '../sim/boards.js';
import { allGatesAt, boardGates, gatesAt, holderOf, gatePlan, gateUse, rentOf, turnsToPay, othersGates, fits, turnsAt, ownShare, everyoneAt, gatesFor, minimumUse, rentsGates } from '../sim/gates.js';
import { gatesNow } from '../app/views/airport-gates.js';
import { rentGate, leaveGate, setGates, openStation, closeStation, inUseAt } from '../sim/systems/gates.js';

const start = Date.parse('2026-12-07T00:00:00Z'), monday = refMonday(start) * DAY;
const found = () => { let s = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 }), world); world.leases.offers.slice(0, 2).forEach((o, i) => { s = leaseAircraft(s, o, `VH-TS${'AB'[i]}`, start, world.leases); }); return s; };
function fly(save, aircraft, to, trips) {
  const plan = planFor(world, save.fleet.find((a) => a.id === aircraft), save), used = new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), legs = fillWeek(plan, 'MEL', to, used, start).slice(0, trips), market = marketOf(world, 'MEL', to);
  return startWeek(save, { aircraft, legs, fares: { [routeId('MEL', to)]: { ends: ['MEL', to], fares: ['MEL', to].map((c) => Math.round(market.fare(airportOf(world, c), start))) } } }, start, world).save;
}
const save = fly(fly(found(), 1, 'HBA', 6), 2, 'SYD', 6), offered = gatesAt(world, 'MEL').filter((g) => holderOf(world, 'MEL', g) === 'offered'), hand = (s, change, at = s.advancedTo) => act(s, at, world, 'gates', (mine, copy, out) => change(copy, mine, out)), rent = (s, gate, at) => hand(s, (c, m, out) => rentGate(world, c, m, out, { at: 'MEL', gate }), at);

test('every stop has a gate that fits, and no gate has two aircraft at once', () => {
  const plan = gatePlan(world, save, 'MEL', monday); assert.ok(plan.length > 7); assert.equal(plan.length, turnsAt(world, save, 'MEL', monday).length); const spare = world.gates.spareMinutes * MINUTE, by = new Map();
  for (const t of plan) { assert.ok(t.gate && !t.gate.abroad && fits(world, t.gate, t.size)); assert.equal(holderOf(world, 'MEL', t.gate), null); by.set(t.gate.id, [...(by.get(t.gate.id) ?? []), ...t.times]); }
  for (const times of by.values()) { times.sort((a, b) => a[0] - b[0]); times.forEach(([a], i) => assert.ok(!i || a >= times[i - 1][1] + spare)); }
  assert.ok(gatePlan(world, save, 'HBA', monday).every((t) => t.gate));
});
test('only big airports rent out gates, and other airlines have some of them', () => {
  assert.ok(offered.length > 2); assert.ok(othersGates(world, 'MEL').length > 2); for (const g of othersGates(world, 'MEL')) { assert.ok(world.airlines.airlines.some((a) => a.id === g.airline)); assert.ok(g.freeHoursADay >= 0 && g.weekly > 0); }
  assert.ok(!rentsGates(world, 'HBA') && gatesAt(world, 'HBA').every((g) => holderOf(world, 'HBA', g) === null)); assert.equal(hand(save, (c, m, out) => rentGate(world, c, m, out, { at: 'HBA', gate: gatesAt(world, 'HBA')[0].id })).problem.kind, 'gone');
});
test('one figure says which airports are big enough, and each keeps some gates of every size shared in every terminal', () => {
  const big = world.gates.airports.filter((a) => a.gates.length >= world.gates.rentsFrom), renting = world.airports.filter((a) => rentsGates(world, a.iata)); assert.ok(renting.length > 9 && renting.every((a) => big.some((x) => x.iata === a.iata)));
  for (const { iata } of renting) {
    const list = gatesAt(world, iata), who = (g) => holderOf(world, iata, g); assert.ok(list.some((g) => who(g) === 'offered'), iata); assert.ok(list.filter((g) => g.abroad).every((g) => who(g) === null), `${iata} flights between countries`);
    for (const some of Map.groupBy(list, (g) => `${g.terminal} ${g.size}`).values()) assert.ok(some.some((g) => who(g) === null), `${iata} ${some[0].terminal} ${some[0].size}`);
  }
  for (const { iata, mostly } of world.gates.airports.filter((a) => a.mostly)) for (const [terminal, airline] of Object.entries(mostly)) { const held = gatesAt(world, iata).filter((g) => g.terminal === terminal).map((g) => holderOf(world, iata, g)).filter(Boolean); assert.ok(held.length && held.every((x) => x === airline)); }
  const none = { ...world, gates: { ...world.gates, rentsFrom: Infinity } }; assert.ok(!world.airports.some((a) => rentsGates(none, a.iata)));
});
test('a gate costs more where it is bigger and where the airport is busier, and Melbourne and Auckland keep their prices', () => {
  const rentAt = (airport, size) => rentOf(world, { airport, size }); for (const [size, rent] of Object.entries(world.gates.rent)) { assert.equal(rentAt('MEL', size), rent); assert.equal(rentAt('AKL', size), rent); }
  assert.ok(rentAt('WLG', 'C') < rentAt('PER', 'C') && rentAt('PER', 'C') < rentAt('MEL', 'C') && rentAt('MEL', 'C') < rentAt('KUL', 'C') && rentAt('WLG', 'C') < rentAt('WLG', 'E')); assert.ok(gatesAt(world, 'KUL').every((g) => rentOf(world, g) % world.gates.rentStep === 0));
});
test('an airline that rents nothing keeps its terminals, however many gates others rent', () => {
  const alone = { ...world, gates: { ...world.gates, rentsFrom: Infinity } }; let s = found(), used = new Set(); s = { ...s, airline: { ...s.airline, home: 'PER' }, fleet: Array.from({ length: 9 }, (_, i) => ({ ...s.fleet[0], id: i + 1, registration: `VH-T${i}`, at: 'PER' })) };
  s.timetables = s.fleet.map((a, i) => { const legs = fillWeek(planFor(world, a, s), 'PER', ['ADL', 'KTA', 'BME'][i % 3], used, start); legs.forEach((x) => used.add(x.n)); return { aircraft: a.id, legs }; });
  const was = gatePlan(alone, s, 'PER', monday), now = gatePlan(world, s, 'PER', monday); assert.ok(now.length > 99 && now.every((t) => t.gate)); assert.deepEqual(now.map((t) => t.gate.terminal), was.map((t) => t.gate.terminal)); assert.ok(now.some((t, i) => t.gate.id !== was[i].gate.id));
  now.forEach((t, i) => { if (holderOf(world, 'PER', was[i].gate) === null) assert.equal(t.gate.id, was[i].gate.id); });
});
test('every airport lists its gates, with a station there or not, and says who has each one', () => {
  for (const { iata } of world.airports) {
    const list = gatesNow(world, save, iata), a = world.gates.airports.find((x) => x.iata === iata); assert.ok(list.length > 0, iata); assert.equal(new Set(list.map((g) => g.id)).size, list.length, iata);
    for (const g of list) { assert.ok(world.airportPages.gateFits[g.size] && world.airportPages.gateFitsShort[g.size], `${iata} ${g.id}`); assert.ok(['offered', 'theirs', 'shared'].includes(g.kind)); if (!a) assert.ok(g.guessed); if (g.kind === 'theirs') assert.ok(world.airlines.airlines.some((x) => x.id === g.holder)); if (!rentsGates(world, iata)) assert.notEqual(g.kind, 'offered', iata); }
  }
  const { save: mine } = rent(save, offered[0].id); assert.equal(gatesNow(world, mine, 'MEL').find((g) => g.id === offered[0].id).kind, 'you');
});
test('a rented gate is used first, brings people in, and is paid every week until it is given up', () => {
  const gate = offered[0], done = rent(save, gate.id), next = done.save; assert.equal(save.cash - next.cash, rentOf(world, gate)); assert.ok(next.gates.share.MEL > 0.3); assert.equal(rent(next, gate.id).problem.kind, 'gone');
  const plan = gatePlan(world, next, 'MEL', monday), use = gateUse(world, plan, gate.id); assert.ok(use.turns > 7); assert.ok(use.freeHoursADay < world.gates.othersUse.hoursADay); assert.equal(ownShare(world, next, 'MEL', start), next.gates.share.MEL);
  const at = start + 22 * DAY, on = advance(next, at, world), off = advance(save, at, world); assert.equal(on.ledger.filter((x) => x.bill === 'gates').length, 4); const sales = (s) => s.flights.reduce((n, f) => n + (f.landed ? f.sales : 0), 0); assert.ok(sales(on) > sales(off));
  let live = next; for (let t = start; t < at; t += 5 * 3600000) live = advance(live, t, world); assert.equal(advance(live, at, world).cash, on.cash);
  const gone = hand(on, (c, m, out) => leaveGate(world, c, m, out, 1), at).save; assert.deepEqual(gone.gates.share, {}); assert.equal(advance(gone, at + 15 * DAY, world).ledger.filter((x) => x.bill === 'gates').length, 4);
});
test('enough stops pay for a gate, and one aircraft on its own is not enough', () => {
  const need = turnsToPay(world, offered[0], 120); assert.ok(need > 14 && need < 30); assert.equal(turnsToPay(world, offered[0], 0), null);
});
test('a gate lent by another airline is used in its hours only, and one lent out is left alone then', () => {
  const g = othersGates(world, 'MEL')[0], hours = { from: '09:00', until: '17:00' }, deal = (more) => ({ ...save, partnerships: { ...save.partnerships, deals: [{ kind: 'gate', airline: g.airline, airport: 'MEL', hours, ...more }] } });
  const plan = gatePlan(world, deal({ gate: g.id }), 'MEL', monday).filter((t) => t.gate?.id === g.id); assert.ok(plan.length && plan.every((t) => t.own));
  const mine = offered[0].id, rented = rent(save, mine).save, lent = { ...rented, partnerships: { ...rented.partnerships, deals: [{ kind: 'gate', lent: true, airline: g.airline, airport: 'MEL', gate: mine, hours: { from: '00:00', until: '23:59' } }] } };
  assert.equal(gateUse(world, gatePlan(world, lent, 'MEL', monday), mine).turns, 0); assert.equal(hand(lent, (c, m, out) => leaveGate(world, c, m, out, 1)).problem.kind, 'lent');
});
const rented = hand(save, (c, m, out) => rentGate(world, c, m, out, { at: 'MEL', gate: offered.find((g) => fits(world, g, 'C')).id })).save, lease = () => rented.gates.list[0];
test('a gate can be picked for one flight, and you choose who gets your own gates first', () => {
  const turn = turnsAt(world, save, 'MEL', monday)[0], [, other] = gatesFor(world, rented, 'MEL', turn).filter((g) => !g.rented), picked = hand(rented, (c, m, out) => setGates(world, c, m, out, 'MEL', { n: turn.n, gate: other.id })).save;
  for (const t of gatePlan(world, picked, 'MEL', monday).filter((x) => x.n === turn.n)) { assert.equal(t.gate.id, other.id); assert.ok(t.picked && !t.own); }
  for (const order of ['people', 'quick']) { const s = hand(rented, (c, m, out) => setGates(world, c, m, out, 'MEL', { order })).save, plan = gatePlan(world, s, 'MEL', monday); assert.equal(plan.length, turnsAt(world, s, 'MEL', monday).length); assert.ok(plan.some((t) => t.own)); }
  const near = hand(save, (c, m, out) => setGates(world, c, m, out, 'MEL', { near: 'T4' })).save, count = (s) => gatePlan(world, s, 'MEL', monday).filter((t) => t.gate.terminal === 'T4').length; assert.ok(count(near) >= count(save) && count(near) > 0);
});
test('everyone at an airport gets a gate that fits, and nobody shares one at the same time', () => {
  const { stops, start: from, end } = everyoneAt(world, rented, 'MEL', refMonday(start) + 2, start), by = new Map(), spare = world.gates.spareMinutes * MINUTE; assert.ok(stops.some((t) => !t.airline) && stops.filter((t) => t.airline).length > 100); assert.ok(stops.filter((t) => t.gate).length > stops.length / 2);
  for (const t of stops) if (t.gate) { assert.ok(fits(world, t.gate, t.size) && t.gate.abroad === t.abroad); by.set(t.gate.id, [...(by.get(t.gate.id) ?? []), ...t.times]); } for (const times of by.values()) { times.sort((a, b) => a[0] - b[0]); times.forEach(([a], i) => assert.ok(!i || a >= times[i - 1][1] + spare)); } assert.ok(end > from);
});
test('a gate used too little is lost after a warning, and one given up straight away is paid back', () => {
  const idle = { ...rented, timetables: [], flights: [] }, { graceDays, warnDays } = world.gates; assert.ok(minimumUse(world, idle, 'MEL') > 0); const warned = advance(idle, start + (graceDays + 2) * DAY, world), gone = advance(idle, start + (graceDays + warnDays + 3) * DAY, world);
  assert.equal(warned.gates.list.length, 1); assert.ok(warned.gates.list[0].short !== undefined); assert.equal(gone.gates.list.length, 0);
  const off = (at) => { const s = advance(rented, at, world); return hand(s, (c, m, out) => leaveGate(world, c, m, out, lease().id), at).save.cash - s.cash; }; assert.equal(off(start + MINUTE), lease().weekly); assert.equal(off(start + DAY), 0);
});
test('a station can open ahead of time, and closes once nothing is left there', () => {
  const early = hand(save, (c, m, out) => openStation(world, c, out, 'ADL')).save; assert.ok(early.stations.some((s) => s.iata === 'ADL')); assert.equal(early.cash, save.cash); assert.equal(advance(early, start + 9 * DAY, world).cash, advance(save, start + 9 * DAY, world).cash);
  assert.ok(!hand(early, (c, m, out) => closeStation(world, c, out, 'ADL')).save.stations.some((s) => s.iata === 'ADL')); assert.equal(hand(save, (c, m, out) => closeStation(world, c, out, 'HBA')).problem.kind, 'used'); assert.ok(inUseAt(world, save, 'MEL').some((x) => x.what === 'home'));
});
test('every airport has gates, real or marked as our estimate, and a terminal one airline keeps to itself is never offered', () => {
  for (const a of world.airports) { const list = allGatesAt(world, a.iata), known = world.gates.airports.find((x) => x.iata === a.iata); assert.ok(list.length, a.iata); assert.ok(list.every((g) => world.gates.sizes[g.size]), a.iata); assert.equal(list.filter((g) => !g.guessed).length, known?.gates.length ?? 0, a.iata); if (known) assert.equal(list.filter((g) => g.guessed).length, known.more ?? 0, a.iata); assert.equal(new Set(list.map((g) => g.id)).size, list.length, a.iata); }
  const kept = allGatesAt(world, 'MEL').filter((g) => g.held); assert.ok(kept.length > 9 && kept.every((g) => holderOf(world, 'MEL', g) === g.held && world.airlines.airlines.some((x) => x.id === g.held))); assert.ok(!gatesAt(world, 'MEL').some((g) => g.held));
  for (const p of world.gatePlans.airports) for (const id of Object.keys(p.gates)) assert.ok(allGatesAt(world, p.iata).some((g) => g.id === id && !g.guessed), `${p.iata} ${id}`);
});
test('every flight on an airport board has the gate the Gates tab gives it, and changing your week moves nobody it is not in the way of', () => {
  const now = save.advancedTo + 6 * 60 * MINUTE, hours = world.airportPages.board;
  for (const [iata, arriving] of [['MEL', false], ['MEL', true], ['SIN', false]]) {
    const gate = boardGates(world, save, iata, now), list = boardAt(world, save, iata, now, arriving, hours).filter((f) => f.state !== 'cancelled'), found = list.filter((f) => gate(f, arriving)); assert.ok(found.length > list.length * 0.9, `${iata} ${found.length} of ${list.length}`);
    if (iata === 'MEL') { const own = list.filter((f) => !f.airline && save.timetables.some((t) => t.legs.some((x) => `T7${x.n}` === f.number))), plan = gatePlan(world, save, iata, monday); assert.ok(own.length); for (const f of own) assert.ok(plan.some((t) => t.gate?.id === gate(f, arriving)?.id && `T7${arriving ? t.n : t.next}` === f.number)); }
  }
  const without = { ...save, timetables: save.timetables.slice(0, 1) }, day = localAt(now, airportOf(world, 'MEL').zone).day, name = (t) => `${t.number} ${t.onward}`, a = everyoneAt(world, save, 'MEL', day, now).stops, b = everyoneAt(world, without, 'MEL', day, now).stops, theirs = b.filter((t) => t.airline && t.gate), moved = theirs.filter((t) => a.find((x) => x.airline && name(x) === name(t))?.gate?.id !== t.gate.id);
  assert.ok(theirs.length > 99 && moved.length <= a.filter((t) => !t.airline).length * 2, `${moved.length} moved`);
});

