// One aircraft that goes from one real player to another. offerBox, on the aircraft's own page, makes an offer. showDealCard is the offer itself, with its answers: the Contracts page shows it, and so does the Inbox when a message is about one that waits for an answer.
import { esc, placeName } from './dom.js';
import { LOOKS, WRONG, doing, otherIn } from './contract.js';
import { tail } from './tail.js';
import { ageOf } from '../sim/aircraft-market.js';
import { clearBy, dealStanding, firstDue, isPromised, leaseSpan, paidBy, rangeFor, rentedUnder, senderOf } from '../sim/aircraft-deals.js';
import { playerOf } from '../sim/agreements.js';
import { airportOf } from '../sim/demand.js';
import { craftOf, typeFacts } from '../sim/fleet.js';
import { inShared } from '../sim/living-skies.js';
import { aircraftFor, backEarly, cantOffer, cantTake, termsFor } from '../sim/systems/deals.js';

export const dealOf = (save, ref) => save.deals?.list.find((d) => d.ref === ref);
export const DEAL_LOOKS = { ...LOOKS, done: 'Done' };
const STOPS = { busy: 'Stop its week in Schedules first, and let its last flights land.', work: 'It is being worked on. Wait until that is done.', engines: 'Its own engines are at the workshop. Wait until they are back.', bare: 'It has no engines. Put a set on it first, under Engines & Equipment.', seats: 'It has no seats. Fit a cabin first, on the Cabin tab.', leaving: 'It is already leaving your airline.', selling: 'It is already for sale. Stop selling it first.', type: 'This aircraft can’t go to another airline.' };
export const CANT = { ...WRONG, gone: 'It isn’t in the fleet any more.', own: 'It belongs to one of your own airlines. Your Airlines moves aircraft between those.', owned: 'You own this aircraft, so there is no lease to pass on.', leased: 'It is leased from a leasing company, so it can’t be sold or leased out.', rented: 'It belongs to another player.', unsure: 'We don’t know yet if its airline owns it or leases it. That shows once they next open the game.', changed: 'Its cabin or engines have changed since this was offered. Say no, and they can make a new offer.', cash: 'You don’t have enough cash, counting your other offers.', self: 'You can’t offer it to your own airline. Your Airlines moves aircraft between those.', terms: 'That can’t be offered. Check the price and the weeks.', waiting: 'You have already offered this aircraft. Take that offer back first.', big: 'Its cabin has too many parts to send. Fit a simpler one first.', unseen: 'The other airline’s aircraft can’t be checked just now. Try again in a few minutes.' };
const partners = (save) => Object.values(save.living.airlines).map((x) => x.face).filter((x) => x.player && playerOf(x.id) !== playerOf(save.living.me)).sort((a, b) => a.name.localeCompare(b.name));
const place = (world, iata) => { const a = airportOf(world, iata); return a.city || placeName(a); };
export const dealText = (world, { terms: t }) => `${t.aircraft.registration}, ${typeFacts(world, t.aircraft.type).name}`;
// What it comes to, for a list: [amount, what for].
export const dealMoney = (fmt, { terms: t }) => (t.deal === 'sell' ? [fmt.money(t.price), 'once'] : [fmt.money(t.weekly), 'a week']);

// ---- The price ----
// Any whole amount can be typed, with or without the dollar sign and the commas. NaN when it isn't one.
export const amountIn = (text) => { const digits = String(text).replace(/[\s,$]/g, ''); return /^\d+$/.test(digits) ? Number(digits) : NaN; };
export const priceBox = (fmt, id, label, amount) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" inputmode="numeric" autocomplete="off" enterkeyhint="done" value="${Number.isNaN(amount) ? '' : fmt.whole(amount)}"></div>`;
// How far it is from the usual one, so that a nought too many is seen.
export const ofUsual = (fmt, amount, usual) => `${fmt.money(usual)}<small> estimate, and this is ${fmt.percent(amount / usual)} of it</small>`;
export const priceProblem = (fmt, amount, { least, most }) => (amount >= least && amount <= most ? '' : amount > most ? `The most is ${fmt.money(most)}.` : 'Type the price in whole dollars.');

