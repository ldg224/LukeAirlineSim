// The airline's image, how well each place knows it, and the adverts that make it better known.
import { curve } from './cabin.js';
import { WEEK } from './clock.js';
import { airportOf, airportPeople } from './demand.js';
import { distanceKm } from './geo.js';
import { ratingOf, ratedCabins } from './ratings.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), tidy = (x) => Math.round(x * 100) / 100, kept = new WeakMap();
const once = (world, key, make) => { if (!kept.has(world.marketing)) kept.set(world.marketing, new Map()); const all = kept.get(world.marketing); if (!all.has(key)) all.set(key, make()); return all.get(key); };

// How many people live near an airport. known is false for a guess from how many passengers use it.
export const livingNear = (world, iata) => once(world, iata, () => {
  const rules = world.marketing, listed = rules.places.find((p) => p.iata === iata); if (listed) return { people: listed.people, known: true };
  const a = airportOf(world, iata), country = world.countries.countries.find((c) => c.code === a.country), per = rules.peoplePerPassenger.find((x) => (country?.incomeUsd ?? 0) >= x.incomeUsdFrom), guess = airportPeople(world, a).people * (a.country === world.airportTraffic.country ? per.home : per.times);
  return { people: Math.round(Math.min(guess, (country?.people ?? guess) * rules.mostOfCountry)), known: false };
});
// The airports an advert reaches: { iata, km, people }, with the most people first. Airports in one city share its people, so only the first of them counts any.
export function reachOf(world, { at, km, country }) {
  return once(world, [at, km, country].join(), () => {
    const rules = world.marketing, middle = at && airportOf(world, at), list = world.airports.map((a) => ({ a, km: middle ? distanceKm(middle, a, world.astronomy) : 0 })).filter((x) => (middle ? x.a.iata === at || x.km <= km : x.a.country === country)).map((x) => ({ iata: x.a.iata, km: x.km, ...livingNear(world, x.a.iata) }));
    list.sort((x, y) => y.known - x.known || y.people - x.people || (x.iata < y.iata ? -1 : 1)); const cities = [];
    for (const x of list) { const same = !x.known && cities.some((c) => distanceKm(airportOf(world, c), airportOf(world, x.iata), world.astronomy) < rules.sameCityKm); if (same) x.people = 0; else cities.push(x.iata); }
    // The country's own total is the limit.
    const all = add(list, (x) => x.people), most = country ? world.countries.countries.find((c) => c.code === country)?.people ?? all : all, times = Math.min(1, most / (all || 1));
    return list.map((x) => ({ ...x, people: Math.round(x.people * times) })).sort((x, y) => y.people - x.people || x.km - y.km);
  });
}
// What an advert would cost and do: { places, people, suggested, estimated }.
export function planAdvert(world, target) {
  const { adverts } = world.marketing, places = reachOf(world, target), people = add(places, (p) => p.people), round = (x) => Math.max(adverts.least, Math.round(x / adverts.roundTo) * adverts.roundTo), usual = adverts.everyCampaign + (people / 1000) * adverts.perThousandPeople;
  return { places, people, suggested: round(usual), estimated: places.some((p) => p.people && !p.known), budgets: adverts.budgetTimes.map((times) => round(usual * times)).filter((x, i, all) => all.indexOf(x) === i) };
}

export const newMarketing = (world, save) => ({ image: {}, history: [], known: Object.fromEntries([save.airline.home, ...save.routes.flatMap((r) => r.ends)].map((iata) => [iata, { points: world.marketing.usual, idle: 0 }])), campaigns: [], nextId: 1 });
export const imageOf = (world, save, kind) => save.marketing?.image?.[kind] ?? world.marketing.usual;
export const knownAt = (world, save, iata) => save.marketing?.known[iata]?.points ?? world.marketing.newPlace;
export const wordFor = (world, points) => world.marketing.words.findLast(([from]) => points >= from);
// The airline's image across the cabins people really flew in.
export function wholeImage(world, save) {
  const cabins = ratedCabins(world, save).map((c) => ({ people: ratingOf(world, save, { cabin: c.id }).people, points: imageOf(world, save, c.id) })), all = add(cabins, (c) => c.people);
  return all ? add(cabins, (c) => c.points * c.people) / all : world.marketing.usual;
}
export const timesFor = (world, image, known) => curve(world.marketing.brand, (image + known) / 2);
// How many times likelier people are to choose a flight because of who flies it.
export function brandTimes(world, save, from, to, craft) {
  const image = craft ? add(craft.cabins, (c) => c.seats * imageOf(world, save, c.class)) / craft.seats : wholeImage(world, save); return timesFor(world, image, (knownAt(world, save, from) + knownAt(world, save, to)) / 2);
}

export const gainFrom = (world, points, times) => ((world.marketing.adverts.gainAWeek * curve(world.marketing.adverts.gainFor, times)) * (world.marketing.most - points)) / world.marketing.most;
// How well known a place would be after some weeks of adverts, leaving out what flying does.
export function knownAfter(world, points, times, weeks) { let now = points; for (let n = 0; n < weeks; n++) now += gainFrom(world, now, times); return now; }
export function advertise(world, mine, c) {
  const { places, people, suggested } = planAdvert(world, c), times = people ? c.weekly / suggested : 0;
  for (const { iata } of places) { const was = mine.known[iata]; mine.known[iata] = { points: tidy((was?.points ?? 0) + gainFrom(world, was?.points ?? 0, times)), idle: 0 }; }
}
// How many times a week the airline's aircraft leave each airport.
export const flightsFrom = (save) => { const all = new Map(); for (const t of save.timetables) for (const x of t.legs) if (x.from) all.set(x.from, (all.get(x.from) ?? 0) + x.days.length); return all; };
// The end of a week: image follows the ratings, places with flights get to know the airline, and the others forget it.
export function endWeek(world, save, day) {
  const rules = world.marketing, mine = save.marketing, flights = flightsFrom(save), move = (from, to, share) => tidy(from + (to - from) * share);
  for (const c of ratedCabins(world, save)) mine.image[c.id] = move(imageOf(world, save, c.id), curve(rules.imageFrom, ratingOf(world, save, { cabin: c.id }).whole), rules.imageShareAWeek);
  for (const iata of flights.keys()) mine.known[iata] ??= { points: rules.newPlace, idle: 0 };
  const shown = new Set(mine.campaigns.flatMap((c) => reachOf(world, c).map((p) => p.iata)));
  for (const [iata, x] of Object.entries(mine.known)) {
    const n = flights.get(iata);
    if (n) { const top = curve(rules.flyingEarns, n); x.idle = 0; if (x.points < top || !shown.has(iata)) x.points = move(x.points, top, x.points < top ? rules.flyingShareAWeek : rules.restShareAWeek); }
    else if (!shown.has(iata)) { x.idle += 1; if (x.idle > rules.fading.afterWeeks) x.points = move(x.points, 0, rules.fading.shareAWeek); if (x.points < 1) delete mine.known[iata]; }
  }
  if (ratedCabins(world, save).length) mine.history = [...mine.history, { day, whole: tidy(wholeImage(world, save)), cabins: { ...mine.image } }].slice(-rules.weeksOfHistory);
}
// Weeks already paid for, and still to pay.
export const weeksGone = (c, day) => Math.floor((day - c.from) / WEEK.length);
export const stillToPay = (c, day) => Math.max(0, c.weeks - weeksGone(c, day) - 1) * c.weekly;
