// How many people want to fly between two airports, what they usually pay, and who they choose.
import { distanceKm } from './geo.js';
import { isWithin, WEEK } from './clock.js';

const add = (list, value) => list.reduce((total, x) => total + value(x), 0);
export const routeId = (a, b) => (b < a ? `${b}-${a}` : `${a}-${b}`);

// Quick lookups by airport or pair, made once for each data file.
const made = new WeakMap();
const table = (file, build) => { if (!made.has(file)) made.set(file, new Map(build(file))); return made.get(file); };
export const airportOf = (world, iata) => table(world.airports, (list) => list.map((a) => [a.iata, a])).get(iata);
const pairOf = (file, list, a, b) => table(file, () => list.map((r) => [routeId(...(r.between ?? r)), r])).get(routeId(a.iata, b.iata));
const byCode = (file) => table(file, (f) => f.airports.map((x) => [x.iata, x]));
const nation = (world, a) => world.rights.countryFor[a.country] ?? a.country;
export const isAbroad = (world, a, b) => nation(world, a) !== nation(world, b);

// Passengers a year at one airport, in thousands. Domestic ones only for flights inside a country, where the figure is known.
function traffic(world, a, domestic) {
  const { airportTraffic: home, airportTrafficWorld: all } = world, listed = byCode(home).get(a.iata), wide = byCode(all).get(a.iata);
  const local = listed?.passengersAYear ?? wide?.domesticAYear, everyone = wide?.passengersAYear;
  const guess = a.country === home.country ? home.australianNotListed : home.otherCountriesBySize[a.size];
  return ((domestic ? local ?? everyone : everyone ?? local) ?? guess) / 1000;
}
// Passengers a year at an airport, for showing. known is false for a guess, and domestic says when overseas flights are left out.
export function airportPeople(world, a) {
  const { airportTraffic: home, airportTrafficWorld: all } = world, listed = byCode(home).get(a.iata), wide = byCode(all).get(a.iata), everyone = wide?.passengersAYear;
  return { people: 1000 * traffic(world, a, false), known: Boolean(everyone ?? listed?.passengersAYear), domestic: !everyone && Boolean(listed?.passengersAYear) };
}
function hasRoad({ roadCountries, noRoadToRestOfCountry }, a, b) {
  const island = noRoadToRestOfCountry.find((x) => x.airports.includes(a.iata) || x.airports.includes(b.iata));
  return roadCountries.includes(a.country) && (!island || (island.joinedToEachOther.includes(a.iata) && island.joinedToEachOther.includes(b.iata)));
}

