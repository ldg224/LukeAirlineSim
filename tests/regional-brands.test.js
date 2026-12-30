// Regional brands: a name, a number and paint for flights another player makes, and for the airline's own.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js'; import { startWeek, takeListing } from './players-help.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance } from '../sim/live.js'; import { DAY, HOUR, WEEK, mondayOf } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, meet, metBy, readCard } from '../sim/players.js';
import { boardAt, timetableAt } from '../sim/boards.js'; import { inTheAir } from '../sim/sky.js'; import { tripsFor } from '../sim/trips.js'; import { planesAt } from '../sim/living-views.js'; import { newNumberProblem, numberProblem, numbersFor } from '../sim/network.js'; import { numbersTaken } from '../sim/timetable.js';
import { learn } from '../sim/systems/agreements.js'; import { mondayAt, overOf, percentOf, usualFee } from '../sim/agreements.js'; import { brandOf, brandOffered, brandsShown, brandsToTell, paintedByOthers, soldAs, wornFor } from '../sim/regional-brands.js'; import { addBrand, dropBrand, nameBrand, putAircraft, putFlights, setBrandLivery, takeBrand } from '../sim/systems/regional-brands.js'; import { addLivery, liveryOf, wear } from '../sim/systems/brand.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, agreements: { ...raw.agreements, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY, OP = 'a-17', CA = 'b-18', REF = 'a-0.1';
const at = (save) => worldFor(base, save), founded = (name, iata, home, to, me) => { const w = worldFor(base, null); let s = bringForward(foundAirline({ name, iata, icao: `${iata[0]}XQ`, home, colour: '#07402f' }, T, w), w); s = startWeek(base, takeListing(base, s, T + HOUR), to, 100); s.living.me = me; return s; };
const starts = mondayOf(Math.floor(T / DAY)) + 2 * WEEK.length, first = founded('Ay Air', 'A1', 'MEL', 'SYD', OP), type = cardOf(at(first), first, first.advancedTo).planes[0].type, fee = percentOf(usualFee(base, { route: ['MEL', 'SYD'], type, seats: 100 }), 100);
const terms = { route: ['MEL', 'SYD'], flier: 'from', type, seats: 100, flights: 14, fee, missed: percentOf(fee, 20), starts, weeks: 4, opens: 5, shuts: 23 }, record = { ref: REF, slot: 'a-0', version: 'v', state: 'signed', from: OP, to: CA, made: T + HOUR, until: T + 5 * DAY, over: overOf(base, terms), answered: T + 2 * HOUR, terms };
const done = (save, id, change) => { const x = act(save, save.advancedTo, at(save), id, change); assert.equal(x.problem, undefined); return x.save; }, brands = (save, change) => done(save, 'regionalBrands', (mine, all) => change(mine, all) ?? {}), hears = (save, list = [record]) => done(save, 'agreements', (mine, _, out) => learn(at(save), mine, out, list, save.living.me));
const sent = (save, change = (x) => x) => readCard(base, save.living.me, change(JSON.parse(JSON.stringify(cardOf(at(save), save, save.advancedTo)))));
const sees = (save, ...cards) => { const there = worldFor(base, metBy(base, save, cards)), x = act(save, save.advancedTo, there, 'living', (_, copy, out) => meet(there, copy, out, cards, { id: save.living.me, stamp: `${save.advancedTo} ${JSON.stringify(cards).length}` })); assert.equal(x.problem, undefined); return x.save; };
const day = (n) => mondayAt(base, starts) + n * DAY + 3 * HOUR, fly = (save, until) => advance(save, until, at(save)), PIC = 'data:image/webp;base64,AAAA', RED = { picture: 'a1', dark: false, tones: ['#ff0000'], whole: true };
// Both know the contract, the carrier has a painted livery and a brand on the flights, and they have seen each other's cards.
const [op, ca] = (() => {
  let a = hears(first), b = hears(founded('Bee Air', 'B1', 'SYD', 'BNE', CA)); a = fly(a, day(1)); b = fly(b, day(1)); b.brand = { ...b.brand, art: { a1: PIC } }; b = done(b, 'brand', (mine) => { const { id } = addLivery(at(b), mine, 'Coast'); mine.liveries.find((l) => l.id === id).painted = { [type]: RED }; mine.fleet = null; return {}; });
  b = brands(b, (mine, all) => { const { id } = addBrand(at(b), mine, all, 'Bee Link'); putFlights(at(b), mine, all, REF, id); setBrandLivery(mine, all, id, all.brand.liveries[0].id); }); b = sees(b, sent(a)); const withArt = (x) => ({ ...x, brands: x.brands.map((k) => ({ ...k, livery: { painted: { [type]: { picture: 'a1', dark: false, whole: true } } }, art: { a1: PIC } })) }); a = sees(a, sent(b, withArt)); return [a, b];
})(), other = sees(fly(founded('Cee Air', 'C1', 'ADL', 'PER', 'c-19'), day(1)), sent(op), sent(ca)), opAt = at(op), caAt = at(ca);

