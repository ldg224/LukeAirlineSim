// Service profiles: what passengers get in each cabin, what it costs, what they buy, and how much more or less they will pay because of it.
import { feelOf } from './cabin-care.js';
import { curve } from './cabin.js';
import { airportOf, routeId } from './demand.js';
import { distanceKm } from './geo.js';
import { boardMinutes } from './ground.js';
import { hasLounge, loungeLift } from './lounges.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), byId = (list, id) => list.find((x) => x.id === id), clone = (x) => JSON.parse(JSON.stringify(x));
const kept = new WeakMap(), remember = (owner, key, make) => { if (!kept.has(owner)) kept.set(owner, new Map()); const known = kept.get(owner); if (!known.has(key)) known.set(key, make()); return known.get(key); };

// A route has one length for service, whichever aircraft flies it, so its profile never depends on the aircraft.
export const routeHours = (world, a, b) => distanceKm(airportOf(world, a), airportOf(world, b), world.astronomy) / world.service.usualKmh + world.flying.groundAndClimbHours;
// How many times the Economy fare a cabin usually costs on a route.
export const usualTimes = (world, kind, a, b) => curve(world.cabinFares.classes[kind].times, routeHours(world, a, b));
export const stepAt = (rules, hours) => rules.hours.findLastIndex((h) => h <= hours);
export const bandAt = (rules, hours) => rules.bands.findIndex((b) => !(hours >= b.untilHours));

// The share of a route's passengers who fly for work, from both airports.
export function workShare(world, a, b) {
  const { travellers: t, airportTraffic: traffic } = world, at = (iata) => t.airports.find((x) => x.iata === iata)?.percent ?? (traffic.airports.find((x) => x.iata === iata)?.mining ? t.mining : airportOf(world, iata).country === t.home ? t.defaultHome : t.defaultAbroad);
  return Math.sqrt(at(a) * at(b)) / 100;
}

// How much people care about service, and about their seat, by how many of them fly for work. In the front cabins everyone cares about the seat, because it is what they paid for.
const caring = ({ service: { travellers: t } }, work) => t.business.careTimes * work + t.holiday.careTimes * (1 - work);
export const seatCare = (world, kind, work) => { const { careTimes, posh } = world.service.cabins[kind]; return posh ? careTimes : careTimes * caring(world, work); };

// Each way of getting on and off one aircraft, beside each other: how many minutes it takes, and what the walk outside takes off what people in one cabin will pay.
export const boardingChoices = (world, craft, kind, work) => world.service.boarding.ways.map((way) => { const more = way.rear ? craft.rearDoors ?? 0 : 0; return { ...way, helps: more > 0, minutes: boardMinutes(world.turnaround, craft, craft.passengerDoors + more), walk: more ? way.walk * world.service.cabins[kind].careTimes * caring(world, work) : 0 }; });

// Making profiles. A level says how generous one cabin is, and a style has a level for each cabin.
export const emptyCabin = (rules) => ({ items: Object.fromEntries(rules.items.map((d) => [d.id, { on: false, sale: false, price: d.price ?? 0, q: rules.quality.middle, from: 0, ...(d.meal ? rules.meal.start : {}) }])),
  library: 0, stream: false, wifi: 'none', wifiPrice: rules.wifi.price, ...Object.fromEntries(rules.airport.map((x) => [x.id, false])), bags: 0 });
