import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { limitFor, usedBy, wayForward } from '../sim/rights.js';
const at = (iata) => world.airports.find((a) => a.iata === iata), limit = (home, a, b) => limitFor(world, home, at(a), at(b));
const cf = (c) => world.rights.countryFor[c] ?? c, small = { seats: 34, b747Equivalents: 0.45 }, countries = [...new Set(world.airports.map((a) => a.country))];

test('flights at home and in a shared market have no limit', () => {
  assert.equal(limit('AU', 'SYD', 'BNE').why, 'same-country'); assert.equal(limit('AU', 'SYD', 'NLK').why, 'same-country', 'Norfolk Island counts as Australia');
  assert.equal(limit('AU', 'SYD', 'AKL').why, 'single-market'); assert.equal(limit('AU', 'AKL', 'ZQN').why, 'single-market'); assert.equal(limit('NC', 'NOU', 'PPT').why, 'same-country');
});
test('flights that cannot be sold are refused', () => {
  assert.deepEqual(limit('AU', 'SIN', 'BKK'), { allowed: false, why: 'between-foreign-countries' }); assert.equal(limit('AU', 'NAN', 'SUV').why, 'between-foreign-countries');
  assert.equal(limit('AU', 'AKL', 'NAN').why, 'between-foreign-countries', 'New Zealand is home only for flights to Australia and inside New Zealand');
  assert.deepEqual(limit('AU', 'DBO', 'NAN'), { allowed: false, why: 'no-international-airport' });
});
test('a limit can cover some cities and leave others free', () => {
  const full = limit('AU', 'SYD', 'NAN'); assert.equal(full.left, 1); assert.equal(full.unit, 'seats'); assert.equal(full.evidence, 'published');
  assert.ok(['SYD', 'MEL', 'BNE', 'PER'].every((c) => full.from.includes(c)) && !full.from.includes('CNS')); assert.deepEqual(full.abroad, []);
  assert.equal(limit('AU', 'PER', 'SUV').group, full.group, 'one limit, one group'); assert.equal(limit('AU', 'CNS', 'NAN').unlimited, true);
  assert.equal(wayForward(world, 'AU', at('SYD'), at('NAN')).iata, 'ADL'); assert.equal(wayForward(world, 'AU', at('NAN'), at('SYD')).iata, 'ADL');
  assert.equal(wayForward(world, 'AU', at('SYD'), at('TBU')), null, 'every city shares that limit'); assert.equal(wayForward(world, 'AU', at('SYD'), at('BNE')), null);
  const other = limit('FJ', 'NAN', 'SYD'); assert.equal(other.left, 0); assert.deepEqual(other.from, []); assert.ok(other.abroad.includes('SYD')); assert.equal(limit('FJ', 'NAN', 'CNS').unlimited, true);
});
test('two groups in one country keep separate limits', () => {
  const [big, rest] = [limit('AU', 'SYD', 'KTI'), limit('AU', 'CNS', 'KTI')]; assert.equal(big.left, 7); assert.equal(rest.left, 7); assert.notEqual(big.group, rest.group); assert.ok(rest.from.includes('CNS') && !rest.from.includes('SYD'));
});
test('open agreements have no limit', () => {
  assert.equal(limit('SG', 'SIN', 'DPS').id, 'asean'); assert.equal(limit('NZ', 'AKL', 'RAR').why, 'open-agreement'); assert.equal(limit('AU', 'SYD', 'SIN').why, 'no-limit');
});
test('flights use a limit in its own unit', () => {
  assert.equal(usedBy(limit('AU', 'SYD', 'HIR'), small, 7), 238); assert.equal(usedBy(limit('AU', 'DRW', 'DIL'), small, 7), 7);
  const jumbo = limit('AU', 'SYD', 'BKK'); assert.equal(jumbo.unit, 'b747'); assert.ok(usedBy(jumbo, small, 20) <= jumbo.left && usedBy(jumbo, small, 21) > jumbo.left);
  assert.equal(usedBy(limit('AU', 'SYD', 'SIN'), small, 7), 0); assert.equal(limit('AU', 'SYD', 'DPS').over, 150);
});
test('every country has an answer to every other, the same in both directions of flight', () => {
  const evidence = {}, groups = new Map();
  for (const home of countries) for (const a of world.internationalAirports.airports.filter((x) => cf(x.country) === cf(home)).map((x) => at(x.iata))) for (const b of world.internationalAirports.airports.filter((x) => cf(x.country) !== cf(home)).map((x) => at(x.iata))) {
    const l = limitFor(world, home, a, b); assert.ok(l.allowed, `${home}: ${a.iata} to ${b.iata}`); assert.deepEqual(limitFor(world, home, b, a), l);
    if (l.unlimited) { assert.ok(l.why && l.id); continue; }
    assert.ok(l.left >= 0 && l.unit && l.source && l.asAt); evidence[l.evidence] = true;
    // Flights are added up by group, so everything in one group must agree on what is left.
    assert.deepEqual(groups.get(l.group) ?? l, l); groups.set(l.group, l);
    if (l.source === 'estimate') assert.ok(Number.isInteger(l.left) && l.left >= world.rightsEstimates.thinFlights);
  }
  assert.deepEqual(Object.keys(evidence).sort(), ['published', 'real-flights', 'similar-pairs', 'worked-out']);
});
