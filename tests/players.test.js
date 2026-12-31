// Real players in one world: their cards, what a wrong one can do, how they compete, and one ladder for everybody.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js';
import { checkTaken, foundAirline, bringForward, isUsableSave } from '../sim/airline.js'; import { act, advance } from '../sim/live.js'; import { marketToday } from '../sim/live.js';
import { DAY, HOUR, MINUTE, WEEK } from '../sim/clock.js'; import { YOU } from '../sim/living-skies.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js';
import { cardOf, facesIn, idFor, meet, metBy, readCard } from '../sim/players.js'; import { airlineOf, airlinesIn, airlinesAt, flightsOn, fleetOf } from '../sim/airlines.js'; import { planesOf } from '../sim/rival-planes.js';
import { resultsToSend, roundsOf, standings, closesAt, yourEntry } from '../sim/ladder.js'; import { airlineWeek, everyAirline, playerWeek } from '../sim/world.js'; import { pack, unpack } from '../app/pack.js'; import { wordsFor } from '../sim/systems.js'; import { slotsTaken, timesAt } from '../sim/living-views.js';
import { whoFlies } from '../sim/markets.js'; import { placesNow } from '../sim/race.js'; import { cantTake } from '../sim/market.js';
import { storiesIn } from '../sim/newsroom.js';
import { inTheAir } from '../sim/sky.js'; import { everyoneAt } from '../sim/gates.js'; import { boardAt, timetableAt } from '../sim/boards.js';
import { startWeek as begin2, startDates, callOff } from '../sim/live.js';
import { takeListing, startWeek } from './players-help.js';
const FIRST = Date.UTC(2027, 0, 4), base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true }, ladder: { ...raw.ladder, firstMonday: '2027-01-04' } }), W = WEEK.length;
const begin = (name, iata, icao, home, at = FIRST - 2 * DAY) => { const w = worldFor(base, null); return bringForward(foundAirline({ name, iata, icao, home, colour: '#07402f' }, at, { ...w, economy: w.economy }), w); };
const fly = (save, to) => advance(save, to, worldFor(base, save));
const seeEach = (saves, now, sent = {}) => { const cards = saves.map((s, i) => readCard(base, idFor(`p${i}`, s), JSON.parse(JSON.stringify({ ...cardOf(worldFor(base, s), s, now), sent: sent[i] ?? stamps(s, now) })))); assert.ok(cards.every(Boolean)); return saves.map((s, i) => { const others = cards.filter((x, j) => j !== i), w = worldFor(base, metBy(base, s, others)), done = act(s, now, w, 'living', (_, copy, out) => meet(w, copy, out, others, { id: idFor(`p${i}`, s), sent: sent[i] ?? stamps(s, now) })); assert.ok(!done.problem, JSON.stringify(done.problem)); return done.save; }); };
const stamps = (s, now) => Object.fromEntries((s.ladder?.rounds ?? []).map((r) => [`${s.ladder.season}.${r.round}`, now]));
const flying = (name, iata, icao, home, to, percent = 100) => startWeek(base, takeListing(base, begin(name, iata, icao, home), FIRST - 2 * DAY + HOUR), to, percent);

