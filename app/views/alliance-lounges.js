// The lounges members share with our front cabins.
import { esc, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { allyParts } from '../ally.js';
import { airlineOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { flightsFrom } from '../../sim/marketing.js';
import { tiersOf } from '../../sim/lounges.js';

export const styles = ['partners.tokens', 'partners', 'ally'];

export function show(root, ctx) {
  const { world, fmt } = ctx, { lounges: rules, allianceGuest } = world.partnerships, part = allyParts(ctx), front = world.cabin.classes.slice(0, rules.openTo).map((c) => esc(c.name)).join(' and ');
  function draw() {
    const a = part.mine(); if (!a) { root.innerHTML = part.none('Shared Lounges'); return; }
    const flown = flightsFrom(ctx.save), list = a.members.flatMap((id) => { const x = airlineOf(world, id); return (x?.lounges ?? []).map((l) => ({ x, l, tier: rules.tiers[l.tier], n: flown.get(l.airport) ?? 0 })); }).sort((p, q) => q.n - p.n || q.tier.quality - p.tier.quality);
    const tiers = new Map(tiersOf(world, ctx.save).map((t) => [t.id, t])), ours = ctx.save.lounges.list.filter((l) => l.role === 'departures');
    root.innerHTML = `<div class="page pa-page">${part.banner(a, 'Shared Lounges')}<section class="card"><header class="card-head"><div><h2>Members’ Lounges</h2><p>Your ${front} passengers can use these when they fly from there. You pay ${fmt.money(allianceGuest)} for each guest.</p></div></header>${list.length ? `<ul class="pa-list ally-invite">${list.map(({ x, l, tier, n }) => `<li><span><b>${esc(placeName(airportOf(world, l.airport)))}</b><small>${named(x)}</small></span><span><b>${tier.name}</b><small>Quality ${fmt.whole(tier.quality)}</small></span><span class="pa-end">${n ? pill('In Use', 'is-good') : '<small>You Don’t Fly Here</small>'}</span></li>`).join('')}</ul>` : '<p class="empty">No member shares a lounge yet.</p>'}</section>
      <section class="card"><header class="card-head"><div><h2>Your Lounges</h2><p>Members pay you ${fmt.money(allianceGuest)} for each guest. Choose which ones they can use in Lounges, under Lounge Tiers.</p></div></header>${ours.length ? `<ul class="pa-list ally-invite">${ours.map((l) => { const { allies, name } = tiers.get(l.tier); return `<li><span><b>${esc(l.name)}</b><small>${esc(placeName(airportOf(world, l.at)))}. ${esc(name)}.</small></span><span><b>${allies && l.open ? fmt.whole(l.allied ?? 0) : '-'}</b><small>Member Guests a Week</small></span><span class="pa-end">${!l.open ? pill('Being Built') : allies ? pill('Shared', 'is-good') : pill('Not Shared')}</span></li>`; }).join('')}</ul>` : '<p class="empty">You have no departures lounge.</p>'}</section></div>`;
  }
  ctx.relayout = draw; draw(); part.hear(root, draw);
}
