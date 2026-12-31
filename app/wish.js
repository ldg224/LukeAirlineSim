// A message from another airline that wants something: who it is, why it asks, what the player would get and the three answers. The Inbox shows it, and so does Partnerships once the message itself is gone.
import { esc, icon, placeName } from './dom.js';
import { tail } from './tail.js';
import { WRONG } from './deals.js';
import { airlineOf } from '../sim/airlines.js';
import { DAY, localAt } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';
import { daysSince } from '../sim/live.js';
import { placesNow } from '../sim/race.js';
import { planesOf } from '../sim/living.js';
import { flightsAt, regionalWeek } from '../sim/partnerships.js';
import { answerOffer, askForMore, incomeFor, weeklyFor } from '../sim/systems/partnerships.js';
import { askOf, codeshareWorth, feelingOf, feelingWord, leadOf, reasonsOf, wishKind } from '../sim/wishes.js';
import { yourZone } from './your-time.js';

export const styles = ['wish.tokens', 'wish'];
export const wishOf = (save, id) => save.partnerships?.offers.find((o) => o.id === id && o.because);
const BARGAINED = { better: 'You asked for more, and they came back with this:', same: 'You asked for more. They say this is the best they can do.' };

// How an airline feels about the player: one word, and the last few reasons.
function feelingsOf(ctx, id, none) {
  const { world, save, fmt } = ctx, why = reasonsOf(world, save, id), signed = (n) => `${n > 0 ? '+' : ''}${fmt.whole(n)}`;
  return { word: feelingWord(world, feelingOf(world, save, id, localAt(ctx.now(), ctx.home.zone).day)), why: why.length ? `<ul>${why.map((x) => `<li>${esc(x.name)}<small>${fmt.shortDay(x.day * DAY, 'UTC')}</small><b>${signed(x.points)}</b></li>`).join('')}</ul>` : `<p>You haven’t dealt with each other yet. ${none}</p>` };
}
// The same on the airline's own page, as a card. The styles above go with it. '' when the airline doesn't run itself, so it has no feelings.
export function feelingsCard(ctx, id) {
  if (!ctx.save.living?.airlines[id]) return ''; const { word, why } = feelingsOf(ctx, id, 'What you do about its offers will change this.');
  return `<section class="card"><header class="card-head"><h2>How It Feels About You</h2><b>${word}</b></header><div class="wish-why">${why}</div></section>`;
}
// The offers waiting for an answer, for the Dashboard: '' when there are none.
export function waitingCard(ctx) {
  const { world, save, fmt } = ctx, left = daysSince(world, save, ctx.now()), today = localAt(ctx.now(), ctx.home.zone).day, list = (save.partnerships?.offers ?? []).filter((o) => o.because); if (!list.length) return '';
  const row = (o) => { const note = noteOf(save, o.id); return `<li><div><b>${esc(airlineOf(world, o.airline).name)} ${esc(world.wishes.kinds[wishKind(o.kind)].title)}</b><small>Answer by ${fmt.shortDay((today + o.until - left - 1) * DAY, 'UTC')}.</small></div><a class="button" href="#${note ? `inbox/${note.id}` : `partnerships/${o.id}`}">Read Message</a></li>`; };
  return `<header class="card-head"><h2>Waiting for Your Answer</h2></header><ul class="problems">${list.map(row).join('')}</ul>`;
}
// The message an offer came in, while the Inbox still has it.
export const noteOf = (save, id) => save.notes?.find((x) => x.system === 'partnerships' && x.kind === 'wish' && x.offer === id);

