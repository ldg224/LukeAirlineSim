// Aircraft that one real player sells or leases straight to another: who may do what, that an aircraft is only ever in one fleet, and that both games come to the same money however long either of them was away.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js'; import { makeStore } from './store-help.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance, startWeek } from '../sim/live.js'; import { DAY, HOUR } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { wordsFor } from '../sim/systems.js';
import { cardOf, meet, metBy, readCard } from '../sim/players.js'; import { takeNow } from '../sim/systems/market.js'; import { giveUp } from '../sim/systems/orders.js'; import { fitCabin } from '../sim/systems/seats.js'; import { weekProblems } from '../sim/routes.js'; import { distanceKm } from '../sim/geo.js'; import { airportOf } from '../sim/demand.js'; import { forSale } from '../sim/aircraft-market.js'; import { week } from './made-up.js';
import { breakFee, dealStanding, isPromised, leaseSpan, paidBy, rangeFor, readDealTerms } from '../sim/aircraft-deals.js'; import { readAgreement } from '../sim/agreements.js'; import { backEarly, cantOffer, cantTake, learnDeals, termsFor } from '../sim/systems/deals.js'; import { makeAgreements } from '../app/online/agreements.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, agreements: { ...raw.agreements, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY, W = 7 * DAY, RICH = 1e9, rules = base.aircraftDeals;
const at = (save) => worldFor(base, save), copy = (x) => JSON.parse(JSON.stringify(x)), fmt = { money: String, date: String, whole: String };
const founded = (name, iata, home, uid) => { const w = worldFor(base, null), s = bringForward(foundAirline({ name, iata, icao: `${iata[0]}XQ`, home, colour: '#07402f' }, T, w), w); s.living.me = `${uid}-${s.foundedAt}`; s.cash = RICH; return s; };
const run = (save, now, job, system = 'market') => { const w = at(save), done = act(save, now, w, system, (mine, x, out) => job(w, x, out, mine)); assert.equal(done.problem, undefined, JSON.stringify(done.problem)); return done.save; };
// The one for sale in its country with the shortest flight to a big city, because they are parked all over the world.
const withPlane = (save, kind) => { const [x] = save.market.list.filter((y) => !y.held && airportOf(base, y.at).country === airportOf(base, save.airline.home).country).sort((a, b) => far(a.at, near(a)) - far(b.at, near(b))); return run(save, T + HOUR, (w, s, out) => takeNow(w, s, out, { id: x.id, kind }, T + HOUR)); };
// Somewhere close enough for any of them.
const near = ({ at: from }) => ['SYD', 'MEL', 'BNE', 'AKL', 'WLG'].filter((x) => x !== from).sort((a, b) => far(from, a) - far(from, b))[0], far = (a, b) => distanceKm(airportOf(base, a), airportOf(base, b), base.astronomy);
const money = (save, from = 0) => save.ledger.slice(from).reduce((n, x) => n + x.amount, 0), letters = (save) => save.fleet.map((p) => p.registration), kind = (done) => done.problem?.kind;

