// Gates and terminals. What this can plug into is listed at the top of sim/systems.js, and the rules are in sim/gates.js.
import { DAY, WEEK } from '../clock.js';
import { airportOf } from '../demand.js';
import { gatesAt, gateKey, gatePlan, gatesHeld, holderOf, minimumUse, mostGates, pickKey, refundable, rentOf, ownShare, useOf } from '../gates.js';
import { refMonday } from '../timetable.js';

const whole = Number.isInteger, due = (x, day) => day > x.since && !((day - x.since) % WEEK.length);
// Works out again how much flying uses your own gates, and puts flights back on sale where it changed.
function count(world, save, mine, out) {
  const places = new Set([...mine.list.map((x) => x.at), ...Object.keys(mine.share), ...(save.partnerships?.deals ?? []).filter((d) => d.kind === 'gate').map((d) => d.airport)]);
  for (const at of places) { const was = mine.share[at] ?? 0, is = ownShare(world, save, at, out.at); if (is) mine.share[at] = is; else delete mine.share[at]; if (is !== was) out.resell(...save.routes.filter((r) => r.ends.includes(at)).map((r) => r.id)); }
}

const isLent = (save, x) => (save.partnerships?.deals ?? []).some((d) => d.kind === 'gate' && d.lent && d.airport === x.at && d.gate === x.gate), nameOf = (world, at, id) => gatesAt(world, at).find((g) => g.id === id)?.name ?? id;
const drop = (mine, x) => { mine.list = mine.list.filter((y) => y.id !== x.id); const key = gateKey(x.at, x.gate); if (mine.moved[key]) mine.moved[key] = 'offered'; };

export const gates = {
  data: ['gates', 'gate-plans'],
  // moved is who has a gate that changed hands: 'you', another airline, or 'offered' once it goes back to the airport.
  // picks, order and near are how the player wants gates handed out: see gatePlan in sim/gates.js. A gate's short is the day it was first used too little.
  fill: (world, save, mine) => ({ list: [], nextId: 1, share: {}, moved: {}, picks: {}, order: {}, near: {}, ...mine }),
  usable: (world, mine) => whole(mine.nextId) && Array.isArray(mine.list) && mine.list.every((x) => whole(x.id) && gatesAt(world, x.at).some((g) => g.id === x.gate) && Number.isFinite(x.since) && Number.isFinite(x.weekly)) && Object.values(mine.share ?? {}).every(Number.isFinite) && ['picks', 'order', 'near'].every((key) => Object.values(mine[key] ?? {}).every((x) => typeof x === 'string')),
  daily(world, save, at, out) {
    const mine = save.gates; if (!mine) return; const { graceDays, warnDays } = world.gates, plans = new Map(), planOf = (iata) => { if (!plans.has(iata)) plans.set(iata, gatePlan(world, save, iata, refMonday(at) * DAY)); return plans.get(iata); }, lost = [];
    for (const x of mine.list) {
      const { short, ...rest } = x, need = minimumUse(world, save, x.at); if (out.day - x.since < graceDays || useOf(world, save, planOf(x.at), x) >= need) { if (short !== undefined) mine.list = mine.list.map((y) => (y.id === x.id ? rest : y)); continue; }
      if (short === undefined) { mine.list = mine.list.map((y) => (y.id === x.id ? { ...x, short: out.day } : y)); out.tell('short', { place: x.at, gate: x.gate, need }); } else if (out.day - short >= warnDays && !isLent(save, x)) { lost.push(x.id); out.tell('lost', { place: x.at, gate: x.gate }); }
    }
    for (const x of mine.list.filter((y) => lost.includes(y.id))) drop(mine, x); count(world, save, mine, out);
  },
  changed: (world, save, what, out) => { if (save.gates && what.kind === 'week-started') count(world, save, save.gates, out); },
  bills: (world, save, at, day) => (save.gates?.list ?? []).filter((x) => due(x, day)).map((x) => ({ bill: 'gates', amount: x.weekly, airport: x.at })),
  sway(world, save, { from, to }) { const share = save.gates?.share ?? {}, ends = (share[from] ?? 0) + (share[to] ?? 0); return ends && airportOf(world, from).country === airportOf(world, to).country ? { pay: world.gates.worth * ends } : null; },
  notices: (world, save) => (save.gates?.list ?? []).filter((x) => !save.gates.share[x.at]).map((x) => ({ title: `Gate ${nameOf(world, x.at, x.gate)} Is Not Used`, text: `You rent it at ${airportOf(world, x.at).city}, but no flight stops there.`, page: 'stations' })),
  tells: {
    short: (world, save, x, fmt) => ({ title: `Use Gate ${nameOf(world, x.place, x.gate)} or Lose It`, text: `${airportOf(world, x.place).city} wants its rented gates used at least ${fmt.percent(x.need)} of the day. You have ${fmt.whole(world.gates.warnDays)} days to use it more.`, page: 'stations' }),
    lost: (world, save, x) => ({ title: `Gate ${nameOf(world, x.place, x.gate)} Is Gone`, text: `${airportOf(world, x.place).city} took it back because it was used too little. The rent has stopped.`, page: 'stations' }),
    taken: (world, save, x) => ({ title: `Gate ${nameOf(world, x.place, x.gate)} Is Another Airline’s`, text: `They rented it at ${airportOf(world, x.place).city} before you did. You have the last week’s rent back, and can rent another gate there.`, page: 'stations' }),
  },
};

