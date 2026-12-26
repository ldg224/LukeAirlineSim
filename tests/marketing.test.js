// Image, awareness and adverts: old airlines keep their money, adverts work and fade, and a closed game matches an open one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from '../sim/fleet.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf, billsDue } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { swayOf } from '../sim/systems.js';
import { planAdvert, reachOf, livingNear, knownAt, knownAfter, brandTimes, whoKnows, endCampaign, imageAlso, imageOf, wholeImage } from '../sim/marketing.js';
import { DAY } from '../sim/clock.js';

const now = Date.UTC(2027, 4, 12, 21), add = (list, value) => list.reduce((n, x) => n + value(x), 0), reload = (s) => JSON.parse(JSON.stringify(s)), rules = world.marketing;
function flying(home, to, offer, cash = 1e8) {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: cash }, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === offer), 'VH-TSA', now, world.leases); save.fleet[0].at = home;
  const id = routeId(home, to), ends = id.split('-'), legs = fillWeek(planFor(world, save.fleet[0], save), home, to, new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), now))) } };
  return startWeek(save, { aircraft: 1, legs, fares }, now, world).save;
}
const launch = (save, target, weekly, weeks) => act(save, now, world, 'marketing', (mine, s, out) => { mine.campaigns.push({ id: mine.nextId, ...target, weekly, weeks, from: out.day }); mine.nextId += 1; out.pay('marketing', weekly); }).save;