// Two airports that serve the same place, so nobody flies between them.
const isOnePlace = (world, a, b) => a.country === b.country && ((Boolean(a.city) && a.city === b.city) || distanceKm(a, b, world.astronomy) < world.demand.abroadInside.tooCloseKm);
// Whether the overseas routes of this airport's country were looked up. For the rest of the world they are assumed.
const wasRead = (world, a) => world.overseasFlownToday.readFor.includes(a.country);
// Overseas passengers a year at one airport, in thousands. Where only the total is known, an airport outside Australia is taken to have no flights at home if it is alone in its country.
function overseasTraffic(world, a) {
  const wide = byCode(world.airportTrafficWorld).get(a.iata), all = wide?.passengersAYear; if (wide?.internationalAYear !== undefined) return wide.internationalAYear / 1000;
  return all === undefined || (wide.domesticAYear === undefined && wasRead(world, a)) ? 0 : (all - (wide.domesticAYear ?? 0)) / 1000;
}
// The guess for a pair of airports, before asking whether anyone flies it.
function guessFor(world, a, b) {
  const rules = world.demand, km = distanceKm(a, b, world.astronomy), f = isAbroad(world, a, b) ? rules.overseas : rules, domestic = f === rules;
  const mining = [a, b].some((x) => byCode(world.airportTraffic).get(x.iata)?.mining);
  const times = domestic ? (hasRoad(rules, a, b) ? 1 / (1 + (rules.roadHalfKm / km) ** rules.roadPower) : 1) * (mining ? rules.miningTimes : 1) : [a, b].every((x) => f.asia.includes(x.country)) ? 1 : f.outsideAsiaTimes;
  if (!domestic && [a, b].some((x) => !wasRead(world, x))) { const e = f.elsewhere; return 1000 * e.scale * (overseasTraffic(world, a) * overseasTraffic(world, b)) ** e.airportPower * km ** e.distancePower; }
  return 1000 * f.scale * (traffic(world, a, domestic) * traffic(world, b, domestic)) ** f.airportPower * km ** f.distancePower * times;
}
// Routes inside the country that airlines fly without published figures. What each airport's own total leaves after its published routes is shared out between them.
const unlisted = new WeakMap();
function unlistedRoutes(world) {
  if (unlisted.has(world.demand)) return unlisted.get(world.demand);
  const found = new Map(), links = new Map(), left = new Map(), pairs = world.flownToday.pairs.map((pair) => ({ pair, guess: guessFor(world, ...pair.map((x) => airportOf(world, x))) }));
  for (const p of pairs) for (const iata of p.pair) { links.set(iata, [...(links.get(iata) ?? []), p]); left.set(iata, 1000 * traffic(world, airportOf(world, iata), true)); }
  for (const r of world.routes.routes) for (const iata of r.between) if (left.has(iata)) left.set(iata, Math.max(0, left.get(iata) - r.passengersAYear));
  // The smallest airports go first, because they have the fewest places their passengers could be flying.
  for (const iata of [...left.keys()].sort((a, b) => left.get(a) - left.get(b) || (a < b ? -1 : 1))) {
    const open = links.get(iata).filter((p) => !found.has(p)), all = add(open, (p) => p.guess), mine = left.get(iata);
    for (const p of open) { const other = p.pair.find((x) => x !== iata), people = Math.min((mine * p.guess) / all, left.get(other)); found.set(p, people); left.set(iata, left.get(iata) - people); left.set(other, left.get(other) - people); }
  }
  const people = new Map([...pairs.map((p) => [routeId(...p.pair), Math.max(found.get(p), p.guess * world.demand.notFlownTodayTimes)]), ...routesAbroad(world)]);
  unlisted.set(world.demand, people); return people;
}
// Routes inside every other country, where nobody lists which pairs are flown: the pairs the formula gives enough people, and the best one from every airport,
// because each of them has a scheduled flight to somewhere. The formula's people are then moved up and down until each airport's routes come to its own total.
function routesAbroad(world) {
  const { abroadInside: rules, assumedFlownAbove } = world.demand, countries = new Map(), total = new Map(), pairs = [];
  for (const a of world.airports) if (a.country !== world.airportTraffic.country) { countries.set(a.country, [...(countries.get(a.country) ?? []), a]); total.set(a.iata, 1000 * traffic(world, a, true)); }
  for (const list of countries.values()) {
    const best = new Map(), all = list.flatMap((a, i) => list.slice(i + 1).filter((b) => !isOnePlace(world, a, b)).map((b) => ({ ends: [a.iata, b.iata], people: guessFor(world, a, b) })));
    for (const p of all) for (const iata of p.ends) if (!(best.get(iata)?.people >= p.people)) best.set(iata, p);
    pairs.push(...all.filter((p) => p.people > assumedFlownAbove || p.ends.some((x) => best.get(x) === p)));
  }
  const off = () => { const sums = new Map(); for (const p of pairs) for (const x of p.ends) sums.set(x, (sums.get(x) ?? 0) + p.people); return (x) => total.get(x) / sums.get(x); };
  for (let round = 0; round < rules.rounds; round++) { const by = off(); for (const p of pairs) p.people *= Math.sqrt(by(p.ends[0]) * by(p.ends[1])); }
  const by = off(); return pairs.map((p) => [routeId(...p.ends), p.people * Math.min(1, ...p.ends.map(by))]);
}

// The usual size of the airlines' aircraft on a route inside another country.
function seatsAbroad({ demand: { abroadInside: rules, unlisted: { seatsAFlight } } }, a, b, km, people) {
  const usual = people > rules.busyAbovePeople ? rules.busySeats : seatsAFlight.find((x) => km <= x.upToKm).seats, jets = [a, b].every((x) => x.runways.some((r) => r.lengthM >= rules.jetRunwayM));
  return jets ? usual : Math.min(usual, rules.shortRunwaySeats);
}

// Passengers a year, both ways together. flown says whether other airlines fly it today; a guess for a pair nobody flies is already cut down for that.
export function yearlyPassengers(world, a, b) {
  const rules = world.demand, official = pairOf(world.routes, world.routes.routes, a, b) ?? pairOf(world.routesOverseas, world.routesOverseas.routes, a, b);
  if (official) return { people: official.passengersAYear, source: 'official', flown: true, flights: official.flightsAYear, seats: official.seatsAYear };
  const domestic = !isAbroad(world, a, b), quiet = domestic ? unlistedRoutes(world).get(routeId(a.iata, b.iata)) : 0, away = domestic && [a, b].every((x) => x.country !== world.airportTraffic.country), km = distanceKm(a, b, world.astronomy);
  if (quiet) return { people: quiet, source: 'estimate', flown: true, aircraftSeats: away ? seatsAbroad(world, a, b, km, quiet) : rules.unlisted.seatsAFlight.find((x) => km <= x.upToKm).seats };
  // Two airports for the same city.
  if (away && isOnePlace(world, a, b)) return { people: 0, source: 'estimate', flown: false };
  // What is left inside a country is flights to its islands that have a country code of their own. They go by the formula alone.
  const people = guessFor(world, a, b), flown = domestic ? a.country !== b.country && people > rules.assumedFlownAbove : Boolean(pairOf(world.overseasFlownToday, world.overseasFlownToday.pairs, a, b)) || ([a, b].some((x) => !wasRead(world, x)) && people > world.overseasFlownToday.assumedAbove);
  return { people: people * (flown ? 1 : rules.notFlownTodayTimes), source: domestic ? 'estimate' : 'overseas', flown };
}

