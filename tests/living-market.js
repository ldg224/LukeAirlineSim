// A small Used Market for testing the other airlines before the real one is there: aircraft come back from overseas every week, and the best offer gets each one.
import { chance } from '../sim/chance.js';
import { DAY, WEEK, localAt, weekday } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';
import { rentOf, valueOf } from '../sim/aircraft-market.js';
import { giveTo, offersFrom } from '../sim/living.js';
import { systems } from '../sim/systems.js';

const BACK = [['saab340b', 4], ['dash8-300', 4], ['dash8-400', 7], ['atr72-500', 5], ['atr72-600', 7], ['e190', 6], ['b717-200', 3], ['a319-100', 5], ['a320-200', 16], ['b737-800', 16], ['a321-200', 6], ['a330-200', 5], ['a330-300', 4], ['b777-300er', 1], ['b787-8', 2]], NEW = [['atr72-600', 4], ['e190-e2', 2], ['a220-300', 4], ['a320neo', 8], ['a321neo', 6], ['b737-8', 6], ['a330-900', 2], ['b787-9', 2], ['a350-900', 1]];
const FIRST = { saab340b: 10, 'dash8-300': 6, 'dash8-400': 6, 'atr72-500': 5, 'atr72-600': 5, f100: 2, e190: 4, 'b717-200': 3, 'a320-200': 5, 'b737-800': 4 }, roll = (world, save, x) => chance(`${save.seed}:shop:${x}`, world.chance);
const pick = (mix, r) => { let n = r * mix.reduce((sum, x) => sum + x[1], 0); return mix.find((x) => (n -= x[1]) < 0)[0]; };
function put(world, save, type, years, day, more = {}) {
  const shop = save.market, id = shop.next++, built = (day - Math.round(years * 365)) * DAY, starts = world.cabin.starts.filter((s) => s.aircraft === type), came = starts[Math.floor(roll(world, save, `${id}:cabin`) * starts.length)].id;
  const x = { id, type, registration: `VH-${id}`, built, came, engines: { make: world.aircraftMarket.types.find((t) => t.id === type).engines[0], built, hours: 0, first: true }, hours: Math.round(years * 2500), cycles: Math.round(years * 1500), checkedAt: (day - 300) * DAY, livery: null, weekly: rentOf(world, type, valueOf(world, type, years, 0.8), years), ...more }; shop.list.push(x); return x;
}
export const sells = {
  listed: (world, save) => save.market.list,
  takeListed(world, save, { id, airline, day, weekly }) { const x = save.market.list.find((y) => y.id === id); save.market.list = save.market.list.filter((y) => y !== x); const { id: _, ...aircraft } = x; giveTo(world, save, airline, { ...aircraft, weekly: weekly ?? x.weekly, until: day + 52 * WEEK.length }, day); },
  bringBack: (world, save, { airline, day }) => ['a320-200', 'dash8-400', 'b737-800'].map((type, i) => put(world, save, type, 6 + 12 * roll(world, save, `${airline}:${i}`), day)),
  putUp(world, save, { aircraft }) { const { trips, base, since, poor, made, readyAt, until, ...x } = aircraft; save.market.list.push({ ...x, id: save.market.next++ }); },
};
export const shop = {
  sells,
  fill(world, save, mine) { if (!save.living || mine) return mine; const next = { ...save, market: { next: 1, list: [], won: [] } }; for (const [type, n] of Object.entries(FIRST)) for (let i = 0; i < n; i++) put(world, next, type, 8 + 14 * roll(world, save, `${type}:${i}`), save.living.day); return next.market; },
  daily(world, save, at) {
    if (!save.market) return; const day = localAt(at, airportOf(world, save.airline.home).zone).day, week = Math.floor((day - save.living.began) / WEEK.length), room = 20;
    for (const [mix, each, from, years] of [[BACK, 8, 2, 18], [NEW, 12, 4, 0]]) if (week >= from) for (let i = 0; i < each; i++) if (Math.floor(roll(world, save, `${week}:${from}:${i}`) * WEEK.length) === (day - save.living.began) % WEEK.length && save.market.list.length < room) put(world, save, pick(mix, roll(world, save, `${day}:${from}:${i}`)), years * roll(world, save, `${day}:${from}:${i}:age`), day);
    if (week < 1 || ![WEEK[0], WEEK[3]].includes(weekday(day))) return;
    const all = save.market.list.flatMap((x) => offersFrom(world, save, x, day).map((o) => ({ ...o, x, draw: roll(world, save, `${o.airline}:${day}:${x.id}`) }))).sort((a, b) => b.weekly - a.weekly || a.draw - b.draw), done = new Set();
    for (const o of all) { if (done.has(o.airline) || done.has(o.x)) continue; done.add(o.airline).add(o.x); save.market.won.push(Math.round((100 * o.weekly) / o.x.weekly)); sells.takeListed(world, save, { id: o.x.id, airline: o.airline, day, weekly: o.weekly }); }
  },
};
// Call this before anything else asks which parts there are.
export const openShop = () => { if (!systems().some(([id]) => id === 'market')) systems().push(['market', shop]); };