test('a save from before marketing is known the usual amount and books as it did', () => {
  const save = flying('MEL', 'HBA', 'a220-asp'); delete save.marketing; const old = bringForward(reload(save), world);
  assert.equal(brandTimes(world, old, 'MEL', 'HBA'), 1); assert.ok(isUsableSave(reload(old), 1, world)); assert.equal(swayOf(world, { ...old, marketing: undefined }, { from: 'MEL', to: 'HBA', day: Math.floor(now / DAY), at: now }).times, 1);
});
test('adverts reach real people, never more than live in the country', () => {
  assert.deepEqual(livingNear(world, 'MEL'), { people: rules.places.find((p) => p.iata === 'MEL').people, known: true }); const near = planAdvert(world, { at: 'MEL', km: rules.adverts.startKm }), wide = planAdvert(world, { at: 'MEL', km: rules.adverts.distancesKm.at(-1) });
  assert.ok(wide.people > near.people && wide.suggested > near.suggested && near.places[0].iata === 'MEL');
  for (const code of Object.keys(world.region.countries)) { const people = add(reachOf(world, { country: code }), (p) => p.people), most = world.countries.countries.find((c) => c.code === code)?.people; if (most) assert.ok(people <= most + 100, `${code} ${people} ${most}`); }
});
test('more money makes a place better known, with less for each extra dollar', () => {
  const [a, b, c] = [1, 2, 4].map((times) => knownAfter(world, 30, times, 4) - 30); assert.ok(a > 0 && b > a && c > b && b < 2 * a && c < 2 * b); assert.ok(knownAfter(world, 30, 4, 500) <= rules.most);
});
test('a campaign is billed every week, ends when it should and brings people in', () => {
  const base = flying('MEL', 'HBA', 'a220-asp'), { suggested } = planAdvert(world, { at: 'HBA', km: 50 }), save = launch(base, { at: 'HBA', km: 50 }, suggested, 3), bills = billsDue(world, save, now, now + 30 * DAY).filter((b) => b.bill === 'marketing');
  assert.equal(bills.length, 2); const later = advance(save, now + 30 * DAY, world), plain = advance(base, now + 30 * DAY, world), known = (s) => knownAt(world, s, 'HBA'); assert.equal(later.marketing.campaigns.length, 0); assert.ok(known(later) > known(plain) + 5);
  assert.ok(later.notes.some((n) => n.kind === 'over')); const sold = (s) => add(s.flights.filter((f) => f.landed), (f) => f.sold); assert.ok(sold(later) >= sold(plain));
});
test('a campaign stops when there is no cash for the next week', () => {
  const save = launch(flying('MEL', 'HBA', 'a220-asp'), { country: 'AU' }, 50000, 12); save.cash = 1000; save.timetables = []; save.flights = [];
  const later = advance(save, now + 9 * DAY, world); assert.equal(later.marketing.campaigns.length, 0); assert.ok(later.notes.some((n) => n.kind === 'stopped'));
});
test('places without flights forget the airline after some weeks, and image stays in range', () => {
  const save = flying('MEL', 'HBA', 'a220-asp'); save.marketing.known.SYD = { points: 60, idle: 0 }; const month = advance(save, now + 21 * DAY, world), later = advance(month, now + 80 * DAY, world);
  assert.equal(knownAt(world, month, 'SYD'), 60); assert.ok(knownAt(world, later, 'SYD') < 60); for (const c of world.cabin.classes) assert.ok(imageOf(world, later, c.id) >= 0 && imageOf(world, later, c.id) <= rules.most); assert.ok(isUsableSave(reload(later), 1, world));
});
test('closed for weeks with adverts running gives the same airline as playing', () => {
  const save = launch(flying('MEL', 'HBA', 'a220-asp'), { at: 'MEL', km: 100 }, 30000, 2); let live = save; for (let h = 7; h <= 24 * 20; h += 7) live = reload(advance(live, now + h * 36e5, world)); live = advance(live, now + 20 * DAY, world);
  assert.deepEqual(reload(live), reload(advance(save, now + 20 * DAY, world)));
});
test('a week with only cancelled flights leaves image alone', () => {
  const save = flying('MEL', 'HBA', 'a220-asp'), week = Object.keys(advance(save, now + 2 * DAY, world).ratings.weeks)[0], empty = { people: 0, missed: 30, prompt: 0, ...Object.fromEntries(world.ratings.things.map((t) => [t.id, 0])) };
  save.fleet = []; save.timetables = []; save.flights = []; save.ratings = { days: [], weeks: { [week]: { 'HBA-MEL': { [world.cabin.classes.at(-1).id]: empty } } } }; const later = advance(save, now + 10 * DAY, world);
  assert.deepEqual(later.marketing.image, save.marketing.image); assert.equal(wholeImage(world, later), rules.usual);
});
test('adverts never make a new place know the airline less, and a forgotten place goes back to where new ones start', () => {
  const later = advance(launch(flying('MEL', 'HBA', 'a220-asp'), { at: 'SYD', km: 50 }, 1000, 1), now + 9 * DAY, world); assert.ok(knownAt(world, later, 'SYD') > rules.newPlace); const far = advance(later, now + 400 * DAY, world); assert.ok(knownAt(world, far, 'SYD') >= rules.newPlace && knownAt(world, far, 'SYD') < knownAt(world, later, 'SYD'));
});
test('finished campaigns are kept with what they cost, and a region reaches all its countries', () => {
  const [region] = rules.regions, target = { region: region.id }, plan = planAdvert(world, target); assert.equal(plan.places.length, add(region.countries, (c) => reachOf(world, { country: c }).length)); assert.ok(rules.regions.flatMap((r) => r.countries).every((c) => world.region.countries[c]));
  const later = advance(launch(flying('MEL', 'HBA', 'a220-asp'), target, 1000, 2), now + 20 * DAY, world), [old] = later.marketing.past; assert.equal(old.how, 'over'); assert.equal(old.paid, 2000); assert.ok(isUsableSave(reload(later), 1, world));
  const mine = { campaigns: [{ id: 1, ...target, weekly: 1000, weeks: 9, from: 0 }], past: [] }; endCampaign(world, mine, mine.campaigns[0], 3, 'stopped'); assert.equal(mine.past[0].paid, 1000); assert.equal(mine.campaigns.length, 0);
});
test('cities and countries are known as well as their airports, and usual staff and aircraft change nothing', () => {
  const save = flying('MEL', 'HBA', 'a220-asp'); for (const level of ['airport', 'city', 'country']) { const list = whoKnows(world, save, level); assert.ok(list.length && list.every((x) => x.points > 0 && x.points <= rules.most)); }
  assert.equal(imageAlso(world, save, now).staff, 0); save.personnel.mood.crew = 0; assert.ok(imageAlso(world, save, now).staff < 0);
});

test('an airline saved before finished campaigns were kept still opens', () => {
  const save = reload(bringForward(foundAirline({ name: 'Early Bird', iata: 'E7', icao: 'EBD', home: 'MEL', colour: '#07402f' }, now, { economy: world.economy, version: 1 }), world)); delete save.marketing.past;
  assert.ok(isUsableSave(save, 1, world)); assert.deepEqual(bringForward(save, world).marketing.past, []);
});
