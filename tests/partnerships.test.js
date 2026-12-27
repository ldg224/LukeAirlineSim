// Deals with other airlines and alliances: who agrees, what they bring, what they cost, and that a closed game matches an open one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { weekByRoute } from '../sim/routes.js';
import { freightByRoute } from '../sim/cargo.js';
import { chanceOf, feedTimes, freightTimes, regionalWeek, operatorsFor, commissionFrom, commissionTo, gatePrice } from '../sim/partnerships.js';
import { propose, askProblem, endDeal, signingFor, withdraw, answerOffer, mostTheyPay } from '../sim/systems/partnerships.js';
import { answerRequest, askToJoin, found, inviteAirline, leave, rename, setLogo, setOpen } from '../sim/systems/alliance.js';
import { codeFor, freeAirlines, hasRoom, playerAlliance, needsOf } from '../sim/alliance.js';
import { systems } from '../sim/systems.js';
import { searchAll } from '../app/picker.js';
import { loungeFor } from '../sim/lounges.js';
import { storiesIn } from '../sim/newsroom.js';
import { othersGates, gatesAt, holderOf, rentOf, ownShare, clash } from '../sim/gates.js';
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
  const [front] = world.cabin.classes, last = world.cabin.classes.at(-1), spot = (kind) => ({ at: 'MEL', role: 'departures', kind, ends: ['MEL', 'HBA'] }); assert.equal(loungeFor(world, save, spot(front.id)), null);
  assert.ok(loungeFor(world, withDeal({ kind: 'lounge', airline: 'bluegum', at: 'MEL', cabins: [front.id] }), spot(front.id)).quality > 0); const s = { ...save, alliance: { ...save.alliance, joined: 'crosswind' } }; assert.ok(loungeFor(world, s, spot(front.id))); assert.equal(loungeFor(world, s, spot(last.id)), null);
});
test('joining an alliance needs a big enough airline, and dues are paid every week', () => {
  assert.ok(needsOf(world, save).some((n) => !n.ok)); assert.equal(change(save, 'alliance', (mine, s, out) => askToJoin(world, s, mine, out, 'crosswind', day)).problem.kind, 'needs');
  const asked = { ...save, alliance: { ...save.alliance, asks: [{ id: 'crosswind', answers: 1, yes: true }] } }, joined = advance(asked, now + 2 * DAY, world); assert.equal(joined.alliance.joined, 'crosswind'); assert.ok(feedTimes(world, joined, 'MEL', 'HBA', day) > 1); assert.equal(playerAlliance(world, joined).own, false);
  const without = change(joined, 'alliance', (mine, s, out) => leave(world, s, mine, out), now + 2 * DAY).save; assert.equal(playerAlliance(world, without), null); assert.equal(feedTimes(world, without, 'MEL', 'HBA', day), 1);
});
test('the player can start an alliance and invite airlines that have none', () => {
  const a = change(save, 'alliance', (mine, s, out) => found(world, mine, out, { name: ' Southern Sky ', motto: '', colour: allianceRules.colours[0] })).save; assert.equal(playerAlliance(world, a).name, 'Southern Sky'); assert.equal(a.cash, save.cash - allianceRules.founding);
  assert.equal(change(a, 'alliance', (mine, s, out) => inviteAirline(world, s, mine, out, 'bluegum')).problem.kind, 'have'); const asked = change(a, 'alliance', (mine, s, out) => inviteAirline(world, s, mine, out, 'longreach')).save; asked.alliance.asks[0].yes = true; assert.deepEqual(advance(asked, now + 7 * DAY, world).alliance.own.members, ['longreach']);
});
const ours = (more = {}) => { const s = change(save, 'alliance', (mine, x, out) => found(world, mine, out, { name: 'Southern Sky', motto: '', colour: allianceRules.colours[0] })).save; return { ...s, alliance: { ...s.alliance, ...more } }; };
test('airlines that fly from the same airports ask to join, unless the alliance is closed to them', () => {
  const until = now + 90 * DAY, after = advance(ours(), until, world), shut = advance(change(ours(), 'alliance', (mine) => { setOpen(mine, false); }).save, until, world), asked = after.notes.filter((n) => n.system === 'alliance' && n.kind === 'request'); assert.ok(asked.length > 0); assert.equal(shut.notes.filter((n) => n.kind === 'request').length, 0);
  for (const n of asked) assert.ok(freeAirlines(world, save).some((a) => a.id === n.airline)); assert.ok(after.alliance.requests.length <= allianceRules.requests.most); assert.deepEqual(after.alliance.own.members, []); assert.equal(after.cash, shut.cash);
});
test('a request can be accepted for nothing or turned down, and an alliance can fill up', () => {
  const s = ours({ requests: [{ airline: 'longreach', until: 9 }] }), say = (from, yes) => change(from, 'alliance', (mine, x, out) => answerRequest(world, mine, out, 'longreach', yes)), yes = say(s, true).save, no = say(s, false).save;
  assert.deepEqual(yes.alliance.own.members, ['longreach']); assert.equal(yes.cash, s.cash); assert.deepEqual(yes.alliance.requests, []); assert.deepEqual(no.alliance.own.members, []); assert.equal(change(no, 'alliance', (mine, x, out) => inviteAirline(world, x, mine, out, 'longreach')).problem.kind, 'refused'); assert.equal(say(yes, true).problem.kind, 'gone');
  assert.equal(change(s, 'alliance', (mine, x, out) => inviteAirline(world, x, mine, out, 'longreach')).problem.kind, 'asked'); assert.deepEqual(advance(s, now + 12 * DAY, world).alliance.requests.filter((r) => r.airline === 'longreach' && r.until === 9), []);
  const small = { ...world, allianceRules: { ...allianceRules, mostMembers: 1 } }; assert.equal(hasRoom(small, s.alliance), false); assert.equal(change(s, 'alliance', (mine, x, out) => answerRequest(small, mine, out, 'longreach', true)).problem.kind, 'full');
});
test('members bring freight as well as passengers, and without an alliance nothing changes', () => {
  const ally = { ...save, alliance: { ...save.alliance, joined: 'crosswind' } }, freight = (s) => freightByRoute(world, s, weekByRoute(world, s, now)).reduce((n, r) => n + r.asked, 0); assert.equal(freightTimes(world, save, 'MEL', 'HBA', day), 1); assert.ok(freightTimes(world, ally, 'MEL', 'HBA', day) > 1 && freightTimes(world, ally, 'MEL', 'HBA', day) <= 1 + rules.feedMost);
  assert.ok(freight(ally) > freight(save)); assert.equal(freightTimes(world, withDeal({ kind: 'interline', airline: 'bluegum' }), 'MEL', 'HBA', day), 1);
});
test('an alliance has a code, made from its name when none is given', () => {
  assert.equal(codeFor(world, 'Southern Sky'), 'SS'); assert.equal(codeFor(world, 'Qwerty'), 'QWERT'); assert.equal(codeFor(world, 'Southern Sky', 'sky 1!'), 'SKY1'); const named = (code) => change(ours(), 'alliance', (mine) => rename(world, mine, { ...mine.own, code })); assert.equal(named('x').problem.kind, 'code'); assert.equal(named('one').save.alliance.own.code, 'ONE');
  const old = ours(); for (const key of ['code', 'about']) delete old.alliance.own[key]; for (const key of ['open', 'requests', 'log']) delete old.alliance[key]; assert.ok(isUsableSave(reload(old), 1, world), 'the game checks a save before it fills in what is new'); const open = bringForward(reload(old), world); assert.equal(open.alliance.own.code, 'SS'); assert.equal(open.alliance.open, true); assert.ok(isUsableSave(reload(open), 1, world));
});
test('an alliance can have a small picture as its logo, and never an address', () => {
  const pick = (logo, from = ours()) => change(from, 'alliance', (mine) => setLogo(world, mine, logo)), small = 'data:image/webp;base64,AAAA', own = pick(small).save; assert.equal(own.alliance.own.logo, small); assert.ok(isUsableSave(reload(own), 1, world));
  for (const bad of ['https://example.com/a.png', 'data:image/svg+xml;base64,AAAA', `data:image/webp;base64,${'A'.repeat(world.airlineRules.logoMost)}`]) { assert.equal(pick(bad).problem.kind, 'picture'); const s = reload(own); s.alliance.own.logo = bad; assert.equal(isUsableSave(s, 1, world), false); }
  const kept = change(own, 'alliance', (mine) => rename(world, mine, { ...mine.own, name: 'New Name' })).save; assert.equal(kept.alliance.own.logo, small); assert.equal('logo' in pick(null, own).save.alliance.own, false);
});
test('joining, starting, growing and leaving an alliance is in the news, and a save without that log reads as before', () => {
  const fmt = { whole: String, percent: String, cents: String, count: (n, one, many) => `${n} ${n === 1 ? one : many}` }, read = (s) => storiesIn(world, s, now + DAY, 0, fmt), s = change({ ...ours({ requests: [{ airline: 'longreach', until: 9 }] }) }, 'alliance', (mine, x, out) => answerRequest(world, mine, out, 'longreach', true)).save, gone = change(s, 'alliance', (mine, x, out) => { leave(world, x, mine, out); }).save;
  const told = read(gone), extra = told.filter((x) => !read(save).some((y) => y.id === x.id)); assert.equal(extra.length, 3); for (const x of extra) { assert.ok(x.own); assert.ok(!`${x.headline} ${x.text.join(' ')}`.match(/undefined|null|[{}]/)); } assert.deepEqual(told.filter((x) => !extra.includes(x)), read(save));
  const old = reload(save); delete old.alliance.log; assert.deepEqual(read(old), read(save));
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

const own = (s, gate) => ({ ...s, gates: { ...s.gates, list: [{ id: 1, at: 'MEL', gate: gate.id, since: 0, weekly: rentOf(world, gate) }], nextId: 2 } }), offered = gatesAt(world, 'MEL').find((g) => holderOf(world, 'MEL', g) === 'offered'), yes = (s, ask) => ({ ...s, partnerships: { ...s.partnerships, nextId: 9, asks: [{ id: 8, answers: 1, yes: true, ...ask }] } });
test('a commission works both ways, and a bigger one costs more but is likelier to be agreed', () => {
  const at = (commission) => ({ kind: 'codeshare', airline: 'longreach', commission }), { least, most, standard } = rules.commission, net = (c) => commissionFrom(world, save, 'longreach', day, at(c)) - commissionTo(world, withDeal(at(c)), at(c), day), odds = (c) => chanceOf(world, save, { ...at(c), day }).percent;
  assert.ok(net(least) > net(most) && odds(most) > odds(least)); assert.equal(odds(standard), chanceOf(world, save, { kind: 'codeshare', airline: 'longreach', day }).percent); assert.equal(commissionTo(world, save, { kind: 'codeshare', airline: 'longreach' }, day), 0, 'a deal from before keeps its terms');
});
test('a deal starts and ends on the days chosen, can be taken back, and is kept in past deals', () => {
  const ask = { kind: 'interline', airline: 'longreach', begins: 4, ends: 9 }, at = (n) => advance(yes(save, ask), now + n * DAY, world).partnerships, [soon, on, over] = [at(3), at(5), at(10)]; assert.deepEqual([soon.signed.length, soon.deals.length, on.signed.length, on.deals.length, over.deals.length], [1, 0, 0, 1, 0]); assert.ok(over.past.some((d) => d.why === 'finished'));
  assert.equal(askProblem(world, save, { ...ask, ends: 4 }), 'dates'); const s = yes(save, ask), back = change(s, 'partnerships', (mine, x, out) => withdraw(world, mine, out, 8)).save.partnerships; assert.equal(back.asks.length, 0); assert.equal(back.past[0].why, 'withdrawn'); assert.ok(isUsableSave(reload(advance(s, now + 10 * DAY, world)), 1, world));
});
test('gates can be shared on some days only', () => {
  const theirs = othersGates(world, 'MEL').find((g) => g.freeHoursADay >= 5), of = (days) => ({ kind: 'gate', airline: theirs.airline, airport: 'MEL', gate: theirs.id, weekly: 1, windows: [{ days, from: '05:00', until: '23:00' }] }), share = (days) => ownShare(world, withDeal(of(days)), 'MEL', now);
  assert.ok(share(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) > share(['Mon']) && share(['Mon']) > 0); assert.equal(askProblem(world, save, of([])), 'hours'); assert.equal(clash(of(['Mon']), of(['Tue'])), false); assert.equal(clash(of(['Mon']), of(['Mon', 'Tue'])), true);
});
test('leases can be swapped, taken over and handed over, and selling one never pays its rent back', () => {
  const theirs = othersGates(world, 'MEL')[0], held = own(save, offered), after = (ask) => advance(yes(held, { kind: 'swap', airline: theirs.airline, airport: 'MEL', money: 0, ...ask }), now + 2 * DAY, world), mine = (s) => s.gates.list.map((x) => x.gate);
  const traded = after({ takes: theirs.id, gives: offered.id }); assert.deepEqual(mine(traded), [theirs.id]); assert.equal(holderOf(world, 'MEL', offered, traded), theirs.airline); assert.ok(!othersGates(world, 'MEL', traded).some((g) => g.id === theirs.id)); assert.deepEqual(mine(after({ takes: theirs.id })).length, 2); assert.deepEqual(mine(after({ gives: offered.id })), []); assert.ok(isUsableSave(reload(traded), 1, world));
  const most = mostTheyPay(world, { airport: 'MEL', gives: offered.id }); assert.ok(most < rentOf(world, offered)); assert.equal(askProblem(world, held, { kind: 'swap', airline: theirs.airline, airport: 'MEL', gives: offered.id, money: -most - 1 }), 'much');
  const odds = (money) => chanceOf(world, held, { kind: 'swap', airline: theirs.airline, airport: 'MEL', takes: theirs.id, money, day }).percent; assert.ok(odds(200000) > odds(0));
});
test('our aircraft can fly for another airline, which pays for each flight and sells the seats', () => {
  const [from, to] = id.split('-'), bare = { ...save, timetables: [], routes: [] }, ask = { kind: 'flying', airline: 'bluegum', from, to, flights: 28 }; assert.equal(askProblem(world, bare, ask), null); assert.equal(askProblem(world, save, ask), 'own');
  const s = withDeal(ask), flown = advance(s, now + 14 * DAY, world), late = flown.flights.filter((f) => f.landed && f.leavesAt > now + 10 * DAY); assert.ok(late.length && late.every((f) => !f.sold)); const week = weekByRoute(world, s, now)[0].week; assert.ok(week.profit > 0 && week.profit < profit(save), 'steady, but less than a good route of our own');
  const few = weekByRoute(world, withDeal({ ...ask, flights: 7 }), now)[0].week; assert.ok(few.profit < week.profit, 'flights past the number agreed bring nothing');
});
test('other airlines ask too, and an offer can be accepted, turned down or left', () => {
  let s = save, n = 0; while (!s.partnerships.offers.length && n < 90) { n += 1; s = advance(s, now + n * DAY, world); } const [o] = s.partnerships.offers; assert.ok(o, 'somebody asks within three months'); const answer = (ok) => change(s, 'partnerships', (mine, x, out) => answerOffer(world, x, mine, out, o.id, ok), now + n * DAY).save.partnerships;
  assert.equal(answer(true).deals.length, s.partnerships.deals.length + 1); assert.equal(answer(false).past[0].why, 'turnedDown'); const left = advance(s, now + (n + rules.offers.answerDays + 1) * DAY, world).partnerships; assert.ok(left.past.some((d) => d.id === o.id && d.why === 'lapsed')); assert.ok(isUsableSave(reload(s), 1, world));
});
test('while the Alliance folder is hidden, search finds no alliance, and one the player is in stands still and costs nothing', () => {
  const without = { ...world, menu: world.menu.filter((x) => x.folder !== 'alliance') }, mine = { ...save, alliance: { ...save.alliance, joined: 'crosswind', since: day, asks: [{ id: 'crosswind', answers: 1, yes: true }] } }, search = (w) => searchAll({ ...w, region: json('data/region.json'), settings: json('config/settings.json') }, { fleet: [], cabins: [], routes: [] }, 'crosswind').length;
  assert.equal(search(world), 1); assert.equal(search(without), 0);
  const { bills } = systems().alliance, week = (w) => Array.from({ length: 7 }, (_, i) => bills(w, mine, now, day + i)).flat().length; assert.equal(week(world), 1); assert.equal(week(without), 0);
  assert.deepEqual(advance(mine, now + 2 * DAY, without).alliance, mine.alliance);
});
