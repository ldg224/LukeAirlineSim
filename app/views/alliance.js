// The player's alliance at a glance. Outside one: invitations, the alliances that could be joined, and starting a new one.
import { esc, placeName, pageHead } from '../dom.js';
import { tail } from '../tail.js';
import { allyParts } from '../ally.js';
import { airlineOf } from '../../sim/airlines.js';
import { allianceWeek, askProblem, duesFor, codeFor, groupCalled, isOffered, lookProblem, membersOf } from '../../sim/alliances.js';
import { airportOf } from '../../sim/demand.js';
import { weekByRoute } from '../../sim/routes.js';
import { freightByRoute } from '../../sim/cargo.js';
import { askedIn } from '../../sim/partnerships.js';

export const styles = ['partners.tokens', 'partners', 'ally'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt, fig } = ctx, { allianceRules: rules } = world, part = allyParts(ctx), { WRONG, me } = part, city = (iata) => esc(placeName(airportOf(world, iata))), sum = (rows) => rows.reduce((n, r) => n + r.week.profit + r.freight.profit, 0);
  // A normal week with these airlines as friends.
  const week = (friends) => { const as = { ...ctx.save, alliance: { ...ctx.save.alliance, friends } }, rows = weekByRoute(world, as, ctx.now()), freight = new Map(freightByRoute(world, as, rows).map((x) => [x.route.id, x])); return rows.map((r) => ({ ...r, freight: freight.get(r.route.id) })); };
  const inIt = (id) => membersOf(world, part.book(), id).map((m) => m.airline).filter((x) => x !== me && airlineOf(world, x)), groups = () => part.book().groups.filter((g) => g.state === 'open' && inIt(g.id).length), invites = () => part.book().invites.filter((i) => i.to === me && isOffered(i, ctx.now()) && groupCalled(part.book(), i.group));
  const blank = () => ({ me, chosen: null, name: '', motto: '', code: '', about: '', colour: rules.colours[0], art: {} }); if (kept?.me !== me) kept = blank();
  // The new alliance as everybody would see it.
  const preview = () => part.cover({ colour: kept.colour, name: kept.name.trim() || 'Your Alliance', code: codeFor(world, kept.name, kept.code) || '?' }, { text: esc(kept.motto), tag: 'h3', art: kept.art });

  function drawMember(a) {
    const now = week(a.members), without = week([]), facts = allianceWeek(world, ctx.save, a, ctx.now()), brings = now.map((r) => { const old = without.find((x) => x.route.id === r.route.id); return { route: r.route, people: Math.round(askedIn(r.week) - askedIn(old.week)) || 0, kg: Math.round(r.freight.asked - old.freight.asked) || 0 }; }).sort((x, y) => y.people - x.people), full = brings.some((x) => x.people > 0) && sum(now) <= sum(without), strip = [['Members', fmt.whole(a.members.length + 1), `Out of ${fmt.whole(rules.mostMembers)}, with You`], ['Airports', fmt.whole(facts.airports.length), 'All Members Together'], ['Brings You', fmt.money(Math.round(sum(now) - sum(without))), 'More Profit a Week'], ['Dues', fmt.money(duesFor(world, ctx.save, a.members.length)), 'A Week']];
    const early = a.members.some((id) => !part.book().friends.includes(id));
    root.innerHTML = `<div class="page pa-page">${part.banner(a, esc(a.motto))}<dl class="card strip pa-strip">${strip.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${fig(value)}</dd><p>${note}</p></div>`).join('')}</dl>
      ${a.about ? `<section class="card"><header class="card-head"><h2>About</h2></header><p class="ally-words">${esc(a.about)}</p></section>` : ''}
      <section class="card"><header class="card-head"><div><h2>What It Does for Your Routes</h2><p>How many more ask to fly with you, or to send freight. More flights of theirs at your airports bring more.</p></div></header>${brings.length && a.members.length ? `<ul class="pa-list ally-brings">${brings.map((x) => `<li><span><b>${x.route.ends.map(city).join(' to ')}</b></span><span class="pa-money"><b>+${fmt.whole(x.people)}</b><small>People a Week</small></span><span class="pa-money"><b>+${fmt.whole(x.kg)} kg</b><small>Freight a Week</small></span></li>`).join('')}</ul>` : `<p class="empty">${a.members.length ? 'Plan a route and members will start to sell it.' : 'There are no other members yet. Invite some in the menu under Alliance, in Members.'}</p>`}<p class="hint">Our estimate, for a normal week.${full ? ' Your aircraft are full already, so it takes more flights to earn from them.' : ''}${early ? ' A new member counts from midnight.' : ''}</p></section></div>`;
  }
  const row = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`, worth = (id) => { const others = inIt(id); return `<dl>${row('Brings You', fmt.change(Math.round(sum(week(others)) - sum(week([])))), 'more profit a week')}${row('Dues', fmt.money(duesFor(world, ctx.save, others.length)), 'a week, more as you grow')}${row('Joining', fmt.money(rules.joining), 'once, when they agree')}</dl>`; };
  function side() {
    const a = groupCalled(part.book(), kept.chosen); if (!a) return '<p class="empty">Choose an alliance.</p>'; const wrong = askProblem(world, part.book(), me, a.id, ctx.now()) ?? (ctx.save.cash < rules.joining ? 'cash' : null);
    return `${part.strip(a)}<h2>${esc(a.name)}</h2>${worth(a.id)}${a.needs?.length ? `<div><h3>What It Asks of Members</h3>${part.needList(a, me)}</div>` : ''}${wrong ? `<p class="${wrong === 'waiting' ? 'hint' : 'bad'}" role="status">${WRONG[wrong]}</p>` : ''}<button type="button" class="button is-main" data-ask ${wrong ? 'disabled' : ''}>Ask to Join</button><p class="hint">${esc(airlineOf(world, a.leader)?.name ?? 'Its leader')} leads it and will say yes or no. The figures are our estimate.</p>`;
  }
  const paints = (id) => `<span class="ally-paint">${inIt(id).map((m) => tail(airlineOf(world, m))).join('')}</span>`;
  function drawAlone() {
    const all = groups().filter((g) => !invites().some((i) => i.group === g.id)), asked = part.book().members.find((m) => m.airline === me && m.state === 'asked' && groupCalled(part.book(), m.group)), poor = ctx.save.cash < rules.joining; if (!all.some((g) => g.id === kept.chosen)) kept.chosen = all[0]?.id ?? null;
    root.innerHTML = `<div class="page pa-page">${pageHead('Alliance Overview', 'Members sell each other’s flights and share lounges. You can be in one alliance at a time.')}
      ${invites().length ? `<section class="card"><header class="card-head"><div><h2>You Are Invited</h2><p>Joining costs ${fmt.money(rules.joining)}, then dues every week.</p></div></header><ul class="pa-list ally-asking">${invites().map((i) => { const a = groupCalled(part.book(), i.group); return `<li><span class="ally-name">${part.badge(a)}<span><b>${esc(a.name)}</b><small>${esc(airlineOf(world, a.leader)?.name ?? 'Another Airline')} leads it</small>${a.needs?.length ? `<small>Asks of members: ${a.needs.map(part.needWords).join('. ')}.</small>` : ''}</span></span><span><b>${part.left(i.until)}</b><small>Left to Answer</small></span><span class="pa-end"><button type="button" class="button is-main" data-accept="${a.id}" ${poor ? 'disabled' : ''}>Join</button><button type="button" class="button" data-decline="${a.id}">Say No</button></span></li>`; }).join('')}</ul>${poor ? `<p class="hint bad">${WRONG.cash}</p>` : ''}</section>` : ''}
      ${asked ? `<section class="card"><header class="card-head"><div><h2>Waiting for ${esc(groupCalled(part.book(), asked.group).name)}</h2><p>You asked to join. Its leader hasn’t answered yet.</p></div></header><div class="ally-actions"><button type="button" class="button" data-back>Take It Back</button></div></section>` : ''}
      ${all.length ? `<div class="pa-build"><section class="card"><header class="card-head"><h2>Join an Alliance</h2></header><div class="pa-picks ally-picks">${all.map((a) => `<label class="pa-pick"><input type="radio" name="ally-join" value="${a.id}" ${a.id === kept.chosen ? 'checked' : ''}>${part.badge(a)}<span><b>${esc(a.name)}</b><small>${a.motto ? `${esc(a.motto)}. ` : ''}${fmt.whole(inIt(a.id).length)} of ${fmt.whole(rules.mostMembers)} members.</small></span>${paints(a.id)}</label>`).join('')}</div></section><section class="card pa-side" data-side aria-live="polite">${side()}</section></div>` : ''}
      <section class="card"><header class="card-head"><div><h2>Start Your Own</h2><p>${groups().length ? '' : 'Nobody has started one yet. '}Costs ${fmt.money(rules.founding)}. You invite others, and they can ask to join.</p></div></header>${part.form(kept)}${part.branding(kept, kept.art)}<div class="ally-preview"><h3>How It Will Look</h3><div data-preview>${preview()}</div></div><div class="ally-actions"><button type="button" class="button" data-found ${ctx.save.cash < rules.founding || asked ? 'disabled' : ''}>Start Alliance</button>${ctx.save.cash < rules.founding ? `<span class="bad">${WRONG.cash}</span>` : asked ? '<span class="hint">Take your request back first.</span>' : ''}</div></section></div>`;
  }
  function draw() { const a = part.mine(); if (a) drawMember(a); else drawAlone(); }
  async function onClick(e) {
    const { ask, back, accept, decline, found, noPicture } = e.target.closest('button')?.dataset ?? {};
    if (ask !== undefined) await part.send(root, 'You asked to join. The Inbox will tell you what they say.', 'ask', kept.chosen); else if (back !== undefined) await part.send(root, 'You took it back.', 'takeBack'); else if (accept) await part.send(root, `You are now in ${groupCalled(part.book(), accept)?.name}.`, 'accept', accept); else if (decline) await part.send(root, 'You said no.', 'decline', decline);
    else if (noPicture) { delete kept.art[noPicture]; }
    else if (found !== undefined) { Object.assign(kept, part.read(root)); const wrong = lookProblem(world, kept, part.book().groups); if (wrong) { ctx.notice(WRONG[wrong]); return; } if (!await part.send(root, `${kept.name.trim()} has started.`, 'found', kept, kept.art)) return; kept = blank(); } else return;
    draw();
  }
  async function onChange(e) { if (!e.target.dataset.picture) return; const art = await part.pictureFrom(e.target, kept.colour); if (!art) return; Object.assign(kept.art, art); if (root.isConnected && !part.mine()) draw(); }
  function onInput(e) { if (e.target.name === 'ally-colour') { kept.colour = e.target.value; root.querySelector('[data-preview]').innerHTML = preview(); } if (e.target.name === 'ally-join') { kept.chosen = e.target.value; root.querySelector('[data-side]').innerHTML = side(); } if (e.target.closest('.pa-form')) { Object.assign(kept, part.read(root)); root.querySelector('[data-preview]').innerHTML = preview(); } }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('change', onChange); ctx.relayout = draw; draw(); part.hear(root, draw);
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); };
}
