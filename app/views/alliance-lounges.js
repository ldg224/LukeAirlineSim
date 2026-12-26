// The lounges members share with our front cabins.
import { esc, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { allyParts } from '../ally.js';
import { airlineOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { flightsFrom } from '../../sim/marketing.js';

export const styles = ['partners.tokens', 'partners', 'ally'];

export function show(root, ctx) {
  const { world, fmt } = ctx, { lounges: rules, allianceGuest } = world.partnerships, part = allyParts(ctx), front = world.cabin.classes.slice(0, rules.openTo).map((c) => esc(c.name)).join(' and ');
  function draw() {
    const a = part.mine(); if (!a) { root.innerHTML = part.none('Shared Lounges'); return; }
    const flown = flightsFrom(ctx.save), list = a.members.flatMap((id) => { const x = airlineOf(world, id); return x.lounges.map((l) => ({ x, l, tier: rules.tiers[l.tier], n: flown.get(l.airport) ?? 0 })); }).sort((p, q) => q.n - p.n || q.tier.quality - p.tier.quality);
    root.innerHTML = `<div class="page pa-page">${part.banner(a, 'Shared Lounges')}<section class="card"><header class="card-head"><div><h2>Members' Lounges</h2><p>Your ${front} passengers can use these when they fly from there. You pay ${fmt.money(allianceGuest)} for each guest.</p></div></header>${list.length ? `<ul class="pa-list al-invite">${list.map(({ x, l, tier, n }) => `<li><span><b>${esc(placeName(airportOf(world, l.airport)))}</b><small>${named(x)}</small></span><span><b>${tier.name}</b><small>Quality ${fmt.whole(tier.quality)}</small></span><span class="pa-end">${n ? pill('In Use', 'is-good') : '<small>You Don\'t Fly Here</small>'}</span></li>`).join('')}</ul>` : '<p class="empty">No member has a lounge.</p>'}</section></div>`;
  }
  ctx.relayout = draw; draw();
}