// Two players, a and b, each with the game's own way to the store. a has one aircraft.
async function setup(job, how = 'buy') {
  const store = makeStore(T + 2 * HOUR), web = globalThis.fetch; globalThis.fetch = store.fetch;
  try {
    const p = { store, a: { save: withPlane(founded('Ay Air', 'A1', 'MEL', 'a'), how) }, b: { save: founded('Bee Air', 'B1', 'SYD', 'b') } }; p.reg = p.a.save.fleet[0].registration;
    const online = (uid) => makeAgreements({ world: base, cloud: store.device(uid), now: () => store.at }); p.online = online; for (const uid of ['a', 'b']) Object.assign(p[uid], { net: online(uid), me: p[uid].save.living.me });
    p.card = (x) => readCard(base, x.me, copy(cardOf(at(x.save), x.save, x.save.advancedTo)));
    p.meets = (x, other) => { const cards = [p.card(other)], w = worldFor(base, metBy(base, x.save, cards)), done = act(x.save, x.save.advancedTo, w, 'living', (_, s, out) => meet(w, s, out, cards, { id: x.me, stamp: String(p.store.at) })); assert.equal(done.problem, undefined); x.save = done.save; };
    // Opening the game: hear at the moment it was last flown, then fly on, then hear again as things are now.
    p.hears = (x, live) => { const found = x.net.dealsOf(x.me); x.save = run(x.save, live ? store.at : x.save.advancedTo, (w, s, out) => learnDeals(w, s, out, found, x.me, live), 'deals'); };
    p.opens = async (x) => { const other = x === p.a ? p.b : p.a; await x.net.look(); p.hears(x, false); p.meets(x, other); x.save = advance(x.save, Math.max(store.at, x.save.advancedTo), at(x.save)); p.hears(x, true); };
    p.does = async (x, what, ...given) => { const done = await x.net[what](x.me, ...given); p.hears(x, true); return done; };
    p.offers = async (ask) => { const w = at(p.a.save), plane = p.a.save.fleet[0]; return p.does(p.a, 'offerDeal', p.b.me, termsFor(w, p.a.save, plane, ask, store.at)); };
    p.ref = () => p.b.net.dealsOf(p.b.me)[0].ref; await p.opens(p.a); await p.opens(p.b); p.usual = (deal) => rangeFor(base, termsFor(at(p.a.save), p.a.save, p.a.save.fleet[0], { deal, amount: 1, weeks: rules.weeks[0] }, store.at), store.at);
    await job(p);
  } finally { globalThis.fetch = web; }
}
const agreed = async (p, ask) => { assert.deepEqual(await p.offers(ask), {}); await p.opens(p.b); const d = p.b.save.deals.list[0]; assert.equal(cantTake(at(p.b.save), p.b.save, d, p.store.at), null); assert.deepEqual(await p.does(p.b, 'takeDeal', d.ref), {}); return d.ref; };
const fleets = (p) => [...letters(p.a.save), ...letters(p.b.save)].filter((x) => x === p.reg).length;
const usable = (x) => assert.ok(isUsableSave(copy(x.save), 1, at(x.save)));

