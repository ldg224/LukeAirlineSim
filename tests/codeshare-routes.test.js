// Codeshares one route at a time, and the flight numbers each airline puts on the other's flights. SKS Air (SK, Kochi) and Kawung (KW, Jakarta) are the user's own example: SK100 to Jakarta, then SK101 to Sydney, which Kawung flies as KW111.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js'; import { leaseAircraft } from './first-four.js'; import { week } from './made-up.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance, startWeek } from '../sim/live.js'; import { DAY, HOUR } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, meet, metBy, readCard } from '../sim/players.js'; import { learn } from '../sim/systems/alliance.js'; import { learnShares } from '../sim/systems/codeshares.js';
import { AS_IF, asIfShared, partnersAt, shareOver, shareProblem, termsFor, wholeTerms } from '../sim/codeshares.js'; import { alsoSoldAs, codeProblem, codesNow, codesToFree, freeNumber, ownNumbers, setCode } from '../sim/codeshare-numbers.js'; import { feedTimes } from '../sim/partnerships.js'; import { routesToShare, sharedFlights, shareWeek, shareWeeks } from '../sim/routes.js'; import { tripsFor } from '../sim/trips.js'; import { newNumberProblem, numberProblem, renumberAll } from '../sim/network.js'; import { nextNumber, numbersTaken } from '../sim/timetable.js'; import { alsoText, codesOn, operatedBy } from '../app/codes.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, agreements: { ...raw.agreements, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY, [SKS, KAWUNG] = ['a-17', 'b-18'], std = base.partnerships.commission.standard, copy = (x) => JSON.parse(JSON.stringify(x)), add = (l, f) => l.reduce((n, x) => n + f(x), 0), near = (p, q) => assert.ok(Math.abs(p - q) <= 0.1 * Math.max(p, q), `${p} ${q}`);
const at = (s) => worldFor(base, s), run = (s, to) => advance(s, to, at(s));
// An airline with one long aircraft on each route, and its flights numbered as asked: out, back, out, back. later moves its whole week, in minutes: Kawung leaves in the evening, once SKS has landed.
function founded(name, iata, home, towns, me, numbers, spare = 20, later = 0) {
  const w = worldFor(base, null); let s = bringForward(foundAirline({ name, iata, icao: `${iata}X`, home, colour: '#07402f' }, T, w), w); s.cash = 5e8; const offer = base.leases.offers.find((o) => o.type === 'a321neo');
  for (const [i, to] of towns.entries()) { s = bringForward(leaseAircraft(s, offer, `${iata}-A${i}`, s.advancedTo, base.leases), at(s)); const t = s.advancedTo + HOUR, plan = week(s, s.nextAircraftId - 1, home, to, t, { trips: 1, spare }), move = (x) => ({ ...x, at: (x.at + later) % 1440, shift: x.shift + Math.floor((x.at + later) / 1440) }), done = startWeek(s, { ...plan, legs: plan.legs.map(move) }, t, at(s)); assert.equal(done.problem, undefined, JSON.stringify(done.problem)); s = done.save; }
  const all = s.timetables.flatMap((t) => t.legs.map((x) => x.n)); for (const [i, n] of numbers.entries()) { if (all[i] === n) continue; const done = renumberAll(s, [all[i]], n, s.advancedTo, at(s)); assert.ok(!done.problem, done.problem); s = done.save; } s.living.me = me; return s;
}
const first = founded('SKS Air', 'SK', 'COK', ['CGK'], SKS, [100, 102], 140), second = founded('Kawung', 'KW', 'CGK', ['SYD', 'PER'], KAWUNG, [111, 112, 113, 114], 20, 930), now = Math.max(first.advancedTo, second.advancedTo) + HOUR, END = now + 12 * DAY, card = (s, id, when = now) => readCard(at(s), id, cardOf(at(s), s, when));
const sees = (s, c) => { const there = worldFor(base, metBy(base, s, [c])), x = act(s, s.advancedTo, there, 'living', (_, d, out) => meet(there, d, out, [c], { id: s.living.me, stamp: JSON.stringify(c).slice(0, 200) + s.advancedTo + Math.random() })); assert.equal(x.problem, undefined); return x.save; };
const G = 'a-5', group = { id: G, name: 'Constellation', code: 'CO', motto: '', about: '', colour: base.allianceRules.colours[0], leader: SKS, open: true, state: 'open', made: now }, two = [SKS, KAWUNG].map((airline) => ({ airline, group: G, state: 'member', at: now, since: now })), ally = (s) => act(s, now, at(s), 'alliance', (mine, c, out) => learn(at(s), mine, out, { groups: [group], members: two, invites: [] }, s.living.me)).save;
const record = (n, terms, more = {}) => ({ ref: `a-${n}.${now}`, slot: `a-${n}`, version: 'v', state: 'signed', from: SKS, to: KAWUNG, made: now, until: now + DAY, over: shareOver(base, now + DAY), answered: now + 1 + n, terms, ...more });
const hear = (s, list, when = Math.max(now + 9, s.advancedTo)) => { const x = act(s, when, at(s), 'codeshares', (_, c, out) => learnShares(at(s), c, out, list, s.living.me)); assert.equal(x.problem, undefined); return x.save; };
// SKS made both offers. Kawung flies both of these routes.
const SYD = record(0, termsFor(std, 'CGK-SYD', 'to')), PER = record(1, termsFor(5, 'CGK-PER', 'to')), HERS = record(2, termsFor(std, 'CGK-COK', 'from'));
const sk = run(ally(sees(first, card(second, KAWUNG))), now + 1), kw = run(ally(sees(second, card(first, SKS))), now + 1), both = (list, to = END) => [sk, kw].map((s) => run(hear(s, list), to)), ends = (x) => x.trips.map((t) => [t.from, t.to].sort().join('-')), all = (s) => [...shareWeeks(at(s), s, s.advancedTo).values()].flatMap(ends);
const ends2 = (list) => [...new Set(list)].sort(), notes = (s) => s.notes.filter((n) => n.system === 'codeshares');
const number = (s, ref, n, code) => { const f = sharedFlights(at(s), s, s.codeshares.list.find((c) => c.ref === ref), s.advancedTo).find((x) => x.n === n); return act(s, s.advancedTo, at(s), 'codeshares', (mine, c) => setCode(at(s), c, mine, ref, f, code)); };
const trip = (s, from, to) => { const day = Math.floor(s.advancedTo / DAY) + 1; return [0, 1, 2, 3].flatMap((i) => tripsFor(at(s), s, { from, to, day: day + i, cabin: 'economy', people: 1, sort: 'best', straight: false, full: true }, s.advancedTo).list).filter((x) => x.joint); };
const day = (s) => Math.floor(s.advancedTo / DAY) + 1;

