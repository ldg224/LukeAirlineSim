// One airline flying for a year on its own thread, with an aircraft for each spare time, all on the same route in the same weather: [{ spare, late, all }], how many of each one's flights were late and how many there were.
import { parentPort, workerData } from 'node:worker_threads';
import { world } from './load.js';
import { advance } from '../sim/live.js';
import { DAY } from '../sim/clock.js';
import { airline, start, week } from './made-up.js';

// Every flight is counted while the save still lists it one by one, so it stops to count well inside keepDays.
const { iata, now, trips, spares } = workerData, step = world.flying.keepDays / 2, end = now + 365 * DAY, seen = new Set(), sums = spares.map((spare) => ({ spare, late: 0, all: 0 }));
let save = airline('MEL', spares.map(() => 'a220-asp'), now, iata); spares.forEach((spare, i) => { save = start(save, week(save, i + 1, 'MEL', 'HBA', now, { trips, spare }), now); });
for (let at = now; at < end;) {
  at = Math.min(end, at + step * DAY); save = advance(save, at, world);
  for (const f of save.flights) if (f.landed && f.seats && !seen.has(f.id)) { seen.add(f.id); const sum = sums[f.aircraft - 1]; sum.all += 1; if (f.lateMinutes >= world.flying.lateAfterMinutes) sum.late += 1; }
}
parentPort.postMessage(sums);
