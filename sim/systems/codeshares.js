// Codeshares with other players, as this airline last heard of them, and the messages about them. What they bring is in sim/codeshares.js and sim/connections.js, inside the ticket money of each flight.
import { isAirline, STATES } from '../agreements.js';
import { airlineOf } from '../airlines.js';
import { isBound, isShareTerms, partnerIn, shareStanding } from '../codeshares.js';
import { freeCodes } from '../codeshare-numbers.js';
import { airportOf } from '../demand.js';

const real = Number.isFinite, placeOf = (world, iata) => { const a = airportOf(world, iata); return a?.city ?? iata; }, routeIn = (c) => (c.terms.route ? { route: c.terms.route } : {});
export const codeshares = {
  data: ['codeshares'],
  // list is every codeshare this airline is in, and told the offers of its own that it has been told nobody answered.
  // numbers are our own flight numbers on partners' flights.
  fill: (world, save, mine) => ({ list: [], told: [], numbers: [], ...mine }),
  usable: (world, mine) => Array.isArray(mine.list) && Array.isArray(mine.told) && mine.list.every((c) => typeof c.ref === 'string' && STATES.includes(c.state) && isAirline(c.from) && isAirline(c.to) && [c.made, c.until, c.over].every(real) && (c.state !== 'signed' || real(c.answered)) && isShareTerms(world, c.terms)) && (mine.numbers ?? []).every((x) => typeof x.ref === 'string' && [x.n, x.code].every(Number.isInteger) && [x.from, x.to].every((iata) => airportOf(world, iata))),
  daily(world, save, at, out) {
    const mine = save.codeshares, me = save.living?.me; if (mine) for (const c of mine.list) if (c.from === me && shareStanding(world, c, at) === 'late' && !mine.told.includes(c.ref)) { mine.told = [...mine.told, c.ref]; out.tell('late', { airline: c.to, ...routeIn(c) }); } if (mine?.numbers?.length) freeCodes(world, save, out);
  },
  tells: { freed: (world, save, note) => { const [from, to] = [note.from, note.to].map((x) => placeOf(world, x)), name = airlineOf(world, note.airline)?.name ?? note.name ?? 'Your partner'; return { title: `${note.code} Is Free Again`, text: note.why === 'over' ? `It was your number on ${name}’s ${note.was ?? 'flight'}, ${from} to ${to}. That codeshare has ended.` : `${name} no longer flies ${note.was} from ${from} to ${to}, which had your number.`, page: 'alliance-codeshares' }; }, ...Object.fromEntries(Object.entries({
    offer: [(name) => `${name} Offers a Codeshare`, (name, on) => `${name} would like to sell trips on your flights and its own together${on && `, on ${on}`}. Read it and say yes or no.`],
    signed: [(name) => `${name} Said Yes`, (name, on) => `From midnight people can buy one ticket for your flights and ${name}’s${on && `, on ${on}`}.`],
    declined: [(name) => `${name} Said No`, (name, on) => `${name} doesn’t want a codeshare${on && ` on ${on}`} now. You can send another offer.`],
    withdrawn: [(name) => `${name} Took Its Offer Back`, (name, on) => `The codeshare${on && ` on ${on}`} is no longer on offer.`],
    notice: [(name) => `${name} Ended Your Codeshare`, (name, on) => (on ? `The one on ${on} goes on for a few more days. Any others with ${name} go on as before.` : `It goes on for a few more days. After that ${name} no longer sells trips with you.`)],
    late: [(name) => `${name} Didn’t Answer`, (name, on) => `Your codeshare offer${on && ` for ${on}`} has run out. You can send another one.`],
  }).map(([kind, [title, text]]) => [kind, (world, save, note) => { const name = airlineOf(world, note.airline)?.name ?? note.name ?? 'Another Airline'; return { title: title(name), text: text(name, note.route ? note.route.split('-').map((x) => placeOf(world, x)).join(' to ') : ''), page: 'alliance-codeshares' }; }])) },
};

// Puts what was found online in place of what the airline had heard, and sends a message for everything the other side did.
export function learnShares(world, save, out, found, me) {
  const mine = save.codeshares, had = new Map(mine.list.map((c) => [c.ref, c])), signed = (list) => JSON.stringify(list.filter((c) => c.state === 'signed').map((c) => [c.ref, c.notice])), changed = signed(mine.list) !== signed(found);
  for (const c of found) {
    const was = had.get(c.ref), id = partnerIn(c, me), name = airlineOf(world, id)?.name, say = (kind) => out.tell(kind, { airline: id, ...(name && { name }), ...routeIn(c) });
    if (!was) { if (c.to === me && shareStanding(world, c, out.at) === 'offered') say('offer'); continue; }
    if (was.state !== c.state) { if (c.from === me && ['signed', 'declined'].includes(c.state)) say(c.state); if (c.to === me && c.state === 'withdrawn') say('withdrawn'); }
    if (c.notice !== undefined && was.notice === undefined && c.by !== me && isBound(save, c)) say('notice');
  }
  mine.list = structuredClone(found); mine.told = mine.told.filter((ref) => found.some((c) => c.ref === ref)); freeCodes(world, save, out); if (changed) out.resell();
}
