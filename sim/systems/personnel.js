// Pilots, cabin crew, ground and office staff. What this can plug into is listed at the top of sim/systems.js.
import { DAY, WEEK } from '../clock.js';
import { chance } from '../chance.js';
import { airportOf } from '../demand.js';
import { daysSince } from '../live.js';
import { GROUPS, contractTurn, courseFor, flyingPay, headcount, hotelsWeekly, inTraining, isBase, joiningCost, keptNeed, lookingFor, moodTarget, needOf, pilotWeekly, placesFree, ratingOf, schoolOf, servingMood, shortOf, wagesWeekly, weeklyEach } from '../personnel.js';

const MINUTE = 60 * 1000, whole = (n) => Number.isInteger(n) && n >= 0, counts = (x) => x && typeof x === 'object' && Object.values(x).every(whole), cityOf = (world, iata) => airportOf(world, iata).city;
// The save keeps pilots by licence, ground staff by airport (an airport not listed uses a contractor), then cabin crew and office staff, everyone's pay and mood, crew bases, the pilot school and its courses.
// need is what the weeks being flown ask for, worked out every midnight. owed is what was hired at this midnight, so it is paid with the other bills.
export const personnel = {
  data: ['personnel'], replaces: ['crew'],
  fill(world, save, mine) {
    const rules = world.personnel, each = (v) => Object.fromEntries(GROUPS.map((g) => [g, v]));
    const made = { auto: true, pilots: {}, crew: 0, office: 0, ground: {}, bases: [], school: 0, courses: [], free: rules.free, hired: { week: 0, by: {} }, owed: [], nextId: 1, ...mine, pay: { ...each(rules.startPay), ...mine?.pay }, mood: { ...each(rules.mood.start), ...mine?.mood } };
    // An airline from before this page existed already has everyone it needs.
    if (!made.need) { made.need = keptNeed(needOf(world, { ...save, personnel: made })); made.pilots = { ...made.need.pilots }; made.crew = made.need.crew; made.office = made.need.office; } return made;
  },
  usable: (world, mine) => counts(mine.pilots) && counts(mine.ground) && whole(mine.crew) && whole(mine.office) && Object.keys(mine.pilots).every((r) => world.aircraftTypes.types.some((t) => (world.personnel.sameRating[t.family] ?? t.family) === r)) && Object.keys(mine.ground).every((i) => airportOf(world, i)) && Array.isArray(mine.bases) && Boolean(world.personnel.schools[mine.school ?? 0]) && Array.isArray(mine.courses ?? []) && (mine.courses ?? []).every((c) => whole(c.count) && Number.isFinite(c.readyAt)) && GROUPS.every((g) => !mine.pay?.[g] || world.personnel.pay.some((p) => p.id === mine.pay[g])) && GROUPS.every((g) => mine.mood?.[g] === undefined || Number.isFinite(mine.mood[g])),
  daily(world, save, at, out) {
    const mine = (save.personnel ??= personnel.fill(world, save)), { mood } = world.personnel, tone = () => Math.round(servingMood(mine) / mood.tellEvery), before = tone(); mine.owed = [];
    for (const c of mine.courses.filter((x) => x.readyAt <= at)) { mine.pilots[c.rating] = (mine.pilots[c.rating] ?? 0) + c.count; out.tell('trained', { rating: c.rating, count: c.count }); }
    mine.courses = mine.courses.filter((x) => x.readyAt > at); mine.need = keptNeed(needOf(world, save));
    for (const g of GROUPS) {
      const to = moodTarget(world, mine, g), step = Math.min(mood.aDay, Math.abs(to - mine.mood[g])); mine.mood[g] += Math.sign(to - mine.mood[g]) * step;
      if (mine.mood[g] < mood.leaveBelow && headcount(mine, g) && chance(`${save.seed}:leave:${g}:${out.day}`, world.chance) < mood.leaveChance) leave(world, mine, g, out);
    }
    if (mine.auto) hireMissing(world, save, at, out); if (tone() !== before) out.resell();
  },
  bills(world, save, at, day) {
    const mine = save.personnel; if (!mine) return []; const list = mine.owed.filter((x) => x.at === at).map(({ bill, amount }) => ({ bill, amount })); if (day <= 0 || day % WEEK.length) return list;
    const hotels = hotelsWeekly(world, save, mine.need.away), more = [['wages', wagesWeekly(world, mine)], ['crew', hotels + mine.bases.length * world.personnel.bases.weekly], ['training', schoolOf(world, mine).weekly]]; return [...list, ...more.filter(([, amount]) => amount > 0).map(([bill, amount]) => ({ bill, amount: Math.round(amount) }))];
  },
  // Flying pay goes with each flight, and so does a contractor on the ground.
  costs: (world, save, f) => ({ crew: flyingPay(world, save, f.craft, f.plane, f.hours), ...(save.personnel?.ground[f.from] === undefined ? { ground: contractTurn(world, f.craft.seats) } : {}) }),
  sway: (world, save) => { const { mood } = world.personnel; return { pay: 0, times: save.personnel ? 1 + ((Math.round(servingMood(save.personnel) / mood.tellEvery) * mood.tellEvery - mood.start) / mood.start) * mood.sway : 1 }; },
  holds(world, save, plane, f) {
    const mine = save.personnel, rules = world.personnel; if (!mine?.need || !f.seats) return null; const rating = ratingOf(world, plane), missing = (key, have, need) => chance(`${save.seed}:${key}:${f.id}`, world.chance) < shortOf(have, need);
    if (missing('pilots', mine.pilots[rating] ?? 0, mine.need.pilots[rating])) return { cancel: rules.why.pilots }; if (missing('crew', mine.crew, mine.need.crew)) return { cancel: rules.why.crew };
    const short = shortOf(mine.ground[f.from] ?? 0, mine.need.ground[f.from]); return short > 0 ? { until: f.leavesAt + Math.round(Math.min(rules.delay.most, short * rules.delay.perShortage)) * MINUTE, why: rules.why.ground } : null;
  },
  // Only for players who hire for themselves: a new week has to have the people to fly it.
  problems(world, save, { aircraft, legs }) {
    const mine = save.personnel; if (!mine || mine.auto) return []; const need = needOf(world, save, [...save.timetables.filter((t) => t.aircraft !== aircraft), { aircraft, legs, since: save.advancedTo }]), list = [];
    for (const [r, n] of Object.entries(need.pilots)) { const have = mine.pilots[r] ?? 0; if (n > have && n > (mine.need.pilots[r] ?? 0)) list.push({ title: 'Not Enough Pilots', text: `This week needs ${n} pilots for the ${r}, and you have ${have}. Hire or train more in Personnel.` }); }
    if (need.crew > mine.crew && need.crew > mine.need.crew) list.push({ title: 'Not Enough Cabin Crew', text: `This week needs ${need.crew} cabin crew, and you have ${mine.crew}. Hire more in Personnel.` }); return list;
  },
  notices(world, save) {
    const mine = save.personnel, list = []; if (!mine?.need) return list;
    for (const [r, n] of Object.entries(mine.need.pilots)) { const lack = n - (mine.pilots[r] ?? 0); if (lack > 0) list.push({ title: 'Too Few Pilots', text: `You are ${lack} short for the ${r}, so some flights will be cancelled.`, page: 'personnel' }); }
    if (mine.need.crew > mine.crew) list.push({ title: 'Too Few Cabin Crew', text: `You are ${mine.need.crew - mine.crew} short, so some flights will be cancelled.`, page: 'personnel' });
    for (const [iata, n] of Object.entries(mine.need.ground)) if (n > mine.ground[iata]) list.push({ title: 'Too Few Ground Staff', text: `You are ${n - mine.ground[iata]} short in ${cityOf(world, iata)}, so flights leave late.`, page: 'personnel' });
    for (const g of GROUPS) if (headcount(mine, g) && mine.mood[g] < world.personnel.mood.leaveBelow) list.push({ title: 'Unhappy Staff', text: `Your ${world.personnel.groups[g].name.toLowerCase()} are unhappy, and some may leave.`, page: 'personnel' }); return list;
  },
  tells: {
    hired: (world, save, n, fmt) => ({ title: 'New Staff', text: `${n.who.map((x) => (x.rating ? `${fmt.count(x.count, 'pilot', 'pilots')} for the ${x.rating}` : `${fmt.whole(x.count)} ${world.personnel.groups[x.group].name.toLowerCase()}${x.iata ? ` in ${cityOf(world, x.iata)}` : ''}`)).join(', ')} joined${n.cost ? `, costing ${fmt.money(n.cost)}` : ''}.`, page: 'personnel' }),
    trained: (world, save, n, fmt) => ({ title: 'Course Finished', text: `${fmt.count(n.count, 'pilot', 'pilots')} can now fly the ${n.rating}.`, page: 'personnel' }),
    left: (world, save, n, fmt) => ({ title: 'Staff Left', text: `${fmt.whole(n.count)} of your ${world.personnel.groups[n.group].name.toLowerCase()} left for another job. Better pay would help.`, page: 'personnel' }),
  },
};

