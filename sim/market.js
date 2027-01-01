// The Used Market after The Great Reset. Every airline, the player's and the others, looks at the same short list and plays by the same rules. The figures are in data/market.json, and the first aircraft in data/reset.json.
// save.market is { list, next, offers, results, first, slot, lines, makers, short }. list is the aircraft for sale, offers the player's ({ listing, kind, amount, design }), results what the last rounds came to, first how many each airline took in the first week, slot how many places the makers have given away, makers the other airlines' orders, and short how many fewer will come back because some were brought early.
// An aircraft on the list is { id, at, day, weekly, value, by, because, held, free } and everything an aircraft keeps when it changes hands: { registration, type, built, hours, cycles, checkedAt, engines: { make, built, hours, first }, came, cabin, livery, design, past }.
//   weekly, value  the listed rent and price. They stay as they were on the day it went up for sale
//   by             'you' and aircraft, its id in the fleet, when the player is selling it
//   because        { id, facts }: why it is here, in the words of data/market.json
//   held           { airline, until } while only that airline may take it
//   free           true once a round has passed without an offer, so that anyone may take it as listed
//   came, cabin    the cabin it was made with (data/cabin.json), and the last one it had if somebody designed another
//   livery         whose colours it wears: an airline, 'you' with design, the number of the player's livery, or null for plain white. past is [{ airline, until }], oldest first
import { ageOf, conditionOf, enginesAdd, marketOf, pricesNow, rentOf, rentOver, valueOf, yearMs, parkingFor } from './aircraft-market.js';
import { chance } from './chance.js';
import { DAY, HOUR, momentOf, WEEK, weekday } from './clock.js';
import { airportOf } from './demand.js';
import { find } from './cabin.js';
import { goodFirst } from './first-aircraft.js';
import { airlineOf } from './airlines.js';
import { inShared } from './living-skies.js';
import { airlinesNow, giveTo, offersFrom, planesOf } from './living.js';

export const YOU = 'you';
const typeOfId = (world, id) => find(world.aircraftTypes.types, id);
const between = ([from, to], share) => from + (to - from) * share, hundreds = (n) => Math.round(n / 100) * 100;
const zoneOf = (world, save) => save.zone ?? airportOf(world, save.airline.home).zone, luck = (world, save, what) => chance(`${save.seed}:market:${what}`, world.chance);
export const startOfDay = (world, save, day) => momentOf(day, 0, zoneOf(world, save));
export const listed = (world, save) => save.market.list;
export const listingOf = (save, id) => save.market.list.find((x) => x.id === id) ?? null;
export const isFirstWeek = (world, save, day) => day < save.living.began + world.market.firstWeek.days;