export function rentGate(world, save, mine, out, { at, gate }) {
  const g = gatesAt(world, at).find((x) => x.id === gate); if (!g || holderOf(world, at, g, save) !== 'offered' || mine.list.some((x) => x.at === at && x.gate === gate)) return { problem: { kind: 'gone' } };
  if (gatesHeld(save, at) >= mostGates(world, save, at)) return { problem: { kind: 'most' } };
  const weekly = rentOf(world, g); if (!out.canPay(weekly)) return { problem: { kind: 'cash', short: weekly - save.cash } };
  mine.list = [...mine.list, { id: mine.nextId++, at, gate, since: out.day, weekly, paidAt: out.at }]; out.pay('gates', weekly, { airport: at }); count(world, save, mine, out); return { gate: g };
}
export function leaveGate(world, save, mine, out, id) {
  const x = mine.list.find((y) => y.id === id); if (!x) return { problem: { kind: 'gone' } }; if (isLent(save, x)) return { problem: { kind: 'lent' } };
  const back = refundable(world, x, out.at); drop(mine, x); if (back) out.receive('gates', x.weekly, { airport: x.at }); count(world, save, mine, out); return { gate: x, back };
}
// Another player turned out to have it first: the last week's rent comes back.
export function loseGate(world, save, mine, out, id) { const x = mine.list.find((y) => y.id === id); if (!x) return { problem: { kind: 'gone' } }; drop(mine, x); out.receive('gates', x.weekly, { airport: x.at }); out.tell('taken', { place: x.at, gate: x.gate }); count(world, save, mine, out); return {}; }
// A lease that changes hands. takes and gives are gate ids: one, the other or both.
export function moveGate(world, save, mine, out, { airport: at, airline, takes, gives }) {
  if (gives) { mine.list = mine.list.filter((x) => !(x.at === at && x.gate === gives)); mine.moved[gateKey(at, gives)] = airline; }
  if (takes) { const weekly = rentOf(world, gatesAt(world, at).find((g) => g.id === takes)); mine.list = [...mine.list, { id: mine.nextId++, at, gate: takes, since: out.day, weekly }]; mine.moved[gateKey(at, takes)] = 'you'; if (!gives) out.pay('gates', weekly, { airport: at }); }
  count(world, save, mine, out);
}
// How gates are handed out at one airport: a gate for one landing flight (null for automatic), whose aircraft get your own gates first, or the terminal to try first.
export function setGates(world, save, mine, out, iata, { n, gate, order, near }) {
  const put = (key, id, value) => { const { [id]: gone, ...rest } = mine[key]; mine[key] = value ? { ...rest, [id]: value } : rest; };
  if (n !== undefined) put('picks', pickKey(iata, n), gate); if (order !== undefined) put('order', iata, order === 'time' ? null : order); if (near !== undefined) put('near', iata, near); count(world, save, mine, out); return {};
}

// Stations. One opens by itself with the first flight, or ahead of time, so you can get a gate or a hangar ready. Nothing is owed until something flies there.
export function openStation(world, save, out, iata) { if (!airportOf(world, iata) || save.stations.some((s) => s.iata === iata)) return { problem: { kind: 'gone' } }; save.stations = [...save.stations, { iata, openedAt: out.at }]; return {}; }
// What keeps a station open, by page: it can only close once nothing of yours is left there.
export function inUseAt(world, save, iata) {
  const here = (list) => (list ?? []).filter((x) => x.at === iata).length, flies = (x) => x.from === iata || x.to === iata, all = { home: save.airline.home === iata ? 1 : 0, schedules: save.timetables.filter((t) => t.legs.some((x) => x.days.length && flies(x))).length, 'operating-flights': save.flights.filter((f) => !f.landed && flies(f)).length, stations: here(save.gates?.list), 'slot-holdings': here(save.slots?.list), lounges: here(save.lounges?.list), maintenance: (save.maintenance?.hangars ?? []).filter((h) => h.iata === iata || h.at === iata).length, personnel: (save.personnel?.bases.includes(iata) ? 1 : 0) + (save.personnel?.ground[iata] !== undefined ? 1 : 0), partnerships: (save.partnerships?.deals ?? []).filter((d) => d.airport === iata || d.at === iata).length };
  return Object.entries(all).filter(([, n]) => n).map(([what, count]) => ({ what, count }));
}
export function closeStation(world, save, out, iata) { if (inUseAt(world, save, iata).length) return { problem: { kind: 'used' } }; save.stations = save.stations.filter((s) => s.iata !== iata); return {}; }
