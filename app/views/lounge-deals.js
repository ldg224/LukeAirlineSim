// Sharing lounges: other airlines' lounges our passengers may use, and airlines that pay to use ours.
import { esc, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { dealParts } from '../deals.js';
import { isLiving } from '../../sim/living.js';
import { airlineOf, airlinesAt } from '../../sim/airlines.js';
import { flightsFrom } from '../../sim/marketing.js';
import { chanceOf, chanceWord } from '../../sim/partnerships.js';
import { guestsOf, hostKeeps } from '../../sim/systems/partnerships.js';
import { weekByRoute } from '../../sim/routes.js';

export const styles = ['partners.tokens', 'partners'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt } = ctx, { lounges: rules, shown } = world.partnerships, part = dealParts(root, ctx, draw), { city, row } = part, front = world.cabin.classes.slice(0, rules.openTo), cabins = front.map((c) => c.id), says = (v) => fmt.money(v);
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, chosen: null, generous: false, cabins, fee: rules.hostPays, limit: 0 };
  const tierOf = (d) => rules.tiers[airlineOf(world, d.airline).lounges.find((x) => x.airport === d.at).tier], loungeOf = (id) => ctx.save.lounges.list.find((x) => x.id === id), profit = (deals) => weekByRoute(world, { ...ctx.save, partnerships: { ...ctx.save.partnerships, deals } }, ctx.now()).reduce((n, r) => n + r.week.profit, 0);
  // Lounges at the airports we fly from, and airlines with no lounge of their own where we have one.
  const taken = (ask) => [...part.mine().deals, ...part.mine().signed].some((d) => d.kind === ask.kind && d.airline === ask.airline && d.at === ask.at && d.lounge === ask.lounge), offers = () => { const flown = flightsFrom(ctx.save), day = part.day(); return [
    ...world.airlines.airlines.filter((a) => !isLiving(ctx.save) || ctx.save.living.airlines[a.id]).flatMap((a) => a.lounges.filter((x) => flown.has(x.airport)).map((x) => ({ kind: 'lounge', airline: a.id, at: x.airport, cabins }))),
    ...ctx.save.lounges.list.filter((x) => x.open).flatMap((x) => airlinesAt(world, ctx.save, x.at, day).filter((a) => !airlineOf(world, a.airline).lounges.some((l) => l.airport === x.at)).slice(0, shown).map((a) => ({ kind: 'host', airline: a.airline, lounge: x.id }))),
  ].filter((ask) => !taken(ask)); };
  const keyOf = (x) => `${x.kind} ${x.airline} ${x.at ?? x.lounge}`, chosen = () => offers().find((x) => keyOf(x) === kept.chosen), ask = () => { const x = chosen(); return { ...x, ...(x.kind === 'lounge' ? { cabins: kept.cabins, ...(kept.generous && { generous: true }) } : { fee: kept.fee, limit: kept.limit }), ...part.termDates(kept) }; }, hosting = (a) => { const l = loungeOf(a.lounge), guests = Math.min(a.limit || Infinity, guestsOf(world, ctx.save, a.airline, l.at, part.day())); return { l, guests, pays: Math.round(guests * hostKeeps(world, l, a.fee)) }; };
  function side() {
    const x = chosen(); if (!x) return '<p class="empty">Choose a lounge or an airline to see what the deal would bring.</p>';
    const terms = x.kind === 'host' ? `${part.slide('fee', 'Your Price for a Guest', rules.fee, kept.fee, says)}<div><p class="pa-label">Most Guests a Week</p><div class="segment" role="group" aria-label="Most guests a week">${rules.limits.map((n) => `<button type="button" data-limit="${n}" aria-pressed="${n === kept.limit}">${n ? fmt.whole(n) : 'No Limit'}</button>`).join('')}</div></div>` : `<fieldset class="pa-cabins"><legend>Whose Passengers</legend>${world.cabin.classes.map((c) => `<label class="tick"><input type="checkbox" data-cabin="${c.id}" ${kept.cabins.includes(c.id) ? 'checked' : ''}><span>${esc(c.name)}</span></label>`).join('')}</fieldset>${part.more(kept)}`;
    return `<h2>${named(airlineOf(world, x.airline))}</h2><div class="pa-terms">${terms}${part.dates(kept)}</div><div class="pa-result" data-result aria-live="polite">${result()}</div>`;
  }
  function result() {
    const a = ask(), head = part.chance(a);
    if (a.kind === 'host') { const { l, guests, pays } = hosting(a); return `${head}<dl>${row('Lounge', esc(l.name), city(l.at))}${row('Their Guests', fmt.whole(guests), 'a week')}${row('Left for You', fmt.change(pays), 'a week after food and drink')}</dl>${part.send(a)}<p class="hint">More guests can crowd the lounge, which lowers its quality for your own passengers.</p>`; }
    const tier = tierOf(a), now = part.mine().deals; if (!a.cabins.length) return '<p class="bad">Choose at least one cabin.</p>'; return `${head}<dl>${row('Lounge', `${tier.name}, ${city(a.at)}`, `quality ${fmt.whole(tier.quality)} out of 100`)}${row('Their Price', fmt.money(tier.perGuest), 'for each guest')}${row('Change in Profit', fmt.change(Math.round(profit([...now, { ...a, id: 0, since: 0 }]) - profit(now))), 'a week at your fares now')}${part.signing(a)}</dl>${part.send(a)}<p class="hint">Our estimate. It earns most when you raise the fares of those cabins too.</p>`;
  }
  const pick = (x) => { const { percent } = chanceOf(world, ctx.save, { ...x, day: part.day() }), a = airlineOf(world, x.airline); return `<label class="pa-pick"><input type="radio" name="pa-lounge" value="${keyOf(x)}" ${kept.chosen === keyOf(x) ? 'checked' : ''}><span><b>${named(a)}</b><small>${x.kind === 'lounge' ? `${tierOf(x).name} Lounge, ${city(x.at)}` : `${fmt.whole(hosting(x).guests)} guests a week in ${esc(loungeOf(x.lounge).name)}`}</small></span><small>${chanceWord(world, percent)}</small></label>`; };
  function draw() {
    const all = offers(), money = (d) => (d.kind === 'lounge' ? `<b>${fmt.money(tierOf(d).perGuest)}</b><small>a guest</small>` : `<b>${fmt.change(Math.round(d.guests * hostKeeps(world, loungeOf(d.lounge), d.fee)))}</b><small>a week, ${fmt.whole(d.guests)} guests</small>`), find = all.filter((x) => x.kind === 'lounge'), host = all.filter((x) => x.kind === 'host'), group = (title, text, list, empty) => `<section class="card"><header class="card-head"><div><h2>${title}</h2><p>${text}</p></div></header>${list.length ? `<div class="pa-picks">${list.map(pick).join('')}</div>` : `<p class="empty">${empty}</p>`}</section>`;
    root.innerHTML = `<div class="page pa-page">${pageHead('Lounge Partnerships', 'Use another airline\'s lounge instead of building one, or let others pay to use yours.')}
      ${part.running('Your Lounge Deals', ['lounge', 'host'], money)}
      <div class="pa-build"><div class="pa-stack">${group('Lounges You Could Use', 'At the airports you fly from.', find, 'No other airline has a lounge where you fly from.')}${group('Airlines That Could Use Yours', 'They fly from your lounge\'s airport and have none there.', host, ctx.save.lounges.list.some((x) => x.open) ? 'Every airline there has a lounge or a deal.' : 'Open a lounge first. Lounges are in the menu under Network.')}</div><section class="card pa-side" data-side>${side()}</section></div></div>`;
  }
  const $ = (s) => root.querySelector(s);
  const again = () => { $('[data-result]').innerHTML = result(); };
  function onClick(e) { const n = e.target.closest('[data-limit]'); if (n) { kept.limit = Number(n.dataset.limit); for (const b of root.querySelectorAll('[data-limit]')) b.setAttribute('aria-pressed', b === n); again(); } if (e.target.closest('[data-send]')) part.ask(ask()); }
  function onInput(e) { const { target: t } = e; if (t.name === 'pa-lounge') { kept.chosen = t.value; $('[data-side]').innerHTML = side(); return; } if (t.matches('[data-term]')) kept.fee = part.slid(t, says); else if (t.dataset.cabin) kept.cabins = world.cabin.classes.map((c) => c.id).filter((id) => (id === t.dataset.cabin ? t.checked : kept.cabins.includes(id))); else if (t.matches('[data-more]')) kept.generous = t.checked; else if (t.matches('[data-date]')) part.dated(t, kept); else return; again(); }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); };
}