// Draws one wish into box and answers it there. note is its message, for when it was sent.
export function showWish(box, ctx, id, note) {
  const { world, fmt, home } = ctx, first = wishOf(ctx.save, id), airline = airlineOf(world, first.airline); let said = null;
  const day = () => localAt(ctx.now(), home.zone).day, money = (n) => fmt.money(Math.round(n)), change = (n) => fmt.change(Math.round(n));
  // The one figure that matters, and what it is made of: [name, value, note].
  function gets(d) {
    if (d.kind === 'codeshare') { const { people, kept, paid, fee, total } = codeshareWorth(world, ctx.save, d, day(), ctx.now()), share = `${Number.isInteger(d.commission) ? fmt.whole(d.commission) : fmt.one(d.commission)}%`; return { total: change(total), name: 'a Week for You', rows: [['Their Passengers on Your Flights', change(people)], [`Your ${share} of Their Tickets`, change(kept)], [`Their ${share} of Yours`, change(-paid)], ['Fee', fee ? change(-fee) : 'They Pay It']] }; }
    if (d.kind === 'regional') { const w = regionalWeek(world, ctx.save, d, day()); return { total: change(w.profit), name: 'a Week for You', rows: [['Ticket Sales', change(w.sales), `${fmt.percent(w.load)} full`], ['Paid to Them', change(-w.pays), `${fmt.whole(d.pay)}% of the usual price`]] }; }
    if (d.kind === 'flying') return { total: `${fmt.whole(d.pay)}%`, name: 'of the Usual Price', rows: [['Fuel, Crew and Airports', 'Paid by You'], ['Empty Seats', 'Paid by Them']] };
    if (d.kind === 'swap') return { total: money(-d.money), name: 'Once', rows: [['Rent You Stop Paying', change(ctx.save.gates.list.find((x) => x.at === d.airport && x.gate === d.gives)?.weekly ?? 0), 'a week']] };
    return { total: change(incomeFor(world, ctx.save, d, day()) - weeklyFor(world, ctx.save, d, day())), name: 'a Week for You', rows: d.kind === 'host' ? [['Guests', fmt.whole(d.guests), 'a week'], ['Left of Each Price', money(incomeFor(world, ctx.save, { ...d, guests: 1 }, day())), 'after food and drink']] : [] };
  }
  // Who is asking, and what has happened between the two airlines.
  function about() {
    const home = placeName(airportOf(world, airline.home)), table = ctx.save.living ? placesNow(world, ctx.save) : [], place = table.find((x) => x.airline === airline.id)?.place, ends = [...new Set(ctx.save.routes.flatMap((r) => r.ends))].map((x) => [x, flightsAt(world, ctx.save, airline.id, x, day())]).filter(([, n]) => n);
    const facts = [['Based In', esc(home)], ['Aircraft', fmt.whole(planesOf(world, ctx.save, airline.id).length)], ...(place ? [['Place in The Race', `${fmt.whole(place)} of ${fmt.whole(table.length)}`]] : []), ...ends.map(([x, n]) => [`Flights from ${esc(placeName(airportOf(world, x)))}`, `${fmt.whole(n)}<small>a week</small>`])], feel = feelingsOf(ctx, airline.id, 'It will remember your answer.');
    return `<section class="card wish-about"><header class="card-head"><h2>About ${esc(airline.name)}</h2></header><dl>${facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl><div class="wish-feel wish-why"><p><span>How It Feels About You</span><b>${feel.word}</b></p>${feel.why}</div></section>`;
  }
  function draw() {
    const d = wishOf(ctx.save, id), shown = d ?? first, { total, name, rows } = gets(shown);
    box.innerHTML = `<div class="wish-page"><article class="card wish" style="--c:${esc(airline.colour)}"><header class="wish-band">${tail(airline)}<a href="#airlines/${esc(airline.id)}">${esc(airline.name)}</a>${note ? `<time>${fmt.shortDay(note.at, yourZone())}, ${fmt.time(note.at, yourZone())}</time>` : ''}</header>
      <div class="wish-body"><p>${esc(leadOf(world, ctx.save, shown, id, fmt))}</p>${shown.more ? `<p class="wish-more">${BARGAINED[shown.more]}</p>` : ''}<p data-ask tabindex="-1">${esc(askOf(world, ctx.save, shown, fmt))}</p></div>
      <div class="wish-gets"><p><b>${total}</b><span>${name}</span></p>${rows.length ? `<dl>${rows.map(([label, value, about]) => `<div><dt>${esc(label)}</dt><dd>${value}${about ? `<small>${esc(about)}</small>` : ''}</dd></div>`).join('')}</dl>` : ''}</div>
      ${d ? `<footer class="wish-answer"><button type="button" class="button is-main" data-answer="yes">Say Yes</button>${d.more ? '' : '<button type="button" class="button" data-answer="more">Ask for More</button>'}<button type="button" class="button" data-answer="no">Say No</button><small>Answer by ${fmt.shortDay((day() + d.until - daysSince(world, ctx.save, ctx.now()) - 1) * DAY, 'UTC')}</small></footer>` : `<footer class="wish-answer" role="status"><b tabindex="-1">${said}</b>${ctx.save.partnerships.deals.some((x) => x.id === id) ? `<a class="button" href="#partnerships/${id}">See Deal${icon('chevron-right')}</a>` : ''}</footer>`}
      </article>${about()}</div>`;
  }
  box.onclick = (e) => {
    const how = e.target.closest('[data-answer]')?.dataset.answer; if (!how) return;
    const { problem } = ctx.act('partnerships', (mine, save, out) => (how === 'more' ? askForMore(world, save, mine, out, id) : answerOffer(world, save, mine, out, id, how === 'yes'))) ?? {}; if (problem) { ctx.notice(WRONG[problem.kind] ?? "That didn't work."); draw(); return; }
    said = { yes: 'You said yes. The deal starts today.', no: 'You said no.', more: 'They didn’t want to bargain, and took the offer back.' }[how]; draw(); box.querySelector(how === 'more' && wishOf(ctx.save, id) ? '[data-ask]' : '.wish-answer a, .wish-answer b')?.focus();
  };
  draw(); return draw;
}
