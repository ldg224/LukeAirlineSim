// Asking another player for one of their aircraft: to buy it, or to lease it for some weeks. It is on that aircraft's page (app/views/airline-page.js), and the owner answers in Contracts or the Inbox (app/deal.js).
import { esc } from './dom.js';
import { WRONG, doing } from './contract.js';
import { dealStanding, firstDue, rangeFor } from '../sim/aircraft-deals.js';
import { inShared } from '../sim/living-skies.js';
import { askTermsFor, cantAsk } from '../sim/systems/deals.js';

const NAMES = { buy: ['Buy It', 'It is yours from then on.'], rent: ['Lease It', 'You pay each week, and it goes back when the lease ends.'] };
// Why it can't be asked for at all, in place of the form.
const STOPS = { leased: 'Its owner leases it from a leasing company, so it isn’t theirs to sell or lease out.', rented: 'It is on lease from another player, so it isn’t this airline’s to sell or lease out.', type: 'This aircraft can’t go to another airline.', gone: 'It isn’t in this airline’s fleet any more.' };
const CANT = { ...WRONG, ...STOPS, own: 'It belongs to one of your own airlines. Your Airlines moves aircraft between those.', terms: 'That can’t be offered. Check the price.', big: 'Its cabin has too many parts to send, so it can’t be asked for.', waiting: 'There is already an offer for this aircraft waiting for an answer.', cash: 'You don’t have enough cash for that as well as your other offers.' };
let kept = null;
// The player's own offer for it that waits for an answer.
const waitingFor = (save, owner, registration, now) => save.deals?.list.find((d) => d.from === owner && d.to === save.living.me && d.terms.aircraft.registration === registration && dealStanding(d, now) === 'offered');

// Draws the part of an aircraft's page that makes an offer for it. Gives false when there is nothing to show: offline, and for airlines that aren't another player's.
export function askBox(box, ctx, owner, registration) {
  const { world, save, fmt } = ctx, now = () => ctx.now(); if (!ctx.agreements || !inShared(save) || !owner.player) return false; const no = cantAsk(world, save, owner.id, registration, now()), name = esc(owner.name); if (no === 'own') return false;
  const sent = waitingFor(save, owner.id, registration, now()); if (sent) { box.innerHTML = `<h2>You Have Made an Offer</h2><p>${name} has until ${fmt.date(sent.until, world.agreements.zone)} to answer.</p><p class="actions"><a class="button" href="#contracts/${esc(sent.ref)}">See Your Offer</a></p>`; return true; }
  if (no) { box.innerHTML = `<h2>Make an Offer</h2><p>${CANT[no] ?? CANT.gone}</p>`; return true; }
  const { weeks, startWeeks, price: rules } = world.aircraftDeals, id = `${owner.id} ${registration}`; if (kept?.id !== id) kept = { id, deal: 'buy', percent: rules.standard, weeks: weeks[startWeeks] };
  const termsOf = (amount) => askTermsFor(world, save, owner.id, registration, { deal: kept.deal, amount, weeks: kept.weeks });
  const range = () => rangeFor(world, termsOf(1), now()), amount = () => { const { usual, least, most } = range(); return Math.min(most, Math.max(least, Math.round((usual * kept.percent) / 100))); }, row = (label, value) => `<tr><th scope="row">${label}</th><td>${value}</td></tr>`;
  const buys = kept.deal === 'buy';
  box.innerHTML = `<h2>Make an Offer</h2><p>Ask ${name} for this aircraft. It goes on flying for them until they say yes.</p>
    <div class="am-choices">${Object.entries(NAMES).map(([way, [title, text]]) => `<label class="am-choice"><input type="radio" name="ask" value="${way}" ${kept.deal === way ? 'checked' : ''}><b>${title}</b><small>${text}</small></label>`).join('')}</div>
    <div class="fare"><label for="ask-price">${buys ? 'Price' : 'Rent'}</label><output class="price" data-says></output><div class="rail"><input type="range" id="ask-price" min="${rules.least}" max="${rules.most}" step="${rules.step}" value="${kept.percent}"></div></div>
    ${buys ? '' : `<div class="field"><label for="ask-weeks">How Long</label><select id="ask-weeks">${weeks.map((n) => `<option value="${n}" ${n === kept.weeks ? 'selected' : ''}>${fmt.count(n, 'Week', 'Weeks')}</option>`).join('')}</select></div>`}
    <table class="facts"><tbody data-sums></tbody></table><p class="problem" role="alert"></p><p class="actions"><button type="button" class="button is-main" data-ask>Send Offer</button></p><p class="hint">They have ${fmt.count(world.agreements.answerDays, 'day', 'days')} to answer. You pay when the aircraft comes to you, not before.</p>`;
  const $ = (s) => box.querySelector(s);
  function says() {
    if (!termsOf(1)) { askBox(box, ctx, owner, registration); return; } const n = amount(), due = firstDue(termsOf(n)), short = due - save.cash, slider = $('#ask-price'); slider.style.setProperty('--v', (kept.percent - rules.least) / (rules.most - rules.least)); $('[data-says]').innerHTML = `${fmt.whole(kept.percent)}% <small>of ${buys ? 'What It Is Worth' : 'the Usual Rent'}</small>`;
    $('[data-sums]').innerHTML = buys ? row('You Pay', fmt.money(n)) : `${row('You Pay', `${fmt.money(n)} a week`)}${row(`Over ${fmt.count(kept.weeks, 'Week', 'Weeks')}`, fmt.money(n * kept.weeks))}`;
    $('.problem').textContent = short > 0 ? `You need ${fmt.money(due)} to ask, and are ${fmt.money(short)} short.` : ''; $('[data-ask]').disabled = short > 0;
  }
  box.oninput = ({ target: t }) => { if (t.id === 'ask-price') { kept.percent = Number(t.value); says(); } };
  box.onchange = ({ target: t }) => { if (t.id === 'ask-weeks') { kept.weeks = Number(t.value); says(); } else if (t.name === 'ask') { kept.deal = t.value; askBox(box, ctx, owner, registration); $(':checked').focus({ preventScroll: true }); } };
  $('[data-ask]').onclick = async () => { const terms = termsOf(amount()); const done = await doing(ctx, box, (online) => (terms ? online.askDeal(owner.id, terms) : { problem: { kind: 'gone' } }), 'Offer sent.', CANT); if (!box.isConnected) return; if (done) kept = null; askBox(box, ctx, owner, registration); if (done) $('a, button')?.focus({ preventScroll: true }); };
  says(); return true;
}
