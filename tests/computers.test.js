// The job that runs the computer airlines: the engine among real players' cards, their size, and what happens when a run stops.
import test from 'node:test'; import assert from 'node:assert/strict'; import { json, world as raw } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act } from '../sim/live.js'; import { DAY, HOUR } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js';
import { cardOf, idFor, meet, metBy, readCard } from '../sim/players.js'; import { routesOf } from '../sim/living-costs.js'; import { limitFor } from '../sim/rights.js'; import { airportOf } from '../sim/demand.js'; import { runComputers, sizesFor } from '../sim/computers.js'; import { squash, unsquash } from '../app/squash.js'; import { run } from '../tools/computers/job.mjs';
import { takeListing, startWeek } from './players-help.js';
const START = Date.UTC(2027, 0, 1, 3), rules = json('data/computer-airlines.json'), base = onlyThoseIn({ ...raw, version: 1, computerAirlines: rules, living: { ...raw.living, on: true }, players: { ...raw.players, on: true } });
const sent = (x) => JSON.parse(JSON.stringify(x)), begin = (name, iata, icao, home) => { const w = worldFor(base, null); return bringForward(foundAirline({ name, iata, icao, home, colour: '#07402f' }, START - 2 * DAY, w), w); }, flying = (name, iata, icao, home, to, percent = 100) => startWeek(base, takeListing(base, begin(name, iata, icao, home), START - 2 * DAY + HOUR), to, percent);
const rawOf = (s) => sent(cardOf(worldFor(base, s), s, START)), cardFrom = (uid, s) => readCard(base, idFor(uid, s), rawOf(s)), weeks = (n, cards = [], state = null, from = START) => { let last; for (let w = 0; w < n; w++) { last = runComputers(base, state, cards, from + w * 7 * DAY); state = sent(last.state); } return { ...last, state }; };
// The same weeks without any player are asked for often, so they are flown once.
const known = new Map(), alone = (n) => { if (!known.has(n)) known.set(n, n > 1 ? weeks(1, [], alone(n - 1).state, START + (n - 1) * 7 * DAY) : weeks(1)); return known.get(n); };
const flights = (planes) => planes.reduce((n, p) => n + p.legs.reduce((m, x) => m + x.days.length, 0), 0), shown = (r) => r.cards.map(({ account, card }) => [account, card]);

