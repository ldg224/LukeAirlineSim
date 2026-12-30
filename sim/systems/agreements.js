// Contracts with other real players, as this airline last heard of them, and the messages about them. The records themselves are online (app/online/agreements.js). What this can plug into is listed at the top of sim/systems.js.
import { isAirline, otherOf, readTerms, standingOf, STATES } from '../agreements.js';
import { airlineOf } from '../airlines.js';
import { airportOf } from '../demand.js';

// The save keeps list, every contract this airline is in, and told, the offers of its own that it has been told nobody answered.
export const agreements = {
  data: ['agreements'],
  fill: (world, save, mine) => (mine || world.agreements.on ? { list: [], told: [], ...mine } : undefined),
  usable: (world, mine) => Array.isArray(mine.list) && Array.isArray(mine.told) && mine.list.every((a) => typeof a.ref === 'string' && STATES.includes(a.state) && isAirline(a.from) && isAirline(a.to) && [a.made, a.until, a.over].every(Number.isFinite) && (a.state !== 'signed' || Number.isFinite(a.answered)) && Boolean(readTerms(world, a.terms))),
  daily(world, save, at, out) {
    const mine = save.agreements, me = save.living?.me; if (!mine) return;
    for (const a of mine.list) if (a.from === me && standingOf(world, a, at) === 'late' && !mine.told.includes(a.ref)) { mine.told = [...mine.told, a.ref]; tell(out, 'late', a, me); }
  },
  tells: Object.fromEntries(Object.entries({
    offer: [(name) => `${name} Offers You a Contract`, (name, route) => `${name} has sent you an offer for ${route}. Read it and say yes or no.`],
    signed: [(name) => `${name} Said Yes`, (name, route) => `Your contract for ${route} is signed.`],
    declined: [(name) => `${name} Said No`, (name, route) => `${name} turned down your offer for ${route}. You can send another one.`],
    withdrawn: [(name) => `${name} Took Its Offer Back`, (name, route) => `The offer for ${route} is no longer open.`],
    notice: [(name) => `${name} Gave Notice`, (name, route) => `Your contract for ${route} is coming to an end.`],
    late: [(name) => `${name} Didn’t Answer`, (name, route) => `Your offer for ${route} has run out. You can send another one.`],
  }).map(([kind, [title, text]]) => [kind, (world, save, note) => {
    const name = airlineOf(world, note.airline)?.name ?? note.name ?? 'Another Airline', [from, to] = note.route.map((x) => { const at = airportOf(world, x); return at.city || at.name; }); return { title: title(name), text: text(name, `${from} to ${to}`), page: `contracts/${note.agreement}`, agreement: note.agreement };
  }])),
};
const tell = (out, kind, a, me, name) => out.tell(kind, { agreement: a.ref, airline: otherOf(a, me), route: a.terms.route, ...(name && { name }) });

// Puts what was found online in place of what the airline had heard, and sends a message for everything the other side did.
export function learn(world, mine, out, found, me) {
  const had = new Map(mine.list.map((a) => [a.ref, a])), nameOf = (a) => airlineOf(world, otherOf(a, me))?.name;
  for (const a of found) {
    const was = had.get(a.ref), now = out.at, say = (kind) => tell(out, kind, a, me, nameOf(a));
    if (!was) { if (a.to === me && standingOf(world, a, now) === 'offered') say('offer'); continue; }
    if (was.state !== a.state) { if (a.from === me && ['signed', 'declined'].includes(a.state)) say(a.state); if (a.to === me && a.state === 'withdrawn') say('withdrawn'); }
    if (a.notice && !was.notice && a.by !== me) say('notice');
  }
  mine.list = found.map((a) => structuredClone(a)); mine.told = mine.told.filter((ref) => found.some((a) => a.ref === ref));
}
