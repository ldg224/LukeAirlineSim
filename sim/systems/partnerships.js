// Deals with other airlines. What this can plug into is listed at the top of sim/systems.js.
import { airlineOf } from '../airlines.js';
import { airportOf, routeId } from '../demand.js';
import { localAt, WEEK } from '../clock.js';
import { chance } from '../chance.js';
import { allies, chanceOf, answerFor, feedTimes, commissionFrom, commissionTo, regionalWeek, isWeekDay, flightsAt, flyingFor, flightPay, gatePrice, gateWorth } from '../partnerships.js';
import { gatesAt, holderOf, rentOf, gateUse, gatePlan, clash, hoursAWeek, windowsOf } from '../gates.js';
import { loungeFacts } from '../lounges.js';
import { recount } from './lounges.js';
import { moveGate } from './gates.js';
import { airlinesNow, isLiving, planesOf } from '../living.js';
import { inShared } from '../living-skies.js';
import { leadOf, moreFor, remember, rivalFor, wishFor, wishKind } from '../wishes.js';

const whole = Number.isInteger, real = Number.isFinite, today = (world, save, at) => localAt(at, airportOf(world, save.airline.home).zone).day;
export const KINDS = { interline: 'partnerships', codeshare: 'codeshares', regional: 'regional', flying: 'regional', lounge: 'lounge-deals', host: 'lounge-deals', gate: 'gate-deals', swap: 'gate-deals' };
const wide = ['interline', 'codeshare'], sameDeal = (a, b) => a.airline === b.airline && (a.kind === b.kind || (wide.includes(a.kind) && wide.includes(b.kind))) && ['at', 'lounge', 'from', 'to', 'airport', 'gate', 'takes', 'gives'].every((k) => (a[k] ?? null) === (b[k] ?? null)) && Boolean(a.lent) === Boolean(b.lent);
const holds = (save, airport, gate) => save.gates?.list.some((x) => x.at === airport && x.gate === gate), lentOut = (save, airport, gate) => save.partnerships.deals.some((d) => d.kind === 'gate' && d.lent && d.airport === airport && d.gate === gate);
// What signing costs us. An airline that came to us pays its own costs.
export const signingFor = ({ partnerships: rules }, ask) => (ask.theirs ? 0 : ask.kind === 'swap' ? Math.max(0, ask.money ?? 0) : (rules.kinds[ask.kind]?.signing ?? (ask.kind === 'regional' ? rules.regional.signing : ask.kind === 'lounge' ? rules.lounges.signing : 0)) * (ask.generous ? rules.generous.times : 1));
// What a deal costs in one week. One is free to run when the other airline pays the fee.
export const weeklyFor = (world, save, d, day) => (world.partnerships.kinds[d.kind] ? (d.free ? 0 : world.partnerships.kinds[d.kind].weekly) + (d.kind === 'codeshare' ? commissionTo(world, save, d, day) : 0) : d.kind === 'regional' ? regionalWeek(world, save, d, day).pays : d.kind === 'gate' && !d.lent ? d.weekly : 0);
export const incomeFor = (world, save, d, day) => (d.kind === 'codeshare' ? commissionFrom(world, save, d.airline, day, d) : d.kind === 'regional' ? regionalWeek(world, save, d, day).sales : d.kind === 'host' ? d.guests * hostKeeps(world, save.lounges?.list.find((x) => x.id === d.lounge), d.fee) : d.kind === 'gate' && d.lent ? d.weekly : 0);
// What is left of a visiting guest's fee after their food and drink. A fee below that costs us money.
export const hostKeeps = (world, lounge, fee) => { if (!lounge) return 0; const left = (fee ?? world.partnerships.lounges.hostPays) - loungeFacts(world, lounge).perGuest * world.economy.costTimes.service; return fee === undefined ? Math.max(0, left) : left; };