// --- What an aircraft costs ---
// What a new one of a type rents for when nobody is fighting over it. Old aircraft are listed for so little that an offer beside their own rent says nothing about the next one.
const asNew = (world, type) => rentOf(world, type, marketOf(world, type).newPrice, 0);
// How dear aircraft are now: the middle of the last winning offers, each beside a new one of its type. 0 when nothing has been won yet.
function goingRate(world, save) {
  const last = save.market.results.slice(0, world.market.rent.levelFrom).map((r) => (r.level * r.listed) / asNew(world, r.type)).sort((a, b) => a - b), middle = last.length >> 1;
  return !last.length ? 0 : last.length % 2 ? last[middle] : (last[middle - 1] + last[middle]) / 2;
}
// The same for new aircraft, whose makers never ask less than their usual price.
export const levelOf = (world, save) => Math.max(world.market.rent.leastLevel, goingRate(world, save));
// What an aircraft goes for now in a week's rent, going by the last winners. Never less than what it would be listed for.
export const goesFor = (world, save, x) => Math.max(x.weekly, hundreds(asNew(world, x.type) * goingRate(world, save)));
const conditionAt = (world, x, at) => conditionOf(world, typeOfId(world, x.type).body, ageOf(world, x.built, at), ageOf(world, x.checkedAt, at));
// A week's rent for an aircraft nobody is fighting over, and what it would sell for. Younger engines come with an aircraft you buy. On a lease they belong to its owner.
export function pricesOf(world, x, at) {
  const years = ageOf(world, x.built, at), most = marketOf(world, x.type).newPrice * (1 - world.market.worth.lessAYear) ** years, plain = Math.min(valueOf(world, x.type, years, conditionAt(world, x, at)), hundreds(most));
  return { weekly: rentOf(world, x.type, plain, years), value: plain + enginesAdd(world, x.type, years, ageOf(world, x.engines.built, at)) };
}
// What a rent becomes after its year. It never goes up.
export const rentAgain = (world, save, x, weekly, at) => Math.min(weekly, goesFor(world, save, { type: x.type, weekly: pricesOf(world, x, at).weekly }));
// A higher rent lasts a year, so a price that much higher counts for the same: the extra on the price is a year of the extra on the rent.
const extraYear = (world, weekly) => rentOver(world, weekly, world.market.rent.years);
export const priceLike = (world, x, weekly) => x.value + extraYear(world, weekly - x.weekly);
export const levelOfOffer = (world, x, { kind, amount }) => (kind === 'buy' ? 1 + (amount - x.value) / extraYear(world, x.weekly) : amount / x.weekly);
export const depositOf = (world, weekly) => weekly * world.market.rent.depositWeeks;
// New aircraft go up and down with the used ones: { weekly, price } for one the maker asks price for, at a level.
export function newAt(world, type, price, level) { const weekly = rentOf(world, type, price, 0); return { weekly: hundreds(weekly * level), price: price + hundreds(extraYear(world, weekly) * (level - 1)) }; }
export const newRent = (world, save, type) => newAt(world, type, marketOf(world, type).newPrice, levelOf(world, save)).weekly;

// --- The list ---
const lettersUsed = (world, save) => new Set([...save.fleet, ...(save.orders?.waiting ?? []), ...save.market.list, ...airlinesNow(world, save).flatMap((id) => planesOf(world, save, id)), ...Object.values(save.living?.guests ?? {}).flatMap((x) => x.planes)].map((a) => a.registration));
// A registration nobody has, from the country an airport is in.
export function freshLetters(world, save, iata, name) {
  const { alphabet, letters, prefixes } = world.registrations, used = lettersUsed(world, save), all = alphabet.length ** letters, from = Math.floor(luck(world, save, `${name}:letters`) * all);
  for (let n = 0; n < all; n++) { let left = (from + n) % all, text = ''; for (let i = 0; i < letters; i++) { text = alphabet[left % alphabet.length] + text; left = Math.floor(left / alphabet.length); } const made = prefixes[airportOf(world, iata).country] + text; if (!used.has(made)) return made; }
  return '';
}
const only = (list) => Object.fromEntries(Object.entries(list).filter(([, x]) => x !== undefined && x !== null && x !== false));
// What stays with an aircraft whoever has it.
export const recordOf = ({ registration, type, built, hours, cycles, checkedAt, engines, came, cabin, livery, design, past }) => ({ registration, type, built, hours, cycles, checkedAt, engines, came, livery: livery ?? null, past: past ?? [], ...only({ cabin, design }) });
export function add(world, save, aircraft, { at, day, because, held = null, ...more }) {
  const x = { id: String(save.market.next), ...recordOf(aircraft), at, day, ...pricesOf(world, aircraft, startOfDay(world, save, day)), because, held, ...more };
  save.market.next += 1; save.market.list = [...save.market.list, x]; return x;
}
export function takeOff(save, id) { save.market.list = save.market.list.filter((x) => x.id !== id); save.market.offers = save.market.offers.filter((o) => o.listing !== id); }

// An airline lets an aircraft go: retired, given back, or left when it closed. One past flying isn't offered to anybody.
export function putUp(world, save, { aircraft, airline, day, because, at = aircraft.base ?? aircraft.at }) {
  if (ageOf(world, aircraft.built, startOfDay(world, save, day)) >= world.orders.used.oldestYears) return null;
  return add(world, save, { ...aircraft, past: [...(aircraft.past ?? []), { airline, until: startOfDay(world, save, day) }] }, { at, day, because });
}