// ---- Making an offer ----
let kept = null;
// Draws the part of an aircraft's page that offers it to somebody. Gives false when there is nothing to show.
export function offerBox(box, ctx, plane) {
  const { world, save, fmt } = ctx, now = () => ctx.now(); if (!ctx.agreements || !inShared(save) || plane.freighter || rentedUnder(plane)) return false; const list = partners(save), { weeks, startWeeks } = world.aircraftDeals;
  if (isPromised(save, plane)) { const d = save.deals.list.find((x) => !x.asked && x.from === save.living.me && x.terms.aircraft.registration === plane.registration && dealStanding(x, now()) === 'offered'); if (!d) return false; box.innerHTML = `<h2>Offered to ${esc(otherIn(world, save, d).name)}</h2><p>It can’t fly until they answer or you take the offer back.</p><p class="actions"><a class="button" href="#contracts/${esc(d.ref)}">See Your Offer</a></p>`; return true; }
  if (!list.length) return false; const ways = plane.bought ? ['sell', 'lease'] : ['pass']; if (kept?.id !== plane.id || !ways.includes(kept.deal)) kept = { id: plane.id, to: list[0].id, deal: ways[0], amount: null, weeks: weeks[startWeeks] }; if (!list.some((x) => x.id === kept.to)) kept.to = list[0].id;
  const NAMES = { sell: ['Sell It', 'They own it from then on.'], lease: ['Lease It Out', 'They pay you each week, and it comes back.'], pass: ['', ''] };
  const usual = (deal) => rangeFor(world, termsFor(world, save, plane, { deal, amount: 1, weeks: kept.weeks }, now()), now()), amount = () => kept.amount ?? usual(kept.deal).usual;
  const terms = () => termsFor(world, save, plane, { deal: kept.deal, amount: kept.deal === 'pass' ? undefined : amount(), weeks: kept.weeks }, now()), row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`;
  function sums() {
    const n = amount(), { usual: u } = kept.deal === 'pass' ? {} : usual(kept.deal); if (kept.deal !== 'pass' && priceProblem(fmt, n, usual(kept.deal))) return ''; if (kept.deal === 'sell') return row('You Receive', fmt.money(n)) + row('What It Is Worth', ofUsual(fmt, n, u)); if (kept.deal === 'lease') return `${row('Usual Rent', ofUsual(fmt, n, u))}${row('You Receive', `${fmt.money(n)} a week`)}${row(`Over ${fmt.count(kept.weeks, 'Week', 'Weeks')}`, fmt.money(n * kept.weeks))}`;
    return `${row('They Take Over the Rent', `${fmt.money(plane.weekly)} a week`)}${row('Your Deposit Comes Back', fmt.money(plane.deposit))}`;
  }
  const no = cantOffer(world, save, plane, kept.deal, now()), pass = kept.deal === 'pass';
  box.innerHTML = `<h2>${pass ? 'Pass On Its Lease' : 'Offer It to Another Airline'}</h2><p>${pass ? 'Another player’s airline takes over the rest of the lease. Leaving it this way costs you nothing.' : 'Sell or lease it straight to another player’s airline.'}</p>
    <div class="field"><label for="deal-to">Airline</label><select id="deal-to">${list.map((x) => `<option value="${esc(x.id)}" ${x.id === kept.to ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
    ${pass ? '' : `<div class="am-choices">${ways.map((way) => `<label class="am-choice"><input type="radio" name="deal" value="${way}" ${kept.deal === way ? 'checked' : ''}><b>${NAMES[way][0]}</b><small>${NAMES[way][1]}</small></label>`).join('')}</div>
    ${priceBox(fmt, 'deal-price', kept.deal === 'sell' ? 'Price in Dollars' : 'Rent a Week in Dollars', amount())}`}
    ${kept.deal === 'lease' ? `<div class="field"><label for="deal-weeks">How Long</label><select id="deal-weeks">${weeks.map((n) => `<option value="${n}" ${n === kept.weeks ? 'selected' : ''}>${fmt.count(n, 'Week', 'Weeks')}</option>`).join('')}</select></div>` : ''}
    <table class="facts"><tbody data-sums></tbody></table><p class="problem" role="alert">${no ? STOPS[no] ?? '' : ''}</p><p class="actions"><button type="button" class="button" data-send ${no ? 'disabled' : ''}>Send Offer</button></p><p class="hint">They have ${fmt.count(world.agreements.answerDays, 'day', 'days')} to answer. It can’t fly in that time.${kept.deal === 'lease' ? ' You can’t take it back before the lease ends.' : ''}</p>`;
  const $ = (s) => box.querySelector(s), says = () => { if (!pass && !no) { const wrong = priceProblem(fmt, amount(), usual(kept.deal)); $('.problem').textContent = wrong; $('[data-send]').disabled = Boolean(wrong); } $('[data-sums]').innerHTML = sums(); };
  box.oninput = ({ target: t }) => { if (t.id === 'deal-price') { kept.amount = amountIn(t.value); says(); } };
  box.onchange = ({ target: t }) => { if (t.id === 'deal-price') { if (!Number.isNaN(amount())) t.value = fmt.whole(amount()); } else if (t.id === 'deal-to') kept.to = t.value; else if (t.id === 'deal-weeks') { kept.weeks = Number(t.value); says(); } else if (t.name === 'deal') { kept.deal = t.value; kept.amount = null; offerBox(box, ctx, plane); $(':checked').focus({ preventScroll: true }); } };
  $('[data-send]').onclick = async () => { const ask = terms(), to = kept.to; if (await sending(ctx, box, (online) => online.offerDeal(to, ask), 'Offer sent.')) ctx.redraw(); else if (box.isConnected) offerBox(box, ctx, plane); }; says(); return true;
}
const sending = (ctx, box, job, done) => doing(ctx, box, job, done, CANT);
// What is said of a rented aircraft in place of its lease.
export function rentedBox(box, ctx, plane) {
  const { world, save, fmt, home } = ctx, d = dealOf(save, rentedUnder(plane)), date = (ms) => fmt.date(ms, home.zone), row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`;
  box.innerHTML = `<h2>Leased from ${esc(plane.lease.lessor)}</h2><table class="facts"><tbody>${row('Rent', `${fmt.money(plane.weekly)} ${esc(world.leases.rentPer)}`)}${row('Goes Back', date(plane.lease.until))}${row('Last Flight Down By', date(clearBy(world, plane.lease.until)))}</tbody></table><p>It can’t be sold, refitted or passed on, because it belongs to another player.</p>${d ? `<p class="actions"><a class="button" href="#contracts/${esc(d.ref)}">See the Lease</a></p>` : ''}`;
}

// ---- One offer ----
// Draws one into box and answers it there. again is called when it has gone.
export function showDealCard(box, ctx, ref, again) {
  const { world, fmt } = ctx, { zone } = world.agreements, date = (ms) => fmt.date(ms, zone), money = (n) => fmt.money(Math.round(n)); let sure = false;
  function draw() {
    const { save } = ctx, d = dealOf(save, ref), me = save.living.me, { terms: t } = d, x = t.aircraft, other = otherIn(world, save, d), name = esc(other.name), gives = d.from === me, sent = senderOf(d) === me, now = ctx.now(), here = gives && save.fleet.find((p) => p.registration === x.registration), wanted = d.asked && dealStanding(d, now) === 'offered', coming = d.asked && !gives && d.state === 'signed' && !save.deals.moved[ref], standing = dealStanding(d, now), span = leaseSpan(d), facts = typeFacts(world, x.type), craft = craftOf(world, { id: 0, ...x, engines: x.engines.make, at: t.at, weekly: 0 }), years = ageOf(world, x.built, now), { usual } = rangeFor(world, d.asked && here ? { ...t, aircraft: aircraftFor(world, save, here, now) } : t, d.made);
    const what = `${esc(x.registration)}, ${/^[AEIOU]/.test(facts.name) ? 'an' : 'a'} ${esc(facts.name)}`, lead = wanted ? (gives ? `${name} would like to ${t.deal === 'sell' ? 'buy' : 'lease'} your ${esc(facts.name)}, ${esc(x.registration)}.${t.deal === 'sell' ? '' : ' It comes back when the lease ends.'}` : `You offered to ${t.deal === 'sell' ? 'buy' : 'lease'} ${what}, from ${name}.${t.deal === 'sell' ? '' : ' You would pay for its flying and its checks, and it goes back when the lease ends.'}`) : { sell: gives ? `You sell ${what}, to ${name}.` : `${name} sells you ${what}. It is yours from then on.`, lease: gives ? `You lease out ${what}, to ${name}. It comes back when the lease ends.` : `${name} leases you ${what}. You pay for its flying and its checks, and it goes back when the lease ends.`, pass: gives ? `${name} takes over your lease of ${what}.` : `You take over ${name}’s lease of ${what}. From then on you pay the leasing company.` }[t.deal];
    const [big, small] = t.deal === 'sell' ? [money(t.price), gives ? 'They Pay You, Once' : 'You Pay, Once'] : [money(t.weekly), gives ? (t.deal === 'pass' ? 'They Pay the Leasing Company a Week' : 'They Pay You a Week') : 'You Pay a Week'], paid = span && paidBy(world, d, Math.max(now, span.begins));
    const rows = [[t.deal === 'sell' ? 'What It Is Worth' : 'Usual Rent', `${money(usual)}<small>estimate</small>`], ...(t.deal === 'lease' ? [['How Long', fmt.count(t.weeks, 'Week', 'Weeks')], ['In All', money(t.weekly * t.weeks)]] : []), ...(t.deal === 'pass' ? [['Deposit', money(t.deposit)], ['Rent Set Again', date(t.lease.until)]] : []), ...(paid && t.deal === 'lease' ? [['Paid So Far', money(paid.rent + paid.fee)]] : [])];
    const terms = [['Aircraft', esc(facts.name)], ['Seats', fmt.whole(craft.seats)], ['Age', years < 1 ? 'Under 1 Year' : fmt.count(Math.floor(years), 'Year', 'Years')], ['Flown', `${fmt.whole(x.hours)} Hours`], ['Range', `${fmt.whole(facts.rangeKm)} km`], ['Waiting At', esc(place(world, t.at))], ...(span ? [['Began', date(span.begins)], ['Goes Back', date(span.ends)]] : []), ...(t.deal === 'lease' ? [['Ending It Early', gives ? `Only They Can<small>and pay up to ${fmt.count(world.aircraftDeals.breakWeeks, 'week', 'weeks')} of rent</small>` : `Up to ${fmt.count(world.aircraftDeals.breakWeeks, 'Week', 'Weeks')} of Rent`]] : [])];
    const cant = standing === 'offered' && !sent && cantTake(world, save, d, now), why = d.asked ? STOPS[cant] ?? CANT[cant] : cant === 'cash' ? `You need ${money(firstDue(t))} now, and are ${money(firstDue(t) - save.cash)} short.` : CANT[cant], early = sure && standing === 'running' ? backEarly(world, save, d, now) : null, stop = early?.why && (early.why === 'cash' ? `You are ${money(early.fee - save.cash)} short.` : STOPS[early.why] ?? CANT[early.why]);
    const answer = standing === 'offered' ? (sent ? `<button type="button" class="button" data-do="takeBackDeal">Take Offer Back</button><small>They have until ${date(d.until)} to answer</small>` : `${why ? `<p class="bad" role="status">${why}</p>` : ''}<button type="button" class="button is-main" data-do="takeDeal" ${cant ? 'disabled' : ''}>Accept</button><button type="button" class="button" data-do="declineDeal">Decline</button><small>Answer by ${date(d.until)}. ${d.asked ? `They pay you ${money(firstDue(t))} when it leaves` : `${money(firstDue(t))} is paid when you accept`}</small>`)
      : coming ? `<b tabindex="-1">${name} said yes. It joins your fleet, and you pay ${money(firstDue(t))}, once their game has handed it over.</b>`
      : standing === 'running' && !gives ? (sure ? `<p>${early.fee ? `Handing it back now costs ${money(early.fee)}.` : 'Handing it back now costs nothing more.'} You can’t undo this.${stop ? ` <b class="bad">${stop}</b>` : ''}</p><button type="button" class="button is-bad" data-do="endDeal" ${stop ? 'disabled' : ''}>Hand It Back</button><button type="button" class="button" data-keep>Keep It</button>` : '<button type="button" class="button" data-sure>Hand It Back Early</button>')
        : `<b tabindex="-1">${{ late: 'Nobody answered in time.', declined: sent ? `${name} said no.` : 'You said no.', withdrawn: sent ? 'You took this offer back.' : `${name} took this offer back.`, running: `It comes back on ${span && date(span.ends)}.`, done: t.deal === 'lease' ? 'This lease is over.' : gives ? `It belongs to ${name} now.` : 'It is in your fleet.' }[standing]}</b>`;
    box.innerHTML = `<div class="wish-page"><article class="card wish" style="--c:${esc(other.colour)}"><header class="wish-band">${other.id ? `${tail(other)}<a href="#airlines/${esc(other.id)}">${name}</a>` : `<span>${name}</span>`}<time>${DEAL_LOOKS[standing]}</time></header>
      <div class="wish-body"><p>${lead}</p></div><div class="wish-gets"><p><b>${big}</b><span>${small}</span></p><dl>${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></div><footer class="wish-answer" role="status">${answer}</footer></article>
      <section class="card wish-about"><header class="card-head"><h2>The Aircraft</h2></header><dl>${terms.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></section></div>`;
  }
  const SAID = { takeDeal: 'Accepted. The aircraft is yours to fly.', declineDeal: 'You turned the offer down.', takeBackDeal: 'You took the offer back.', endDeal: 'It has gone back.' };
  box.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return; if ('sure' in b.dataset || 'keep' in b.dataset) { sure = 'sure' in b.dataset; draw(); box.querySelector('.wish-answer button')?.focus(); return; }
    const how = b.dataset.do; if (!how) return; await sending(ctx, box, (online) => online[how](ref), how === 'takeDeal' && dealOf(ctx.save, ref)?.from === ctx.save.living.me ? 'Accepted. The aircraft is theirs to fly.' : SAID[how]); sure = false; if (!box.isConnected) return; if (dealOf(ctx.save, ref)) { draw(); box.querySelector('.wish-answer :is(button, b)')?.focus(); } else again?.();
  };
  draw(); return draw;
}
