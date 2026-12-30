// One airline flying for a year on its own thread, with an aircraft for each spare time, all on the same route in the same weather: [{ spare, late, all }], how many of each one's flights were late and how many there were.
import { parentPort, workerData } from 'node:worker_threads';
import { world } from './load.js';
import { advance } from '../sim/live.js';
import { DAY } from '../sim/clock.js';
import assert from 'node:assert/strict';
import { bringForward } from '../sim/airline.js';
import { yearMs } from '../sim/maintenance.js';
import { GROUPS } from '../sim/personnel.js';
import { setPay } from '../sim/systems/personnel.js';
import { airline, start, week } from './made-up.js';

// run is how well the airline is run: { pay, years, own, care }, the pay beside the usual, how old the aircraft are, its own ground staff, and how they are cared for. Nothing given is an ordinary airline.
// Every flight is counted while the save still lists it one by one, so it stops to count well inside keepDays.
const { iata, now, trips, spares, run } = workerData, step = world.flying.keepDays / 2, end = now + 365 * DAY, seen = new Set(), sums = spares.map((spare) => ({ spare, late: 0, own: 0, all: 0 }));
function runAs(first) {
  const s = bringForward(first, world); for (const g of GROUPS) assert.ok(!setPay(world, s.personnel, g, run.pay).problem);
  s.fleet = s.fleet.map((p) => ({ ...p, built: now - run.years * yearMs(world), checkedAt: now })); s.maintenance.rules = { ...s.maintenance.rules, care: run.care }; if (run.own) for (const iata of ['MEL', 'HBA']) s.personnel.ground[iata] = 0; return s;
}
let save = airline('MEL', spares.map(() => 'a220-asp'), now, iata); if (run) save = runAs(save); spares.forEach((spare, i) => { save = start(save, week(save, i + 1, 'MEL', 'HBA', now, { trips, spare }), now); });
for (let at = now; at < end;) {
  at = Math.min(end, at + step * DAY); save = advance(save, at, world);
  for (const f of save.flights) if (f.landed && f.seats && !seen.has(f.id)) { seen.add(f.id); const sum = sums[f.aircraft - 1]; sum.all += 1; if (f.own >= world.lateness.lateAfterMinutes) sum.own += 1; if (f.lateMinutes >= world.flying.lateAfterMinutes) sum.late += 1; }
}
parentPort.postMessage(sums);
