// Pilots, cabin crew, ground and office staff. What this can plug into is listed at the top of sim/systems.js.
import { DAY, WEEK } from '../clock.js';
import { chance } from '../chance.js';
import { airportOf } from '../demand.js';
import { daysSince, nextMidnight } from '../live.js';
import { GROUPS, contractTurn, courseFor, flownWith, flyingPay, staffName, handledSeats, headcount, hotelsWeekly, inTraining, isBase, joiningCost, keptNeed, marketFor, moodOf, moodTarget, nameFor, needOf, pilotWeekly, pilotsFor, placesFree, ratingOf, roomIn, schoolOf, servingMood, shortOf, tallyOf, wagesWeekly, wantedBy, weeklyEach, plannersIn } from '../personnel.js';

const MINUTE = 60 * 1000, whole = (n) => Number.isInteger(n) && n >= 0, counts = (x) => x && typeof x === 'object' && Object.values(x).every(whole), cityOf = (world, iata) => airportOf(world, iata).city, add = (list) => list.reduce((n, x) => n + x, 0);
const isRating = (world, r) => world.aircraftTypes.types.some((t) => (world.personnel.sameRating[t.family] ?? t.family) === r), isPay = ({ personnel: { pay } }, x) => (typeof x === 'string' ? pay.was[x] !== undefined : Number.isFinite(x) && x > 0);
const isPilot = (world, p) => whole(p?.id) && typeof p.name === 'string' && isRating(world, p.rating) && isPay(world, p.times) && Number.isFinite(p.mood);
// New pilots for a licence, each with a name of their own.
const recruits = (world, save, mine, rating, n, times, mood) => Array.from({ length: n }, () => { const id = mine.nextId++; return { id, name: nameFor(world, save, id), rating, times, mood }; });
// The save keeps every pilot, ground staff by airport (an airport not listed uses a contractor), then cabin crew and office staff, everyone's pay and mood, crew bases, training campuses, courses and standing orders.
// need is what the weeks being flown ask for, worked out every midnight. owed is what was hired at this midnight, so it is paid with the other bills.
export const personnel = {
  data: ['personnel'], replaces: ['crew'],
  fill(world, save, mine) {
    const rules = world.personnel, each = (v) => Object.fromEntries(GROUPS.map((g) => [g, v])), { pilots, school, ...kept } = mine ?? {}, pay = Object.fromEntries(Object.entries({ ...each(rules.pay.start), ...mine?.pay }).map(([g, x]) => [g, rules.pay.was[x] ?? x]));
    const made = { auto: true, people: [], crew: 0, office: 0, ground: {}, bases: [], campuses: [], courses: [], standing: [], free: rules.free, owed: [], nextId: 1, ...kept, pay, mood: { ...each(rules.mood.start), ...mine?.mood } }, join = (by) => { made.people = [...made.people, ...Object.entries(by).flatMap(([r, n]) => recruits(world, save, made, r, n, pay.pilots, made.mood.pilots ?? rules.mood.start))]; };
    // Older saves had a number of pilots for each licence, a number hired this week, and one school instead of campuses.
    if (pilots) join(pilots); made.hired = { week: mine?.hired?.week ?? 0, by: Object.fromEntries(Object.entries(mine?.hired?.by ?? {}).map(([r, x]) => [r, whole(x) ? Array.from({ length: x }, (_, n) => n) : x])) };
    const was = rules.training.was[school ?? 0]; if (was) made.campuses = [{ id: made.nextId++, iata: save.airline.home, rooms: was.rooms, big: Boolean(was.big), simulators: Object.entries(tallyOf(made)).sort((a, b) => b[1].n - a[1].n).slice(0, was.simulators).map(([r]) => r) }];
    // An airline from before this page existed already has everyone it needs.
    if (!made.need) { made.need = keptNeed(needOf(world, { ...save, personnel: made })); join(made.need.pilots); made.crew = made.need.crew; made.office = made.need.office; } return made;
  },
  usable: (world, mine) => (mine.people === undefined ? counts(mine.pilots) && Object.keys(mine.pilots).every((r) => isRating(world, r)) : Array.isArray(mine.people) && mine.people.every((p) => isPilot(world, p))) && counts(mine.ground) && whole(mine.crew) && whole(mine.office) && whole(mine.planners ?? 0) && Object.keys(mine.ground).every((i) => airportOf(world, i)) && Array.isArray(mine.bases) && Boolean(world.personnel.training.was[mine.school ?? 0] !== undefined)
    && (mine.courses ?? []).every((c) => whole(c.count) && Number.isFinite(c.readyAt) && isRating(world, c.rating) && (c.people ?? []).every((p) => isPilot(world, p))) && (mine.campuses ?? []).every((c) => airportOf(world, c.iata) && whole(c.rooms) && Array.isArray(c.simulators) && c.simulators.every((r) => isRating(world, r))) && (mine.standing ?? []).every((o) => isRating(world, o.rating) && whole(o.count) && ['spare', 'weekly'].includes(o.kind))
    && GROUPS.every((g) => mine.pay?.[g] === undefined || isPay(world, mine.pay[g])) && GROUPS.every((g) => mine.mood?.[g] === undefined || Number.isFinite(mine.mood[g])),
  daily(world, save, at, out) {
    const mine = (save.personnel ??= personnel.fill(world, save)), { mood } = world.personnel, tone = () => Math.round(servingMood(mine) / mood.tellEvery), before = tone(); mine.owed = [];
    for (const c of mine.courses.filter((x) => x.readyAt <= at)) { const back = c.people ?? []; mine.people = [...mine.people, ...back.map((p) => ({ ...p, rating: c.rating })), ...recruits(world, save, mine, c.rating, c.count - back.length, mine.pay.pilots, mood.start)]; out.tell('trained', { rating: c.rating, count: c.count }); }
    mine.courses = mine.courses.filter((x) => x.readyAt > at); mine.need = keptNeed(needOf(world, save));
    const nearer = (now, to) => now + Math.sign(to - now) * Math.min(mood.aDay, Math.abs(to - now)), luck = (key) => chance(`${save.seed}:leave:${key}:${out.day}`, world.chance);
    for (const g of GROUPS.filter((x) => x !== 'pilots')) { mine.mood[g] = nearer(mine.mood[g], moodTarget(world, mine, g)); if (mine.mood[g] < mood.leaveBelow && headcount(mine, g) && luck(g) < mood.leaveChance) leave(world, mine, g, out); }
    // Each pilot feels their own pay, and decides alone.
    const going = new Set(); for (const p of mine.people) { p.mood = nearer(p.mood, moodTarget(world, mine, 'pilots', p.times)); if (p.mood < mood.leaveBelow && luck(p.id) < mood.leaveChance * mood.leaveShare) going.add(p.id); }
    if (going.size) { mine.people = mine.people.filter((p) => !going.has(p.id)); out.tell('left', { group: 'pilots', count: going.size }); }
    if (mine.auto) hireMissing(world, save, at, out); trainStanding(world, save, at, out); if (tone() !== before) out.resell();
  },
  bills(world, save, at, day) {
    const mine = save.personnel; if (!mine) return []; const list = mine.owed.filter((x) => x.at === at).map(({ bill, amount }) => ({ bill, amount })); if (day <= 0 || day % WEEK.length) return list;
    const hotels = hotelsWeekly(world, save, mine.need.away), more = [['wages', wagesWeekly(world, mine)], ['crew', hotels + mine.bases.length * world.personnel.bases.weekly], ['training', schoolOf(world, mine).weekly]]; return [...list, ...more.filter(([, amount]) => amount > 0).map(([bill, amount]) => ({ bill, amount: Math.round(amount) }))];
  },
  // Flying pay goes with each flight, and so does a contractor on the ground.
  costs: (world, save, f) => ({ crew: flyingPay(world, save, f.craft, f.plane, f.hours, { from: f.from, to: f.to }), ...(save.personnel?.ground[f.from] === undefined ? { ground: contractTurn(world, handledSeats(f.craft)) } : {}) }),
  sway: (world, save) => { const { mood } = world.personnel; return { pay: 0, times: save.personnel ? 1 + ((Math.round(servingMood(save.personnel) / mood.tellEvery) * mood.tellEvery - mood.start) / mood.start) * mood.sway : 1 }; },
  holds(world, save, plane, f) {
    const mine = save.personnel, rules = world.personnel; if (!mine?.need || !(f.seats || f.freight || f.contract)) return null; const rating = ratingOf(world, plane), missing = (key, have, need) => chance(`${save.seed}:${key}:${f.id}`, world.chance) < shortOf(have, need);
    if (missing('pilots', pilotsFor(mine, rating), mine.need.pilots[rating])) return { cancel: rules.why.pilots }; if ((f.seats || f.contract) && missing('crew', mine.crew, mine.need.crew)) return { cancel: rules.why.crew };
    const short = shortOf(mine.ground[f.from] ?? 0, mine.need.ground[f.from]); return short > 0 ? { until: f.leavesAt + Math.round(Math.min(rules.delay.most, short * rules.delay.perShortage)) * MINUTE, why: rules.why.ground } : null;
  },
  // Only for players who hire for themselves: a new week has to have the people to fly it.
  problems(world, save, { aircraft, legs }) {
    const mine = save.personnel; if (!mine || mine.auto) return []; const need = needOf(world, save, [...save.timetables.filter((t) => t.aircraft !== aircraft), { aircraft, legs, since: save.advancedTo }]), list = [];
    for (const [r, n] of Object.entries(need.pilots)) { const have = pilotsFor(mine, r); if (n > have && n > (mine.need.pilots[r] ?? 0)) list.push({ title: 'Not Enough Pilots', text: `This week needs ${n} pilots for the ${flownWith(world, save, r)}, and you have ${have}. Hire or train more in Personnel.` }); }
    if (need.crew > mine.crew && need.crew > mine.need.crew) list.push({ title: 'Not Enough Cabin Crew', text: `This week needs ${need.crew} cabin crew, and you have ${mine.crew}. Hire more in Personnel.` }); return list;
  },
  notices(world, save) {
    const mine = save.personnel, list = []; if (!mine?.need) return list;
    for (const [r, n] of Object.entries(mine.need.pilots)) { const lack = n - pilotsFor(mine, r); if (lack > 0) list.push({ title: 'Too Few Pilots', text: `You are ${lack} short for the ${flownWith(world, save, r)}, so some flights will be cancelled.`, page: 'personnel' }); }
    if (mine.need.crew > mine.crew) list.push({ title: 'Too Few Cabin Crew', text: `You are ${mine.need.crew - mine.crew} short, so some flights will be cancelled.`, page: 'personnel' });
    for (const [iata, n] of Object.entries(mine.need.ground)) if (n > mine.ground[iata]) list.push({ title: 'Too Few Ground Staff', text: `You are ${n - mine.ground[iata]} short in ${cityOf(world, iata)}, so flights leave late.`, page: 'personnel' });
    for (const g of GROUPS) if (headcount(mine, g) && moodOf(world, mine, g) < world.personnel.mood.leaveBelow) list.push({ title: 'Unhappy Staff', text: `Your ${world.personnel.groups[g].name.toLowerCase()} are unhappy, and some may leave.`, page: 'personnel' }); return list;
  },
  tells: {
    hired: (world, save, n, fmt) => ({ title: 'New Staff', text: `${whoJoined(world, save, n.who, fmt)} joined${n.cost ? `, costing ${fmt.money(n.cost)}` : ''}.`, page: 'personnel' }),
    trained: (world, save, n, fmt) => ({ title: 'Course Finished', text: `${fmt.count(n.count, 'pilot', 'pilots')} can now fly the ${flownWith(world, save, n.rating)}.`, page: 'personnel' }),
    left: (world, save, n, fmt) => ({ title: 'Staff Left', text: `${fmt.whole(n.count)} of your ${world.personnel.groups[n.group].name.toLowerCase()} left for another job. Better pay would help.`, page: 'personnel' }),
  },
};