// The first aircraft, as they stood on the day of the reset.
export function firstList(world, save, day) {
  const now = startOfDay(world, save, day), ago = (years) => Math.round(now - years * yearMs(world));
  for (const x of world.reset.aircraft) add(world, save, { ...x, built: ago(x.years), checkedAt: ago(x.sinceCheck), engines: { make: x.engines.make, built: ago(x.engines.years), hours: Math.round((x.hours * x.engines.years) / x.years), first: x.engines.first }, came: x.cabin, cabin: null, livery: x.was, past: [{ airline: x.was, until: now }] }, { at: x.at, day, because: { id: 'reset', facts: { airline: x.was } } });
}

// --- Aircraft coming back from overseas ---
// None that one airline had made for itself.
const cabinsOf = (world, type) => world.cabin.starts.filter((s) => s.aircraft === type && !s.like);
function comesBack(world, save, { type, at, day, name, because, held = null }) {
  const facts = typeOfId(world, type), { back } = world.market, { used, heavyCheck } = world.orders, now = startOfDay(world, save, day), roll = (what) => luck(world, save, `${name}:${what}`), year = (y) => ageOf(world, Date.UTC(y, world.orders.builtMonth), now);
  const [least, most] = back.years, oldest = Math.min(most, year(facts.inService)), youngest = Math.max(least, facts.noLongerMade ? year(facts.noLongerMade) : 0), years = between([Math.min(youngest, oldest), Math.max(youngest, oldest)], roll('age')), hours = Math.round(years * used.hoursAYear[facts.body] * between(used.hoursTimes, roll('hours')));
  const changed = world.maintenance.engines.used, newer = years >= changed.changedFrom && roll('set') >= changed.firstShare ? years * between(changed.ages, roll('set-age')) : years, built = Math.round(now - years * yearMs(world)), { engines } = marketOf(world, type), cabins = cabinsOf(world, type);
  return add(world, save, {
    registration: freshLetters(world, save, at, name), type, built, hours, cycles: Math.round(hours / (used.hoursAFlight[facts.body] * between(used.flightTimes, roll('flights')))), checkedAt: Math.round(now - Math.min(years, heavyCheck[facts.body] * between(back.sinceCheck, roll('check'))) * yearMs(world)),
    engines: { make: engines[Math.floor(roll('engines') * engines.length)], built: Math.round(now - newer * yearMs(world)), hours: Math.round(hours * (newer / years)), first: newer === years }, came: cabins[Math.floor(roll('cabin') * cabins.length)].id,
  }, { at, day, because, held });
}
// What a list all over the world opens with: so many aircraft, shared out evenly between the parts of the world a new airline can start in.
export function firstWorldwide(world, save, day, count) {
  const { areas } = world.founding.homes;
  for (let n = 0; n < count; n++) {
    const name = `first:${n}`, area = areas[n % areas.length], { id: type, places } = pick(mixOf(world).map((x) => ({ ...x, places: parkingFor(world, x.facts, day).filter((a) => area.countries.includes(a.country)) })).filter((x) => x.places.length), luck(world, save, `${name}:type`));
    comesBack(world, save, { type, at: places[Math.floor(luck(world, save, `${name}:at`) * places.length)].iata, day, name, because: { id: 'stayed' } });
  }
}
// A second lot for that list, type by type: mix is how many of each. Shared out between the parts of the world in the same way, and listed over the days before, so they don't all leave at once.
export function bringIn(world, save, day, mix, spread) {
  const { areas } = world.founding.homes, kinds = new Map(mixOf(world).map((x) => [x.id, x.facts])); let n = 0;
  for (const [type, count] of Object.entries(mix)) for (let i = 0; i < count; i++, n++) {
    const name = `more:${type}:${i}`, since = day - (n % spread), there = areas.map((area) => parkingFor(world, kinds.get(type), since).filter((a) => area.countries.includes(a.country))).filter((x) => x.length), places = there[n % there.length];
    comesBack(world, save, { type, at: places[Math.floor(luck(world, save, `${name}:at`) * places.length)].iata, day: since, name, because: { id: 'back' } });
  }
}
// The types that can come back, each as likely as it is common. Only ones flying today, with a cabin to come in.
const mixes = new WeakMap();
function mixOf(world) {
  if (!mixes.has(world)) mixes.set(world, world.aircraftMarket.types.flatMap(({ id, listings }) => { const facts = typeOfId(world, id); return !listings || !facts.inService || facts.left || !cabinsOf(world, id).length ? [] : [{ id, facts, share: listings * world.market.back.bodies[facts.body] }]; }));
  return mixes.get(world);
}
const pick = (list, roll) => { let left = roll * list.reduce((n, x) => n + x.share, 0); return list.find((x) => (left -= x.share) < 0) ?? list.at(-1); };
// How many of so many a week fall on one day. Over a week it is always the full number.
function countOn(world, save, aWeek, day, what) {
  const since = day - save.living.began, week = Math.floor(since / WEEK.length), into = since % WEEK.length, start = luck(world, save, `${what}:${week}`), upTo = (d) => Math.floor((aWeek * d) / WEEK.length + start); return upTo(into + 1) - upTo(into);
}
export function comeBack(world, save, day) {
  const { aWeek, stopAt } = world.market.back, mine = save.market; if (isFirstWeek(world, save, day)) return;
  for (let n = countOn(world, save, aWeek, day, 'back'); n > 0; n--) {
    if (mine.short) { mine.short -= 1; continue; } if (mine.list.filter((x) => x.by !== YOU).length >= stopAt) return;
    const name = `back:${mine.next}`, { id: type, facts } = pick(mixOf(world), luck(world, save, `${name}:type`)), places = parkingFor(world, facts, day);
    comesBack(world, save, { type, at: places[Math.floor(luck(world, save, `${name}:at`) * places.length)].iata, day, name, because: { id: 'back' } });
  }
}

