// The rules about waits and limits still work when the game is set to a slower pace. Tests of them import this, which sets it for their file only.
import { world } from './load.js';

const { market, leases, living } = world;
Object.assign(market.firstWeek, { most: 1 });
Object.assign(market.rounds, { closes: ['Mon', 'Thu'], noticeDays: 2, wins: 1, restDays: 14 });
Object.assign(market.back, { aWeek: 2, stopAt: 20 });
Object.assign(market.rent, { depositWeeks: 12 });
Object.assign(leases, { depositWeeks: 12 });
Object.assign(living.people, { wakeAWeek: 0.012 });
Object.assign(living.work, { sittings: 3 });
Object.assign(living.orders, { leastFlying: 3, atOnce: 5 });
