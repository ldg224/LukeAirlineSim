// What the other airlines ask for after The Great Reset: only true reasons, nothing that would only cost the player money, one round of bargaining, and a memory that fades.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import './slow-pace.js';
import { leaseAircraft } from './first-four.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { DAY, WEEK, minutesOf } from '../sim/clock.js';
import { airportOf, routeId } from '../sim/demand.js';
import { act, advance, marketAt, marketOf, planFor, startWeek } from '../sim/live.js';
import { fillWeek } from '../sim/timetable.js';
import { gatesAt } from '../sim/gates.js';
import { airlinesNow, planesOf } from '../sim/living.js';
import { kindOf } from '../sim/living-costs.js';
import { chanceOf, flightsAt, regionalWeek } from '../sim/partnerships.js';
import { rentGate } from '../sim/systems/gates.js';
import { answerOffer, askForMore, endEarly, incomeFor, propose } from '../sim/systems/partnerships.js';
import { askOf, codeshareWorth, fairPay, feelingOf, feelingWord, fliesFor, ideasOf, idleOf, leadOf, moreFor, reasonsOf, rivalFor, wishFor } from '../sim/wishes.js';
import { messages } from '../sim/story.js';
import { feelingsCard } from '../app/wish.js';

const on = { ...world, living: { ...world.living, on: true, people: { ...world.living.people, startPeople: 600 } } }, START = Date.UTC(2027, 0, 4), { wishes: rules, partnerships: { pay } } = on, sent = (x) => JSON.parse(JSON.stringify(x));
const fmt = { whole: String, money: (n) => `$${n}`, percent: (n) => `${Math.round(n * 100)}%`, count: (n, a, b) => `${n} ${n === 1 ? a : b}` };
// Few people are back on its route, so its aircraft has seats that a partner could help fill.
// Three weeks in, with one aircraft that has just started flying Melbourne to Hobart, and a gate nobody uses.
const save = (() => {
  let s = advance(bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, START, on), on), START + 3 * WEEK.length * DAY, on); const now = s.advancedTo; s = leaseAircraft(s, on.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', now, on.leases); s.fleet[0].at = 'MEL';
  const id = routeId('MEL', 'HBA'), ends = id.split('-'), legs = fillWeek(planFor(on, s.fleet[0], s), 'MEL', 'HBA', new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(on, ...ends).fare(airportOf(on, c), now))) } }; s = startWeek(s, { aircraft: 1, legs, fares }, now, on).save;
  for (const g of gatesAt(on, 'MEL')) { const r = act(s, now, on, 'gates', (mine, copy, out) => rentGate(on, copy, mine, out, { at: 'MEL', gate: g.id })); if (!r.problem) return r.save; } return s;
})();
const now = save.advancedTo, { day } = save.living, ids = airlinesNow(on, save), all = ids.flatMap((id) => ideasOf(on, save, id, day, now, ['codeshare', 'gate', 'host', 'regional', 'flying', 'lease'])), change = (s, f, at = now) => act(s, at, on, 'partnerships', f);
const withOffer = (wish, s = save) => ({ ...s, partnerships: { ...s.partnerships, nextId: 2, offers: [{ ...wish, theirs: true, id: 1, until: Math.round((now - START) / DAY) + rules.answerDays }] } }), answer = (s, yes) => change(s, (mine, copy, out) => answerOffer(on, copy, mine, out, 1, yes)).save, codeshare = all.find((x) => x.kind === 'codeshare'), gate = all.find((x) => x.kind === 'gate');

