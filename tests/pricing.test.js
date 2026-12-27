// Fares by cabin, route and date, and the busy and quiet times of the year.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek } from '../sim/timetable.js';
import { renumber } from '../sim/network.js';
import { forecast } from '../sim/routes.js';
import { startWeek, act, planFor, marketOf, fareFor, bookedBy, advance } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { seasonOn, holidaysOn } from '../sim/seasons.js';
import { DAY, WEEK, mondayOf } from '../sim/clock.js';
import { draftOf, levelOf, setCabin, setFlight, withFares, movedFares, usualFares, limitsOf, routeRows, pricedCabins, weeksAhead, holidaysAhead, tryDraft, tryDate } from '../sim/pricing.js';

const now = Date.UTC(2026, 11, 26, 21), today = Math.floor(now / DAY), add = (list, value) => list.reduce((n, x) => n + value(x), 0), reload = (s) => JSON.parse(JSON.stringify(s));
function flying(home, to, offer) {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === offer), 'VH-TSA', now, world.leases); save.fleet[0].at = home;
  const id = routeId(home, to), ends = id.split('-'), legs = fillWeek(planFor(world, save.fleet[0], save), home, to, new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), now))) } };
  return { save: startWeek(save, { aircraft: 1, legs, fares }, now, world).save, id };
}
const change = (save, how) => act(save, now, world, 'pricing', (mine, s, out) => { how(mine); out.resell(); }).save;
const date = (more) => ({ id: 1, from: today + 1, until: today + WEEK.length, percent: 20, routes: [], ...more });

