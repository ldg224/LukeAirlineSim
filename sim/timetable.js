// One aircraft's week, repeated. The save keeps a list of legs, and this turns them into real flights, checks them and changes them.
// A leg is { n, from, to, at, days, follows, shift, extra }: flight number n leaves at a local time (minutes after midnight) on some weekdays.
// follows is the number of the leg it waits for, or null for a set time. It then leaves as soon as the aircraft is ready, so clock changes never break it,
// and at is kept up to date for days when that leg doesn't fly. times holds the days that leave at another time than at: { Tue: 615 }. shift is how many days later its local date is, and extra is spare minutes after the leg lands.
import { distanceKm } from './geo.js';
import { MINUTE, DAY, WEEK, weekday, mondayOf, localAt, momentOf, minutesOf, isWithin } from './clock.js';
import { airportOf, isAbroad, routeId } from './demand.js';
import { groundTime } from './ground.js';

const wrap = (value, size) => ((value % size) + size) % size;
export const moveDays = (days, by) => days.map((d) => WEEK[wrap(WEEK.indexOf(d) + by, WEEK.length)]);

// Works out trips and turnarounds for one aircraft once and remembers them. foodTimes says how much food a flight loads compared with usual, cleanTimes how long it takes to clean after one, and doors how many doors its passengers use.
export function plannerFor(world, craft, foodTimes = () => 1, cleanTimes = () => 1, doors = () => craft.passengerDoors) {
  const trips = new Map(), grounds = new Map(), step = world.flying.stepMinutes;
  const trip = (from, to) => {
    const key = `${from}-${to}`;
    if (!trips.has(key)) {
      const a = airportOf(world, from), b = airportOf(world, to), km = distanceKm(a, b, world.astronomy), minutes = Math.ceil(((km / craft.cruiseKmh + world.flying.groundAndClimbHours) * 60) / step) * step;
      trips.set(key, { from: a, to: b, km, minutes, ms: minutes * MINUTE, hours: minutes / 60, abroad: isAbroad(world, a, b) });
    }
    return trips.get(key);
  };
  const ground = (landed, next) => {
    const key = `${landed.from}-${landed.to}-${next.to}`;
    if (!grounds.has(key)) grounds.set(key, groundTime(world, craft, trip(landed.from, landed.to), trip(next.from, next.to), foodTimes(next.from, next.to), cleanTimes(landed.from, landed.to), doors(landed.from, landed.to), doors(next.from, next.to)));
    return grounds.get(key);
  };
  return { world, craft, trip, ground };
}

// When a leg with a set time leaves on one weekday.
export const timeOn = (leg, day) => leg.times?.[day] ?? leg.at;
// Times for days it no longer flies, or that are the same as the others, aren't worth keeping. A flight that waits for another has no times of its own.
export function tidyTimes({ times, ...leg }) {
  const kept = leg.follows === null ? WEEK.filter((d) => leg.days.includes(d) && times?.[d] !== undefined && times[d] !== leg.at) : [];
  return kept.length ? { ...leg, times: Object.fromEntries(kept.map((d) => [d, times[d]])) } : leg;
}

// The flight a leg makes on one local day, or null if it doesn't fly then. Set plan to ignore which days it flies.
function flightOn(plan, legs, leg, day, always = false, done = new Map()) {
  if (!always && !leg.days.includes(weekday(day))) return null;
  const { ms, from, to, km, abroad, hours } = plan.trip(leg.from, leg.to), before = leg.follows === null ? null : legs.find((x) => x.n === leg.follows), first = before && onceOn(plan, legs, before, day - leg.shift, always, done);
  const leavesAt = first ? first.landsAt + (plan.ground(before, leg).minutes + before.extra) * MINUTE : momentOf(day, timeOn(leg, weekday(day)), from.zone);
  return { leg, n: leg.n, day, from: leg.from, to: leg.to, km, abroad, hours, leavesAt, landsAt: leavesAt + ms + (leg.pad ?? 0) * MINUTE, zones: [from.zone, to.zone] };
}
// The same, worked out once: every flight of a day waits for the one before it, so the first would be asked for again and again.
function onceOn(plan, legs, leg, day, always, done) {
  if (!done.has(leg)) done.set(leg, new Map()); const known = done.get(leg); if (!known.has(day)) known.set(day, flightOn(plan, legs, leg, day, always, done)); return known.get(day);
}
const inOrder = (a, b) => a.leavesAt - b.leavesAt || a.n - b.n;
// Every flight whose local day at the airport it leaves is in this stretch of days, first to last.
export function flightsOn(plan, legs, firstDay, lastDay) {
  const list = [], done = new Map();
  for (let day = firstDay; day <= lastDay; day++) for (const leg of legs) { const f = onceOn(plan, legs, leg, day, false, done); if (f) list.push(f); }
  return list.sort(inOrder);
}
// Every flight that leaves from one moment until another.
export const flightsBetween = (plan, legs, from, until) => flightsOn(plan, legs, Math.floor(from / DAY) - 1, Math.floor(until / DAY) + 1).filter((f) => f.leavesAt >= from && f.leavesAt < until);

