// The story of The Great Reset as it goes on. The first message is there from the start, and three later News stories are each told once, when they really happen. The words are in data/great-reset.json, and sim/great-reset.js writes them out.
// What this can plug into is listed at the top of sim/systems.js.
// save.greatReset is { told, landed }. told is [{ kind, at, facts }]. landed is every airport an aircraft has come down at since the first day, and null once the story about an empty town has been told. An airline from before the reset has none of it, and a second airline of the player's is told nothing more.
import { airlineOf } from '../airlines.js';
import { WEEK, weekday } from '../clock.js';
import { airportOf } from '../demand.js';
import { distanceKm } from '../geo.js';
import { KINDS, wasThere, welcome } from '../great-reset.js';
import { isLiving } from '../living.js';
import { routeCalled, routesOf } from '../living-costs.js';
import { skiesOf } from '../living-skies.js';
import { YOU } from '../market.js';
import { today } from './market.js';

const joined = (list, more) => [...new Set([...list, ...more])];
// Where aircraft have been today: both ends of every route somebody flies, and wherever one from outside the fifty stands for sale, as it was flown there.
const seen = (world, save) => [...[...skiesOf(world, save).on.keys()].flatMap((n) => routesOf(world).routes[n].ends), ...save.market.list.filter((x) => !['reset', 'stayed'].includes(x.because.id)).map((x) => x.at)];

// The busiest town nobody has flown to, first in the player's own country. One whose people can use an airport nearby that has flights isn't waiting, and a name such as Melbourne (Essendon) reads badly in a sentence.
function emptyTown(world, save, landed) {
  const { began, home } = save.airline, { country } = airportOf(world, home), { nearKm, sizes } = world.greatReset.later.waiting, there = joined(landed, [home, began ?? home]).map((x) => airportOf(world, x)), { from } = routesOf(world), people = (a) => (from.get(a.iata) ?? []).reduce((sum, r) => sum + r.people, 0);
  return world.airports.filter((a) => sizes.includes(a.size) && !a.city.includes('(') && from.has(a.iata) && !there.some((b) => distanceKm(a, b, world.astronomy) < nearKm)).map((a) => ({ a, own: a.country === country, people: people(a) })).sort((x, y) => y.own - x.own || y.people - x.people)[0]?.a.iata;
}
// What happened today, or null. Each is asked until it has been told.
const HAPPENED = {
  // Only one of the fifty that another airline won. What the player paid is no news to the player.
  expensive(world, save, day) {
    const fifty = new Set(world.reset.aircraft.map((x) => x.registration)), level = (x) => x.winner.amount / x.listed, won = save.market.results.filter((x) => x.day === day && x.winner.kind === 'lease' && x.winner.airline !== YOU && fifty.has(x.registration) && airlineOf(world, x.winner.airline) && level(x) >= world.greatReset.later.expensive.times);
    if (!won.length) return null; const x = won.reduce((a, b) => (level(b) > level(a) ? b : a)); return { type: x.type, rent: x.winner.amount, listed: x.listed, winner: x.winner.airline };
  },
  waiting(world, save, day, mine) {
    const { weeks, emptyBefore } = world.greatReset.later.waiting, since = Math.floor((day - save.living.began) / WEEK.length); if (weekday(day) !== WEEK[0] || since < weeks) return null;
    const town = emptyTown(world, save, mine.landed); return town ? { town, weeks: since + emptyBefore } : null;
  },
  back(world, save, day) { const x = save.market.list.find((y) => y.day === day && y.because.id === 'back' && !y.held && !y.by); return x ? { type: x.type } : null; },
};

export const greatReset = {
  data: ['great-reset'],
  fill: (world, save, mine) => (isLiving(save) ? mine ?? { told: [], landed: joined([], [...Object.keys(save.living.awake).flatMap((id) => routeCalled(world, id).ends), ...save.fleet.map((a) => a.at).filter(Boolean)]) } : undefined),
  usable: (world, mine) => Array.isArray(mine.told) && mine.told.every((x) => KINDS.includes(x.kind) && Number.isFinite(x.at) && x.facts && typeof x.facts === 'object') && (mine.landed === null || (Array.isArray(mine.landed) && mine.landed.every((x) => typeof x === 'string'))),
  landed(world, save, flight) { const mine = save.greatReset; if (mine?.landed && !mine.landed.includes(flight.to)) mine.landed.push(flight.to); },
  daily(world, save, at) {
    const mine = save.greatReset; if (!mine || mine.told.length === KINDS.length || !wasThere(world, save)) return; const day = today(world, save, at); if (mine.landed) mine.landed = joined(mine.landed, seen(world, save));
    for (const kind of KINDS) if (!mine.told.some((x) => x.kind === kind)) { const facts = HAPPENED[kind](world, save, day, mine); if (facts) mine.told.push({ kind, at, facts }); }
    if (mine.told.some((x) => x.kind === 'waiting')) mine.landed = null;
  },
  tells: { welcome },
};