// --- A new airline's first aircraft ---
// The promise to every new airline, the player's too: aircraft that suit its home are held for it. Those for sale come first, except any the player has made an offer for, and the rest are brought back from overseas to its home.
export function bringBack(world, save, { airline, home, day }) {
  const { count, days } = world.market.held, held = { airline, until: day + days }, at = startOfDay(world, save, day), made = [], as = airline === YOU ? save : { ...save, airline: { ...save.airline, home }, cash: world.economy.startingCash, fleet: [], timetables: [], queued: [], drafts: [], routes: [], flights: [] };
  const suits = (list, most) => { const known = new Map(list.map((x) => [x.id, x])); return goodFirst(world, as, Math.max(at, save.foundedAt), list.map((x) => pricesNow(world, x, at)), most).map((y) => known.get(y.x.id)); };
  // Everybody sees the shared list, so nothing on it is held for one airline: all of its aircraft are brought.
  if (!inShared(save)) for (const x of suits(save.market.list.filter((y) => !y.held && !y.by && !save.market.offers.some((o) => o.listing === y.id)), count)) { x.held = held; made.push(x); }
  // One of each other type is thought of, and only the ones that suit are really brought. Where fewer types suit, more of the same come.
  for (let turn = 0; turn < count && made.length < count; turn++) {
    const types = new Set(turn ? [] : made.map((x) => x.type)), thought = { ...save, market: { ...save.market, list: [] } };
    for (const { id } of mixOf(world)) if (!types.has(id)) comesBack(world, thought, { type: id, at: home, day, name: `held:${airline}:${turn}:${id}`, because: { id: 'back' } });
    for (const x of suits(thought.market.list, count - made.length)) { const own = { ...x, id: String(save.market.next), held, registration: freshLetters(world, save, home, `held:${airline}:${turn}:${x.type}`) }; save.market.next += 1; save.market.list = [...save.market.list, own]; save.market.short += 1; made.push(own); }
  }
  return made;
}