// After a change: legs that wait for another get their new time, and their days move along if that is now a different date.
export function settle(plan, legs, day) {
  const next = legs.map((x) => ({ ...x })), ready = new Set();
  const fix = (leg) => {
    if (ready.has(leg.n)) return; ready.add(leg.n);
    const before = next.find((x) => x.n === leg.follows);
    if (!before || before.to !== leg.from) { leg.follows = null; leg.shift = 0; return; }
    fix(before);
    const f = flightOn(plan, next, before, day, true), at = localAt(f.landsAt + (plan.ground(before, leg).minutes + before.extra) * MINUTE, plan.trip(leg.from, leg.to).from.zone), shift = at.day - day;
    if (shift !== leg.shift) leg.days = moveDays(leg.days, shift - leg.shift);
    leg.at = at.minutes; leg.shift = shift;
  };
  next.forEach(fix);
  return next.map(tidyTimes);
}
// Gives one flight a time of its own on one weekday. Gives back null when a flight that waits for it would then leave on another date.
export function setTimeOn(plan, legs, leg, day, minutes, monday) {
  const next = settle(plan, legs.map((x) => (x.n === leg.n ? { ...x, follows: null, shift: 0, times: { ...x.times, [day]: minutes } } : x)), monday);
  return flightsOn(plan, next, monday, monday + WEEK.length - 1).every((f) => localAt(f.leavesAt, f.zones[0]).day === f.day) ? next : null;
}
// Would waiting for this leg go round in a circle?
export function canFollow(legs, leg, before) { for (let x = before, tries = 0; x && tries <= legs.length; x = legs.find((y) => y.n === x.follows), tries++) if (x.n === leg.n) return false; return before.to === leg.from; }

// The hours an airport is closed, if this take-off or landing falls inside them.
export function closedFor(world, iata, ms, { landing, abroad }) {
  const rule = world.curfews.curfews.find((c) => c.iata === iata); if (!rule) return null;
  const hours = { from: landing && abroad ? rule.internationalArrivalsFrom ?? rule.from : rule.from, until: rule.until };
  return isWithin(localAt(ms, airportOf(world, iata).zone).minutes, hours) ? hours : null;
}
// Late flights wait until both airports are open.
export function openFrom(world, { from, to, abroad, ms }, leavesAt) {
  let at = leavesAt;
  for (const _ of WEEK) {
    const shut = [[from, 0, false], [to, ms, true]].map(([a, after, landing]) => { const hours = closedFor(world, a.iata, at + after, { landing, abroad }); return hours && wrap(minutesOf(hours.until) - localAt(at + after, a.zone).minutes, 24 * 60); }).find((x) => x);
    if (!shut) break;
    at += shut * MINUTE;
  }
  return at;
}

// The Monday that starts the next whole week, used as a normal week to plan with.
export const refMonday = (now) => mondayOf(Math.floor(now / DAY)) + WEEK.length;

