// Deals with other airlines. What this can plug into is listed at the top of sim/systems.js.
import { airlineOf } from '../airlines.js';
import { airportOf, routeId } from '../demand.js';
import { localAt } from '../clock.js';
import { allies, chanceOf, answerFor, feedTimes, commissionFrom, regionalWeek, isWeekDay, flightsAt } from '../partnerships.js';
import { gatesAt } from '../gates.js';
import { loungeFacts } from '../lounges.js';
import { recount } from './lounges.js';

const whole = Number.isInteger, real = Number.isFinite, today = (world, save, at) => localAt(at, airportOf(world, save.airline.home).zone).day;
export const KINDS = { interline: 'partnerships', codeshare: 'codeshares', regional: 'regional', lounge: 'lounge-deals', host: 'lounge-deals', gate: 'gate-deals' };
const wide = ['interline', 'codeshare'], sameDeal = (a, b) => a.airline === b.airline && (a.kind === b.kind || (wide.includes(a.kind) && wide.includes(b.kind))) && a.at === b.at && a.lounge === b.lounge && a.from === b.from && a.to === b.to && a.airport === b.airport && a.gate === b.gate && Boolean(a.lent) === Boolean(b.lent);
const overlap = (a, b) => a.from < b.until && b.from < a.until, holds = (save, d) => save.gates?.list.some((x) => x.at === d.airport && x.gate === d.gate);
export const signingFor = ({ partnerships: rules }, ask) => (rules.kinds[ask.kind]?.signing ?? (ask.kind === 'regional' ? rules.regional.signing : ask.kind === 'lounge' ? rules.lounges.signing : 0)) * (ask.generous ? rules.generous.times : 1);
// What a deal costs in one week.
export const weeklyFor = (world, save, d, day) => (world.partnerships.kinds[d.kind] ? world.partnerships.kinds[d.kind].weekly : d.kind === 'regional' ? regionalWeek(world, save, d, day).pays : d.kind === 'gate' && !d.lent ? d.weekly : 0);
export const incomeFor = (world, save, d, day) => (d.kind === 'codeshare' ? commissionFrom(world, save, d.airline, day) : d.kind === 'regional' ? regionalWeek(world, save, d, day).sales : d.kind === 'host' ? d.guests * hostKeeps(world, save.lounges?.list.find((x) => x.id === d.lounge)) : d.kind === 'gate' && d.lent ? d.weekly : 0);
// What is left of a visiting guest's fee after their food and drink.
export const hostKeeps = (world, lounge) => (lounge ? Math.max(0, world.partnerships.lounges.hostPays - loungeFacts(world, lounge).perGuest * world.economy.costTimes.service) : 0);

