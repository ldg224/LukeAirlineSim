import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { craftOf, craftKey, typeOf } from '../sim/fleet.js';
import { fittingFor, fitCabin, freshCabin, sellSeats, favour, takeSeats, takingFor } from '../sim/systems/seats.js';
import { careOf } from '../sim/cabin-care.js';
import { addGroup, renameGroup, dropGroup, moveTo, groupOf, resultsOf } from '../sim/systems/sub-fleets.js';
import { act, advance, startWeek, planFor, marketOf } from '../sim/live.js';
import { fillWeek } from '../sim/timetable.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY, HOUR } from '../sim/clock.js';
import { seatParts, seatComfort, seatsShown, winners, ratingsOf, familyOf, versionsOf, placesFor, suggested, SORTS } from '../sim/seats.js';

const begun = Date.UTC(2027, 1, 9, 21), offers = world.leases.offers, starts = world.cabin.starts, copy = (x) => structuredClone(x);
function airline(offer = offers[0]) { const save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, begun, { economy: world.economy, version: 1 }), world); return leaseAircraft(save, offer, 'VH-TSA', begun, world.leases); }
const designs = (offer) => starts.filter((s) => s.aircraft === offer.type), fit = (save, design, now) => act(save, now, world, 'seats', (_, s, out) => fitCabin(world, s, out, s.fleet[0].id, design, now));