test('only the route agreed on is sold together, the same in both games', () => {
  const [a, b] = both([SYD]); assert.deepEqual(ends2(all(a)), ['COK-SYD']); assert.deepEqual(ends2(all(b)), ['COK-SYD']); assert.ok(trip(a, 'COK', 'SYD').length > 0); assert.equal(trip(a, 'COK', 'PER').length, 0, 'Perth isn’t agreed'); assert.equal(trip(b, 'COK', 'PER').length, 0);
  assert.ok(a.flights.filter((f) => f.landed).some((f) => f.joined > 0)); assert.ok(b.flights.filter((f) => f.landed && f.route === 'CGK-SYD').some((f) => f.joined > 0)); assert.ok(b.flights.filter((f) => f.route === 'CGK-PER').every((f) => !f.joined));
  const [x, y] = [a, b].map((s) => shareWeek(at(s), s, SYD.ref, END)); near(x.people, y.people); near(x.earned, y.paid); near(x.paid, y.earned);
});
test('two routes with one partner each have their own commission, and ending one leaves the other', () => {
  const [a, b] = both([SYD, PER]); assert.deepEqual(ends2(all(a)), ['COK-PER', 'COK-SYD']); assert.deepEqual(ends2(all(b)), ['COK-PER', 'COK-SYD']); assert.deepEqual(partnersAt(at(a), a, END).map((p) => p.shares.map((x) => [x.route, x.commission, x.theirs])), [[['CGK-SYD', std, true], ['CGK-PER', 5, true]]]);
  // What the partner's part brings SKS on trips it sold is its fare times that route's commission.
  for (const c of [SYD, PER]) { const [x, y] = [a, b].map((s) => shareWeek(at(s), s, c.ref, END)); assert.ok(x.people > 0); near(x.earned, y.paid); assert.ok(x.paid <= x.ours * c.terms.commission / 100 + 1e-6); }
  const ended = { ...PER, notice: END, by: KAWUNG }, later = [a, b].map((s) => run(hear(s, [SYD, ended]), END + 10 * DAY)); for (const s of later) { assert.deepEqual(ends2(all(s)), ['COK-SYD']); assert.deepEqual(partnersAt(at(s), s, s.advancedTo)[0].shares.map((x) => x.route), ['CGK-SYD']); } assert.equal(notes(later[0]).filter((n) => n.kind === 'notice').length, 1); assert.equal(notes(later[0]).find((n) => n.kind === 'notice').route, 'CGK-PER');
});
test('either airline’s route can be the one, and one for SKS’s own route covers every flight it meets', () => {
  const [a, b] = both([HERS]); assert.deepEqual(ends2(all(a)), ['COK-PER', 'COK-SYD']); assert.deepEqual(ends2(all(b)), ['COK-PER', 'COK-SYD']); assert.deepEqual(partnersAt(at(b), b, END)[0].shares.map((x) => x.theirs), [true]); assert.ok(sharedFlights(at(b), b, HERS, END).some((f) => f.n === 100)); assert.deepEqual(sharedFlights(at(a), a, HERS, END), []);
  // With both covered nobody is counted twice. The small difference is the alliance’s passengers, which stop on one more route.
  const c = { ...a, codeshares: { ...a.codeshares, list: [SYD, HERS] } }, one = add([...shareWeeks(at(c), c, END).values()], (x) => x.people), alone = add([...shareWeeks(at(a), a, END).values()], (x) => x.people); assert.ok(one <= alone && one > 0.98 * alone, `${one} ${alone}`);
});
test('one that covers whole airlines keeps running, and a second for the same route or beside it can’t be made', () => {
  const whole = record(0, wholeTerms(std)), [a] = both([whole]), at_ = now + 9, problem = (list, terms) => shareProblem(base, list, SKS, KAWUNG, terms, at_); assert.deepEqual(ends2(all(a)), ['COK-PER', 'COK-SYD']);
  assert.equal(problem([], wholeTerms(std)), 'terms', 'new ones are for one route'); assert.equal(problem([], termsFor(std, 'CGK-SYD', 'to')), null); assert.equal(problem([SYD], termsFor(5, 'CGK-SYD', 'to')), 'sharing'); assert.equal(problem([SYD], termsFor(std, 'CGK-PER', 'to')), null); assert.equal(problem([{ ...SYD, state: 'offered' }], SYD.terms), 'shareWaiting'); assert.equal(problem([whole], SYD.terms), 'sharingAll'); assert.equal(problem([{ ...whole, notice: at_ }], SYD.terms), null);
  for (const bad of [termsFor(std, 'SYD-CGK', 'to'), termsFor(std, 'CGK-CGK', 'to'), termsFor(std, 'CGK-ZZZ', 'to'), termsFor(std, 'CGK-SYD', 'both'), termsFor(50, 'CGK-SYD', 'to')]) assert.equal(problem([], bad), 'terms');
});
test('the alliance’s passengers stop only on the route it covers', () => {
  const [a, b] = both([SYD]), [x, y] = both([]), feed = (s, ...ends) => feedTimes(at(s), s, ...ends, day(s)); assert.equal(feed(b, 'CGK', 'SYD'), 1); assert.ok(feed(y, 'CGK', 'SYD') > 1); assert.equal(feed(b, 'CGK', 'PER'), feed(y, 'CGK', 'PER'));
  assert.ok(feed(a, 'COK', 'CGK') < feed(x, 'COK', 'CGK'), 'Kawung’s Sydney flights no longer bring SKS extra people'); assert.ok(feed(a, 'COK', 'CGK') > 1, 'its Perth flights still do'); const [w] = both([record(0, wholeTerms(std))]); assert.equal(feed(w, 'COK', 'CGK'), 1);
});
test('the routes to choose from are those that connect, best first, and asking changes nothing', () => {
  const was = JSON.stringify(sk), w = at(sk), list = routesToShare(w, sk, KAWUNG, sk.advancedTo); assert.deepEqual(new Set(list.map((x) => `${x.route} ${x.theirs}`)), new Set(['CGK-SYD true', 'CGK-PER true', 'CGK-COK false']));
  const worth = (x) => { const s = asIfShared(sk, SKS, KAWUNG, termsFor(std, x.route, x.theirs ? 'to' : 'from')), y = shareWeek(w, s, AS_IF, sk.advancedTo); return y.ours + y.earned - y.paid; }, sums = list.map(worth); assert.deepEqual(sums, [...sums].sort((p, q) => q - p)); assert.ok(sums.every((x) => x > 0)); assert.equal(JSON.stringify(sk), was);
});
test('a closed game comes to the same as an open one', () => {
  const list = [SYD, { ...PER, notice: now + 5 * DAY, by: SKS }], shut = run(hear(kw, list), END); let live = hear(kw, list); for (let t = now + 5 * HOUR; t < END; t += 17 * HOUR) live = copy(run(live, t)); live = run(live, END); assert.equal(live.cash, shut.cash); assert.deepEqual(copy(live.flights), copy(shut.flights));
});