// --- Who may take what ---
export const closesOn = (world, day) => world.market.rounds.closes.includes(weekday(day));
// The first day a round may take an aircraft in: everyone has had time to see it, and nobody can offer in the first week.
const openFor = (world, save, x) => Math.max(x.day, save.living.began + world.market.firstWeek.days) + world.market.rounds.noticeDays;
// The day on which offers for an aircraft close next, as it begins.
export function closeOf(world, save, x, today) {
  let day = Math.max(today + 1, openFor(world, save, x), x.held?.until ?? 0); while (!closesOn(world, day)) day += 1; return day;
}
const inRound = (world, save, x, day) => day >= openFor(world, save, x) && !x.held;
// After getting a used aircraft, an airline waits before it can have another. The day it can again. What it takes in the first week, or what was held for it, doesn't count.
export const waitsUntil = (world, save, airline) => (save.market.had?.[airline] ?? -Infinity) + world.market.rounds.restDays;
// Can an airline have it now, as listed? 'yours', 'held', 'waits' (it had one too lately: an offer is fine again once it closes after the wait), 'offers' (it goes to the best offer, as every aircraft does for an airline that has had its one for the first week) or null when it can.
// Real players share one list (inShared, sim/shared-market.js) without offers: whoever takes an aircraft first has it, as listed.
export function cantTake(world, save, x, airline, day) {
  if (x.by && x.by === airline) return 'yours'; if (x.held && x.held.airline !== airline) return 'held'; if (inShared(save)) return null; const { firstWeek } = world.market;
  if (isFirstWeek(world, save, day)) return (save.market.first[airline] ?? 0) >= firstWeek.most ? 'offers' : null; if (x.held) return null; return (x.free ? day : closeOf(world, save, x, day)) < waitsUntil(world, save, airline) ? 'waits' : x.free ? null : 'offers';
}
// Every way an airline gets an aircraft ends here. It leaves the list, and in the first week it counts.
export function handOver(world, save, x, airline, day) {
  takeOff(save, x.id); if (isFirstWeek(world, save, day)) save.market.first = { ...save.market.first, [airline]: (save.market.first[airline] ?? 0) + 1 };
  else if (!x.held) save.market.had = { ...save.market.had, [airline]: day };
  // What was held is for everyone now, except among real players, where nobody else ever saw it.
  if (inShared(save)) { if (!x.held && !x.by) save.market.took = [...(save.market.took ?? []), x.id]; save.market.list = save.market.list.filter((y) => y.held?.airline !== airline); return; }
  for (const y of save.market.list) if (y.held?.airline === airline) y.held = null;
}
// For the airlines that run themselves: takes one as listed. The player's way is takeNow in sim/systems/market.js.
export function takeListed(world, save, { id, airline, day }) {
  const x = listingOf(save, id), no = x ? cantTake(world, save, x, airline, day) : 'gone'; if (no) return { problem: no };
  handOver(world, save, x, airline, day); giveTo(world, save, airline, { ...recordOf(x), weekly: x.weekly, at: x.at }, day); return { aircraft: x };
}

// --- In words ---
// The name of any airline an aircraft has been with: one flying now, one that closed in the reset, or the player's.
export const nameOf = (world, save, id) => (id === YOU ? save.airline.name : (airlineOf(world, id) ?? world.oldAirlines.airlines.find((a) => a.id === id))?.name ?? '');
// Why it is for sale. The airline is the last one it flew for, unless the reason names another.
export function reasonOf(world, save, x) {
  const { id, facts = {} } = x.because, { reasons } = world.market, type = facts.type && find(world.aircraftTypes.types, facts.type);
  return reasons[type && reasons[`${id}-type`] ? `${id}-type` : id].replace('{airline}', () => nameOf(world, save, facts.airline ?? x.past.at(-1)?.airline)).replace('{type}', () => type?.name ?? '');
}

