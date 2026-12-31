import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { DAY, WEEK, weekday } from '../sim/clock.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { airportOf, routeId } from '../sim/demand.js';
import { fillWeek } from '../sim/timetable.js';
import { craftOf } from '../sim/fleet.js';
import { advance, startWeek, changeService, planFor, marketOf, bookedBy, fareOn, hoursLeftAt } from '../sim/live.js';
import { settledWith } from '../sim/cabin-care.js';
import { forecast, weekProfit, matchedFares, tryService } from '../sim/routes.js';
import { scoreOf, newProfile, firstService, serviceOf, profileOn, profileEffect, cabinEffect, cabinOn, isUsableService, completeService, shownIn, leaveOut, withoutProfile, workShare, routeHours, bandAt } from '../sim/service.js';

const rules = world.service, now = Date.UTC(2027, 1, 1, 5), clone = (x) => JSON.parse(JSON.stringify(x)), craft = (id) => craftOf(world, { offer: id }), style = (id) => newProfile(world, 1, 'One', id), effect = (p, a, b, id = 'a321neo-sin') => profileEffect(world, p, craft(id), a, b), total = (e) => e.pay + e.net, add = (list) => list.reduce((n, x) => n + x, 0);
const changed = (from, change) => { const p = clone(style(from)); change(p); return p; }, every = (p, change) => Object.values(p.cabins).forEach(change), withStyle = (id) => ({ ...firstService(world), profiles: [style(id)] });
// An airline already flying one route, a few days in.
function flying(a = 'MEL', b = 'HBA', offer = 'a220-asp', times = 1) {
  const found = foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: a, colour: '#07402f' }, now, { economy: world.economy, version: 1 }), save = leaseAircraft(found, world.leases.offers.find((o) => o.id === offer), 'VH-TST', now, world.leases);
  const id = routeId(a, b), ends = [a, b], legs = fillWeek(planFor(world, save.fleet[0], save), a, b, new Set(), now), fares = ends.map((x) => Math.round(marketOf(world, a, b).fare(airportOf(world, x), now) * times)), done = startWeek(save, { aircraft: 1, legs, fares: { [id]: { ends, fares } } }, now, world);
  assert.equal(done.problem, undefined); return { save: advance(done.save, now + 9 * DAY, world), id, ends, legs, at: now + 9 * DAY };
}