test('the carrier gives every flight a number of its own, both see the same, and it keeps them', () => {
  const mine = ca.agreements.numbers[REF], theirs = [...new Set(op.timetables.flatMap((t) => t.legs.map((x) => x.n)))]; assert.deepEqual(Object.keys(mine).map(Number).sort((a, b) => a - b), theirs.sort((a, b) => a - b)); const own = ca.timetables.flatMap((t) => t.legs.map((x) => x.n)); assert.ok(Object.values(mine).every((n) => !own.includes(n))); assert.equal(new Set(Object.values(mine)).size, theirs.length);
  assert.deepEqual(sees(ca, sent(op)).agreements.numbers[REF], mine); for (const [w, x] of [[opAt, op], [caAt, ca]]) assert.equal(soldAs(w, x, { ref: REF }).brand.name, 'Bee Link', 'the contract’s own page'); const f = op.flights.find((x) => x.contract); assert.deepEqual([soldAs(opAt, op, f).number, soldAs(opAt, op, f).brand.name], [`B1${mine[f.number]}`, 'Bee Link']); assert.ok(isUsableSave(JSON.parse(JSON.stringify(ca)), 1, caAt)); assert.ok(isUsableSave(JSON.parse(JSON.stringify(op)), 1, opAt));
});
test('its own flights can’t have a number that is sold already', () => {
  const [n] = Object.values(ca.agreements.numbers[REF]), own = ca.timetables[0].legs[0].n, draft = { aircraft: ca.fleet[0].id, legs: [] }; assert.ok(numbersTaken(ca).has(n)); assert.equal(numberProblem(caAt, ca, own, n), 'sold'); assert.deepEqual(newNumberProblem(caAt, ca, draft, numbersFor(caAt, ca, draft, 'BNE-SYD'), n), { why: 'sold' });
});
test('boards, the timetable, the sky and the airline’s page say the brand to everybody', () => {
  for (const [who, save, w] of [['operator', op, opAt], ['carrier', ca, caAt], ['somebody else', other, at(other)]]) {
    const rows = [...boardAt(w, save, 'MEL', save.advancedTo, false, { before: 12, after: 12 }), ...timetableAt(w, save, 'MEL', starts)].filter((f) => f.ref === REF); assert.ok(rows.length > 2, who);
    for (const f of rows) { const x = soldAs(w, save, f); assert.equal(x.brand?.name, 'Bee Link', who); assert.match(x.number, /^B1\d+$/, who); assert.equal(x.own, who === 'carrier'); }
  }
  const [shown] = brandsShown(at(other), other, CA); assert.equal(shown.brand.name, 'Bee Link'); assert.deepEqual(shown.flights, [{ by: OP, route: 'MEL-SYD' }]); assert.deepEqual(brandsShown(opAt, op, CA)[0].flights, [{ by: null, route: 'MEL-SYD' }]);
  const up = (save, w, now) => inTheAir(w, save, now).filter((f) => f.ref ?? f.contract), seen = Array.from({ length: 48 }, (_, h) => day(0) + (h * HOUR) / 2).flatMap((now) => up(other, at(other), now)), own = op.flights.filter((f) => f.contract).flatMap((f) => up(op, opAt, (f.leavesAt + f.landsAt) / 2)); assert.ok(seen.length && own.length);
  for (const f of seen) assert.equal(soldAs(at(other), other, f).brand.name, 'Bee Link'); for (const f of own) assert.match(soldAs(opAt, op, f).number, /^B1\d+$/);
});
test('a search sells them on the carrier’s ticket, with people on board', () => {
  const ask = { from: 'MEL', to: 'SYD', day: starts + 3, cabin: 'any', people: 1, sort: 'best', straight: true, full: true }, mine = tripsFor(caAt, ca, ask, ca.advancedTo).list.filter((x) => x.legs[0].ref === REF), seen = tripsFor(at(other), other, ask, other.advancedTo).list.filter((x) => x.legs[0].ref === REF);
  assert.ok(mine.length && mine.every((x) => x.airline === null && x.legs[0].flier === OP && x.share > 0 && x.fare > 0)); assert.ok(seen.length && seen.every((x) => x.airline === CA)); assert.ok(!tripsFor(opAt, op, ask, op.advancedTo).list.some((x) => x.airline === null), 'the operator doesn’t sell them');
});
test('an aircraft that mostly flies for a brand wears its paint, in every game, and its own when that is over', () => {
  const [plane] = op.fleet, worn = wornFor(opAt, op, plane); assert.equal(worn.name, 'Bee Link'); assert.equal(worn.art.a1, PIC); assert.equal(planesAt(at(other), other, OP, other.advancedTo)[0].brand.name, 'Bee Link'); assert.equal(planesAt(caAt, ca, OP, ca.advancedTo)[0].brand.livery.painted[type].picture, 'a1');
  const less = { ...opAt, regionalBrands: { ...opAt.regionalBrands, wornFrom: 1 } }, again = { ...op, timetables: [...op.timetables] }; assert.equal(wornFor(less, again, plane), null); assert.equal(wornFor(opAt, fly(op, day(30)), plane), null); assert.equal(wornFor(opAt, hears(op, []), plane), null);
});
test('its own aircraft are painted when they go in, and go back when they come out', () => {
  const id = ca.fleet[0].id, brand = ca.regionalBrands.list[0].id, livery = ca.brand.liveries[0].id; let s = brands(ca, (mine, all) => putAircraft(mine, all, id, brand)); assert.equal(liveryOf(s, id).id, livery); assert.equal(sent(s).planes[0].brand, brand); assert.equal(brandOf(s, null, brand).name, 'Bee Link');
  assert.equal(liveryOf(brands(s, (mine, all) => putAircraft(mine, all, id, null)), id), null); const plain = brands(s, (mine, all) => setBrandLivery(mine, all, brand, null)); assert.equal(liveryOf(plain, id), null);
  s = brands(s, (mine, all) => dropBrand(mine, all, brand)); assert.deepEqual([s.regionalBrands.list, s.regionalBrands.flights, s.regionalBrands.aircraft], [[], {}, {}]); assert.equal(liveryOf(s, id), null); assert.equal(s.brand.liveries.length, 1); assert.deepEqual(Object.keys(brandsToTell(at(s), s, starts)), ['sells']);
  const painted = done(brands(ca, (mine, all) => putAircraft(mine, all, id, brand)), 'brand', (mine) => { const { id: next } = addLivery(caAt, mine, 'Other'); return wear(mine, next, id); }), out = brands(painted, (mine, all) => putAircraft(mine, all, id, null)); assert.equal(liveryOf(out, id).name.startsWith('Other'), true, 'what the player painted since stays');
});
test('names: never an airline’s, another brand’s, too short, or one too many', () => {
  const tries = (save, name, id) => act(save, save.advancedTo, at(save), 'regionalBrands', (mine, all) => (id ? nameBrand(at(save), mine, all, id, name) : addBrand(at(save), mine, all, name))).problem?.kind; assert.equal(tries(ca, 'ay-air'), 'taken'); assert.equal(tries(ca, 'BEE LINK'), 'taken'); assert.equal(tries(ca, 'Bee Air'), 'taken'); assert.equal(tries(op, 'Bee Link'), 'taken'); assert.equal(tries(ca, 'x'), 'name'); assert.equal(tries(ca, '---'), 'name'); assert.equal(tries(ca, 'Bee link', 1), undefined);
  let s = ca; for (let i = 0; i < base.regionalBrands.most - 1; i++) s = brands(s, (mine, all) => { assert.equal(addBrand(at(s), mine, all, `Line ${'abcdef'[i]}`).problem, undefined); }); assert.equal(tries(s, 'One Over'), 'most');
});
test('a wrong or damaged card leaves out only what is wrong', () => {
  const bad = (change) => sent(ca, (x) => { change(x); return x; }), painting = (picture, drawing = type) => ({ livery: { painted: { [drawing]: { picture: 'a1' } } }, art: { a1: picture } });
  assert.equal(bad((x) => { x.brands[0].name = '<img src=x onerror=alert(1)>'; }).brands[0].name.includes('<'), false); for (const p of ['https://example.com/x.png', 'data:image/svg+xml;base64,AAAA', `${PIC}${'A'.repeat(30000)}`, 7]) assert.equal(bad((x) => Object.assign(x.brands[0], painting(p))).brands[0].livery, undefined);
  assert.ok(bad((x) => Object.assign(x.brands[0], painting(PIC))).brands[0].livery); assert.equal(bad((x) => Object.assign(x.brands[0], painting(PIC, '"><b>'))).brands[0].livery, undefined); assert.equal(bad((x) => { x.brands = Array.from({ length: 50 }, (_, i) => ({ id: i, name: `Line ${i}` })); }).brands.length, base.regionalBrands.most);
  assert.equal(bad((x) => { x.brands = 'no'; }).brands, undefined); assert.equal(bad((x) => { x.brands = [null, {}, { id: 1 }]; }).brands, undefined); assert.equal(bad((x) => { x.sells[0].brand = 99; }).sells[0].brand, undefined); assert.deepEqual(bad((x) => { x.sells[0].numbers = { 1: 'a', b: 2, 3: 4 }; }).sells[0].numbers, { 3: 4 }); assert.ok(sent(ca).planes.length);
  assert.deepEqual(sent(ca, (x) => { delete x.brands; delete x.sells; return x; }).brands, undefined, 'a card from before');
});
test('with contracts switched off nothing is kept, shown or sent', () => { const off = { ...base, agreements: { ...base.agreements, on: false } }, w = worldFor(off, null), s = bringForward(foundAirline({ name: 'Dee Air', iata: 'D1', icao: 'DXQ', home: 'MEL', colour: '#07402f' }, T, w), w), card = cardOf(w, s, s.advancedTo); assert.equal(s.regionalBrands, undefined); assert.equal(card.brands, undefined); assert.equal(card.sells, undefined); });