test('a sale: the aircraft and the money change hands, once, and both sides agree', () => setup(async (p) => {
  const { usual } = p.usual('sell'), price = usual, before = [p.a.save.cash, p.b.save.cash]; const ref = await agreed(p, { deal: 'sell', amount: price });
  assert.deepEqual(letters(p.b.save), [p.reg]); const plane = p.b.save.fleet[0]; assert.equal(plane.bought.price, price); assert.equal(p.b.save.cash, before[1] - price); await p.opens(p.a); assert.equal(p.a.save.fleet.length, 0); assert.equal(p.a.save.cash, before[0] + price); assert.equal(fleets(p), 1);
  for (let i = 0; i < 3; i++) { p.store.at += DAY; await p.opens(p.a); await p.opens(p.b); } assert.equal(fleets(p), 1); assert.equal(p.b.save.ledger.filter((x) => x.bill === 'aircraft-bought').length, 1); assert.equal(p.a.save.ledger.filter((x) => x.bill === 'aircraft-sold').length, 1); usable(p.a); usable(p.b); assert.equal(p.a.save.deals.moved[ref], 'out');
}));
test('an aircraft that is offered can’t be used, sold or refitted until it is answered', () => setup(async (p) => {
  assert.deepEqual(await p.offers({ deal: 'sell', amount: p.usual('sell').usual }), {}); const { save } = p.a, [plane] = save.fleet, w = at(save), now = p.store.at; assert.ok(isPromised(save, plane) && forSale(save, plane.id)); assert.equal(cantOffer(w, save, plane, 'sell', now), 'selling');
  const tries = (job) => act(save, now, w, 'orders', (_, s, out) => job(s, out)).problem?.kind; assert.equal(tries((s, out) => giveUp(w, s, out, plane.id, now)), 'promised'); assert.ok(tries((s, out) => fitCabin(w, s, out, plane.id, { ...w.cabin.starts.find((c) => c.aircraft === plane.type) }, now)));
  const plan = week(save, plane.id, plane.at, near(plane), now, { trips: 1, times: 1, spare: 20 }); assert.ok(weekProblems(w, save, plan, now).some((x) => x.title === 'Offered to Another Airline')); assert.equal(startWeek(save, plan, now, w).save.flights.length, 0, 'nothing goes on sale either way'); assert.equal(kind(await p.offers({ deal: 'sell', amount: p.usual('sell').usual })), 'waiting');
  await p.does(p.a, 'takeBackDeal', p.a.save.deals.list[0].ref); assert.ok(!isPromised(p.a.save, p.a.save.fleet[0])); assert.equal(cantOffer(w, p.a.save, p.a.save.fleet[0], 'sell', p.store.at), null);
}));
test('no, and no answer, leave everything as it was', () => setup(async (p) => {
  const cash = p.a.save.cash, ask = { deal: 'sell', amount: p.usual('sell').usual }; await p.offers(ask); await p.opens(p.b); await p.does(p.b, 'declineDeal', p.ref()); await p.opens(p.a); assert.deepEqual(letters(p.a.save), [p.reg]); assert.ok(!isPromised(p.a.save, p.a.save.fleet[0]));
  await p.offers({ ...ask, amount: p.usual('sell').usual }); const { ref } = p.a.save.deals.list.find((d) => d.state === 'offered'); p.store.at += (base.agreements.answerDays + 1) * DAY; await p.opens(p.a); assert.ok(p.a.save.deals.told.includes(ref)); assert.ok(!isPromised(p.a.save, p.a.save.fleet[0])); await p.b.net.look(); assert.equal(kind(await p.b.net.takeDeal(p.b.me, ref)), 'late'); assert.deepEqual(letters(p.a.save), [p.reg]); assert.ok(p.a.save.cash <= cash); assert.ok(!p.a.save.ledger.some((x) => x.bill === 'aircraft-sold'));
}));
test('any whole price will do, and the game on the other side reads the same one', () => setup(async (p) => {
  const { usual, least, most } = p.usual('sell'); for (const amount of [0, most + 1, usual + 0.5, -usual, NaN]) assert.equal(kind(await p.offers({ deal: 'sell', amount })), 'terms', String(amount)); for (const amount of [least, usual * 40, most]) { assert.deepEqual(await p.offers({ deal: 'sell', amount }), {}, String(amount)); await p.opens(p.b); const [d] = p.b.save.deals.list; assert.equal(d.terms.price, amount); assert.equal(cantTake(at(p.b.save), p.b.save, d, p.store.at), amount > p.b.save.cash ? 'cash' : null); await p.does(p.a, 'takeBackDeal', d.ref); }
  const t = termsFor(at(p.a.save), p.a.save, p.a.save.fleet[0], { deal: 'lease', amount: p.usual('lease').usual, weeks: rules.weeks[0] }, p.store.at), read = (more) => readDealTerms(base, { ...t, ...more }, p.store.at); assert.ok(read({})); for (const wrong of [{ weeks: 5 }, { weekly: 0 }, { deal: 'gift' }, { at: 'XXX' }, { aircraft: null }, { aircraft: { ...t.aircraft, type: 'x' } }, { aircraft: { ...t.aircraft, hours: -1 } }, { aircraft: { ...t.aircraft, cabin: { name: '<b>' } } }]) assert.equal(read(wrong), null, JSON.stringify(wrong));
}));
test('an offer isn’t a contract, and a contract isn’t an offer', () => setup(async (p) => { await p.offers({ deal: 'sell', amount: p.usual('sell').usual }); await p.b.net.look(); assert.equal(p.b.net.of(p.b.me).length, 0); assert.equal(p.b.net.dealsOf(p.b.me).length, 1); const [d] = p.b.net.dealsOf(p.b.me); assert.equal(readAgreement(base, { ...d, text: JSON.stringify(d.terms) }), null); }));
test('only the one it is offered to can say yes, and nobody else sees it', () => setup(async (p) => {
  await p.offers({ deal: 'sell', amount: p.usual('sell').usual }); const { ref } = p.a.save.deals.list[0], c = p.online('c'); await c.look(); assert.deepEqual(c.dealsOf('c-19'), []); assert.equal(kind(await c.takeDeal('c-19', ref)), 'late'); assert.equal(kind(await p.a.net.takeDeal(p.a.me, ref)), 'late');
}));
test('offered from two devices at once, it is offered once', () => setup(async (p) => {
  const two = p.online('a'); await two.look(); const t = termsFor(at(p.a.save), p.a.save, p.a.save.fleet[0], { deal: 'sell', amount: p.usual('sell').usual }, p.store.at); await Promise.all([p.a.net.offerDeal(p.a.me, p.b.me, t), two.offerDeal(p.a.me, 'c-19', t)]); await two.look(); assert.equal(two.dealsOf(p.a.me).filter((d) => d.state === 'offered').length, 1);
}));
test('a lease: rent is the same on both sides whenever they look, and the aircraft goes back with its hours', () => setup(async (p) => {
  const weeks = rules.weeks[0], weekly = p.usual('lease').usual, ref = await agreed(p, { deal: 'lease', amount: weekly, weeks }), plane = p.b.save.fleet[0], hours = plane.hours; assert.equal(plane.lease.deal, ref);
  const to = near(plane), now = p.store.at + HOUR, done = startWeek(p.b.save, week(p.b.save, plane.id, plane.at, to, now, { trips: 1, times: 1, spare: 20 }), now, at(p.b.save)); assert.equal(done.problem, undefined, JSON.stringify(done.problem)); p.b.save = done.save; p.store.at = now;
  // b looks in every other day, and a only now and then.
  const { ends } = leaseSpan(p.b.save.deals.list[0]); for (let i = 1; p.store.at < ends + DAY; i++) { p.store.at += 2 * DAY; await p.opens(p.b); if (i % 5 === 0) await p.opens(p.a); assert.ok(fleets(p) <= 1 || p.a.save.advancedTo < p.b.save.advancedTo); } await p.opens(p.a); await p.opens(p.b);
  assert.deepEqual(letters(p.b.save), []); assert.deepEqual(letters(p.a.save), [p.reg]); const paid = p.b.save.ledger.filter((x) => x.agreement === ref).reduce((n, x) => n - x.amount, 0), got = p.a.save.ledger.filter((x) => x.agreement === ref).reduce((n, x) => n + x.amount, 0); assert.equal(paid, weekly * weeks); assert.equal(got, paid); assert.ok(!p.b.save.ledger.some((x) => x.bill === 'leases' && x.agreement !== ref));
  const back = p.a.save.fleet[0]; assert.ok(back.bought); assert.ok(back.hours > hours, `${back.hours} ${hours}`); assert.ok(!p.b.save.flights.some((f) => !f.landed)); assert.equal(back.hours, p.b.save.deals.returned[0].hours); assert.equal(cantOffer(at(p.a.save), p.a.save, back, 'sell', p.store.at), null); usable(p.a); usable(p.b);
}));
test('the renter flew it, and no flight was sold that couldn’t be down in time', () => setup(async (p) => {
  await agreed(p, { deal: 'lease', amount: p.usual('lease').usual, weeks: rules.weeks[0] }); const plane = p.b.save.fleet[0], now = p.store.at + HOUR; p.b.save = startWeek(p.b.save, week(p.b.save, plane.id, plane.at, near(plane), now, { trips: 1, times: 1, spare: 20 }), now, at(p.b.save)).save;
  const { until } = plane.lease; p.b.save = advance(p.b.save, until - 2 * DAY, at(p.b.save)); const mine = p.b.save.flights.filter((f) => f.aircraft === plane.id); assert.ok(mine.length > 10); assert.ok(mine.every((f) => f.plannedLandsAt <= until - rules.clearHours * HOUR));
}));
test('the renter can hand it back early for a fee, and the owner can’t take it back', () => setup(async (p) => {
  const weeks = rules.weeks.at(-1), weekly = p.usual('lease').usual, ref = await agreed(p, { deal: 'lease', amount: weekly, weeks }); await p.opens(p.a); p.store.at += 10 * DAY; await p.opens(p.a); await p.opens(p.b); assert.equal(kind(await p.a.net.endDeal(p.a.me, ref)), 'late');
  const d = p.b.save.deals.list[0], { why, fee } = backEarly(at(p.b.save), p.b.save, d, p.store.at); assert.equal(why, null); assert.equal(fee, weekly * rules.breakWeeks); assert.deepEqual(await p.does(p.b, 'endDeal', ref), {}); assert.equal(p.b.save.fleet.length, 0); await p.opens(p.a); assert.deepEqual(letters(p.a.save), [p.reg]);
  const sum = (x) => x.save.ledger.filter((y) => y.agreement === ref).reduce((n, y) => n + y.amount, 0); assert.equal(sum(p.b), -weekly * (2 + rules.breakWeeks)); assert.equal(sum(p.a), -sum(p.b));
  // An owner's game that was changed can write notice in the store. Nobody goes by it.
  assert.equal(dealStanding({ ...d }, p.store.at), 'running');
}));
test('notice the owner writes itself changes nothing', () => setup(async (p) => {
  await agreed(p, { deal: 'lease', amount: p.usual('lease').usual, weeks: rules.weeks[1] }); await p.opens(p.a); p.store.at += DAY; const cloud = p.store.device('a'), d = p.a.save.deals.list[0]; await p.a.net.look(); await cloud.changeAgreement(p.a.net.dealsOf(p.a.me)[0], { by: p.a.me }, ['notice']); p.store.at += DAY; await p.opens(p.b); await p.opens(p.a); assert.deepEqual(letters(p.b.save), [p.reg]); assert.equal(p.a.save.fleet.length, 0); assert.equal(d.notice, undefined);
}));
test('fees never go over the weeks that are left, and nothing is paid before it begins', () => {
  const d = { state: 'signed', answered: T, terms: { deal: 'lease', weekly: 100, weeks: 4 } }; assert.deepEqual(paidBy(base, d, T - 1), { rent: 0, fee: 0 }); assert.deepEqual(paidBy(base, d, T), { rent: 100, fee: 0 }); assert.equal(paidBy(base, d, T + W).rent, 200); assert.deepEqual(paidBy(base, d, T + 9 * W), { rent: 400, fee: 0 });
  assert.equal(breakFee(base, d, T + HOUR), 300); assert.equal(breakFee(base, d, T + 3 * W + HOUR), 0); for (let h = 0; h < 4 * 7 * 24; h += 13) { const x = paidBy(base, { ...d, notice: T + h * HOUR }, T + 9 * W); assert.equal(x.rent + x.fee, 400, String(h)); }
});
test('both away the whole time come to the same as both playing every day', () => setup(async (p) => {
  const weekly = p.usual('lease').usual, weeks = rules.weeks[1], ref = await agreed(p, { deal: 'lease', amount: weekly, weeks }); p.store.at += (weeks + 3) * W; await p.opens(p.a); assert.deepEqual(letters(p.a.save), [p.reg], 'the owner opens first and has it back'); await p.opens(p.b); assert.equal(p.b.save.fleet.length, 0); await p.opens(p.a); assert.equal(fleets(p), 1);
  for (const [x, sign] of [[p.a, 1], [p.b, -1]]) assert.equal(x.save.ledger.filter((y) => y.agreement === ref).reduce((n, y) => n + y.amount, 0), sign * weekly * weeks);
}));
test('an old backup, or the same page twice, never pays or moves twice', () => setup(async (p) => {
  const price = p.usual('sell').usual, old = [copy(p.a.save), copy(p.b.save)]; await agreed(p, { deal: 'sell', amount: price }); await p.opens(p.a); const cash = [p.a.save.cash, p.b.save.cash]; [p.a.save, p.b.save] = old; await p.opens(p.a); await p.opens(p.b); assert.deepEqual([p.a.save.cash, p.b.save.cash], cash); assert.equal(fleets(p), 1); assert.deepEqual(letters(p.b.save), [p.reg]);
}));
test('a backup in which the aircraft was flying still gives it up once it is down', () => setup(async (p) => {
  const plane = p.a.save.fleet[0], now = p.store.at + HOUR, flying = startWeek(p.a.save, week(p.a.save, plane.id, plane.at, near(plane), now, { trips: 1, times: 1, spare: 20 }), now, at(p.a.save)); assert.equal(flying.problem, undefined); await agreed(p, { deal: 'sell', amount: p.usual('sell').usual }); p.a.save = flying.save; p.store.at += 3 * DAY; await p.opens(p.a); p.store.at += DAY; await p.opens(p.a);
  assert.equal(p.a.save.fleet.length, 0); assert.ok(!p.a.save.flights.some((f) => !f.landed)); assert.equal(p.a.save.timetables.length, 0); usable(p.a);
}));
test('a lease from a leasing company is passed on as it is, and its deposit too', () => setup(async (p) => {
  const was = p.a.save.fleet[0], w = at(p.a.save), cash = [p.a.save.cash, p.b.save.cash]; for (const deal of ['sell', 'lease']) assert.equal(cantOffer(w, p.a.save, was, deal, p.store.at), 'leased'); assert.equal(cantOffer(w, p.a.save, was, 'pass', p.store.at), null); await agreed(p, { deal: 'pass' }); await p.opens(p.a);
  const [now] = p.b.save.fleet; for (const key of ['weekly', 'deposit', 'leasedAt']) assert.equal(now[key], was[key], key); assert.equal(now.lease.until, was.lease.until); assert.ok(now.lease.yearly && !now.lease.deal); assert.equal(p.a.save.cash, cash[0] + was.deposit); assert.equal(p.b.save.cash, cash[1] - was.deposit); assert.equal(p.a.save.fleet.length, 0); assert.equal(cantOffer(at(p.b.save), p.b.save, now, 'pass', p.store.at), null); usable(p.b);
}, 'lease'));
test('a rented aircraft can’t be sold, passed on, handed in or refitted', () => setup(async (p) => {
  await agreed(p, { deal: 'lease', amount: p.usual('lease').usual, weeks: rules.weeks[0] }); const { save } = p.b, [plane] = save.fleet, w = at(save), now = p.store.at; for (const deal of ['sell', 'lease', 'pass']) assert.equal(cantOffer(w, save, plane, deal, now), 'rented'); assert.equal(act(save, now, w, 'orders', (_, s, out) => giveUp(w, s, out, plane.id, now)).problem.kind, 'promised'); assert.equal(act(save, now, w, 'seats', (_, s, out) => fitCabin(w, s, out, plane.id, w.cabin.starts.find((c) => c.aircraft === plane.type), now)).problem.kind, 'rented');
}));
test('closing the renter’s airline sends the aircraft back, and closing the owner’s leaves it where it is', () => setup(async (p) => {
  const ref = await agreed(p, { deal: 'lease', amount: p.usual('lease').usual, weeks: rules.weeks[1] }); await p.opens(p.a); p.store.at += DAY; await p.a.net.leave([p.a.me]); await p.opens(p.b); assert.deepEqual(letters(p.b.save), [p.reg]); await p.b.net.leave([p.b.me]); p.store.at += DAY; await p.opens(p.a); assert.deepEqual(letters(p.a.save), [p.reg]); assert.equal(p.a.save.deals.moved[ref], 'back');
}));
test('without enough cash, or when the aircraft isn’t on its owner’s card, there is no yes', () => setup(async (p) => {
  await p.offers({ deal: 'sell', amount: p.usual('sell').usual }); await p.opens(p.b); const [d] = p.b.save.deals.list, w = at(p.b.save); assert.equal(cantTake(w, { ...p.b.save, cash: 1 }, d, p.store.at), 'cash'); assert.equal(cantTake(w, p.b.save, { ...d, terms: { ...d.terms, aircraft: { ...d.terms.aircraft, built: d.terms.aircraft.built + 900 * DAY } } }, p.store.at), 'unseen');
}));
test('others see it in one fleet, even while its old owner is away', () => setup(async (p) => {
  await p.opens(p.a); const stale = p.card(p.a); await agreed(p, { deal: 'sell', amount: p.usual('sell').usual }); const c = founded('Cee Air', 'C1', 'BNE', 'c'), cards = [stale, p.card(p.b)], w = worldFor(base, metBy(base, c, cards)), { save } = act(c, c.advancedTo, w, 'living', (_, s, out) => meet(w, s, out, cards, { id: 'c-19', stamp: 'x' })); assert.deepEqual(Object.values(save.living.airlines).flatMap((x) => x.planes.map((y) => y.registration)).filter((x) => x === p.reg).length, 1); assert.equal(save.living.airlines[p.b.me].planes.length, 1);
}));
test('every message has words', () => setup(async (p) => {
  await agreed(p, { deal: 'lease', amount: p.usual('lease').usual, weeks: rules.weeks[0] }); p.store.at += (rules.weeks[0] + 1) * W; await p.opens(p.b); await p.opens(p.a); const seen = new Set(); for (const x of [p.a, p.b]) for (const note of x.save.notes.filter((n) => n.system === 'deals')) { const words = wordsFor(at(x.save), x.save, note, fmt); assert.ok(words.title && words.text && !/undefined|null/.test(words.title + words.text), JSON.stringify(words)); seen.add(note.kind); } for (const k of ['offer', 'signed', 'arrived', 'ending', 'returned', 'back']) assert.ok(seen.has(k), k);
}));
test('an airline from before this opens, and money() adds up', () => { const s = founded('Old Air', 'O1', 'MEL', 'o'); delete s.deals; const again = bringForward(copy(s), at(s)); assert.deepEqual(again.deals.list, []); assert.ok(isUsableSave(copy(again), 1, at(again))); assert.equal(typeof money(again), 'number'); });

