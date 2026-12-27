// The cabin of one of your aircraft: what it has now, your designs that fit it, and everything a change would take before you pay for it.
import { esc, icon, pill } from '../dom.js';
import { craftOf, typeOf } from '../../sim/fleet.js';
import { find } from '../../sim/cabin.js';
import { sameCabin } from '../../sim/fitting.js';
import { fittingFor, fitCabin } from '../../sim/systems/seats.js';
import { act, startDates } from '../../sim/live.js';
import { droppedLine } from '../week.js';

export function showCabin(box, ctx, plane) {
  const { world, save, fmt, home, planOf } = ctx, cat = world.cabin, now = ctx.now(), craft = craftOf(world, plane), type = find(world.aircraft, typeOf(world, plane));
  // The design it already has is the first choice, so it isn't listed again.
  const designs = save.cabins.filter((d) => d.aircraft === type.id && !(plane.cabin && sameCabin(plane.cabin, d))), className = (id) => find(cat.classes, id).name, when = (ms) => `${fmt.day(ms, home.zone)}, ${fmt.time(ms, home.zone)}`;
  let chosen = null;
  const classesOf = (d) => { const plan = planOf(d), all = new Map(); d.cabins.forEach((c, i) => all.set(c.class, (all.get(c.class) ?? 0) + plan.cabins[i].seats)); return [...all].map(([kind, seats]) => ({ class: kind, seats })).filter((c) => c.seats); };
  const mix = (list) => `<span class="ac-bar" aria-hidden="true">${list.map((c) => `<i style="--n:${c.seats};--c:var(--class-${esc(c.class)})"></i>`).join('')}</span><span class="ac-mix">${list.map((c) => `<span style="--c:var(--class-${esc(c.class)})">${esc(className(c.class))} <b>${fmt.whole(c.seats)}</b></span>`).join('')}</span>`;
  const quotes = new Map(designs.map((d) => [d, fittingFor(world, save, plane, d, now)]));
  const more = (n) => (n ? `<small class="${n > 0 ? 'good' : 'bad'}">${n > 0 ? '+' : '-'}${fmt.whole(Math.abs(n))}</small>` : '');
  const option = (d) => {
    const q = d && quotes.get(d), seats = d ? q.plan.seats : craft.seats;
    return `<label class="ac-row"><input type="radio" name="ac-cabin" value="${d ? d.id : ''}" ${d === chosen ? 'checked' : ''}><span class="ac-name"><b>${esc(d ? d.name : plane.cabin?.name ?? 'As Leased')}</b>${mix(d ? classesOf(d) : craft.cabins)}</span><span class="ac-seats"><b>${fmt.whole(seats)}</b> seats${d ? more(seats - craft.seats) : ''}</span><span class="ac-price">${!d ? pill('Fitted Now', 'is-good') : q.why === 'fits' ? '<span class="bad">Does Not Fit</span>' : `<b>${fmt.money(q.total)}</b>`}</span></label>`;
  };

  // Tries the change on a copy of the airline, so the flights it would cost are the ones that really go.
  function lost(q, d) {
    const done = act(save, now, world, 'seats', (_, copy, out) => fitCabin(world, copy, out, plane.id, d, now)); if (done.problem) return { problem: done.problem };
    const kept = new Set(done.save.flights.map((f) => f.id)); return { flights: save.flights.filter((f) => f.aircraft === plane.id && f.seats && !f.left && !kept.has(f.id)).length, dropped: done.dropped };
  }
  const line = (name, value, kind = '') => `<tr class="${kind}"><th scope="row">${name}</th><td>${value}</td></tr>`;
  const reasons = (q) => ({ fits: 'This design does not fit. Open it in Cabin Configuration to see what is wrong.', busy: `Its new cabin is still being fitted, until ${when(plane.readyAt)}.`, cash: `You are ${fmt.money(q.total - save.cash)} short.` })[q.why];
  function side() {
    if (!chosen) return `<h3>${esc(plane.cabin?.name ?? 'The Layout It Came With')}</h3><table class="facts"><tbody>${line('Seats', fmt.whole(craft.seats))}${line('Screens', esc(find(cat.screens, craft.screens).name))}${line('Wi-Fi', esc(find(cat.wifi, craft.wifi).name))}${line('Meals It Can Carry', fmt.whole(craft.meals))}</tbody></table>
      ${designs.length ? '<p class="hint">Pick one of your designs to see what it would take.</p>' : `<p class="hint">You have no other designs for the ${esc(type.short)}. <a href="#cabins/new/${type.id}">Make one</a>, then come back to fit it.</p>`}`;
    const q = quotes.get(chosen), gone = q.why && q.why !== 'cash' ? null : q.why === 'cash' ? {} : lost(q, chosen), told = gone?.dropped?.lost ? droppedLine(ctx, gone.dropped) : null, all = q.total + (gone?.dropped?.cost ?? 0), short = !q.why && all > save.cash, stored = q.seats.reduce((n, s) => n + s.stored, 0), out = q.out.reduce((n, s) => n + s.count, 0);
    return `<h3>${esc(chosen.name)}</h3><table class="facts ac-sums"><tbody>${q.lines.filter((l) => l.amount).map((l) => line(l.name, fmt.money(l.amount))).join('')}${line('Total', fmt.money(q.total), 'is-total')}</tbody></table>
      <table class="facts"><tbody>${stored ? line('From Your Storage', `${fmt.count(stored, 'seat', 'seats')}, saving ${fmt.money(q.saved)}`) : ''}${out ? line('Goes into Storage', fmt.count(out, 'seat', 'seats')) : ''}${plane.cabin ? '' : line('Seats It Came With', 'Go back to the company you lease from')}${q.last ? line('Starts', `When it lands, ${when(q.startsAt)}`) : ''}${gone?.flights ? line('Flights Lost', fmt.whole(gone.flights)) : ''}</tbody></table>${told ? `<p class="${told.bad ? 'bad' : 'hint'}">${told.text}</p>${told.bad ? `<p class="hint">To lose nobody, stop its week from ${fmt.day(startDates(world, save, now).at(-1), home.zone)}, then fit the cabin.</p>` : ''}` : ''}
      ${gone?.problem ? '<p class="problem">Its week could not start again with this cabin. Change its flights first.</p>' : ''}${q.why ? `<p class="problem">${reasons(q)}</p>` : short ? `<p class="problem">You are ${fmt.money(all - save.cash)} short.</p>` : ''}
      ${q.why && q.why !== 'cash' ? '' : `<p class="ac-away">${icon('clock')}<span><b>${esc(plane.registration)} Can’t Fly for ${fmt.lastsFull(q.ms)}.</b> The work ${q.last ? 'starts when it lands and ' : ''}ends ${when(q.readyAt)}.${save.fleet.length > 1 ? '' : ' It is your only aircraft, so nothing earns money until then.'}</span></p>`}
      <button type="button" class="button is-main" data-fit ${q.why || gone?.problem || short ? 'disabled' : ''}>Fit It for ${fmt.money(all)}</button><p class="hint">Prices and days are estimates.</p>`;
  }
  function draw() {
    const shown = chosen ?? plane.cabin;
    box.innerHTML = `<header class="card-head"><div><h2>Cabin</h2></div>${plane.readyAt > now ? pill(`Being Fitted Until ${when(plane.readyAt)}`) : ''}</header><div class="ac-body"><div class="ac-main"><div class="ac-list" role="radiogroup" aria-label="Cabin">${[null, ...designs].map(option).join('')}</div>${shown ? ctx.cabinPlan(shown) : ''}</div><div class="ac-side" aria-live="polite">${side()}</div></div>`;
  }
  box.onchange = (e) => { if (e.target.name !== 'ac-cabin') return; chosen = designs.find((d) => String(d.id) === e.target.value) ?? null; draw(); box.querySelector(':checked').focus({ preventScroll: true }); };
  box.onclick = (e) => {
    if (!e.target.closest('[data-fit]')) return;
    const design = chosen, done = ctx.act('seats', (_, copy, out) => fitCabin(world, copy, out, plane.id, design, ctx.now()));
    ctx.notice(done.problem ? 'The cabin could not be fitted. Nothing was paid.' : `${design.name} is being fitted to ${plane.registration}. It is back ${when(done.answer.job.readyAt)}.`); ctx.redraw();
  };
  draw();
}