function leave(world, mine, group, out) {
  const keyed = group === 'pilots' || group === 'ground', key = keyed ? Object.entries(mine[group]).sort((a, b) => b[1] - a[1])[0][0] : null, have = keyed ? mine[group][key] : mine[group], n = Math.ceil(have * world.personnel.mood.leaveShare); if (!n) return;
  if (keyed) mine[group][key] -= n; else mine[group] -= n; out.tell('left', { group, count: n });
}
function hireMissing(world, save, at, out) {
  const mine = save.personnel, who = [], owe = (bill, amount) => { const n = Math.round(amount), same = mine.owed.find((x) => x.bill === bill); if (n > 0) { if (same) same.amount += n; else mine.owed.push({ at, bill, amount: n }); } };
  for (const [rating, need] of Object.entries(mine.need.pilots)) {
    const lack = need - (mine.pilots[rating] ?? 0) - inTraining(mine, rating); if (lack <= 0) continue;
    const now = Math.min(lack, lookingFor(world, save, rating, out.day)); if (now) { owe('hiring', joiningCost(world, mine, rating, now)); join(mine, rating, now, out.day); who.push({ rating, count: now }); }
    const learn = Math.min(lack - now, placesFree(world, mine)); if (learn > 0) { const c = courseFor(world, mine, rating); owe('training', c.cost * learn); mine.courses.push({ id: mine.nextId++, rating, count: learn, readyAt: at + c.days * DAY }); }
  }
  for (const [group, key, need] of [['crew', null, mine.need.crew], ['office', null, mine.need.office], ...Object.entries(mine.need.ground).map(([iata, n]) => ['ground', iata, n])]) {
    const lack = need - (key ? mine.ground[key] : mine[group]); if (lack <= 0) continue; if (key) mine.ground[key] += lack; else mine[group] += lack; owe('hiring', lack * world.personnel.groups[group].joining); who.push({ group, count: lack, ...(key ? { iata: key } : {}) });
  }
  if (who.length) out.tell('hired', { who, cost: mine.owed.reduce((n, x) => n + x.amount, 0) });
}
function join(mine, rating, n, day) {
  const week = Math.floor(day / WEEK.length); if (mine.hired.week !== week) mine.hired = { week, by: {} };
  mine.hired.by[rating] = (mine.hired.by[rating] ?? 0) + n; mine.free = Math.max(0, mine.free - n); mine.pilots[rating] = (mine.pilots[rating] ?? 0) + n;
}