export const partnerships = {
  data: ['partnerships', 'alliances', 'airlines'],
  // asks are waiting for an answer. refused remembers who said no and when they can be asked again.
  fill: (world, save, mine) => ({ deals: [], asks: [], refused: [], nextId: 1, ...mine }),
  usable: (world, mine) => whole(mine.nextId) && [mine.deals, mine.asks, mine.refused].every((l) => Array.isArray(l) && l.every((x) => x.kind in KINDS && Boolean(airlineOf(world, x.airline)))) && mine.deals.every((d) => whole(d.since) && (d.kind !== 'regional' || (Boolean(airportOf(world, d.from)) && Boolean(airportOf(world, d.to)) && whole(d.flights))) && (d.kind !== 'host' || real(d.guests)) && (d.kind !== 'gate' || (gatesAt(world, d.airport).some((g) => g.id === d.gate) && real(d.weekly) && [d.hours?.from, d.hours?.until].every((x) => typeof x === 'string')))),
  sway: (world, save, { from, to, day }) => ({ times: feedTimes(world, save, from, to, day) }),
  daily(world, save, at, out) {
    const mine = save.partnerships; if (!mine) return; const day = today(world, save, at); let changed = false;
    mine.refused = mine.refused.filter((r) => r.again > out.day);
    for (const ask of mine.asks.filter((a) => a.answers <= out.day)) {
      // A codeshare takes the place of an interline deal with the same airline.
      mine.asks = mine.asks.filter((a) => a !== ask); const { answers, yes, ...deal } = ask, cost = signingFor(world, ask), can = out.canPay(cost); if (yes && ask.lent && !holds(save, ask)) { out.tell('gone', { airline: ask.airline, deal: ask.kind }); continue; }
      if (yes && can) { delete deal.generous; mine.deals = mine.deals.filter((d) => !(d.airline === deal.airline && wide.includes(d.kind) && wide.includes(deal.kind))); mine.deals.push({ ...deal, since: out.day }); if (cost) out.pay('partners', cost); changed = true; const l = save.lounges?.list.find((x) => x.id === deal.lounge); if (l) recount(world, save, l); }
      else if (!yes) mine.refused.push({ kind: ask.kind, airline: ask.airline, again: out.day + world.partnerships.askAgainDays, ...(ask.at && { at: ask.at }), ...(ask.lounge && { lounge: ask.lounge }), ...(ask.from && { from: ask.from, to: ask.to }), ...(ask.gate && { airport: ask.airport, gate: ask.gate, lent: Boolean(ask.lent) }) });
      out.tell(yes ? (can ? 'agreed' : 'unpaid') : 'refused', { airline: ask.airline, deal: ask.kind });
    }
    // Once the airline flies a route itself, nobody else flies it for us.
    for (const d of mine.deals.filter((x) => x.kind === 'regional' && save.routes.some((r) => r.id === routeId(x.from, x.to)))) { mine.deals = mine.deals.filter((x) => x !== d); out.tell('replaced', { airline: d.airline, deal: d.kind }); }
    // A deal's money for the week goes in on the same day its bill goes out.
    for (const d of mine.deals) if (isWeekDay(d.since, out.day)) {
      const income = incomeFor(world, save, d, day); if (income > 0) out.receive('partners', income);
      if (d.kind === 'host') { const l = save.lounges?.list.find((x) => x.id === d.lounge); if (!l) { mine.deals = mine.deals.filter((x) => x !== d); out.tell('ended', { airline: d.airline, deal: d.kind }); } }
    }
    if (changed) out.resell();
  },
  bills: (world, save, at, day) => (save.partnerships?.deals ?? []).filter((d) => isWeekDay(d.since, day)).map((d) => ({ bill: 'partners', amount: weeklyFor(world, save, d, today(world, save, at)) })).filter((b) => b.amount),
  tells: Object.fromEntries([['agreed', 'Said Yes', 'has agreed to your deal. It starts today.'], ['refused', 'Said No', "doesn't want this deal now. You can ask again in a few weeks."], ['unpaid', 'Deal Not Signed', "agreed, but there wasn't enough cash to sign."], ['ended', 'Deal Ended', 'has stopped using your lounge, because it closed.'], ['replaced', 'Deal Ended', 'has stopped flying a route for you, because you fly it yourself now.'], ['gone', 'Deal Not Started', 'agreed to use your gate, but you had already given it up.']].map(([kind, title, text]) => [kind, (world, save, note) => { const { name } = airlineOf(world, note.airline); return { title: `${name}: ${title}`, text: `${name} ${text}`, page: KINDS[note.deal] }; }])),
};
// Why a deal can't be asked for, or null. ask is { kind, airline, ... }.
export function askProblem(world, save, ask) {
  const mine = save.partnerships, all = [...mine.deals, ...mine.asks].filter((d) => ask.kind === 'gate' && d.kind === 'gate' && d.airport === ask.airport && d.gate === ask.gate);
  if (ask.lent && !holds(save, ask)) return 'gate'; if (ask.lent && all.some((d) => d.lent && overlap(d.hours, ask.hours))) return 'clash';
  if (!ask.lent && mine.deals.some((d) => sameDeal(d, ask) && !(d.kind === 'interline' && ask.kind === 'codeshare'))) return 'have'; if (!ask.lent && mine.asks.some((a) => sameDeal(a, ask))) return 'waiting'; if (mine.refused.some((r) => sameDeal(r, ask) && r.kind === ask.kind)) return 'refused';
  if (ask.kind === 'interline' && allies(world, save).includes(ask.airline)) return 'ally';
  if (ask.kind === 'regional' && save.routes.some((r) => r.id === routeId(ask.from, ask.to))) return 'own';
  if (ask.kind === 'regional' && mine.deals.filter((d) => d.kind === 'regional').length >= world.partnerships.regional.most) return 'most'; return save.cash < signingFor(world, ask) ? 'cash' : null;
}
export const guestsOf = (world, save, airline, iata, day) => Math.round(flightsAt(world, save, airline, iata, day) * world.partnerships.lounges.guestsPerFlight);
export function propose(world, save, mine, out, ask, day) {
  const problem = askProblem(world, save, ask); if (problem) return { problem: { kind: problem } };
  const { percent } = chanceOf(world, save, { ...ask, day }), { wait, yes } = answerFor(world, save, `${ask.kind} ${ask.airline} ${ask.at ?? ask.lounge ?? ask.gate ?? `${ask.from} ${ask.to}`} ${out.day}`, percent, world.partnerships.answerDays), more = ask.kind === 'host' ? { guests: guestsOf(world, save, ask.airline, save.lounges.list.find((x) => x.id === ask.lounge).at, day) } : {};
  mine.asks.push({ ...ask, ...more, id: mine.nextId, answers: out.day + wait, yes }); mine.nextId += 1; return {};
}
export function endDeal(world, save, mine, out, id) { const d = mine.deals.find((x) => x.id === id); mine.deals = mine.deals.filter((x) => x !== d); const l = save.lounges?.list.find((x) => x.id === d?.lounge); if (l) recount(world, save, l); out.resell(); }
