// The dashboard: a welcome that says what is happening now, the figures, what needs fixing, the map and flights, then profit and bills. All of it is worked out from the save.
import { esc, pill, icon, placeName } from '../dom.js';
import { createLiveMap } from '../livemap.js';
import { closingCard, movesCard, tableCard } from '../race.js';
import { waitingCard } from '../wish.js';
import { isLiving } from '../../sim/living.js';
import { farWarning } from '../far-flights.js';
import { readText, writeText } from '../store.js';
import { airportWeekly } from '../../sim/costs.js';
import { billsDue, carries } from '../../sim/live.js';
import { linesOn } from '../../sim/network.js';
import { noticesFrom } from '../../sim/systems.js';
import { DAY } from '../../sim/clock.js';
import { cashLately, today, flyingNow, flightBoard, profitByDay, billsAhead, problemsToFix, lastRoute, stepsDone, dayOf, firstLanded, bookedAhead } from '../../sim/summary.js';
import { startTour } from '../tour.js';

export const styles = ['world-overview.tokens', 'world-overview', 'dashboard.tokens', 'dashboard', 'tour.tokens', 'tour'];
export const needs = ['tours'];
const BOARD = [['number', 'Flight'], ['route', 'Route'], ['when', 'Local Time'], ['late', 'Status']];
const setHtml = (el, html) => { if (el.dataset.was !== html) { el.innerHTML = html; el.dataset.was = html; } };