// Who joined in one night, in a line: each group as one number, with the aircraft or the airport named only when there is one.
function whoJoined(world, save, who, fmt) {
  const total = (list) => add(list.map((x) => x.count)), pilots = who.filter((x) => x.rating), ground = who.filter((x) => x.iata), rest = who.filter((x) => !x.rating && !x.iata);
  const list = [pilots.length && `${fmt.count(total(pilots), 'pilot', 'pilots')} for ${pilots.length > 1 ? `${fmt.whole(pilots.length)} kinds of aircraft` : `the ${flownWith(world, save, pilots[0].rating)}`}`, ...rest.map((x) => `${fmt.whole(x.count)} ${staffName(world, x.group)}`),
    ground.length && `${fmt.whole(total(ground))} ${staffName(world, 'ground')} ${ground.length > 1 ? `at ${fmt.whole(ground.length)} airports` : `in ${cityOf(world, ground[0].iata)}`}`].filter(Boolean);
  return new Intl.ListFormat('en-AU').format(list);
}
function leave(world, mine, group, out) {
  const key = group === 'ground' ? Object.entries(mine.ground).sort((a, b) => b[1] - a[1])[0][0] : null, have = key ? mine.ground[key] : mine[group], n = Math.ceil(have * world.personnel.mood.leaveShare); if (!n) return;
  if (key) mine.ground[key] -= n; else mine[group] -= n; out.tell('left', { group, count: n });
}
const owe = (mine, at, bill, amount) => { const n = Math.round(amount), same = mine.owed.find((x) => x.bill === bill); if (n > 0) { if (same) same.amount += n; else mine.owed.push({ at, bill, amount: n }); } };
function startCourse(world, mine, at, rating, n, more = {}) { const c = courseFor(world, mine, rating); mine.courses = [...mine.courses, { id: mine.nextId++, rating, count: n, readyAt: at + c.days * DAY, ...more }]; return c.cost * n; }
// What the standing orders ask for, after any hiring, as far as there are places.
function trainStanding(world, save, at, out) {
  const mine = save.personnel; for (const o of mine.standing) { const n = o.on ? Math.min(wantedBy(mine, o, out.day), placesFree(world, mine)) : 0; if (n > 0) owe(mine, at, 'training', startCourse(world, mine, at, o.rating, n, { order: o.id })); }
}
function hireMissing(world, save, at, out) {
  const mine = save.personnel, who = [];
  for (const [rating, need] of Object.entries(mine.need.pilots)) {
    const lack = need - pilotsFor(mine, rating) - inTraining(mine, rating); if (lack <= 0) continue;
    const some = marketFor(world, save, rating, out.day).list.slice(0, lack); if (some.length) { owe(mine, at, 'hiring', joiningCost(mine, some)); join(world, mine, rating, some, out.day); who.push({ rating, count: some.length }); }
    const learn = Math.min(lack - some.length, placesFree(world, mine)); if (learn > 0) owe(mine, at, 'training', startCourse(world, mine, at, rating, learn));
  }
  for (const [group, key, need] of [['crew', null, mine.need.crew], ['office', null, mine.need.office], ...Object.entries(mine.need.ground).map(([iata, n]) => ['ground', iata, n])]) {
    const lack = need - (key ? mine.ground[key] : mine[group]); if (lack <= 0) continue; if (key) mine.ground[key] += lack; else mine[group] += lack; owe(mine, at, 'hiring', lack * world.personnel.groups[group].joining); who.push({ group, count: lack, ...(key ? { iata: key } : {}) });
  }
  if (who.length) out.tell('hired', { who, cost: mine.owed.reduce((n, x) => n + x.amount, 0) });
}
// What flying a week would do to the staff at the next midnight, by the same rules: who joins, what hiring them costs once, and what they add to the wages every week. Null when nobody has to join, or the player hires for themselves.
export function hiringFor(world, save, { aircraft, legs }, now) {
  const mine = structuredClone(save.personnel ?? personnel.fill(world, save)); if (!mine.auto) return null; const at = nextMidnight(world, save, now), was = wagesWeekly(world, mine); let who = [];
  mine.owed = []; mine.need = keptNeed(needOf(world, { ...save, personnel: mine }, [...save.timetables.filter((t) => t.aircraft !== aircraft), { aircraft, legs, since: at }])); hireMissing(world, { ...save, personnel: mine }, at, { day: daysSince(world, save, at), tell: (kind, told) => { who = told.who; } });
  return who.length ? { who, cost: mine.owed.reduce((n, x) => n + x.amount, 0), weekly: wagesWeekly(world, mine) - was } : null;
}
function join(world, mine, rating, some, day) {
  const week = Math.floor(day / WEEK.length); if (mine.hired.week !== week) mine.hired = { week, by: {} };
  mine.hired.by[rating] = [...(mine.hired.by[rating] ?? []), ...some.map((x) => x.n)]; mine.free = Math.max(0, mine.free - some.length); mine.people = [...mine.people, ...some.map(({ name, times }) => ({ id: mine.nextId++, name, rating, times, mood: world.personnel.mood.start }))];
}

