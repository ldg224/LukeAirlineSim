// Getting on and off through one door or two, and who minds a tight seat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { typeFacts } from '../sim/fleet.js';
import { groundTime } from '../sim/ground.js';
import { HOUR } from '../sim/clock.js';
import { boardingChoices, boardingOf, completeService, doorsOn, firstService, isUsableService, newProfile, seatCare } from '../sim/service.js';

const { boarding, styles } = world.service, usual = boarding.ways.find((w) => w.id === boarding.usual), rear = boarding.ways.find((w) => w.rear), types = world.aircraftTypes.types, craftFor = (body) => typeFacts(world, types.filter((t) => t.body === body).sort((a, b) => b.typicalSeats - a.typicalSeats)[0].id), flight = { ms: 1.5 * HOUR, km: 800, abroad: false };
const using = (way) => { const service = firstService(world); return { service: { ...service, profiles: service.profiles.map((p) => ({ ...p, boarding: way })) } }; };

test('every style has a way of boarding, and a profile from before there was a choice keeps the usual one', () => {
  for (const s of styles) assert.equal(newProfile(world, 1, 'One', s.id).boarding, boarding.byStyle[s.id]);
  const old = firstService(world); old.profiles.forEach((p) => { delete p.boarding; }); assert.ok(isUsableService(world, old)); assert.equal(boardingOf(world, old.profiles[0]), usual); assert.equal(completeService(world, old).profiles[0].boarding, usual.id);
  assert.equal(isUsableService(world, using('roof').service), false);
});
test('a back door saves time on a jet with one aisle and changes nothing on other aircraft', () => {
  const minutes = (craft, way) => { const doors = doorsOn(world, using(way), craft, 'MEL', 'HBA'); return groundTime(world, craft, flight, flight, 1, 1, doors, doors).minutes; };
  assert.ok(minutes(craftFor('narrow'), rear.id) < minutes(craftFor('narrow'), usual.id)); for (const body of ['turboprop', 'regional', 'wide']) assert.equal(minutes(craftFor(body), rear.id), minutes(craftFor(body), usual.id), body);
  const [front, both] = boardingChoices(world, craftFor('narrow'), 'economy', 0.4); assert.ok(both.minutes < front.minutes && both.walk > 0 && front.walk === 0); assert.ok(boardingChoices(world, craftFor('turboprop'), 'economy', 0.4).every((x) => !x.helps && x.walk === 0));
  assert.equal(groundTime(world, craftFor('narrow'), flight, flight, 1, 1).minutes, minutes(craftFor('narrow'), usual.id), 'without a choice nothing changes');
});
test('people flying for work mind a tight Economy seat more than people on holiday, and front cabins are the same for both', () => {
  assert.ok(seatCare(world, 'economy', 0.6) > seatCare(world, 'economy', 0.1)); assert.equal(seatCare(world, 'business', 0.6), seatCare(world, 'business', 0.1));
});
