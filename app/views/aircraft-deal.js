// Two parts of an aircraft's own page after The Great Reset (app/views/aircraft-one.js): its lease or what it is worth, with handing it back and selling it, and the paint it came in.
import { inShared } from '../../sim/living-skies.js';
import { airportOf } from '../../sim/demand.js';
import { esc, pill, placeName } from '../dom.js';
import { forSale, leaseEnd, leavingOf } from '../../sim/aircraft-market.js';
import { inOldPaint, typeOf } from '../../sim/fleet.js';
import { paintJob, paintNow, paintWaits, stopPainting } from '../../sim/fleet-work.js';
import { closeOf, startOfDay } from '../../sim/market.js';
import { liveryOf } from '../../sim/systems/brand.js';
import { cantSell, keepIt, leaveLater, sellOne, today } from '../../sim/systems/market.js';
import { giveUp } from '../../sim/systems/orders.js';
import { isPromised, rentedUnder } from '../../sim/aircraft-deals.js';
import { rentedBox } from '../deal.js';
import { planeOf } from '../plane.js';
import { yourNote, yourWhen, yourZone } from '../your-time.js';

const NO = { leased: '', busy: 'Stop its week in Schedules first, and let its last flights land.', bare: 'It has no engines. Put a set on it first, under Engines & Equipment.', seats: 'It has no seats. Fit a cabin first, on the Cabin tab.', leaving: 'It is already leaving your airline.', selling: 'It is already for sale.', cash: 'There isn’t enough cash for that.', promised: 'It is offered to another airline. Take that offer back first.', landed: 'It has just landed. Try again.', flying: 'It has just taken off. Try again.' };