// Keeps a deal that is over, or never was, for the History list. why is withdrawn, refused, turnedDown, lapsed, goodbye, ended, finished, closed, unpaid or done.
function file(world, mine, d, why, day) { const { yes, answers, because, urgency, more, ...deal } = d; mine.past = [{ ...deal, why, closed: day }, ...mine.past].slice(0, world.partnerships.pastKept); }
// Whatever a deal rests on may be gone by the time it starts.
const standing = (world, save, d) => (d.lent ? holds(save, d.airport, d.gate) : d.kind === 'swap' ? (!d.gives || (holds(save, d.airport, d.gives) && !lentOut(save, d.airport, d.gives))) && (!d.takes || holderOf(world, d.airport, gatesAt(world, d.airport).find((g) => g.id === d.takes), save) === d.airline) : ['regional', 'flying'].includes(d.kind) ? !save.routes.some((r) => r.id === routeId(d.from, d.to)) : d.kind === 'host' ? save.lounges.list.some((x) => x.id === d.lounge) : true);
function begin(world, save, mine, out, d) {
  if (d.kind === 'swap') { moveGate(world, save, save.gates, out, d); mine.deals = mine.deals.filter((x) => { const own = x.kind === 'gate' && !x.lent && x.airport === d.airport && x.gate === d.takes; if (own) file(world, mine, x, 'ended', out.day); return !own; }); if ((d.money ?? 0) < 0) out.receive('partners', -d.money); file(world, mine, d, 'done', out.day); return; }
  // A codeshare takes the place of an interline deal with the same airline.
  for (const old of mine.deals.filter((x) => x.airline === d.airline && wide.includes(x.kind) && wide.includes(d.kind))) { mine.deals = mine.deals.filter((x) => x !== old); file(world, mine, old, 'ended', out.day); }
  mine.deals.push({ ...d, since: out.day }); const l = save.lounges?.list.find((x) => x.id === d.lounge); if (l) recount(world, save, l);
}
// Both sides have agreed: pay to sign, then start today or on the date chosen.
function sign(world, save, mine, out, d) {
  const cost = signingFor(world, d), { generous, ...deal } = d; if (!out.canPay(cost)) return 'unpaid'; if (cost) out.pay('partners', cost);
  if (d.begins > out.day) mine.signed.push(deal); else begin(world, save, mine, out, deal); return 'agreed';
}

// After The Great Reset an airline asks when it needs something, and says why.
function comeWishing(world, save, mine, out, day) {
  const wish = wishFor(world, save, day, out.at); if (!wish) return; const { airline, kind } = wish;
  mine.offers.push({ ...wish, theirs: true, id: mine.nextId, until: out.day + world.wishes.answerDays }); mine.wished = { ...mine.wished, [airline]: day }; out.tell('wish', { airline, deal: kind, offer: mine.nextId, because: wish.because }); mine.nextId += 1;
}
// What happens once the player has said no, or nothing at all.
function turnedAway(world, save, mine, out, offer, how, day) {
  if (!isLiving(save) || !offer.because) return; remember(world, save, mine, offer.airline, how, day); const { days, kept } = world.wishes.rivals, rival = rivalFor(world, save, offer, day); if (!rival) return;
  mine.rivals = [{ airline: offer.airline, with: rival, kind: offer.kind, at: offer.because.facts.airport, day, until: day + days }, ...(mine.rivals ?? [])].slice(0, kept); out.tell('rival', { airline: offer.airline, with: rival, deal: offer.kind });
}
// An airline that has closed takes its deals with it. New owners start afresh, without its feelings.
function closedDown(world, save, mine, out) {
  const open = new Set(airlinesNow(world, save)), gone = (x) => !open.has(x.airline), told = new Set(); let ended = false;
  for (const list of ['deals', 'signed', 'asks', 'offers']) for (const d of mine[list].filter(gone)) {
    mine[list] = mine[list].filter((x) => x !== d); file(world, mine, d, 'closed', out.day); if (list === 'deals') { ended = true; const l = save.lounges?.list.find((x) => x.id === d.lounge); if (l) recount(world, save, l); } if (list !== 'offers' && !told.has(d.airline)) { told.add(d.airline); out.tell('closed', { airline: d.airline, deal: d.kind }); }
  }
  if (mine.rivals) mine.rivals = mine.rivals.filter((x) => open.has(x.airline) && open.has(x.with)); for (const key of ['feelings', 'wished']) if (mine[key]) mine[key] = Object.fromEntries(Object.entries(mine[key]).filter(([id]) => open.has(id)));
  return ended;
}

