import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from './load.js';
import { planCabin, rateCabins, rowsThatFit, layoutsFor, find, curve, freeName, deckOf, withSeat, withInch, withSpace } from '../sim/cabin.js';
const cat = json('data/cabin.json'), crafts = json('data/aircraft.json'), craft = crafts[0], mine = cat.starts.filter((s) => s.aircraft === craft.id);
const copy = (x) => structuredClone(x);
const start = (id) => copy(find(cat.starts, id));

test('every starting layout fits its aircraft', () => {
  for (const s of cat.starts) assert.deepEqual(planCabin(s, find(crafts, s.aircraft), cat).problems, [], s.id);
  for (const a of crafts) assert.ok(cat.starts.some((s) => s.aircraft === a.id), `${a.id} has nothing to start from`);
});
test('seats never overlap and stay inside the cabin', () => {
  for (const s of cat.starts) {
    const craft = find(crafts, s.aircraft), p = planCabin(s, craft, cat);
    p.rows.forEach((r, i) => {
      if (i && p.rows[i - 1].deck === r.deck) assert.ok(r.xM >= p.rows[i - 1].xM + p.rows[i - 1].pitchM - 1e-9);
      const w = p.cabins[r.cabin].seat.installedWidthM;
      r.seats.forEach((q, k) => { if (k) assert.ok(q.yM >= r.seats[k - 1].yM + w - 1e-9); assert.ok(q.yM + w <= deckOf(craft, r.deck).cabinWidthM + 1e-9); });
    });
  }
});
test('more legroom means fewer rows and more comfort', () => {
  const tight = start('one'), roomy = start('one'); roomy.cabins[0].pitchM = 0.9;
  assert.ok(rowsThatFit(roomy, 0, craft, cat) < rowsThatFit(tight, 0, craft, cat));
  const score = (d) => rateCabins(d, planCabin(d, craft, cat), 4, cat)[0].score;
  assert.ok(score(roomy) > score(tight));
});
test('too many rows is reported, never hidden', () => {
  const d = start('one'); d.cabins[0].rows = cat.maxRows;
  const kinds = planCabin(d, craft, cat).problems.map((p) => p.kind);
  assert.ok(kinds.includes('length') && kinds.includes('seats'));
});
test('rows beside an exit get the extra room', () => {
  const rows = planCabin(start('one'), craft, cat).rows.filter((r) => r.exit);
  assert.ok(rows.length > 0); rows.forEach((r) => assert.ok(r.pitchM >= craft.exitRowPitchM));
});
test('the aisle stays clear in every layout offered, for any width of aircraft', () => {
  for (const cabinWidthM of [2.57, 3.7, 5.28]) for (const s of cat.seats) for (const l of layoutsFor(s, { ...craft, cabinWidthM }, cat))
    assert.ok(cabinWidthM - l.letters.join('').length * s.installedWidthM >= craft.minAisleM - 1e-9);
});
test('comfort counts for more on longer flights', () => {
  const d = start('three'), p = planCabin(d, craft, cat);
  assert.ok(rateCabins(d, p, 8, cat)[0].score > rateCabins(d, p, 1, cat)[0].score);
});
test('cost lines add up and seats match rows', () => {
  for (const s of cat.starts) { const p = planCabin(s, find(crafts, s.aircraft), cat); assert.equal(p.cost.total, p.cost.lines.reduce((t, l) => t + l.amount, 0)); assert.equal(p.seats, p.rows.reduce((t, r) => t + r.seats.length, 0)); }
});
test('no toilets and no rows are handled', () => {
  const d = start('one'); d.cabins = [];
  const p = planCabin(d, craft, cat); assert.equal(p.problems[0].kind, 'empty'); assert.deepEqual(rateCabins(d, p, 2, cat), []);
  assert.equal(curve([[0, 1], [10, 3]], 5), 2); assert.equal(curve([[0, 1], [10, 3]], Infinity), 3);
});
test('a different aircraft works without any code change', () => {
  const short = { ...craft, id: 'test', cabinLengthM: 19, cabinWidthM: 2.57, maxSeats: 78, exits: [] };
  const d = start('one'); d.cabins[0].layout = '2-2'; d.cabins[0].rows = rowsThatFit(d, 0, short, cat);
  const p = planCabin(d, short, cat); assert.deepEqual(p.problems, []); assert.ok(p.seats > 40);
});

test('every design gets a name of its own that still fits', () => {
  assert.equal(freeName('Reef', [], 32), 'Reef'); assert.equal(freeName('Reef', ['Reef'], 32), 'Reef 2'); assert.equal(freeName('Reef 2', ['Reef', 'Reef 2'], 32), 'Reef 3'); assert.equal(freeName('Layout 180', ['Layout 180'], 32), 'Layout 180 2');
  const long = 'A'.repeat(32), next = freeName(long, [long], 32); assert.equal(next.length, 32); assert.notEqual(next, long);
  const faces = '\u{1F6EB}'.repeat(16); assert.ok(freeName(faces, [faces], 32).isWellFormed());
});
test('two decks: each has its own rows and room, and the aircraft counts them together', () => {
  for (const type of crafts.filter((a) => a.upper)) {
    const d = copy(cat.starts.find((s) => s.aircraft === type.id)), p = planCabin(d, type, cat), upper = d.cabins.findIndex((c) => c.deck);
    assert.equal(p.decks.length, 2); assert.equal(p.seats, p.cabins.reduce((n, c) => n + c.seats, 0)); assert.ok(p.rows.filter((r) => r.deck).every((r) => r.number >= cat.upperFirstRow));
    d.cabins[upper].rows += 40; const long = planCabin(d, type, cat); assert.equal(long.problems.find((x) => x.kind === 'length').deck, 1); assert.equal(long.decks[0].freeM, p.decks[0].freeM);
  }
});
test('another seat, another inch or another space always leaves a cabin that fits', () => {
  for (const s of cat.starts) {
    const type = find(crafts, s.aircraft), fits = (d, what) => d && assert.deepEqual(planCabin(d, type, cat).problems.filter((x) => x.kind === 'length'), [], `${s.id} ${what}`);
    s.cabins.forEach((c, i) => {
      const other = cat.seats.find((x) => x.id !== c.seat && x.classes.includes(c.class) && layoutsFor(x, deckOf(type, c.deck), cat).length); if (other) fits({ ...s, cabins: s.cabins.map((x, k) => (k === i ? withSeat(s, i, other.id, type, cat) : x)) }, other.id);
      fits(withInch(s, i, 1, type, cat), 'an inch more'); fits(withInch(s, i, -1, type, cat), 'an inch less');
    });
    for (const x of cat.rear.filter((r) => r.for?.includes(type.id))) fits(withSpace(s, 'rear', 0, x.id, type, cat), x.id);
  }
});
test('a space between two cabins adds its toilets and takes its room', () => {
  const d = copy(cat.starts.find((s) => s.aircraft === 'a330-300' && s.cabins.length > 1)), type = find(crafts, 'a330-300'); delete d.cabins[1].before;
  const was = planCabin(d, type, cat), next = withSpace(d, 'before', 1, 'mid-toilets', type, cat), now = planCabin(next, type, cat);
  assert.equal(now.toilets, was.toilets + 2); assert.ok(now.seats < was.seats || now.freeM < was.freeM); assert.equal(now.middles.length, 1); assert.equal(d.cabins[1].before, undefined);
});