test('a year of seasons averages out, and people head for the snow in winter and the beach when school is out', () => {
  for (const [a, b] of [['MEL', 'HBA'], ['MEL', 'SYD'], ['AKL', 'ZQN'], ['PER', 'DPS'], ['SYD', 'SIN']]) { const days = Array.from({ length: 365 }, (_, i) => Date.UTC(2027, 0, 1) / DAY + i), mean = add(days, (d) => seasonOn(world, a, b, d)) / days.length; assert.ok(Math.abs(mean - 1) < 0.02, `${a}-${b} ${mean}`); assert.ok(days.every((d) => seasonOn(world, a, b, d) > 0)); assert.equal(seasonOn(world, a, b, days[0]), seasonOn(world, b, a, days[0])); }
  const on = (a, b, month, day) => seasonOn(world, a, b, Date.UTC(2027, month, day) / DAY); assert.ok(on('AKL', 'ZQN', 6, 14) > on('AKL', 'ZQN', 4, 12)); assert.ok(on('MEL', 'HBA', 0, 6) > on('MEL', 'HBA', 5, 9));
  assert.ok(holidaysOn(world, 'MEL', 'SYD', Date.UTC(2027, 2, 26) / DAY).some((h) => h.name === 'Easter'));
});
test('a special fare counts on its own dates and routes, and never leaves what the game allows', () => {
  const { save, id } = flying('MEL', 'HBA', 'a220-asp'), route = save.routes[0], from = route.ends[0], price = (s, day) => fareFor(world, s, route, from, day), usual = marketOf(world, ...route.ends).fare(airportOf(world, from), now);
  const more = change(save, (mine) => mine.dates.push(date())), other = change(save, (mine) => mine.dates.push(date({ routes: ['AAA-BBB'] }))), wild = change(save, (mine) => mine.dates.push(date({ percent: 900 })));
  assert.equal(price(more, today), price(save, today)); assert.equal(price(more, today + 1), Math.round(price(save, today + 1) * 1.2)); assert.equal(price(more, today + WEEK.length + 1), price(save, today + WEEK.length + 1));
  assert.equal(price(other, today + 1), price(save, today + 1)); assert.ok(price(wild, today + 1) <= Math.ceil((usual * world.fares.highestPercent) / 100)); assert.ok(isUsableSave(reload(more), 1, world)); assert.equal(more.pricing.dates[0].routes.includes(id), false);
});
test('a draft changes nothing until it is saved, and a usual fare leaves nothing behind', () => {
  const { save, id } = flying('MEL', 'HBA', 'a220-asp'), was = JSON.stringify(save), kind = pricedCabins(world, save)[0].id; let draft = setCabin(draftOf(save), null, kind, 130);
  assert.equal(draft.cabins[kind], 130); assert.deepEqual(setCabin(draft, null, kind, 100).cabins, {});
  draft = setCabin(draft, id, kind, 90); assert.equal(draft.routes[id][kind], 90); assert.deepEqual(setCabin(draft, id, kind, null).routes, {}); assert.deepEqual(setCabin(draft, id, kind, 130).routes, {});
  draft = { ...draft, fares: { [id]: movedFares(world, save.routes[0], save.routes[0].fares, 10, now) } }; const next = withFares(save, draft); tryDraft(world, save, draft, now);
  assert.equal(JSON.stringify(save), was); assert.deepEqual(next.routes[0].fares, draft.fares[id]); assert.ok(isUsableSave(reload(next), 1, world));
});
test('a route fare moves by a percent, goes back to usual, and stops at the limits', () => {
  const { save } = flying('MEL', 'HBA', 'a220-asp'), route = save.routes[0], usual = usualFares(world, route, now); assert.deepEqual(movedFares(world, route, usual.map((v) => v * 1.4), null, now), usual); assert.deepEqual(movedFares(world, route, usual, 10, now), usual.map((v) => Math.round(v * 1.1)));
  let fares = usual; for (let i = 0; i < 100; i++) fares = movedFares(world, route, fares, 10, now); assert.deepEqual(fares, usual.map((v) => limitsOf(world, v)[1]));
});
test('dearer cabins fill less, and each route says how its cabins sell', () => {
  const { save, id } = flying('MEL', 'HBA', 'a220-asp'), kind = pricedCabins(world, save)[0].id, filled = (s) => routeRows(world, s, now)[0].cabins.find((c) => c.id === kind).filled, at = (percent) => filled(withFares(save, setCabin(draftOf(save), null, kind, percent)));
  assert.ok(at(200) < at(100) && at(100) <= at(60)); const [row] = routeRows(world, save, now); assert.equal(row.id, id); assert.ok(row.cabins.every((c) => c.filled >= 0 && c.filled <= 1 + 1e-9 && c.early >= 0 && !(c.empty && c.early))); assert.ok(Math.abs(row.times - 1) < 0.01);
});
test('the weeks ahead start this week, and a special fare is weighed over its own dates only', () => {
  const { save } = flying('MEL', 'HBA', 'a220-asp'), weeks = weeksAhead(world, save, now, world.pricing.weeks); assert.equal(weeks.length, world.pricing.weeks); assert.equal(weeks[0].monday, mondayOf(today)); assert.ok(weeks.every((w) => w.times > 0 && !w.special.length));
  const list = holidaysAhead(world, save, now, world.pricing.nextHolidays); assert.ok(list.length && list.every((h, i) => h.times > 1 && h.until >= h.from && h.from >= today && (!i || h.from >= list[i - 1].from)));
  assert.equal(tryDate(world, save, date({ percent: 0 }), now), 0); assert.ok(tryDate(world, save, date({ percent: -50 }), now) < 0);
  const added = change(save, (mine) => mine.dates.push(date())); assert.equal(weeksAhead(world, added, now, 3).filter((w) => w.special.length).length, 2);
});
test('an airline with nothing flying has nothing to price', () => {
  const save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: world.economy, version: 1 }), world); assert.deepEqual(routeRows(world, save, now), []); assert.deepEqual(holidaysAhead(world, save, now, 5), []); assert.ok(weeksAhead(world, save, now, 4).every((w) => w.times === 1));
});
const last = world.cabin.classes.at(-1).id, put = (save, draft) => act(save, now, world, 'pricing', (mine, s, out) => { const next = withFares(s, draft, world, now); Object.assign(mine, next.pricing); s.routes = next.routes; s.drafts = next.drafts; out.resell(); }).save, soon = (s, n) => s.flights.find((f) => f.number === n && !f.left);
test('a route follows the airline until it has a fare of its own, and can follow it again', () => {
  const { save, id } = flying('MEL', 'HBA', 'a220-asp'), usual = usualFares(world, save.routes[0], now), all = put(save, setCabin(draftOf(save), null, last, 120)); assert.ok(!save.routes[0].own);
  assert.deepEqual(all.routes[0].fares, usual.map((v) => Math.round(v * 1.2))); assert.equal(levelOf(world, all, id, last), 'airline');
  const own = put(all, { ...draftOf(all), fares: { [id]: usual.map((v) => v - 10) } }), then = put(own, setCabin(draftOf(own), null, last, 90)); assert.deepEqual(then.routes[0].fares, usual.map((v) => v - 10)); assert.equal(levelOf(world, then, id, last), 'route');
  const back = put(then, { ...draftOf(then), fares: { [id]: null } }); assert.deepEqual(back.routes[0].fares, usual.map((v) => Math.round(v * 0.9))); assert.ok(!back.routes[0].own); assert.ok(isUsableSave(reload(back), 1, world));
});
test('one flight can cost something else, for every cabin, and whoever has booked keeps their price', () => {
  const start = flying('MEL', 'HBA', 'a220-asp'), { id } = start, save = advance(start.save, now + 3 * DAY, world), at = save.advancedTo, [leg, other] = [101, 103], kind = pricedCabins(world, save)[0]?.id, price = (s, n) => fareFor(world, s, s.routes[0], 'MEL', today + 8, n);
  let draft = setFlight(draftOf(save), leg, last, 150); if (kind) draft = setFlight(draft, leg, kind, 80); const next = act(save, at, world, 'pricing', (mine, s, out) => { Object.assign(mine, withFares(s, draft, world, at).pricing); out.resell(); }).save;
  assert.equal(price(next, leg), Math.round(price(save, leg) * 1.5)); assert.equal(price(next, other), price(save, other)); assert.equal(levelOf(world, next, id, last, leg), 'flight'); assert.equal(levelOf(world, next, id, last, other), 'airline'); assert.ok(isUsableSave(reload(next), 1, world));
  for (const f of next.flights.filter((x) => x.number === leg && !x.left && x.plannedLeavesAt > at)) { const had = bookedBy(world, save.flights.find((x) => x.id === f.id), at), has = bookedBy(world, f, at); assert.deepEqual([has.sold, has.sales], [had.sold, had.sales]); }
  const named = renumber(next, leg, 501, at, world).save; assert.deepEqual(Object.keys(named.pricing.flights), ['501']); assert.deepEqual(put(next, setFlight(kind ? setFlight(draftOf(next), leg, kind, null) : draftOf(next), leg, last, null)).pricing.flights, {});
});
test('a dearer flight loses people to the airline\'s other flights and to other airlines', () => {
  const { save, id } = flying('MEL', 'HBA', 'saab340-wga'), n = 101, dear = put(save, setFlight(draftOf(save), n, last, 200)), wants = (s, test) => add(s.flights.filter((f) => f.from === 'MEL' && !f.left && test(f.number)), (f) => f.want), week = (s) => forecast(world, s, { aircraft: 1, legs: s.timetables[0].legs, fares: { [id]: s.routes[0] } }, id, now);
  assert.ok(wants(dear, (x) => x === n) < wants(save, (x) => x === n)); assert.ok(wants(dear, (x) => x !== n) >= wants(save, (x) => x !== n)); assert.ok(week(dear).share < week(save).share);
  const big = flying('MEL', 'HBA', 'a220-asp').save, high = put(big, setFlight(draftOf(big), n, last, 200)); assert.ok(wants(high, (x) => x !== n) > wants(big, (x) => x !== n)); assert.ok(wants(high, () => true) < wants(big, () => true));
});
test('an older save keeps every fare, and only a route at the usual fare follows the airline', () => {
  const { save } = flying('MEL', 'HBA', 'a220-asp'), { flights, ...before } = save.pricing, old = (more) => bringForward(reload({ ...save, pricing: before, routes: save.routes.map(({ own, ...r }) => ({ ...r, ...more })) }), world);
  assert.ok(!old({}).routes[0].own); const dear = old({ fares: [300, 310] }); assert.equal(dear.routes[0].own, true); assert.deepEqual(dear.routes[0].fares, [300, 310]); assert.deepEqual(old({}).pricing.flights, {});
});