// Another airline asks us for a deal now and then: one it would have said yes to itself.
function comeAsking(world, save, mine, out, day) {
  const { offers: rules, lounges, commission, gates: hours } = world.partnerships, luck = (what) => chance(`${save.seed}:offer-${what}:${out.day}`, world.chance), pick = (list, what) => list[Math.floor(luck(what) * list.length)];
  if (!save.routes.length || mine.offers.length >= rules.most || luck('comes') >= rules.chance) return;
  const ends = [...new Set(save.routes.flatMap((r) => r.ends))], meets = world.airlines.airlines.filter((a) => ends.some((x) => flightsAt(world, save, a.id, x, day))), lounge = pick((save.lounges?.list ?? []).filter((x) => x.open), 'lounge'), gate = pick((save.gates?.list ?? []).filter((x) => !lentOut(save, x.at, x.gate)), 'gate');
  const kind = pick(['interline', 'codeshare', ...(lounge ? ['host'] : []), ...(gate ? ['gate'] : [])], 'kind'), at = kind === 'host' ? lounge.at : kind === 'gate' ? gate.at : null, who = meets.filter((a) => !at || flightsAt(world, save, a.id, at, day));
  const askFrom = (airline) => {
    if (kind === 'codeshare') return { kind, airline, commission: commission.standard }; if (kind === 'interline') return { kind, airline };
    if (kind === 'host') return { kind, airline, lounge: lounge.id, fee: lounges.hostPays, guests: guestsOf(world, save, airline, at, day) };
    const free = gateUse(world, gatePlan(world, save, at, out.at), gate.gate).freeHoursADay, length = hours.lengths.findLast((n) => n <= free); if (!length) return null; const clock = (h) => `${String(h).padStart(2, '0')}:00`;
    return { kind, lent: true, airline, airport: at, gate: gate.gate, windows: [{ days: WEEK, from: clock(hours.startAt), until: clock(hours.startAt + length) }], weekly: gatePrice(world, gate.weekly, length, true) };
  };
  const keen = who.map((a) => askFrom(a.id)).filter((ask) => ask && !mine.offers.some((o) => sameDeal(o, ask)) && !askProblem(world, save, { ...ask, theirs: true }) && chanceOf(world, save, { ...ask, day }).percent >= rules.least), ask = pick(keen, 'who'); if (!ask) return;
  mine.offers.push({ ...ask, theirs: true, id: mine.nextId++, until: out.day + rules.answerDays }); out.tell('offer', { airline: ask.airline, deal: ask.kind });
}

const isDeal = (world, x) => x.kind in KINDS && Boolean(airlineOf(world, x.airline)), clockText = (x) => typeof x === 'string' && /^\d\d:\d\d$/.test(x), isGate = (world, at, id) => gatesAt(world, at).some((g) => g.id === id);
function isSound(world, d) {
  if (!isDeal(world, d) || ![d.begins, d.ends].every((x) => x === undefined || whole(x)) || ![d.commission, d.pay, d.fee, d.limit, d.money].every((x) => x === undefined || real(x))) return false;
  if (['regional', 'flying'].includes(d.kind)) return Boolean(airportOf(world, d.from)) && Boolean(airportOf(world, d.to)) && whole(d.flights);
  if (d.kind === 'swap') return [d.takes, d.gives].some(Boolean) && [d.takes, d.gives].every((x) => !x || isGate(world, d.airport, x));
  if (d.kind === 'gate') return isGate(world, d.airport, d.gate) && real(d.weekly) && (d.windows ?? (d.hours ? [{ days: WEEK, ...d.hours }] : [])).length > 0 && windowsOf(d).every((w) => Array.isArray(w.days) && w.days.every((x) => WEEK.includes(x)) && clockText(w.from) && clockText(w.until));
  return true;
}

