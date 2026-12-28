// The race against the other airlines: its cards on the Dashboard, and the arrow that says how many places somebody moved.
import { esc, icon, placeName } from './dom.js';
import { named, tail } from './tail.js';
import { airlineOf, typeOf } from '../sim/airlines.js';
import { airportOf } from '../sim/demand.js';
import { YOU } from '../sim/living-skies.js';
import { airlinesNow } from '../sim/living.js';
import { onYourRoutes, placesNow, raceOf } from '../sim/race.js';
import { startOfDay } from '../sim/market.js';
import { closingSoon } from '../sim/systems/market.js';

// Places moved: 2 is up two, 'new' wasn't there before and null can't be told.
export function movedBy(fmt, m) { if (m === null) return ''; if (m === 'new') return 'New'; const n = fmt.whole(Math.abs(m)); return m ? `${icon('arrow-right')}<span><span class="only-read">${m > 0 ? 'Up' : 'Down'} </span>${n}</span>` : `${icon('minus')}<span><span class="only-read">No change, </span>${n}</span>`; }
export const wayOf = (m) => (m > 0 ? 'up' : m < 0 ? 'down' : '');

// ---- Monday's table, near the player ----
export function tableCard(ctx) {
  const { world, save, fmt, home } = ctx, now = ctx.now(), { table, me, near, above, gap, next } = raceOf(world, save, now, world.settings.ui.race), who = (x) => (x.own ? named(save.airline) : `<a class="row-button" href="#airlines/${esc(x.airline)}">${named(airlineOf(world, x.airline))}</a>`);
  const head = `<header class="card-head"><div><h2>The Race</h2><p>Most aircraft today, then most passengers last week.</p></div><span class="booked">Next Table in <b>${fmt.lasts(next - now)}</b></span></header>`;
  if (!table.length) { const flying = airlinesNow(world, save).length; return `${head}<p class="empty"><b>The First Table Comes Out on ${fmt.weekday(next, home.zone)}</b>Everyone started from zero. ${fmt.count(flying, 'other airline has', 'other airlines have')} started so far.</p>`; }
  const line = (x, i) => `<li class="${x.own ? 'is-own' : ''} ${i && x.place > near[i - 1].place + 1 ? 'is-after' : ''}"><span class="wo-place">${fmt.whole(x.place)}</span><span class="wo-moved" data-way="${wayOf(x.moved)}">${movedBy(fmt, x.moved)}</span><div>${who(x)}</div><span class="race-fleet">${fmt.count(x.aircraft, 'Aircraft', 'Aircraft')}</span><b>${fmt.whole(x.people)}<small> ${x.people === 1 ? 'Passenger' : 'Passengers'}</small></b></li>`;
  const goal = !me ? '' : !above ? 'You are in front. Everyone else is chasing you.' : `${gap.aircraft ? fmt.count(gap.aircraft, 'more aircraft', 'more aircraft') : fmt.count(gap.people, 'more passenger a week', 'more passengers a week')} ${gap.aircraft ? 'would bring you level with' : 'would take you past'} <b>${esc(airlineOf(world, above.airline).name)}</b>.`;
  return `${head}<ol class="wo-list">${near.map(line).join('')}</ol>${goal && `<p class="race-goal">${goal}</p>`}`;
}

// ---- What the others did on the player's routes ----
const DID = { opened: 'started flying here', more: 'added flights', fewer: 'cut flights', left: 'stopped flying here', 'fare-up': 'raised its fares', 'fare-down': 'cut its fares', retired: 'retired an aircraft', trouble: 'is short of money', closed: 'went broke' };
const WHY = { 'full-flights': ', as its flights were full', 'empty-flights': ', as too many seats were empty', 'better-elsewhere': ' for a better route', 'losing-money': ', as it was losing money', 'cannot-pay': ', as it couldn’t pay its bills', 'old-aircraft': ', as it was too old', 'price-war': ' in a price war' };
export function movesCard(ctx) {
  const { world, save, fmt, home } = ctx, list = onYourRoutes(world, save, ctx.now(), world.settings.ui.race); if (!list.length) return '';
  const why = ({ because, type }) => (because?.id === 'undercut' ? `, as ${because.facts.by === YOU ? 'yours' : `${esc(airlineOf(world, because.facts.by).name)}’s`} were lower` : because?.id === 'new-aircraft' && type ? ` with a ${esc(typeOf(world, type).name)}` : WHY[because?.id] ?? '');
  const move = (m) => { const airline = airlineOf(world, m.airline); return `<li>${tail(airline)}<p><b>${esc(airline.name)}</b> ${DID[m.kind]}${why(m)}.</p><small>${fmt.shortDay(startOfDay(world, save, m.day), home.zone)}</small></li>`; };
  const route = (r) => `<div class="race-route"><h3><a href="#routes/${esc(r.route)}">${r.route.split('-').map((c) => esc(placeName(airportOf(world, c)))).join(' to ')}</a></h3><p>You have ${fmt.whole(r.yours)} of the ${fmt.whole(r.all)} flights a week each way.</p><ul class="race-moves">${r.moves.map(move).join('')}</ul></div>`;
  return `<header class="card-head"><div><h2>On Your Routes</h2><p>What other airlines did lately.</p></div></header>${list.map(route).join('')}`;
}

// ---- Offers about to close: the player's own, and those on an aircraft the player is selling ----
export function closingCard(ctx) {
  const { world, save, fmt, home } = ctx, now = ctx.now(), list = closingSoon(world, save, now); if (!list.length) return '';
  const row = ({ listing: x, closes, offer }) => `<li><div><b>${offer ? 'Your Offer on' : 'Selling'} ${offer ? `${esc(typeOf(world, x.type).name)}, ${esc(x.registration)}` : `Your ${esc(typeOf(world, x.type).name)}, ${esc(x.registration)}`}</b><small>Offers close ${fmt.weekday(closes - 1, home.zone)} at midnight, in ${fmt.lastsFull(closes - now)}.</small></div><a class="button" href="#used-market/${esc(x.id)}">Take a Look</a></li>`;
  return `<header class="card-head"><h2>Closing Soon</h2></header><ul class="problems">${list.map(row).join('')}</ul>`;
}

// ---- Who moved the most, for World Overview ----
export function climbersCards(ctx) {
  const { world, save, fmt } = ctx, table = placesNow(world, save), { climbers } = world.settings.ui.race, moved = table.filter((x) => Number.isFinite(x.moved) && x.moved);
  const card = (title, note, list) => list.length ? `<section class="card"><header class="card-head"><div><h2>${title}</h2><p>${note}</p></div></header><ol class="world-top">${list.map((x) => `<li class="${x.own ? 'is-own' : ''}"><span class="wo-moved" data-way="${wayOf(x.moved)}">${movedBy(fmt, x.moved)}</span><div>${x.own ? named(save.airline) : `<a href="#airlines/${esc(x.airline)}">${named(airlineOf(world, x.airline))}</a>`}</div><b>Now ${fmt.whole(x.place)}</b></li>`).join('')}</ol></section>` : '';
  const up = moved.filter((x) => x.moved > 0).sort((a, b) => b.moved - a.moved || a.place - b.place).slice(0, climbers), down = moved.filter((x) => x.moved < 0).sort((a, b) => a.moved - b.moved || a.place - b.place).slice(0, climbers);
  return up.length || down.length ? `<div class="pair">${card('Up the Most', 'Places climbed since the week before.', up)}${card('Down the Most', 'Places lost since the week before.', down)}</div>` : '';
}