test('it says how many want a trip beside how many get a seat, and whose flights are full', () => {
  const [a] = both([SYD]), look = (s) => shareWeek(at(s), s, SYD.ref, END), x = look(a); assert.ok(x.wanted >= x.people && x.people > 0); assert.ok(Math.abs(add(x.trips, (t) => t.wanted) - x.wanted) < 1e-9);
  // With no seats left on the partner's flights nobody gets one, but as many want to go, and the route can still be chosen.
  const full = copy(a); for (const r of Object.values(full.living.airlines[KAWUNG].routes)) r.filled = 100; const y = look(full); assert.equal(y.people, 0); assert.ok(Math.abs(y.wanted - x.wanted) < 0.05 * x.wanted); assert.equal(y.full, 'theirs'); assert.ok(routesToShare(at(full), { ...full, codeshares: { ...full.codeshares, list: [] } }, KAWUNG, END).some((r) => r.route === 'CGK-SYD'));
});

// ---- Flight numbers ----
const [plainA, plainB] = both([SYD]), named = number(plainA, SYD.ref, 111, 101).save, told = sees(plainB, card(named, SKS, END));
test('SK100 then SK101, operated by Kawung as KW111, from both sides', () => {
  const list = sharedFlights(at(plainA), plainA, SYD, END); assert.deepEqual(list.map((f) => f.n).sort(), [111, 112]); assert.ok(list.every((f) => f.meets && f.days.length)); assert.deepEqual(codesNow(at(named), named, END), [{ ref: SYD.ref, n: 111, code: 101, from: 'CGK', to: 'SYD', airline: KAWUNG }]);
  const said = (s) => { const w = at(s), ctx = { world: w, save: s }, x = trip(s, 'COK', 'SYD').find((y) => y.legs.length === 2 && y.legs[0].n === 100); assert.ok(x, 'Kochi to Sydney is one trip'); const [, leg] = x.legs, codes = codesOn(ctx, leg, leg.leavesAt), seller = codes.find((c) => c.airline === x.airline); return [x.legs[0].n, leg.n, seller?.number, operatedBy(ctx, leg.airline, `KW${leg.n}`).replace(/\s/g, ' ')]; };
  assert.deepEqual(said(named), [100, 111, 'SK101', 'Operated by Kawung as KW 111']); assert.deepEqual(said(told), [100, 111, 'SK101', 'Operated by Kawung as KW 111']);
  const flight = { airline: null, n: 111, from: 'CGK', to: 'SYD' }; assert.deepEqual(alsoSoldAs(at(told), told, flight, day(told)), [{ airline: SKS, number: 'SK101' }]); assert.equal(alsoText({ world: at(told), save: told }, alsoSoldAs(at(told), told, flight, day(told))).replace(/\s/g, ' '), 'Also sold as SK 101 by SKS Air'); assert.deepEqual(alsoSoldAs(at(named), named, { ...flight, airline: KAWUNG }, day(named)), [{ airline: null, number: 'SK101' }]);
  assert.deepEqual(alsoSoldAs(at(told), told, { ...flight, n: 112, from: 'SYD', to: 'CGK' }, day(told)), []); assert.equal(trip(named, 'CGK', 'SYD').length, 0, 'SKS can’t sell Jakarta to Sydney by itself');
});
test('a number changes no money and no passengers', () => { const [a, b] = [plainA, named].map((s) => run(s, END + 7 * DAY)); assert.equal(a.cash, b.cash); assert.deepEqual(a.flights, b.flights); });
test('the number has to be free, and nothing else of ours can take it', () => {
  const w = at(plainA), wrong = (s, n, code) => codeProblem(w, s, SYD.ref, n, code); assert.equal(wrong(plainA, 111, 100), 'used'); assert.equal(wrong(plainA, 111, NaN), 'range'); assert.equal(wrong(plainA, 111, base.flying.numbers.highest + 1), 'range'); assert.equal(wrong(plainA, 111, base.flying.emptyNumber), 'empty'); assert.equal(wrong(named, 112, 101), 'shared'); assert.equal(wrong(named, 111, 101), null); assert.equal(number(plainA, SYD.ref, 111, 100).problem.kind, 'used');
  assert.ok(numbersTaken(named).has(101)); assert.notEqual(nextNumber(w, numbersTaken(named), 101), 101); assert.equal(numberProblem(at(named), named, 100, 101), 'sold'); assert.notEqual(newNumberProblem(at(named), named, { aircraft: 1, legs: [] }, { taken: numbersTaken(named) }, 101), null); const free = freeNumber(w, plainA); assert.equal(wrong(plainA, 111, free), null);
  const more = number(named, SYD.ref, 112, 103).save, changed = number(more, SYD.ref, 111, 105).save, gone = number(changed, SYD.ref, 111, null).save; assert.deepEqual(ownNumbers(changed).map((x) => x.code).sort(), [103, 105]); assert.deepEqual(ownNumbers(gone).map((x) => x.code), [103]);
});
const freed = (s) => notes(s).filter((n) => n.kind === 'freed');
test('a new time keeps the number; a renumbered, moved or dropped flight frees it and says so', () => {
  const change = (how) => { const c = copy(card(plainB, KAWUNG, END)); c.planes = c.planes.map((p) => ({ ...p, legs: how(p.legs) })); c.routes['CGK-MEL'] = { ...c.routes['CGK-SYD'] }; return hear(sees(named, c), [SYD]); }, is = (x) => x.n === 111;
  const moved = change((legs) => legs.map((x) => (is(x) ? { ...x, at: (x.at + 45) % 1440 } : x))); assert.equal(ownNumbers(moved).length, 1); assert.deepEqual(freed(moved), []);
  for (const how of [(l) => l.filter((x) => !is(x)), (l) => l.map((x) => (is(x) ? { ...x, n: 211 } : x)), (l) => l.map((x) => (is(x) ? { ...x, to: 'MEL' } : x))]) { const s = change(how); assert.deepEqual(ownNumbers(s), []); assert.equal(freed(s).length, 1); assert.equal(freed(s)[0].why, 'gone'); assert.ok(!numbersTaken(s).has(101)); }
  const away = copy(named); delete away.living.airlines[KAWUNG]; assert.deepEqual(codesToFree(at(away), away, END), [], 'a card that is only missing frees nothing');
});
test('when the route’s codeshare ends its numbers are freed, not before, and only its own', () => {
  const [a] = both([SYD, PER]), s = number(number(a, SYD.ref, 111, 101).save, PER.ref, 113, 103).save, over = { ...SYD, notice: END, by: KAWUNG }, soon = run(hear(s, [over, PER]), END + 2 * DAY); assert.equal(ownNumbers(soon).length, 2); const later = run(soon, END + 10 * DAY); assert.deepEqual(ownNumbers(later).map((x) => x.code), [103]); assert.deepEqual(freed(later).map((n) => [n.code, n.why]), [['SK 101', 'over']]);
  const gone = hear(s, [PER]); assert.deepEqual(ownNumbers(gone).map((x) => x.code), [103]);
});
test('what a card says about numbers is checked, and a save with them opens', () => {
  const c = cardOf(at(named), named, END); assert.deepEqual(c.codes, [{ ref: SYD.ref, n: 111, code: 101 }]); assert.deepEqual(readCard(at(named), SKS, { ...c, codes: [...c.codes, { ref: 5, n: 1, code: 2 }, { ref: SYD.ref, n: 1, code: 1e9 }, null] }).codes, c.codes); assert.ok(isUsableSave(copy(named), 1, at(named))); assert.ok(!isUsableSave({ ...copy(named), codeshares: { ...named.codeshares, numbers: [{ ref: 1 }] } }, 1, at(named)));
  const old = copy(plainA); delete old.codeshares.numbers; assert.ok(isUsableSave(old, 1, at(old))); assert.deepEqual(bringForward(old, at(old)).codeshares.numbers, []);
});