// The other airlines' flights in a week, both ways. They fly there and back, so this is always even and is what sim/airlines.js shares out. Every page shows this one.
// Where the airlines run themselves it is what they really fly (rivalsFly), because rivalFlightsAWeek is then how strongly they draw people.
export const rivalFlights = (market) => market.rivalsFly ?? 2 * Math.round(market.rivalFlightsAWeek / 2);
// Whether the passengers on a route are our guess. Published figures aren't, and nor is what the game itself counts.
export const isGuess = (market) => !['official', 'living'].includes(market.source);
// Everything about the route that doesn't depend on the player: people, other airlines and the usual fare each way.
export function marketFor(world, a, b) {
  const { people, source, flown, flights, seats, aircraftSeats } = yearlyPassengers(world, a, b), rules = world.demand, km = distanceKm(a, b, world.astronomy), abroad = isAbroad(world, a, b);
  const { loadFactor, seatsAFlight } = world.rightsEstimates, typical = aircraftSeats ?? seatsAFlight, rivalFlights = flown ? flights ?? people / loadFactor / typical : 0, size = seats ? seats / flights : typical;
  const weeks = rules.daysAYear / WEEK.length, fares = world.fares, rivalsAWeek = rivalFlights / weeks;
  const usual = (fares.base + fares.perKm * km) * (rivalsAWeek > fares.busyAboveRivalFlightsAWeek ? fares.busyRouteTimes : 1);
  return { km, abroad, source, flown, peopleAWeek: people / weeks, rivalFlightsAWeek: rivalsAWeek, seatsFilled: seats ? people / seats : null, flightsKnown: Boolean(flights),
    rivalHours: km / rules.rivals.speeds.find((s) => size <= s.upToSeats).cruiseKmh + world.flying.groundAndClimbHours,
    fare: (from, leavesAt) => Math.round(usual + (abroad && fares.internationalAddsCharges ? headCharges(world, from, true, leavesAt) : 0)) };
}

// What airports and governments charge for each passenger on one flight, before GST.
export function headCharges(world, from, abroad, leavesAt) {
  const p = world.charges.passengers;
  if (!abroad) return 2 * p.domesticEachEnd + p.securityWhenLeaving;
  // A charge that changes on a date is looked up by the day the flight leaves, and only once it is law.
  const leaving = world.charges.departureCharge.filter((c) => c.confirmed && c.leaving === nation(world, from) && (!c.from || Date.parse(c.from) <= leavesAt)).at(-1);
  return 2 * p.internationalEachEnd + p.securityWhenLeaving + p.internationalScreeningWhenLeaving + (leaving?.perPassenger ?? 0);
}

// How many people board on average once luck is counted, when luck can move the number up or down by a share but nobody can have a full seat.
export function likelySold(world, seats, want) {
  const by = world.demand.flightVariationPercent / 100, low = want * (1 - by), high = want * (1 + by);
  return high <= seats ? want : low >= seats ? seats : ((seats ** 2 - low ** 2) / 2 + seats * (high - seats)) / (high - low);
}

export const leavingAppeal = ({ appeal }, minutes) => appeal.departures.find((p) => isWithin(minutes, p))?.times ?? appeal.otherTimes;
export const landingAppeal = ({ appeal }, minutes) => appeal.arrivals.find((p) => isWithin(minutes, p))?.times ?? appeal.otherTimes;

