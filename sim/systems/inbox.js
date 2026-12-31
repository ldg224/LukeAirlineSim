// Messages, and the good news nobody else sends: a route's first flight, a route that keeps selling out, and the best week yet. What this can plug into is listed at the top of sim/systems.js.
// save.inbox is { off, read, flip, flown, told, best, top }. The first three are explained in sim/story.js. flown is every route that has had a first flight, told is when each full route was last mentioned, best is the most a week of flying has made, and top is { at, iata }: when and where the airline was first the biggest at an airport.
import { airportOf } from '../demand.js';
import { DAY, WEEK, localAt, weekday } from '../clock.js';
import { busyness } from '../boards.js';
import { biggestAt, daysFlown } from '../story.js';
import { openRoutes } from '../open-routes.js';

const places = (world, id) => id.split('-').map((x) => airportOf(world, x).city).join(' to ');
const flownIn = (save) => [...new Set([...(save.days ?? []).map((d) => d.route), ...(save.flights ?? []).filter((f) => f.landed && (f.seats || f.freight || f.contract)).map((f) => f.route)])].filter((r) => r && r !== 'none');
// The most made in any seven days so far, so a save from before this part existed isn't told about an old record.
function bestSoFar(world, save) { const days = daysFlown(world, save), size = WEEK.length * DAY; return Math.max(0, ...days.map((d) => days.reduce((sum, x) => sum + (x.at > d.at - size && x.at <= d.at ? x.profit : 0), 0))); }

const mineOf = (world, save) => (save.inbox = inbox.fill(world, save, save.inbox));

export const inbox = {
  fill: (world, save, mine) => (mine?.flown ? mine : { off: [], read: 0, flip: [], ...mine, flown: flownIn(save), told: {}, best: bestSoFar(world, save) }),
  usable: (world, mine) => [mine.off, mine.flip ?? [], mine.flown ?? []].every(Array.isArray) && Number.isFinite(mine.read) && Number.isFinite(mine.best ?? 0) && Number.isFinite(mine.top?.at ?? 0),
  landed(world, save, flight, out) {
    if (!flight.route || !flight.seats) return; const { flown } = mineOf(world, save); if (flown.includes(flight.route)) return;
    flown.push(flight.route); out.tell('maiden', { flight: flight.number, from: flight.from, to: flight.to, sold: flight.sold, seats: flight.seats });
  },
  // Looked at once a week, on Monday, about the week before.
  daily(world, save, at, out) {
    const { good } = world.story, mine = mineOf(world, save); if (weekday(localAt(at, airportOf(world, save.airline.home).zone).day) !== WEEK[0]) return;
    if (!mine.top) { const iata = biggestAt(busyness(world, save, localAt(at, airportOf(world, save.airline.home).zone).day)); if (iata) mine.top = { at, iata }; }
    const since = at - WEEK.length * DAY, week = save.flights.filter((f) => f.landed && f.landsAt > since && f.landsAt <= at), profit = week.reduce((sum, f) => sum + f.profit, 0);
    if (profit > mine.best) { if (mine.best > 0 && !(out.day < good.recordAfterDays) && profit >= mine.best * good.recordBy && at - (mine.recordAt ?? 0) >= good.quietDays * DAY) { out.tell('record', { profit, before: mine.best }); mine.recordAt = at; } mine.best = profit; }
    for (const { id } of openRoutes(save)) {
      const flew = week.filter((f) => f.route === id && f.seats), seats = flew.reduce((sum, f) => sum + f.seats, 0), sold = flew.reduce((sum, f) => sum + f.sold, 0);
      if (flew.length < good.fullFlights || sold < seats * good.fullShare || at - (mine.told[id] ?? 0) < good.quietDays * DAY) continue;
      out.tell('full', { route: id, flights: flew.length, share: sold / seats }); mine.told[id] = at;
    }
  },
  tells: {
    maiden: (world, save, note, fmt) => ({ title: `Your First Flight from ${airportOf(world, note.from).city} to ${airportOf(world, note.to).city}`, text: `Flight ${save.airline.iata} ${note.flight} landed with ${fmt.whole(note.sold)} of its ${fmt.whole(note.seats)} seats filled.`, page: `routes/${[note.from, note.to].sort().join('-')}` }),
    full: (world, save, note, fmt) => ({ title: `${places(world, note.route)} Keeps Selling Out`, text: `Its ${fmt.whole(note.flights)} flights last week were ${fmt.percent(note.share)} full. You could raise the fares, add flights or use a bigger aircraft.`, page: `routes/${note.route}` }),
    'too-far': (world, save, note, fmt) => ({ title: `${note.registration} No Longer Flies ${places(world, note.route)}`, text: `With every seat full it can’t lift enough fuel for the trip: it is ${fmt.km(note.over)} too far. Everyone who had booked was looked after for free. An aircraft that goes further, or a cabin with fewer seats, could fly it.`, page: `schedules/${note.aircraft}` }),
    // Paid once, by hand, to the airlines that were flying further than the new ranges allow (31 December 2026).
    'range-help': (world, save, note, fmt) => ({ title: 'Help With the New Ranges', text: `The new ranges left ${fmt.count(note.aircraft, 'aircraft', 'aircraft')} of yours on flights that are too far. You have been paid ${fmt.money(note.amount)}, which is what handing ${note.aircraft > 1 ? 'them all' : 'it'} back would cost. You can do that, or keep ${note.aircraft > 1 ? 'them' : 'it'} and plan shorter flights.`, page: 'schedules' }),
    record: (world, save, note, fmt) => ({ title: 'Your Best Week Yet', text: `Last week's flights made ${fmt.money(note.profit)}, before rent, wages and other weekly bills. The best week before it made ${fmt.money(note.before)}.`, page: 'profit-and-loss' }),
  },
};