test('every style fills in every cabin, and the usual one is worth exactly nothing extra', () => {
  for (const s of rules.styles) { const service = withStyle(s.id); assert.ok(isUsableService(world, service), s.id); assert.deepEqual(completeService(world, service), service, s.id); }
  for (const [a, b, id] of [['CBR', 'SYD', 'atr72-chc'], ['MEL', 'PER', 'a220-asp'], ['SYD', 'SIN', 'a321neo-sin']]) { const e = effect(style(rules.usual), a, b, id); assert.ok(Math.abs(e.pay) < 1e-9 && Math.abs(e.foodTimes - 1) < 1e-9, `${a}-${b}`); }
});
test('a better style is worth more to passengers and costs more to give', () => {
  for (const [a, b] of [['MEL', 'BNE'], ['SYD', 'PER'], ['SYD', 'SIN']]) { const list = rules.styles.map((s) => effect(style(s.id), a, b)); list.slice(1).forEach((e, i) => { assert.ok(e.pay > list[i].pay, `${a}-${b} ${rules.styles[i + 1].id}`); assert.ok(e.food + e.other > list[i].food + list[i].other); assert.ok(e.cabins[0].score > list[i].cabins[0].score); }); }
});
test('short flights suit simple service and long ones suit good service', () => {
  const best = (a, b, id) => rules.styles.map((s) => ({ id: s.id, v: total(effect(style(s.id), a, b, id)) })).sort((x, y) => y.v - x.v).map((x) => x.id);
  const [first, , middle, , last] = rules.styles.map((s) => s.id); assert.equal(best('CBR', 'SYD', 'atr72-chc')[0], first); assert.equal(best('CBR', 'SYD', 'atr72-chc').at(-1), last); assert.equal(best('SYD', 'SIN')[0], last); assert.equal(best('SYD', 'SIN').at(-1), first); assert.ok(best('SYD', 'AKL').indexOf(middle) > 0, 'the usual style is never the only good one');
});
test('silly choices leave less money than sensible ones', () => {
  const usual = (a, b) => total(effect(style(rules.usual), a, b)), silly = { fees: changed(rules.usual, (p) => { p.bagFee = rules.bags.feeTo; p.seatFee = rules.seatFee.feeTo; }), meals: changed(rules.usual, (p) => every(p, (c) => Object.assign(c.items.main, { on: true, sale: false, from: 0, style: 3, q: 4, plate: 4, fork: 3, mains: 6 }))), all: changed(rules.styles.at(-1).id, (p) => every(p, (c) => Object.values(c.items).forEach((x) => Object.assign(x, { on: true, sale: false, from: 0, q: 4 })))) };
  for (const [name, p] of Object.entries(silly)) assert.ok(total(effect(p, 'MEL', 'HBA')) < usual('MEL', 'HBA') - 3, name);
});
test('things only count on flights long enough to be served them, and a dear price sells less', () => {
  const at = { hours: 2, work: 0.4, screens: 'none', wifi: 'none' }, late = changed(rules.usual, (p) => every(p, (c) => Object.assign(c.items.main, { on: true, from: 6 }))), look = (p, more) => cabinEffect(world, p, 'economy', { ...at, ...more });
  assert.equal(look(late).parts.main.worth, 0); assert.equal(look(late).parts.main.cost, 0); assert.ok(look(late, { hours: 7 }).parts.main.worth > 0);
  const beer = (price) => look(changed('low', (p) => every(p, (c) => Object.assign(c.items.beer, { on: true, sale: true, price })))).parts.beer; assert.ok(beer(12).sold > beer(30).sold && beer(12).worth > beer(30).worth); assert.equal(beer(99).sold, 0);
  assert.equal(look(style('best')).parts.films.worth, 0, 'no films without screens'); assert.ok(look(style('best'), { screens: 'small' }).parts.films.worth > 0); assert.ok(look(style('best')).parts.stream.worth > 0);
});
test('people miss out when there are more meals than the aircraft can carry', () => {
  const full = craft('a321neo-sin'), small = { ...full, id: 'small', meals: full.meals / 4 }, p = style('full'), one = profileEffect(world, p, full, 'MEL', 'BNE'), other = profileEffect(world, p, small, 'MEL', 'BNE'); assert.equal(one.covered, 1); assert.ok(other.covered < 1 && other.food < one.food && other.pay < one.pay);
});
test('a route uses the profile for its length unless it has its own', () => {
  const two = { ...style('best'), id: 2 }, hours = routeHours(world, 'MEL', 'PER'), save = { service: { ...firstService(world), nextId: 3, profiles: [style('low'), two], bands: rules.bands.map((_, i) => (i === bandAt(rules, hours) ? 2 : 1)), own: { [routeId('MEL', 'HBA')]: 2 } } };
  assert.ok(isUsableService(world, save.service)); assert.equal(profileOn(world, save, 'PER', 'MEL').id, 2); assert.equal(profileOn(world, save, 'HBA', 'MEL').id, 2); assert.equal(profileOn(world, save, 'MEL', 'SYD').id, 1); assert.ok(workShare(world, 'PER', 'KTA') > workShare(world, 'SYD', 'OOL'));
});
test('a damaged service is turned away, and items added to the game later are filled in', () => {
  const good = firstService(world), damage = [(s) => { s.bands[0] = 9; }, (s) => { s.bands.pop(); }, (s) => { s.own['MEL-HBA'] = 7; }, (s) => { s.profiles = []; }, (s) => { s.profiles[0].bagFee = -1; }, (s) => { s.profiles[0].name = ' '; }, (s) => { s.profiles[0].cabins.economy.items.main.q = 9; }, (s) => { s.profiles[0].cabins.economy.library = 'x'; }, (s) => { s.profiles[0].cabins.economy.wifi = 'maybe'; }, (s) => { s.nextId = null; }, (s) => { s.profiles.push(clone(s.profiles[0])); }];
  damage.forEach((change, i) => { const s = clone(good); change(s); assert.equal(isUsableService(world, s), false, `damage ${i} got through`); });
  const old = clone(good); delete old.profiles[0].cabins.economy.items.soft; delete old.profiles[0].cabins.plus; assert.ok(isUsableService(world, old)); const full = completeService(world, old); assert.equal(full.profiles[0].cabins.economy.items.soft.on, false); assert.ok(full.profiles[0].cabins.plus.items.main);
});