// One day, one direction: shares the people out between the player's flights and the other airlines.
// mine: { leaves, lands, fare, pay, seats, hours } with local times in minutes. pay is how much more than usual its service is worth to people, so the fare feels that much lower. times is how many times likelier they are to choose it for other reasons. directHours is only for a trip with a change: how long a nonstop flight would take. cabins is its cabins from the front, { id, seats, share, feels }, for an aircraft with more than one. Gives back how many want each flight, never more than its seats, and by is the same for each cabin.
export function shareOut(world, market, usualFare, day, mine) {
  const { appeal, demand } = world, people = (market.peopleAWeek / 2 / WEEK.length) * demand.weekdayTimes[day], them = (market.rivalFlightsAWeek / 2 / WEEK.length) * demand.rivals.usualTimes;
  // A slower trip is worth less, beside the other airlines or, when nobody else flies, beside a nonstop flight for a trip with a change (directHours).
  const slow = (f) => { const quick = them ? market.rivalHours : f.directHours; return quick ? Math.min(1, quick / f.hours) ** appeal.travelTimePower : 1; };
  const feels = (f) => Math.max(f.fare - (f.pay ?? 0), f.fare * demand.leastFeltShare), weights = mine.map((f) => (f.times ?? 1) * appeal.baselineTimes * leavingAppeal(world, f.leaves) * landingAppeal(world, f.lands) * (usualFare / feels(f)) ** appeal.farePower * slow(f));
  const us = add(weights, (w) => w); if (!us) return { want: [], by: [], asked: [], all: people, us, them };
  // Fares also change how many people travel at all, as far as this airline carries them. Where only trips with a change exist, some people stay at home.
  const mood = add(mine.map((f, i) => weights[i] * (usualFare / feels(f)) ** demand.totalDemandFarePower), (x) => x) / us, all = people * (them ? 1 : Math.max(...mine.map(slow))) * (1 + (us / (us + them)) * (mood - 1));
  // Where it is known how many seats the others have, some of the people who find them full come to this airline instead.
  const full = market.rivalSeatsAWeek === undefined ? 0 : Math.max(0, (all * them) / (us + them) - market.rivalSeatsAWeek / 2 / WEEK.length) * world.living.people.triesOthers;
  const asked = weights.map((w) => (all * w) / (us + them) + (full * w) / us), kinds = world.cabin.classes.map((c) => c.id), rows = mine.map((f) => f.cabins ?? [{ id: kinds.at(-1), seats: f.seats, share: 1 }]), down = mine.map(() => 0), by = mine.map(() => ({}));
  // The share of its seats a cabin can fill at its fare. Without it any fare would fill an aircraft on a route with many times more people than seats.
  const top = (fare) => Math.min(1, ((demand.tooDear.from * usualFare) / fare) ** demand.tooDear.power);
  // One cabin at a time, from the front. Some people who can't get a seat in it take the next one back. The others try the airline's other flights that day, then other airlines.
  for (const kind of kinds) {
    const cabin = rows.map((r) => r.find((c) => c.id === kind)), want = cabin.map((c, i) => (c ? asked[i] * c.share + down[i] : 0)), seats = cabin.map((c, i) => (c ? c.seats * top(c.feels ?? feels(mine[i])) : 0)); let over = 0;
    want.forEach((w, i) => { if (!cabin[i]) return; const left = Math.max(0, w - seats[i]), stay = cabin[i] === rows[i].at(-1) ? 0 : left * world.cabinFares.stepsDownShare; down[i] = stay; over += left - stay; want[i] = Math.min(w, seats[i]); });
    for (let round = 0; round < mine.length && over; round++) {
      const open = want.map((w, i) => w < seats[i]), room = add(weights.filter((_, i) => open[i]), (w) => w), share = over; if (!room) break; over = 0;
      want.forEach((w, i) => { if (!open[i]) return; const next = w + (share * weights[i]) / (room + them); want[i] = Math.min(next, seats[i]); over += next - want[i]; });
    }
    want.forEach((w, i) => { if (cabin[i]) by[i][kind] = w; });
  }
  // asked is how many would have come if there had been a seat for everyone. A flight that is too dear to fill never has people waiting for a seat.
  const want = by.map((x) => add(Object.values(x), (w) => w));
  return { want, by, asked: asked.map((n, i) => (top(rows[i].at(-1).feels ?? feels(mine[i])) < 1 ? Math.min(n, want[i]) : n)), all, us, them };
}

// Pairs of airports in two countries that are taken to be flown today, because the routes of one of them were never looked up. Every two such airports are looked at, so it is done once.
const assumed = new WeakMap();
export function assumedFlown(world) {
  if (assumed.has(world.demand)) return assumed.get(world.demand); const pairs = [], busy = world.airports.filter((a) => overseasTraffic(world, a));
  busy.forEach((a, i) => { for (const b of busy.slice(i + 1)) if (isAbroad(world, a, b) && !(wasRead(world, a) && wasRead(world, b)) && guessFor(world, a, b) > world.overseasFlownToday.assumedAbove) pairs.push([a.iata, b.iata]); });
  assumed.set(world.demand, pairs); return pairs;
}