// What stops a week from working, for the days given. The week after is looked at too, because the last flight has to end where the first begins.
function faults(plan, legs, monday) {
  // Counted in moments, not local days, because a flight over the date line can land the day before it left.
  const start = momentOf(monday, 0, plan.trip(legs[0].from, legs[0].to).from.zone), all = flightsBetween(plan, legs, start, start + 2 * WEEK.length * DAY), list = [];
  all.filter((f) => f.leavesAt < start + WEEK.length * DAY).forEach((f, i) => {
    const next = all[i + 1];
    for (const [iata, ms, landing] of [[f.from, f.leavesAt, false], [f.to, f.landsAt, true]]) { const hours = closedFor(plan.world, iata, ms, { landing, abroad: f.abroad }); if (hours) list.push({ kind: 'closed', f, day: weekday(f.day), where: iata, at: ms, landing, hours }); }
    if (!next) return;
    const need = next.from === f.to ? plan.ground(f, next).minutes : 0, has = (next.leavesAt - f.landsAt) / MINUTE;
    if (next.from !== f.to) list.push(next.day === f.day ? { kind: 'away', f: next, before: f, day: weekday(next.day), where: next.from } : { kind: 'stuck', f, next, day: weekday(f.day), where: f.to, start: next.from });
    else if (has < need) list.push({ kind: 'soon', f: next, before: f, day: weekday(next.day), where: f.to, need, has });
  });
  return list;
}
// A week can be so full that one long delay never goes away, above all where an airport closes overnight and the aircraft has to wait until morning.
// Each flight in turn gets the longest delay there is, and the aircraft should be back on time soon after. The player is warned about a week like that and can fly it (the user, 29 December 2026), but Fill the Week and Suggest Trips never make one.
export function tooFull(plan, legs, monday) {
  const { world } = plan, longest = Math.max(...world.lateness.ownDelay.map((x) => x.toMinutes)) * MINUTE, start = momentOf(monday, 0, plan.trip(legs[0].from, legs[0].to).from.zone);
  const all = flightsBetween(plan, legs, start, start + 2 * WEEK.length * DAY), one = all.filter((f) => f.leavesAt < start + WEEK.length * DAY);
  for (const [i, f] of one.entries()) {
    const held = (x, at) => openFrom(world, plan.trip(x.from, x.to), at); let at = held(f, f.leavesAt + longest);
    for (let k = i + 1; k < all.length; k++) {
      const ready = at + all[k - 1].landsAt - all[k - 1].leavesAt + plan.ground(all[k - 1], all[k]).minutes * MINUTE;
      if (ready <= all[k].leavesAt) break;
      if (all[k].leavesAt > f.leavesAt + world.flying.catchUpDays * DAY) return [{ kind: 'full', f, day: weekday(f.day) }];
      at = held(all[k], ready);
    }
  }
  return [];
}
// Checks a normal week first, then every week that has different clocks, so a timetable that breaks when daylight saving starts is caught now.
export function check(plan, legs, now) {
  if (!legs.some((x) => x.days.length)) return [];
  const monday = refMonday(now), usual = faults(plan, legs, monday);
  if (usual.length) return usual;
  const zones = [...new Set(legs.flatMap((x) => { const t = plan.trip(x.from, x.to); return [t.from.zone, t.to.zone]; }))], seen = new Set();
  for (let i = 0; i <= plan.world.flying.checkWeeks; i++) {
    const start = monday + i * WEEK.length, clocks = [0, 1, 2].map((k) => zones.map((z) => momentOf(start + k * WEEK.length, 0, z) - (start + k * WEEK.length) * DAY).join()).join('|');
    if (seen.has(clocks)) continue; seen.add(clocks);
    const [bad] = faults(plan, legs, start); if (bad) return [{ ...bad, date: bad.f.leavesAt }];
  }
  return [];
}

// The numbers this airline sells others' flights under: by contract (sim/contract-flights.js), and on a codeshare partner's flights (sim/codeshare-numbers.js).
export const numbersSold = (save) => [...Object.values(save.agreements?.numbers ?? {}).flatMap(Object.values), ...(save.codeshares?.numbers ?? []).map((x) => x.code)];
// Every flight number in use, planned or waiting for its date.
export const numbersTaken = (save, ...more) => new Set([...[...save.timetables, ...save.drafts, ...(save.queued ?? []), ...more].flatMap((t) => t.legs.map((x) => x.n)), ...numbersSold(save)]);
// The next flight number nobody has used. It looks from one number up, and starts again from the first after the highest.
export function nextNumber(world, used, from = world.flying.firstNumber) { let n = from; while (used.has(n)) n = n >= world.flying.numbers.highest ? world.flying.firstNumber : n + 1; return n; }
// One for the way out and one for the way back, each looked for on its own. from is where each starts looking.
export function twoNumbers(world, used, from = []) { const out = nextNumber(world, used, from[0]); return [out, nextNumber(world, new Set([...used, out]), from[1])]; }
export const newLeg = (n, from, to, more = {}) => ({ n, from, to, at: 0, days: [...WEEK], follows: null, shift: 0, extra: 0, ...more });

