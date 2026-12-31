// Codeshares with other players, as this airline last heard of them, and the messages about them. What they bring is in sim/codeshares.js and sim/connections.js, inside the ticket money of each flight.
import { isAirline, STATES } from '../agreements.js';
import { airlineOf } from '../airlines.js';
import { isBound, isShareTerms, partnerIn, shareStanding } from '../codeshares.js';

const real = Number.isFinite;
export const codeshares = {
  data: ['codeshares'],
  // list is every codeshare this airline is in, and told the offers of its own that it has been told nobody answered.
  fill: (world, save, mine) => ({ list: [], told: [], ...mine }),
  usable: (world, mine) => Array.isArray(mine.list) && Array.isArray(mine.told) && mine.list.every((c) => typeof c.ref === 'string' && STATES.includes(c.state) && isAirline(c.from) && isAirline(c.to) && [c.made, c.until, c.over].every(real) && (c.state !== 'signed' || real(c.answered)) && isShareTerms(world, c.terms)),
  daily(world, save, at, out) {
    const mine = save.codeshares, me = save.living?.me; if (mine) for (const c of mine.list) if (c.from === me && shareStanding(world, c, at) === 'late' && !mine.told.includes(c.ref)) { mine.told = [...mine.told, c.ref]; out.tell('late', { airline: c.to }); }
  },
  tells: Object.fromEntries(Object.entries({
    offer: [(name) => `${name} Offers a Codeshare`, (name) => `${name} would like to sell trips on your flights and its own together. Read it and say yes or no.`],
    signed: [(name) => `${name} Said Yes`, (name) => `From midnight people can buy one ticket for your flights and ${name}’s.`],
    declined: [(name) => `${name} Said No`, (name) => `${name} doesn’t want a codeshare now. You can send another offer.`],
    withdrawn: [(name) => `${name} Took Its Offer Back`, () => 'The codeshare is no longer on offer.'],
    notice: [(name) => `${name} Ended Your Codeshare`, (name) => `It goes on for a few more days. After that ${name} no longer sells trips with you.`],
    late: [(name) => `${name} Didn’t Answer`, () => 'Your codeshare offer has run out. You can send another one.'],
  }).map(([kind, [title, text]]) => [kind, (world, save, note) => { const name = airlineOf(world, note.airline)?.name ?? note.name ?? 'Another Airline'; return { title: title(name), text: text(name), page: 'alliance-codeshares' }; }])),
};

// Puts what was found online in place of what the airline had heard, and sends a message for everything the other side did.
export function learnShares(world, save, out, found, me) {
  const mine = save.codeshares, had = new Map(mine.list.map((c) => [c.ref, c])), signed = (list) => JSON.stringify(list.filter((c) => c.state === 'signed').map((c) => [c.ref, c.notice])), changed = signed(mine.list) !== signed(found);
  for (const c of found) {
    const was = had.get(c.ref), id = partnerIn(c, me), name = airlineOf(world, id)?.name, say = (kind) => out.tell(kind, { airline: id, ...(name && { name }) });
    if (!was) { if (c.to === me && shareStanding(world, c, out.at) === 'offered') say('offer'); continue; }
    if (was.state !== c.state) { if (c.from === me && ['signed', 'declined'].includes(c.state)) say(c.state); if (c.to === me && c.state === 'withdrawn') say('withdrawn'); }
    if (c.notice !== undefined && was.notice === undefined && c.by !== me && isBound(save, c)) say('notice');
  }
  mine.list = structuredClone(found); mine.told = mine.told.filter((ref) => found.some((c) => c.ref === ref)); if (changed) out.resell();
}