// For ctx.act('personnel', ...).
const pays = (save, out, bill, cost, details) => { if (!out.canPay(cost)) return { problem: { kind: 'cash', short: cost - save.cash } }; if (cost > 0) out.pay(bill, Math.round(cost), details); return null; };
const inRange = ({ personnel: { pay } }, times) => Number.isFinite(times) && times >= pay.least && times <= pay.most;
// Pay beside the usual. For pilots, everyone's pay changes and new ones start on it.
export function setPay(world, mine, group, times) { if (!inRange(world, times)) return { problem: { kind: 'pay' } }; mine.pay = { ...mine.pay, [group]: times }; if (group === 'pilots') mine.people = mine.people.map((p) => ({ ...p, times })); return {}; }
export function setPilotPay(world, mine, ids, times) { if (!inRange(world, times)) return { problem: { kind: 'pay' } }; const those = new Set(ids); mine.people = mine.people.map((p) => (those.has(p.id) ? { ...p, times } : p)); return {}; }
// picks are the numbers of the ones chosen from this week's list.
export function hirePilots(world, save, out, rating, picks, now) {
  const mine = save.personnel, day = daysSince(world, save, now), those = new Set(picks), some = marketFor(world, save, rating, day).list.filter((x) => those.has(x.n)); if (!some.length || some.length !== picks.length) return { problem: { kind: 'none' } };
  const no = pays(save, out, 'hiring', joiningCost(mine, some)); if (no) return no; join(world, mine, rating, some, day); return {};
}
const chosen = (mine, ids) => { const those = new Set(ids), people = mine.people.filter((p) => those.has(p.id)); return people.length && people.length === ids.length ? people : null; };
// Teaches n new pilots, or some of yours who fly something else now. Those keep their name, pay and mood.
export function trainPilots(world, save, out, rating, n, now, ids = null) {
  const mine = save.personnel, people = ids && chosen(mine, ids), many = ids ? ids.length : n; if (!whole(many) || !many || many > placesFree(world, mine)) return { problem: { kind: 'places' } }; if (ids && (!people || people.some((p) => p.rating === rating))) return { problem: { kind: 'none' } };
  const no = pays(save, out, 'training', courseFor(world, mine, rating).cost * many); if (no) return no; if (people) mine.people = mine.people.filter((p) => !people.includes(p)); startCourse(world, mine, now, rating, many, people ? { people } : {}); return {};
}
export const pilotsLeavingCost = (world, people) => add(people.map((p) => pilotWeekly(world, p))) * world.personnel.noticeWeeks;
export function letPilotsGo(world, save, out, ids) {
  const mine = save.personnel, people = chosen(mine, ids); if (!people) return { problem: { kind: 'none' } }; const no = pays(save, out, 'wages', pilotsLeavingCost(world, people)); if (no) return no; mine.people = mine.people.filter((p) => !people.includes(p)); return {};
}
export function hireStaff(world, save, out, group, n, iata = null) {
  const mine = save.personnel; if (!whole(n) || (group === 'ground' && mine.ground[iata] === undefined)) return { problem: { kind: 'none' } };
  const no = pays(save, out, 'hiring', n * world.personnel.groups[group].joining); if (no) return no; if (group === 'ground') mine.ground[iata] += n; else mine[group] += n; return {};
}
// Maintenance planners cost what anyone in the office does to hire, and the same notice when they go.
export const plannerLeaving = (world, n) => n * world.personnel.noticeWeeks * world.personnel.planners.weekly;
export function setPlanners(world, save, out, n) {
  const mine = save.personnel, more = n - plannersIn(mine); if (!whole(n) || !more) return { problem: { kind: 'none' } }; const no = more > 0 ? pays(save, out, 'hiring', more * world.personnel.groups.office.joining) : pays(save, out, 'wages', plannerLeaving(world, -more)); if (no) return no; mine.planners = n; return {};
}
// key is an airport for ground staff.
export const leavingCost = (world, mine, group, n) => n * world.personnel.noticeWeeks * weeklyEach(world, mine, group);
export function letGo(world, save, out, group, n, key = null) {
  const mine = save.personnel, have = key ? mine[group][key] ?? 0 : mine[group]; if (!whole(n) || n > have) return { problem: { kind: 'none' } }; const no = pays(save, out, 'wages', leavingCost(world, mine, group, n)); if (no) return no;
  if (key) mine[group][key] -= n; else mine[group] -= n; return {};
}
// Your own people at an airport, or a contractor who is paid for every flight. Your own start with the number needed, so nothing leaves late.
export const ownStaffNeeded = (world, save, iata) => needOf(world, { ...save, personnel: { ...save.personnel, ground: { ...save.personnel.ground, [iata]: 0 } } }).ground[iata];
export function setHandling(world, save, out, iata, own) {
  const mine = save.personnel, n = ownStaffNeeded(world, save, iata);
  if (own) { if (mine.ground[iata] !== undefined) return {}; const no = pays(save, out, 'hiring', n * world.personnel.groups.ground.joining); if (no) return no; mine.ground = { ...mine.ground, [iata]: n }; }
  else { const done = letGo(world, save, out, 'ground', mine.ground[iata] ?? 0, iata); if (done.problem) return done; const { [iata]: _, ...rest } = mine.ground; mine.ground = rest; }
  mine.need = keptNeed(needOf(world, save)); return {};
}
export function setBase(world, save, out, iata, open) {
  const mine = save.personnel; if (iata === save.airline.home || !save.stations.some((s) => s.iata === iata)) return { problem: { kind: 'none' } };
  if (open && !isBase(save, iata)) { const no = pays(save, out, 'crew', world.personnel.bases.weekly, { airport: iata }); if (no) return no; mine.bases = [...mine.bases, iata]; } if (!open) mine.bases = mine.bases.filter((x) => x !== iata);
  mine.need = keptNeed(needOf(world, save)); return {};
}
// Training campuses: one at any airport you fly from, then classrooms, simulators for a licence, and a bigger building.
export function buildCampus(world, save, out, iata) {
  const mine = save.personnel; if (mine.campuses.some((c) => c.iata === iata) || !(iata === save.airline.home || save.stations.some((s) => s.iata === iata))) return { problem: { kind: 'none' } };
  const no = pays(save, out, 'training', world.personnel.training.campus.cost, { airport: iata }); if (no) return no; mine.campuses = [...mine.campuses, { id: mine.nextId++, iata, rooms: 0, big: false, simulators: [] }]; return {};
}
// what is 'room', 'simulator' or 'bigger'. A simulator needs a licence.
export function growCampus(world, save, out, id, what, rating = null) {
  const mine = save.personnel, c = mine.campuses.find((x) => x.id === id), price = world.personnel.training[what]?.cost, free = c && roomIn(world, c); if (!c || !price) return { problem: { kind: 'none' } };
  if (what === 'bigger' ? c.big : what === 'room' ? free.rooms < 1 : free.simulators < 1) return { problem: { kind: 'full' } }; if (what === 'simulator' && (!isRating(world, rating) || schoolOf(world, mine).simulators.has(rating))) return { problem: { kind: 'none' } };
  const no = pays(save, out, 'training', price, { airport: c.iata }); if (no) return no; const next = { ...c, ...(what === 'bigger' ? { big: true } : what === 'room' ? { rooms: c.rooms + 1 } : { simulators: [...c.simulators, rating] }) }; mine.campuses = mine.campuses.map((x) => (x === c ? next : x)); return {};
}
export const closeCampus = (mine, id) => { mine.campuses = mine.campuses.filter((c) => c.id !== id); };
// One standing order for each licence. Saving another for the same licence replaces it.
export function setStanding(world, mine, { rating, kind, count, on = true }) {
  if (!isRating(world, rating) || !['spare', 'weekly'].includes(kind) || !whole(count) || !count || count > world.personnel.standing.most) return { problem: { kind: 'none' } };
  const was = mine.standing.find((o) => o.rating === rating), next = { id: was?.id ?? mine.nextId++, rating, kind, count, on }; mine.standing = was ? mine.standing.map((o) => (o === was ? next : o)) : [...mine.standing, next]; return {};
}
export const dropStanding = (mine, id) => { mine.standing = mine.standing.filter((o) => o.id !== id); };