export function show(root, ctx) {
  const { world, save, fmt, fig, home } = ctx, { ui, game, cashLine } = world.settings, { flying: rules } = world;
  const airport = (iata) => world.airports.find((a) => a.iata === iata), city = (iata) => placeName(airport(iata));

  const steps = world.checklist, checklist = `<section class="card checklist" data-checklist><div class="fold-row"><h2><button type="button" class="fold" aria-controls="steps"></button></h2><div data-show-next></div></div><div class="checklist-body" id="steps"><ol class="steps" style="--steps:${steps.length}"></ol><div class="step-text" aria-live="polite"></div></div></section>`;

  const block = (title, side, body, note = '') => `<section class="card"><header class="card-head"><div><h2>${title}</h2>${note && `<p>${note}</p>`}</div>${side}</header>${body}</section>`;
  const problems = `<section class="card to-fix" data-to-fix hidden><header class="card-head"><h2>Problems to Fix</h2></header><div data-problems></div></section>`, profit = block(`Flight Profit, Last ${fmt.whole(ui.lookBackDays)} Days`, '<span data-week></span>', '<div data-profit></div>', 'Before Rent and Airport Bills');
  const flights = block('Flights', '<span class="booked" data-booked></span>', '<div class="board"></div><dl class="day-facts" data-day></dl>'), live = block('<a class="to-map" href="#flight-map" aria-label="Live Map, Opens the Flight Map">Live Map</a>', `<span class="map-go" aria-hidden="true">Open${icon('chevron-right')}</span>`, '<div class="live-map"></div>'), bills = block(`Bills, Next ${fmt.whole(ui.lookAheadDays)} Days`, '<span data-owed></span>', '<div data-bills></div>');
  // Bands swept back like a tail fin, one behind another.
  const bands = `<svg class="bands" viewBox="0 0 900 240" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><path class="is-1" d="M250 240 338 150Q352 135 373 135H508Q529 135 542 119L640 0H900V240Z"/><path class="is-2" d="M420 240 620 0H900V240Z"/><path class="is-3" d="M590 240 790 0H900V240Z"/><path class="is-4" d="M735 240 900 42V240Z"/></svg>`;
  root.innerHTML = `<div class="page home"><h1 class="only-read">Dashboard</h1><section class="hello">${bands}<p class="hello-name">${save.fleet.length ? 'Welcome Back,' : 'Welcome,'}<b>${esc(save.airline.name)}.</b></p><p data-now></p></section>${farWarning(ctx)}${checklist}<dl class="figures"></dl>${problems}${isLiving(save) ? '<div class="soon" data-soon hidden><section class="card" data-waiting hidden></section><section class="card" data-closing hidden></section></div><div class="split race" data-race><section class="card"></section><section class="card"></section></div>' : ''}
    <div class="split live">${live}${flights}</div>${save.flights.length ? `<div class="split">${profit}${bills}</div>` : ''}</div>`;
  const $ = (s) => root.querySelector(s), empty = (title, text) => `<p class="empty"><b>${title}</b>${text}</p>`;
  const map = createLiveMap($('.live-map'), world, { open: '#flight-map' });

  const fold = $('.fold'), setFold = (open) => { fold.setAttribute('aria-expanded', String(open)); $('#steps').hidden = !open; };
  let sort = null; // the heading the flights are sorted by: { by, down }, or null for the ones in the air first
  let told = null; // the step the player chose to read about, if any
  setFold(readText(game.foldKey) === 'open');
  fold.onclick = () => { const open = fold.getAttribute('aria-expanded') !== 'true'; setFold(open); writeText(game.foldKey, open ? 'open' : 'folded'); drawSteps(ctx.now()); };
  $('.steps').onclick = (e) => { const b = e.target.closest('[data-step]'); if (b) { told = b.dataset.step; drawSteps(ctx.now()); } };
  $('[data-checklist]').onclick = (e) => { const b = e.target.closest('[data-tour]'); if (b) startTour(b.dataset.tour, ctx); };
  // The guided tour of a step that isn't done, or the step that has to come first.
  const showMe = (step, done) => { const tour = world.tours.tours.find((t) => t.id === step.id); if (!tour || done[step.id]) return ''; const first = tour.after && !done[tour.after] && steps.find((s) => s.id === tour.after); return first ? `<p class="step-show">First: <b>${esc(first.name)}</b></p>` : `<button type="button" class="button step-show" data-tour="${esc(step.id)}">Show Me</button>`; };

  function drawSteps(now) {
    const done = stepsDone(save), count = steps.filter((s) => done[s.id]).length, left = steps.filter((s) => !done[s.id]);
    $('[data-checklist]').hidden = !left.length;
    if (!left.length) return;
    const next = left.find((s) => !s.notBuilt), look = (s) => (done[s.id] ? 'is-done' : s === next ? 'is-next' : ''), state = (s) => (done[s.id] ? 'Done' : s === next ? 'Next' : s.notBuilt ? 'Coming Soon' : 'Later');
    const shown = steps.find((s) => s.id === told) ?? next ?? left[0];
    setHtml(fold, `Grow Your Airline<span>${count} of ${steps.length} Done</span>${next ? `<span class="fold-next">Next: <b>${esc(next.name)}</b></span>` : ''}<span class="mini" aria-hidden="true">${steps.map((s) => `<i class="${look(s)}"></i>`).join('')}</span>${icon('chevron-right')}`);
    setHtml($('[data-show-next]'), next && $('#steps').hidden ? showMe(next, done) : '');
    setHtml($('.steps'), steps.map((s) => `<li><button type="button" class="${look(s)}" data-step="${esc(s.id)}">${esc(s.name)}<small>${state(s)}</small></button></li>`).join(''));
    root.querySelectorAll('[data-step]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.step === shown.id)));
    setHtml($('.step-text'), `<h3>${esc(shown.name)}</h3><p>${esc(shown.text)}${shown.id === 'landed' && done.landed ? firstResult() : ''}</p>${showMe(shown, done)}`);
  }

  function firstResult() { const f = firstLanded(save); return f ? ` Your first was <a href="#operating-flights/${esc(f.id)}">${esc(save.airline.iata)} ${f.number}</a> from ${esc(city(f.from))} to ${esc(city(f.to))}. It carried ${fmt.count(f.sold, 'passenger', 'passengers')} and ${f.profit < 0 ? 'lost' : 'made'} ${fmt.money(Math.abs(f.profit))}, before rent and airport bills.` : ''; }

  // What is happening right now, in a sentence.
  function drawNow(now) {
    // The same flight the list below has next, and when that one is empty, the first one after it that isn't.
    const up = flyingNow(save, now).length, coming = save.flights.filter((f) => f.leavesAt > now).sort((a, b) => a.leavesAt - b.leavesAt), [next] = coming, full = coming.find(carries), named = (f) => `${esc(save.airline.iata)}&nbsp;${esc(f.number)} to ${esc(city(f.to))}, in ${fmt.lasts(f.leavesAt - now)}`;
    setHtml($('[data-now]'), `${up ? `${fmt.count(up, 'flight', 'flights')} in the air. ` : ''}${next ? `Next to leave is ${named(next)}${next === full ? '' : ', flying empty to get to its route'}.${full && next !== full ? ` The next with passengers is ${named(full)}.` : ''}` : up ? '' : 'Nothing is flying yet.'}`);
  }

  function drawFigures(now) {
    const cash = cashLately(save, now, ui.lookBackDays, ui.cashPoints), day = today(save, now, home.zone, rules.lateAfterMinutes), up = new Set(flyingNow(save, now).map((f) => f.aircraft)).size, fleet = save.fleet.length;
    const low = Math.min(...cash.line), high = Math.max(...cash.line), { widthPx: w, heightPx: h, padPx: pad } = cashLine;
    const line = cash.line.map((v, i) => `${(i / (cash.line.length - 1)) * w} ${h - pad - ((v - low) / (high - low)) * (h - 2 * pad)}`).join('L');
    const time = save.foundedAt > now - ui.lookBackDays * DAY ? 'Since You Started' : `in ${fmt.whole(ui.lookBackDays)} Days`, share = (v) => `<span class="meter"><i style="--v:${v}"></i></span>`;
    const figure = (name, value, foot, cls = '') => `<div class="${cls}"><dt>${name}</dt><dd>${value}</dd>${foot}</div>`;
    setHtml($('.figures'), figure('Cash', fig(fmt.money(save.cash)), `<p>${cash.change ? `<b class="${cash.change < 0 ? 'bad' : ''}">${fmt.change(cash.change)}</b> ${time}` : save.cash === world.economy.startingCash ? 'Starting Money' : cash.deposits ? '' : `No Change ${time}`}${cash.deposits ? `${cash.change ? '<br>' : ''}${cash.deposits < 0 ? `${fmt.money(-cash.deposits)} Paid in Deposits You Get Back` : `${fmt.money(cash.deposits)} of Deposits Came Back`}` : ''}</p>${line ? `<svg class="cash-line" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="under" d="M${line}L${w} ${h}L0 ${h}Z"/><path d="M${line}"/></svg>` : ''}`, 'is-cash')
      + figure('Flight Profit Today', fig(fmt.money(day.profit)), `<p>${day.landed || !day.empty ? (day.landed ? fmt.count(day.landed, 'Flight Landed', 'Flights Landed') : 'No Flights Landed') : fmt.count(day.empty, 'Empty Flight', 'Empty Flights')}</p>`)
      + figure('Aircraft Flying', `${fig(fmt.whole(up))}${fleet ? `of ${fmt.whole(fleet)}` : ''}`, !fleet ? '<p>No Aircraft Yet</p>' : fleet > ui.maxPips ? share(up / fleet) : `<div class="pips">${save.fleet.map((_, i) => `<i class="${i < up ? 'is-on' : ''}"></i>`).join('')}</div>`));
    const small = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    setHtml($('[data-day]'), day.left ? small('On Time Today', fmt.percent(day.onTime)) + (day.load === null ? '' : small('Seats Filled Today', fmt.percent(day.load))) : '');
  }

  const wrong = { length: (p) => `Its rows are ${fmt.whole(p.byM * world.cabin.cmPerM)} cm too long for the cabin`, seats: (p) => `It has ${fmt.count(p.by, 'seat', 'seats')} more than the aircraft may carry`, width: () => 'Its seats leave no room for the aisle', empty: () => 'It has no seats' };
  function drawProblems(now) {
    // Straight to the route the aircraft flew last, or to Routes while there is none.
    const list = problemsToFix(save, ctx.planOf, noticesFrom(world, save, now)), whereTo = (plane) => ['routes', lastRoute(save, plane)?.ends.join('-')].filter(Boolean).join('/');
    $('[data-to-fix]').hidden = !list.length;
    setHtml($('[data-problems]'), list.length ? `<ul class="problems">${list.map(({ kind, plane, cabin, problem, notice }) => kind === 'notice' ? `<li><div><b>${esc(notice.title)}</b><small>${esc(notice.text)}</small></div><a class="button" href="#${esc(notice.page)}">Take a Look</a></li>` : kind === 'idle' ? `<li><div><b>${esc(plane.registration)} Has No Flights</b><small>It is in ${esc(city(plane.at))}, and its rent is still due.</small></div><a class="button" href="#${whereTo(plane)}">Plan Flights</a></li>` : `<li><div><b>${esc(cabin.name)} Does Not Fit</b><small>${wrong[problem.kind](problem)}</small></div><a class="button" href="#cabins/${cabin.id}">Edit Cabin</a></li>`).join('')}</ul>` : '');
  }

  // After The Great Reset: Monday's table, and what others did on your routes.
  function drawRace() { const box = $('[data-race]'); if (!box) return; const [table, moves] = box.children, did = movesCard(ctx), soon = [['[data-waiting]', waitingCard(ctx)], ['[data-closing]', closingCard(ctx)]]; for (const [where, html] of soon) { setHtml($(where), html); $(where).hidden = !html; } $('[data-soon]').hidden = soon.every(([, html]) => !html); setHtml(table, tableCard(ctx)); setHtml(moves, did); moves.hidden = !did; }

  function drawProfit(now) {
    if (!$('[data-profit]')) return;
    const days = profitByDay(save, now, home.zone, ui.lookBackDays), top = Math.max(0, ...days.map((d) => d.profit)), low = Math.max(0, ...days.map((d) => -d.profit)), all = top + low || 1;
    $('[data-week]').textContent = days.length ? fmt.money(days.reduce((total, d) => total + d.profit, 0)) : '';
    setHtml($('[data-profit]'), days.length ? `<ol class="chart" style="--days:${ui.lookBackDays};--up:${top / all};--down:${low / all}">${days.map((d) => `<li class="${d.profit < 0 ? 'is-loss' : ''}" style="--v:${Math.abs(d.profit) / all}"><span><b>${fmt.short(d.profit)}</b><i></i></span>${fmt.dayName(Date.parse(d.day), 'UTC')}</li>`).join('')}</ol>`
      : empty('No Full Day of Flying Yet', 'Each day your aircraft fly adds a bar here.'));
  }

  function drawFlights(now) {
    const status = (f) => (f.lateMinutes >= rules.lateAfterMinutes ? `${carries(f) ? '' : `${pill('Empty')} `}${pill(`${fmt.whole(f.lateMinutes)} Min Late`, 'is-bad')}` : !carries(f) ? pill('Empty') : f.leavesAt > now && f.leavesAt - now < rules.boardingMinutes * 60 * 1000 ? pill('Boarding') : pill('On Time', 'is-good'));
    const row = (f) => {
      const air = f.leavesAt <= now, at = air ? f.landsAt : f.leavesAt, there = airport(air ? f.to : f.from), day = dayOf(at, there.zone) === dayOf(now, there.zone) ? '' : `${fmt.dayName(at, there.zone)} `;
      return `<tr title="${esc(city(f.from))} to ${esc(city(f.to))}"><td><a href="#operating-flights/${esc(f.id)}">${esc(save.airline.iata)} ${esc(f.number)}</a></td><td><span class="track"><a href="#airports/${esc(f.from)}">${esc(f.from)}</a><i>${air ? `<u style="--v:${(now - f.leavesAt) / (f.landsAt - f.leavesAt)}"></u>` : ''}</i><a href="#airports/${esc(f.to)}">${esc(f.to)}</a></span></td><td class="when">${air ? 'Lands' : 'Leaves'} <b>${day}${fmt.time(at, there.zone)}</b> <span>in ${fmt.lasts(at - now)}</span></td><td>${status(f)}</td></tr>`;
    };
    const next = flightBoard(save, now, ui.boardRows), value = { number: (f) => f.number, route: (f) => `${f.from}${f.to}`, when: (f) => (f.leavesAt <= now ? f.landsAt : f.leavesAt), late: (f) => f.lateMinutes }, list = sort ? [...next].sort((a, b) => { const p = value[sort.by](a), q = value[sort.by](b); return (typeof p === 'string' ? p.localeCompare(q) : p - q) * (sort.down ? -1 : 1); }) : next;
    const ahead = bookedAhead(world, save, now, ui.bookedHours), board = $('.board'), held = board.contains(document.activeElement) && (document.activeElement.dataset.order ? `[data-order="${document.activeElement.dataset.order}"]` : `[href="${document.activeElement.getAttribute('href')}"]`);
    setHtml($('[data-booked]'), ahead ? `<b>${fmt.percent(ahead.sold / ahead.seats)}</b> Booked, Next ${fmt.whole(ui.bookedHours)} Hours<small>${fmt.whole(ahead.sold)} of ${fmt.whole(ahead.seats)} Seats</small>` : '');
    setHtml(board, list.length ? `<table><thead><tr>${BOARD.map(([key, name]) => `<th scope="col" aria-sort="${sort?.by !== key ? 'none' : sort.down ? 'descending' : 'ascending'}"><button type="button" data-order="${key}">${name}</button></th>`).join('')}</tr></thead><tbody>${list.map(row).join('')}</tbody></table>`
      : empty('No Flights Right Now', 'Flights in the air and the next to leave will be listed here.'));
    // The list is drawn again every minute, so whoever is using the keyboard stays where they were.
    if (held && !board.contains(document.activeElement)) board.querySelector(held)?.focus({ preventScroll: true });
  }

  function drawMap(now) {
    const routes = linesOn(save, now).map((ends) => ends.map(airport)), up = flyingNow(save, now);
    const places = [...new Set([home, ...save.fleet.map((a) => airport(a.at)), ...routes.flat()])];
    map.draw({ places, routes, flying: up.map((f) => ({ from: airport(f.from), to: airport(f.to), share: (now - f.leavesAt) / (f.landsAt - f.leavesAt), href: `#flight-map/${f.id}`, name: carries(f) ? `${save.airline.iata} ${f.number}, ${city(f.from)} to ${city(f.to)}` : `Empty Flight, ${city(f.from)} to ${city(f.to)}` })), label: `Map with ${fmt.count(places.length, 'airport', 'airports')} and ${fmt.count(up.length, 'flight', 'flights')} in the air` });
  }

  const sameDay = (a, b) => dayOf(a, home.zone) === dayOf(b, home.zone), dueOn = (b, now) => `${sameDay(b.at, b.last) ? '' : 'First '}Due ${sameDay(b.at, now) ? 'Today' : fmt.dayName(b.at, home.zone)}`;
  function drawBills(now) {
    if (!$('[data-bills]')) return;
    const bills = billsAhead(save, now, ui.lookAheadDays, (iata) => airportWeekly(world, airport(iata)), billsDue(world, save, now, now + ui.lookAheadDays * DAY)).filter((b) => b.amount > 0);
    // Rent and airports have their own colours. The rest are paler and paler.
    const other = bills.filter((b) => !['leases', 'airports'].includes(b.kind)), colour = (b) => `--c:${other.includes(b) ? `color-mix(in srgb, var(--bill-airports) ${Math.round((100 * (other.length - other.indexOf(b))) / (other.length + 1))}%, var(--edge))` : `var(--bill-${esc(b.kind)})`}`;
    $('[data-owed]').textContent = bills.length ? fmt.money(bills.reduce((total, b) => total + b.amount, 0)) : '';
    setHtml($('[data-bills]'), bills.length ? `<div class="bill-split">${bills.map((b) => `<i style="--v:${b.amount};${colour(b)}"></i>`).join('')}</div><ul class="bills">${bills.map((b) => `<li style="${colour(b)}">${esc(world.bills.find((x) => x.id === b.kind).name)}<b>${fmt.money(b.amount)}</b><small>${dueOn(b, now)}</small></li>`).join('')}</ul>`
      : empty('No Bills Due', 'Rent on an aircraft starts with its first flight.'));
  }

  // Up, then down, then back to the ones in the air first.
  $('.board').onclick = (e) => { const by = e.target.closest('[data-order]')?.dataset.order; if (!by) return; sort = sort?.by !== by ? { by, down: false } : sort.down ? null : { by, down: true }; drawFlights(ctx.now()); };
  const draw = () => { const now = ctx.now(); drawNow(now); drawSteps(now); drawFigures(now); drawProblems(now); drawRace(); drawProfit(now); drawFlights(now); drawMap(now); drawBills(now); };
  draw();
  const timer = setInterval(draw, ui.dashboardRefreshMs);
  return () => { clearInterval(timer); map.destroy(); };
}