function dress(rules, level) { const cabin = emptyCabin(rules), { items, ...rest } = clone(rules.levels[level]); for (const [id, x] of Object.entries(items)) Object.assign(cabin.items[id], { on: true, ...x }); return { ...cabin, ...rest }; }
export function newProfile(world, id, name, styleId) {
  const { service: rules, cabin } = world, style = byId(rules.styles, styleId);
  return { id, name, bagFee: style?.bagFee ?? 0, seatFee: style?.seatFee ?? 0, cleaning: world.cabinCare.byStyle[styleId] ?? world.cabinCare.usual, boarding: style ? rules.boarding.byStyle[styleId] : rules.boarding.usual, cabins: Object.fromEntries(cabin.classes.map((c) => [c.id, style ? dress(rules, style.levels[c.id]) : emptyCabin(rules)])) };
}
// What an airline has until it chooses: one profile for every flight, much like the other airlines.
export const firstService = (world) => ({ nextId: 2, profiles: [newProfile(world, 1, world.service.name.first, world.service.usual)], bands: world.service.bands.map(() => 1), own: {} });
export const serviceOf = (world, save) => save?.service ?? remember(world.service, 'start', () => firstService(world));
const usualProfile = (world) => serviceOf(world).profiles[0];
export const profileOn = (world, save, a, b) => { const s = serviceOf(world, save); return byId(s.profiles, s.own[routeId(a, b)] ?? s.bands[bandAt(world.service, routeHours(world, a, b))]); };
// How passengers get on and off with a profile. One saved before there was a choice uses the usual way.
export const boardingOf = ({ service: { boarding } }, profile) => byId(boarding.ways, profile.boarding ?? boarding.usual);
// How many doors passengers use at once on one aircraft. Only some have a second one that stairs can go to.
export const doorsOn = (world, save, craft, a, b) => craft.passengerDoors + (boardingOf(world, profileOn(world, save, a, b)).rear ? craft.rearDoors ?? 0 : 0);
// How many times the usual cost of a ticket one seat takes to sell: least when neither a bag nor a meal comes with it, and most at the front.
export function sellingTimes({ service: { selling, cabins } }, profile, kind) { const { bags, items: { [selling.meal]: meal } } = profile.cabins[kind]; return cabins[kind].posh ? selling.front : bags || (meal.on && !meal.sale) ? selling.usual : selling.simple; }
const sellingEach = (world, times) => times * world.flightCosts.sellingPerPassenger * world.economy.costTimes.selling;
export const isServed = (rules, item, hours) => item.on && stepAt(rules, hours) >= item.from;

// One item for one passenger: what it is worth, what it costs, what is sold and how much has to be loaded. covered is the share of passengers there is food for.
function itemEffect(rules, d, s, { hours, care, posh, covered = 1 }) {
  const { quality, sale, meal } = rules, gst = 1 + rules.gstPercent / 100, base = curve(d.worth, hours) * care + (posh && d.posh ? curve(d.posh, hours) : 0); if (!isServed(rules, s, hours)) return { ideal: base, worth: 0, cost: 0, sold: 0, load: 0, meals: 0 };
  const style = d.meal ? meal.styles[s.style] : null, warm = d.meal ? (s.hot ? meal.hot : meal.cold) : null, order = d.meal && s.ahead ? meal.ahead : null, more = d.meal ? s.mains - 1 : 0;
  const good = (d.quality ? quality.worthTimes[s.q] : 1) * (d.meal ? style.worthTimes * warm.worthTimes * (1 + meal.plates[s.plate].worth + meal.forks[s.fork].worth + more * meal.mainWorth) * (order?.worthTimes ?? 1) : 1);
  const times = (d.quality ? quality.costTimes[s.q] : 1) * (d.meal ? style.costTimes * warm.costTimes * (1 + more * meal.mainCost) * (order?.costTimes ?? 1) : 1), sets = d.meal ? meal.plates[s.plate].cost + meal.forks[s.fork].cost : 0, load = (d.load ?? 0) * (style?.loadTimes ?? 1), here = d.meal ? covered : 1;
  if (!s.sale) return { ideal: base, worth: base * good * here, cost: (d.cost * times + sets) * here, sold: 0, load, meals: d.meal ? 1 : 0 };
  const takers = Math.max(0, d.takers * (sale.demandAtNothing - ((sale.demandAtNothing - 1) * s.price) / d.price));
  return { ideal: base, worth: base * good * sale.worthTimes * Math.min(1, d.price / s.price) * here, cost: takers * (d.unitCost * times + sets) * here, sold: (takers * s.price * here) / gst, load: load * takers * sale.spareTimes, meals: d.meal ? takers * sale.spareTimes : 0 };
}

