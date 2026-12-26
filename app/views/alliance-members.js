// Who is in the player's alliance, and inviting more airlines if the player started it.
import { esc, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { allyParts } from '../ally.js';
import { airlineOf } from '../../sim/airlines.js';
import { airlineWeek } from '../../sim/world.js';
import { airportOf } from '../../sim/demand.js';
import { chanceWord, flightsAt } from '../../sim/partnerships.js';
import { freeAirlines, inviteChance } from '../../sim/alliance.js';
import { inviteAirline } from '../../sim/systems/alliance.js';

export const styles = ['partners.tokens', 'partners', 'ally'];

export function show(root, ctx) {
  const { world, fmt } = ctx, { allianceRules: rules } = world, part = allyParts(ctx), city = (iata) => esc(placeName(airportOf(world, iata)));
  function draw() {
    const a = part.mine(); if (!a) { root.innerHTML = part.none('Alliance Members'); return; }
    const day = part.day(), ends = [...new Set(ctx.save.routes.flatMap((r) => r.ends))], meets = (id) => ends.reduce((n, iata) => n + flightsAt(world, ctx.save, id, iata, day), 0), { asks, refused } = ctx.save.alliance, free = a.own ? freeAirlines(world, ctx.save).map((x) => ({ x, n: meets(x.id), ...inviteChance(world, ctx.save, x.id) })).sort((p, q) => q.n - p.n) : [];
    root.innerHTML = `<div class="page pa-page">${part.banner(a, 'Alliance Members')}
      <section class="card"><header class="card-head"><h2>Members</h2></header><ul class="pa-list al-members"><li><span><b>${named(ctx.save.airline)}</b><small>From ${city(ctx.save.airline.home)}</small></span><span></span><span class="pa-end">${pill(a.own ? 'Founder' : 'You', 'is-good')}</span></li>${a.members.map((id) => { const x = airlineOf(world, id), w = airlineWeek(world, ctx.save, id, day); return `<li><span><b>${named(x)}</b><small>From ${city(x.home)}</small></span><span><b>${fmt.whole(w.flights)}</b><small>Flights a Week</small></span><span class="pa-money"><b>${fmt.whole(meets(id))}</b><small>From Your Airports</small></span></li>`; }).join('')}</ul></section>
      ${a.own ? `<section class="card"><header class="card-head"><div><h2>Invite an Airline</h2><p>${fmt.money(rules.invite)} for each invitation, whatever they answer. Each new member adds ${fmt.money(rules.dues.perMember)} a week to your dues.</p></div></header><ul class="pa-list al-invite">${free.map(({ x, n, percent }) => `<li><span><b>${named(x)}</b><small>${n ? `${fmt.whole(n)} flights a week from your airports` : 'Not at any of your airports'}</small></span><span><b>${fmt.whole(percent)}%</b><small>${chanceWord(world, percent)}</small></span><span class="pa-end">${asks.some((q) => q.invite === x.id) ? pill('Waiting') : refused.some((q) => q.invite === x.id) ? pill('Said No', 'is-warn') : `<button type="button" class="button" data-invite="${x.id}" ${ctx.save.cash < rules.invite ? 'disabled' : ''}>Invite</button>`}</span></li>`).join('')}</ul></section>` : ''}</div>`;
  }
  function onClick(e) { const id = e.target.closest('[data-invite]')?.dataset.invite; if (!id) return; const { problem } = ctx.act('alliance', (mine, save, out) => inviteAirline(world, save, mine, out, id)) ?? {}; ctx.notice(problem ? part.WRONG[problem.kind] : `${airlineOf(world, id).name} will answer in a few days.`); draw(); }
  root.addEventListener('click', onClick); ctx.relayout = draw; draw();
  return () => root.removeEventListener('click', onClick);
}