// For ctx.act('personnel', ...).
const pays = (save, out, bill, cost, details) => { if (!out.canPay(cost)) return { problem: { kind: 'cash', short: cost - save.cash } }; if (cost > 0) out.pay(bill, Math.round(cost), details); return null; };
export const setPay = (mine, group, id) => { mine.pay = { ...mine.pay, [group]: id }; };
export function hirePilots(world, save, out, rating, n, now) {
  const mine = save.personnel, day = daysSince(world, save, now); if (!whole(n) || !n || n > lookingFor(world, save, rating, day)) return { problem: { kind: 'none' } };
  const no = pays(save, out, 'hiring', joiningCost(world, mine, rating, n)); if (no) return no; join(mine, rating, n, day); return {};
}
// Teaches new pilots, or ones who fly something else now.
export function trainPilots(world, save, out, rating, n, now, from = null) {
  const mine = save.personnel, c = courseFor(world, mine, rating); if (!whole(n) || !n || n > placesFree(world, mine)) return { problem: { kind: 'places' } }; if (from && (from === rating || (mine.pilots[from] ?? 0) < n)) return { problem: { kind: 'none' } };
  const no = pays(save, out, 'training', c.cost * n); if (no) return no; if (from) mine.pilots[from] -= n; mine.courses.push({ id: mine.nextId++, rating, count: n, readyAt: now + c.days * DAY }); return {};
}
export function hireStaff(world, save, out, group, n, iata = null) {
  const mine = save.personnel; if (!whole(n) || (group === 'ground' && mine.ground[iata] === undefined)) return { problem: { kind: 'none' } };
  const no = pays(save, out, 'hiring', n * world.personnel.groups[group].joining); if (no) return no; if (group === 'ground') mine.ground[iata] += n; else mine[group] += n; return {};
}
// key is a licence for pilots and an airport for ground staff.
export const leavingCost = (world, mine, group, n, key = null) => n * world.personnel.noticeWeeks * (group === 'pilots' ? pilotWeekly(world, mine, key) : weeklyEach(world, mine, group));
export function letGo(world, save, out, group, n, key = null) {
  const mine = save.personnel, have = key ? mine[group][key] ?? 0 : mine[group]; if (!whole(n) || n > have) return { problem: { kind: 'none' } }; const no = pays(save, out, 'wages', leavingCost(world, mine, group, n, key)); if (no) return no;
  if (key) mine[group][key] -= n; else mine[group] -= n; if (group === 'pilots' && !mine.pilots[key]) delete mine.pilots[key]; return {};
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
export function growSchool(world, save, out) {
  const mine = save.personnel, next = world.personnel.schools[mine.school + 1]; if (!next) return { problem: { kind: 'none' } }; const no = pays(save, out, 'training', next.cost); if (no) return no; mine.school += 1; return {};
}