test('changing the service changes what flights earn, and booked passengers keep their seat and price', () => {
  const { save, id, ends, at } = flying(), before = new Map(save.flights.filter((f) => !f.left && f.seats).map((f) => [f.id, bookedBy(world, f, at)])), service = withStyle('full'), done = changeService(save, service, at, world); assert.equal(done.problem, undefined);
  let booked = 0; for (const f of done.save.flights) if (!f.left && before.has(f.id)) { booked += before.get(f.id).sold; assert.deepEqual(bookedBy(world, f, at), before.get(f.id)); } assert.ok(booked > 500);
  const want = (s) => add(s.flights.filter((f) => !f.left).map((f) => f.want)); assert.ok(want(done.save) >= want(save)); assert.ok(weekProfit(world, done.save, at) !== weekProfit(world, save, at)); assert.equal(save.service, undefined, 'the old save is not touched');
  const matched = matchedFares(world, save, service, at), route = save.routes[0]; assert.ok(matched[id].fares.every((v, i) => v > route.fares[i])); const raised = changeService(save, service, at, world, matched).save; assert.deepEqual(raised.routes[0].fares, matched[id].fares); assert.deepEqual(raised.routes[0].ends, ends);
  assert.ok(isUsableSave(clone(raised), 1, world)); const later = advance(raised, at + 30 * DAY, world); assert.equal(add(later.ledger.map((x) => x.amount)), later.cash);
});
test('a service that needs too long on the ground is refused, and says which aircraft', () => {
  const { save: easy, legs, at } = flying(), fixed = startWeek(easy, { aircraft: 1, legs: legs.map((x) => ({ ...x, follows: null, shift: 0 })), fares: {} }, at, world), { save } = fixed, slow = changed('best', (p) => every(p, (c) => ['main', 'second', 'third'].forEach((k) => Object.assign(c.items[k], { on: true, sale: false, from: 0, style: 3 })))), done = changeService(save, { ...firstService(world), profiles: [slow] }, at, world);
  assert.equal(fixed.problem, undefined); assert.equal(done.problem?.kind, 'soon'); assert.equal(done.aircraft, 1); assert.equal(done.save, save);
  const loose = changeService(easy, { ...firstService(world), profiles: [slow] }, at, world); assert.equal(loose.problem, undefined, 'flights that wait for the aircraft just leave later'); assert.ok(loose.save.timetables[0].legs.some((x, i) => x.at !== easy.timetables[0].legs[i].at || x.shift !== easy.timetables[0].legs[i].shift));
});
test('each day can have its own fare, both ways, and new bookings pay it', () => {
  const { save, id, ends, legs, at } = flying('MEL', 'BNE', 'a321neo-sin'), [route] = save.routes, fares = { [id]: { ends, fares: route.fares, byDay: { Fri: 20, Sat: -15 } } }, done = startWeek(save, { aircraft: 1, legs, fares }, at, world).save, [now] = done.routes;
  assert.equal(fareOn(now, ends[0], 'Mon'), route.fares[0]); assert.equal(fareOn(now, ends[1], 'Fri'), Math.round(route.fares[1] * 1.2)); for (const f of done.flights) if (!f.left && f.seats) assert.equal(f.fare, fareOn(now, f.from, weekday(f.day)));
  const plain = forecast(world, save, { aircraft: 1, legs, fares: { [id]: route } }, id, at), days = forecast(world, save, { aircraft: 1, legs, fares }, id, at); assert.ok(days.days.Fri.sold <= plain.days.Fri.sold && days.days.Sat.sold >= plain.days.Sat.sold); assert.equal(days.days.Mon.sold, plain.days.Mon.sold); assert.equal(Object.keys(days.days).length, WEEK.length); assert.ok(isUsableSave(clone(done), 1, world));
  const back = startWeek(done, { aircraft: 1, legs, fares: { [id]: { ends, fares: route.fares } } }, at, world).save; assert.equal(back.routes[0].byDay, undefined, 'and goes back to one fare');
});
test('an airline from before service profiles gets one, and its fares keep their distance from the usual fare', () => {
  const { save, ends, at } = flying('MEL', 'HBA', 'a220-asp', 1.2), { before } = world.fares, times = marketOf({ ...world, fares: { ...world.fares, ...before } }, ...ends).fare(airportOf(world, ends[0]), at) / marketOf(world, ...ends).fare(airportOf(world, ends[0]), at), old = clone(save); old.routes[0].fares = old.routes[0].fares.map((v) => Math.round(v * times)); for (const f of old.flights) { f.fare = Math.round(f.fare * times); f.each *= times; f.heldSales = Math.round(f.heldSales * times); }
  assert.ok(isUsableSave(old, 1, world)); const opened = bringForward(old, world); assert.equal(opened.service.profiles.length, 1); assert.ok(Math.abs(opened.routes[0].fares[0] - save.routes[0].fares[0]) <= 1); assert.equal(opened.cash, old.cash);
  const sold = (s) => s.flights.filter((f) => !f.left && f.seats).map((f) => bookedBy(world, f, at)); assert.deepEqual(sold(opened), sold(old), 'booked seats keep their price'); assert.ok(opened.flights.filter((f) => !f.left && f.seats).every((f) => f.fare === opened.routes[0].fares[f.from === ends[0] ? 0 : 1]), 'the rest go on sale at the new fare');
  assert.deepEqual(bringForward(clone(opened), world).routes, opened.routes, 'and only once'); assert.equal(serviceOf(world, opened), opened.service);
});
test('two meals fit on every aircraft, so the first service never leaves anyone out', () => {
  for (const o of world.leases.offers) for (const s of rules.styles.slice(0, rules.styles.findIndex((x) => x.id === rules.usual) + 1)) { const c = craft(o.id), [a, b] = c.rangeKm > 4000 ? ['SYD', 'SIN'] : ['CBR', 'SYD'], e = effect(style(s.id), a, b, o.id); assert.ok(e.meals <= c.meals && e.covered === 1, `${o.id} ${s.id} ${e.meals} of ${c.meals}`); }
});
test('the change shown before saving is what the airline gets after saving', () => {
  const { save, at } = flying(), service = withStyle('full'), before = weekProfit(world, save, at);
  for (const match of [true, false]) {
    const tried = tryService(world, save, service, at, match), done = changeService(save, service, at, world, tried.fares); assert.equal(done.problem, undefined);
    // A new way of cleaning is felt once the cabins have settled to it, which is the normal week that is shown.
    assert.ok(Math.abs(weekProfit(world, settledWith(world, save, done.save), at) - before - tried.by) < 1, `${match}`); assert.equal(Object.keys(tried.fares).length > 0, match);
  }
  assert.ok(Math.abs(tryService(world, save, save.service ?? firstService(world), at, true).by) < 1);
});
test('a cabin the aircraft does not have still shows what it would be worth', () => {
  const c = craft('a321neo-sin'), p = style('full'), seen = world.cabin.classes.map(({ id }) => cabinOn(world, p, id, c, 'MEL', 'PER')); assert.deepEqual(seen.map((x) => x.seats > 0), world.cabin.classes.map(({ id }) => c.cabins.some((x) => x.class === id)));
  for (const x of seen) { assert.ok(x.score > 0 && x.score <= rules.marks); assert.ok(Math.abs(x.pay + x.sold + x.fees - x.food - x.other - x.leaves) < 1e-9); }
});
test('the forecast says how full each day is, and a day that sells out sooner has more people wanting it', () => {
  const { save, id, ends, legs, at } = flying(), day = (byDay) => forecast(world, save, { aircraft: 1, legs, fares: { [id]: { ends, fares: save.routes[0].fares, byDay } } }, id, at).days, [plain, dear] = [day(), day({ Fri: 40 })];
  assert.ok(dear.Fri.sold < plain.Fri.sold); assert.ok(Math.abs(dear.Mon.sold - plain.Mon.sold) < 1e-9); for (const d of WEEK) assert.ok(plain[d].sold <= plain[d].seats && plain[d].flights > 0);
  const { curve } = world.bookings; assert.equal(hoursLeftAt(world, 0), curve[0].hoursToGo); assert.equal(hoursLeftAt(world, 1), curve.at(-1).hoursToGo); assert.ok(hoursLeftAt(world, 0.5) > hoursLeftAt(world, 0.8));
});
test('a profile with nothing on board never scores above a style that serves something', () => {
  const empty = newProfile(world, 9, 'Empty');
  for (const [a, b, id] of [['MEL', 'LST', 'saab340-wga'], ['MEL', 'BNE', 'a220-asp'], ['MEL', 'PER', 'a321neo-sin'], ['SYD', 'SIN', 'a321neo-sin']]) for (const c of world.cabin.classes) {
    const score = (p) => cabinOn(world, p, c.id, craft(id), a, b).score, none = score(empty);
    for (const s of rules.styles) assert.ok(score(style(s.id)) > none, `${a}-${b} ${c.id} ${s.id}: ${score(style(s.id)).toFixed(2)} against ${none.toFixed(2)}`);
  }
});
test('any profile but the last can be deleted, and a cabin can be left out and added back', () => {
  const first = firstService(world), two = { ...first, nextId: 3, profiles: [...first.profiles, newProfile(world, 2, 'Other', world.service.usual)], own: { 'MEL-PER': 1, 'HBA-MEL': 2 } }, left = withoutProfile(two, 1);
  assert.deepEqual(left.profiles.map((p) => p.id), [2]); assert.ok(left.bands.every((x) => x === 2)); assert.deepEqual(left.own, { 'HBA-MEL': 2 }); assert.ok(isUsableService(world, left)); assert.equal(withoutProfile(left, 2), left);
  const p = first.profiles[0], kinds = world.cabin.classes.map((c) => c.id), out = leaveOut(world, p, kinds[0], true), kept = { ...first, profiles: [out] };
  assert.deepEqual(shownIn(world, out).map((c) => c.id), kinds.slice(1)); assert.deepEqual(out.cabins, p.cabins); assert.ok(isUsableService(world, kept)); assert.deepEqual(completeService(world, kept), kept); assert.deepEqual(leaveOut(world, out, kinds[0], false), p);
  const one = kinds.reduce((x, kind) => leaveOut(world, x, kind, true), p); assert.equal(shownIn(world, one).length, 1); for (const without of [kinds, ['none'], 'first']) assert.equal(isUsableService(world, { ...first, profiles: [{ ...p, without }] }), false);
});
test('Wi-Fi never costs a mark, free scores best, and it matters more on longer flights', () => {
  for (const s of rules.styles) for (const { id } of world.cabin.classes) {
    const score = (hours, wifi, fitted = 'fast', price = rules.wifi.price) => scoreOf(rules, id, cabinEffect(world, changed(s.id, (p) => every(p, (c) => Object.assign(c, { wifi, wifiPrice: price }))), id, { hours, work: 0.4, screens: 'none', wifi: fitted })), gains = [];
    for (const hours of [1.5, 4.5, 9]) { const none = score(hours, 'none', 'none'), sold = score(hours, 'sale'), free = score(hours, 'free'), dear = score(hours, 'sale', 'fast', rules.wifi.priceTo), what = `${s.id} ${id} ${hours}`; assert.equal(score(hours, 'none'), none, what); assert.ok(none <= dear && dear <= sold && sold <= free, what); if (none > 0 && free < rules.marks) { assert.ok(none < dear && dear < sold && sold < free, what); gains.push([none, free]); } }
    if (s.id === rules.usual && gains.length === 3) assert.ok(gains[2][1] - gains[2][0] > gains[1][1] - gains[1][0] && gains[1][1] - gains[1][0] > gains[0][1] - gains[0][0], id);
  }
});
test('Wi-Fi is still worth the same to people when they choose, and still earns the same', () => {
  const at = { hours: 6, work: 0.4, screens: 'none', wifi: 'standard' }, look = (wifi) => cabinEffect(world, changed(rules.usual, (p) => every(p, (c) => Object.assign(c, { wifi }))), 'economy', at), none = look('none'), sold = look('sale'), free = look('free');
  assert.ok(sold.worth > none.worth && free.worth > sold.worth && sold.sold > none.sold && free.sold === none.sold); assert.ok(Math.abs((sold.worth - none.worth) / (free.worth - none.worth) - rules.sale.worthTimes) < 1e-9);
});
test('faster Wi-Fi is marked higher and draws a few more people than the ordinary kind, but only when it is switched on', () => {
  const plane = craft('a321neo-sin'), on = (wifi, setting) => profileEffect(world, changed(rules.usual, (p) => every(p, (c) => Object.assign(c, { wifi: setting }))), { ...plane, wifi, fitted: `test ${wifi}` }, 'SYD', 'SIN'), usual = (wifi) => profileEffect(world, style(rules.usual), { ...plane, wifi, fitted: `test ${wifi}` }, 'SYD', 'SIN');
  for (const setting of ['sale', 'free']) { const [none, slow, fast] = ['none', 'standard', 'fast'].map((w) => on(w, setting)); fast.cabins.forEach((c, i) => assert.ok(c.score > slow.cabins[i].score && slow.cabins[i].score > none.cabins[i].score, `${setting} ${c.id}`)); assert.ok(fast.pay > slow.pay && fast.pay - slow.pay < slow.pay - on('standard', 'none').pay, setting); assert.equal(fast.net, slow.net); }
  assert.ok(Math.abs(on('fast', 'none').pay - on('standard', 'none').pay) < 1e-9); assert.deepEqual(on('fast', 'none').cabins.map((c) => c.score), on('standard', 'none').cabins.map((c) => c.score));
  assert.ok(Math.abs(usual('standard').pay - usual('none').pay) < 1e-9 && usual('fast').pay > usual('standard').pay);
});