test('all of them fly, and every card is read back whole and marked', () => {
  const { cards, state } = alone(4), most = sizesFor(base, {}, state.save.seed); assert.equal(cards.length, rules.airlines.length);
  cards.forEach(({ id, card }, i) => { const read = readCard(base, id, sent(card)); assert.ok(card.planes.length && card.planes.length <= most[rules.airlines[i].id], id); assert.equal(read.planes.length, card.planes.length); assert.ok(flights(card.planes)); assert.equal(flights(read.planes), flights(card.planes)); assert.equal(read.face.computer, true); assert.equal(read.face.square, rules.airlines[i].id); assert.deepEqual(read.rounds, []);
    for (const [route, x] of Object.entries(read.routes)) { assert.equal(x.flights, card.routes[route].flights, route); assert.equal(x.seats, card.routes[route].seats, route); assert.equal(x.pull, card.routes[route].pull, route); } });
  assert.equal(new Set(cards.flatMap(({ card }) => card.planes.map((p) => p.registration))).size, cards.reduce((n, { card }) => n + card.planes.length, 0)); assert.equal(state.save.living.guests, undefined);
});
test('the same start gives the same result, and a run every day the same as one a week', () => {
  const cards = [cardFrom('p1', flying('First Air', 'F1', 'FST', 'MEL', 'SYD'))], a = weeks(3, cards), b = weeks(3, cards); assert.deepEqual(sent(shown(a)), sent(shown(b))); assert.deepEqual(a.state, b.state);
  let state = null, last; for (let d = 0; d <= 14; d++) { last = runComputers(base, state, cards, START + d * DAY); state = sent(last.state); } assert.deepEqual(sent(shown(last)), sent(shown(a)));
});
test('they follow the size of the real airlines that fly, and one huge or idle one changes little', () => {
  const { size } = rules, fleet = (n, legs = [1]) => ({ planes: Array.from({ length: n }, () => ({ legs })) }), of = (list) => sizesFor(base, Object.fromEntries(list.map((x, i) => [i, x])), 'seed'), sum = (x) => Object.values(x).reduce((a, b) => a + b, 0), few = of([]);
  assert.ok(Object.values(few).every((n) => n >= size.least && n <= Math.ceil(size.usual * (1 + size.spread / 2)))); assert.deepEqual(of([fleet(300)]), few); assert.deepEqual(of([fleet(300, [])]), few);
  const ten = of([8, 9, 10, 11, 12].map((n) => fleet(n))), thirty = of([25, 28, 30, 35, 300].map((n) => fleet(n))); assert.ok(sum(few) < sum(ten) && sum(ten) < sum(thirty)); assert.ok(Object.values(ten).every((n) => n >= 7 && n <= 13)); assert.ok(Object.values(thirty).every((n) => n <= 39)); assert.deepEqual(of([8, 9, 10, 11, 12].map((n) => fleet(n)).concat(fleet(500, []))), ten);
});
test('they grow with the players, and give aircraft back one a week when the players are smaller again', () => {
  const s = flying('Big Air', 'F1', 'FST', 'MEL', 'SYD'), one = rawOf(s), big = Array.from({ length: rules.size.enough }, (_, i) => readCard(base, `p${i}-${s.foundedAt}`, { ...sent(one), planes: Array.from({ length: 9 }, (__, k) => ({ ...sent(one.planes[0]), registration: `VH-Q${i}${k}`, legs: k ? [] : one.planes[0].legs })) })); assert.ok(big.every((c) => c.planes.length === 9));
  const small = alone(5), before = small.cards.reduce((n, x) => n + x.card.planes.length, 0), grown = weeks(6, big, small.state, START + 35 * DAY), after = grown.cards.map((x) => x.card.planes.length); assert.ok(after.reduce((a, b) => a + b) > 1.5 * before);
  const next = weeks(1, [], grown.state, START + 78 * DAY), later = next.cards.map((x) => x.card.planes.length); assert.ok(later.every((n, i) => n >= after[i] - 2)); const end = weeks(9, [], next.state, START + 84 * DAY), most = sizesFor(base, {}, end.state.save.seed); end.cards.forEach(({ card }, i) => assert.ok(card.planes.length <= most[rules.airlines[i].id]));
});
test('they see the real players: a crowded, cheap route is worth less to them', () => {
  const without = alone(4), busiest = without.cards.flatMap(({ card }) => Object.entries(card.routes).map(([id, x]) => ({ id, home: card.home, account: card.name, ...x }))).sort((a, b) => b.seats - a.seats || (a.id < b.id ? -1 : 1))[0], [from, to] = busiest.id.split('-'), s = flying('Cheap Air', 'F1', 'FST', from, to, 60), one = rawOf(s), plane = one.planes[0];
  const card = readCard(base, idFor('p1', s), { ...one, planes: Array.from({ length: 12 }, (_, i) => ({ ...sent(plane), registration: `VH-Q${i}`, legs: plane.legs.map((x) => ({ ...x, n: x.n + i * 10 })) })) }), found = Object.keys(card.routes); assert.deepEqual(found, [busiest.id]); assert.ok(card.routes[busiest.id].flights > 100);
  const beside = weeks(4, [card]), theirs = (r) => r.cards.find((x) => x.card.name === busiest.account).card.routes[busiest.id]; assert.ok(!theirs(beside) || theirs(beside).fare < theirs(without).fare || theirs(beside).flights < theirs(without).flights || theirs(beside).filled < theirs(without).filled); assert.notDeepEqual(sent(shown(beside)), sent(shown(without)));
  assert.ok(!Object.keys(beside.state.save.living.airlines).some((id) => id.startsWith('p1'))); assert.equal(card.planes.length, 12);
});
test('a player who has its name or a code keeps it: that one stays away until it is free', () => {
  const first = alone(2), { card } = first.cards[0], cards = [cardFrom('p1', flying('First Air', card.iata, 'FST', 'MEL', 'SYD'))], away = runComputers(base, first.state, cards, START + 8 * DAY); assert.equal(away.cards[0].card, null); assert.ok(away.cards.slice(1).every((x) => x.card));
  assert.ok(weeks(8, [], sent(away.state), START + 9 * DAY).cards[0].card);
});
test('each has routes it may fly from its home, inside its country or near it, and further away', () => {
  const { cards } = alone(4), all = routesOf(base); for (const [i, { home, nations, bases }] of rules.airlines.entries()) { const { card } = cards[i]; assert.equal(card.home, home ?? card.home); for (const x of bases ?? []) assert.ok(all.from.has(x), x);
    const abroad = all.from.get(card.home).filter((r) => r.abroad && (nations ?? []).some((n) => limitFor(base, n, ...r.ends.map((x) => airportOf(base, x))).allowed)); if (home) assert.ok(abroad.some((r) => r.km < 3000) && abroad.some((r) => r.km > 5000), home); }
});
test('one whose home moves starts again there, and stays put while there are no routes from it', () => {
  const old = { ...base, computerAirlines: { ...rules, airlines: rules.airlines.map(({ id, account }) => ({ id, account })) } }, [a, b] = rules.airlines, there = { ...base, computerAirlines: { ...rules, airlines: rules.airlines.map((x) => (x === a ? { ...x, home: 'PER', nations: ['AU'], bases: ['PER', 'ADL', 'XXX'], why: 'Moved.' } : x === b ? { ...x, home: 'XXX', nations: ['AU'], bases: ['XXX'], why: 'Never.' } : x)) } };
  const early = runComputers(old, null, [], START), was = runComputers(old, sent(early.state), [], START + 7 * DAY), now = runComputers(there, sent(was.state), [], START + 8 * DAY), [moved, stays] = now.cards; assert.equal(moved.card.home, 'PER'); assert.equal(moved.card.why, 'Moved.'); assert.notEqual(moved.id, was.cards[0].id); assert.equal(stays.id, was.cards[1].id); assert.equal(stays.card.home, was.cards[1].card.home);
  const later = runComputers(there, sent(now.state), [], START + 22 * DAY).cards[0].card; assert.ok(Object.keys(later.routes).some((x) => x.includes('PER'))); assert.ok(flights(later.planes));
});
test('a player’s game meets them, finds them on a route, and the save still opens', () => {
  const { cards } = alone(4), [{ card, id }] = cards, [from, to] = Object.keys(card.routes)[0].split('-'), me = flying('First Air', 'F1', 'FST', from, to), read = cards.map((x) => readCard(base, x.id, sent(x.card))), w = worldFor(base, metBy(base, me, read)), done = act(me, START, w, 'living', (_, copy, out) => meet(w, copy, out, read)); assert.equal(done.problem, undefined); assert.equal(done.save.living.airlines[id].planes.length, card.planes.length); assert.ok(isUsableSave(sent(done.save), 1, worldFor(base, done.save)));
});

