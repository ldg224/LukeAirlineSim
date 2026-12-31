// Rewards programs: how strong one is, who joins, and what its points cost. The rules and figures are in data/rewards.json.
// A program is { name, back, seats, tiers: [{ name, perks }], from, members, felt, owed, closes }. members is a share of passengers, felt is the strength people have noticed so far, and owed is what the points are worth.
import { DAY, WEEK, localAt } from './clock.js';
import { curve } from './cabin.js';
import { airportOf } from './demand.js';
import { hasLounge } from './lounges.js';
import { ratingOf } from './ratings.js';
import { workShare } from './service.js';

const add = (list, of) => list.reduce((n, x) => n + of(x), 0);
const homeDay = (world, save, ms) => localAt(ms, airportOf(world, save.airline.home).zone).day;
export const opensOn = (world) => Date.parse(world.rewards.opensOn) / DAY;
export const isOpenYet = (world, save, now) => homeDay(world, save, now) >= opensOn(world);
export const backOf = (world, id) => world.rewards.back.find((x) => x.id === id);
export const seatsOf = (world, percent) => world.rewards.seats.find((x) => x.percent === percent);
export const owedIn = (save) => save.rewards?.program?.owed ?? 0;
// What was owed at the end of a day, from the weeks kept.
export const owedOn = (save, day) => save.rewards?.weeks.findLast((w) => w.day <= day)?.owed ?? 0;
export const wordFor = (world, strength) => world.rewards.strength.words.findLast(([from]) => strength >= from)[1];

// The seven days before a midnight, or the last seven when the week isn't over: what was sold, who flew, and how many seats left empty.
export function weekBefore(world, save, at, percent) {
  const flown = save.flights.filter((f) => f.landed && f.seats && !f.contract && f.landsAt >= at - WEEK.length * DAY && f.landsAt < at), leaving = new Map(); for (const f of flown) leaving.set(f.from, (leaving.get(f.from) ?? 0) + f.sold);
  const people = add(flown, (f) => f.sold); return { sales: add(flown, (f) => f.sales ?? 0), people, spare: add(flown, (f) => Math.min(f.seats - f.sold, Math.floor((f.seats * percent) / 100))), lounge: people ? add([...leaving].filter(([iata]) => hasLounge(world, save, iata, iata)), ([, n]) => n) / people : 0 };
}
const placesIn = (save) => new Set(save.timetables.flatMap((t) => t.legs.filter((x) => x.days.length).flatMap((x) => [x.from, x.to]))).size;

// How strong a program is, part by part: [{ id, points, most }]. week is weekBefore. Nothing promised counts until people really get it.
export function partsOf(world, save, program, week) {
  const { back, seats, perks, places, marks } = world.rewards, rating = ratingOf(world, save)?.whole ?? null, price = week.people ? week.sales / week.people : 0;
  const wanted = price ? (program.owed * world.rewards.points.shareAWeek * world.rewards.points.seats) / price : 0, had = wanted >= 1 ? Math.min(1, week.spare / wanted) : 1;
  return [
    { id: 'back', points: backOf(world, program.back).points, most: Math.max(...back.map((x) => x.points)) },
    { id: 'perks', points: add(program.tiers, (t) => add(perks.list.filter((p) => t.perks.includes(p.id)), (p) => p.points[program.tiers.indexOf(t)] * (p.lounge ? week.lounge : 1))), most: add(perks.list, (p) => add(p.points, (n) => n)) },
    { id: 'seats', points: seatsOf(world, program.seats).points * had, most: Math.max(...seats.map((x) => x.points)) },
    { id: 'places', points: curve(places.points, Math.max(1, placesIn(save))), most: places.most },
    { id: 'marks', points: rating === null ? 0 : curve(marks.points, rating), most: marks.most },
  ];
}
export const strengthOf = (parts) => add(parts, (p) => p.points);
export function membersTo(world, save, strength) { const { to, marks } = world.rewards.members, rating = ratingOf(world, save)?.whole ?? null; return curve(to, strength) * (rating === null ? 1 : curve(marks, rating)); }
// How many times likelier people are to choose the airline, with this strength and share of members, on a route where this share flies for work.
export const timesWith = (world, strength, members, work) => 1 + curve(world.rewards.strength.worth, strength) * Math.min(1, members / world.rewards.members.full) * curve(world.rewards.work.times, work);
export function rewardTimes(world, save, from, to) { const p = save.rewards?.program; return !p || p.closes ? 1 : timesWith(world, p.felt, p.members, workShare(world, from, to)); }