// ---- Asking for somebody else's ----
const { askProblem, askTermsFor, cantAsk } = await import('../sim/systems/deals.js');
const wants = async (p, ask) => { await p.opens(p.b); const w = at(p.b.save), usual = rangeFor(base, askTermsFor(w, p.b.save, p.a.me, p.reg, { ...ask, amount: 1 }), p.store.at).usual, terms = askTermsFor(w, p.b.save, p.a.me, p.reg, { ...ask, amount: usual }); assert.equal(askProblem(w, p.b.save, p.a.me, terms, p.store.at), null); assert.deepEqual(await p.does(p.b, 'askDeal', p.a.me, terms), {}); return { usual, ref: p.b.save.deals.list[0].ref }; };
test('one asks to buy an aircraft, its owner says yes, and it changes hands once', () => setup(async (p) => {
  const cash = [p.a.save.cash, p.b.save.cash], { usual, ref } = await wants(p, { deal: 'buy' }); await p.opens(p.a); const [d] = p.a.save.deals.list, [plane] = p.a.save.fleet; assert.ok(d.asked && d.from === p.a.me && d.to === p.b.me && d.terms.deal === 'sell'); assert.ok(!isPromised(p.a.save, plane) && !forSale(p.a.save, plane.id), 'it goes on flying'); assert.equal(cantTake(at(p.a.save), p.a.save, d, p.store.at), null);
  assert.equal(cantAsk(at(p.b.save), p.b.save, p.a.me, p.reg, p.store.at), 'waiting'); assert.equal(kind(await p.b.net.takeDeal(p.b.me, ref)), 'late', 'the one who asks can’t answer'); assert.deepEqual(await p.does(p.a, 'takeDeal', ref), {}); assert.equal(p.a.save.fleet.length, 0); assert.equal(p.a.save.cash, cash[0] + usual);
  const waiting = p.b.save; await p.b.net.look(); p.hears(p.b, true); assert.equal(p.b.save.fleet.length, 0, 'not before the owner’s card says it left'); assert.equal(p.b.save.cash, waiting.cash);
  for (let i = 0; i < 3; i++) { await p.opens(p.b); await p.opens(p.a); p.store.at += DAY; } assert.deepEqual(letters(p.b.save), [p.reg]); assert.equal(p.b.save.cash, cash[1] - usual); assert.equal(p.b.save.fleet[0].bought.price, usual); assert.equal(fleets(p), 1); usable(p.a); usable(p.b);
}));
test('one that was asked for on a lease is paid for each week and goes back', () => setup(async (p) => {
  const cash = [p.a.save.cash, p.b.save.cash], weeks = rules.weeks[0], { usual, ref } = await wants(p, { deal: 'rent', weeks }); await p.opens(p.a); await p.does(p.a, 'takeDeal', ref); await p.opens(p.b); assert.equal(rentedOf(p.b.save), ref); p.store.at += (weeks + 1) * W; await p.opens(p.b); await p.opens(p.a);
  assert.deepEqual([letters(p.a.save), letters(p.b.save)], [[p.reg], []]); const paid = p.b.save.ledger.filter((x) => x.agreement === ref).reduce((n, x) => n - x.amount, 0), got = p.a.save.ledger.filter((x) => x.agreement === ref).reduce((n, x) => n + x.amount, 0); assert.deepEqual([paid, got], [usual * weeks, usual * weeks]); assert.ok(cash.every(Number.isFinite)); usable(p.a); usable(p.b);
}));
const rentedOf = (save) => save.fleet[0]?.lease?.deal;
test('the owner can’t say yes to one it doesn’t own, has changed or no longer has, and can say no', () => setup(async (p) => {
  const { ref } = await wants(p, { deal: 'buy' }); await p.opens(p.a); const [d] = p.a.save.deals.list, w = at(p.a.save), can = (change) => { const s = structuredClone(p.a.save); change(s); return cantTake(w, s, d, p.store.at); };
  assert.equal(can((s) => { s.fleet = []; }), 'gone'); assert.equal(can((s) => { s.fleet[0].bought = undefined; }), 'leased'); assert.equal(cantTake(w, p.a.save, { ...d, terms: { ...d.terms, aircraft: { ...d.terms.aircraft, engines: { ...d.terms.aircraft.engines, make: 'other' } } } }, p.store.at), 'changed'); await p.does(p.a, 'declineDeal', ref); await p.opens(p.b); assert.equal(p.b.save.fleet.length, 0); assert.equal(cantAsk(at(p.b.save), p.b.save, p.a.me, p.reg, p.store.at), null);
  const seen = [...p.a.save.notes, ...p.b.save.notes].filter((n) => n.system === 'deals'); assert.deepEqual(seen.map((n) => n.kind).sort(), ['asked', 'declined']); for (const [x, n] of [[p.a, seen[0]], [p.b, seen[1]]]) { const words = wordsFor(at(x.save), x.save, n, fmt); assert.ok(!/undefined|null/.test(words.title + words.text) && /keeping|would buy/.test(words.text), words.text); }
}));
test('an aircraft its owner leases can’t be asked for, and nobody asks for more than they can pay', () => setup(async (p) => { await p.opens(p.b); assert.equal(cantAsk(at(p.b.save), p.b.save, p.a.me, p.reg, p.store.at), 'leased'); assert.equal(cantAsk(at(p.b.save), p.b.save, p.a.me, 'VH-NONE', p.store.at), 'gone'); }, 'lease'));
test('money that is offered for one aircraft can’t be offered for another', () => setup(async (p) => { await p.opens(p.b); const w = at(p.b.save), t = askTermsFor(w, p.b.save, p.a.me, p.reg, { deal: 'buy', amount: 100 }); assert.equal(askProblem(w, { ...p.b.save, cash: 99 }, p.a.me, t, p.store.at), 'cash'); assert.equal(askProblem(w, { ...p.b.save, cash: 100 }, p.a.me, t, p.store.at), null); }));
test('only an aircraft its owner is known to own can be asked for', () => setup(async (p) => { await p.opens(p.b); const ask = (held) => { const s = structuredClone(p.b.save), [x] = s.living.airlines[p.a.me].planes; if (held) x.held = held; else delete x.held; return cantAsk(at(s), s, p.a.me, p.reg, p.store.at); }; assert.deepEqual(['own', 'lease', 'rent', undefined].map(ask), [null, 'leased', 'rented', 'unsure']); }));