// ---- The runner, against a store in memory ----
function pretend() {
  const docs = new Map(); let clock = 0, stop = null; const put = (path, data) => docs.set(path, { name: path.split('/')[1], fields: { data: { bytesValue: data } }, updateTime: `t${++clock}` });
  return { docs, put, stopNext: (how) => { stop = how; }, players: async () => [...docs].filter(([k]) => k.startsWith('players/')).map(([, d]) => d), get: async (path) => docs.get(path) ?? null,
    async commit(writes) { const how = stop; stop = null; if (how === 'before') throw new Error('stopped'); if (writes.some((w) => w.time !== undefined && (docs.get(w.path)?.updateTime ?? null) !== w.time)) return false; for (const w of writes) put(w.path, w.data); if (how === 'after') throw new Error('stopped'); return true; } };
}
const game = { world: base, squash, unsquash, readCard, runComputers }, go = (store, now, more = {}) => run({ game, store, now, say: () => {}, ...more }), all = (s) => JSON.stringify([...s.docs].map(([k, d]) => [k, d.fields.data.bytesValue]).sort());
const online = async () => { const s = pretend(), a = flying('First Air', 'F1', 'FST', 'MEL', 'SYD'); s.put('players/p1', await squash(JSON.stringify({ airlines: [rawOf(a)] }))); return s; };
test('a run writes the state and the nine cards, and never a player’s', async () => {
  const s = await online(), was = s.docs.get('players/p1'), done = await go(s, START); assert.deepEqual([done.players, done.flying, done.cards], [1, rules.airlines.length, rules.airlines.length]); assert.equal(s.docs.get('players/p1'), was); assert.deepEqual([...s.docs.keys()].sort(), ['computers/state', 'players/p1', ...rules.airlines.map((x) => `players/${x.account}`)].sort());
  const again = await go(s, START); assert.equal(again.cards, 0, 'a card that is the same isn’t sent again');
});
test('only looking changes nothing', async () => { const s = await online(), was = all(s); await go(s, START, { write: false }); assert.equal(all(s), was); });
test('a run that stops leaves everything as it was, and the next one carries on to the same result', async () => {
  const fine = await online(), stopped = await online(); for (const s of [fine, stopped]) await go(s, START); await go(fine, START + 7 * DAY); const was = all(stopped); stopped.stopNext('before'); await assert.rejects(go(stopped, START + 7 * DAY)); assert.equal(all(stopped), was); await go(stopped, START + 7 * DAY); assert.equal(all(stopped), all(fine));
  // One whose write arrived, though nobody heard so.
  stopped.stopNext('after'); await assert.rejects(go(stopped, START + 14 * DAY)); await go(stopped, START + 14 * DAY); await go(fine, START + 14 * DAY); assert.equal(all(stopped), all(fine));
});
test('of two runs at once only one counts', async () => { const s = await online(); await go(s, START); const [a, b] = await Promise.all([go(s, START + DAY), go(s, START + 2 * DAY)]); assert.equal([a, b].filter((x) => x.late).length, 1); });
test('a damaged card is left out, and doesn’t stop the others', async () => { const s = await online(); s.put('players/p2', 'rubbish'); s.put('players/p3', await squash(JSON.stringify({ airlines: [{ founded: 1, name: '<b>' }] }))); const done = await go(s, START); assert.deepEqual([done.players, done.damaged, done.flying], [1, 1, rules.airlines.length]); });