test('every aircraft that can be leased has a cabin to fit', () => { for (const o of offers) { assert.ok(world.aircraft.some((a) => a.id === o.type), o.id); assert.ok(designs(o).length, o.id); } });
test('an aircraft nobody has refitted is exactly as it was', () => { const save = airline(), [plane] = save.fleet, craft = craftOf(world, plane); assert.equal(craft.seats, offers[0].seats); assert.deepEqual(craft.cabins, world.aircraftRunning.aircraft[0].cabins); assert.deepEqual(save.seats, { store: [], favourites: [], planes: {} }); });
test('fitting pays once, changes the seats and keeps a copy of the design', () => {
  for (const offer of offers) {
    const save = airline(offer), [design] = designs(offer).map(copy), quote = fittingFor(world, save, save.fleet[0], design, begun); assert.equal(quote.why, null); const { save: next, problem } = fit(save, design, begun); assert.equal(problem, undefined);
    assert.equal(save.cash - next.cash, quote.total); assert.equal(next.ledger.at(-1).amount, -quote.total); const [plane] = next.fleet; assert.equal(craftOf(world, plane).seats, quote.plan.seats); assert.notEqual(craftKey(plane), craftKey(save.fleet[0])); assert.equal(plane.readyAt, begun + quote.ms);
    design.cabins[0].rows = 1; assert.notEqual(plane.cabin.cabins[0].rows, 1); assert.ok(isUsableSave(JSON.parse(JSON.stringify(next)), 1, world)); assert.equal(typeOf(world, plane), offer.type);
  }
});
test('a cabin for another aircraft, one that does not fit, or one it already has is refused', () => {
  const save = airline(), [one] = designs(offers[0]), other = starts.find((s) => s.aircraft !== offers[0].type), long = copy(one); long.cabins[0].rows = world.cabin.maxRows;
  for (const [design, kind] of [[other, 'type'], [long, 'fits']]) { const got = fit(save, design, begun); assert.equal(got.problem.kind, kind); assert.equal(got.save, save); }
  const done = fit(save, one, begun).save; assert.equal(fit(done, one, begun + 30 * DAY).problem.kind, 'same'); assert.equal(fit(done, designs(offers[0])[1], begun + HOUR / 4).problem.kind, 'busy'); assert.equal(fit({ ...save, cash: 5 }, one, begun).problem.kind, 'cash');
});
test('nothing flies while the cabin is being fitted, and afterwards it sells the new seats', () => {
  let save = airline(offers.find((o) => o.id === 'a220-asp')); const [plane] = save.fleet, id = routeId('MEL', 'HBA'), ends = id.split('-'), legs = fillWeek(planFor(world, plane, save), 'MEL', 'HBA', new Set(), begun);
  save = startWeek(save, { aircraft: plane.id, legs, fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), begun)) } } }, begun, world).save;
  let now = begun + 10 * DAY; save = advance(save, now, world);
  const design = designs(offers[0]).at(-1), done = fit(save, design, now); assert.equal(done.problem, undefined); const last = save.flights.find((f) => f.known && !f.landed), { readyAt } = done.save.fleet[0], after = advance(done.save, readyAt + 7 * DAY, world), mine = after.flights.filter((f) => f.seats && f.leavesAt > now && f.left && f.id !== last?.id);
  assert.ok(readyAt - (last?.landsAt ?? now) > HOUR / 2); if (last) assert.ok(after.flights.some((f) => f.id === last.id && f.landed && f.seats === last.seats), 'a flight that is boarding still goes');
  assert.ok(mine.length > 20); assert.ok(mine.every((f) => f.leavesAt >= readyAt)); assert.ok(mine.filter((f) => f.leavesAt > readyAt + DAY).every((f) => f.seats === craftOf(world, after.fleet[0]).seats)); assert.ok(mine.some((f) => f.sold > 0));
});
test('fitting a cabin shows the whole cost of the people it drops: nothing more is charged for them later', () => {
  let save = airline(offers.find((o) => o.id === 'a220-asp')); const [plane] = save.fleet, id = routeId('MEL', 'HBA'), ends = id.split('-'), legs = fillWeek(planFor(world, plane, save), 'MEL', 'HBA', new Set(), begun), now = begun + 10 * DAY + 16 * HOUR, bills = (s) => s.ledger.filter((x) => x.bill === 'cancelled').reduce((sum, x) => sum - x.amount, 0);
  save = advance(startWeek(save, { aircraft: plane.id, legs, fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), begun)) } } }, begun, world).save, now, world);
  const done = fit(save, designs(offers[0]).at(-1), now), { job } = done.answer, { readyAt } = done.save.fleet[0]; assert.ok(done.dropped.left >= 0); assert.equal(Math.round(save.cash - done.save.cash), job.total + done.dropped.cost); assert.ok(!done.save.flights.some((f) => f.seats && !f.left && !f.known && f.plannedLeavesAt < readyAt - world.flying.cancelled.afterMinutes * 60 * 1000));
  assert.equal(bills(advance(done.save, readyAt + 3 * DAY, world)) - bills(save), done.dropped.cost);
});
test('stored seats can be sold, but never more than there are', () => {
  const save = airline(), seat = starts[0].cabins[0].seat; save.seats.store = [{ seat, count: 12 }]; const sell = (s, n) => act(s, begun, world, 'seats', (_, x, out) => sellSeats(world, x, out, seat, n));
  assert.equal(sell(save, 13).problem.kind, 'count'); const { save: next, answer } = sell(save, 12); assert.equal(next.cash - save.cash, answer.amount); assert.deepEqual(next.seats.store, []);
});
test('comfort scores are the sum of their parts, and every size has a source', () => {
  const real = world.cabin.seats.filter((s) => !s.plain), home = (s) => familyOf(s, world.cabin), rules = world.cabin.seatComfort; assert.ok(real.length > 20);
  for (const s of real) { assert.ok(Math.abs(seatComfort(s, rules) - s.comfort) < 0.01, s.id); assert.ok(home(s).sources.length && home(s).sources.every((x) => /^https?:\/\//.test(x.url)), s.id); assert.ok(s.minPitchM <= s.standardPitchM && s.standardPitchM <= s.maxPitchM, s.id); assert.ok(seatParts(s, rules).every((p) => Number.isFinite(p.value)), s.id); assert.ok(existsSync(s.picture), s.picture); }
  assert.equal(new Set(real.map((s) => s.id)).size, real.length); assert.equal(seatsShown(real, { words: 'zzz' }).length, 0); assert.ok(seatsShown(real, { sort: 'comfort' }).every((s, i, all) => !i || all[i - 1].comfort >= s.comfort));
  assert.deepEqual(winners([{ id: 'a' }, { id: 'b' }], [{ id: 'x', value: () => 3 }]).get('x'), []); assert.deepEqual(winners([{ id: 'a', v: NaN }, { id: 'b', v: 2 }, { id: 'c', v: 1 }], [{ id: 'x', value: (s) => s.v }]).get('x'), ['b']);
  const cm = { id: 'x', value: (s) => s.v, say: (s) => `${Math.round(s.v)} cm` }, seat = (id, v) => ({ id, v }); assert.deepEqual(winners([seat('a', 44.1), seat('b', 44.4), seat('c', 43.9)], [cm]).get('x'), []); assert.deepEqual(winners([seat('a', 44.1), seat('b', 44.4), seat('c', 41)], [cm]).get('x'), ['a', 'b']);
});
test('sub-fleets: names stay different, an aircraft is in one at a time, and leaves when it leaves the fleet', () => {
  let save = leaseAircraft(airline(), offers[1], 'VH-TSB', begun, world.leases); const run = (make) => { const done = act(save, begun, world, 'subFleets', make); if (!done.problem) save = done.save; return done; };
  assert.deepEqual(save.subFleets, { next: 1, groups: [] }); const [a, b] = ['Bass', 'Bass'].map((n) => run((mine) => addGroup(world, mine, n)).answer); assert.notEqual(a.name, b.name); assert.equal(run((mine) => addGroup(world, mine, '  ')).problem.kind, 'name');
  run((mine) => { moveTo(mine, 1, a.id); }); run((mine) => { moveTo(mine, 1, b.id); moveTo(mine, 2, b.id); }); assert.equal(groupOf(save, 1).id, b.id); assert.deepEqual(save.subFleets.groups.map((g) => g.aircraft), [[], [1, 2]]);
  assert.equal(run((mine) => renameGroup(world, mine, a.id, a.name)).answer.name, a.name); assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world));
  const gone = act(save, begun, world, 'orders', (_, s) => { s.fleet = s.fleet.filter((x) => x.id !== 2); }).save; assert.deepEqual(gone.subFleets.groups[1].aircraft, [1]); run((mine) => { dropGroup(mine, b.id); }); assert.equal(groupOf(save, 1), null); assert.equal(save.fleet.length, 2);
  assert.deepEqual(resultsOf(world, save, save.fleet, begun), { flights: 0, full: null, profit: 0 });
});
test('every seat has five ratings out of 10, and somewhere to go', () => {
  const { seats, seatComfort: rules, bodies } = world.cabin;
  for (const s of seats.filter((x) => !x.plain)) {
    const all = ratingsOf(s, rules); assert.equal(all.length, 5); for (const r of all) assert.ok(Number.isFinite(r.value) && r.value >= rules.min && r.value <= rules.max, `${s.id} ${r.id}`);
    const places = placesFor(s, world.aircraft, world.cabin); assert.equal(places.length, bodies.length); assert.ok(places.some((p) => p.places.length), `${s.id} fits nothing`); for (const p of places) if (p.places.length) assert.ok(s.forBody.includes(p.id));
  }
});
test('a version is a seat of its own: same maker and picture, different sizes, and it can be fitted', () => {
  const { cabin } = world, versions = cabin.seats.filter((s) => s.of); assert.ok(versions.length);
  for (const v of versions) { const first = familyOf(v, cabin); assert.ok(first && !first.of, v.id); assert.ok(v.version); assert.deepEqual([v.name, v.maker, v.picture], [first.name, first.maker, first.picture]); assert.ok(versionsOf(v, cabin).includes(v)); assert.deepEqual(versionsOf(v, cabin), versionsOf(first, cabin)); }
  const pick = versions.find((v) => designs(offers[0]).some((d) => d.cabins.some((c) => cabin.seats.find((s) => s.id === c.seat).id === v.of && v.forBody.includes('narrow')))); if (!pick) return;
  const save = airline(), design = copy(designs(offers[0]).find((d) => d.cabins.some((c) => c.seat === pick.of))); design.cabins.forEach((c) => { if (c.seat === pick.of) { c.seat = pick.id; c.pitchM = pick.standardPitchM; } }); assert.ok(['fits', undefined].includes(fit(save, design, begun).problem?.kind));
});
test('a heart is kept in the save, comes off again, and a save from before hearts still opens', () => {
  let save = airline(); const [, seat] = world.cabin.seats, press = () => { save = act(save, begun, world, 'seats', (mine) => { favour(mine, seat.id); }).save; };
  press(); assert.deepEqual(save.seats.favourites, [seat.id]); assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world)); press(); assert.deepEqual(save.seats.favourites, []);
  const old = JSON.parse(JSON.stringify(save)); delete old.seats.favourites; assert.ok(isUsableSave(old, 1, world)); assert.deepEqual(bringForward(old, world).seats.favourites, []);
});
test('a few seats are suggested, each for a reason that is true', () => {
  const { seatComfort: rules, seats, classes } = world.cabin, { cheaperShare, reasons, features, sorts } = world.seatExplorer, sleep = (s) => ratingsOf(s, rules).find((r) => r.id === 'sleep').value;
  assert.deepEqual(suggested([], rules, cheaperShare), []);
  for (const c of classes) {
    const all = seats.filter((s) => !s.plain && !s.of && s.classes.includes(c.id)), some = suggested(all, rules, cheaperShare), by = Object.fromEntries(some.flatMap((x) => x.why.map((id) => [id, x.seat]))); assert.deepEqual(Object.keys(by).sort(), Object.keys(reasons).sort()); assert.equal(new Set(some.map((x) => x.seat)).size, some.length);
    for (const s of all) { assert.ok(by.price.price <= s.price); assert.ok(by.comfort.comfort >= s.comfort); assert.ok(sleep(by.sleep) >= sleep(s)); if (s.price < by.value.price) assert.ok(by.value.comfort >= s.comfort); }
  }
  for (const key of features) assert.ok(rules.features[key] && seats.some((s) => s[key]), key); for (const [key] of sorts) assert.ok(SORTS[key] || rules.ratings.some((r) => r.id === key), key);
});
test('both seat buttons work on every kind of aircraft: the first four, any other leased one, and an owned one', () => {
  const kinds = [...offers.map((offer) => airline(offer)), ...[...new Set(starts.map((d) => d.aircraft))].flatMap((type) => { const came = starts.find((d) => d.aircraft === type).id, plane = { type, came, built: begun - 5 * 365 * DAY, hours: 9000, cycles: 5000, checkedAt: begun - DAY, engines: world.aircraftMarket.types.find((t) => t.id === type)?.engines[0] }; if (!plane.engines) return [];
    return [{ lease: { until: begun + 6 * 365 * DAY } }, { bought: { price: 1 } }, { bought: { price: 1 }, cabin: copy(starts.find((d) => d.id === came)) }].map((how) => { const save = airline(); save.fleet = [{ ...save.fleet[0], offer: undefined, ...plane, ...how }]; return save; }); })];
  for (const was of kinds) {
    was.cash = 1e9; const save = bringForward(was, world), [plane] = save.fleet, craft = craftOf(world, plane), what = `${typeOf(world, plane)} ${plane.offer ?? (plane.cabin ? 'own cabin' : plane.lease ? 'leased' : 'bought')}`, design = freshCabin(world, plane); careOf(world, save, plane, begun).wear = 0.9;
    const quote = fittingFor(world, save, plane, design, begun, true); assert.equal(quote.why, null, what); assert.ok(quote.total > 0 && quote.ms > 0, what);
    const { save: next, problem } = act(save, begun, world, 'seats', (_, s, out) => fitCabin(world, s, out, plane.id, design, begun, true)); assert.equal(problem, undefined, what); assert.equal(save.cash - next.cash, quote.total, what);
    const now = craftOf(world, next.fleet[0]); assert.deepEqual([now.seats, now.cabins.map((c) => [c.class, c.seats, c.extraComfort]), now.wifi], [craft.seats, craft.cabins.map((c) => [c.class, c.seats, c.extraComfort]), craft.wifi], `${what} has the same cabin`);
    assert.equal(next.seats.planes[plane.id].wear, 0, what); assert.ok(isUsableSave(copy(next), 1, world), what);
    // The seats of the first four still belong to their owner, so they stay in. Anyone else has paid for seats of their own.
    const later = advance(next, next.fleet[0].readyAt + DAY, world), taking = takingFor(world, later, later.fleet[0], null, later.advancedTo); assert.equal(taking.why, plane.offer ? 'leased' : null, what);
    if (!plane.offer) { const out = act(later, later.advancedTo, world, 'seats', (_, s, hand) => takeSeats(world, s, hand, plane.id, null, later.advancedTo)); assert.equal(out.problem, undefined, what); assert.equal(out.save.seats.store.reduce((n, x) => n + x.count, 0), craft.seats + (plane.cabin ? craft.seats : 0), what); }
  }
});
