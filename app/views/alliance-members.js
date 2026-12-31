// Who is in the player's alliance. If the player leads it: who has asked to join, inviting more airlines, handing over and removing.
import { esc, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { allyParts } from '../ally.js';
import { airlineOf } from '../../sim/airlines.js';
import { playerOf } from '../../sim/agreements.js';
import { askedOf, groupOf, hasRoom, isOffered, needsFor } from '../../sim/alliances.js';
import { airlineWeek } from '../../sim/world.js';
import { localAt } from '../../sim/clock.js';
import { airportOf } from '../../sim/demand.js';
import { flightsAt } from '../../sim/partnerships.js';

export const styles = ['partners.tokens', 'partners', 'ally'];

export function show(root, ctx) {
  const { world, fmt } = ctx, { allianceRules: rules } = world, part = allyParts(ctx), { me } = part, city = (iata) => esc(placeName(airportOf(world, iata))), link = (x) => `<a href="#airlines/${esc(x.id)}">${named(x)}</a>`; let sure = null;
  function draw() {
    const a = part.mine(); if (!a) { root.innerHTML = part.none('Alliance Members'); return; }
    const { day } = localAt(ctx.now(), ctx.home.zone), book = part.book(), ends = [...new Set(ctx.save.routes.flatMap((r) => r.ends))], meets = (id) => ends.reduce((n, iata) => n + flightsAt(world, ctx.save, id, iata, day), 0), near = (n) => (n ? `${fmt.count(n, 'flight', 'flights')} a week from your airports` : 'Not at any of your airports'), room = hasRoom(world, book, a.id, ctx.now());
    const asking = a.own ? askedOf(book, a.id).map((m) => airlineOf(world, m.airline)).filter((x) => x && !x.gone) : [], invited = new Map(book.invites.filter((i) => i.group === a.id && isOffered(i, ctx.now())).map((i) => [i.to, i]));
    const free = a.own ? world.airlines.airlines.filter((x) => x.player && playerOf(x.id) !== playerOf(me) && !groupOf(world, book, x.id) && !asking.includes(x)).map((x) => ({ x, n: meets(x.id) })).sort((p, q) => q.n - p.n || p.x.name.localeCompare(q.x.name)) : [];
    const two = (what, id, words) => `<button type="button" class="button ${sure === `${what} ${id}` ? 'is-bad' : ''}" data-two="${what}" data-id="${esc(id)}">${sure === `${what} ${id}` ? `Yes, ${words}` : words}</button>`;
    // What an airline asking to join doesn't meet, of the ones the game can check.
    const short = (id) => needsFor(world, ctx.save, a, id, ctx.now()).filter((x) => x.check && x.met === false).map((x) => `${part.needWords(x)} (${part.needHas(x)})`), asks = a.needs ?? [], everyone = [me, ...a.members], judged = new Map(everyone.map((id) => [id, needsFor(world, ctx.save, a, id, ctx.now())]));
    const standing = (id, i) => { const x = judged.get(id)[i], who = id === me ? ctx.save.airline : airlineOf(world, id); return `<li><span>${named(who)}${part.needHas(x) ? `<small>${part.needHas(x)}</small>` : ''}</span>${part.needPill(x)}${a.own && x.own ? `<button type="button" class="button" data-judge="${i}" data-who="${esc(id)}" aria-label="${x.met ? 'Mark as Not Met' : 'Mark as Met'}, ${esc(who.name)}">${x.met ? 'Mark as Not Met' : 'Mark as Met'}</button>` : ''}</li>`; };
    root.innerHTML = `<div class="page pa-page">${part.banner(a, 'Alliance Members')}
      ${asking.length ? `<section class="card"><header class="card-head"><div><h2>Asking to Join</h2><p>Each new member adds ${fmt.money(rules.dues.perMember)} a week to your dues.</p></div></header><ul class="pa-list ally-asking">${asking.map((x) => `<li><span><b>${link(x)}</b><small>${near(meets(x.id))}</small>${short(x.id).length ? `<small class="bad">Not met: ${short(x.id).join('. ')}</small>` : ''}</span><span><b>${fmt.whole(airlineWeek(world, ctx.save, x.id, day).aircraft)}</b><small>Aircraft</small></span><span class="pa-end"><button type="button" class="button is-main" data-admit="${esc(x.id)}" ${room ? '' : 'disabled'}>Accept</button><button type="button" class="button" data-refuse="${esc(x.id)}">Say No</button></span></li>`).join('')}</ul>${room ? '' : `<p class="hint">${part.WRONG.full}</p>`}</section>` : ''}
      <section class="card"><header class="card-head"><div><h2>Members</h2><p>${fmt.whole(a.members.length + 1)} of ${fmt.whole(rules.mostMembers)}</p></div></header><ul class="pa-list ally-members ${a.own && a.members.length ? 'ally-leads' : ''}"><li><span><b>${named(ctx.save.airline)}</b><small>From ${city(ctx.save.airline.home)}</small></span><span></span><span class="pa-end">${pill(a.own ? 'You Lead It' : 'You', 'is-good')}</span></li>${a.members.map((id) => { const x = airlineOf(world, id), w = airlineWeek(world, ctx.save, id, day); return `<li><span><b>${link(x)}</b><small>From ${city(x.home)}</small></span><span><b>${fmt.whole(w.flights)}</b><small>Flights a Week, ${fmt.whole(meets(id))} from Your Airports</small></span><span class="pa-end">${a.own ? `${two('pass', id, 'Make Leader')}${two('remove', id, 'Remove')}` : a.leader === id ? pill('Leader') : ''}</span></li>`; }).join('')}</ul></section>
      ${asks.length ? `<section class="card"><header class="card-head"><div><h2>Requirements</h2><p>${a.own ? 'The game checks the ones with a number. You say who meets the ones you wrote.' : 'What your leader asks of members. Your leader says who meets the ones in words.'}</p></div></header><ul class="ally-needs">${asks.map((x, i) => `<li><h3>${part.needWords(x)}</h3><ul>${everyone.map((id) => standing(id, i)).join('')}</ul></li>`).join('')}</ul></section>` : ''}
      ${a.own ? `<section class="card"><header class="card-head"><div><h2>Invite an Airline</h2><p>They have ${part.days(rules.answerDays)} to answer.${room ? '' : ` ${part.WRONG.full}`}</p></div></header>${free.length ? `<ul class="pa-list ally-invite">${free.map(({ x, n }) => { const i = invited.get(x.id); return `<li><span><b>${link(x)}</b><small>${near(n)}</small></span><span>${i ? `<b>${part.left(i.until)}</b><small>Left to Answer</small>` : ''}</span><span class="pa-end">${i ? `<button type="button" class="button" data-uninvite="${esc(x.id)}">Take Back</button>` : `<button type="button" class="button" data-invite="${esc(x.id)}" ${room ? '' : 'disabled'}>Invite</button>`}</span></li>`; }).join('')}</ul>` : '<p class="empty">Every other player is in an alliance already, or there is nobody else yet.</p>'}</section>` : ''}</div>`;
  }
  async function onClick(e) {
    const button = e.target.closest('button'), d = button?.dataset ?? {}, was = sure; sure = null;
    if (d.judge) { const { needs } = part.mine(), i = Number(d.judge), { who } = d, met = needs[i].met.includes(who); await part.send(root, met ? 'Marked as not met.' : 'Marked as met.', 'setNeeds', needs.map((x, k) => (k === i ? { ...x, met: met ? x.met.filter((id) => id !== who) : [...x.met, who] } : x))); draw(); [...root.querySelectorAll(`[data-judge="${i}"]`)].find((b) => b.dataset.who === who)?.focus({ preventScroll: true }); return; }
    if (d.two && was !== `${d.two} ${d.id}`) { sure = `${d.two} ${d.id}`; draw(); root.querySelector(`[data-two="${d.two}"][data-id="${d.id}"]`)?.focus(); return; }
    const [what, id] = d.two ? [d.two, d.id] : Object.entries(d)[0] ?? []; if (!what) { if (was) draw(); return; } const name = airlineOf(world, id)?.name ?? 'It';
    await part.send(root, { admit: `${name} is in your alliance.`, refuse: `You said no to ${name}.`, invite: `${name} is invited. The Inbox will tell you what they say.`, uninvite: 'You took the invitation back.', pass: `${name} leads it now.`, remove: `${name} is out of your alliance.` }[what], what, id); draw();
  }
  root.addEventListener('click', onClick); ctx.relayout = draw; draw(); part.hear(root, draw);
  return () => root.removeEventListener('click', onClick);
}
