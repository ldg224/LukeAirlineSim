// The New Flight parts: the time goes round the clock, a blocked day can't be ticked, and the week calendar splits and marks flights rightly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { movedBy } from '../app/flight/time-picker.js';
import { everyDay, toggled } from '../app/flight/day-ticks.js';
import { within } from '../app/flight/extra-time.js';
import { blocksOf, clashes } from '../app/flight/week-calendar.js';

const flight = (row, start, minutes, mine = false) => ({ row, start, minutes, from: 'A', to: 'B', mine });

test('the time goes round midnight both ways', () => { assert.equal(movedBy(0, -5), 1435); assert.equal(movedBy(1435, 5), 0); assert.equal(movedBy(600, 60), 660); });
test('days keep the order of the week, and a blocked one can be taken off but not put on', () => {
  assert.deepEqual(toggled(['Wed'], 'Mon'), ['Mon', 'Wed']); assert.deepEqual(toggled(['Mon', 'Wed'], 'Wed'), ['Mon']);
  assert.deepEqual(toggled(['Mon'], 'Tue', { Tue: 'Busy' }), ['Mon']); assert.deepEqual(toggled(['Mon', 'Tue'], 'Tue', { Tue: 'Busy' }), ['Mon']); assert.deepEqual(everyDay(['Sun'], { Mon: 'Busy' }), ['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
});
test('extra time stays between none and the most', () => { assert.equal(within(-5, 60), 0); assert.equal(within(65, 60), 60); assert.equal(within(20, 60), 20); });
test('a flight past midnight goes on the next day, and Sunday into Monday', () => {
  assert.deepEqual(blocksOf([flight(6, 1380, 120)]).map((b) => [b.day, b.at, b.minutes, b.first]), [[6, 1380, 60, true], [0, 0, 60, false]]);
  assert.equal(new Set(blocksOf([flight(0, 0, 60), flight(1, 0, 60, true)]).map((b) => b.key)).size, 2);
});
test('only the new flight is marked where it runs into another on the same day', () => {
  const [other, over, after, nextDay] = blocksOf([flight(0, 600, 60), flight(0, 630, 60, true), flight(0, 660, 60, true), flight(1, 600, 60, true)]), all = [other, over, after, nextDay];
  assert.ok(clashes(over, all)); assert.ok(!clashes(after, all), 'starts as the other ends'); assert.ok(!clashes(nextDay, all)); assert.ok(!clashes(other, all));
});
