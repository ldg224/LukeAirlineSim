// The hangar calendar on Maintenance: eight weeks with a row for each bay and what is booked in it. Choose an aircraft that needs a medium or big check, and the same rows show where it sleeps, the days it could go in, what is in the way, and what each choice costs.
// The rules are in sim/hangars.js and the figures under stays in data/maintenance.json. On a phone it is a list by day, and a month of days for the aircraft that is chosen.
import { esc, icon, placeName } from '../dom.js';
import { DAY, WEEK, localAt, mondayOf, momentOf } from '../../sim/clock.js';
import { airportOf } from '../../sim/demand.js';
import { craftOf } from '../../sim/fleet.js';
import { bestOf, cantMoveStay, changeStay, sleepsAt, stayDue, swapsFor, takeSwap, toBook, waysFor } from '../../sim/hangars.js';
import { busyBays, checkNamed, needsBay, recordOf, shopsOf, stayOf } from '../../sim/maintenance.js';
import { baysBetween } from '../../sim/maintenance-plans.js';
import { caredFor } from '../../sim/personnel.js';
import { pictureOfPlane } from '../aircraft-picture.js';

const KIND = { own: 'Your Hangar', rented: 'Rented Bay', reserved: 'Reserved Bay', open: 'Workshop' };
// Draws the calendar into a box and keeps it up to date. asked is the aircraft to open with, or null for the first that needs a bay, and askedKind a check to do before it is needed.
export function hangarCalendar(box, ctx, asked = null, askedKind = null) {
  const { world, fmt, home } = ctx, { zone } = home, rules = world.maintenance, { stays } = rules, { dataset } = document.documentElement;
  let picked = null, early = null, spot = null, page = 0, whole = false, every = false, allMoves = false, place = null, problem = '', known = null, shape = '';
  const isPhone = () => dataset.layout === 'phone', weeks = () => (isPhone() || dataset.size === 'tablet' ? stays.weeks / 2 : stays.weeks), span = () => weeks() * WEEK.length, pages = () => (stays.weeks * stays.pages) / weeks();
  const dayOf = (ms) => localAt(ms, zone).day, at = (day) => momentOf(day, 0, zone), today = () => dayOf(ctx.now()), start = () => mondayOf(today()) + page * span(), last = () => mondayOf(today()) + stays.weeks * stays.pages * WEEK.length;
  const city = (iata) => esc(placeName(airportOf(world, iata))), day = (ms) => fmt.day(ms, zone), short = (ms) => fmt.shortDay(ms, zone), name = (kind) => checkNamed(world, kind).name, planeOf = (id) => ctx.save.fleet.find((p) => p.id === id), bookedFor = (plane) => stayOf(world, recordOf(ctx.save, plane)), same = (a, b) => a && b && a.place === b.place && a.startsAt === b.startsAt;

  // What the rules say about the chosen aircraft: every way to do its check, the best one, and the best swap. Worked out again only when the airline has changed.
  function answers() {
    const { save } = ctx, plane = planeOf(picked), now = ctx.now(), key = `${picked} ${save.advancedTo} ${JSON.stringify(Object.values(save.maintenance.planes).map((r) => [r.job, r.stay]))}`; if (known?.key === key) return known;
    const booked = bookedFor(plane), kind = booked?.kind ?? early ?? stayDue(world, save, plane, now)?.kind; if (!kind) { picked = null; return null; }
    const fixed = Boolean(cantMoveStay(world, save, plane, now)), all = fixed ? { ways: [], blocked: [], due: null } : waysFor(world, save, plane, kind, now, { until: at(last()) }), best = bestOf(all.ways), [swap] = booked || fixed ? [] : swapsFor(world, save, plane, kind, now, best);
    // Days after it is due are only worth showing when there is nothing sooner.
    return (known = { key, plane, booked, kind, fixed, ...all, ways: best && !best.late ? all.ways.filter((w) => !w.late) : all.ways, best, swap });
  }
  const look = (a, w) => (w.late ? 'is-late' : w.barred || w.total > a.best.total * stays.nearBest ? 'is-more' : 'is-best'), chosenWay = (a) => a.ways.find((w) => w.day === spot?.day && w.job.place === spot.place) ?? null;
  function choose(id, kind = null) { picked = id; early = kind; known = null; problem = ''; whole = false; const a = answers(); if (!a) return; const w = a.booked ? null : a.best; spot = a.booked ? { day: dayOf(a.booked.startsAt), place: a.booked.place } : w ? { day: w.day, place: w.job.place } : null; place = spot?.place ?? null; if (spot) page = Math.min(pages() - 1, Math.max(0, Math.floor((spot.day - mondayOf(today())) / span()))); }

  // Each bay as a row. The days a check could start sit in the first bay of a place that is clear for all of it, and a place without a bay of the player's own gets its row when it can take the aircraft.
  function rowsOf(a) {
    const { save } = ctx, rows = baysNow(save).map((r) => ({ ...r, jobs: r.jobs.filter((x) => x.plane.id !== picked || a?.booked), ways: [] })), clear = (r, job) => r.jobs.every((x) => x.plane.id === picked || x.job.until <= job.startsAt || x.job.startsAt >= job.until);
    for (const w of a?.ways ?? []) { let row = rows.find((r) => r.place === w.job.place && r.iata === w.job.iata && clear(r, w.job)); if (!row) rows.push((row = { place: w.job.place, name: w.job.name, iata: w.job.iata, kind: 'open', bay: null, readyAt: 0, jobs: [], ways: [], again: rows.some((r) => r.place === w.job.place) })); row.ways.push(w); }
    const cost = (r) => bestOf(r.ways)?.total ?? Infinity, held = rows.filter((r) => r.bay || r.jobs.some((x) => !a || x.plane.id === picked)), rest = rows.filter((r) => !held.includes(r)), least = new Map(rest.map((r) => [r.place, Math.min(...rest.filter((x) => x.place === r.place).map(cost))])); return { held, open: rest.sort((x, y) => least.get(x.place) - least.get(y.place) || Boolean(x.again) - Boolean(y.again)) };
  }
  const taken = (r) => { const w = shopsOf(world).find((x) => x.id === r.place); return w && !w.airline && !r.bay ? `${fmt.whole(Math.max(0, w.bays - busyBays(world, ctx.save, w, ctx.now())))} of ${fmt.count(w.bays, 'bay', 'bays')} free` : ''; };
  const title = (r) => r.again ? `<b>Another Bay There</b><small>${esc(r.name)}</small>` : `<b>${esc(r.name)}${r.bay ? `, Bay ${fmt.whole(r.bay)}` : ''}</b><small>${city(r.iata)}. ${taken(r) || KIND[r.kind]}</small>`;

  // The bays the player holds, and any other a medium or big check is in. A small one at a workshop is only there for a night.
  const baysNow = (save) => baysBetween(world, save, at(start()), at(start() + span())).map((r) => (r.bay ? r : { ...r, jobs: r.jobs.filter((x) => needsBay(world, x.job.kind)) })).filter((r) => r.bay || r.jobs.length);
  const legend = (a) => { const used = new Set((a?.ways ?? []).map((w) => look(a, w))); return used.size ? `<ul class="hb-key">${[['is-best', 'Cheapest Days'], ['is-more', 'Dearer Days'], ['is-late', 'After It Is Due']].filter(([k]) => used.has(k)).map(([k, text]) => `<li><i class="hb-day ${k}"></i>${text}</li>`).join('')}</ul>` : ''; };
  function grid(a) {
    const { held, open } = rowsOf(a), first = start(), n = span(), shown = whole ? open : open.filter((r) => [...new Set(open.map((x) => x.place))].indexOf(r.place) < rules.rowsShown.bays && (r.ways.length || !a)), rows = [...held, ...shown], days = Array.from({ length: n }, (_, i) => first + i), inside = (d) => d >= first && d < first + n;
    const put = (from, to) => `--at:${Math.max(0, from - first)};--days:${Math.min(n, to - first) - Math.max(0, from - first)}`, way = a && chosenWay(a);
    const bar = (r, x) => `<button type="button" class="hb-bar ${x.plane.id === picked ? 'is-mine' : ''}" style="${put(dayOf(x.job.startsAt), dayOf(x.job.until) + 1)}" data-bay="${x.plane.id}" aria-pressed="${x.plane.id === picked && same(x.job, way?.job ?? x.job)}" aria-label="${esc(x.plane.registration)}, ${name(x.job.kind)}, ${day(x.job.startsAt)} to ${day(x.job.until)}"><b>${esc(x.plane.registration)}</b>${x.job.until - x.job.startsAt > (WEEK.length * DAY * weeks()) / stays.weeks ? `<span>${name(x.job.kind)}</span>` : ''}</button>`;
    const cell = (r, w) => { const on = w.day === spot?.day && w.job.place === spot.place; return `<button type="button" class="hb-day ${look(a, w)}" style="--at:${w.day - first}" data-day="${w.day}" data-place="${esc(w.job.place)}" aria-pressed="${on}" tabindex="${on ? 0 : -1}" aria-label="${esc(r.name)}, in on ${day(w.job.startsAt)}, ${fmt.money(w.total)}"></button>`; };
    const line = (r) => `<div class="hb-row"><div class="hb-name">${title(r)}</div><div class="hb-days">${r.readyAt > Math.max(ctx.now(), at(first)) ? `<span class="hb-shut" style="${put(first, Math.min(first + n, dayOf(r.readyAt)))}">Not Built Yet</span>` : ''}${r.ways.filter((w) => inside(w.day) && !same(w.job, a.booked)).map((w) => cell(r, w)).join('')}${way && way.job.place === r.place && r.ways.includes(way) && !same(way.job, a.booked) && dayOf(way.job.until) >= first && way.day < first + n ? `<span class="hb-plan" style="${put(way.day, dayOf(way.job.until) + 1)}"></span>` : ''}${r.jobs.map((x) => bar(r, x)).join('')}</div></div>`;
    // Where the aircraft sleeps, as one long square for as long as it stays the same.
    const nights = a ? sleepsAt(world, ctx.save, a.plane, ctx.now(), first, n).reduce((all, x) => { const end = all.at(-1); if (end && end.at === x.at) end.days += 1; else all.push({ ...x, days: 1 }); return all; }, []).filter((x) => x.at) : [], due = a?.due && inside(dayOf(a.due)) ? dayOf(a.due) : null;
    return `<div class="hb" style="--span:${n};--weeks:${weeks()}"><div class="hb-row hb-top"><div class="hb-name">${legend(a)}</div><div class="hb-weeks">${days.filter((d) => d === mondayOf(d)).map((d) => `<span><b>${short(at(d))}</b></span>`).join('')}</div></div>
      ${a && nights.length ? `<div class="hb-row hb-sleeps"><div class="hb-name"><b>Where It Sleeps</b><small>${esc(a.plane.registration)}, each night</small></div><div class="hb-days">${nights.map((x) => `<span class="${x.days > 1 ? '' : 'is-one'}" style="--at:${x.day - first};--days:${x.days}" title="${city(x.at)}">${x.at}</span>`).join('')}</div></div>` : ''}
      ${rows.map(line).join('')}${rows.length ? '' : '<p class="empty"><b>Nothing Booked</b>Hangars you build and bays you rent show here even when they are empty.</p>'}
      ${rows.length || nights.length ? `<div class="hb-marks" aria-hidden="true">${inside(today()) ? `<i class="is-today" style="--at:${today() - first}"><b>Today</b></i>` : ''}${due === null ? '' : `<i class="is-due" style="--at:${due - first}"><b>Due</b></i>`}</div>` : ''}</div>
      ${open.length > shown.length ? `<p class="mt-more"><button type="button" class="button" data-whole>Show More Hangars</button></p>` : ''}
`;
  }
  // On a phone: a month of days for one place at a time, and every booking by day.
  function month(a) {
    const first = start(), n = span(), places = [...Map.groupBy(a.ways, (w) => w.job.place)].map(([id, list]) => ({ id, job: list[0].job, best: bestOf(list) })).sort((x, y) => x.best.total - y.best.total), here = places.find((p) => p.id === place) ?? places[0], ways = new Map(a.ways.filter((w) => w.job.place === here?.id).map((w) => [w.day, w])), sleeps = sleepsAt(world, ctx.save, a.plane, ctx.now(), first, n);
    if (!here) return ''; return `<label class="field hb-place"><span>Place</span><select data-place-pick>${places.map((p) => `<option value="${esc(p.id)}" ${p === here ? 'selected' : ''}>${esc(p.job.name)}, ${city(p.job.iata)} (from ${fmt.money(p.best.total)})</option>`).join('')}</select></label>
      <div class="hb-month"><div class="hb-month-head" aria-hidden="true">${WEEK.map((d) => `<span>${d}</span>`).join('')}</div>${sleeps.map(({ day: d, at: where }) => { const w = ways.get(d), text = `<b>${short(at(d)).split(' ')[0]}</b><small>${where ?? ''}</small>`; return w ? `<button type="button" class="hb-day ${look(a, w)}" data-day="${d}" data-place="${esc(here.id)}" aria-pressed="${d === spot?.day && here.id === spot.place}" aria-label="In on ${day(w.job.startsAt)}, ${fmt.money(w.total)}">${text}</button>` : `<span class="hb-off">${text}</span>`; }).join('')}</div>
      ${legend(a)}<p class="hint hb-month-note">The code under each day is the airport it sleeps at.</p>`;
  }
  function byDay() {
    const rows = baysNow(ctx.save), moves = rows.flatMap((r) => r.jobs.flatMap((x) => [{ ms: x.job.startsAt, goes: 'Goes In', x, r }, { ms: x.job.until, goes: 'Comes Out', x, r }])).filter((m) => m.ms >= at(start()) && m.ms < at(start() + span())).sort((a, b) => a.ms - b.ms), empty = rows.filter((r) => r.bay && !r.jobs.length);
    return `<ul class="hb-list">${[...Map.groupBy(allMoves ? moves : moves.slice(0, rules.rowsShown.bookings), (m) => day(m.ms))].map(([when, list]) => `<li><h3>${when}</h3>${list.map((m) => `<button type="button" data-bay="${m.x.plane.id}"><b>${esc(m.x.plane.registration)} ${m.goes}</b><small>${name(m.x.job.kind)}. ${esc(m.r.name)}${m.r.bay ? `, Bay ${fmt.whole(m.r.bay)}` : ''}, ${city(m.r.iata)}</small></button>`).join('')}</li>`).join('')}${empty.map((r) => `<li class="is-free"><b>${esc(r.name)}, Bay ${fmt.whole(r.bay)}</b><small>${city(r.iata)}. Free all ${fmt.whole(weeks())} weeks</small></li>`).join('')}</ul>${!allMoves && moves.length > rules.rowsShown.bookings ? `<p class="mt-more"><button type="button" class="button" data-moves>Show All ${fmt.whole(moves.length)} Bookings</button></p>` : ''}${moves.length || empty.length ? '' : '<p class="empty"><b>Nothing Booked</b>Hangars you build and bays you rent show here even when they are empty.</p>'}`;
  }

  // The chosen day in words, what it costs and why, and the button that books it.
  function deal(a) {
    const { booked, kind, plane, due } = a, way = chosenWay(a), reg = esc(plane.registration), who = { you: 'You booked this.', game: 'The game booked this, as nobody had two weeks before it was due.', planner: 'Your maintenance planner booked this.' }, isBooked = booked && (!way || same(way.job, booked)); if (!way && !booked) return `<p class="empty"><b>No Bay in Time</b>No place that can take ${reg} is free in these weeks. Reserve a bay in Hangars & Workshops, or leave a longer gap in its week.</p>`;
    const job = isBooked ? booked : way.job, fact = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`, more = way && a.best && !isBooked ? way.total - a.best.total : 0;
    const out = way?.out ?? 0, says = [way?.late ? `<b class="bad">It is due on ${short(due)}, before this.</b>` : '', way?.barred ? (way.barred === 'limit' ? 'This is over your spending limit, but you can still book it.' : `Your rule for ${city(plane.at)} is against this, but you can still book it.`) : '', way?.fits && !way.late ? 'It fits between its flights, so none are left out.' : '', out ? 'Nobody loses a booking: the flights left out aren’t on sale yet, and cost what they usually earn.' : '', more > 0 ? `This is ${fmt.money(more)} more than the best day.` : '', isBooked ? who[booked.by] ?? '' : ''].filter(Boolean).join(' ');
    return `<div class="hb-deal" aria-live="polite"><header><h3>${day(job.startsAt)} to ${day(job.until)}</h3><p>${reg}, ${name(kind)}. ${esc(job.name)}, ${city(job.iata)}</p>${way && !isPhone() && !a.fixed ? `<p class="hb-step"><button type="button" class="button" data-step="-1" aria-label="A day earlier">${icon('arrow-left')}</button><button type="button" class="button" data-step="1" aria-label="A day later">${icon('arrow-right')}</button></p>` : ''}</header>
      <dl>${fact('The Check', fmt.money(job.cost - (way?.trip ?? 0)))}${way?.trip ? fact('Flying There and Back', fmt.money(way.trip)) : ''}${out ? fact(fmt.count(out, 'Flight Left Out', 'Flights Left Out'), fmt.money(way.lost)) : ''}${way && (way.trip || way.lost) ? fact('In All', fmt.money(way.total)) : ''}</dl>
      <p class="actions">${a.fixed ? '<small>It is in the hangar now.</small>' : isBooked ? '<button type="button" class="button" data-drop>Cancel This Booking</button>' : `<button type="button" class="button is-main" data-book>${booked ? 'Move It Here' : 'Book This Bay'}</button>`}</p>${says ? `<p class="hb-says">${says}</p>` : ''}</div>`;
  }
  // The other ways out: another aircraft that could change weeks with it, and whoever is in the player's own bays.
  function others(a) {
    const { swap, plane, due } = a, lines = []; if (swap) lines.push(`<li><p><b>Swap weeks with ${esc(swap.other.registration)}${swap.saves > 0 ? ` and save ${fmt.money(swap.saves)}` : ''}.</b> From ${day(swap.at)}, when both are in ${city(swap.iata)}, each flies the other’s week. Passengers keep their seats and flight numbers. The check starts on ${day(swap.way.job.startsAt)} at ${esc(swap.way.job.name)}.</p><button type="button" class="button" data-swap="${swap.other.id}">Swap Weeks and Book</button></li>`);
    const rows = Map.groupBy(a.blocked.filter((b) => at(b.day) <= due), (b) => b.place); for (const [id, list] of rows) { if (a.ways.some((w) => w.job.place === id && !w.late)) continue; const who = [...new Set(list.flatMap((b) => b.by))].map(planeOf).filter((p) => p && bookedFor(p)).slice(0, 2);
      for (const p of who) { const job = bookedFor(p); lines.push(`<li><p><b>${esc(p.registration)} is in your bay at ${esc(job.name)} until ${day(job.until)}.</b> ${esc(plane.registration)}’s check is due on ${short(due)}, before it is free.</p>${cantMoveStay(world, ctx.save, p, ctx.now()) ? '' : `<button type="button" class="button" data-bay="${p.id}">Move ${esc(p.registration)}</button>`}</li>`); } }
    // One way out is enough: the swap when there is one, as it solves the rest.
    return lines.length ? `<ul class="hb-others">${lines[0]}</ul>` : '';
  }
  function cards() {
    // The chosen one is always among those shown.
    const list = toBook(world, ctx.save, ctx.now()), mine = picked && planeOf(picked), found = mine ? list.findIndex((x) => x.plane === mine) : 0, { needs } = rules.rowsShown, most = every || list.length <= needs + 1 ? list.length : needs, first = mine && found < 0 ? [{ plane: mine, booked: bookedFor(mine), kind: early }] : mine && found >= most ? [list[found]] : [], shown = [...first, ...list.slice(0, most - first.length)]; if (!list.length && !first.length) return `<p class="hb-clear">${ctx.save.fleet.some((p) => bookedFor(p)) ? '<b>Every check that needs a bay is booked.</b> Press a booking to move it.' : `<b>No aircraft needs a bay in the next ${fmt.whole(stays.weeks)} weeks.</b> One that does shows here with every day it could go in.`}</p>`;
    return `<div class="crafts hb-needs" role="group" aria-label="Aircraft that need a hangar bay">${shown.map(({ plane, kind, due, booked }) => `<button type="button" class="craft ${booked ? 'is-free' : due <= ctx.now() + stays.warnDays * DAY ? 'is-some' : ''}" data-need="${plane.id}" title="${esc(craftOf(world, plane).name)}" aria-pressed="${plane.id === picked}">${pictureOfPlane(world, ctx.save, plane)}<span class="craft-text"><b>${esc(plane.registration)}</b><span class="craft-type">${name(booked?.kind ?? kind)}</span><small class="craft-state">${booked ? 'Booked' : due ? `Due ${due <= ctx.now() ? 'Now' : short(due)}` : 'Early'}</small></span></button>`).join('')}${most < list.length ? `<button type="button" class="hb-every" data-every>Show All ${fmt.whole(list.length)}</button>` : ''}</div>`;
  }

  function draw() {
    if (picked && !planeOf(picked)) picked = null; const a = picked ? answers() : null, from = start(); shape = dataset.layout + dataset.size; page = Math.min(page, pages() - 1);
    box.innerHTML = `<section class="card hb-card"><header class="card-head"><div><h2>Hangar Bays</h2><p>${short(at(from))} to ${short(at(from + span() - 1))}</p></div><p class="actions"><button type="button" class="button" data-go="-1" ${page ? '' : 'disabled'}>Earlier</button><button type="button" class="button" data-go="1" ${page < pages() - 1 ? '' : 'disabled'}>Later</button></p></header>
      ${problem ? `<p class="problem-box" role="alert">${icon('circle-alert')}<span>${problem}</span></p>` : ''}${cards()}${a ? others(a) : ''}${isPhone() ? `${a ? month(a) + deal(a) : ''}<h3 class="hb-sub">Bookings</h3>${byDay()}` : `${grid(a)}${a ? deal(a) : ''}`}</section>`;
    // On a phone the cards are one row to swipe, so the chosen one is brought into it.
    const row = box.querySelector('.hb-needs'), card = row?.querySelector('[aria-pressed="true"]'); if (card && row.scrollWidth > row.clientWidth) row.scrollLeft += card.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - card.clientWidth) / 2;
  }
  const focus = (what) => box.querySelector(what)?.focus({ preventScroll: true });
  const words = (p) => ({ started: 'It is already in the hangar, so it can’t be moved.', full: 'That bay has just been taken. Choose another day.', gone: 'Those two can’t swap weeks any more.' }[p.kind] ?? 'That couldn’t be done. Try again.');
  // Keeps what a change made of the airline. The choice stays on the aircraft, now as a booking.
  function keep(done, says) { if (done.problem) problem = words(done.problem); else { Object.assign(ctx.save, done.save); ctx.keep(); ctx.refreshMenu(); ctx.notice(says); } known = null; }
  const show = (d, id) => { spot = { day: d, place: id }; place = id; const to = Math.floor((d - mondayOf(today())) / span()); if (to >= 0 && to < pages()) page = to; draw(); focus('.hb-day[aria-pressed="true"]'); };
  function click(e) {
    const b = e.target.closest('button'); if (!b || !box.contains(b)) return; const { save } = ctx, { need, bay, go, step, swap } = b.dataset; problem = '';
    if (go) { page += Number(go); draw(); focus(`[data-go="${go}"]:not(:disabled)`); if (document.activeElement === document.body) focus('[data-go]:not(:disabled)'); }
    else if (need || bay) { choose(Number(need ?? bay)); draw(); focus(`[data-need="${need ?? bay}"]`); if (bay) box.querySelector('.hb-needs')?.scrollIntoView({ block: 'nearest' }); }
    else if (b.dataset.day) show(Number(b.dataset.day), b.dataset.place);
    else if (step) { const a = answers(), list = a.ways.filter((w) => w.job.place === spot.place).map((w) => w.day).sort((x, y) => x - y), next = Number(step) > 0 ? list.find((d) => d > spot.day) : list.findLast((d) => d < spot.day); if (next !== undefined) show(next, spot.place); focus(`[data-step="${step}"]`); }
    else if (b.dataset.every !== undefined) { every = true; draw(); focus('[data-need][aria-pressed="true"]'); }
    else if (b.dataset.moves !== undefined) { allMoves = true; draw(); box.querySelectorAll('.hb-list [data-bay]')[rules.rowsShown.bookings]?.focus({ preventScroll: true }); }
    else if (b.dataset.whole !== undefined) { whole = true; draw(); focus('.hb-day[aria-pressed="true"]'); }
    else if (b.dataset.book !== undefined) { const a = answers(), done = changeStay(save, { aircraft: picked, kind: a.kind, place: spot.place, day: spot.day }, ctx.now(), world); keep(done, `${a.plane.registration} is booked in from ${done.problem ? '' : day(done.job.startsAt)}.`); draw(); focus('[data-drop]'); }
    else if (b.dataset.drop !== undefined) { const { plane } = answers(), id = picked; keep(changeStay(save, { aircraft: id, drop: true }, ctx.now(), world), `${plane.registration}’s booking is cancelled.${caredFor(world, save).some((p) => p.id === id) ? ' Your planner books it again at midnight.' : ''}`); choose(id); draw(); focus('[data-need]'); }
    else if (swap) { const a = answers(), other = planeOf(Number(swap)).registration; keep(takeSwap(save, { aircraft: picked, other: Number(swap), kind: a.kind }, ctx.now(), world), `${a.plane.registration} and ${other} swap weeks, and the check is booked.`); const said = problem; choose(picked); problem = said; draw(); focus('[data-drop]'); }
  }
  // The arrow keys walk through the days that can be booked, and up or down to another bay.
  function key(e) {
    const on = e.target.closest('.hb-days .hb-day'), to = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!on || !to) return; e.preventDefault();
    const rows = [...box.querySelectorAll('.hb-days')].map((r) => [...r.querySelectorAll('.hb-day')]).filter((r) => r.length), y = rows.findIndex((r) => r.includes(on)), row = rows[y + to[1]], from = Number(on.dataset.day), next = to[0] ? rows[y][rows[y].indexOf(on) + to[0]] : row?.reduce((a, b) => (Math.abs(b.dataset.day - from) < Math.abs(a.dataset.day - from) ? b : a)); if (next) show(Number(next.dataset.day), next.dataset.place);
  }
  const changed = (e) => { if (e.target.dataset.placePick === undefined) return; place = e.target.value; const a = answers(), w = bestOf(a.ways.filter((x) => x.job.place === place)); spot = w ? { day: w.day, place } : null; if (w) page = Math.min(pages() - 1, Math.floor((w.day - mondayOf(today())) / span())); draw(); focus('[data-place-pick]'); };
  box.addEventListener('click', click); box.addEventListener('keydown', key); box.addEventListener('change', changed);
  const sized = new ResizeObserver(() => { if (shape !== dataset.layout + dataset.size) { if (picked && spot) page = Math.min(pages() - 1, Math.max(0, Math.floor((spot.day - mondayOf(today())) / span()))); draw(); } }); sized.observe(box);
  const mine = asked && planeOf(asked) && !recordOf(ctx.save, planeOf(asked)).bare ? planeOf(asked) : null, needs = mine && (bookedFor(mine) || stayDue(world, ctx.save, mine, ctx.now())), first = needs || (mine && stays.checks.includes(askedKind)) ? asked : toBook(world, ctx.save, ctx.now())[0]?.plane.id;
  if (first) choose(first, !needs && first === asked ? askedKind : null); draw();
  return () => { sized.disconnect(); box.removeEventListener('click', click); box.removeEventListener('keydown', key); box.removeEventListener('change', changed); };
}
