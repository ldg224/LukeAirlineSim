// Every airline the player has: open one, start another, move money and aircraft between them, and see the routes they share. #your-airlines/start founds another, on the page that founds the first (app/main.js).
import { esc, icon, pageHead, pill, placeName } from '../dom.js';
import { tail } from '../tail.js';
import { pictureOfPlane } from '../aircraft-picture.js';
import { DAY } from '../../sim/clock.js';
import { airportOf } from '../../sim/demand.js';
import { typeFacts, typeOf } from '../../sim/fleet.js';
import { daysFlown } from '../../sim/story.js';
import { cantClose, cantMove, cantStart, idOf, overlapOf, summaryOf } from '../../sim/systems/sisters.js';

export const styles = ['airports.tokens', 'airports', 'airlines.tokens', 'airlines', 'sisters.tokens', 'sisters', 'plane.tokens', 'plane', 'aircraft-picture'];
export const needs = ['planes'];

export function show(root, ctx) {
  const { world, save, fmt, now, sisters } = ctx, rules = world.sisters, me = idOf(save), city = (iata) => esc(placeName(airportOf(world, iata))); let list = [], away = false, from = me, to = null, plane = null, closing = null;
  const no = cantStart(world, save, sisters.count()), why = no && { most: `You have ${fmt.whole(rules.most)} airlines, the most you can have.`, aircraft: `${esc(save.airline.name)} needs ${fmt.whole(rules.needsAircraft)} aircraft before you can start another airline. It has ${fmt.whole(save.fleet.length)}.`, cash: `A new airline needs ${fmt.money(rules.leastMove)} to begin with. ${esc(save.airline.name)} has ${fmt.money(save.cash)}.` }[no.kind];
  root.innerHTML = `<div class="page">${pageHead('Your Airlines', 'Each airline has its own aircraft, staff and money. They all keep flying while you play another.', no ? '' : `<a class="button is-main" href="#your-airlines/start">Start Another Airline</a>`)}${why ? `<p class="hint">${why}</p>` : ''}<section class="card" data-list></section><div class="sis-more" data-more></div></div>`;
  const $ = (q) => root.querySelector(q), by = (id) => list.find((x) => idOf(x.save) === id), name = (id) => esc(by(id).save.airline.name);
  const profit = (s) => daysFlown(world, s).filter((d) => d.at > now() - rules.profitDays * DAY).reduce((n, d) => n + d.profit, 0);
  const row = (x) => { const s = x.save, id = idOf(s), closed = s.loans?.closedAt; return `<li><span class="line-tail">${tail(s.airline)}</span><div class="sis-who"><b>${esc(s.airline.name)}</b><small>${esc(s.airline.iata)}, ${city(s.airline.home)}</small></div><dl><div><dt>Cash</dt><dd class="${s.cash < 0 ? 'bad' : ''}">${fmt.money(s.cash)}</dd></div><div><dt>Flight Profit, ${fmt.count(rules.profitDays, 'Day', 'Days')}</dt><dd>${fmt.money(profit(s))}</dd></div><div><dt>Aircraft</dt><dd>${fmt.whole(s.fleet.length)}</dd></div></dl><div class="sis-do">${x.open ? pill('Open Now', 'is-good') : `<button type="button" class="button" data-open="${x.at}">Open${closed ? ' (Closed)' : ''}</button><button type="button" class="button" data-close="${id}">Close Down</button>`}</div>${closing === id ? closeBox(x) : ''}</li>`; };
  function closeBox(x) {
    const wrong = cantClose(x.save), words = wrong && { aircraft: 'Move, sell or hand back its aircraft first.', loans: 'Pay back its loans first.', debt: 'It owes money. Move enough to it first.' }[wrong.kind];
    return `<div class="sis-close" role="group"><p>${wrong ? words : `${name(closing)} closes for good, and its ${fmt.money(x.save.cash)} comes to ${esc(save.airline.name)}.`}</p><p class="actions">${wrong ? '' : '<button type="button" class="button is-bad" data-yes>Close It Down</button>'}<button type="button" class="button" data-no>${wrong ? 'Go Back' : 'Keep It'}</button></p></div>`;
  }
  // The routes the open airline shares with the others, and how much they take from each other.
  function shared() {
    const mine = summaryOf(world, save).routes, rows = save.sisters.others.flatMap((s) => Object.keys(s.routes).filter((id) => mine[id]).map((id) => { const [a, b] = id.split('-'), theirs = s.routes[id]; return { id, s, a, b, fares: [mine[id].fares[a], theirs.fares[a]], share: overlapOf(world, mine[id], theirs, a) }; }));
    return rows.length ? `<section class="card"><header class="card-head"><div><h2>Routes You Share</h2><p>The more your fares and cabins differ, the fewer passengers you take from each other.</p></div></header><ul class="sis-shared">${rows.map((x) => `<li><div class="sis-who"><a href="#routes/${x.id}">${city(x.a)} to ${city(x.b)}</a><small>With ${esc(x.s.name)}</small></div><dl><div><dt>Your Fare</dt><dd>${fmt.money(x.fares[0])}</dd></div><div><dt>Their Fare</dt><dd>${fmt.money(x.fares[1])}</dd></div><div><dt>After the Same People</dt><dd>${fmt.percent(x.share)}</dd></div></dl></li>`).join('')}</ul></section>` : '';
  }
  const pickers = (what) => `<div class="field-row"><div class="field"><label for="${what}-from">From</label><span class="choose"><select id="${what}-from" data-from>${list.map((x) => `<option value="${idOf(x.save)}" ${idOf(x.save) === from ? 'selected' : ''}>${esc(x.save.airline.name)}</option>`).join('')}</select>${icon('chevron-right')}</span></div><div class="field"><label for="${what}-to">To</label><span class="choose"><select id="${what}-to" data-to>${list.filter((x) => idOf(x.save) !== from).map((x) => `<option value="${idOf(x.save)}" ${idOf(x.save) === to ? 'selected' : ''}>${esc(x.save.airline.name)}</option>`).join('')}</select>${icon('chevron-right')}</span></div></div>`;
  const reasons = { selling: 'Up for auction', check: 'Has a check booked', busy: 'Has flights planned' };
  function craft(a) {
    const s = by(from).save, stop = cantMove(world, s, a.id, now()), facts = typeFacts(world, typeOf(world, a));
    return `<label class="sis-plane ${stop ? 'is-off' : ''}"><input type="radio" name="plane" value="${a.id}" ${stop ? 'disabled' : ''} ${plane === a.id ? 'checked' : ''}>${pictureOfPlane(world, s, a, 'sis-photo')}<span><b>${esc(a.registration)}</b><small>${esc(facts.name)}</small><small class="${stop ? 'bad' : 'good'}">${stop ? reasons[stop.kind] : `Ready at ${city(a.at)}`}</small></span></label>`;
  }
  function draw() {
    if (away) return; $('[data-list]').innerHTML = `<ul class="sis-list">${list.map(row).join('')}</ul>${list.length > 1 ? `<p class="sis-total"><span>Together</span><b>${fmt.money(list.reduce((n, x) => n + x.save.cash, 0))}</b> in cash, <b>${fmt.count(list.reduce((n, x) => n + x.save.fleet.length, 0), 'aircraft', 'aircraft')}</b></p>` : ''}`;
    if (list.length < 2) { $('[data-more]').innerHTML = ''; return; } if (!by(from)) from = me; if (!by(to) || to === from) to = idOf(list.find((x) => idOf(x.save) !== from).save); const { fleet } = by(from).save; if (!fleet.some((a) => a.id === plane)) plane = null;
    $('[data-more]').innerHTML = `<form class="card side-card" data-money novalidate><h2>Move Money</h2>${pickers('money')}<div class="field"><label for="amount">Amount</label><input id="amount" type="number" inputmode="numeric" min="1"></div><p class="problem" role="alert"></p><p class="actions"><button class="button is-main">Move Money</button></p></form>
      <form class="card side-card" data-planes novalidate><h2>Move an Aircraft</h2>${pickers('plane')}<div class="sis-planes" role="radiogroup" aria-label="Aircraft">${fleet.length ? fleet.map(craft).join('') : `<p class="hint">${name(from)} has no aircraft.</p>`}</div><p class="hint">Its lease and deposit, or what you paid for it, go with it. Its flights have to be cleared first.</p><p class="problem" role="alert"></p><p class="actions"><button class="button is-main" ${plane === null ? 'disabled' : ''}>Move Aircraft</button></p></form>${shared()}`;
  }
  async function load() { const found = await sisters.all(); if (!away) { list = found; draw(); } }
  let busy = false; const once = async (job) => { if (busy) return; busy = true; try { await job(); } catch (error) { console.error(error); ctx.notice(error.message); } finally { busy = false; } };
  root.onclick = (e) => {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) return;
    if (d.open) once(() => sisters.open(Number(d.open))); else if (d.close) { closing = d.close; draw(); $('.sis-close button').focus(); } else if ('no' in d) { closing = null; draw(); }
    else if ('yes' in d) once(async () => { const gone = by(closing).save.airline.name, done = await sisters.close(closing); closing = null; if (!done.problem) ctx.notice(`${gone} has closed.`); if (!away) ctx.redraw(); });
  };
  root.onchange = (e) => { const { dataset: d, name: box, value } = e.target; if ('from' in d) { from = value; plane = null; draw(); } else if ('to' in d) { to = value; draw(); } else if (box === 'plane') { plane = Number(value); $('[data-planes] .button').disabled = false; } };
  root.onsubmit = (e) => {
    e.preventDefault(); const form = e.target, money = 'money' in form.dataset, amount = Math.round(Number(form.querySelector('#amount')?.value)), problem = form.querySelector('.problem'), [a, b] = [name(from), name(to)], reg = !money && by(from).save.fleet.find((x) => x.id === plane)?.registration;
    if (!money && plane === null) return;
    once(async () => {
      const done = await sisters.move(from, to, money ? { amount } : { aircraft: plane }); if (away) return;
      if (done.problem) { problem.textContent = done.problem.kind === 'cash' ? `${by(from).save.airline.name} is ${fmt.money(done.problem.short)} short.` : done.problem.kind === 'amount' ? 'Type an amount above zero.' : 'This aircraft can’t move now.'; return; }
      ctx.notice(money ? `${fmt.money(amount)} moved to ${by(to).save.airline.name}.` : `${reg} moved to ${by(to).save.airline.name}.`); ctx.refreshMenu(); plane = null; await load();
    });
  };
  load(); return () => { away = true; root.onclick = root.onchange = root.onsubmit = null; };
}