// The flight the other way that belongs with this one: added with it, on the same days. Each keeps the other's number in with.
// Weeks from before that was kept have no with. Their numbers came in pairs, odd and then even.
const pairOf = (n) => Math.floor((n - 1) / 2), goTogether = (a, b) => (a.with === undefined && b.with === undefined ? pairOf(a.n) === pairOf(b.n) : a.with === b.n && b.with === a.n);
export const partnerOf = (legs, leg) => legs.find((x) => x !== leg && goTogether(x, leg) && x.from === leg.to && x.to === leg.from) ?? null;
// The same flights under other numbers. name gives a flight's new number from its old one.
export const numbered = (legs, name) => legs.map((x) => ({ ...x, n: name(x.n), follows: x.follows === null ? null : name(x.follows), with: name(partnerOf(legs, x)?.n ?? null) }));

// Hours in the air on each day of the week, Monday first.
export const hoursByDay = (plan, legs) => WEEK.map((d) => legs.filter((x) => x.days.includes(d)).reduce((sum, x) => sum + plan.trip(x.from, x.to).hours + (x.pad ?? 0) / 60, 0));
// The days one flight flies, changed together with the flight the other way.
export function setDays(legs, leg, days) {
  const other = partnerOf(legs, leg), by = !other ? 0 : other.follows === leg.n ? other.shift : leg.follows === other.n ? -leg.shift : 0;
  return legs.map((x) => (x === leg ? { ...x, days } : x === other ? { ...x, days: moveDays(days, by) } : x));
}

// Whether the last flight is back by the end of the day's flying, on the day the first one left.
export function homeBy(plan, legs, day) {
  const { world } = plan, zone = airportOf(world, legs[0].from).zone, out = legs.find((x) => x.n === legs.at(-1).follows), left = flightOn(plan, legs, legs[0], day, true), back = flightOn(plan, legs, legs.at(-1), day + out.shift + legs.at(-1).shift, true), lands = localAt(back.landsAt, zone);
  return lands.day === localAt(left.leavesAt, zone).day && lands.minutes <= minutesOf(world.flying.fill.until);
}
// A full week of return trips between two airports: each one leaves as soon as the aircraft is ready, until the last would land too late.
export function fillWeek(plan, from, to, used, now, first, spare = plan.world.flying.fill.extraMinutes) {
  const { world } = plan, day = refMonday(now), { from: start, until } = world.flying.fill, taken = new Set(used), works = (legs) => !check(plan, legs, now).length && !tooFull(plan, legs, day).length;
  const pair = (more, extra = spare) => { const [out, back] = twoNumbers(world, taken, first); return [newLeg(out, from, to, { extra, with: back, ...more }), newLeg(back, to, from, { extra: spare, with: out, follows: out, days: more.days ?? [...WEEK] })]; };
  const build = (legs, more, extra) => settle(plan, [...legs, ...pair(more, extra)], day);
  let legs = build([], { at: minutesOf(start) });
  if (!works(legs)) {
    // Long trips can land when an airport is closed, so try leaving later, then waiting longer, then flying every second day.
    const later = []; for (const days of [[...WEEK], WEEK.filter((_, i) => i % 2)]) for (let extra = spare; extra <= world.flying.mostExtraMinutes; extra += 60) for (let at = minutesOf(start); at <= minutesOf(until); at += 60) later.push({ days, extra, at });
    const found = later.find(({ days, extra, at }) => works(build([], { at, days }, extra)));
    return found ? build([], { at: found.at, days: found.days }, found.extra) : legs;
  }
  for (;;) {
    for (const x of legs) taken.add(x.n);
    const next = build(legs, { follows: legs.at(-1).n });
    if (!homeBy(plan, next, day) || !works(next)) return legs;
    legs = next;
  }
}

// A flight that goes with its route takes the ones after it too, until the aircraft is back where it left from.
const onRoute = (x, id) => routeId(x.from, x.to) === id;
// The flight numbers of a week that go when this route does. It looks two weeks on, so a trip that runs over the end of a week is seen whole.
export function goneWith(plan, legs, id, now) {
  const from = refMonday(now) * DAY, all = flightsBetween(plan, legs, from, from + 2 * WEEK.length * DAY), gone = new Set(legs.filter((x) => onRoute(x, id)).map((x) => x.n));
  all.forEach((f, i) => { if (!onRoute(f, id)) return; const back = all.findIndex((x, j) => j >= i && x.to === f.from); if (back >= 0) for (const x of all.slice(i, back + 1)) gone.add(x.n); });
  return gone;
}
// What is left of a week without those flights.
export const without = (legs, gone) => legs.filter((x) => !gone.has(x.n)).map((x) => (gone.has(x.follows) ? { ...x, follows: null, shift: 0 } : x));