// One cabin on one flight. at is { hours, work, screens, wifi, covered }: how long it is, the share flying for work, and what the aircraft has. better is the part of worth that comes from Wi-Fi faster than the ordinary kind.
export function cabinEffect(world, profile, kind, at) {
  const { service: rules } = world, set = profile.cabins[kind], mine = rules.cabins[kind], { hours, work } = at, gst = 1 + rules.gstPercent / 100, mix = (key) => rules.travellers.business[key] * work + rules.travellers.holiday[key] * (1 - work), care = mine.careTimes * caring(world, work), extra = { ...at, care, posh: mine.posh };
  const parts = Object.fromEntries(rules.items.map((d) => [d.id, itemEffect(rules, d, set.items[d.id], extra)])), list = rules.items.map((d) => ({ d, e: parts[d.id] })), sum = (test, key) => add(list.filter(test), (x) => x.e[key]), food = ({ d }) => d.part !== 'comfort', all = () => true;
  let ideal = sum(all, 'ideal'), worth = sum(all, 'worth'), sold = sum(all, 'sold'), foodCost = sum(food, 'cost'), other = sum((x) => !food(x), 'cost'), fees = 0, burden = 0, spared = 0;
  const also = (name, most, value, cost, income = 0) => { ideal += most; worth += value; other += cost; sold += income; parts[name] = { ideal: most, worth: value, cost, sold: income }; };
  // Films play on seat screens, or on passengers' own phones.
  const films = curve(rules.library.worth, hours) * care, screens = rules.library.needsScreens.includes(at.screens), level = rules.library.levels[set.library], phones = set.stream ? films * (screens && set.library ? rules.stream.withScreensTimes : rules.stream.worthTimes) : 0;
  also('films', films, screens ? films * level.worthTimes : 0, screens ? level.cost : 0); also('stream', 0, phones, set.stream ? rules.stream.cost : 0);
  // Wi-Fi is a treat nobody counts on, so having it never costs a mark. What it adds to the score grows with the flight, and selling it adds only part.
  const online = curve(rules.wifi.worth, hours) * care, fitted = byId(world.cabin.wifi, at.wifi), given = at.wifi === 'none' || set.wifi === 'none' ? 0 : set.wifi === 'free' ? 1 : rules.sale.worthTimes * Math.min(1, rules.wifi.price / set.wifiPrice), buyers = Math.max(0, rules.wifi.takers * (rules.sale.demandAtNothing - ((rules.sale.demandAtNothing - 1) * set.wifiPrice) / rules.wifi.price));
  const enjoyed = online * given * fitted.worthTimes, better = enjoyed - online * given;
  if (at.wifi !== 'none') also('wifi', 0, enjoyed, set.wifi === 'free' ? rules.wifi.cost : set.wifi === 'sale' ? buyers * rules.wifi.unitCost : 0, set.wifi === 'sale' ? (buyers * set.wifiPrice) / gst : 0);
  for (const x of rules.airport) { const v = x.worth * care + (mine.posh ? x.posh : 0); also(x.id, v, set[x.id] ? v : 0, set[x.id] ? x.cost : 0); }
  // Bags and seats. A fee brings money in, but people count it when they choose, and some leave the bag at home.
  const { bags, seatFee, feeNotice } = rules, many = curve(bags.takers, hours) * mix('bagTimes'), second = curve(bags.secondWorth, hours) * care, third = bags.thirdWorth * care, notice = curve(feeNotice.byHours, hours) * mix('noticeTimes');
  also('bags', bags.includedWorth * care + second, (set.bags > 0 ? bags.includedWorth * care : 0) + (set.bags > 1 ? second : 0) + (set.bags > 2 ? third : 0), set.bags ? bags.cost * (many + (set.bags > 1 ? bags.secondTakers : 0) + (set.bags > 2 ? bags.thirdTakers : 0)) : 0);
  const buying = (fee, takers, lost) => Math.max(0, takers - fee * lost), felt = (fee, takers, lost) => notice * fee * (buying(fee, takers, lost) + (takers - buying(fee, takers, lost)) * feeNotice.lostShare), usual = byId(rules.styles, rules.usual);
  if (!set.bags) other += buying(profile.bagFee, many, bags.takersLostPerDollar) * bags.cost;
  for (const [fee, asked, takers, lost, usualFee] of [[profile.bagFee, !set.bags, many, bags.takersLostPerDollar, usual.bagFee], [profile.seatFee, mine.seatFee, seatFee.takers, seatFee.takersLostPerDollar, usual.seatFee]]) if (asked) { fees += (buying(fee, takers, lost) * fee) / gst; burden += felt(fee, takers, lost); spared += felt(usualFee, takers, lost); } else if (takers === many) spared += felt(usualFee, takers, lost);
  // Stairs at the back mean a walk outside, on an aircraft that has a door there.
  if (at.rearDoors) worth -= boardingOf(world, profile).walk * care;
  return { parts, better, worth: worth - burden, share: (worth - enjoyed + (spared - burden) * feeNotice.scoreShare) / (ideal + spared * feeNotice.scoreShare) + curve(rules.wifi.scoreShare, hours) * given * fitted.marksTimes, ideal, sell: sellingTimes(world, profile, kind), sold, fees, food: foodCost, other, load: sum(all, 'load'), meals: sum(all, 'meals') };
}