// ---- A brand the airline that flies made ----
const [op2, ca2] = (() => {
  let a = hears(first), b = hears(founded('Bee Air', 'B1', 'SYD', 'BNE', CA)); a = fly(a, day(1)); b = fly(b, day(1)); a.brand = { ...a.brand, art: { a1: PIC } }; a = done(a, 'brand', (mine) => { const { id } = addLivery(at(a), mine, 'Link'); mine.liveries.find((l) => l.id === id).painted = { [type]: RED }; mine.fleet = null; return {}; });
  a = brands(a, (mine, all) => { const { id } = addBrand(at(a), mine, all, 'BeeLink'); assert.deepEqual(putFlights(at(a), mine, all, REF, id), {}); setBrandLivery(mine, all, id, all.brand.liveries[0].id); }); b = sees(b, sent(a, art)); a = sees(a, sent(b)); return [a, b];
})();
function art(x) { return { ...x, brands: x.brands.map((k) => ({ ...k, livery: { painted: { [type]: { picture: 'a1', dark: false, whole: true } } }, art: { a1: PIC } })) }; }
const third = (a, b) => sees(fly(founded('Cee Air', 'C1', 'ADL', 'PER', 'c-19'), day(1)), sent(a, art), sent(b)), nameIn = (save) => soldAs(at(save), save, [...boardAt(at(save), save, 'MEL', save.advancedTo, false, { before: 12, after: 12 }), ...timetableAt(at(save), save, 'MEL', starts)].find((f) => f.ref === REF)).brand?.name;
test('the airline that flies can make the brand, and everybody sees its name and paint', () => {
  const all = third(op2, ca2); for (const [who, save] of [['operator', op2], ['mainline', ca2], ['somebody else', all]]) assert.equal(nameIn(save), 'BeeLink', who);
  for (const [who, save] of [['mainline', ca2], ['somebody else', all]]) { const [p] = planesAt(at(save), save, OP, save.advancedTo); assert.equal(p.brand.name, 'BeeLink', who); assert.equal(p.brand.livery.painted[type].picture, 'a1', who); assert.equal(p.sold, true); }
  assert.equal(wornFor(at(op2), op2, op2.fleet[0]).name, 'BeeLink'); assert.equal(soldAs(at(op2), op2, { ref: REF }).brand.maker, null); assert.equal(soldAs(at(ca2), ca2, { ref: REF }).brand.maker, OP); assert.match(soldAs(at(op2), op2, op2.flights.find((x) => x.contract)).number, /^B1\d+$/);
  for (const id of [OP, CA]) { const [x] = brandsShown(at(all), all, id); assert.equal(x.brand.name, 'BeeLink'); assert.deepEqual(x.flights, [{ by: OP, route: 'MEL-SYD' }]); } assert.deepEqual(brandsShown(at(op2), op2, CA)[0].flights, [{ by: null, route: 'MEL-SYD' }]);
  assert.deepEqual(paintedByOthers(at(op2), op2, op2.living.day).map((x) => x.type), [type], 'its painting goes on the card'); for (const s of [op2, ca2]) assert.ok(isUsableSave(JSON.parse(JSON.stringify(s)), 1, at(s)));
});
test('the airline that sells the seats has the last word, by a brand of its own or its own name', () => {
  let b = brands(ca2, (mine, all) => takeBrand(at(ca2), mine, all, REF, false)), a = sees(op2, sent(b)); for (const s of [b, a, third(a, b)]) assert.equal(nameIn(s), undefined); assert.equal(wornFor(at(a), a, a.fleet[0]), null); assert.equal(brandOffered(b, REF, null, OP).name, 'BeeLink');
  b = brands(b, (mine, all) => takeBrand(at(b), mine, all, REF, true)); assert.equal(nameIn(b), 'BeeLink'); b = brands(b, (mine, all) => { const { id } = addBrand(at(b), mine, all, 'Coastal'); putFlights(at(b), mine, all, REF, id); }); a = sees(op2, sent(b)); for (const s of [b, a, third(a, b)]) assert.equal(nameIn(s), 'Coastal');
  assert.equal(act(op2, op2.advancedTo, at(op2), 'regionalBrands', (mine, all) => takeBrand(at(op2), mine, all, REF, false)).problem.kind, 'gone', 'the one that flies can’t');
});
test('nobody else can put a brand on somebody’s contract, and older airlines and cards still work', () => {
  const liar = fly(founded('Cee Air', 'C1', 'ADL', 'PER', 'c-19'), day(1)), card = sent(liar, (x) => ({ ...x, brands: [{ id: 1, name: 'Fake Link' }], flown: [{ ref: REF, brand: 1 }] })); assert.equal(card.flown.length, 1); assert.equal(nameIn(sees(ca2, sent(op2, art), card)), 'BeeLink'); assert.equal(nameIn(sees(ca2, sent(op2, (x) => { delete x.flown; return x; }), card)), undefined);
  for (const bad of ['x', [null], [{ ref: REF, brand: 9 }], [{ ref: 5, brand: 1 }]]) assert.equal(sent(op2, (x) => ({ ...x, flown: bad })).flown, undefined);
  const old = JSON.parse(JSON.stringify(ca)); delete old.regionalBrands.plain; assert.ok(isUsableSave(old, 1, caAt)); assert.deepEqual(bringForward(old, caAt).regionalBrands.plain, []);
});
