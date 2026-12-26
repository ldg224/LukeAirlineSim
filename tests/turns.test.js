// The cost of a stop has to match what flights are really charged, and the point where your own gate pays has to be right.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { airportOf } from '../sim/demand.js';
import { flightCosts } from '../sim/costs.js';
import { craftOf } from '../sim/fleet.js';
import { stopCost } from '../sim/turns.js';

const craft = craftOf(world, { offer: world.leases.offers[0].id }), leavesAt = Date.parse('2027-01-14T03:00:00Z'), here = airportOf(world, 'SYD'), stop = (more) => stopCost(world, craft, here, { filled: 0.8, turns: 14, abroad: false, leavesAt, ...more });
test('a stop costs what landing and leaving cost a real flight', () => {
  const x = stop(), there = airportOf(world, 'MEL'), way = { km: 0, abroad: false, hours: 1, leavesAt };
  const lands = flightCosts(world, craft, { ...way, from: there, to: here }, 0).airports, leaves = flightCosts(world, craft, { ...way, from: here, to: there }, x.people).airports - flightCosts(world, craft, { ...way, from: here, to: there }, 0).airports;
  assert.ok(Math.abs(x.shared - lands - leaves) < 1); assert.equal(x.people, Math.round(craft.seats * 0.8));
});
test('your own gate starts to pay exactly where it says, and never where no gate is for rent', () => {
  const rents = (more) => stopCost(world, craft, airportOf(world, 'MEL'), { filled: 0.8, turns: 14, abroad: false, leavesAt, ...more }), { own } = rents(); assert.ok(own && own.from > 1); assert.equal(stop().own, null); const at = (turns) => { const x = rents({ turns }); return x.own.total <= x.shared; };
  assert.ok(at(own.from)); assert.ok(!at(own.from - 1)); assert.equal(stop({ abroad: true }).own, null); assert.equal(stopCost(world, craft, airportOf(world, 'HBA'), { filled: 0.8, turns: 14, abroad: false, leavesAt }).own, null);
});
