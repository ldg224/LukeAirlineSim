// The cabin of one of your aircraft: how clean it is and how worn its seats are, your designs that fit it, and everything a change would take before you pay for it.
import { esc, icon, pill } from '../dom.js';
import { hasNoSeats, wearName, yearsLeft } from '../../sim/cabin-care.js';
import { cameOf, craftOf, typeOf } from '../../sim/fleet.js';
import { find } from '../../sim/cabin.js';
import { sameCabin } from '../../sim/fitting.js';
import { weekOf } from '../../sim/systems/maintenance.js';
import { fittingFor, fitCabin, takeSeats, takingFor } from '../../sim/systems/seats.js';
import { act, startDates } from '../../sim/live.js';
import { droppedLine } from '../week.js';

export function showCabin(box, ctx, plane) {
  const { world, save, fmt, home, planOf } = ctx, cat = world.cabin, now = ctx.now(), craft = craftOf(world, plane), type = find(world.aircraft, typeOf(world, plane)), out = hasNoSeats(save, plane.id), care = save.seats.planes[plane.id], own = plane.cabin ?? null;
  // The design it already has is the first choice, so it isn't listed again. One whose seats are out can have the same cabin back.
  const designs = [...(out ? [{ ...own, id: 'back' }] : []), ...save.cabins.filter((d) => d.aircraft === type.id && !(own && sameCabin(own, d)))], className = (id) => find(cat.classes, id).name, when = (ms) => `${fmt.day(ms, home.zone)}, ${fmt.time(ms, home.zone)}`;
  // chosen is a design to fit. work is something to do to the cabin it has: 'fresh' for new seats, or 'out' to take some out, with kind for one class.
  let chosen = null, work = null, kind = null, at = now;
  const classesOf = (d) => { const plan = planOf(d), all = new Map(); d.cabins.forEach((c, i) => all.set(c.class, (all.get(c.class) ?? 0) + plan.cabins[i].seats)); return [...all].map(([id, seats]) => ({ class: id, seats })).filter((c) => c.seats); };
  const mix = (list) => `<span class="ac-bar" aria-hidden="true">${list.map((c) => `<i style="--n:${c.seats};--c:var(--class-${esc(c.class)})"></i>`).join('')}</span><span class="ac-mix">${list.map((c) => `<span style="--c:var(--class-${esc(c.class)})">${esc(className(c.class))} <b>${fmt.whole(c.seats)}</b></span>`).join('')}</span>`;
  const quotes = new Map(designs.map((d) => [d, fittingFor(world, save, plane, d, now)])), nowSeats = out ? 0 : craft.seats;
  const more = (n) => (n ? `<small class="${n > 0 ? 'good' : 'bad'}">${n > 0 ? '+' : '-'}${fmt.whole(Math.abs(n))}</small>` : '');
  const option = (d) => {
    const q = d && quotes.get(d), seats = d ? q.plan.seats : nowSeats, name = d ? d.name : out ? world.cabinCare.noSeats : own?.name ?? 'As Leased', list = d ? classesOf(d) : out ? [] : craft.cabins;
    return `<label class="ac-row"><input type="radio" name="ac-cabin" value="${d ? d.id : ''}" ${d === chosen ? 'checked' : ''}><span class="ac-name"><b>${esc(name)}</b>${list.length ? mix(list) : '<small>They are in Seat Inventory, or sold.</small>'}</span><span class="ac-seats"><b>${fmt.whole(seats)}</b> seats${d && !out ? more(seats - nowSeats) : ''}</span><span class="ac-price">${!d ? (out ? pill('Can’t Carry Passengers', 'is-warn') : pill('Fitted Now', 'is-good')) : q.why === 'fits' ? '<span class="bad">Does Not Fit</span>' : `<b>${fmt.money(q.total)}</b>`}</span></label>`;
  };
  // How clean it is and how worn its seats are, in the words of the plan: 82% clean, seats half worn.
  function state() {
    if (out) return ''; const { hours } = weekOf(world, save, plane, now), left = yearsLeft(world, save, plane, hours), worn = care.wear >= world.cabinCare.wearWarns;
    const one = (name, value, share, look, text) => `<div><dt>${name}</dt><dd>${value}</dd><span class="meter ${look}"><i style="--v:${share}"></i></span><p>${text}</p></div>`;
    return `<dl class="ac-care">${one('Clean', fmt.percent(care.clean), care.clean, care.clean < world.cabinCare.cleanWarns ? 'is-warn' : '', 'Its service profile says how well it is cleaned. A check makes it spotless.')}${one('Seats', wearName(world, care.wear), 1 - care.wear, worn ? 'is-warn' : '', left === null ? 'They wear with every hour it flies.' : left < world.cabinCare.soonYears ? 'Worn out soon, at the hours it flies now.' : `About ${fmt.one(left)} years left, at the hours it flies now.`)}</dl>`;
  }

  // Tries the change on a copy of the airline, so the flights it would cost are the ones that really go.
  function lost(change) {
    const done = act(save, now, world, 'seats', change); if (done.problem) return { problem: done.problem };
    const kept = new Set(done.save.flights.map((f) => f.id)); return { flights: save.flights.filter((f) => f.aircraft === plane.id && f.seats && !f.left && !kept.has(f.id)).length, dropped: done.dropped };
  }
  const line = (name, value, look = '') => `<tr class="${look}"><th scope="row">${name}</th><td>${value}</td></tr>`;
  const reasons = (q) => ({ fits: 'This design does not fit. Open it in Cabin Configuration to see what is wrong.', busy: `It is being worked on until ${when(plane.readyAt)}.`, cash: `You are ${fmt.money(q.total - save.cash)} short.`, week: 'It has a week to fly. Stop its week in Schedules, and let its last flights land.', selling: 'It is up for sale. Take it back first.', leaving: 'It is leaving your airline.' })[q.why];
  // Everything under the prices: what else the work means, how long it takes, and the button.
  function ending(q, change, button) {
    const gone = q.why && q.why !== 'cash' ? null : q.why === 'cash' ? {} : lost(change), told = gone?.dropped?.lost ? droppedLine(ctx, gone.dropped) : null, all = q.total + (gone?.dropped?.cost ?? 0), short = !q.why && all > save.cash;
    return `${gone && (q.last || gone.flights) ? `<table class="facts"><tbody>${q.last ? line('Starts', `When it lands, ${when(q.startsAt)}`) : ''}${gone.flights ? line('Flights Lost', fmt.whole(gone.flights)) : ''}</tbody></table>` : ''}${told ? `<p class="${told.bad ? 'bad' : 'hint'}">${told.text}</p>${told.bad ? `<p class="hint">To lose nobody, stop its week from ${fmt.day(startDates(world, save, now).at(-1), home.zone)}, then do this.</p>` : ''}` : ''}
      ${gone?.problem ? '<p class="problem">Its week could not start again with this cabin. Change its flights first.</p>' : ''}${q.why ? `<p class="problem">${reasons(q)}</p>` : short ? `<p class="problem">You are ${fmt.money(all - save.cash)} short.</p>` : ''}
      ${q.why && q.why !== 'cash' ? '' : `<p class="ac-away">${icon('clock')}<span><b>${esc(plane.registration)} Can’t Fly for ${fmt.lastsFull(q.ms)}.</b> The work ${q.last ? 'starts when it lands and ' : ''}ends ${when(q.readyAt)}.${save.fleet.length > 1 ? '' : ' It is your only aircraft, so nothing earns money until then.'}</span></p>`}
      <p class="actions"><button type="button" class="button is-main" data-do ${q.why || gone?.problem || short ? 'disabled' : ''}>${button(fmt.money(all))}</button>${work ? '<button type="button" class="button" data-keep>Leave It As It Is</button>' : ''}</p><p class="hint">Prices and days are estimates.</p>`;
  }
  const fit = (design, fresh = false) => (_, copy, hand) => fitCabin(world, copy, hand, plane.id, design, at, fresh), take = (_, copy, hand) => takeSeats(world, copy, hand, plane.id, kind, at), sums = (q) => `<table class="facts ac-sums"><tbody>${q.lines.filter((l) => l.amount).map((l) => line(l.name, fmt.money(l.amount))).join('')}${line('Total', fmt.money(q.total), 'is-total')}</tbody></table>`;
  // New seats in the cabin it has: its own design, or the layout it was leased with.
  const same = () => own ?? { ...cameOf(world, plane), aircraft: type.id };
  function nowSide() {
    const facts = `<table class="facts"><tbody>${line('Seats', fmt.whole(craft.seats))}${line('Screens', esc(find(cat.screens, craft.screens).name))}${line('Wi-Fi', esc(find(cat.wifi, craft.wifi).name))}${line('Meals It Can Carry', fmt.whole(craft.meals))}</tbody></table>`, busy = plane.readyAt > now;
    if (out) return `<h3>${world.cabinCare.noSeats}</h3><p>It can’t carry passengers until you fit a cabin. It is worth less without its seats, and can still be flown empty.</p><p class="hint">Seats in Seat Inventory are used first, so you only pay to put them back.</p>`;
    return `<h3>${esc(own?.name ?? 'The Layout It Came With')}</h3>${facts}<p class="actions"><button type="button" class="button" data-work="fresh" ${busy ? 'disabled' : ''}>Fit New Seats</button>${own ? `<button type="button" class="button" data-work="out" ${busy ? 'disabled' : ''}>Take Seats Out</button>` : ''}</p>
      ${own ? '' : '<p class="hint">Its seats belong to the company you lease it from, so they can’t go into your storage.</p>'}${designs.length ? '<p class="hint">Pick one of your designs to see what it would take.</p>' : `<p class="hint">You have no other designs for the ${esc(type.short)}. <a href="#cabins/new/${type.id}">Make one</a>, then come back to fit it.</p>`}`;
  }
  function freshSide() {
    const q = fittingFor(world, save, plane, same(), now, true), many = q.out.reduce((n, s) => n + s.count, 0);
    return `<h3>New Seats</h3><p class="dim">The same cabin with every seat new. ${own ? `The ${fmt.whole(many)} old ones go to Seat Inventory.` : 'The old ones go back to the company you lease it from.'}</p>${sums(q)}${ending(q, fit(same(), true), (price) => `Fit New Seats for ${price}`)}`;
  }
  function outSide() {
    const q = takingFor(world, save, plane, kind, now), kinds = craft.cabins.length > 1 ? `<div class="ac-kinds" role="radiogroup" aria-label="Seats to take out">${[{ class: null, seats: craft.seats }, ...craft.cabins].map((c) => `<label class="ac-kind"><input type="radio" name="ac-kind" value="${c.class ?? ''}" ${c.class === kind ? 'checked' : ''}><span>${c.class ? esc(className(c.class)) : 'Every Seat'}</span><b>${fmt.whole(c.seats)}</b></label>`).join('')}</div>` : '';
    return `<h3>Take Seats Out</h3>${kinds}<table class="facts ac-sums"><tbody>${line('Goes to Seat Inventory', fmt.count(q.count, 'seat', 'seats'))}${line('They Would Sell For', fmt.money(q.worth))}${line('The Work', fmt.money(q.total))}</tbody></table><p class="dim">${q.rest ? `It goes on flying with the other ${fmt.count(craft.seats - q.count, 'seat', 'seats')}.` : 'It can’t carry passengers until it has seats again.'}${plane.bought ? ' It is worth less without them.' : ''}</p>${ending(q, take, (price) => `Take Out ${fmt.count(q.count, 'Seat', 'Seats')} for ${price}`)}`;
  }
  function side() {
    if (work) return work === 'fresh' ? freshSide() : outSide(); if (!chosen) return nowSide();
    const q = quotes.get(chosen), stored = q.seats.reduce((n, s) => n + s.stored, 0), goes = q.out.reduce((n, s) => n + s.count, 0);
    return `<h3>${esc(chosen.name)}</h3>${sums(q)}${stored || goes || !own ? `<table class="facts"><tbody>${stored ? line('From Your Storage', `${fmt.count(stored, 'seat', 'seats')}, saving ${fmt.money(q.saved)}`) : ''}${goes ? line('Goes into Storage', fmt.count(goes, 'seat', 'seats')) : ''}${own ? '' : line('Seats It Came With', 'Go back to the company you lease from')}</tbody></table>` : ''}${ending(q, fit(chosen), (price) => `Fit It for ${price}`)}`;
  }
  function draw() {
    const shown = chosen ?? (out ? null : own);
    box.innerHTML = `<header class="card-head"><div><h2>Cabin</h2></div>${plane.readyAt > now ? pill(`Being Worked On Until ${when(plane.readyAt)}`) : ''}</header>${state()}<div class="ac-body"><div class="ac-main"><div class="ac-list" role="radiogroup" aria-label="Cabin">${[null, ...designs].map(option).join('')}</div>${shown ? ctx.cabinPlan(shown) : ''}</div><div class="ac-side" aria-live="polite">${side()}</div></div>`;
  }
  const focus = (what) => box.querySelector(what)?.focus({ preventScroll: true });
  box.onchange = (e) => {
    const { name, value } = e.target; if (name === 'ac-cabin') { chosen = designs.find((d) => String(d.id) === value) ?? null; work = null; draw(); focus('[name="ac-cabin"]:checked'); } else if (name === 'ac-kind') { kind = value || null; draw(); focus('[name="ac-kind"]:checked'); }
  };
  box.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.work) { ({ work } = b.dataset); kind = null; chosen = null; draw(); focus('[data-keep]'); return; } if ('keep' in b.dataset) { const was = work; work = null; draw(); focus(`[data-work="${was}"]`); return; } if (!('do' in b.dataset)) return;
    at = ctx.now(); const design = chosen, done = ctx.act('seats', work === 'out' ? take : work === 'fresh' ? fit(same(), true) : fit(design)); if (done.problem) { ctx.notice('That could not be done. Nothing was paid.'); ctx.redraw(); return; }
    const back = when(done.answer.job.readyAt); ctx.notice(work === 'out' ? `The seats are coming out of ${plane.registration}. The work ends ${back}.` : `${work === 'fresh' ? 'New seats are' : `${design.name} is`} being fitted to ${plane.registration}. It is back ${back}.`); ctx.redraw();
  };
  draw();
}
