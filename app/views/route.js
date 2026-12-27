// One route: who flies it already, a week of flights for one aircraft, the fares, and what it is likely to earn.
// Changes are a draft, kept in the save, until the player starts it.
import { esc, icon, pill, placeName, profitChange } from '../dom.js';
import { named } from '../tail.js';
import { createLiveMap } from '../livemap.js';
import { allDay, axis, beginWeek, busyTimes, emptyFirst, isChanged, layOutWeek, pieces, place, problemText, refused, share, staffLine } from '../week.js';
import { slotLine } from '../ground.js';
import { routeNote } from '../sister-note.js';
import { numberWrong } from '../numbers.js';
import { craftCard, fixButtons, flightBox, placeBox, startDate, waitingWeek, weekOf } from '../planner.js';
import { slotsFor } from '../../sim/slots.js';
import { MINUTE, DAY, WEEK, weekday, localAt, minutesOf } from '../../sim/clock.js';
import { airportOf, isGuess, rivalFlights, routeId } from '../../sim/demand.js';
import { twoNumbers, settle, refMonday, hoursByDay } from '../../sim/timetable.js';
import { tripAt, roomFor, fillAround } from '../../sim/placing.js';
import { newNumberProblem, numbersFor } from '../../sim/network.js';
import { airlineFares, planFor, marketToday, startOf, fareOn, hoursLeftAt, homeZone } from '../../sim/live.js';
import { workShare, profileOn } from '../../sim/service.js';
import { limitFor, wayForward } from '../../sim/rights.js';
import { routeChecks, canReach, rightsLeft, isFull, weekProblems, forecast, peopleIn, routeWeeks, whoCarries } from '../../sim/routes.js';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function showRoute(root, ctx, id) {
  const { world, save, fmt, fig, home } = ctx, { ui, routeMap } = world.settings, now = ctx.now(), airport = (iata) => airportOf(world, iata), city = (iata) => placeName(airport(iata)), code = save.airline.iata, zone = homeZone(world, save);
  const known = save.routes.find((r) => r.id === routeId(...id.split('-'))), typed = id.split('-'), ends = known?.ends ?? (typed[1] === home.iata ? [typed[1], typed[0]] : typed), key = routeId(...ends), [A, B] = ends.map(airport), market = marketToday(world, save, ...ends), rivals = rivalFlights(market), cheapest = world.cabin.classes.at(-1);
  const usual = [A, B].map((a) => market.fare(a, now)), rules = world.flying, fullDay = (d) => fmt.weekday((refMonday(now) + WEEK.indexOf(d)) * DAY, 'UTC'), clock = (m) => fmt.time(m * MINUTE, 'UTC');

  // The aircraft: one already on this route, then one with a draft for it, then one with nothing to do, then the first.
  const flies = (legs) => legs.some((x) => routeId(x.from, x.to) === key), draftOf = (plane) => save.drafts.find((d) => d.aircraft === plane.id), runs = (plane) => save.timetables.find((t) => t.aircraft === plane.id), { fleet } = save;
  let plane = fleet.find((a) => runs(a) && flies(runs(a).legs)) ?? fleet.find((a) => draftOf(a)?.fares[key]) ?? fleet.find((a) => !runs(a) && !draftOf(a)) ?? fleet[0], open = null, today = weekday(localAt(now, zone).day);
  const fresh = () => ({ legs: (weekOf(save, plane.id)?.legs ?? []).map((x) => ({ ...x })), fares: { [key]: { ends, fares: [...(known?.fares ?? usual)], ...(known?.byDay && { byDay: { ...known.byDay } }) } } });
  let draft = null, picked = null;
  const take = () => { picked = null; const kept = plane && draftOf(plane); draft = !plane ? null : { aircraft: plane.id, ...fresh(), ...(kept && { legs: kept.legs, fares: { ...fresh().fares, ...kept.fares } }) }; };
  take();
  const plan = () => planFor(world, plane, save), fares = () => draft.fares[key], monday = refMonday(now);
  const othersFly = () => save.timetables.filter((t) => t.aircraft !== plane.id).flatMap((t) => t.legs).filter((x) => routeId(x.from, x.to) === key).reduce((sum, x) => sum + x.days.length, 0);
  // Something the player changed and has not started yet.
  const changed = () => isChanged(save, draft, { [key]: { ends, fares: usual } });
  function keepDraft() { save.drafts = [...save.drafts.filter((d) => d.aircraft !== plane.id), ...(changed() ? [{ aircraft: plane.id, legs: draft.legs, fares: draft.fares }] : [])]; ctx.keep(); }
  // The flight numbers are chosen before the time, out and back each on its own: the next free ones, unless the player picks others. asked is what they want, and after is where the next free ones are looked for.
  let asked = [null, null], after = []; const numbers = () => numbersFor(world, save, draft, key), usedNumbers = () => numbers().taken;
  function numbersNow() { const taken = usedNumbers(); for (const n of asked) if (n !== null) taken.add(n); const free = twoNumbers(world, taken, after); return asked.map((n, i) => n ?? free[i]); }
  const wrongNumber = () => { const all = numbers(), [out, back] = asked; return asked.map((n) => (n === null ? null : newNumberProblem(world, save, draft, all, n))).find(Boolean) ?? (out !== null && out === back ? { why: 'same' } : null); };

  const none = !fleet.length, places = (a) => (a === home ? 'Your Home Base' : save.stations.some((s) => s.iata === a.iata) ? 'You Fly Here' : 'New Airport');
  root.innerHTML = `<div class="page">
  <section class="card route-top"><div class="route-text"><p class="crumb"><a href="#routes">${icon('arrow-left')}All Routes</a></p>
    <div class="ends"><h1><b>${esc(placeName(A))}</b><span class="only-read"> to </span><svg viewBox="0 0 160 40" aria-hidden="true"><path d="M8 32Q80 -20 152 32"/><circle cx="8" cy="32" r="6"/><circle cx="152" cy="32" r="6"/></svg><b>${esc(placeName(B))}</b></h1><small>${places(A)}</small><small>${places(B)}</small></div>
    <div><div class="route-checks"></div><p class="rights"></p></div></div><div class="live-map"></div></section>
  <dl class="card strip route-strip">
    <div><dt>Passengers a Week</dt><dd>${fig(fmt.whole(Math.round(market.peopleAWeek)))}</dd><p>Both Ways${isGuess(market) ? ', Estimate' : ''}</p></div>
    <div><dt>Rival Flights a Week</dt><dd>${fig(fmt.whole(rivals))}</dd><p>${!rivals ? 'No Rivals Fly It' : market.seatsFilled ? `${fmt.percent(market.seatsFilled)} of Seats Filled` : market.flightsKnown ? 'Both Ways' : 'Both Ways, Estimate'}</p></div>
    <div><dt>Usual Fare</dt><dd>${fig(fmt.money(usual[0]))}</dd><p>One Way, Estimate</p></div>
    <div><dt>Flight Time</dt><dd data-flight-time></dd><p>${fmt.km(market.km)}</p></div></dl>
  ${none ? `<section class="card"><header class="card-head"><h2>A Week of Flights</h2></header><p class="empty">${limitFor(world, home.country, A, B).allowed ? `<b>You Need an Aircraft First</b>Lease one that can fly ${fmt.km(market.km)}, then plan its week here. Look in the menu under Fleet, in Fleet Overview.` : '<b>Your Airline Can\'t Fly This Route</b>Choose one that starts or ends in your own country.'}</p></section>` : `<section class="card"><header class="card-head week-head"><div><h2>A Week of Flights</h2><ul class="key"></ul></div><div class="week-tools"><button class="button" type="button" data-clear>${icon('trash')}Clear the Week</button></div></header>
    <div class="crafts" role="group" aria-label="Aircraft"></div><div class="week-numbers" role="group" aria-label="Flight Numbers">${[0, 1].map((i) => `<div class="field"><label for="number${i}">${i ? 'Flight Number Back' : 'Flight Number Out'}</label><span><b>${esc(code)}</b><input id="number${i}" data-number="${i}" inputmode="numeric" autocomplete="off" maxlength="${String(rules.numbers.highest).length}" aria-describedby="number-says"></span></div>`).join('')}<div class="again"></div><p id="number-says" role="status"></p></div><div data-empty></div><div class="segment day-tabs" role="group" aria-label="Day">${WEEK.map((d) => `<button type="button" data-tab="${d}">${d[0]}<span class="only-read">${fullDay(d).slice(1)}</span></button>`).join('')}</div><div class="phone-fare"></div><ul class="hop-list"></ul><div class="next-trip"></div>
    <div class="week has-fares"></div><div data-clash></div></section>
  <div class="thirds"><section class="card"><header class="card-head"><h2>${esc(cheapest.name)} Fares</h2><label class="tick"><input type="checkbox" data-same>Same Both Ways</label></header><p class="follow"><button type="button" class="as-link" data-follow hidden>Follow the Airline's Fare</button></p><p class="follow own-fares"></p><div class="fares">${[0, 1].map((i) => { const low = Math.round((usual[i] * world.fares.lowestPercent) / 100), high = Math.round((usual[i] * world.fares.highestPercent) / 100), mark = ((usual[i] - low) / (high - low)) * 100; return `<div class="fare"><label for="fare${i}">${esc(placeName(i ? B : A))} to ${esc(placeName(i ? A : B))}<small data-against="${i}"></small></label><output class="price" data-price="${i}"></output><div class="rail"><input type="range" id="fare${i}" data-fare="${i}" min="${low}" max="${high}"><u style="left:${mark}%"></u><span style="left:${mark}%">Usual Fare</span></div></div>`; }).join('')}</div></section>
    <section class="card"><header class="card-head"><div><h2>Why Passengers Choose You</h2><p>About ${fmt.percent(workShare(world, ...ends))} fly for work, the rest for holidays and family.</p></div></header><dl class="reasons"></dl><div class="cabin-fill"></div></section>
    <section class="card money"><header class="card-head"><h2>Money in a Normal Week</h2></header><p class="empty no-money"><b>No Flights Yet</b>Add a flight to see what this route would make.</p><div class="filled"></div><table class="sums"><tbody></tbody></table></section></div>
  <section class="card forecast" aria-label="Forecast"><div class="likely"></div><div class="filled"></div><div class="begin"></div></section>`}<section class="card who"><header class="card-head"><div><h2>Seats and Passengers</h2><p>${none ? 'Who flies this route now.' : 'In a normal week, with the flights and fares above.'}</p></div></header><div data-who></div></section><section class="card" data-past hidden></section></div><section class="pop" role="dialog" aria-label="Details" hidden></section>`;
  const $ = (s) => root.querySelector(s), all = (s) => root.querySelectorAll(s);
  const map = createLiveMap($('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...routeMap } } });
  const drawMap = () => { const up = save.flights.filter((f) => f.route === key && f.left && !f.landed), at = ctx.now(); map.draw({ places: [A, B], routes: [[A, B]], flying: up.map((f) => ({ from: airport(f.from), to: airport(f.to), share: (at - f.leavesAt) / (f.landsAt - f.leavesAt) })), label: `Map of the route from ${placeName(A)} to ${placeName(B)}` }); };

  // The flights of a normal week in the order they are flown, each with where it sits on the airline's own clock.
  let week = [], problems = [];
  const lasts = (m) => fmt.lasts(m * MINUTE), legOf = (n) => draft.legs.find((x) => x.n === n);
  const layOut = (legs) => layOutWeek(plan(), legs, now, zone).map((f) => ({ ...f, own: routeId(f.from, f.to) === key, back: f.from === B.iata }));
  const lay = () => { week = layOut(draft.legs); };
  const isOpen = (kind, f) => open?.kind === kind && open.n === f.n, upNow = () => new Map(save.flights.filter((f) => f.aircraft === plane.id && f.left && !f.landed).map((f) => [f.number, weekday(f.day ?? localAt(f.leavesAt, zone).day)]));

  // The fare each day, and how full that day's flights get. One day can cost more or less than the others.
  let filled = null;
  const base = () => fares().fares[0], onDay = (d) => fareOn(fares(), A.iata, d), lowest = Math.round((usual[0] * world.fares.lowestPercent) / 100), highest = Math.round((usual[0] * world.fares.highestPercent) / 100), soldOut = (d) => filled[d].seats > 0 && filled[d].asked >= filled[d].seats;
  const more = (fare) => Math.round((fare / base() - 1) * 100 * 100) / 100;
  // picked is what the player chose for each day. A main fare near its limit can hold a day back, and moving it away again gives that day its own fare back.
  function holdDays() {
    picked ??= { ...fares().byDay }; const { byDay, ...rest } = fares(), next = Object.fromEntries(WEEK.filter((d) => picked[d]).map((d) => { const v = Math.round(base() * (1 + picked[d] / 100)), kept = Math.max(lowest, Math.min(highest, v)); return [d, kept === v ? picked[d] : more(kept)]; }).filter(([, v]) => v));
    draft.fares[key] = { ...rest, ...(Object.keys(next).length && { byDay: next }) };
  }
  function setDay(d, fare) { picked = { ...(picked ?? fares().byDay), [d]: more(fare) }; holdDays(); }
  function dayFare(d) {
    if (!filled || !WEEK.some((x) => filled[x].flights)) return '<span></span>'; const { flights, seats, sold } = filled[d], out = flights && soldOut(d), says = !flights ? 'No Flights' : !seats ? 'Freight' : out ? 'Sells Out' : `${fmt.percent(sold / seats)} Full`;
    return `<button type="button" class="day-fare ${out ? 'is-out' : ''} ${open?.kind === 'fare' && open.day === d ? 'is-picked' : ''}" data-fare-day="${d}" ${flights && seats ? '' : 'disabled'} aria-label="Fare on ${fullDay(d)}, ${fmt.money(onDay(d))}, ${says}"><b class="${fares().byDay?.[d] ? 'is-own' : ''}">${flights && !seats ? '' : fmt.money(onDay(d))}</b><i style="--v:${flights ? (out ? 1 : seats ? sold / seats : 0) : 0}"></i><small>${says}</small></button>`;
  }
  function drawDays(days) { filled = days; $('.fare-head').hidden = !WEEK.some((d) => days[d].flights); all('.week .day').forEach((row, i) => { row.lastElementChild.outerHTML = dayFare(WEEK[i]); }); $('.phone-fare').innerHTML = dayFare(today); }
  const dayNote = (d) => { const by = onDay(d) - base(); return by ? `${fmt.money(Math.abs(by))} ${by > 0 ? 'More' : 'Less'} Than Other Days` : 'Same as Other Days'; };
  function dayHint(d) {
    const { flights, seats, sold, asked } = filled[d]; if (!flights) return 'No flights on this day.'; if (!seats) return 'Only freight flies on this day.'; const left = soldOut(d) ? hoursLeftAt(world, seats / asked) : 0, empty = Math.round((seats - sold) / flights);
    return soldOut(d) ? (left < 24 ? 'Sells out on the day it leaves.' : `Sells out about ${fmt.count(Math.round(left / 24), 'day', 'days')} before it leaves.`) : `Leaves with about ${fmt.count(empty, 'empty seat', 'empty seats')}.`;
  }

  function drawWeek() {
    const air = upNow(), flying = (f) => air.get(f.n) === weekday(f.day), wrong = (f) => problems.some((p) => p.f?.n === f.n && p.day === weekday(f.day) && !(p.has > 0)), box = $('.week'), wide = laneWide(box), shift = localAt(now, zone), others = week.some((f) => !f.own), abroad = week.some((f) => [[f.leavesAt, f.zones[0]], [f.landsAt, f.zones[1]]].some(([ms, at]) => localAt(ms, at).minutes !== localAt(ms, zone).minutes));
    const least = (wide * share(Math.min(...week.map((f) => (f.landsAt - f.leavesAt) / MINUTE), plan().trip(...ends).minutes))) / 100; box.classList.toggle('is-tight', least < ui.tightHopPx); box.classList.toggle('is-tiny', least < ui.tinyHopPx); box.classList.toggle('is-bare', least < ui.bareHopPx);
    const looks = (f) => `${!f.own ? 'is-other' : f.back ? 'is-back' : ''} ${flying(f) ? 'is-flying-now' : ''} ${wrong(f) ? 'is-wrong' : ''}`;
    $('.key').innerHTML = `<li style="--c:var(--fly-out)">Departing Flight</li><li style="--c:var(--fly-back)">Arriving Flight</li>${others ? '<li style="--c:var(--wait)">Other Routes</li>' : ''}<li class="is-turn">Turnaround, in Minutes</li>${air.size ? '<li style="--c:var(--live)">Flying Now</li>' : ''}${abroad ? `<li class="is-note">Grid in ${esc(placeName(home))} Time, Blocks in Local Time</li>` : ''}`;
    const rows = WEEK.map(() => []);
    for (const f of week) {
      const minutes = (f.landsAt - f.leavesAt) / MINUTE, leaves = fmt.time(f.leavesAt, f.zones[0]), day = weekday(f.day);
      pieces(f.row, f.start, minutes).forEach((p, i, parts) => rows[p.row].push(`<button type="button" class="hop ${looks(f)} ${isOpen('flight', f) ? 'is-picked' : ''} ${landing.has(f.n) ? 'is-landing' : ''}" data-hop="${f.n}" data-on="${day}" style="${place(p)};--n:${f.row}" aria-label="${esc(code)} ${f.n}, ${fullDay(day)}, leaves ${esc(city(f.from))} ${leaves}"><span>${parts.length > 1 && (wide * share(p.minutes)) / 100 < ui.tightHopPx ? '' : i ? `<b>${fmt.time(f.landsAt, f.zones[1])}</b><span><em>lands </em>${f.to}</span>` : `<b>${leaves}</b><span><em>to </em>${f.to}</span>`}</span></button>`));
      pieces(f.row + Math.floor((f.start + minutes) / allDay), (f.start + minutes) % allDay, f.long).forEach((p) => rows[p.row].push(`<button type="button" class="turn ${f.work.short ? 'is-wrong' : ''} ${isOpen('turn', f) ? 'is-picked' : ''} ${landing.has(f.n) ? 'is-landing' : ''}" data-turn="${f.n}" data-on="${day}" style="${place(p)};--n:${f.row}" aria-label="Turnaround in ${esc(city(f.to))}, ${fullDay(day)}, ${f.long} minutes"><b>${fmt.whole(f.long)}</b></button>`));
    }
    const busy = busyTimes(world);
    box.innerHTML = `<div class="hours"><span></span>${axis(ctx)}<span class="fare-head">Fare</span></div>`
      + WEEK.map((d, i) => `<div class="day"><b>${d}</b><div class="lane">${busy.map((p) => `<i style="${place(p)}"></i>`).join('')}${runs(plane) && weekday(shift.day) === d ? `<u style="left:${share(shift.minutes)}%"></u>` : ''}${rows[i].join('')}<div class="ghosts"></div></div>${dayFare(d)}</div>`).join('') + '<p class="ghost-tag" hidden></p>';
    all('.axis em').forEach((em) => em.classList.toggle('is-short', em.scrollWidth > em.clientWidth));
    all('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === today)));
    $('.hop-list').innerHTML = week.filter((f) => WEEK[f.row] === today).map((f) => { const day = weekday(f.day); return `<li><button type="button" class="${looks(f)}" data-hop="${f.n}" data-on="${day}" aria-pressed="${isOpen('flight', f)}"><i></i><span><b>${fmt.time(f.leavesAt, f.zones[0])} to ${fmt.time(f.landsAt, f.zones[1])}</b><small>${esc(city(f.from))} to ${esc(city(f.to))}</small></span><span class="dim">${flying(f) ? 'Flying Now' : `${esc(code)} ${f.n}`}</span></button>${f.long ? `<button type="button" class="ground-row ${f.work.short ? 'is-wrong' : ''}" data-turn="${f.n}" data-on="${day}" aria-pressed="${isOpen('turn', f)}"><i></i><span>${fmt.whole(f.long)} min Turnaround</span>${icon('chevron-right')}</button>` : ''}</li>`; }).join('') || (draft.legs.length ? '<li class="empty">No Flights This Day</li>' : '');
    const no = draft.legs.length ? '' : cannot(plane), back = wiped.has(plane.id);
    $('[data-empty]').innerHTML = draft.legs.length ? '' : no ? `<div class="week-empty"><p><b>${esc(no)}</b>${esc(plane.registration)} can't fly this route${fleet.length > 1 ? '. Choose another aircraft above' : ''}.</p>${back ? putBack : ''}</div>` : `<div class="week-empty"><p><b>${back ? 'Week Cleared' : 'No Flights Yet'}</b>${ctx.isPhone() ? 'Add a flight there and back below' : 'Point at the week to see what a flight there and back would earn, and click to add it'}. Or start from a full week and change it.${othersFly() ? ` Your other aircraft already fly here ${fmt.count(othersFly(), 'time', 'times')} a week, and new flights share their passengers.` : ''}</p><div class="actions">${back ? putBack : ''}<button type="button" class="button" data-fill>${icon('zap')}Fill the Week</button></div></div>`;
    $('[data-clear]').hidden = !draft.legs.length;
  }

  // How wide a day is drawn. Before the first drawing an empty one is measured.
  function laneWide(box) { if (!$('.lane')) box.innerHTML = '<div class="day"><b></b><div class="lane"></div></div>'; return $('.lane').clientWidth; }

  // The flights each aircraft had before its week was cleared, to put back.
  const wiped = new Map(), putBack = `<button type="button" class="button" data-back>${icon('undo-2')}Put It Back</button>`;

  // The aircraft to choose from: the ones on this route, then free ones, then busy ones, then any that can't fly it.
  const legsOf = (a) => (a.id === plane.id ? draft.legs : (draftOf(a) ?? runs(a))?.legs ?? []);
  function cannot(a) {
    const { craft } = planFor(world, a, save), c = routeChecks(world, save, craft, ...ends);
    return !c.rights.ok ? 'Not Allowed to Fly Here' : isFull(world, save, craft, a.id, c.limit) ? 'Route Full' : !c.range.ok ? `${fmt.km(c.range.over)} Too Far` : !c.runway.ok ? (c.runway.ok === null ? 'Runway Not Recorded' : 'Runway Too Short') : !runs(a) && !canReach(world, save, a, ends) ? `Stuck in ${city(a.at)}` : '';
  }
  const group = (a) => (cannot(a) ? 'out' : !legsOf(a).length ? 'free' : flies(legsOf(a)) ? 'here' : 'busy'), order = ['here', 'free', 'busy', 'out'].flatMap((kind) => fleet.filter((a) => group(a) === kind).map((a) => a.id)); let everyCraft = false;
  // Green can fly this route any time, orange only at some times, and red can't. One whose whole week is on this route is simply full.
  const rooms = new Map();
  function standing(a) {
    const no = cannot(a), legs = legsOf(a); if (no) return ['is-out', no]; if (!legs.length) return a.readyAt > now ? ['is-some', `Free From ${fmt.day(a.readyAt, home.zone)}`] : ['is-free', `Available<span> in ${esc(city(a.at))}</span>`];
    const k = `${a.id}${JSON.stringify(legs)}`; if (!rooms.has(k)) rooms.set(k, roomFor(world, save, { aircraft: a.id, legs }, ends, usedNumbers(), now)); const room = rooms.get(k);
    if (!room) return flies(legs) ? ['', 'Full on This Route'] : ['is-out', 'No Room for This Route'];
    return ['is-some', room.by === 'night' ? 'Only Free at Night' : room.days.length < WEEK.length ? `Free ${fmt.count(room.days.length, 'Day', 'Days')} a Week` : `Free From ${clock(room.minutes)}`];
  }
  function drawCrafts() {
    const most = ui.craftsShown, shown = everyCraft || fleet.length <= most ? order : [...new Set([...order.slice(0, most - 1), plane.id, ...order])].slice(0, most);
    $('.crafts').innerHTML = shown.map((id) => {
      const a = fleet.find((x) => x.id === id) && save.fleet.find((x) => x.id === id), [look, state] = standing(a);
      return craftCard(ctx, a, { look, state, hours: hoursByDay(planFor(world, a, save), legsOf(a)), pressed: id === plane.id, hook: 'data-craft' });
    }).join('') + (fleet.length > most ? `<button type="button" class="button craft-more" data-crafts>${everyCraft ? 'Show Fewer' : `Show All ${fmt.whole(fleet.length)} Aircraft`}</button>` : '');
  }

  // A flight there and back, shown in outline before it is added. With the pointer on the week it follows the pointer; otherwise it waits in the next gap.
  let spot = null, ghost = null, landing = new Set(), drag = null; const tried = new Map(), money = (v) => fmt.money(Math.round(v / 1000) * 1000);
  function drawNumbers() {
    const bad = wrongNumber(), now = numbersNow(), all = numbers(), box = $('.week-numbers'), says = $('#number-says'); box.hidden = !draft.legs.length && Boolean(cannot(plane));
    for (const input of root.querySelectorAll('[data-number]')) { const n = now[input.dataset.number]; if (input !== document.activeElement || asked[input.dataset.number] === null) input.value = Number.isNaN(n) ? '' : n; input.setAttribute('aria-invalid', String(Boolean(bad?.why === 'same' || (asked[input.dataset.number] !== null && newNumberProblem(world, save, draft, all, n))))); }
    $('.again').innerHTML = all.again.filter((x) => !now.includes(x.n)).map((x) => `<button type="button" class="button" data-again="${x.n}" data-way="${x.from === A.iata ? 0 : 1}">Use ${esc(code)} ${x.n} Again ${x.from === A.iata ? 'Out' : 'Back'}</button>`).join('');
    says.classList.toggle('bad', Boolean(bad)); says.textContent = bad ? numberWrong(ctx, bad) : `${code} ${now[0]} goes to ${city(B.iata)} and ${code} ${now[1]} comes back. Now choose a time below.`; const fill = $('[data-fill]'); if (fill) fill.disabled = Boolean(bad);
  }
  // What the numbers change: the outline of the next flight, and what waits under a phone's day. The other number stays as it is.
  function choose(way, n) { asked = numbersNow(); asked[way] = n; tried.clear(); drawNumbers(); drawGhost(); drawNext(); }
  function tryAt(at) { if (wrongNumber()) return { why: 'number' }; const k = `${at.row}:${at.minutes}:${at.lead}`; if (!tried.has(k)) tried.set(k, tripAt(world, save, draft, ends, key, usedNumbers(), at, now, numbersNow())); return tried.get(k); }
  // The first gap of a day, straight after its last flight, if both ways still fit before the night.
  function waiting(row) {
    const last = week.filter((f) => f.row === row).at(-1), minutes = last ? last.start + (last.landsAt - last.leavesAt) / MINUTE + last.long : minutesOf(rules.fill.from); if (minutes >= allDay) return null;
    const { trip } = tryAt({ row, minutes }) ?? {}; if (!trip || (trip.adds <= 0 && draft.legs.length)) return null;
    const back = layOut(trip.legs).find((f) => f.n === trip.second && f.row === row); return back && back.start + (back.landsAt - back.leavesAt) / MINUTE <= minutesOf(rules.fill.until) ? { row, minutes } : null;
  }
  // What adding a trip does to the week, said as more or less profit, with the week's figure without it and with it, so it can't be read as what the new flights make.
  const weekWith = (trip) => profitChange(fmt, Math.round(trip.adds / 1000) * 1000, trip.was, 1000, 'with it');
  const effect = (trip) => (Math.round(trip.adds / 1000) ? `${weekWith(trip).figure} ${trip.adds > 0 ? 'More' : 'Less'} Profit a Week If Added` : 'About the Same Profit If Added');
  const figures = (trip) => `${trip.days.length === WEEK.length ? 'All 7 days' : daysOf(trip)}. ${new Set(trip.legs.map((x) => routeId(x.from, x.to))).size > 1 ? 'Its routes make' : 'Route makes'} about ${weekWith(trip).both}`;
  const daysOf = ({ days }) => (days.length === WEEK.length ? 'Every Day' : 2 * days.length > WEEK.length ? `Not ${WEEK.filter((d) => !days.includes(d)).map(fullDay).join(' or ')}` : days.map(fullDay).join(', '));
  function reason({ why, problem: p, where }) {
    const say = { number: () => 'Choose a Free Flight Number First', away: () => `The Aircraft Is in ${city(where)} Then`, room: () => 'No Room for Both Ways Here', closed: () => `${city(p.where)} Is Closed ${p.hours.from} to ${p.hours.until}`, full: () => 'Too Full to Catch Up After a Delay', limit: () => 'No More Flights Allowed on This Route', range: () => 'Too Far for This Aircraft', runway: () => 'Runway Too Short for This Aircraft', rights: () => 'Not Allowed to Fly Here', start: () => `Can't Get Here From ${city(plane.at)}`, money: () => 'Nothing New Can Start While You Owe Money', other: () => p.title, soon: () => 'No Room for Both Ways Here', stuck: () => 'No Room for Both Ways Here' };
    return say[why]();
  }
  function drawGhost() {
    const box = $('.week'), lanes = all('.ghosts'), tag = $('.ghost-tag'); if (!lanes.length) return;
    lanes.forEach((x) => { x.innerHTML = ''; }); tag.hidden = true; ghost = null; box.classList.remove('is-ready');
    const free = !ctx.isPhone() && !open && !drag && !problems.length, at = !free ? null : spot ?? (runs(plane) && !changed() ? null : waiting(0)), found = at && tryAt(at); if (!found) return;
    const wide = lanes[0].clientWidth, put = (left, bad, lines) => { tag.className = `ghost-tag ${bad ? 'is-bad' : ''}`; tag.innerHTML = lines; tag.hidden = false; const lane = lanes[at.row].parentElement, half = tag.offsetWidth / 2; tag.style.left = `${lane.offsetLeft + Math.max(half, Math.min(wide - half, left))}px`; tag.style.top = `${lane.parentElement.offsetTop + ui.ghostTagPx}px`; };
    if (!found.trip) { put((wide * share(at.minutes)) / 100, true, `<b>${esc(reason(found))}</b>`); return; }
    const { trip } = found, pair = layOut(trip.legs).filter((f) => f.n === trip.first || f.n === trip.second), here = pair.find((f) => f.n === trip.first && f.row === at.row) ?? pair[0], html = WEEK.map(() => []);
    for (const f of pair) {
      const minutes = (f.landsAt - f.leavesAt) / MINUTE, close = f === here || (f.n === trip.second && f.leavesAt > here.leavesAt && f.leavesAt - here.leavesAt < DAY);
      pieces(f.row, f.start, minutes).forEach((p, i, parts) => html[p.row].push(`<span class="hop is-ghost ${f.back ? 'is-back' : ''} ${close ? 'is-here' : ''}" style="${place(p)}"><span>${i || (parts.length > 1 && (wide * share(p.minutes)) / 100 < ui.tightHopPx) ? '' : `<b>${fmt.time(f.leavesAt, f.zones[0])}</b><span><em>to </em>${f.to}</span>`}</span></span>`));
      if (f.n === trip.first) pieces(f.row + Math.floor((f.start + minutes) / allDay), (f.start + minutes) % allDay, f.long).forEach((p) => html[p.row].push(`<span class="turn is-ghost ${close ? 'is-here' : ''}" style="${place(p)}"></span>`));
    }
    lanes.forEach((x, i) => { x.innerHTML = html[i].join(''); }); box.classList.toggle('is-ready', Boolean(spot));
    const out = (here.landsAt - here.leavesAt) / MINUTE; ghost = { trip, row: here.row, from: here.start, until: here.start + 2 * out + here.long }; put((wide * share(here.start + out + here.long / 2)) / 100, trip.adds < 0, `<b>${effect(trip)}</b><span>${figures(trip)}</span>`);
    if (!spot) lanes[here.row].insertAdjacentHTML('beforeend', `<button type="button" class="ghost-add" data-add style="left:${share(here.start)}%;width:${share(2 * out + here.long)}%" aria-label="Add ${fmt.time(here.leavesAt, here.zones[0])} to ${esc(city(here.to))} and the flight back. ${effect(trip)}. ${figures(trip)}"></button>`);
  }
  // On a phone the next flight there and back waits under the day's list.
  function drawNext() {
    const row = WEEK.indexOf(today), box = $('.next-trip'), at = ctx.isPhone() && !problems.length ? waiting(row) : null, trip = at && tryAt(at).trip; box.innerHTML = ''; if (!trip) { if (ctx.isPhone() && (draft.legs.length || wrongNumber()) && !problems.length) box.innerHTML = `<p class="dim">${wrongNumber() ? 'Choose a Free Flight Number First' : 'No Room for Another Flight There and Back'}</p>`; return; }
    ghost = { trip }; const [out, back] = [trip.first, trip.second].map((n) => layOut(trip.legs).find((f) => f.n === n && f.row === row));
    if (out && back) box.innerHTML = `<button type="button" data-add><i></i><span><b>${fmt.time(out.leavesAt, out.zones[0])} to ${esc(city(out.to))}, Back at ${fmt.time(back.landsAt, back.zones[1])}</b><small><b>${effect(trip)}</b> ${figures(trip)}</small></span>${icon('add')}</button>`;
  }
  function addGhost() {
    if (!ghost) return; const { trip } = ghost; after = numbersNow(); asked = [null, null]; landing = new Set([trip.first, trip.second]); spot = null; draft.legs = trip.legs; wiped.delete(plane.id); keepDraft(); steady(draw); landing = new Set();
  }
  // Which day and time the pointer is at. The flight out goes with its middle there if it fits.
  function spotOf(e) {
    const lane = e.target.closest?.('.lane'); if (!lane || e.target.closest('[data-hop], [data-turn]')) return null;
    const box = lane.getBoundingClientRect(), step = rules.placeMinutes, minutes = Math.round((((e.clientX - box.left) / box.width) * allDay) / step) * step;
    return { row: [...all('.lane')].indexOf(lane), minutes: Math.max(0, Math.min(allDay - step, minutes)), lead: Math.round(plan().trip(...ends).minutes / 2 / step) * step };
  }

  // Where else to fly from when an agreement is full.
  const elsewhere = () => { const a = wayForward(world, home.country, A, B); return a ? ` There is no limit from ${esc(placeName(a))}.` : ''; };


  function drawChecks() {
    const craft = plane ? plan().craft : null, some = craft ?? { rangeKm: Infinity, runwayM: 0 }, c = routeChecks(world, save, some, ...ends), full = Boolean(craft) && isFull(world, save, craft, plane.id, c.limit), good = (ok, yes, no, unsure) => pill(ok === null ? unsure : ok ? yes : no, ok === null ? '' : ok ? 'is-good' : 'is-bad', ok === null ? 'info' : ok ? 'check' : 'x');
    $('.route-checks').innerHTML = `${craft ? good(c.range.ok, 'In Range', `${fmt.km(c.range.over)} Too Far`) + good(c.runway.ok, 'Runways Long Enough', 'Runway Too Short', 'Runway Not Recorded') : ''}${c.curfews.length ? c.curfews.map((x) => pill(`${esc(city(x.iata))} Closed ${x.from} to ${x.until}`, '', 'moon')).join('') : pill('No Curfew', 'is-good', 'check')}${good(c.rights.ok && !full, 'Allowed to Fly', full ? 'Route Full' : 'Not Allowed to Fly')}`;
    const { limit } = c, left = !limit.allowed || limit.unlimited ? 0 : craft ? rightsLeft(world, save, plane.id, draft.legs, limit) : limit.left, unit = { seats: ['Seat', 'Seats'], flights: ['Flight', 'Flights'], b747: ['Large Aircraft', 'Large Aircraft'] }[limit.unit], guess = limit.source === 'estimate' ? ', Estimate' : '';
    $('.rights').textContent = !limit.allowed ? refused[limit.why] ?? refused.other : !market.abroad ? '' : limit.unlimited ? 'No limit on flights between the two countries.' : full ? `Other airlines use all the flights the two countries allow.${elsewhere()}` : `${fmt.count(Math.max(0, Math.floor(left)), ...unit)} a Week Left Between the Two Countries${guess}`;
    const long = craft ? plan().trip(...ends).minutes : market.rivalHours * 60;
    $('[data-flight-time]').innerHTML = fig(lasts(long));
  }

  // The likely profit counts up or down to its new value after a change.
  let shown = null, rolling = 0;
  function roll(to) {
    const from = shown, draw = ([low, high]) => { $('.likely').innerHTML = `<small>Likely Profit in a Normal Week</small><div class="range ${high < 0 ? 'is-loss' : ''}">${fig(money(low))}<span>to</span>${fig(money(high))}</div>`; };
    cancelAnimationFrame(rolling); shown = to; if (!to) { $('.likely').innerHTML = '<p class="dim">Add a flight to see a forecast.</p>'; return; }
    if (!from || calm() || from.join() === to.join()) { draw(to); return; }
    const begin = performance.now(), step = (t) => { const x = Math.min(1, Math.max(0, (t - begin) / ui.rollMs)), eased = 1 - (1 - x) ** 2; draw(to.map((v, i) => from[i] + (v - from[i]) * eased)); if (x < 1) rolling = requestAnimationFrame(step); }; step(begin);
  }
  // Every airline here, with its share of the seats beside its share of the passengers. A bigger share of passengers than of seats means people choose it.
  function drawWho(f) {
    const list = whoCarries(world, save, key, f, f ? fares().fares : usual, now), kinds = world.cabin.classes.filter((c) => list.some((x) => x.cabins[c.id])), few = (v) => (v && !Math.round(v * 100) ? '&lt;1%' : fmt.percent(v)), box = $('[data-who]'); if (!list.length) { box.innerHTML = '<p class="empty"><b>Nobody Flies It</b>You would have every passenger to yourself.</p>'; return; }
    const bar = (v, c) => `<span class="meter"><i style="--v:${v};--c:${c}"></i></span>`, both = (x) => `<span class="who-bars"><span>${bar(x.room, 'var(--ink-dim)')}<small>${few(x.room)}<span class="only-read"> of seats</span></small></span><span>${bar(x.passengers, 'var(--go)')}<small>${few(x.passengers)}<span class="only-read"> of passengers</span></small></span></span>`;
    const names = '<ul class="key"><li style="--c:var(--ink-dim)">Share of Seats</li><li style="--c:var(--go)">Share of Passengers</li></ul>';
    box.innerHTML = names + (ctx.isPhone() ? `<ul class="who-list">${list.map((x) => `<li><b>${named(x.airline)}</b><span>${fmt.count(x.flights, 'Flight', 'Flights')} a Week</span>${both(x)}<small>${kinds.filter((c) => x.cabins[c.id]).map((c) => `${esc(c.name)} ${fmt.money(x.cabins[c.id])}`).join(', ')}</small></li>`).join('')}</ul>`
      : `<table class="route-list who-table"><thead><tr><th scope="col">Airline</th><th scope="col" class="num">Flights a Week</th><th scope="col">Seats and Passengers</th>${kinds.map((c) => `<th scope="col" class="num">${esc(c.name)} Fare</th>`).join('')}</tr></thead><tbody>${list.map((x) => `<tr class="${x.own ? 'is-own' : ''}"><td>${named(x.airline)}</td><td class="num">${fmt.whole(x.flights)}</td><td>${both(x)}</td>${kinds.map((c) => `<td class="num">${x.cabins[c.id] ? fmt.money(x.cabins[c.id]) : '-'}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
  }
  // What this route really did, week by week, the newest first.
  function drawPast() {
    const box = $('[data-past]'), weeks = routeWeeks(save, key, now, world.settings.network.historyWeeks).filter((w) => w.flights).reverse(); box.hidden = !weeks.length; if (!weeks.length) return;
    const most = Math.max(...weeks.map((w) => Math.abs(w.profit)), 1), when = (w) => `${fmt.day(w.from * DAY, 'UTC')} to ${fmt.day((w.from + WEEK.length - 1) * DAY, 'UTC')}`, mine = (w) => fmt.percent(Math.min(1, (w.sold - w.joined) / peopleIn(world, save, key, w.from))), bad = (v) => (v < 0 ? 'bad' : '');
    box.innerHTML = `<header class="card-head"><div><h2>How It Has Done</h2><p>Flights that landed, before rent and airport bills.</p></div></header>${ctx.isPhone()
      ? `<ul class="who-list">${weeks.map((w) => `<li><b>${when(w)}</b><span class="${bad(w.profit)}">${fmt.money(w.profit)}</span><small>${fmt.count(w.flights, 'Flight', 'Flights')}, ${w.seats ? `${fmt.percent(w.sold / w.seats)} Full` : 'Freight'}${w.spent === null ? '' : `, ${fmt.money(w.profit + w.spent)} Sales`}${w.seats ? `, ${mine(w)} of All Passengers` : ''}</small></li>`).join('')}</ul>`
      : `<table class="route-list who-table"><thead><tr><th scope="col">Week</th><th scope="col" class="num">Flights</th><th scope="col" class="num">Passengers</th><th scope="col" class="num">Seats Filled</th><th scope="col" class="num">Your Share</th><th scope="col" class="num">Sales</th><th scope="col" class="num">Costs</th><th scope="col" class="num">Profit</th><th scope="col"><span class="only-read">Profit beside the best week</span></th></tr></thead><tbody>${weeks.map((w) => `<tr><td>${when(w)}</td><td class="num">${fmt.whole(w.flights)}</td><td class="num">${w.seats ? fmt.whole(w.sold) : '-'}</td><td class="num">${w.seats ? fmt.percent(w.sold / w.seats) : 'Freight'}</td><td class="num">${w.seats ? mine(w) : '-'}</td><td class="num">${w.spent === null ? '-' : fmt.money(w.profit + w.spent)}</td><td class="num">${w.spent === null ? '-' : fmt.money(w.spent)}</td><td class="num ${bad(w.profit)}">${fmt.money(w.profit)}</td><td class="who-best"><span class="meter ${w.profit < 0 ? 'is-bad' : ''}"><i style="--v:${Math.abs(w.profit) / most}"></i></span></td></tr>`).join('')}</tbody></table>`}`;
  }
  function drawMoney() {
    const f = forecast(world, save, draft, key, now), flying = f.flights > 0; drawDays(f.days);
    for (const i of [0, 1]) { const v = fares().fares[i], off = Math.round((v / usual[i] - 1) * 100), r = $(`[data-fare="${i}"]`); $(`[data-price="${i}"]`).textContent = fmt.money(v); r.value = v; r.style.setProperty('--v', (v - r.min) / (r.max - r.min)); $(`[data-against="${i}"]`).textContent = off ? `${Math.abs(off)}% ${off > 0 ? 'Above' : 'Below'} the Usual Fare` : 'Same as the Usual Fare'; }
    const alone = draft.legs.filter((x) => routeId(x.from, x.to) === key && [...new Set([cheapest.id, ...plan().craft.cabins.map((c) => c.class)])].some((kind) => save.pricing?.flights?.[x.n]?.[kind])).map((x) => `${code} ${x.n}`); const onlyFreight = flying && !f.seats; const dearer = world.cabin.classes.filter((c) => c !== cheapest && plan().craft.cabins.some((x) => x.class === c.id)).map((c) => c.name);
    const notes = onlyFreight ? ['A freighter sells no seats, so these fares wait for an aircraft with a cabin. Freight rates are set in Cargo.'] : [alone.length && `${alone.join(', ')} ${alone.length > 1 ? 'have fares of their own and don\'t' : 'has a fare of its own and doesn\'t'} follow these.`, dearer.length && `${[dearer.slice(0, -1).join(', '), dearer.at(-1)].filter(Boolean).join(' and ')} fares are set in Pricing.`].filter(Boolean); $('.own-fares').hidden = !notes.length; $('.own-fares').textContent = notes.join(' ');
    drawWho(f); const follows = airlineFares(world, save, ends, now).join() === fares().fares.join(); $('[data-follow]').hidden = follows; for (const x of all('[data-against]')) if (follows) x.textContent = "The Airline's Fare";
    const say = (x) => { const n = Math.round((x - 1) * 100); return n && flying ? `<b class="${n > 0 ? 'good' : 'bad'}">${Math.abs(n)}% ${n > 0 ? 'More' : 'Fewer'} Passengers</b>` : '<b>No Change</b>'; }, served = profileOn(world, save, ...ends);
    $('.reasons').innerHTML = `<div><dt>Effect of Your Fares</dt><dd>${say(f.fareEffect)}</dd></div><div><dt>Effect of Your Times</dt><dd>${say(f.timeEffect)}</dd></div><div><dt>Effect of Your Service: ${esc(served.name)}</dt><dd>${say(f.serviceEffect)}</dd></div>`;
    $('.cabin-fill').innerHTML = f.seats ? `<h3>How Full Each Cabin Gets</h3>${world.cabin.classes.filter((c) => f.cabins[c.id]?.seats).map((c) => { const { sold, seats } = f.cabins[c.id]; return `<div style="--c:var(--class-${c.id})"><span>${esc(c.name)}</span><b>${fmt.percent(sold / seats)}</b><span class="meter"><i style="--v:${sold / seats}"></i></span><small>${fmt.whole(Math.round(sold))} of ${fmt.whole(seats)} Seats</small></div>`; }).join('')}` : '';
    roll(flying ? [f.low, f.high] : null);
    all('.filled').forEach((e) => { e.hidden = !f.seats; e.innerHTML = `<p><span>Seats Filled <b>${fmt.percent(f.load)}</b></span><span>${f.even === null || f.even > 1 ? 'No Break Even at This Fare' : `Break Even at ${fmt.percent(f.even)}`}</span></p><div class="gauge-line"><span class="meter ${f.load > (f.even ?? 1) ? '' : 'is-bad'}"><i style="--v:${f.load}"></i></span><u style="left:${Math.min(1, f.even ?? 1) * 100}%"></u></div>`; });
    const { sums } = f, row = (n, v) => `<tr><th scope="row">${n}</th><td>${money(v)}</td></tr>`; $('.sums').hidden = !flying; $('.no-money').hidden = flying;
    const counts = ([, v]) => !onlyFreight || Math.round(v), billRow = (sign) => ([kind, v]) => { const b = world.bills.find((x) => x.id === kind); return row(esc(b.long ?? b.name), sign * v); };
    $('.sums tbody').innerHTML = [...Object.entries(f.made).filter(counts).map(billRow(1)), ...Object.entries(sums).filter(counts).map(billRow(-1))].join('') + row('Most Likely Profit', f.profit);
    const running = runs(plane), dirty = changed(), empty = !draft.legs.some((x) => x.days.length), ready = !problems.length && dirty && (!empty || running), next = running && save.flights.filter((x) => x.aircraft === plane.id && !x.left).sort((a, b) => a.leavesAt - b.leavesAt)[0], date = (ms, at) => `${fmt.weekday(ms, at)} at ${fmt.time(ms, at)}`;
    const begins = ready && !empty ? startOf(world, save, plane, draft.legs, ctx.now(), starts.from) : null;
    const hint = problems.length ? 'Fix the problem in your week of flights first.' : begins ? `First ${running ? 'changed ' : ''}flight ${date(begins.at, begins.first.zones[0])}.${begins.empty ? emptyFirst(ctx, begins.empty) : running ? " Today's flights stay as they are." : slotsFor(world, save, draft, now).cost || staffLine(ctx, draft) ? '' : ' Nothing to pay today.'}` : empty && !running ? (cannot(plane) ? '' : 'Your week needs at least one flight each way.') : empty ? "It stops after today's flights." : running && !dirty && !flies(draft.legs) ? `${plane.registration} flies other routes. Add a flight here, or choose another aircraft.` : next ? `Next flight ${date(next.leavesAt, airport(next.from).zone)}.` : '';
    const more = `${ready && !empty ? ` ${slotLine(ctx, draft)} ${staffLine(ctx, draft)}` : ''}${dirty && f.share ? routeNote(ctx, draft, key, f) : ''}`.trimEnd();
    $('.begin').innerHTML = `<div class="actions">${running && dirty ? '<button type="button" class="button" data-undo>Undo</button>' : ''}${running && !dirty ? (flies(draft.legs) ? pill('Flying', 'is-good', 'check') : '') : `<button type="button" class="button is-main" data-start ${ready ? '' : 'disabled'}>${!running ? 'Start Flying' : empty ? 'Stop Flying' : 'Save Changes'}</button>`}</div><p class="hint ${more ? 'is-long' : ''}">${esc(hint)}${more}</p>${flying ? `<p class="answer"><small>Likely Profit a Week</small><b class="${f.high < 0 ? 'bad' : ''}">${money(f.low)} to ${money(f.high)}</b></p>` : ''}`;
    starts.askIn($('.begin'));
  }

  function drawPop() {
    const e = $('.pop'), f = open && (open.kind === 'fare' ? filled[open.day].flights > 0 : week.find((x) => x.n === open.n && weekday(x.day) === open.day)); e.hidden = !f; if (!f) { open = null; return; }
    const head = (title, under) => `<header><div><h3>${title}</h3><small>${under}</small></div><button type="button" class="shut" data-shut aria-label="Close">${icon('x')}</button></header>`;
    e.classList.toggle('is-ground', open.kind === 'turn');
    if (open.kind === 'fare') {
      const d = open.day, v = onDay(d), back = fareOn(fares(), B.iata, d);
      e.innerHTML = `${head(`${fullDay(d)}s`, v === back ? 'Both Ways' : `From ${esc(city(A.iata))}. From ${esc(city(B.iata))} It Is <b data-back-fare>${fmt.money(back)}</b>`)}<div class="fare"><label for="day-fare">Fare<small>${dayNote(d)}</small></label><output class="price">${fmt.money(v)}</output><div class="rail"><input type="range" id="day-fare" data-one min="${lowest}" max="${highest}" value="${v}" style="--v:${(v - lowest) / (highest - lowest)}"></div></div><p class="hint">${dayHint(d)}</p>${fares().byDay?.[d] ? '<button type="button" class="button" data-same-day>Same as Other Days</button>' : ''}`;
    } else e.innerHTML = box.html(open);
    placePop(e);
  }
  const opener = ({ kind, n, day }) => (kind === 'fare' ? `[data-fare-day="${day}"]` : `[data-${kind === 'turn' ? 'turn' : 'hop'}="${n}"][data-on="${day}"]`);
  function placePop(e) {
    e.style.cssText = ''; if (ctx.isPhone()) return;
    const block = $(`.week ${opener(open)}`); if (!block) return;
    placeBox(root, e, block, $('.forecast').getBoundingClientRect().top - ui.popRoomPx, ui);
  }

  function draw() {
    // The game replaces these as time passes, so look the aircraft up again.
    if (plane) plane = save.fleet.find((a) => a.id === plane.id);
    drawChecks(); drawMap(); drawPast(); if (none) { drawWho(null); return; }
    const active = document.activeElement, inPop = Boolean(active?.closest?.('.pop')), keepFocus = active && root.contains(active) ? [...active.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${a.value}"]`).join('') : '';
    tried.clear(); lay(); drawCrafts(); problems = draft.legs.length ? weekProblems(world, save, draft, now) : [];
    drawWeek(); $('[data-clash]').innerHTML = problems.length ? `<p class="problem-box clash">${icon('circle-alert')}<span>${problemText(ctx, plane, problems, elsewhere)}</span></p>${fixes.html(problems)}` : draft.legs.some((x) => x.days.length) || runs(plane) ? (changed() ? starts.html() : waits.html()) : '';
    drawMoney(); drawPop(); drawNumbers(); drawGhost(); drawNext();
    if (keepFocus) { const again = (inPop ? $('.pop') : root).querySelector(keepFocus); if (again && again !== document.activeElement) again.focus({ preventScroll: true }); }
  }
  // Keeps the week where it is on the screen when the box above it goes away.
  function steady(work) { const mark = [$('.week'), $('.hop-list')].find((x) => x.offsetParent), top = () => mark.getBoundingClientRect().top, before = top(); work(); scrollBy({ top: top() - before, behavior: 'instant' }); }
  const put = (legs) => { draft.legs = legs; if (legs.length) wiped.delete(plane.id); keepDraft(); draw(); }, change = (legs) => put(settle(plan(), legs, monday));
  const box = flightBox(ctx, { at: () => ({ plane, plan: plan(), draft, week }), put, redraw: () => draw() }), fixes = fixButtons(ctx, { draft: () => draft, put }), starts = startDate(ctx, { draft: () => draft, redraw: () => draw() }), waits = waitingWeek(ctx, { plane: () => plane, redraw: () => { take(); starts.reset(); ctx.redraw(); } }); if (plane) starts.reset();
  function start() { if (starts.holds()) { $('.begin [data-back-out]').focus({ preventScroll: true }); return; } if (beginWeek(ctx, plane, draft, starts.from)) ctx.redraw(); else draw(); }
  const close = () => { open = null; };
  function fill() {
    const { legs, short } = fillAround(world, save, plane.id, ends, usedNumbers(), now, numbersNow()); asked = [null, null]; steady(() => change(legs));
    if (short.length) ctx.notice(`Some flights were left out, because no slot was free at ${short.map((x) => airportOf(world, x).city).join(' or ')}.`);
  }
  function onClick(e) {
    if (dropped) { dropped = false; return; }
    const b = e.target.closest('button'), d = b?.dataset ?? {}, at = b || open || ctx.isPhone() ? null : spotOf(e);
    // A click adds what is shown there. A finger can't point first, so a tap elsewhere moves the outline and a tap on it adds it.
    if (at) { if (finger ? ghost?.row === at.row && at.minutes >= ghost.from && at.minutes < ghost.until : spot) addGhost(); else { spot = at; drawGhost(); } }
    else if (d.again) choose(Number(d.way), Number(d.again)); else if (d.craft) { asked = [null, null]; plane = save.fleet.find((a) => String(a.id) === d.craft); close(); spot = null; shown = null; take(); starts.reset(); draw(); } else if (d.crafts !== undefined) { everyCraft = !everyCraft; drawCrafts(); }
    else if (d.hop) { open = { kind: 'flight', n: Number(d.hop), day: d.on }; draw(); } else if (d.turn) { open = { kind: 'turn', n: Number(d.turn), day: d.on }; draw(); }
    else if (d.fareDay) { open = open?.kind === 'fare' && open.day === d.fareDay ? null : { kind: 'fare', day: d.fareDay }; draw(); } else if (d.sameDay !== undefined) { setDay(open.day, base()); keepDraft(); draw(); $('[data-one]').focus({ preventScroll: true }); }
    else if (d.shut !== undefined) { close(); draw(); } else if (fixes.press(d) || starts.press(d) || waits.press(d) || (open && box.press(d, open, close))) return;
    else if (d.tab) { today = d.tab; close(); draw(); } else if (d.clear !== undefined) { close(); wiped.set(plane.id, draft.legs); steady(() => change([])); } else if (d.back !== undefined) { const legs = wiped.get(plane.id); steady(() => change(legs)); }
    else if (d.fill !== undefined) fill(); else if (d.add !== undefined) addGhost(); else if (d.start !== undefined) start();
    else if (d.follow !== undefined) { fares().fares = airlineFares(world, save, ends, now); if (same) same.checked = true; holdDays(); keepDraft(); draw(); }
    else if (d.undo !== undefined) { close(); picked = null; draft = { aircraft: plane.id, ...fresh() }; keepDraft(); draw(); }
    else if (open && !e.target.closest('.pop, .forecast, .fares')) { close(); draw(); }
  }
  function onChange(e) {
    const t = e.target; if (t.matches('[data-number]')) return; if (starts.changed(t) || (open && box.changed(t, open))) return;
    if (t.matches('[data-fare]')) { keepDraft(); drawMoney(); } else if (t.matches('[data-one]')) { keepDraft(); draw(); }
  }
  const same = $('[data-same]'); if (same) same.checked = Math.abs(fares().fares[0] / usual[0] - fares().fares[1] / usual[1]) * 100 < 1;
  // The other direction keeps the same distance from its own usual fare, because the two can differ overseas.
  const match = (i) => { const v = fares().fares, other = 1 - i; v[other] = Math.round((v[i] / usual[i]) * usual[other]); };
  function onInput(e) { if (e.target.matches('[data-number]')) { const text = e.target.value.trim(); choose(Number(e.target.dataset.number), /^\d+$/.test(text) ? Number(text) : NaN); return; } const i = e.target.dataset.fare; if (i !== undefined) { fares().fares[i] = Number(e.target.value); if (same.checked) match(Number(i)); holdDays(); drawMoney(); } else if (e.target.matches('[data-one]')) { const t = e.target, d = open.day, v = Number(t.value), pop = $('.pop'), back = pop.querySelector('[data-back-fare]'); setDay(d, v); drawMoney(); t.style.setProperty('--v', (v - lowest) / (highest - lowest)); pop.querySelector('.price').textContent = fmt.money(v); pop.querySelector('label small').textContent = dayNote(d); pop.querySelector('.hint').textContent = dayHint(d); if (back) back.textContent = fmt.money(fareOn(fares(), B.iata, d)); } else if (e.target === same && same.checked) { match(0); holdDays(); keepDraft(); draw(); } }
  const onKey = (e) => { if (e.key === 'Escape' && open) { const was = open; close(); draw(); $(`${ctx.isPhone() && was.kind === 'fare' ? '.phone-fare ' : ''}${opener(was)}`)?.focus({ preventScroll: true }); } };
  // Dragging a flight sideways moves it and everything that waits for it. It stops where the week would no longer work.
  let dropped = false, finger = false;
  function onMove(e) {
    if (drag) {
      const by = Math.round((((e.clientX - drag.x) / drag.wide) * allDay) / rules.stepMinutes) * rules.stepMinutes; if (!drag.moved && Math.abs(e.clientX - drag.x) < ui.dragPx) return;
      if (!drag.moved) { drag.moved = true; close(); drawPop(); $('.week').classList.add('is-dragging'); } if (by === drag.by) return; drag.by = by;
      const moved = (m) => settle(plan(), drag.legs.map((x) => (x.n === drag.n ? { ...x, at: Math.max(0, Math.min(allDay - rules.stepMinutes, drag.at + m)), follows: null, shift: 0 } : x)), monday), works = (m) => drag.bad || !weekProblems(world, save, { ...draft, legs: moved(m) }, now).length;
      // If it can't go all the way, it goes as far as it can: each try halves the distance left.
      let good = drag.good, far = by; if (works(far)) good = far; else while (Math.abs(far - good) > rules.stepMinutes) { const half = good + Math.trunc((far - good) / 2 / rules.stepMinutes) * rules.stepMinutes; if (half === good) break; if (works(half)) good = half; else far = half; }
      if (good === drag.good) return; drag.good = good; draft.legs = moved(good); lay(); drawWeek(); return;
    }
    if (e.pointerType === 'touch' || ctx.isPhone()) return;
    const at = spotOf(e); if (at?.row === spot?.row && at?.minutes === spot?.minutes) return; spot = at; if (!open) drawGhost();
  }
  function onDown(e) { dropped = false; finger = e.pointerType === 'touch'; const b = e.target.closest('.week [data-hop]'); if (!b || e.button || e.pointerType === 'touch') return; const leg = legOf(Number(b.dataset.hop)); drag = { n: leg.n, x: e.clientX, at: leg.at, by: 0, good: 0, legs: draft.legs, bad: problems.length > 0, wide: $('.lane').clientWidth, moved: false }; }
  function onUp() { if (!drag) return; const { moved } = drag; drag = null; if (!moved) return; dropped = true; setTimeout(() => { dropped = false; }); $('.week').classList.remove('is-dragging'); keepDraft(); draw(); }
  const onOut = () => { if (spot && !drag) { spot = null; drawGhost(); } };
  if (!none) { root.addEventListener('pointermove', onMove); $('.week').addEventListener('pointerdown', onDown); $('.week').addEventListener('pointerleave', onOut); addEventListener('pointerup', onUp); }
  root.addEventListener('click', onClick); root.addEventListener('change', onChange); root.addEventListener('input', onInput); document.addEventListener('keydown', onKey); addEventListener('resize', draw);
  ctx.relayout = draw; draw();
  const timer = setInterval(() => { drawMap(); if (!none && !open && !drag && !spot) draw(); }, ui.dashboardRefreshMs);
  return () => { clearInterval(timer); cancelAnimationFrame(rolling); map.destroy(); document.removeEventListener('keydown', onKey); removeEventListener('resize', draw); removeEventListener('pointerup', onUp); };
}