test('a new world has nobody in it but the player', () => { const s = fly(begin('Alone Air', 'A1', 'ALO', 'MEL'), FIRST + 20 * DAY), w = worldFor(base, s); assert.equal(airlinesIn(w).length, 0); assert.equal(everyAirline(w, s, s.advancedTo).length, 1); assert.ok(isUsableSave(JSON.parse(JSON.stringify(s)), 1, w)); });
test('an airline from before the new fares opens beside other real players, and no flight is cancelled by it', () => {
  const [met] = seeEach([flying('Turtle Air', 'T1', 'TUR', 'MEL', 'HBA'), flying('Other Air', 'O1', 'OTH', 'MEL', 'HBA')], FIRST - DAY), { fareLevel, ...old } = JSON.parse(JSON.stringify(met)); assert.ok(fareLevel && Object.keys(old.living.airlines ?? {}).length);
  // The game opens a save before it knows who else is in it, so this is the plain world on purpose.
  const now = bringForward(old, base); assert.equal(now.cash, old.cash); assert.equal(now.fleet.length, old.fleet.length); assert.deepEqual(now.personnel.need.pilots, old.personnel.need.pilots); assert.ok(now.routes[0].fares[0] < old.routes[0].fares[0]);
  // Pilots for a second aircraft are only counted and hired at midnight.
  const short = { ...old, personnel: { ...old.personnel, need: { ...old.personnel.need, crew: 1, pilots: {} } } }; assert.deepEqual(bringForward(short, base).personnel.need.pilots, {});
  assert.equal(fly(now, FIRST + 5 * DAY).cancelled.length, fly(met, FIRST + 5 * DAY).cancelled.length);
});
test('the News never counts the airlines of a world of real players', () => {
  for (const [name, iata, icao, home] of [['Alone Air', 'A1', 'ALO', 'PER'], ['Other Air', 'O1', 'OTH', 'MEL'], ['Third Air', 'T1', 'THI', 'SYD'], ['Fourth Air', 'F4', 'FOU', 'BNE']]) {
    const s = begin(name, iata, icao, home), [met] = seeEach([s, begin('Second Air', 'S1', 'SEC', 'SYD')], FIRST - DAY); assert.ok(met.living.shared);
    const told = storiesIn(worldFor(base, met), met, FIRST - DAY, 0, { count: (n, one, many) => `${n} ${n === 1 ? one : many}` }); assert.ok(told.some((x) => x.own));
    for (const x of told) assert.doesNotMatch(`${x.headline} ${x.text.join(' ')}`, /new airlines|[{}]|undefined/i);
  }
});
test('a card says nothing private', () => { const s = flying('Card Air', 'C1', 'CRD', 'MEL', 'SYD'), text = JSON.stringify(cardOf(worldFor(base, s), s, FIRST)); for (const word of ['cash', 'ledger', 'weekly', 'deposit', 'loans', 'email', 'seed', 'books']) assert.ok(!text.includes(`"${word}"`), word); });
test('two players on one route share its passengers, see each other, and hear of it', () => {
  const a = flying('First Air', 'F1', 'FST', 'MEL', 'SYD'), b = flying('Second Air', 'S1', 'SEC', 'SYD', 'MEL', 80), [met0] = seeEach([a, begin('Second Air', 'S1', 'SEC', 'SYD')], FIRST + HOUR), id = idFor('p1', b), alone = marketToday(worldFor(base, a), a, 'MEL', 'SYD');
  const [x, y] = seeEach([met0, b], FIRST + 2 * HOUR), w = worldFor(base, x), there = marketToday(w, x, 'MEL', 'SYD');
  assert.equal(airlineOf(w, id).name, 'Second Air'); assert.ok(there.rivalFlightsAWeek > alone.rivalFlightsAWeek); assert.ok(there.flown);
  assert.equal(flightsOn(w, x, 'MEL-SYD', FIRST / DAY).length, b.timetables[0].legs.length); assert.equal(fleetOf(w, x, id, FIRST / DAY)[0].aircraft, 1); assert.equal(airlinesAt(w, x, 'SYD', FIRST / DAY).length, 1);
  assert.equal(planesOf(w, x, id, FIRST + 5 * HOUR).length, 1); assert.ok(timesAt(w, x, 'SYD', FIRST / DAY).length); assert.ok(slotsTaken(w, x, 'SYD').some((n) => n > 0));
  const note = x.notes.find((n) => n.system === 'living' && n.kind === 'joined'); assert.ok(note); assert.match(wordsFor(w, x, note, {}).title, /Second Air/); assert.ok(isUsableSave(JSON.parse(JSON.stringify(x)), 1, w)); assert.deepEqual(unpack(pack(x, 1)).living, JSON.parse(JSON.stringify(x.living))); assert.equal(Object.keys(y.living.airlines).length, 1);
  const [gone] = [act(x, FIRST + 3 * HOUR, w, 'living', (_, copy, out) => meet(base, copy, out, []))]; assert.equal(airlineOf(worldFor(base, gone.save), id).name, 'Second Air'); assert.equal(airlinesIn(worldFor(base, gone.save)).length, 0);
});
test('another player’s aircraft flies empty to where its week begins, and none of its week before then', () => {
  const at = FIRST - DAY + HOUR, away = takeListing(base, begin('Away Air', 'A1', 'AWY', 'MEL'), FIRST - 2 * DAY + HOUR), moved = { ...away, fleet: away.fleet.map((p) => ({ ...p, at: 'DRW' })) }, b = startWeek(base, fly(moved, at), 'SYD', 100), { since } = b.timetables[0], empty = b.flights.filter((f) => !f.seats && f.leavesAt < since);
  assert.ok(empty.length); const mid = (empty[0].leavesAt + empty[0].landsAt) / 2, [x] = seeEach([begin('Home Air', 'H1', 'HOM', 'MEL'), b], mid), w = worldFor(base, x), id = idFor('p1', b), theirs = (t) => inTheAir(w, x, t).filter((f) => f.airline === id);
  const [seen] = theirs(mid); assert.equal(theirs(mid).length, 1); assert.deepEqual([seen.from, seen.to, seen.seats, seen.registration], [empty[0].from, empty[0].to, 0, b.fleet[0].registration]);
  const [plane] = planesOf(w, x, id, mid); assert.equal(plane.flight.number, seen.number); assert.equal(plane.flight.to, empty[0].to);
  for (let t = at; t < since; t += HOUR / 2) for (const f of theirs(t)) assert.equal(f.seats, 0, `${f.number} flies before its week begins`);
  assert.ok(Array.from({ length: 48 }, (_, i) => theirs(since + i * HOUR / 2)).flat().some((f) => f.seats > 0));
  const board = boardAt(w, x, 'MEL', since - HOUR, false, { before: 24, after: 24 }).filter((f) => f.airline === id); assert.ok(board.length && board.every((f) => f.leavesAt >= since));
  // A card from before this rule has neither, and a wrong one harms nobody.
  const card = JSON.parse(JSON.stringify({ ...cardOf(worldFor(base, b), b, mid), sent: {} })), read = (change) => readCard(base, id, { ...card, planes: card.planes.map((p) => ({ ...p, ...change })) }).planes[0]; assert.ok(read({}).since && read({}).extra.length); assert.deepEqual(read({ extra: undefined, before: card.planes[0].extra }).extra, read({}).extra);
  assert.equal(read({ since: 'x' }).since, undefined); assert.deepEqual(read({ extra: [null, 5, { n: 1, from: 'ZZZ', to: 'MEL', leavesAt: 1, landsAt: 2 }, { n: 1, from: 'SYD', to: 'MEL', leavesAt: 5, landsAt: 4 }, { n: 1, from: 'SYD', to: 'MEL', leavesAt: 5, landsAt: 9e12 }] }).extra ?? [], []); assert.equal(read({ off: [null, 5, { n: 'x', day: 1 }] }).off, undefined);
  // One with no week yet that is sent somewhere empty is seen too.
  const [y] = seeEach([begin('Home Air', 'H1', 'HOM', 'MEL'), { ...b, timetables: [], flights: empty }], mid), idle = inTheAir(worldFor(base, y), y, mid).filter((f) => f.airline === id); assert.deepEqual(idle.map((f) => [f.from, f.to, f.seats]), [[empty[0].from, empty[0].to, 0]]);
});
test('everybody sees what each airline really does: late, cancelled, moved to another week, and flown empty', () => {
  // Enough aircraft and days that some flights are late. One airline cancels a flight and has a new week waiting.
  const two = (name, iata, icao, home, to, second) => startWeek(base, takeListing(base, flying(name, iata, icao, home, to), FIRST - DAY + 2 * HOUR), second, 100);
  // One of them only carries freight.
  const box = takeListing(base, begin('Box Air', 'B4', 'BOX', 'ADL'), FIRST - 2 * DAY + HOUR), [boxer] = box.fleet, { built, hours, cycles, engines } = base.leases.offers[0]; delete boxer.offer; Object.assign(boxer, { type: Object.keys(base.freighters.types)[0], built: Date.UTC(built, 0, 1), checkedAt: FIRST - 9 * DAY, hours, cycles, engines, owned: { price: 1, at: FIRST - 2 * DAY }, lease: { until: FIRST + 999 * DAY, years: 3 }, weekly: 0, deposit: 0 }); boxer.freighter = { at: FIRST - 2 * DAY, price: 1 }; delete boxer.cabin; delete boxer.came; const carrier = startWeek(base, box, 'MEL', 100);
  let all = [two('One Air', 'O1', 'ONE', 'MEL', 'SYD', 'HBA'), two('Two Air', 'T2', 'TWO', 'PER', 'ADL', 'BME'), flying('Three Air', 'T3', 'THR', 'BNE', 'SYD', 90), carrier]; const seen = { late: 0, cancelled: 0, air: 0, gates: 0 };
  for (let hour = 0; hour < 9 * 24; hour += 5) {
    const now = FIRST + hour * HOUR; all = all.map((s) => fly(s, now));
    if (hour === 50) { const f = all[0].flights.find((x) => x.seats && x.leavesAt > now + 6 * HOUR), done = callOff(all[0], f.id, now, worldFor(base, all[0])); assert.ok(!done.problem); all[0] = done.save; const bare = { ...all[0], timetables: [] }, away = readCard(base, 'p0-1', JSON.parse(JSON.stringify(cardOf(worldFor(base, bare), bare, now)))).planes.flatMap((p) => p.extra ?? []).filter((x) => x.called); assert.deepEqual(away.map((x) => [x.n, x.leavesAt]), done.save.cancelled.filter((x) => x.plannedLandsAt > now - DAY).map((x) => [x.number, x.plannedLeavesAt]), 'cancelled, and its week is gone'); }
    if (hour === 75) { const s = all[1], t = s.timetables[0], w = worldFor(base, s), done = begin2(s, { aircraft: t.aircraft, legs: t.legs.map((x) => ({ ...x, days: x.days.slice(0, 4) })), fares: {}, from: startDates(w, s, now)[1] }, now, w); assert.ok(!done.problem, JSON.stringify(done.problem)); all[1] = done.save; assert.ok(all[1].queued.length); }
    const views = seeEach(all, now), figures = (x) => { const { airline: _, own, yours, ...rest } = x; return JSON.parse(JSON.stringify(rest)); }, text = (list) => list.sort().join('\n');
    for (const [i, mine] of all.entries()) for (const [j, view] of views.entries()) {
      if (i === j) continue; const w = worldFor(base, view), own = worldFor(base, mine), id = idFor(`p${i}`, mine), say = `${hour}h, airline ${j} looking at ${i}`; assert.deepEqual(figures(airlineWeek(w, view, id, 0)), figures(playerWeek(own, mine, now)), `its week, ${say}`); assert.equal(placesNow(w, view).find((x) => x.airline === id)?.aircraft ?? mine.fleet.length, mine.fleet.length);
      for (const t of [now, now + 2 * HOUR]) { const row = (f) => [f.number, f.from, f.to, Math.round(f.leavesAt / MINUTE), Math.round(f.landsAt / MINUTE), f.lateMinutes, f.seats, f.registration].join(' '), truth = inTheAir(own, mine, t).filter((f) => !f.airline); assert.equal(text(inTheAir(w, view, t).filter((f) => f.airline === id).map(row)), text(truth.map(row)), `the map, ${say}`); seen.air += truth.length; }
      for (const p of planesOf(w, view, id, now)) { const f = mine.flights.find((x) => x.aircraft === mine.fleet.find((a) => a.registration === p.registration).id && x.leavesAt <= now && x.landsAt > now); assert.equal(p.flight?.number, f && `${mine.airline.iata}${f.number}`, `the fleet, ${say}`); if (!f) assert.equal(p.at, mine.fleet.find((a) => a.registration === p.registration).at, `where it stands, ${say}`); }
      for (const at of ['SYD', 'MEL']) { const weekly = (ww, v, who) => timetableAt(ww, v, at, Math.floor(now / DAY)).filter((f) => f.airline === who).map((f) => [f.number, f.from, f.to, f.leaves, f.lands, f.minutes, f.seats, f.days].join(' ')); assert.equal(text(weekly(w, view, id)), text(weekly(own, mine, null)), `the week at ${at}, ${say}`); }
      for (const at of ['SYD', mine.airline.home]) { const parks = (ww, v, who) => everyoneAt(ww, v, at, Math.floor(now / DAY) + 1, now).stops.filter((t) => t.airline === who && t.gate).map((t) => [t.number, t.onward, t.gate.id, ...t.times.flat().map((x) => Math.round(x / MINUTE))].join(' ')), theirs = text(parks(w, view, id)); assert.equal(theirs, text(parks(own, mine, null)), `the gates at ${at}, ${say}`); if (theirs) seen.gates++; }
      for (const at of ['SYD', mine.airline.home]) for (const arriving of [true, false]) { const board = (ww, s, who) => boardAt(ww, s, at, now, arriving, { before: 3, after: 18 }).filter((f) => f.airline === who).map((f) => { if (f.state === 'cancelled') seen.cancelled++; if (f.late) seen.late++; return [f.number, f.from, f.to, Math.round(f.at / MINUTE), Math.round(f.really / MINUTE), f.state].join(' '); }); assert.equal(text(board(w, view, id)), text(board(own, mine, null)), `the board at ${at}, ${say}`); }
    }
  }
  assert.ok(seen.air > 50 && seen.late > 10 && seen.cancelled > 0 && seen.gates > 50, JSON.stringify(seen));
});
test('a name or a code that is flying is taken, for somebody who has no airline yet', () => {
  const s = flying('Card Air', 'C1', 'CRD', 'MEL', 'SYD'), card = readCard(base, idFor('p0', s), JSON.parse(JSON.stringify({ ...cardOf(worldFor(base, s), s, FIRST), sent: {} }))), w = worldFor({ ...base, met: facesIn(base, [card]) }, null);
  assert.deepEqual(Object.keys(checkTaken(w, { name: 'card air', iata: 'C1', icao: 'CRD' })), ['name', 'iata', 'icao']); assert.deepEqual(checkTaken(w, { name: 'Other Air', iata: 'O1', icao: 'OTH' }), {});
});
test('shares are what each really carried, and a used aircraft needs no offer', () => {
  const [x, y] = seeEach([flying('First Air', 'F1', 'FST', 'MEL', 'SYD'), flying('Second Air', 'S1', 'SEC', 'SYD', 'MEL', 90)].map((s) => fly(s, FIRST + 8 * DAY)), FIRST + 8 * DAY), w = worldFor(base, x), at = (c) => w.airports.find((a) => a.iata === c), who = whoFlies(w, x, at('MEL'), at('SYD'), FIRST + 8 * DAY, W);
  assert.equal(who.rivals.length, 1); assert.ok(who.share > 0 && who.rivals[0].share > 0 && who.share + who.rivals[0].share < 0.5); assert.ok(Math.abs(who.rivals[0].share - who.share) < who.share);
  const race = placesNow(w, x); assert.equal(race.length, 2); assert.ok(race.every((r) => r.people > 0)); assert.ok(y.living.table.every((t) => t.places.length === 2));
  const free = x.market.list.find((l) => !l.held && !l.by); assert.equal(cantTake(w, x, free, YOU, x.living.day), null);
});
test('a wrong or nasty card harms nobody', () => {
  const s = flying('Good Air', 'G1', 'GOD', 'MEL', 'SYD'), good = JSON.parse(JSON.stringify({ ...cardOf(worldFor(base, s), s, FIRST), sent: {} })), read = (change) => readCard(base, 'x-1', { ...structuredClone(good), ...change }); assert.ok(read({}).planes.length);
  for (const bad of [null, 5, 'x', [], {}, { ...good, home: 'ZZZ' }, { ...good, colour: 'red;}' }, { ...good, iata: '<b>' }, { ...good, founded: 'x' }, { ...good, name: '' }]) assert.equal(readCard(base, 'x-1', bad), null);
  assert.equal(readCard(base, '"><img', good), null); assert.ok(!/[<>"']/.test(read({ name: '<img src=x onerror="a()">Air' }).face.name)); assert.equal(read({ logo: 'https://x.example/a.png' }).face.logo, undefined); assert.equal(read({ logo: 'javascript:1' }).face.logo, undefined);
  assert.equal(read({ planes: 'x' }).planes.length, 0); assert.equal(read({ planes: [null, {}, { ...good.planes[0], type: 'x' }, { ...good.planes[0], hours: 'x' }] }).planes.length, 0); assert.equal(read({ planes: [good.planes[0], good.planes[0]] }).planes.length, 1);
  assert.equal(read({ planes: [{ ...good.planes[0], legs: [{ n: 1, from: 'MEL', to: 'MEL', at: 600, days: ['mon'] }, { n: 2, from: 'MEL', to: 'SYD', at: -5, days: [] }] }] }).planes[0].legs.length, 0);
  const route = Object.keys(good.routes)[0], x = read({ routes: { [route]: { fare: 1e9, flights: 1e9, seats: 1e9, pull: 1e9, filled: 900 }, 'XXX-YYY': { fare: 1 } } }).routes; assert.deepEqual(Object.keys(x), [route]); assert.equal(x[route].flights, good.routes[route].flights); assert.ok(x[route].pull <= x[route].flights * base.players.card.pull); assert.equal(x[route].fare, 100); assert.equal(x[route].filled, undefined);
  assert.equal(read({ rounds: [{ season: 1, round: 1, people: 9e9, values: { full: 400, happy: 'x' } }], sent: { '1.1': 5 } }).rounds[0].values.full, null); assert.equal(read({ rounds: [{ season: 1, round: 99, people: 1, values: {} }] }).rounds.length, 0);
});
test('everybody sees the same ladder, and a late result counts for nothing', () => {
  let all = [flying('One Air', 'O1', 'ONE', 'MEL', 'SYD'), flying('Two Air', 'T2', 'TWO', 'BNE', 'SYD', 90), flying('Three Air', 'T3', 'THR', 'PER', 'ADL', 120)]; const monday = FIRST + W * DAY + 12 * HOUR; all = seeEach(all, FIRST + HOUR); all = seeEach(all.map((s) => fly(s, monday)), monday);
  const ladder = (s, i) => standings(roundsOf(base, s, { number: 1 })).map((x) => [x.airline === YOU ? idFor(`p${i}`, s) : x.airline, x.points, x.place]); assert.equal(ladder(all[0], 0).length, 3); assert.deepEqual(ladder(all[1], 1), ladder(all[0], 0)); assert.deepEqual(ladder(all[2], 2), ladder(all[0], 0));
  const now = closesAt(base, 1, 1) + HOUR, late = seeEach(all, now, { 0: stamps(all[0], monday), 1: stamps(all[1], monday), 2: stamps(all[2], now) }); for (const [i, s] of late.entries()) { assert.equal(ladder(s, i).length, 2); assert.deepEqual(ladder(s, i), ladder(late[0], 0)); }
});
test('a player with two airlines has one of them on the ladder, the same one for everybody', () => {
  const monday = FIRST + W * DAY + 12 * HOUR, [one, other] = [flying('One Air', 'O1', 'ONE', 'MEL', 'SYD'), flying('Other Air', 'T2', 'TWO', 'BNE', 'SYD', 90)].map((s) => fly(s, monday)), second = { ...fly(startWeek(base, takeListing(base, begin('Two Air', 'O2', 'OTW', 'PER', FIRST - DAY), FIRST - DAY + HOUR), 'ADL', 100), monday) };
  const card = (s, uid) => readCard(base, idFor(uid, s), JSON.parse(JSON.stringify({ ...cardOf(worldFor(base, s), s, monday), sent: stamps(s, monday) }))), sees = (s, uid, others, kin) => { const me = { id: idFor(uid, s), sent: stamps(s, monday), kin }, w = worldFor(base, metBy(base, s, others, me)), done = act(s, monday, w, 'living', (_, copy, out) => meet(w, copy, out, others, me)); assert.ok(!done.problem); return done.save; };
  const views = [[one, 'p', [card(other, 'q')], [card(second, 'p')]], [second, 'p', [card(other, 'q')], [card(one, 'p')]], [other, 'q', [card(one, 'p'), card(second, 'p')], []]], seen = views.map((v) => sees(...v)), ladder = (s, uid) => standings(roundsOf(base, s, { number: 1 })).map((x) => [x.airline === YOU ? idFor(uid, s) : x.airline, x.points, x.place]);
  const all = seen.map((s, i) => ladder(s, views[i][1])); assert.deepEqual(all[0].map(([id]) => id).sort(), [idFor('p', one), idFor('q', other)].sort()); assert.deepEqual(all[1], all[0]); assert.deepEqual(all[2], all[0]);
  assert.deepEqual(seen.map(yourEntry), [YOU, idFor('p', one), YOU]);
});
test('a result from before its week was over counts for nothing', () => {
  const monday = FIRST + W * DAY + 12 * HOUR; let all = [flying('One Air', 'O1', 'ONE', 'MEL', 'SYD'), flying('Two Air', 'T2', 'TWO', 'BNE', 'SYD', 90)].map((s) => fly(s, monday)); all = seeEach(all, monday, { 0: stamps(all[0], monday), 1: stamps(all[1], FIRST + 2 * DAY) });
  assert.deepEqual(roundsOf(base, all[0], { number: 1 })[0].rows.map((x) => x.airline), [YOU]);
});
test('a whole season ends with one champion for everybody, live or caught up', () => {
  let all = seeEach([flying('One Air', 'O1', 'ONE', 'MEL', 'SYD'), flying('Two Air', 'T2', 'TWO', 'BNE', 'SYD', 90)], FIRST + HOUR), sent = [{}, {}]; for (let w = 1; w <= base.ladder.weeks; w++) { const at = FIRST + w * W * DAY + 14 * HOUR; all = all.map((s) => fly(s, at)); sent = sent.map((x, i) => ({ ...stamps(all[i], at), ...x })); all = seeEach(all, at, sent); }
  const end = FIRST + (base.ladder.weeks * W + 5) * DAY, once = all.map((s) => fly(s, end)); let live = all[0]; for (let d = 1; d <= 5; d++) live = fly(live, FIRST + (base.ladder.weeks * W + d) * DAY); assert.deepEqual(live.ladder, once[0].ladder);
  const top = once.map((s, i) => { const [x] = s.ladder.past; assert.ok(x, 'a champion'); const [t] = x.top; return [t.airline === YOU ? idFor(`p${i}`, s) : t.airline, t.points]; }); assert.deepEqual(top[0], top[1]); assert.ok(once[0].notes.some((n) => n.kind === 'champion') && once[0].notes.some((n) => n.kind === 'round'));
});
// b plays on into the second season. a has been away since before the first round, and only its results were sent for it.
function backLater(change = (card) => card) {
  const start = FIRST + HOUR, week = (n) => FIRST + n * W * DAY + 14 * HOUR, sent = {}, make = (s, uid, now) => { const c = JSON.parse(JSON.stringify(cardOf(worldFor(base, s), s, now))), rounds = resultsToSend(s); sent[uid] ??= {}; for (const r of rounds) sent[uid][`${r.season}.${r.round}`] ??= now; return { ...c, rounds, sent: { ...sent[uid] } }; };
  const sees = (s, uid, who, raw, now) => { const cards = [readCard(base, `${who}-${raw.founded}`, raw)], me = { id: idFor(uid, s), sent: sent[uid], stamp: `${now}` }, w = worldFor(base, metBy(base, s, cards, me)), done = act(s, now, w, 'living', (_, copy, out) => meet(w, copy, out, cards, me)); assert.ok(!done.problem); return done.save; };
  let away = flying('One Air', 'O1', 'ONE', 'MEL', 'SYD'), b = flying('Two Air', 'T2', 'TWO', 'BNE', 'SYD', 90); const first = make(away, 'a', start); away = sees(away, 'a', 'b', make(b, 'b', start), start); b = sees(b, 'b', 'a', first, start); let sentFor = away;
  for (let n = 1; n <= base.ladder.weeks + base.ladder.breakWeeks + 1; n++) { b = fly(b, week(n)); sentFor = fly(sentFor, week(n)); const cards = [make(sentFor, 'a', week(n)), make(b, 'b', week(n))]; b = sees(b, 'b', 'a', cards[0], week(n)); sentFor = sees(sentFor, 'a', 'b', cards[1], week(n)); }
  const now = week(base.ladder.weeks + base.ladder.breakWeeks + 1) + HOUR; return { b, back: fly(sees(away, 'a', 'b', change(make(b, 'b', now)), away.advancedTo), now) };
}
test('somebody who comes back after the next season began hears who else was in the last one', () => { const { b, back } = backLater(); assert.equal(b.ladder.past[0].airlines, 2); assert.equal(back.ladder.past[0].airlines, 2); assert.equal(back.ladder.season, 2); assert.ok(isUsableSave(unpack(pack(back, 1)), 1, base)); });
test('nobody is made champion of a season the others’ cards no longer tell of', () => { const { back } = backLater((card) => ({ ...card, rounds: card.rounds.filter((r) => r.season > 1) })); assert.deepEqual(back.ladder.past, []); assert.ok(!back.notes.some((n) => n.kind === 'champion')); });
test('a result that never went up counts for nobody once its round has closed, its own player included', () => {
  const me = { id: 'a-1', sent: {} }, start = FIRST + HOUR, s = flying('One Air', 'O1', 'ONE', 'MEL', 'SYD'), w = worldFor(base, metBy(base, s, [], me)), alone = act(s, start, w, 'living', (_, copy, out) => meet(w, copy, out, [], me)).save, monday = FIRST + W * DAY + 14 * HOUR;
  assert.equal(roundsOf(base, fly(alone, monday), { number: 1 }).length, 1); assert.equal(roundsOf(base, fly(alone, monday + 4 * DAY), { number: 1 }).length, 0);
});
test('another player\'s flights that are too far are gone once they have stopped, even if that player never opened the game since', () => {
  const a = begin('First Air', 'F1', 'FST', 'MEL'), b = flying('Second Air', 'S1', 'SEC', 'SYD', 'MEL', 80), raw = JSON.parse(JSON.stringify({ ...cardOf(worldFor(base, b), b, FIRST + HOUR), sent: stamps(b, FIRST + HOUR) })), type = raw.planes[0].type; assert.ok(raw.planes[0].legs.length && type.startsWith('a220'));
  for (const p of raw.planes) for (const x of p.legs) { x.from = x.from === 'MEL' ? 'SIN' : x.from; x.to = x.to === 'MEL' ? 'SIN' : x.to; } delete raw.turns; raw.routes = Object.fromEntries(Object.entries(raw.routes).map(([, r]) => ['SIN-SYD', r]));
  const on = (day) => { const world = { ...base, rangeRules: { ...base.rangeRules, stops: { ...base.rangeRules.stops, stopsFrom: day } } }, card = readCard(world, idFor('p1', b), JSON.parse(JSON.stringify(raw))), me = { id: idFor('p0', a), stamp: 'x' }, there = worldFor(world, metBy(world, a, [card], me)); const done = act(a, a.advancedTo, there, 'living', (_, copy, out) => meet(there, copy, out, [card], me)); assert.equal(done.problem, undefined); return done.save.living.airlines[card.id]; };
  const day = (n) => new Date((a.living.day + n) * DAY).toISOString().slice(0, 10), before = on(day(1)), after = on(day(0)), never = on('');
  for (const x of [before, never]) { assert.ok(x.planes[0].legs.length); assert.ok(x.routes['SIN-SYD'].flights > 0); } assert.equal(after.planes.length, before.planes.length); assert.equal(after.planes[0].legs.length, 0); assert.equal(after.routes['SIN-SYD'], undefined);
});
