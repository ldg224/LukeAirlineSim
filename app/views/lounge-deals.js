// Sharing lounges: other airlines' lounges our passengers may use, and airlines that pay to use ours.
import { esc, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { dealParts } from '../deals.js';
import { airlineOf, airlinesAt } from '../../sim/airlines.js';
import { flightsFrom } from '../../sim/marketing.js';
import { chanceOf, chanceWord, dealsOf } from '../../sim/partnerships.js';
import { guestsOf, hostKeeps, signingFor } from '../../sim/systems/partnerships.js';
import { weekByRoute } from '../../sim/routes.js';

export const styles = ['partners.tokens', 'partners'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt } = ctx, { lounges: rules, shown } = world.partnerships, part = dealParts(root, ctx, draw), { city, row } = part, front = world.cabin.classes.slice(0, rules.openTo), cabins = front.map((c) => c.id), cabinNames = front.map((c) => esc(c.name)).join(' and ');
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, chosen: null, generous: false };
  const tierOf = (d) => rules.tiers[airlineOf(world, d.airline).lounges.find((x) => x.airport === d.at).tier], loungeOf = (id) => ctx.save.lounges.list.find((x) => x.id === id), profit = (deals) => weekByRoute(world, { ...ctx.save, partnerships: { ...ctx.save.partnerships, deals } }, ctx.now()).reduce((n, r) => n + r.week.profit, 0);
  // Lounges at the airports we fly from, and airlines with no lounge of their own where we have one.
  const taken = (ask) => part.mine().deals.some((d) => d.kind === ask.kind && d.airline === ask.airline && d.at === ask.at && d.lounge === ask.lounge), offers = () => { const flown = flightsFrom(ctx.save), day = part.day(); return [
    ...world.airlines.airlines.flatMap((a) => a.lounges.filter((x) => flown.has(x.airport)).map((x) => ({ kind: 'lounge', airline: a.id, at: x.airport, cabins }))),
    ...ctx.save.lounges.list.filter((x) => x.open).flatMap((x) => airlinesAt(world, ctx.save, x.at, day).filter((a) => !airlineOf(world, a.airline).lounges.some((l) => l.airport === x.at)).slice(0, shown).map((a) => ({ kind: 'host', airline: a.airline, lounge: x.id }))),
  ].filter((ask) => !taken(ask)); };
  const keyOf = (x) => `${x.kind} ${x.airline} ${x.at ?? x.lounge}`, chosen = () => offers().find((x) => keyOf(x) === kept.chosen), ask = () => ({ ...chosen(), ...(kept.generous && chosen().kind === 'lounge' && { generous: true }) }), hosting = (a) => { const l = loungeOf(a.lounge), guests = guestsOf(world, ctx.save, a.airline, l.at, part.day()); return { l, guests, pays: Math.round(guests * hostKeeps(world, l)) }; };
  function side() {
    if (!chosen()) return '<p class="empty">Choose a lounge or an airline to see what the deal would bring.</p>'; const a = ask(), head = `<h2>${named(airlineOf(world, a.airline))}</h2>${part.chance(chanceOf(world, ctx.save, { ...a, day: part.day() }))}`;
    if (a.kind === 'host') { const { l, guests, pays } = hosting(a); return `${head}<dl>${row('Lounge', esc(l.name), city(l.at))}${row('Their Guests', fmt.whole(guests), 'a week')}${row('Left for You', fmt.signed(pays), 'a week after food and drink')}</dl>${part.send(a)}<p class="hint">More guests can crowd the lounge, which lowers its quality for your own passengers.</p>`; }
    const tier = tierOf(a), now = part.mine().deals; return `${head}<dl>${row('Lounge', `${tier.name}, ${city(a.at)}`, `quality ${fmt.whole(tier.quality)} out of 100`)}${row('For', cabinNames, 'passengers')}${row('Their Price', fmt.money(tier.perGuest), 'for each guest')}${row('Change in Profit', fmt.signed(Math.round(profit([...now, { ...a, id: 0, since: 0 }]) - profit(now))), 'a week at your fares now')}${row('Signing', fmt.money(signingFor(world, a)), 'once, when they agree')}</dl>${part.more(kept)}${part.send(a)}<p class="hint">Our estimate. It earns most when you raise the fares of those cabins too.</p>`;
  }
  const pick = (x) => { const { percent } = chanceOf(world, ctx.save, { ...x, day: part.day() }), a = airlineOf(world, x.airline); return `<label class="pa-pick"><input type="radio" name="pa-lounge" value="${keyOf(x)}" ${kept.chosen === keyOf(x) ? 'checked' : ''}><span><b>${named(a)}</b><small>${x.kind === 'lounge' ? `${tierOf(x).name} Lounge, ${city(x.at)}` : `${fmt.whole(hosting(x).guests)} guests a week in ${esc(loungeOf(x.lounge).name)}`}</small></span><small>${chanceWord(world, percent)}</small></label>`; };
  function draw() {
    const uses = dealsOf(ctx.save, 'lounge'), hosts = dealsOf(ctx.save, 'host'), all = offers(), find = all.filter((x) => x.kind === 'lounge'), host = all.filter((x) => x.kind === 'host'), group = (title, text, list, empty) => `<section class="card"><header class="card-head"><div><h2>${title}</h2><p>${text}</p></div></header>${list.length ? `<div class="pa-picks">${list.map(pick).join('')}</div>` : `<p class="empty">${empty}</p>`}</section>`;
    root.innerHTML = `<div class="page pa-page">${pageHead('Lounge Partnerships', 'Use another airline\'s lounge instead of building one, or let others pay to use yours.')}
      ${uses.length || hosts.length ? `<section class="card"><header class="card-head"><h2>Your Lounge Deals</h2></header><ul class="pa-list">${uses.map((d) => `<li><span><b>${named(airlineOf(world, d.airline))}</b><small>You use their ${tierOf(d).name} Lounge, ${city(d.at)}</small></span><span class="pa-kind"></span><span class="pa-money"><b>${fmt.money(tierOf(d).perGuest)}</b><small>a guest</small></span><span class="pa-end">${part.end(d.id)}</span></li>`).join('')}${hosts.map((d) => `<li><span><b>${named(airlineOf(world, d.airline))}</b><small>They use ${esc(loungeOf(d.lounge)?.name)}</small></span><span class="pa-kind"><b>${fmt.whole(d.guests)}</b><small>Guests a Week</small></span><span class="pa-money"><b>${fmt.signed(Math.round(d.guests * hostKeeps(world, loungeOf(d.lounge))))}</b><small>a week</small></span><span class="pa-end">${part.end(d.id)}</span></li>`).join('')}</ul></section>` : ''}
      ${part.waiting(['lounge', 'host'], (a) => (a.kind === 'lounge' ? `Their lounge, ${city(a.at)}` : `Guests in ${esc(loungeOf(a.lounge)?.name)}`))}
      <div class="pa-build"><div class="pa-stack">${group('Lounges You Could Use', 'At the airports you fly from.', find, 'No other airline has a lounge where you fly from.')}${group('Airlines That Could Use Yours', 'They fly from your lounge\'s airport and have none there.', host, ctx.save.lounges.list.some((x) => x.open) ? 'Every airline there has a lounge or a deal.' : 'Open a lounge first. Lounges are in the menu under Operations.')}</div><section class="card pa-side" data-side aria-live="polite">${side()}</section></div></div>`;
  }
  const $ = (s) => root.querySelector(s);
  function onClick(e) { if (part.onEnd(e.target)) return; if (e.target.closest('[data-send]')) part.ask(ask()); }
  function onInput(e) { if (e.target.name === 'pa-lounge') { kept.chosen = e.target.value; $('[data-side]').innerHTML = side(); } if (e.target.matches('[data-more]')) { kept.generous = e.target.checked; $('[data-side]').innerHTML = side(); $('[data-more]').focus(); } }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); };
}
