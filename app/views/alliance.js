// The player's alliance at a glance. Outside one: the alliances that could be joined, and starting a new one.
import { esc, pill, placeName, pageHead } from '../dom.js';
import { tail } from '../tail.js';
import { allyParts } from '../ally.js';
import { airlineOf } from '../../sim/airlines.js';
import { allianceWeek } from '../../sim/alliances.js';
import { airportOf } from '../../sim/demand.js';
import { weekByRoute } from '../../sim/routes.js';
import { freightByRoute } from '../../sim/cargo.js';
import { askedIn, chanceWord } from '../../sim/partnerships.js';
import { duesFor, joinChance, needsOf } from '../../sim/alliance.js';
import { askToJoin, found } from '../../sim/systems/alliance.js';

export const styles = ['partners.tokens', 'partners', 'ally'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt, fig } = ctx, { allianceRules: rules } = world, part = allyParts(ctx), { WRONG } = part, week = (alliance) => { const as = { ...ctx.save, alliance: { ...ctx.save.alliance, ...alliance } }, rows = weekByRoute(world, as, ctx.now()), freight = new Map(freightByRoute(world, as, rows).map((x) => [x.route.id, x])); return rows.map((r) => ({ ...r, freight: freight.get(r.route.id) })); }, sum = (rows) => rows.reduce((n, r) => n + r.week.profit + r.freight.profit, 0), alone = { joined: null, own: null }, city = (iata) => esc(placeName(airportOf(world, iata)));
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, chosen: world.alliances.alliances[0].id, name: '', motto: '', code: '', about: '', colour: rules.colours[0] };

  function drawMember(a) {
    const now = week({}), without = week(alone), facts = allianceWeek(world, ctx.save, a, part.day()), brings = now.map((r) => { const old = without.find((x) => x.route.id === r.route.id); return { route: r.route, people: Math.round(askedIn(r.week) - askedIn(old.week)), kg: Math.round(r.freight.asked - old.freight.asked) }; }).sort((x, y) => y.people - x.people), strip = [['Members', fmt.whole(a.members.length + 1), `Out of ${fmt.whole(rules.mostMembers)}, with You`], ['Airports', fmt.whole(facts.airports.length), 'They Fly To'], ['Brings You', fmt.money(Math.round(sum(now) - sum(without))), 'More Profit a Week'], ['Dues', fmt.money(duesFor(world, ctx.save, a.members.length)), 'A Week']];
    root.innerHTML = `<div class="page pa-page">${part.banner(a, esc(a.motto))}<dl class="card strip pa-strip">${strip.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${fig(value)}</dd><p>${note}</p></div>`).join('')}</dl>
      ${a.about ? `<section class="card"><header class="card-head"><h2>About</h2></header><p class="ally-words">${esc(a.about)}</p></section>` : ''}
      <section class="card"><header class="card-head"><div><h2>What It Does for Your Routes</h2><p>How many more ask to fly with you, or to send freight. More flights of theirs at your airports bring more.</p></div></header>${brings.length && a.members.length ? `<ul class="pa-list ally-brings">${brings.map((x) => `<li><span><b>${x.route.ends.map(city).join(' to ')}</b></span><span class="pa-money"><b>+${fmt.whole(x.people)}</b><small>People a Week</small></span><span class="pa-money"><b>+${fmt.whole(x.kg)} kg</b><small>Freight a Week</small></span></li>`).join('')}</ul>` : `<p class="empty">${a.members.length ? 'Plan a route and members will start to sell it.' : 'Your alliance has no other members yet. Invite some in the menu under Alliance, in Members.'}</p>`}<p class="hint">Our estimate, for a normal week.</p></section></div>`;
  }
  function side() {
    const a = world.alliances.alliances.find((x) => x.id === kept.chosen), { percent, parts } = joinChance(world, ctx.save, a, part.day()), needs = needsOf(world, ctx.save), waiting = ctx.save.alliance.asks.some((x) => x.id === a.id), refused = ctx.save.alliance.refused.some((x) => x.id === a.id), wrong = waiting ? 'waiting' : refused ? 'refused' : needs.some((n) => !n.ok) ? 'needs' : ctx.save.cash < rules.joining ? 'cash' : null, row = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`;
    return `<h2>${esc(a.name)}</h2><div class="pa-chance"><b>${fmt.whole(percent)}%</b><span>${chanceWord(world, percent)}<small>Chance They Say Yes</small></span></div><span class="meter"><i style="--v:${percent / 100}"></i></span><details class="pa-why"><summary>What They Think About</summary><ul>${parts.map((p) => `<li><span>${p.name}</span><b>${p.points > 0 ? '+' : ''}${fmt.whole(p.points)}</b></li>`).join('')}</ul></details>
      <dl>${row('Brings You', fmt.change(Math.round(sum(week({ joined: a.id })) - sum(week({})))), 'more profit a week')}${row('Dues', fmt.money(duesFor(world, ctx.save, a.members.length)), 'a week, more as you grow')}${row('Joining', fmt.money(rules.joining), 'once, when they agree')}</dl>${wrong ? `<p class="${waiting ? 'hint' : 'bad'}" role="status">${WRONG[wrong]}</p>` : ''}<button type="button" class="button is-main" data-join ${wrong ? 'disabled' : ''}>Ask to Join</button><p class="hint">Our estimate, for a normal week.</p>`;
  }
  const NEEDS = { aircraft: 'Aircraft', routes: 'Routes', image: 'Airline Image' };
  function drawAlone() {
    root.innerHTML = `<div class="page pa-page">${pageHead('Alliance Overview', 'Members sell each other\'s flights and share lounges. You can be in one alliance at a time.')}
      <div class="pa-build"><div class="pa-stack"><section class="card"><header class="card-head"><h2>Join an Alliance</h2></header><div class="pa-picks">${world.alliances.alliances.map((a) => `<label class="pa-pick"><input type="radio" name="ally-join" value="${a.id}" ${a.id === kept.chosen ? 'checked' : ''}><span><b>${esc(a.name)}</b><small>${esc(a.motto)}. ${fmt.whole(a.members.length)} of ${fmt.whole(rules.mostMembers)} members.</small></span><span class="ally-paint">${a.members.map((m) => tail(airlineOf(world, m))).join('')}</span></label>`).join('')}</div></section>
        <section class="card"><header class="card-head"><div><h2>What They Look For</h2><p>Every alliance asks for these first.</p></div></header><ul class="pa-list ally-needs">${needsOf(world, ctx.save).map((n) => `<li><span><b>${NEEDS[n.id]}</b></span><span>${fmt.whole(n.have)}<small>Needs ${fmt.whole(n.need)}</small></span><span class="pa-end">${n.ok ? pill('Ready', 'is-good') : pill('Not Yet', 'is-warn')}</span></li>`).join('')}</ul></section></div>
        <section class="card pa-side" data-side aria-live="polite">${side()}</section></div>
      <section class="card"><header class="card-head"><div><h2>Start Your Own</h2><p>Costs ${fmt.money(rules.founding)}, then ${fmt.money(rules.invite)} for each airline you invite. You choose the members, and others can ask to join.</p></div></header>${part.form(kept)}<div class="ally-actions"><button type="button" class="button" data-found ${ctx.save.cash < rules.founding ? 'disabled' : ''}>Start Alliance</button>${ctx.save.cash < rules.founding ? '<span class="bad">There isn\'t enough cash.</span>' : ''}</div></section></div>`;
  }
  function draw() { const a = part.mine(); if (a) drawMember(a); else drawAlone(); }
  function onClick(e) {
    if (e.target.closest('[data-join]')) { const { problem } = ctx.act('alliance', (mine, save, out) => askToJoin(world, save, mine, out, kept.chosen, part.day())) ?? {}; ctx.notice(problem ? WRONG[problem.kind] : 'You asked to join. They will answer in a few days.'); draw(); }
    if (e.target.closest('[data-found]')) { Object.assign(kept, part.read(root)); const { problem } = ctx.act('alliance', (mine, save, out) => found(world, mine, out, kept)) ?? {}; ctx.notice(problem ? WRONG[problem.kind] : `${kept.name.trim()} has started.`); if (!problem) draw(); }
  }
  function onInput(e) { if (e.target.name === 'ally-join') { kept.chosen = e.target.value; root.querySelector('[data-side]').innerHTML = side(); } if (e.target.closest('.pa-form')) Object.assign(kept, part.read(root)); }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); };
}
