// Airport lounges: what one costs, how good it is, who it has room for, and what a visit adds to a ticket.
import { curve } from './cabin.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0), extrasOf = (rules, d) => rules.extras.filter((x) => d.extras.includes(x.id));
// Everything a design comes to: the floor, seats, price, running costs and quality.
export function loungeFacts({ lounges: rules }, d) {
  const extras = extrasOf(rules, d), finish = rules.finishes[d.finish], food = rules.food[d.food], bar = rules.bar[d.bar], wifi = rules.wifi[d.wifi];
  const floor = { food: food.m2 + bar.m2, showers: d.showers * rules.showers.m2, extras: add(extras, (x) => x.m2), reception: d.area * rules.receptionShare }; floor.seats = Math.max(0, d.area - add(Object.values(floor), (x) => x));
  const seats = Math.floor(floor.seats / d.space), washed = d.showers ? Math.min(1, (d.showers * rules.showers.guestsEach) / Math.max(1, seats)) : 0;
  const quality = Math.min(100, add([finish, food, bar, wifi, ...extras], (x) => x.points) + curve(rules.space.points, d.space) + rules.showers.points * washed);
  const cost = Math.round(d.area * (finish.perM2 + wifi.perM2) + d.showers * rules.showers.cost + add(extras, (x) => x.cost));
  return { floor, seats, quality, cost, perGuest: food.perGuest + bar.perGuest + add(extras, (x) => x.perGuest), rent: d.area * rules.rentPerM2, days: Math.ceil(rules.buildDays.least + d.area / rules.buildDays.m2ADay) };
}
export const refitCost = (world, from, to) => { const a = loungeFacts(world, from).cost, b = loungeFacts(world, to).cost; return Math.round(Math.max(0, b - a) + b * world.lounges.refitShare); };
export const designOf = ({ area, space, finish, food, bar, wifi, showers, extras }) => ({ area, space, finish, food, bar, wifi, showers, extras: [...extras] });

// People from some cabins who would come in a week, and the most there at once. departures is [{ at: minutes into the week, cabins: { economy: people } }].
export function guestsFor({ lounges: rules }, departures, cabins) {
  const list = departures.map((f) => ({ at: f.at, n: add(cabins, (c) => f.cabins[c] ?? 0) * rules.comesShare })).filter((f) => f.n), peak = Math.max(0, ...list.map((f) => add(list.filter((x) => x.at >= f.at && x.at < f.at + rules.stayMinutes), (x) => x.n)));
  return { week: add(list, (f) => f.n), peak };
}
export const staffFor = ({ lounges: rules }, guests) => Math.max(rules.staff.least, Math.ceil(guests / rules.staff.guestsEach));
// Too many people or worn furniture bring the quality down.
export const qualityNow = ({ lounges: rules }, quality, { seats, peak, condition }) => quality * Math.min(1, seats / Math.max(1, peak)) * Math.min(1, condition / rules.wornBelow);
export const weeklyCost = (world, facts, guests) => facts.rent + staffFor(world, guests) * world.lounges.staff.weekly;

// Other airlines' lounges our people may use, through a deal or the alliance: { airline, tier, facts, quality }.
const alliedTo = (world, save) => { const a = save?.alliance; return a?.own ? a.own.members : a?.joined ? world.alliances.alliances.find((x) => x.id === a.joined)?.members ?? [] : []; };
const roomsOf = (world, airline) => world.airlines.airlines.find((a) => a.id === airline)?.lounges ?? [];
export function guestRooms(world, save, iata, kind) {
  const { tiers, openTo } = world.partnerships.lounges, room = (airline, perGuest) => roomsOf(world, airline).filter((x) => x.airport === iata).map((x) => ({ airline, tier: x.tier, facts: { perGuest: perGuest ?? tiers[x.tier].perGuest }, quality: tiers[x.tier].quality })), front = world.cabin.classes.slice(0, openTo).some((c) => c.id === kind);
  return [...(save?.partnerships?.deals ?? []).filter((d) => d.kind === 'lounge' && d.at === iata && d.cabins.includes(kind)).flatMap((d) => room(d.airline)), ...(front ? alliedTo(world, save).flatMap((id) => room(id, world.partnerships.allianceGuest)) : [])];
}
// The best open lounge for one cabin at one airport: its quality now, or null. Peak people are counted when the week changes and kept with the lounge.
export function loungeFor(world, save, iata, kind) {
  const open = (save?.lounges?.list ?? []).filter((x) => x.open && x.at === iata && x.cabins.includes(kind)), rooms = guestRooms(world, save, iata, kind); if (!open.length && !rooms.length) return null;
  return [...rooms, ...open.map((x) => { const f = loungeFacts(world, x); return { lounge: x, facts: f, quality: qualityNow(world, f.quality, { seats: f.seats, peak: x.peak, condition: x.condition }) }; })].sort((a, b) => b.quality - a.quality)[0];
}
export const worthOf = ({ lounges: rules }, kind, quality) => (rules.worth[kind] * rules.comesShare * quality) / 100;
// What lounges at both ends add for a cabin, for an average passenger flying either way.
export function loungeLift(world, save, kind, a, b) {
  const list = [a, b].map((iata) => loungeFor(world, save, iata, kind)?.quality ?? 0); return { pay: add(list, (q) => worthOf(world, kind, q)) / 2, score: (add(list, (q) => q) / 2 / 100) * world.lounges.scoreLift };
}
export const hasLounge = (world, save, a, b) => Boolean(save?.lounges?.list.some((x) => x.open && (x.at === a || x.at === b))) || Boolean(save?.partnerships?.deals.some((d) => d.kind === 'lounge' && (d.at === a || d.at === b))) || alliedTo(world, save).some((id) => roomsOf(world, id).some((x) => x.airport === a || x.airport === b));

export const isUsableDesign = ({ lounges: rules }, d) => { const within = (v, list) => Number.isInteger(v) && v >= 0 && v < list.length, between = (v, { least, most }) => Number.isFinite(v) && v >= least && v <= most; return between(d.area, rules.area) && between(d.space, rules.space) && within(d.finish, rules.finishes) && within(d.food, rules.food) && within(d.bar, rules.bar) && within(d.wifi, rules.wifi) && Number.isInteger(d.showers) && d.showers >= 0 && d.showers <= rules.showers.most && Array.isArray(d.extras) && d.extras.every((id) => rules.extras.some((x) => x.id === id)); };