// --- A round of offers ---
// ask is where the others' offers come from. Works out who gets what: the highest offers beside what a new one of the type rents for go first, and an airline wins only so many a round. can says if the player could pay. Gives [{ listing, winner, offers }], where winner is { airline, kind, amount, level } or null.
export function settle(world, save, day, can = () => true, ask = offersFrom) {
  const { wins } = world.market.rounds, won = new Map(), waits = (airline) => day < waitsUntil(world, save, airline), all = save.market.list.filter((x) => inRound(world, save, x, day)).map((x) => {
    const yours = save.market.offers.find((o) => o.listing === x.id), others = ask(world, save, x, day).filter((o) => o.weekly >= x.weekly && !waits(o.airline)).map((o) => ({ airline: o.airline, kind: 'lease', amount: o.weekly }));
    return { listing: x, winner: null, offers: [...others, ...(yours && x.by !== YOU && !waits(YOU) ? [{ airline: YOU, kind: yours.kind, amount: yours.amount, design: yours.design }] : [])].map((o) => ({ ...o, level: levelOfOffer(world, x, o), beside: (levelOfOffer(world, x, o) * x.weekly) / asNew(world, x.type), draw: luck(world, save, `${x.id}:${day}:${o.airline}`) })) };
  });
  for (const { of, offer } of all.flatMap((of) => of.offers.map((offer) => ({ of, offer }))).sort((a, b) => b.offer.beside - a.offer.beside || b.offer.draw - a.offer.draw || a.of.listing.id - b.of.listing.id)) {
    if (of.winner || (won.get(offer.airline) ?? 0) >= Math.min(wins, roomFor(save, offer.airline))) continue; if (offer.airline === YOU && !can(of.listing, offer)) { of.short = true; continue; }
    of.winner = offer; won.set(offer.airline, (won.get(offer.airline) ?? 0) + 1);
  }
  return all;
}

// --- New aircraft ---
// Every airline has a line of its own with the maker of each type, by the same figures as the player (world.orders): a few are ready at once, then one comes every so many hours. The other airlines only count whole days, so theirs is in days.
export const hoursApart = ({ orders, aircraftTypes }, type) => orders.thenEveryHours[type] ?? orders.thenEveryHours[aircraftTypes.types.find((t) => t.id === type).body];
export const gapOf = (world, type) => (hoursApart(world, type) * HOUR) / DAY;
function nextFrom(world, save, airline, type, day) { const gap = gapOf(world, type), line = Math.max(day, save.market.lines?.[airline]?.[type] ?? 0); return { dueDay: Math.max(day, Math.ceil(line - (world.orders.readyAtOnce - 1) * gap)), line: line + gap }; }
// Days until the maker could hand over the next one of a type.
export const waitFor = (world, save, airline, type, day) => nextFrom(world, save, airline, type, day).dueDay - day;
export const onOrder = (save, airline) => (airline === YOU ? save.orders.waiting.length : save.market.makers.filter((m) => m.airline === airline).length);
// How many more aircraft an airline may have, counting what it has ordered. Only the computer airlines among real players have a limit (living.most, from sim/computers.js).
export const roomFor = (save, airline) => (save.living?.most?.[airline] === undefined ? Infinity : save.living.most[airline] - (save.living.airlines[airline]?.planes.length ?? 0) - onOrder(save, airline));
// For the airlines that run themselves. The player orders on the Order New page.
export function orderNew(world, save, { airline, type, day }) {
  const facts = typeOfId(world, type); if (facts.noLongerMade || facts.left) return { problem: 'type' };
  const { dueDay, line } = nextFrom(world, save, airline, type, day), { lines = {} } = save.market; save.market.lines = { ...lines, [airline]: { ...lines[airline], [type]: line } };
  save.market.makers = [...save.market.makers, { airline, type, dueDay, weekly: newRent(world, save, type) }]; return { dueDay };
}
export function brandNew(world, save, type, iata, day, name) {
  const at = startOfDay(world, save, day), { engines } = marketOf(world, type); return { registration: freshLetters(world, save, iata, name), type, built: at, hours: 0, cycles: 0, checkedAt: at, engines: { make: engines[0], built: at, hours: 0, first: true }, came: cabinsOf(world, type)[0].id, livery: null, past: [] };
}
