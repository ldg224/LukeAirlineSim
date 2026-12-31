// What the player sets for the whole airline: its home, hubs, logo, description, how new aircraft are numbered, and whether travel agents sell its seats. What this can plug into is listed at the top of sim/systems.js.
import { localAt, momentOf } from '../clock.js';
import { airportOf, isAbroad } from '../demand.js';
import { numbersFor } from '../fleet-work.js';

const text = (x, most) => x === undefined || (typeof x === 'string' && x.length <= most), PICTURE = /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/;
// Whether this is a logo the game made: a small picture kept in the save, never an address.
export const isLogo = (world, x) => text(x, world.airlineRules.logoMost) && PICTURE.test(x);
// Kept in save.company: about, hubs, numbers and noAgents. The logo and the first home sit with the name in save.airline, because every list of airlines shows them.
export const company = {
  data: ['airline-rules'],
  fill(world, save, mine) { if (!mine && save.airline.logo) { const { logo: _, ...kept } = save.airline; save.airline = kept; } return mine ?? {}; },
  usable: (world, mine, { airline: { logo, began } }) => { const rules = world.airlineRules, place = (iata) => Boolean(airportOf(world, iata)); return text(mine.about, rules.descriptionMost) && text(logo, rules.logoMost) && (logo === undefined || PICTURE.test(logo)) && (began === undefined || place(began)) && (mine.noAgents === undefined || typeof mine.noAgents === 'boolean')
    && (mine.hubs === undefined || (Array.isArray(mine.hubs) && mine.hubs.length <= rules.hubsMost && mine.hubs.every(place))) && (mine.numbers === undefined || (rules.numbers.some((x) => x.id === mine.numbers.id) && text(mine.numbers.start, world.fleetWork.numberMax))); },
  // Selling costs already include what agents charge, so doing without them takes some of that away.
  sway: (world, save, { from, to }) => { const { agents } = world.airlineRules; return save.company?.noAgents ? { times: isAbroad(world, airportOf(world, from), airportOf(world, to)) ? agents.overseasTimes : agents.homeTimes } : null; },
  costs: (world, save, flight, sold) => (save.company?.noAgents ? { selling: -world.airlineRules.agents.saves * world.flightCosts.sellingPerPassenger * world.economy.costTimes.selling * (flight.sell ?? 1) * sold } : null),
  changed(world, save, { kind, aircraft }, out) { if (kind !== 'aircraft-joined') return; const plane = save.fleet.find((a) => a.id === aircraft.id), number = plane && !plane.number && nextNumber(world, save, plane, out.at); if (number) plane.number = number; },
};

// The number a new aircraft would get, or null if numbering is off or it would be too long.
export function nextNumber(world, save, plane, at, numbers = save.company?.numbers) {
  const way = world.airlineRules.numbers.find((x) => x.id === numbers?.id), start = numbers?.start ?? way?.start; if (start === undefined) return null;
  const type = plane.type ?? world.leases.offers.find((x) => x.id === plane.offer)?.type ?? '', words = { code: save.airline.iata, type: type.split('-')[0].toUpperCase(), year: String(new Date(at).getUTCFullYear()) };
  return numbersFor(world, save, [plane.id], start.replace(/\{(\w+)\}/g, (_, word) => words[word] ?? ''), 1)[0];
}
// Another airport in the same country becomes home. The old one stays as a station, and the new one no longer needs a crew base that is paid for.
export function moveHome(world, save, to, now) {
  const { airline: mine } = save, old = airportOf(world, mine.home), next = airportOf(world, to); if (!next || next.iata === old.iata || next.country !== old.country) return { problem: { kind: 'place' } };
  // The airline's days begin at midnight at home. Moving while the two places have different dates would run one day twice, or miss one.
  if (localAt(now, old.zone).day !== localAt(now, next.zone).day) return { problem: { kind: 'day' } };
  const began = localAt(save.foundedAt, old.zone); save.startedAt ??= save.foundedAt; save.foundedAt = Math.min(now, momentOf(began.day, began.minutes, next.zone));
  if (!save.stations.some((s) => s.iata === old.iata)) save.stations.push({ iata: old.iata, openedAt: now });
  if (save.personnel) save.personnel.bases = save.personnel.bases.filter((iata) => iata !== next.iata);
  save.airline = { ...mine, home: next.iata, began: mine.began ?? old.iata }; return {};
}
