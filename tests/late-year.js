// One airline flying one aircraft for a year, on its own thread: { late, all }, how many of its flights were late and how many there were.
import { parentPort, workerData } from 'node:worker_threads';
import { world } from './load.js';
import { advance } from '../sim/live.js';
import { DAY } from '../sim/clock.js';
import { airline, start, week } from './made-up.js';

const { iata, now, trips, spare } = workerData, save = airline('MEL', ['a220-asp'], now, iata), days = advance(start(save, week(save, 1, 'MEL', 'HBA', now, { trips, spare }), now), now + 365 * DAY, world).days.filter((d) => d.seats);
parentPort.postMessage({ late: days.reduce((n, d) => n + d.late, 0), all: days.reduce((n, d) => n + d.flights, 0) });
