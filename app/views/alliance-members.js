// Who is in the player's alliance. If the player started it: who has asked to join, and inviting more airlines.
import { esc, icon, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { allyParts } from '../ally.js';
import { airlineOf } from '../../sim/airlines.js';
import { airlineWeek } from '../../sim/world.js';
import { airportOf } from '../../sim/demand.js';
import { chanceWord, flightsAt } from '../../sim/partnerships.js';
import { freeAirlines, hasRoom, inviteChance } from '../../sim/alliance.js';
import { answerRequest, inviteAirline } from '../../sim/systems/alliance.js';

export const styles = ['partners.tokens', 'partners', 'ally'];

export function show(root, ctx) {
  const { world, fmt } = ctx, { allianceRules: rules } = world, part = allyParts(ctx), city = (iata) => esc(placeName(airportOf(world, iata))), link = (x) => `<a href="#airlines/${x.id}">${named(x)}</a>`; let find = '';
  // The words a row can be found by.
  const row = (x, cells) => `<li data-words="${esc(`${x.name} ${x.iata} ${x.icao}`.toLowerCase())}">${cells}</li>`;
  function sift() { const all = [...root.querySelectorAll('[data-words]')]; for (const li of all) li.hidden = !li.dataset.words.includes(find.trim().toLowerCase()); for (const p of root.querySelectorAll('[data-nobody]')) p.hidden = [...p.previousElementSibling.children].some((li) => !li.hidden); }
  function draw() {
    const a = part.mine(); if (!a) { root.innerHTML = part.none('Alliance Members'); return; }
    const day = part.day(), ends = [...new Set(ctx.save.routes.flatMap((r) => r.ends))], meets = (id) => ends.reduce((n, iata) => n + flightsAt(world, ctx.save, id, iata, day), 0), { asks, refused, requests } = ctx.save.alliance, room = a.own && hasRoom(world, ctx.save.alliance), near = (n) => (n ? `${fmt.count(n, 'flight', 'flights')} a week from your airports` : 'Not at any of your airports');
    const free = a.own ? freeAirlines(world, ctx.save).filter((x) => !requests.some((r) => r.airline === x.id)).map((x) => ({ x, n: meets(x.id), ...inviteChance(world, ctx.save, x.id) })).sort((p, q) => q.n - p.n) : [], state = (x) => { const no = refused.find((q) => q.invite === x.id); return asks.some((q) => q.invite === x.id) ? pill('Waiting') : no ? pill(no.ours ? 'You Said No' : 'Said No', 'is-warn') : `<button type="button" class="button" data-invite="${x.id}" ${room && ctx.save.cash >= rules.invite ? '' : 'disabled'}>Invite</button>`; }, nobody = '<p class="empty" data-nobody hidden>No airline matches.</p>';
    root.innerHTML = `<div class="page pa-page">${part.banner(a, 'Alliance Members')}
      ${requests.length ? `<section class="card"><header class="card-head"><div><h2>Asking to Join</h2><p>Saying yes costs nothing now. Each new member adds ${fmt.money(rules.dues.perMember)} a week to your dues.</p></div></header><ul class="pa-list ally-asking">${requests.map((r) => { const x = airlineOf(world, r.airline); return `<li><span><b>${link(x)}</b><small>${near(meets(x.id))}</small></span><span><b>${part.days(r.until - part.today())}</b><small>Left to Answer</small></span><span class="pa-end"><button type="button" class="button" data-yes="${x.id}" ${room ? '' : 'disabled'}>Accept</button><button type="button" class="button" data-no="${x.id}">Say No</button></span></li>`; }).join('')}</ul></section>` : ''}
      <section class="card"><header class="card-head"><div><h2>Members</h2><p>${fmt.whole(a.members.length + 1)} of ${fmt.whole(rules.mostMembers)}</p></div><div class="picker search">${icon('search')}<input type="search" data-find value="${esc(find)}" placeholder="Name or Code" aria-label="Find an airline by name or code" autocomplete="off" spellcheck="false"></div></header><ul class="pa-list ally-members">${row(ctx.save.airline, `<span><b>${named(ctx.save.airline)}</b><small>From ${city(ctx.save.airline.home)}</small></span><span></span><span class="pa-end">${pill(a.own ? 'Founder' : 'You', 'is-good')}</span>`)}${a.members.map((id) => { const x = airlineOf(world, id), w = airlineWeek(world, ctx.save, id, day); return row(x, `<span><b>${link(x)}</b><small>From ${city(x.home)}</small></span><span><b>${fmt.whole(w.flights)}</b><small>Flights a Week</small></span><span class="pa-money"><b>${fmt.whole(meets(id))}</b><small>From Your Airports</small></span>`); }).join('')}</ul>${nobody}</section>
      ${a.own ? `<section class="card"><header class="card-head"><div><h2>Invite an Airline</h2><p>${fmt.money(rules.invite)} for each invitation, whatever they answer.${room ? '' : ` ${part.WRONG.full}`}</p></div></header><ul class="pa-list ally-invite">${free.map(({ x, n, percent }) => row(x, `<span><b>${link(x)}</b><small>${near(n)}</small></span><span><b>${fmt.whole(percent)}%</b><small>${chanceWord(world, percent)}</small></span><span class="pa-end">${state(x)}</span>`)).join('')}</ul>${nobody}</section>` : ''}</div>`;
    sift();
  }
  function onClick(e) {
    const { invite, yes, no } = e.target.closest('button')?.dataset ?? {}, id = invite ?? yes ?? no; if (!id) return; const { name } = airlineOf(world, id);
    const { problem } = ctx.act('alliance', (mine, save, out) => (invite ? inviteAirline(world, save, mine, out, id) : answerRequest(world, mine, out, id, Boolean(yes)))) ?? {}; ctx.notice(problem ? part.WRONG[problem.kind] : invite ? `${name} will answer in a few days.` : yes ? `${name} has joined your alliance.` : `You said no to ${name}.`); draw();
  }
  function onInput(e) { if (e.target.matches('[data-find]')) { find = e.target.value; sift(); } }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); };
}