export const partnerships = {
  data: ['partnerships', 'alliances', 'airlines', 'wishes'],
  // asks wait for their answer, offers for ours. signed holds deals that start on a later date, past those that are over. refused remembers who said no and when they can be asked again.
  fill: (world, save, mine) => ({ deals: [], asks: [], refused: [], offers: [], signed: [], past: [], nextId: 1, ...mine }),
  usable: (world, mine) => { const list = (l) => l === undefined || Array.isArray(l); return whole(mine.nextId) && [mine.deals, mine.asks, mine.refused].every(Array.isArray) && [mine.offers, mine.signed, mine.past].every(list) && mine.refused.every((x) => isDeal(world, x)) && [mine.deals, mine.asks, mine.offers, mine.signed, mine.past].flatMap((l) => l ?? []).every((x) => isSound(world, x)) && mine.deals.every((d) => whole(d.since) && (d.kind !== 'host' || real(d.guests))) && Object.values(mine.feelings ?? {}).every((f) => real(f.points) && whole(f.day) && Array.isArray(f.why)) && Object.values(mine.wished ?? {}).every(whole) && list(mine.rivals) && (mine.rivals ?? []).every((x) => isDeal(world, x) && Boolean(airlineOf(world, x.with)) && whole(x.until)); },
  // Partners' passengers choose our flights over other airlines'. After The Great Reset, where we are often alone on a route, they are people of their own on top of everyone else.
  sway: (world, save, { from, to, day }) => (isLiving(save) ? null : { times: feedTimes(world, save, from, to, day) }),
  // On a route we fly for someone else, they sell the seats and pay us for each flight.
  market: (world, save, market, { from, to, day }) => (flyingFor(save, routeId(from, to)) ? { ...market, peopleAWeek: 0, ...(isLiving(save) && { feeds: 0 }) } : isLiving(save) ? { ...market, feeds: feedTimes(world, save, from, to, day) } : market),
  earns(world, save, f) { const d = flyingFor(save, routeId(f.from, f.to)); return d ? { partners: flightPay(world, save, d, f.craft) } : null; },
  daily(world, save, at, out) {
    const mine = save.partnerships; if (!mine) return; const day = today(world, save, at), living = isLiving(save); let changed = living && closedDown(world, save, mine, out);
    mine.refused = mine.refused.filter((r) => r.again > out.day);
    for (const ask of mine.asks.filter((a) => a.answers <= out.day)) {
      mine.asks = mine.asks.filter((a) => a !== ask); const { answers, yes, ...deal } = ask;
      if (yes && !standing(world, save, ask)) { file(world, mine, ask, 'gone', out.day); out.tell('gone', { airline: ask.airline, deal: ask.kind }); continue; }
      if (!yes) { const { id, kind, airline, at: port, lounge, from, to, airport, gate, takes, gives, lent } = ask; mine.refused.push(Object.fromEntries(Object.entries({ kind, airline, again: out.day + world.partnerships.askAgainDays, at: port, lounge, from, to, airport, gate, takes, gives, lent }).filter(([, v]) => v !== undefined))); file(world, mine, ask, 'refused', out.day); out.tell('refused', { airline: ask.airline, deal: ask.kind }); continue; }
      const how = sign(world, save, mine, out, deal); if (how === 'agreed') changed = true; else file(world, mine, ask, how, out.day); out.tell(how === 'agreed' && deal.begins > out.day ? 'signed' : how, { airline: ask.airline, deal: ask.kind });
    }
    for (const o of mine.offers.filter((x) => x.until <= out.day)) { mine.offers = mine.offers.filter((x) => x !== o); file(world, mine, o, 'lapsed', out.day); turnedAway(world, save, mine, out, o, 'silent', day); }
    if (living) for (const d of mine.deals) if (out.day > d.since && !((out.day - d.since) % world.wishes.feelings.keptDays)) remember(world, save, mine, d.airline, 'running', day);
    for (const d of mine.signed.filter((x) => x.begins <= out.day)) { mine.signed = mine.signed.filter((x) => x !== d); if (standing(world, save, d)) { begin(world, save, mine, out, d); out.tell('begun', { airline: d.airline, deal: d.kind }); changed = true; } else { file(world, mine, d, 'gone', out.day); out.tell('gone', { airline: d.airline, deal: d.kind }); } }
    // An aircraft that flew for us may leave its airline.
    for (const d of mine.deals.filter((x) => living && x.registration && !planesOf(world, save, x.airline).some((a) => a.registration === x.registration))) { mine.deals = mine.deals.filter((x) => x !== d); file(world, mine, d, 'ended', out.day); out.tell('sent', { airline: d.airline, deal: d.kind, registration: d.registration, from: d.from, to: d.to }); }
    // Once the airline flies a route itself, nobody else flies it for us.
    for (const d of mine.deals.filter((x) => x.kind === 'regional' && save.routes.some((r) => r.id === routeId(x.from, x.to)))) { mine.deals = mine.deals.filter((x) => x !== d); file(world, mine, d, 'ended', out.day); out.tell('replaced', { airline: d.airline, deal: d.kind }); }
    // A deal's money for the week goes in on the same day its bill goes out.
    for (const d of mine.deals) if (isWeekDay(d.since, out.day)) {
      const income = incomeFor(world, save, d, day); if (income > 0) out.receive('partners', income); if (income < 0) out.pay('partners', -income);
      d.weeks = [{ day: out.day, in: Math.round(Math.max(0, income)), out: Math.round(weeklyFor(world, save, d, day) + Math.max(0, -income)) }, ...(d.weeks ?? [])].slice(0, world.partnerships.weeksKept);
      if (d.kind === 'host') { const l = save.lounges?.list.find((x) => x.id === d.lounge); if (!l) { mine.deals = mine.deals.filter((x) => x !== d); file(world, mine, d, 'ended', out.day); out.tell('ended', { airline: d.airline, deal: d.kind }); } }
    }
    for (const d of mine.deals.filter((x) => x.ends <= out.day)) { endDeal(world, save, mine, out, d.id, 'finished'); out.tell('finished', { airline: d.airline, deal: d.kind }); }
    if (!inShared(save)) (living ? comeWishing : comeAsking)(world, save, mine, out, day); if (changed) out.resell();
  },
  bills: (world, save, at, day) => (save.partnerships?.deals ?? []).filter((d) => isWeekDay(d.since, day)).map((d) => ({ bill: 'partners', amount: weeklyFor(world, save, d, today(world, save, at)) })).filter((b) => b.amount),
  tells: { ...Object.fromEntries([['agreed', 'Said Yes', 'has agreed to your deal. It starts today.'], ['signed', 'Said Yes', 'has agreed to your deal. It starts on the date you chose.'], ['begun', 'Deal Started', 'and you start your deal today.'], ['refused', 'Said No', "doesn't want this deal now. You can ask again in a few weeks."], ['unpaid', 'Deal Not Signed', "agreed, but there wasn't enough cash to sign."], ['ended', 'Deal Ended', 'has stopped using your lounge, because it closed.'], ['finished', 'Deal Finished', 'and you have reached the last day of your deal.'], ['replaced', 'Deal Ended', 'has stopped flying a route for you, because you fly it yourself now.'], ['gone', 'Deal Not Started', 'agreed, but what the deal was about has changed since you asked.'], ['offer', 'Offers You a Deal', 'has sent you an offer. Answer it in Partnerships Overview.']].map(([kind, title, text]) => [kind, (world, save, note) => { const { name } = airlineOf(world, note.airline); return { title: `${name}: ${title}`, text: `${name} ${text}`, page: kind === 'offer' ? 'partnerships' : KINDS[note.deal] }; }])),
    // offer is the number of the wish, so the message can be answered where it is read.
    wish: (world, save, note, fmt) => ({ title: `${airlineOf(world, note.airline).name} ${world.wishes.kinds[wishKind(note.deal)].title}`, text: leadOf(world, save, note, note.offer, fmt), page: `partnerships/${note.offer}`, offer: note.offer }),
    rival: (world, save, note) => { const [name, other] = [note.airline, note.with].map((id) => airlineOf(world, id).name); return { title: `${name} Went to ${other}`, text: `You didn't take the offer ${name} made you, so it made the same one to ${other}. They have a deal now.`, page: 'partnerships' }; },
    sent: (world, save, note) => { const { name } = airlineOf(world, note.airline), [from, to] = [note.from, note.to].map((x) => airportOf(world, x).city); return { title: `${name}: Deal Ended`, text: `${note.registration} has left ${name}, so nobody flies ${from} to ${to} for you any more.`, page: 'regional' }; },
    closed: (world, save, note) => { const { name } = airlineOf(world, note.airline); return { title: `${name}: Deal Ended`, text: `${name} has closed, so your deal with it is over.`, page: 'partnerships' }; } },
};
// Why a deal can't be asked for, or null. ask is { kind, airline, ... }.
export function askProblem(world, save, ask) {
  const mine = save.partnerships, rules = world.partnerships, now = [...mine.deals, ...mine.signed], sameGate = [...now, ...mine.asks].filter((d) => ask.kind === 'gate' && d.kind === 'gate' && d.airport === ask.airport && d.gate === ask.gate);
  if (ask.lent && !holds(save, ask.airport, ask.gate)) return 'gate'; if (ask.kind === 'gate' && !hoursAWeek(ask)) return 'hours'; if (ask.lent && sameGate.some((d) => d.lent && clash(d, ask))) return 'clash';
  if (ask.begins !== undefined && ask.ends !== undefined && ask.ends <= ask.begins) return 'dates';
  if (ask.kind === 'swap') { if (ask.gives && !holds(save, ask.airport, ask.gives)) return 'gate'; if (ask.gives && lentOut(save, ask.airport, ask.gives)) return 'lent'; if ((ask.money ?? 0) < -mostTheyPay(world, ask)) return 'much'; if ([ask.takes, ask.gives].some((g) => g && mine.asks.some((a) => a.kind === 'swap' && a.airport === ask.airport && [a.takes, a.gives].includes(g)))) return 'waiting'; }
  if (!ask.lent && now.some((d) => sameDeal(d, ask) && !(d.kind === 'interline' && ask.kind === 'codeshare'))) return 'have'; if (!ask.lent && mine.asks.some((a) => sameDeal(a, ask))) return 'waiting'; if (!ask.theirs && mine.refused.some((r) => sameDeal(r, ask) && r.kind === ask.kind)) return 'refused';
  if (ask.kind === 'interline' && allies(world, save).includes(ask.airline)) return 'ally';
  if (['regional', 'flying'].includes(ask.kind)) { const id = routeId(ask.from, ask.to); if (save.routes.some((r) => r.id === id)) return 'own'; if (now.some((d) => ['regional', 'flying'].includes(d.kind) && routeId(d.from, d.to) === id)) return 'taken'; }
  if (ask.kind === 'regional' && now.filter((d) => d.kind === 'regional').length >= rules.regional.most) return 'most'; return save.cash < signingFor(world, ask) ? 'cash' : null;
}
// The most another airline pays us in a swap. For a lease on its own that stays below a week's rent.
export function mostTheyPay(world, { airport, takes, gives }) { const { swaps } = world.partnerships; return !gives ? 0 : takes ? Math.max(0, gateWorth(world, airport, gives) - gateWorth(world, airport, takes)) : Math.round(rentOf(world, gatesAt(world, airport).find((g) => g.id === gives)) * swaps.sellTimes); }
export const guestsOf = (world, save, airline, iata, day) => Math.round(flightsAt(world, save, airline, iata, day) * world.partnerships.lounges.guestsPerFlight);
export function propose(world, save, mine, out, ask, day) {
  const problem = askProblem(world, save, ask); if (problem) return { problem: { kind: problem } };
  const { percent } = chanceOf(world, save, { ...ask, day }), { wait, yes } = answerFor(world, save, `${ask.kind} ${ask.airline} ${ask.at ?? ask.lounge ?? ask.gate ?? (ask.kind === 'swap' ? `${ask.takes} ${ask.gives}` : `${ask.from} ${ask.to}`)} ${out.day}`, percent, world.partnerships.answerDays), more = ask.kind === 'host' ? { guests: Math.min(ask.limit || Infinity, guestsOf(world, save, ask.airline, save.lounges.list.find((x) => x.id === ask.lounge).at, day)) } : {};
  mine.asks.push({ ...ask, ...more, id: mine.nextId, answers: out.day + wait, yes }); mine.nextId += 1; return {};
}
export function withdraw(world, mine, out, id) { const a = mine.asks.find((x) => x.id === id); if (!a) return { problem: { kind: 'late' } }; mine.asks = mine.asks.filter((x) => x !== a); file(world, mine, a, 'withdrawn', out.day); return {}; }
export function answerOffer(world, save, mine, out, id, yes) {
  const o = mine.offers.find((x) => x.id === id); if (!o) return { problem: { kind: 'late' } }; const { until, because, urgency, more, ...deal } = o, day = today(world, save, out.at);
  if (yes) { const problem = askProblem(world, save, deal); if (problem) return { problem: { kind: problem } }; sign(world, save, mine, out, deal); if (because) remember(world, save, mine, o.airline, 'yes', day); }
  mine.offers = mine.offers.filter((x) => x !== o); if (!yes) { file(world, mine, deal, 'turnedDown', out.day); turnedAway(world, save, mine, out, o, 'no', day); } out.resell(); return {};
}
// One round of bargaining: a better offer, the same one again, or a goodbye.
export function askForMore(world, save, mine, out, id) {
  const o = mine.offers.find((x) => x.id === id); if (!o || o.more || !o.because) return { problem: { kind: 'late' } }; const { answer, terms } = moreFor(world, save, o, today(world, save, out.at));
  if (answer === 'goodbye') { mine.offers = mine.offers.filter((x) => x !== o); file(world, mine, o, 'goodbye', out.day); } else mine.offers = mine.offers.map((x) => (x === o ? { ...o, ...terms, more: answer } : x)); return { answer };
}
// Ending a deal before its last day is remembered.
export function endEarly(world, save, mine, out, id) { const d = mine.deals.find((x) => x.id === id); endDeal(world, save, mine, out, id); if (d) remember(world, save, mine, d.airline, 'ended', today(world, save, out.at)); }
export function endDeal(world, save, mine, out, id, why = 'ended') { const d = [...mine.deals, ...mine.signed].find((x) => x.id === id); if (!d) return; mine.deals = mine.deals.filter((x) => x !== d); mine.signed = mine.signed.filter((x) => x !== d); file(world, mine, d, why, out.day); const l = save.lounges?.list.find((x) => x.id === d.lounge); if (l) recount(world, save, l); out.resell(); }