// Trolleys have some room to spare, so a little more or less food than usual makes no difference to loading.
const loadTimes = (rules, x) => (x > 1 ? Math.max(1, x - rules.spareLoadShare) : Math.min(1, x + rules.spareLoadShare));

// Everything about one profile on one aircraft between two airports, averaged over its seats. Money is for each passenger.
export function profileEffect(world, profile, craft, a, b) {
  return remember(remember(profile, world, () => ({})), `${craft.id} ${craft.fitted ?? ''} ${routeId(a, b)}`, () => {
    const { service: rules } = world, hours = routeHours(world, a, b), work = workShare(world, a, b), at = { hours, work, screens: craft.screens, wifi: craft.wifi, rearDoors: craft.rearDoors }, usual = usualProfile(world);
    const look = (p) => { const first = craft.cabins.map((c) => cabinEffect(world, p, c.class, at)), meals = add(first, (e) => e.meals * craft.cabins[first.indexOf(e)].seats), covered = meals > craft.meals ? craft.meals / meals : 1; return { meals, covered, cabins: covered < 1 ? craft.cabins.map((c) => cabinEffect(world, p, c.class, { ...at, covered })) : first }; };
    const mine = look(profile), other = look(usual), mean = (value) => add(craft.cabins, (c) => c.seats * value(craft.cabins.indexOf(c))) / craft.seats, seat = (c) => (c.extraComfort ? c.extraComfort * curve(world.cabinFares.seatWorth, hours) * seatCare(world, c.class, work) : 0), cabins = mine.cabins.map((e, i) => seen(world, craft.cabins[i].class, e, other.cabins[i], craft.cabins[i].seats, seat(craft.cabins[i])));
    const pay = mean((i) => cabins[i].pay), sold = mean((i) => cabins[i].sold), fees = mean((i) => cabins[i].fees), food = mean((i) => cabins[i].food), comfort = mean((i) => cabins[i].other), dearer = mean((i) => cabins[i].dearer);
    // Some cabins sell for more than the fare, so what everyone will pay is turned back into a difference in the fare.
    const times = mean((i) => usualTimes(world, craft.cabins[i].class, a, b)); return { hours, work, cabins, pay, fare: pay / times, seat: mean((i) => cabins[i].seat) / times, sold, fees, food, other: comfort, sell: mean((i) => cabins[i].sell), dearer, net: sold + fees - food - comfort - dearer, meals: mine.meals, covered: mine.covered, foodTimes: loadTimes(rules, mean((i) => mine.cabins[i].load) / mean((i) => other.cabins[i].load)) };
  });
}
// The score out of 5 for one cabin. The first things given count most, so a simple service still scores something.
export const scoreOf = (rules, kind, e) => Math.max(0, Math.min(rules.marks, rules.marks * (Math.max(0, e.share) / rules.cabins[kind].fullShare) ** rules.marksPower));
// What the usual service is worth with ordinary Wi-Fi, so that faster Wi-Fi counts for something even with the usual service.
export const ordinary = (usual) => usual.worth - usual.better;
// One cabin as the player sees it, against the usual service. The aircraft may not have that cabin. seat is how much more its seats are worth than the usual ones for that cabin.
function seen(world, kind, e, usual, seats, seat = 0) {
  const share = world.economy.costTimes.service, sold = e.sold, fees = e.fees, food = e.food * share, other = e.other * share, pay = e.worth - ordinary(usual) + seat, dearer = sellingEach(world, e.sell - usual.sell);
  return { id: kind, seats, score: scoreOf(world.service, kind, e), pay, seat, sold, fees, food, other, sell: e.sell, dearer, leaves: pay + sold + fees - food - other - dearer, items: Object.fromEntries(Object.entries(e.parts).map(([id, x]) => [id, x.sold - x.cost * share])) };
}
export function cabinOn(world, profile, kind, craft, a, b) {
  const { hours, work, covered, cabins } = profileEffect(world, profile, craft, a, b), at = { hours, work, screens: craft.screens, wifi: craft.wifi, rearDoors: craft.rearDoors, covered };
  return cabins.find((c) => c.id === kind) ?? seen(world, kind, cabinEffect(world, profile, kind, at), cabinEffect(world, usualProfile(world), kind, { ...at, covered: 1 }), 0);
}
// How clean the aircraft is and how worn its seats are belong to it and not to a profile. feel is that in comfort points (sim/cabin-care.js), and is worth as much as the same points in a better seat.
function feltOn(world, e, craft, a, b, feel) {
  return !feel ? e : remember(e, feel, () => {
    const more = feel * curve(world.cabinFares.seatWorth, e.hours), cabins = e.cabins.map((c) => { const felt = more * seatCare(world, c.id, e.work); return { ...c, pay: c.pay + felt, seat: c.seat + felt }; }), mean = (value) => add(cabins, (c) => c.seats * value(c)) / craft.seats, pay = mean((c) => c.pay), times = mean((c) => usualTimes(world, c.id, a, b));
    return { ...e, cabins, pay, fare: pay / times, seat: mean((c) => c.seat) / times, feel };
  });
}
// Lounges belong to the airline and not to a profile, so what they add goes on top for the cabins that may use them. They make people more comfortable, as a better seat does, so they count with the seat and not as service.
export function effectOn(world, save, craft, a, b) {
  const e = feltOn(world, profileEffect(world, profileOn(world, save, a, b), craft, a, b), craft, a, b, feelOf(save, craft)); if (!hasLounge(world, save, a, b)) return e;
  const lifts = loungeLift(world, save, craft, a, b), cabins = e.cabins.map((c, i) => ({ ...c, pay: c.pay + lifts[i].pay, lounge: lifts[i].pay, comfort: lifts[i].comfort })), mean = (value) => cabins.reduce((n, c) => n + c.seats * value(c), 0) / craft.seats, pay = mean((c) => c.pay), times = mean((c) => usualTimes(world, c.id, a, b));
  return { ...e, cabins, pay, fare: pay / times, seat: e.seat + mean((c) => c.lounge) / times };
}
// What the service sells and costs for each passenger on a flight. by is how many people sit in each cabin; without it, every cabin is as full as the others.
export function servedTo(effect, by) {
  const people = by && add(Object.values(by), (n) => n); if (!people) return effect; const cabin = (kind) => effect.cabins.find((c) => c.id === kind);
  return Object.fromEntries(['sold', 'fees', 'food', 'other', 'sell'].map((k) => [k, add(Object.entries(by), ([kind, n]) => n * cabin(kind)[k]) / people]));
}