// What one week costs, and what happens to the points: { earned, used, run, perks, seats, cards, flew, cost }.
export function costsOf(world, program, week, members = program.members, owed = program.owed) {
  const { weekly, points, perks, tiers, closing } = world.rewards, over = Boolean(program.closes), price = week.people ? week.sales / week.people : 0;
  const earned = over ? 0 : week.sales * members * backOf(world, program.back).share * points.used, used = Math.min(owed, owed * (over ? 1 / Math.max(1, program.left ?? closing.weeks) : points.shareAWeek));
  const flew = price ? Math.min(week.spare, Math.floor((used * points.seats) / price)) : 0, onSeats = flew * price, trips = over ? 0 : week.people * members;
  const perksCost = add(program.tiers, (t) => trips * tiers.share[program.tiers.indexOf(t)] * add(perks.list.filter((p) => t.perks.includes(p.id)), (p) => p.cost * (p.lounge ? week.lounge : 1)));
  const cost = { run: weekly, perks: perksCost, seats: onSeats * points.seatCost, cards: used - onSeats }; return { earned, used, flew, ...cost, cost: add(Object.values(cost), (n) => n) };
}
// The same once everything has settled: what is earned each week is then used each week.
export function settled(world, save, program, week) {
  const fresh = { ...program, owed: 0, closes: undefined }, first = strengthOf(partsOf(world, save, fresh, week)), hold = (strength) => { const members = membersTo(world, save, strength); return { members, owed: (week.sales * members * backOf(world, program.back).share * world.rewards.points.used) / world.rewards.points.shareAWeek }; };
  // More members want more reward seats, so the strength is worked out once more with what they would be owed.
  const parts = partsOf(world, save, { ...fresh, owed: hold(first).owed }, week), strength = strengthOf(parts), { members, owed } = hold(strength); return { parts, strength, members, owed, ...costsOf(world, fresh, week, members, owed) };
}

// Monday's midnight: last week's points are added, some are used, and members and strength move on.
export function endWeek(world, save, day, at) {
  const mine = save.rewards, p = mine.program, { rewards: rules } = world, week = weekBefore(world, save, at, p.seats), done = costsOf(world, p, week);
  p.owed = Math.max(0, p.owed + done.earned - done.used); const strength = strengthOf(partsOf(world, save, p, week));
  if (p.closes) p.left -= 1; else { p.felt += (strength - p.felt) * rules.strength.shareAWeek; p.members += (membersTo(world, save, p.felt) - p.members) * rules.members.shareAWeek; }
  const over = p.closes && p.left <= 0; if (over) p.owed = 0;
  mine.weeks = [...mine.weeks, { day, members: p.members, strength: p.felt, owed: p.owed, cost: done.cost, flew: done.flew }].slice(-rules.weeksKept); mine.due = { at, amount: done.cost }; if (over) { mine.program = null; return { over: p.name }; }
  return {};
}

const isName = (name, most) => typeof name === 'string' && Boolean(name.trim()) && name.trim().length <= most;
export function isUsableProgram(world, p) {
  const { rewards: r } = world, ids = new Set(r.perks.list.map((x) => x.id));
  return Boolean(p) && isName(p.name, r.nameLength) && Boolean(backOf(world, p.back)) && Boolean(seatsOf(world, p.seats)) && Array.isArray(p.tiers) && p.tiers.length === r.tiers.share.length && p.tiers.every((t) => isName(t?.name, r.tierNameLength) && Array.isArray(t.perks) && new Set(t.perks).size === t.perks.length && t.perks.every((x) => ids.has(x)));
}
const chosen = ({ name, back, seats, tiers }) => ({ name: name.trim(), back, seats, tiers: tiers.map((t) => ({ name: t.name.trim(), perks: [...t.perks] })) });
export const firstChoice = (world) => structuredClone(world.rewards.first);
// For ctx.act('rewards', ...).
export function startProgram(world, save, mine, out, choice, now) {
  if (mine.program) return { problem: { kind: 'have' } }; if (!isOpenYet(world, save, now)) return { problem: { kind: 'early' } }; if (!isUsableProgram(world, choice)) return { problem: { kind: 'name' } };
  const { start } = world.rewards; if (!out.canPay(start)) return { problem: { kind: 'cash', short: start - save.cash } }; out.pay('rewards', start);
  mine.program = { ...chosen(choice), from: homeDay(world, save, now), members: 0, felt: 0, owed: 0 }; return {};
}
export function changeProgram(world, mine, choice) { if (!mine.program || mine.program.closes) return { problem: { kind: 'none' } }; if (!isUsableProgram(world, choice)) return { problem: { kind: 'name' } }; Object.assign(mine.program, chosen(choice)); return {}; }
export function closeProgram(world, save, mine, out, now) { const p = mine.program; if (!p || p.closes) return { problem: { kind: 'none' } }; p.left = world.rewards.closing.weeks; p.closes = homeDay(world, save, now); out.resell(); return {}; }
