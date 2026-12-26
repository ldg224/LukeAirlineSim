// Gates and terminals. What this can plug into is listed at the top of sim/systems.js, and the rules are in sim/gates.js.
import { WEEK } from '../clock.js';
import { airportOf } from '../demand.js';
import { gatesAt, holderOf, rentOf, ownShare } from '../gates.js';

const whole = Number.isInteger, due = (x, day) => day > x.since && !((day - x.since) % WEEK.length);
// Works out again how much flying uses your own gates, and puts flights back on sale where it changed.
function count(world, save, mine, out) {
  const places = new Set([...mine.list.map((x) => x.at), ...Object.keys(mine.share), ...(save.partnerships?.deals ?? []).filter((d) => d.kind === 'gate').map((d) => d.airport)]);
  for (const at of places) { const was = mine.share[at] ?? 0, is = ownShare(world, save, at, out.at); if (is) mine.share[at] = is; else delete mine.share[at]; if (is !== was) out.resell(...save.routes.filter((r) => r.ends.includes(at)).map((r) => r.id)); }
}

export const gates = {
  data: ['gates'],
  fill: (world, save, mine) => ({ list: [], nextId: 1, share: {}, ...mine }),
  usable: (world, mine) => whole(mine.nextId) && Array.isArray(mine.list) && mine.list.every((x) => whole(x.id) && gatesAt(world, x.at).some((g) => g.id === x.gate) && Number.isFinite(x.since) && Number.isFinite(x.weekly)) && Object.values(mine.share ?? {}).every(Number.isFinite),
  daily: (world, save, at, out) => { if (save.gates) count(world, save, save.gates, out); },
  changed: (world, save, what, out) => { if (save.gates && what.kind === 'week-started') count(world, save, save.gates, out); },
  bills: (world, save, at, day) => (save.gates?.list ?? []).filter((x) => due(x, day)).map((x) => ({ bill: 'gates', amount: x.weekly, airport: x.at })),
  sway(world, save, { from, to }) { const share = save.gates?.share ?? {}, ends = (share[from] ?? 0) + (share[to] ?? 0); return ends && airportOf(world, from).country === airportOf(world, to).country ? { pay: world.gates.worth * ends } : null; },
  notices: (world, save) => (save.gates?.list ?? []).filter((x) => !save.gates.share[x.at]).map((x) => ({ title: `Gate ${gatesAt(world, x.at).find((g) => g.id === x.gate).name} Is Not Used`, text: `You rent it at ${airportOf(world, x.at).city}, but no flight stops there.`, page: 'stations' })),
};

export function rentGate(world, save, mine, out, { at, gate }) {
  const g = gatesAt(world, at).find((x) => x.id === gate); if (!g || holderOf(world, at, g) !== 'offered' || mine.list.some((x) => x.at === at && x.gate === gate)) return { problem: { kind: 'gone' } };
  const weekly = rentOf(world, g); if (!out.canPay(weekly)) return { problem: { kind: 'cash', short: weekly - save.cash } };
  mine.list = [...mine.list, { id: mine.nextId++, at, gate, since: out.day, weekly }]; out.pay('gates', weekly, { airport: at }); count(world, save, mine, out); return { gate: g };
}
export function leaveGate(world, save, mine, out, id) {
  const x = mine.list.find((y) => y.id === id); if (!x) return { problem: { kind: 'gone' } }; if ((save.partnerships?.deals ?? []).some((d) => d.kind === 'gate' && d.lent && d.airport === x.at && d.gate === x.gate)) return { problem: { kind: 'lent' } };
  mine.list = mine.list.filter((y) => y !== x); count(world, save, mine, out); return { gate: x };
}