test('there is something to ask for, and only in the new world', () => {
  assert.ok(codeshare); assert.ok(gate); const old = advance(bringForward(foundAirline({ name: 'Old Air', iata: 'O7', icao: 'OLD', home: 'MEL', colour: '#07402f' }, START, world), world), START + 4 * WEEK.length * DAY, world); assert.ok(old.partnerships.offers.every((o) => !o.because)); assert.equal(old.partnerships.feelings, undefined);
});
test('every reason is true on the day', () => {
  for (const { airline, kind, because: { id, facts: f }, ...d } of all) {
    const own = save.living.airlines[airline];
    if (id === 'onward') { assert.equal(f.flights, flightsAt(on, save, airline, f.airport, day)); assert.ok(!own.routes[routeId(f.airport, f.onward)]); assert.ok(save.routes.some((r) => r.id === routeId(f.airport, f.onward))); }
    if (id === 'empty') assert.equal(f.filled, own.routes[routeId(f.airport, f.onward)].filled);
    if (id === 'idle') { const plane = planesOf(on, save, airline).find((p) => p.registration === f.registration); assert.equal(plane.trips.length, 0); assert.ok(kindOf(on, plane).seats <= rules.reasons.regionalSeats); }
    if (kind === 'gate') { const [w] = d.windows; assert.ok(minutesOf(w.from) <= minutesOf(f.lands) && minutesOf(w.until) >= minutesOf(f.leaves)); assert.ok(save.gates.list.some((g) => g.gate === d.gate)); assert.notEqual(on.airlines.airlines.find((a) => a.id === airline).home, f.airport); assert.ok(d.weekly > 0); }
  }
});
test('the words have no holes in them, however they are put', () => {
  for (const x of all) for (let n = 1; n <= 8; n++) for (const text of [leadOf(on, save, x, n, fmt), askOf(on, save, x, fmt)]) assert.doesNotMatch(text, /undefined|null|NaN|false|[{}]/, text);
});
test('wishes come now and then, one from each airline, never too many at once, and the same way however long the game was closed', () => {
  const until = now + 5 * WEEK.length * DAY; let slow = save; const seen = new Set(); for (let at = now + DAY; at <= until; at += DAY) { slow = advance(slow, at, on); const { offers } = slow.partnerships; assert.ok(offers.length <= rules.most); assert.equal(new Set(offers.map((o) => o.airline)).size, offers.length); offers.forEach((o) => seen.add(o.id)); }
  const quick = advance(save, until, on); assert.deepEqual(sent(quick.partnerships), sent(slow.partnerships)); assert.ok(seen.size >= 3 && seen.size <= 25, String(seen.size)); assert.ok(isUsableSave(sent(quick), quick.version, on));
  const told = messages(on, quick, fmt).filter((m) => m.offer); assert.ok(told.length); assert.ok(told.every((m) => m.title && !/undefined/.test(m.title + m.text)));
});
test('a codeshare is only asked for when it brings the player something', () => {
  let n = 0; for (let d = day; d < day + 60; d++) { const wish = wishFor(on, save, d, now); if (wish?.kind !== 'codeshare') continue; n++; assert.ok(codeshareWorth(on, save, wish, d, now).total >= rules.reasons.leastWorth); } assert.ok(n);
  assert.equal(codeshareWorth(on, save, { ...codeshare, free: true }, day, now).total - codeshareWorth(on, save, codeshare, day, now).total, on.partnerships.kinds.codeshare.weekly);
});
test('a partner brings people of its own, also where nobody else flies, and never past the limit', () => {
  const { from: [x, y], deals } = { from: ['MEL', 'HBA'], deals: ids.map((airline, i) => ({ kind: 'codeshare', airline, commission: 10, id: i + 1, since: 0 })) }, people = (list) => marketAt(on, { ...save, partnerships: { ...save.partnerships, deals: list } }, x, y, now, day).peopleAWeek, alone = people([]), one = people(deals.filter((d) => d.airline === codeshare.airline));
  assert.ok(one > alone); assert.ok(people(deals) > one); assert.ok(people(deals) <= alone * (1 + on.partnerships.feedMost) * 1.0001); assert.equal(people([{ kind: 'flying', airline: codeshare.airline, from: x, to: y, flights: 7, id: 1, since: 0 }]), 0);
});
test('yes, no, silence and ending a deal early are remembered, and fade', () => {
  const s = withOffer(gate), { airline } = gate, feel = (x, d = day) => feelingOf(on, x, airline, d), { moves, halfDays, most } = rules.feelings; assert.equal(feel(s), 0); assert.equal(feelingWord(on, 0), 'Neutral');
  const yes = answer(s, true), no = answer(s, false); assert.equal(feel(yes), moves.yes); assert.equal(feel(no), moves.no); assert.equal(yes.partnerships.deals.length, 1); assert.deepEqual(['because', 'urgency', 'more'].filter((k) => k in yes.partnerships.deals[0]), []); assert.equal(Math.round(feel(yes, day + halfDays) * 2), moves.yes); assert.equal(reasonsOf(on, yes, airline)[0].id, 'yes');
  const ended = change(yes, (mine, copy, out) => { endEarly(on, copy, mine, out, 1); return {}; }).save; assert.equal(feel(ended), moves.yes + moves.ended); assert.equal(ended.partnerships.deals.length, 0);
  const silent = advance(s, now + (rules.answerDays + 1) * DAY, on); assert.ok(feel(silent, silent.living.day) < moves.no); assert.equal(silent.partnerships.past.find((x) => x.id === 1).why, 'lapsed');
  const point = (points) => chanceOf(on, { ...save, partnerships: { ...save.partnerships, feelings: { [airline]: { points, day, why: [] } } } }, { kind: 'interline', airline, day }).parts.find((p) => p.name === 'How They Feel About You')?.points; assert.equal(point(most), rules.feelings.points); assert.equal(point(-most), -rules.feelings.points); assert.equal(point(0), undefined);
});
test('asking for more works once: a better offer, the same one or a goodbye', () => {
  const heard = new Set(); for (const wish of all.slice(0, 60)) for (const id of [1, 2, 3, 4]) { const { answer: how, terms } = moreFor(on, save, { ...wish, id }, day); heard.add(how); if (how !== 'better') continue; const d = { ...wish, ...terms }; if (d.kind === 'gate') assert.ok(d.weekly > wish.weekly); if (d.kind === 'codeshare') assert.ok(codeshareWorth(on, save, d, day, now).total > codeshareWorth(on, save, wish, day, now).total); if (d.kind === 'regional') assert.ok(regionalWeek(on, save, d, day).profit > regionalWeek(on, save, wish, day).profit); if (d.kind === 'swap') assert.ok(d.money < wish.money); }
  assert.deepEqual([...heard].sort(), ['better', 'goodbye', 'same']);
  for (const wish of all.slice(0, 30)) { const r = change(withOffer(wish), (mine, copy, out) => askForMore(on, copy, mine, out, 1)), { offers, past } = r.save.partnerships; if (offers.length) { assert.ok(['better', 'same'].includes(offers[0].more)); assert.equal(change(r.save, (mine, copy, out) => askForMore(on, copy, mine, out, 1)).problem.kind, 'late'); } else assert.equal(past[0].why, 'goodbye'); }
});
test('after a no the same offer may go to a rival that flies from there, and it is less keen on the player for a while', () => {
  let went = 0; for (const wish of all.filter((x) => x.kind === 'codeshare')) for (let id = 1; id <= 6; id++) { const rival = rivalFor(on, save, { ...wish, id }, day); if (!rival) continue; went++; assert.notEqual(rival, wish.airline); assert.ok(flightsAt(on, save, rival, wish.because.facts.airport, day) > 0); } assert.ok(went);
  const rivals = [{ airline: codeshare.airline, with: ids.find((x) => x !== codeshare.airline), kind: 'codeshare', at: 'MEL', day, until: day + rules.rivals.days }], s = { ...save, partnerships: { ...save.partnerships, rivals } }, ask = { kind: 'codeshare', airline: codeshare.airline, day }; assert.ok(isUsableSave(sent(s), s.version, on)); assert.ok(chanceOf(on, s, ask).percent < chanceOf(on, save, ask).percent); assert.ok(!ideasOf(on, s, codeshare.airline, day, now).some((x) => x.kind === 'codeshare'));
});
test('an airline that flies for the player asks a fair price, with a small aircraft that stands still, until that aircraft leaves it', () => {
  const lender = ids.find((id) => planesOf(on, save, id).length), s = structuredClone(save), [plane] = s.living.airlines[lender].planes; Object.assign(plane, { trips: [], readyAt: day }); assert.ok(idleOf({ ...on, wishes: { ...rules, reasons: { ...rules.reasons, regionalSeats: 1000 } } }, s, lender, day).some((p) => p.registration === plane.registration));
  const ask = { kind: 'regional', airline: lender, type: plane.type, registration: plane.registration, from: 'MEL', to: 'LST', flights: 7 }, usual = regionalWeek(on, s, { ...ask, pay: pay.standard }, day), fair = fairPay(on, s, ask, day); assert.ok(fair >= pay.standard); assert.ok(regionalWeek(on, s, { ...ask, pay: fair }, day).profit <= Math.max(usual.profit * rules.reasons.keepsShare + (usual.pays * pay.step) / 100, 0) || fair === pay.standard);
  const running = { ...s, partnerships: { ...s.partnerships, deals: [{ ...ask, pay: fair, id: 1, since: 0 }] } }; assert.deepEqual(fliesFor(running), [{ airline: lender, route: routeId('MEL', 'LST'), registration: plane.registration, fliesAs: 'T7' }]); assert.ok(!idleOf(on, running, lender, day).some((p) => p.registration === plane.registration));
  const gone = structuredClone(running); gone.living.airlines[lender].planes = gone.living.airlines[lender].planes.slice(1); const next = advance(gone, now + DAY, on); assert.equal(next.partnerships.deals.length, 0); assert.ok(next.notes.some((n) => n.kind === 'sent' && n.registration === plane.registration));
});
test('an airline that closes takes its deals, questions and feelings with it', () => {
  const { airline } = gate, s = structuredClone(answer(withOffer(gate), true)); s.partnerships.offers = [{ ...codeshare, airline, theirs: true, id: 7, until: 1000 }]; delete s.living.airlines[airline]; s.living.gone = [...s.living.gone, { id: airline, day }];
  const next = advance(s, now + DAY, on), { deals, offers, feelings, past } = next.partnerships; assert.ok(!deals.some((d) => d.airline === airline)); assert.ok(!offers.some((d) => d.airline === airline)); assert.equal(feelings[airline], undefined); assert.ok(past.some((d) => d.why === 'closed')); assert.equal(next.notes.filter((n) => n.kind === 'closed' && n.system === 'partnerships').length, 1);
});
test('the player can still ask first, and a lent gate pays what the message said', () => {
  const s = answer(withOffer(gate), true); assert.equal(incomeFor(on, s, s.partnerships.deals[0], day), gate.weekly); const r = change(save, (mine, copy, out) => propose(on, copy, mine, out, { kind: 'interline', airline: codeshare.airline }, day)); assert.equal(r.problem, undefined); assert.equal(r.save.partnerships.asks.length, 1);
});

test("an airline's page says how it feels about you, and says nothing about an airline without feelings", () => {
  const ctx = (s) => ({ world: on, save: s, fmt: { ...fmt, shortDay: (ms) => new Date(ms).toISOString().slice(0, 10) }, now: () => now, home: { zone: 'Australia/Melbourne' } }), [airline] = ids;
  assert.match(feelingsCard(ctx(save), airline), /How It Feels About You.*haven’t dealt with each other/);
  const said = answer(withOffer(codeshare), true), card = feelingsCard(ctx(said), codeshare.airline); assert.match(card, /You Said Yes/); assert.match(card, /\+18/);
  assert.equal(feelingsCard(ctx(save), 'no-such-airline'), ''); const old = { ...save }; delete old.living; assert.equal(feelingsCard(ctx(old), airline), '');
});