// A profile lists only the cabins the airline flies. One left out keeps its settings, so an aircraft that has it still gets that service, and adding it back brings them back.
export const shownIn = (world, p) => world.cabin.classes.filter((c) => !p.without?.includes(c.id));
export function leaveOut(world, p, kind, out) { const { without = [], ...rest } = p, now = world.cabin.classes.map((c) => c.id).filter((id) => (id === kind ? out : without.includes(id))); return now.length === world.cabin.classes.length ? p : now.length ? { ...rest, without: now } : rest; }
// Deleting a profile. Its flight lengths go to another one in use, or the first left, and its own routes follow their length again. The last one stays, because every flight needs one.
export function withoutProfile(service, id) {
  const profiles = service.profiles.filter((p) => p.id !== id); if (!profiles.length) return service; const next = service.bands.find((x) => x !== id) ?? profiles[0].id;
  return { ...service, profiles, bands: service.bands.map((x) => (x === id ? next : x)), own: Object.fromEntries(Object.entries(service.own).filter(([, x]) => x !== id)) };
}
// Is this something the game saved? Anything missing is filled in afterwards, so items can be added later.
export function isUsableService(world, service) {
  const { service: rules, cabin } = world, real = Number.isFinite, within = (v, list) => Number.isInteger(v) && v >= 0 && v < list.length, ids = service?.profiles?.map?.((p) => p?.id) ?? [], known = (id) => ids.includes(id);
  const item = (d, s) => s === undefined || (Boolean(s) && real(s.price) && s.price >= 0 && within(s.q, rules.quality.worthTimes) && within(s.from, rules.hours) && (!d.meal || (within(s.style, rules.meal.styles) && within(s.plate, rules.meal.plates) && within(s.fork, rules.meal.forks) && Number.isInteger(s.mains) && s.mains >= 1 && s.mains <= rules.meal.mostMains)));
  const set = (c) => Boolean(c?.items) && rules.items.every((d) => item(d, c.items[d.id])) && within(c.library, rules.library.levels) && ['none', 'free', 'sale'].includes(c.wifi) && real(c.wifiPrice) && c.wifiPrice > 0 && Number.isInteger(c.bags) && c.bags >= 0 && c.bags <= rules.bags.most;
  const profile = (p) => Number.isInteger(p.id) && typeof p.name === 'string' && p.name.trim() !== '' && [p.bagFee, p.seatFee].every((v) => real(v) && v >= 0) && (p.cleaning === undefined || Boolean(byId(world.cabinCare.cleaning, p.cleaning))) && (p.boarding === undefined || Boolean(byId(rules.boarding.ways, p.boarding))) && (p.without === undefined || (Array.isArray(p.without) && p.without.every((x) => byId(cabin.classes, x)) && shownIn(world, p).length > 0)) && cabin.classes.every((c) => p.cabins?.[c.id] === undefined || set(p.cabins[c.id]));
  return ids.length > 0 && new Set(ids).size === ids.length && service.profiles.every((p) => p && profile(p)) && Number.isInteger(service.nextId) && Array.isArray(service.bands) && service.bands.length === rules.bands.length && service.bands.every(known) && Boolean(service.own) && Object.values(service.own).every(known);
}
export function completeService(world, service) {
  const { service: rules, cabin } = world, empty = emptyCabin(rules);
  return { ...service, profiles: service.profiles.map((p) => ({ ...p, cleaning: p.cleaning ?? world.cabinCare.usual, boarding: p.boarding ?? rules.boarding.usual, cabins: Object.fromEntries(cabin.classes.map((c, i, all) => [c.id, all.slice(i).map((x) => p.cabins[x.id]).find(Boolean)]).map(([kind, was]) => [kind, { ...clone(empty), ...clone(was ?? {}), items: Object.fromEntries(rules.items.map((d) => [d.id, { ...empty.items[d.id], ...was?.items[d.id] }])) }])) })) };
}
