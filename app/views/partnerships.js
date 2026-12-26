// Every deal in one place, and the form for asking an airline to sell our flights: interline or codeshare. Regional, lounge and gate deals are asked for on their own pages.
import { esc, icon, pill, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { dealParts } from '../deals.js';
import { airlineOf } from '../../sim/airlines.js';
import { weekByRoute } from '../../sim/routes.js';
import { chanceOf, chanceWord, commissionFrom, flightsAt } from '../../sim/partnerships.js';
import { KINDS, signingFor, weeklyFor, incomeFor } from '../../sim/systems/partnerships.js';

export const styles = ['partners.tokens', 'partners'];
const NAMES = { interline: 'Interline', codeshare: 'Codeshare', regional: 'Regional', lounge: 'Lounge', host: 'Lounge Guests', gate: 'Gate' };
let kept = null;

export function show(root, ctx) {
  const { world, fmt } = ctx, { partnerships: rules } = world, part = dealParts(root, ctx, draw), { city, row } = part, ends = () => [...new Set(ctx.save.routes.flatMap((r) => r.ends))];
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, kind: 'interline', airline: null, generous: false, find: '' };
  const where = (d) => (d.gate ? part.gateOf(d) : d.at ? city(d.at) : d.from ? `${city(d.from)} to ${city(d.to)}` : d.lounge ? esc(ctx.save.lounges.list.find((x) => x.id === d.lounge)?.name) : part.since(d)), ask = () => ({ kind: kept.kind, airline: kept.airline, ...(kept.generous && { generous: true }) });
  const profitWith = (deals) => weekByRoute(world, { ...ctx.save, partnerships: { ...ctx.save.partnerships, deals } }, ctx.now()).reduce((n, r) => n + r.week.profit, 0);
  // Airlines that fly from our airports, the busiest there first.
  const known = () => { const at = ends(), day = part.day(); return world.airlines.airlines.map((a) => { const places = at.map((iata) => ({ iata, n: flightsAt(world, ctx.save, a.id, iata, day) })).filter((x) => x.n).sort((x, y) => y.n - x.n); return { airline: a, places, flights: places.reduce((n, x) => n + x.n, 0) }; }).sort((x, y) => y.flights - x.flights); };

  function choices() {
    const text = kept.find.trim().toLowerCase(), all = known().filter((x) => (text ? x.airline.name.toLowerCase().includes(text) || x.airline.iata.toLowerCase() === text : x.flights)), day = part.day();
    return all.length ? all.slice(0, rules.shown).map((x) => { const { percent } = chanceOf(world, ctx.save, { ...ask(), airline: x.airline.id, day }); return `<label class="pa-pick"><input type="radio" name="pa-airline" value="${x.airline.id}" ${kept.airline === x.airline.id ? 'checked' : ''}><span><b>${named(x.airline)}</b><small>${x.flights ? `${fmt.whole(x.flights)} flights a week at ${x.places.slice(0, 2).map((p) => city(p.iata)).join(' and ')}` : 'Not at any of your airports'}</small></span><small>${chanceWord(world, percent)}</small></label>`; }).join('') : '<p class="empty">No airline matches.</p>';
  }
  function side() {
    if (!kept.airline) return '<p class="empty">Choose an airline to see what the deal would bring.</p>';
    const a = airlineOf(world, kept.airline), day = part.day(), now = part.mine().deals, others = now.filter((d) => !(d.airline === a.id && rules.kinds[d.kind])), extra = Math.round(profitWith([...others, { id: 0, since: 0, kind: kept.kind, airline: a.id }]) - profitWith(now)), sells = kept.kind === 'codeshare' ? commissionFrom(world, ctx.save, a.id, day) : 0, { weekly } = rules.kinds[kept.kind];
    return `<h2>${named(a)}</h2>${part.chance(chanceOf(world, ctx.save, { ...ask(), day }))}<dl>${row('Their Passengers', fmt.change(extra), 'more profit a week from your flights')}${sells ? row('Selling Their Seats', fmt.change(sells), 'a week in commission') : ''}${row('Fee', fmt.money(weekly), 'a week')}${row('Signing', fmt.money(signingFor(world, ask())), 'once, when they agree')}</dl>${part.more(kept)}${part.send(ask())}<p class="hint">Our estimate, for a normal week.</p>`;
  }
  function draw() {
    const { deals, asks } = part.mine(), day = part.day(), fees = deals.reduce((n, d) => n + weeklyFor(world, ctx.save, d, day), 0), income = deals.reduce((n, d) => n + incomeFor(world, ctx.save, d, day), 0);
    root.innerHTML = `<div class="page pa-page">${pageHead('Partnerships Overview', 'Deals that bring other airlines\' passengers to your flights.')}
      ${deals.length || asks.length ? part.strip([['Deals', fmt.whole(deals.length), 'Running Now'], ['Waiting', fmt.whole(asks.length), 'For an Answer'], ['Paid by Partners', fmt.money(Math.round(income)), 'A Week'], ['Paid to Partners', fmt.money(Math.round(fees)), 'A Week']]) : ''}
      ${deals.length ? `<section class="card"><header class="card-head"><h2>Your Deals</h2></header><ul class="pa-list">${deals.map((d) => { const net = Math.round(incomeFor(world, ctx.save, d, day) - weeklyFor(world, ctx.save, d, day)), own = KINDS[d.kind] === 'partnerships'; return `<li><span><b>${named(airlineOf(world, d.airline))}</b><small>${where(d)}</small></span><span class="pa-kind">${pill(NAMES[d.kind])}</span><span class="pa-money"><b>${fmt.change(net)}</b><small>a week in fees</small></span><span class="pa-end">${own ? part.end(d.id) : `<a class="button" href="#${KINDS[d.kind]}">See Deal${icon('chevron-right')}</a>`}</span></li>`; }).join('')}</ul></section>` : ''}
      ${part.waiting(Object.keys(NAMES), (a) => `${NAMES[a.kind]}${a.at || a.from || a.lounge || a.gate ? `, ${where(a)}` : ''}`)}
      ${ctx.save.routes.length ? `<div class="pa-build"><section class="card"><header class="card-head"><div><h2>Propose a Deal</h2><p>${rules.kinds[kept.kind].line}.</p></div></header><div class="pa-form"><div class="segment" role="group" aria-label="Kind of deal">${Object.entries(rules.kinds).map(([id, k]) => `<button type="button" data-kind="${id}" aria-pressed="${id === kept.kind}">${k.name}</button>`).join('')}</div><div class="field"><label for="pa-find">Find an Airline</label><input id="pa-find" type="search" value="${esc(kept.find)}" autocomplete="off"></div></div><div class="pa-picks" data-picks>${choices()}</div></section><section class="card pa-side" data-side aria-live="polite">${side()}</section></div>` : '<section class="card"><header class="card-head"><h2>No Routes Yet</h2></header><p class="empty">Partners bring passengers to airports you both fly from. Plan your first route in the menu under Network.</p></section>'}</div>`;
  }
  const $ = (s) => root.querySelector(s), again = () => { $('[data-picks]').innerHTML = choices(); $('[data-side]').innerHTML = side(); };
  function onClick(e) { if (part.onEnd(e.target)) return; const kind = e.target.closest('[data-kind]')?.dataset.kind; if (kind) { kept.kind = kind; draw(); $(`[data-kind="${kind}"]`).focus(); } if (e.target.closest('[data-send]')) part.ask(ask()); }
  function onInput(e) { if (e.target.id === 'pa-find') { kept.find = e.target.value; $('[data-picks]').innerHTML = choices(); } if (e.target.name === 'pa-airline') { kept.airline = e.target.value; $('[data-side]').innerHTML = side(); } if (e.target.matches('[data-more]')) { kept.generous = e.target.checked; again(); $('[data-more]').focus(); } }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); };
}