export function showDeal(box, ctx, plane) {
  const { world, save, fmt, home } = ctx, { market: rules, orders, leases } = world, now = () => ctx.now(), id = plane.id, date = (ms) => fmt.date(ms, home.zone), row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`, facts = (rows) => `<table class="facts"><tbody>${rows.join('')}</tbody></table>`, night = (day) => `${fmt.weekday(startOfDay(world, save, day - 1), home.zone)} night`;
  // The Used Market is each player's own, so among real players there is nobody to make an offer.
  const alone = inShared(ctx.save); let way = alone ? 'now' : 'offers', asking = false, problem = '';
  const listing = save.market.list.find((x) => x.aircraft === id), day = today(world, save, now()), done = (answer, said, go) => { if (answer.problem) { asking = false; problem = answer.problem.kind === 'cash' ? `You are ${fmt.money(answer.problem.short)} short.` : NO[answer.problem.kind] ?? 'That could not be done.'; draw(); return; } ctx.notice(said); if (go) ctx.go(go); else ctx.redraw(); };
  const run = (work) => ctx.act('market', (_, mine, out) => work(mine, out));
  function selling() {
    const last = startOfDay(world, save, listing.day + rules.daysForSale);
    box.innerHTML = `<h2>For Sale</h2>${facts([row('Listed For', fmt.money(listing.value)), row('Next Offers Close', night(closeOf(world, save, listing, day))), row('On the List Until', date(last))])}<p>The best offer wins it. If nobody wants it by then, it stays yours.</p><p class="problem" role="alert">${problem}</p><p class="actions"><a class="button" href="#used-market/${esc(listing.id)}">See It on the Used Market</a><button type="button" class="button" data-keep>Stop Selling It</button></p>`;
  }
  if (rentedUnder(plane)) { rentedBox(box, ctx, plane); return; }
  function draw() {
    if (listing) { selling(); return; }
    const q = leavingOf(world, save, plane, now()), sell = q.kind === 'sell', no = isPromised(save, plane) ? 'promised' : sell && way === 'offers' ? cantSell(world, save, plane) : null, short = Math.max(0, -q.amount - save.cash), offers = sell && way === 'offers', word = offers ? 'Put It Up for Sale' : `${sell ? 'Sell It' : 'Hand It Back'}${q.flying ? ' When It Lands' : sell ? ' Today' : ''}`;
    const choice = (value, title, price, text) => `<label class="am-choice"><input type="radio" name="way" value="${value}" ${way === value ? 'checked' : ''}><b>${title}</b><b>${price}</b><small>${text}</small></label>`, stop = plane.goesBack ? '' : problem || (no ? NO[no] : short ? `You are ${fmt.money(short)} short.` : '');
    const back = q.weeksLeft ? `The first year ties you to it, so leaving now costs ${fmt.money(q.fee)}. Your ${fmt.money(plane.deposit)} deposit comes back.` : `Its first year is over, so it costs nothing. Your ${fmt.money(plane.deposit)} deposit comes back.`, sum = q.amount >= 0 ? `You would receive ${fmt.money(q.amount)}.` : `You would pay ${fmt.money(-q.amount)}.`;
    const later = q.flying ? 'Its other flights are cancelled now, and it leaves at the first midnight after it lands.' : 'Its flights stop today.', lost = q.booked ? ` ${fmt.count(q.booked, 'flight', 'flights')} already on sale will be cancelled.` : '';
    box.innerHTML = `${sell ? `<h2>You Own It</h2>${facts([row('Paid', fmt.money(plane.bought.price)), row('Worth Today', fmt.money(q.value))])}` : `<h2>Lease</h2>${facts([row('Rent', `${fmt.money(plane.weekly)} ${esc(leases.rentPer)}`), row('Rent Set Again', `${date(leaseEnd(world, plane))}<small>At that day’s price, and never higher</small>`), row('Deposit Held', fmt.money(plane.deposit))])}`}
      <hr><h3>${sell ? 'Sell It' : 'Hand It Back'}</h3>${plane.goesBack ? `<p>${pill('Leaving', 'is-warn', 'clock')}</p><p>It leaves your airline at the first midnight it is on the ground.</p>` : `${sell ? `<div class="am-choices">${alone ? '' : choice('offers', 'Ask for Offers', `From ${fmt.money(q.value)}`, `Every airline sees it for ${fmt.count(rules.daysForSale, 'day', 'days')}, and the best offer wins. A fee of ${fmt.percent(rules.sellerFee)} comes off. It can’t fly in that time.`)}${choice('now', 'Sell It Today', fmt.money(q.amount), 'A leasing company takes it straight away, for a little less than it is worth.')}</div>` : `<p>${back} ${sum}</p>`}${asking ? `<p><b>${offers ? `${esc(plane.registration)} goes on the Used Market now.` : `${esc(plane.registration)} leaves your airline for good. ${later}${lost}`}</b></p>` : ''}<p class="problem" role="alert">${stop}</p>
      <p class="actions">${asking ? `<button type="button" class="button ${offers ? 'is-main' : 'is-bad'}" data-yes>${word}</button><button type="button" class="button" data-no>Keep It</button>` : `<button type="button" class="button" data-ask ${no || short ? 'disabled' : ''}>${word}</button>`}</p>`}`;
  }
  box.onchange = (e) => { if (e.target.name !== 'way') return; way = e.target.value; asking = false; problem = ''; draw(); box.querySelector('[name="way"]:checked').focus({ preventScroll: true }); };
  box.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { dataset: d } = b, sell = Boolean(plane.bought), { registration } = plane; problem = '';
    if ('ask' in d) { asking = true; draw(); box.querySelector('[data-no]').focus(); } else if ('no' in d) { asking = false; draw(); box.querySelector('[data-ask]').focus(); }
    else if ('keep' in d) done(run((mine) => keepIt(mine, id)), `${registration} is no longer for sale.`);
    else if ('yes' in d && sell && way === 'offers') done(run((mine) => sellOne(world, mine, id, now())), `${registration} is on the Used Market.`);
    else if ('yes' in d && leavingOf(world, save, plane, now()).flying) done(run((mine, out) => leaveLater(world, mine, out, id, now())), `${registration} leaves once it has landed.`);
    else if ('yes' in d) done(ctx.act('orders', (_, mine, out) => giveUp(world, mine, out, id, now())), `${registration} has left your airline.`, '#aircraft');
  };
  draw();
}

// Nothing to say once an aircraft wears the airline's own paint. True if there was.
export function showPaint(box, ctx, plane) {
  const { world, save, fmt, home } = ctx; const waits = paintWaits(plane, ctx.now()), when = (ms) => yourWhen(fmt, ms, home.zone); box.hidden = !waits && (!inOldPaint(plane) || forSale(save, plane.id)); if (box.hidden) return;
  if (waits) {
    box.innerHTML = `<h2>Its Paint</h2><p>Painting starts when it lands, ${when(plane.toPaint.startsAt)}, and ends ${fmt.time(plane.readyAt, yourZone())}${yourNote(fmt, plane.readyAt, home.zone)}.</p><p class="dim">You can cancel it until then. It keeps the paint it came in.</p><p class="problem" role="alert"></p><p class="actions"><button type="button" class="button">Cancel Painting</button></p>`;
    box.querySelector('button').onclick = () => { const done = ctx.act('market', (_, mine, out) => stopPainting(mine, out, plane.id, ctx.now())); if (done.problem) { box.querySelector('.problem').textContent = 'The painting has already started.'; return; } ctx.notice(`${plane.registration} keeps the paint it came in.`); ctx.redraw(); }; return;
  }
  const { repaint } = world.market, livery = liveryOf(save, plane.id), ready = livery?.painted[planeOf(world, typeOf(world, plane))?.id], job = paintJob(world, save, plane, ctx.now()), stop = { busy: 'It is already being worked on, or a check starts in that time.', leaving: NO.leaving }[job.why] ?? '', { lost } = job;
  const sure = `<div><h3>Are You Sure?</h3>${lost.length ? `<p>${lost.length > 1 ? 'These flights are' : 'This flight is'} already on sale and will be cancelled:</p><ul>${lost.map((f) => `<li>${esc(save.airline.iata)}${f.number}, ${esc(placeName(airportOf(world, f.from)))} to ${esc(placeName(airportOf(world, f.to)))}, ${fmt.day(f.plannedLeavesAt, airportOf(world, f.from).zone)}, ${fmt.time(f.plannedLeavesAt, airportOf(world, f.from).zone)}</li>`).join('')}</ul>` : '<p>No flights will be cancelled.</p>'}<p class="actions"><button type="button" class="button is-main" data-yes>Paint It</button><button type="button" class="button" data-no>Keep Its Paint</button></p></div>`;
  box.innerHTML = `<h2>Its Paint</h2><p>${ready ? 'It still has the paint it came in. Yours goes on free' : `${livery ? `${esc(livery.name)} has no painting for this type yet` : 'You have no livery yet'}, so it would be painted plain white. That is free`} with its next new cabin, or its next medium or big check.</p>${ready ? '' : '<p><a href="#brand">Liveries</a></p>'}<p class="dim">On its own it takes ${fmt.count(repaint.minutes, 'minute', 'minutes')}, until ${when(job.readyAt)}.</p><p class="problem" role="alert">${stop}</p><p class="actions"><button type="button" class="button" data-ask ${job.why ? 'disabled' : ''}>Paint It Now</button></p>`;
  const ask = (on) => { box.querySelector('.actions').outerHTML = on ? sure : '<p class="actions"><button type="button" class="button" data-ask>Paint It Now</button></p>'; box.querySelector(on ? '[data-no]' : '[data-ask]').focus(); };
  box.onclick = (e) => { const d = e.target.closest('button')?.dataset; if (!d) return; if ('ask' in d) { ask(true); return; } if ('no' in d) { box.querySelector('h3').parentElement.className = 'actions'; ask(false); return; } if (!('yes' in d)) return; const done = ctx.act('market', (_, mine, out) => paintNow(world, mine, out, plane.id, ctx.now())); if (done.problem) { box.querySelector('.problem').textContent = 'That could not be done. Look at the page again.'; return; } ctx.notice(`${plane.registration} ${done.answer.job.startsAt > ctx.now() ? 'will be painted when it lands' : 'is being painted'}, until ${when(done.answer.job.readyAt)}.`); ctx.redraw(); };
}
