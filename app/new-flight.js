// New Flight on a route's page: the flight numbers, then the aircraft, then its week as a timeline. Pointing at the week shows a flight there and back in outline with what it would earn,
// a click adds it, and dragging moves it. Change opens the same week on a flight that already flies. The week is a draft, kept in the save, until the player starts it.
import { esc, icon, pill, placeName, profitChange } from './dom.js';
import { allDay, axis, beginWeek, busyTimes, emptyFirst, isChanged, layOutWeek, pieces, place, problemText, share, staffLine, tightNote } from './week.js';
import { slotLine } from './ground.js';
import { routeNote } from './sister-note.js';
import { numberWrong } from './numbers.js';
import { craftCard, fixButtons, flightBox, placeBox, startDate, waitingWeek, weekOf } from './planner.js';
import { slotsFor } from '../sim/slots.js';
import { MINUTE, DAY, WEEK, weekday, localAt, minutesOf } from '../sim/clock.js';
import { airportOf, routeId } from '../sim/demand.js';
import { twoNumbers, settle, refMonday, hoursByDay } from '../sim/timetable.js';
import { tripAt, roomFor, fillAround } from '../sim/placing.js';
import { newNumberProblem, numbersFor } from '../sim/network.js';
import { planFor, startOf, homeZone } from '../sim/live.js';
import { wayForward } from '../sim/rights.js';
import { faresFor, savedWeek } from '../sim/new-flight.js';
import { routeChecks, canReach, isFull, weekProblems, forecast } from '../sim/routes.js';
import { yourZone } from './your-time.js';

// editing is a line from flightsOnRoute, or null for a new flight. changed is told after every change, with the aircraft and its planned week if they differ from what flies now.
export function newFlight(root, box, ctx, { ends, usual, editing = null, changed: tell, closed }) {
  const { world, save, fmt, fig, home } = ctx, { ui } = world.settings, rules = world.flying, key = routeId(...ends), [A, B] = ends.map((x) => airportOf(world, x)), city = (iata) => placeName(airportOf(world, iata)), code = save.airline.iata, zone = homeZone(world, save), { fleet } = save;
  const fullDay = (d) => fmt.weekday((refMonday(ctx.now()) + WEEK.indexOf(d)) * DAY, 'UTC'), clock = (m) => fmt.time(m * MINUTE, 'UTC'), money = (v) => fmt.money(Math.round(v / 1000) * 1000);
  const flies = (legs) => legs.some((x) => routeId(x.from, x.to) === key), draftOf = (a) => save.drafts.find((d) => d.aircraft === a.id), runs = (a) => save.timetables.find((t) => t.aircraft === a.id);

  // The aircraft: the one whose flight is being changed, or one with a plan for this route, then one already on it, then one with nothing to do that can fly it.
  let plane = editing ? fleet.find((a) => a.id === editing.aircraft) : fleet.find((a) => draftOf(a) && flies(draftOf(a).legs)) ?? fleet.find((a) => runs(a) && flies(runs(a).legs)) ?? fleet.find((a) => !runs(a) && !draftOf(a) && !cannot(a)) ?? fleet.find((a) => !cannot(a)) ?? fleet[0];
  let open = null, today = editing?.out.days[0] ?? weekday(localAt(ctx.now(), zone).day), draft = null;
  // The route's fares are set on its page, so they are always read again and never taken from an old plan.
  const take = () => { const kept = draftOf(plane); draft = { aircraft: plane.id, legs: (kept ?? weekOf(save, plane.id))?.legs.map((x) => ({ ...x })) ?? [], fares: { ...kept?.fares, [key]: faresFor(save, key, usual) } }; };
  take();
  const plan = () => planFor(world, plane, save), monday = () => refMonday(ctx.now()), changed = () => isChanged(save, draft, { [key]: usual }), known = () => save.routes.some((r) => r.id === key);
  const othersFly = () => save.timetables.filter((t) => t.aircraft !== plane.id).flatMap((t) => t.legs).filter((x) => routeId(x.from, x.to) === key).reduce((sum, x) => sum + x.days.length, 0);
  function keepDraft() { const { [key]: here, ...rest } = draft.fares; save.drafts = [...save.drafts.filter((d) => d.aircraft !== plane.id), ...(changed() ? [{ aircraft: plane.id, legs: draft.legs, fares: known() ? rest : draft.fares }] : [])]; ctx.keep(); }

  // The flight numbers are chosen before the time, out and back each on its own: the next free ones, unless the player picks others. asked is what they want, and after is where the next free ones are looked for.
  // rest is the spare minutes after each landing of the flights added next. The planner leaves it out where they would only fit without it.
  let rest = rules.fill.extraMinutes, asked = [null, null], after = [], confirmed = Boolean(editing) || changed(); const numbers = () => numbersFor(world, save, draft, key), usedNumbers = () => numbers().taken;
  function numbersNow() { const taken = usedNumbers(); for (const n of asked) if (n !== null) taken.add(n); const free = twoNumbers(world, taken, after); return asked.map((n, i) => n ?? free[i]); }
  const wrongNumber = () => { const all = numbers(), [out, back] = asked; return asked.map((n) => (n === null ? null : newNumberProblem(world, save, draft, all, n))).find(Boolean) ?? (out !== null && out === back ? { why: 'same' } : null); };

  box.innerHTML = `<section class="card new-flight"><header class="card-head week-head"><div><h2>${editing ? `Change ${esc(code)} ${editing.out.n} and ${editing.back.n}` : 'New Flight'}</h2><ul class="key"></ul></div><div class="week-tools"><button class="button" type="button" data-clear hidden>${icon('trash')}Clear the Week</button><button type="button" class="shut" data-nf-close aria-label="Close">${icon('x')}</button></div></header>
    ${editing ? '' : `<div class="week-numbers" role="group" aria-label="Flight Numbers">${[0, 1].map((i) => `<div class="field"><label for="number${i}">${esc(placeName(i ? B : A))} to ${esc(placeName(i ? A : B))}</label><span><b>${esc(code)}</b><input id="number${i}" data-number="${i}" inputmode="numeric" autocomplete="off" maxlength="${String(rules.numbers.highest).length}" aria-describedby="number-says"></span></div>`).join('')}<div class="rest"><span class="label" id="extra-name">Extra Time After Landing</span><div class="stepper" role="group" aria-labelledby="extra-name"><button type="button" data-rest="${-rules.stepMinutes}" aria-label="${rules.stepMinutes} minutes less">${icon('minus')}</button><b data-rest-now aria-live="polite"></b><button type="button" data-rest="${rules.stepMinutes}" aria-label="${rules.stepMinutes} minutes more">${icon('add')}</button></div></div><button type="button" class="button is-main" data-confirm>Confirm Numbers</button><div class="again"></div><p id="number-says" role="status"></p></div>`}
    <div data-plan hidden>${editing ? '' : '<div class="crafts" role="group" aria-label="Aircraft"></div>'}<div data-empty></div><div class="segment day-tabs" role="group" aria-label="Day">${WEEK.map((d) => `<button type="button" data-tab="${d}">${d[0]}<span class="only-read">${fullDay(d).slice(1)}</span></button>`).join('')}</div><ul class="hop-list"></ul><div class="next-trip"></div><div class="week"></div><div data-clash></div></div></section>
    <section class="card forecast" aria-label="Forecast" hidden><div class="likely"></div><div class="filled"></div><div class="begin"></div></section><section class="pop" role="dialog" aria-label="Details" hidden></section>`;
  const $ = (s) => box.querySelector(s), all = (s) => box.querySelectorAll(s);

  // The flights of a normal week in the order they are flown, each with where it sits on the airline's own clock.
  let week = [], problems = [];
  const lasts = (m) => fmt.lasts(m * MINUTE), legOf = (n) => draft.legs.find((x) => x.n === n);
  const layOut = (legs) => layOutWeek(plan(), legs, ctx.now(), zone).map((f) => ({ ...f, own: routeId(f.from, f.to) === key, back: f.from === B.iata }));
  const lay = () => { week = draft.legs.length ? layOut(draft.legs) : []; };
  const isOpen = (kind, f) => open?.kind === kind && open.n === f.n, upNow = () => new Map(save.flights.filter((f) => f.aircraft === plane.id && f.left && !f.landed).map((f) => [f.number, weekday(f.day ?? localAt(f.leavesAt, zone).day)]));

  function drawWeek() {
    const now = ctx.now(), air = upNow(), flying = (f) => air.get(f.n) === weekday(f.day), wrong = (f) => problems.some((p) => p.f?.n === f.n && p.day === weekday(f.day) && !(p.has > 0)), grid = $('.week'), wide = laneWide(grid), shift = localAt(now, zone), others = week.some((f) => !f.own), abroad = week.some((f) => [[f.leavesAt, f.zones[0]], [f.landsAt, f.zones[1]]].some(([ms, at]) => localAt(ms, at).minutes !== localAt(ms, zone).minutes));
    const least = (wide * share(Math.min(...week.map((f) => (f.landsAt - f.leavesAt) / MINUTE), plan().trip(...ends).minutes))) / 100; for (const [name, px] of [['is-tight', ui.tightHopPx], ['is-tiny', ui.tinyHopPx], ['is-bare', ui.bareHopPx]]) grid.classList.toggle(name, least < px);
    const looks = (f) => `${!f.own ? 'is-other' : f.back ? 'is-back' : ''} ${flying(f) ? 'is-flying-now' : ''} ${wrong(f) ? 'is-wrong' : ''}`;
    $('.key').innerHTML = `<li style="--c:var(--fly-out)">Departing Flight</li><li style="--c:var(--fly-back)">Arriving Flight</li>${others ? '<li style="--c:var(--wait)">Other Routes</li>' : ''}<li class="is-turn">Turnaround, in Minutes</li>${air.size ? '<li style="--c:var(--live)">Flying Now</li>' : ''}${abroad ? `<li class="is-note">Grid in ${esc(placeName(home))} Time, Blocks in Local Time</li>` : ''}`;
    const rows = WEEK.map(() => []);
    for (const f of week) {
      const minutes = (f.landsAt - f.leavesAt) / MINUTE, leaves = fmt.time(f.leavesAt, f.zones[0]), day = weekday(f.day);
      pieces(f.row, f.start, minutes).forEach((p, i, parts) => rows[p.row].push(`<button type="button" class="hop ${looks(f)} ${isOpen('flight', f) ? 'is-picked' : ''} ${landing.has(f.n) ? 'is-landing' : ''}" data-hop="${f.n}" data-on="${day}" style="${place(p)};--n:${f.row}" aria-label="${esc(code)} ${f.n}, ${fullDay(day)}, leaves ${esc(city(f.from))} ${leaves}"><span>${parts.length > 1 && (wide * share(p.minutes)) / 100 < ui.tightHopPx ? '' : i ? `<b>${fmt.time(f.landsAt, f.zones[1])}</b><span><em>lands </em>${f.to}</span>` : `<b>${leaves}</b><span><em>to </em>${f.to}</span>`}</span></button>`));
      pieces(f.row + Math.floor((f.start + minutes) / allDay), (f.start + minutes) % allDay, f.long).forEach((p) => rows[p.row].push(`<button type="button" class="turn ${f.work.short ? 'is-wrong' : ''} ${isOpen('turn', f) ? 'is-picked' : ''} ${landing.has(f.n) ? 'is-landing' : ''}" data-turn="${f.n}" data-on="${day}" style="${place(p)};--n:${f.row}" aria-label="Turnaround in ${esc(city(f.to))}, ${fullDay(day)}, ${f.long} minutes"><b>${fmt.whole(f.long)}</b></button>`));
    }
    const busy = busyTimes(world);
    grid.innerHTML = `<div class="hours"><span></span>${axis(ctx)}</div>`
      + WEEK.map((d, i) => `<div class="day"><b>${d}</b><div class="lane">${busy.map((p) => `<i style="${place(p)}"></i>`).join('')}${runs(plane) && weekday(shift.day) === d ? `<u style="left:${share(shift.minutes)}%"></u>` : ''}${rows[i].join('')}<div class="ghosts"></div></div></div>`).join('') + '<p class="ghost-tag" hidden></p>';
    all('.axis em').forEach((em) => em.classList.toggle('is-short', em.scrollWidth > em.clientWidth));
    all('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === today)));
    $('.hop-list').innerHTML = week.filter((f) => WEEK[f.row] === today).map((f) => { const day = weekday(f.day); return `<li><button type="button" class="${looks(f)}" data-hop="${f.n}" data-on="${day}" aria-pressed="${isOpen('flight', f)}"><i></i><span><b>${fmt.time(f.leavesAt, f.zones[0])} to ${fmt.time(f.landsAt, f.zones[1])}</b><small>${esc(city(f.from))} to ${esc(city(f.to))}</small></span><span class="dim">${flying(f) ? 'Flying Now' : `${esc(code)} ${f.n}`}</span></button>${f.long ? `<button type="button" class="ground-row ${f.work.short ? 'is-wrong' : ''}" data-turn="${f.n}" data-on="${day}" aria-pressed="${isOpen('turn', f)}"><i></i><span>${fmt.whole(f.long)} min Turnaround</span>${icon('chevron-right')}</button>` : ''}</li>`; }).join('') || (draft.legs.length ? '<li class="empty">No Flights This Day</li>' : '');
    $('[data-empty]').innerHTML = draft.legs.length ? '' : emptyWeek(); $('[data-clear]').hidden = Boolean(editing) || !confirmed || !draft.legs.length;
  }
  function emptyWeek() {
    const no = cannot(plane), back = wiped.has(plane.id) ? `<button type="button" class="button" data-back>${icon('undo-2')}Put It Back</button>` : '';
    if (editing) return `<div class="week-empty"><p><b>No Flights Left</b>${esc(plane.registration)} has nothing to fly this week.</p></div>`;
    if (no) return `<div class="week-empty"><p><b>${esc(no)}</b>${esc(plane.registration)} can't fly this route${fleet.length > 1 ? '. Choose another aircraft above' : ''}.</p>${back}</div>`;
    return `<div class="week-empty"><p><b>${back ? 'Week Cleared' : 'No Flights Yet'}</b>${ctx.isPhone() ? 'Add a flight there and back below' : 'Point at the week to see what a flight there and back would earn, and click to add it'}. Or start from a full week and change it.${othersFly() ? ` Your other aircraft already fly here ${fmt.count(othersFly(), 'time', 'times')} a week, and new flights share their passengers.` : ''}</p><div class="actions">${back}<button type="button" class="button" data-fill ${wrongNumber() ? 'disabled' : ''}>${icon('zap')}Fill the Week</button></div></div>`;
  }
  // How wide a day is drawn. Before the first drawing an empty one is measured.
  function laneWide(grid) { if (!$('.lane')) grid.innerHTML = '<div class="day"><b></b><div class="lane"></div></div>'; return $('.lane').clientWidth; }

  // The flights each aircraft had before its week was cleared, to put back.
  const wiped = new Map();

  // The aircraft to choose from: the ones on this route, then free ones, then ones with a week that hasn't started, then busy ones, then any that can't fly it.
  const legsOf = (a) => (a.id === plane.id ? draft.legs : (draftOf(a) ?? runs(a))?.legs ?? []);
  function cannot(a) {
    const { craft } = planFor(world, a, save), c = routeChecks(world, save, craft, ...ends);
    return !c.rights.ok ? 'Not Allowed to Fly Here' : isFull(world, save, craft, a.id, c.limit) ? 'Route Full' : !c.range.ok ? `${fmt.km(c.range.over)} Too Far` : !c.runway.ok ? (c.runway.ok === null ? 'Runway Not Recorded' : 'Runway Too Short') : !runs(a) && !canReach(world, save, a, ends) ? `Stuck in ${city(a.at)}` : '';
  }
  const group = (a) => (cannot(a) ? 'out' : !legsOf(a).length ? 'free' : flies(legsOf(a)) ? 'here' : savedWeek(save, a.id) ? 'saved' : 'busy'), order = editing ? [] : ['here', 'free', 'saved', 'busy', 'out'].flatMap((kind) => fleet.filter((a) => group(a) === kind).map((a) => a.id)); let everyCraft = false;
  // Green can fly this route any time, orange only at some times, and red can't. One whose whole week is on this route is simply full.
  const rooms = new Map();
  function standing(a) {
    const now = ctx.now(), no = cannot(a), legs = legsOf(a); if (no) return ['is-out', no]; if (!legs.length) return a.readyAt > now ? ['is-some', `Free From ${fmt.day(a.readyAt, yourZone())}`] : ['is-free', `Available<span> in ${esc(city(a.at))}</span>`];
    const k = `${a.id} ${rest} ${JSON.stringify(legs)}`; if (!rooms.has(k)) rooms.set(k, roomFor(world, save, { aircraft: a.id, legs }, ends, usedNumbers(), now, rest)); const room = rooms.get(k);
    if (!room) return flies(legs) ? ['', 'Full on This Route'] : savedWeek(save, a.id) ? ['is-some', 'Week Not Started'] : ['is-out', 'No Room for This Route'];
    return ['is-some', room.by === 'night' ? 'Only Free at Night' : room.days.length < WEEK.length ? `Free ${fmt.count(room.days.length, 'Day', 'Days')} a Week` : `Free From ${clock(room.minutes)}`];
  }
  function drawCrafts() {
    if (editing) return; const most = ui.craftsShown, shown = everyCraft || fleet.length <= most ? order : [...new Set([...order.slice(0, most - 1), plane.id, ...order])].slice(0, most);
    $('.crafts').innerHTML = shown.map((id) => save.fleet.find((x) => x.id === id)).filter(Boolean).map((a) => {
      const [look, state] = standing(a); return craftCard(ctx, a, { look, state, hours: hoursByDay(planFor(world, a, save), legsOf(a)), pressed: a.id === plane.id, hook: 'data-craft' });
    }).join('') + (fleet.length > most ? `<button type="button" class="button craft-more" data-crafts>${everyCraft ? 'Show Fewer' : `Show All ${fmt.whole(fleet.length)} Aircraft`}</button>` : '');
  }

  // A flight there and back, shown in outline before it is added. With the pointer on the week it follows the pointer; otherwise it waits in the next gap.
  let spot = null, ghost = null, landing = new Set(), drag = null, resting = null; const tried = new Map(), were = new Map();
  const within = (m) => Math.max(0, Math.min(rules.mostExtraMinutes, m));
  function drawNumbers() {
    if (editing) return; const bad = wrongNumber(), now = numbersNow(), list = numbers(), says = $('#number-says');
    for (const input of all('[data-number]')) { const n = now[input.dataset.number]; if (input !== document.activeElement || asked[input.dataset.number] === null) input.value = Number.isNaN(n) ? '' : n; input.setAttribute('aria-invalid', String(Boolean(bad?.why === 'same' || (asked[input.dataset.number] !== null && newNumberProblem(world, save, draft, list, n))))); }
    $('.again').innerHTML = list.again.filter((x) => !now.includes(x.n)).map((x) => `<button type="button" class="button" data-again="${x.n}" data-way="${x.from === A.iata ? 0 : 1}">Use ${esc(code)} ${x.n} Again ${x.from === A.iata ? 'Out' : 'Back'}</button>`).join('');
    $('[data-rest-now]').textContent = `${fmt.whole(rest)} min`; for (const b of all('[data-rest]')) b.disabled = rest + Number(b.dataset.rest) !== within(rest + Number(b.dataset.rest));
    says.classList.toggle('bad', Boolean(bad)); says.textContent = bad ? numberWrong(ctx, bad) : !confirmed || cannot(plane) ? '' : `${code} ${now[0]} goes to ${city(B.iata)} and ${code} ${now[1]} comes back. Now choose a time below.`;
    $('[data-confirm]').hidden = confirmed; $('[data-confirm]').disabled = Boolean(bad); const fill = $('[data-fill]'); if (fill) fill.disabled = Boolean(bad);
  }
  // What the numbers change: the outline of the next flight, and what waits under a phone's day. The other number stays as it is.
  function choose(way, n) { asked = numbersNow(); asked[way] = n; tried.clear(); drawNumbers(); if (confirmed) { drawGhost(); drawNext(); } }
  function tryAt(at) { if (wrongNumber()) return { why: 'number' }; const k = `${at.row}:${at.minutes}:${at.lead}`; if (!tried.has(k)) tried.set(k, tripAt(world, save, draft, ends, key, usedNumbers(), at, ctx.now(), numbersNow(), rest, were)); return tried.get(k); }
  // The first gap of a day, straight after its last flight, if both ways still fit before the night.
  function waiting(row) {
    const last = week.filter((f) => f.row === row).at(-1), minutes = last ? last.start + (last.landsAt - last.leavesAt) / MINUTE + last.long : minutesOf(rules.fill.from); if (minutes >= allDay) return null;
    const { trip } = tryAt({ row, minutes }) ?? {}; if (!trip || (trip.adds <= 0 && draft.legs.length)) return null;
    const back = layOut(trip.legs).find((f) => f.n === trip.second && f.row === row); return back && back.start + (back.landsAt - back.leavesAt) / MINUTE <= minutesOf(rules.fill.until) ? { row, minutes } : null;
  }
  // What adding a trip does to the week, said as more or less profit, with the week's figure without it and with it, so it can't be read as what the new flights make.
  const weekWith = (trip) => profitChange(fmt, Math.round(trip.adds / 1000) * 1000, trip.was, 1000, 'with it');
  const effect = (trip) => (Math.round(trip.adds / 1000) ? `${weekWith(trip).figure} ${trip.adds > 0 ? 'More' : 'Less'} Profit a Week If Added` : 'About the Same Profit If Added');
  const daysOf = ({ days }) => (2 * days.length > WEEK.length ? `Not ${WEEK.filter((d) => !days.includes(d)).map(fullDay).join(', ').replace(/, (?=[^,]*$)/, ' or ')}` : days.map(fullDay).join(', '));
  const figures = (trip) => `${trip.days.length === WEEK.length ? 'All 7 days' : daysOf(trip)}. ${new Set(trip.legs.map((x) => routeId(x.from, x.to))).size > 1 ? 'Its routes make' : 'Route makes'} about ${weekWith(trip).both}`;
  // What to know before adding it.
  const HELPS = { sooner: '. Leaving sooner would help', less: '. Less Extra Time on the ground would help' }, missing = (trip) => (trip.tight ? `Tight: one long delay could make flights late for days${HELPS[trip.helps] ?? ''}` : '');
  function reason({ why, problem: p, where }) {
    const say = { number: () => 'Choose a Free Flight Number First', away: () => `The Aircraft Is in ${city(where)} Then`, room: () => 'No Room for Both Ways Here', closed: () => `${city(p.where)} Is Closed ${p.hours.from} to ${p.hours.until}`, limit: () => 'No More Flights Allowed on This Route', range: () => 'Too Far for This Aircraft', runway: () => 'Runway Too Short for This Aircraft', rights: () => 'Not Allowed to Fly Here', start: () => `Can't Get Here From ${city(plane.at)}`, money: () => 'Nothing New Can Start While You Owe Money', other: () => p.title, soon: () => 'No Room for Both Ways Here', stuck: () => 'No Room for Both Ways Here' };
    return say[why]();
  }
  function drawGhost() {
    const grid = $('.week'), lanes = all('.ghosts'), tag = $('.ghost-tag'); if (!lanes.length) return;
    lanes.forEach((x) => { x.innerHTML = ''; }); tag.hidden = true; ghost = null; grid.classList.remove('is-ready');
    const free = !editing && !ctx.isPhone() && !open && !drag && !problems.length, at = !free ? null : spot ?? (runs(plane) && !changed() ? null : waiting(0)), found = at && tryAt(at); if (!found) return;
    const wide = lanes[0].clientWidth, put = (left, bad, lines) => { tag.className = `ghost-tag ${bad ? 'is-bad' : ''}`; tag.innerHTML = lines; tag.hidden = false; const lane = lanes[at.row].parentElement, half = tag.offsetWidth / 2; tag.style.left = `${lane.offsetLeft + Math.max(half, Math.min(wide - half, left))}px`; tag.style.top = `${lane.parentElement.offsetTop + ui.ghostTagPx}px`; };
    if (!found.trip) { put((wide * share(at.minutes)) / 100, true, `<b>${esc(reason(found))}</b>`); return; }
    const { trip } = found, pair = layOut(trip.legs).filter((f) => f.n === trip.first || f.n === trip.second), here = pair.find((f) => f.n === trip.first && f.row === at.row) ?? pair[0], html = WEEK.map(() => []);
    for (const f of pair) {
      const minutes = (f.landsAt - f.leavesAt) / MINUTE, close = f === here || (f.n === trip.second && f.leavesAt > here.leavesAt && f.leavesAt - here.leavesAt < DAY);
      pieces(f.row, f.start, minutes).forEach((p, i, parts) => html[p.row].push(`<span class="hop is-ghost ${f.back ? 'is-back' : ''} ${close ? 'is-here' : ''}" style="${place(p)}"><span>${i || (parts.length > 1 && (wide * share(p.minutes)) / 100 < ui.tightHopPx) ? '' : `<b>${fmt.time(f.leavesAt, f.zones[0])}</b><span><em>to </em>${f.to}</span>`}</span></span>`));
      if (f.n === trip.first) pieces(f.row + Math.floor((f.start + minutes) / allDay), (f.start + minutes) % allDay, f.long).forEach((p) => html[p.row].push(`<span class="turn is-ghost ${close ? 'is-here' : ''}" style="${place(p)}"></span>`));
    }
    lanes.forEach((x, i) => { x.innerHTML = html[i].join(''); }); grid.classList.toggle('is-ready', Boolean(spot));
    const out = (here.landsAt - here.leavesAt) / MINUTE; ghost = { trip, row: here.row, from: here.start, until: here.start + 2 * out + here.long }; put((wide * share(here.start + out + here.long / 2)) / 100, trip.adds < 0, `<b>${effect(trip)}</b><span>${figures(trip)}</span>${missing(trip) && `<span>${missing(trip)}</span>`}`);
    if (!spot) lanes[here.row].insertAdjacentHTML('beforeend', `<button type="button" class="ghost-add" data-add style="left:${share(here.start)}%;width:${share(2 * out + here.long)}%" aria-label="Add ${fmt.time(here.leavesAt, here.zones[0])} to ${esc(city(here.to))} and the flight back. ${effect(trip)}. ${figures(trip)}${missing(trip) && `. ${missing(trip)}`}"></button>`);
  }
  // On a phone the next flight there and back waits under the day's list.
  function drawNext() {
    const row = WEEK.indexOf(today), next = $('.next-trip'); next.innerHTML = ''; if (editing || !ctx.isPhone()) return;
    const at = problems.length ? null : waiting(row), trip = at && tryAt(at).trip; if (!trip) { if ((draft.legs.length || wrongNumber()) && !problems.length) next.innerHTML = `<p class="dim">${wrongNumber() ? 'Choose a Free Flight Number First' : 'No Room for Another Flight There and Back'}</p>`; return; }
    ghost = { trip }; const [out, back] = [trip.first, trip.second].map((n) => layOut(trip.legs).find((f) => f.n === n && f.row === row));
    if (out && back) next.innerHTML = `<button type="button" data-add><i></i><span><b>${fmt.time(out.leavesAt, out.zones[0])} to ${esc(city(out.to))}, Back at ${fmt.time(back.landsAt, back.zones[1])}</b><small><b>${effect(trip)}</b> ${figures(trip)}${missing(trip) && `. ${missing(trip)}`}</small></span>${icon('add')}</button>`;
  }
  function addGhost() {
    if (!ghost) return; const { trip } = ghost; after = numbersNow(); asked = [null, null]; landing = new Set([trip.first, trip.second]); spot = null; draft.legs = trip.legs; wiped.delete(plane.id); keepDraft(); steady(draw); landing = new Set();
  }
  // Which day and time the pointer is at. The flight out goes with its middle there if it fits.
  function spotOf(e) {
    const lane = e.target.closest?.('.lane'); if (editing || !lane || !box.contains(lane) || e.target.closest('[data-hop], [data-turn]')) return null;
    const r = lane.getBoundingClientRect(), step = rules.placeMinutes, minutes = Math.round((((e.clientX - r.left) / r.width) * allDay) / step) * step;
    return { row: [...all('.lane')].indexOf(lane), minutes: Math.max(0, Math.min(allDay - step, minutes)), lead: Math.round(plan().trip(...ends).minutes / 2 / step) * step };
  }

  // Where else to fly from when an agreement is full.
  const elsewhere = () => { const a = wayForward(world, home.country, A, B); return a ? ` There is no limit from ${esc(placeName(a))}.` : ''; };

  // The likely profit counts up or down to its new value after a change.
  let shown = null, rolling = 0;
  function roll(to) {
    const from = shown, show = ([low, high]) => { $('.likely').innerHTML = `<small>This Route's Likely Profit in a Normal Week</small><div class="range ${high < 0 ? 'is-loss' : ''}">${fig(money(low))}<span>to</span>${fig(money(high))}</div>`; };
    cancelAnimationFrame(rolling); shown = to; if (!to) { $('.likely').innerHTML = '<p class="dim">Add a flight to see a forecast.</p>'; return; }
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches || from.join() === to.join()) { show(to); return; }
    const begin = performance.now(), step = (t) => { const x = Math.min(1, Math.max(0, (t - begin) / ui.rollMs)), eased = 1 - (1 - x) ** 2; show(to.map((v, i) => from[i] + (v - from[i]) * eased)); if (x < 1) rolling = requestAnimationFrame(step); }; step(begin);
  }
  function drawBar() {
    const now = ctx.now(), f = forecast(world, save, draft, key, now), flying = f.flights > 0, filled = $('.filled'); roll(flying ? [f.low, f.high] : null);
    filled.hidden = !f.seats; filled.innerHTML = !f.seats ? '' : `<p><span>Seats Filled <b>${fmt.percent(f.load)}</b></span><span>${f.even === null || f.even > 1 ? 'No Break Even at This Fare' : `Break Even at ${fmt.percent(f.even)}`}</span></p><div class="gauge-line"><span class="meter ${f.load > (f.even ?? 1) ? '' : 'is-bad'}"><i style="--v:${f.load}"></i></span><u style="left:${Math.min(1, f.even ?? 1) * 100}%"></u></div>`;
    const running = runs(plane), dirty = changed(), empty = !draft.legs.some((x) => x.days.length), ready = !problems.length && dirty && (!empty || running), next = running && save.flights.filter((x) => x.aircraft === plane.id && !x.left).sort((a, b) => a.leavesAt - b.leavesAt)[0], date = (ms, at) => `${fmt.weekday(ms, at)} at ${fmt.time(ms, at)}`;
    const begins = ready && !empty ? startOf(world, save, plane, draft.legs, now, starts.from) : null;
    const hint = problems.length ? 'Fix the problem in your week of flights first.' : savedWeek(save, plane.id) && !flies(draft.legs) ? `${plane.registration} has a saved week on other routes that hasn’t started. Clear the week to free it up.` : begins ? `First ${running ? 'changed ' : ''}flight ${date(begins.at, begins.first.zones[0])}.${begins.empty ? emptyFirst(ctx, begins.empty) : running ? " Today's flights stay as they are." : slotsFor(world, save, draft, now).cost || staffLine(ctx, draft) ? '' : ' Nothing to pay today.'}` : empty && !running ? (cannot(plane) ? '' : 'Your week needs at least one flight each way.') : empty ? "It stops after today's flights." : running && !dirty && !flies(draft.legs) ? `${plane.registration} flies other routes. Add a flight here, or choose another aircraft.` : next ? `Next flight ${date(next.leavesAt, airportOf(world, next.from).zone)}.` : '';
    const more = `${ready && !empty ? ` ${slotLine(ctx, draft)} ${staffLine(ctx, draft)}` : ''}${dirty && f.share ? routeNote(ctx, draft, key, f) : ''}`.trimEnd();
    $('.begin').innerHTML = `<div class="actions">${running && dirty ? '<button type="button" class="button" data-undo>Undo</button>' : ''}${running && !dirty ? (flies(draft.legs) ? pill('Flying', 'is-good', 'check') : '') : `<button type="button" class="button is-main" data-start ${ready ? '' : 'disabled'}>${!running ? 'Start Flying' : empty ? 'Stop Flying' : 'Save Changes'}</button>`}</div><p class="hint ${more ? 'is-long' : ''}">${esc(hint)}${more}</p>${flying ? `<p class="answer"><small>Likely Profit a Week</small><b class="${f.high < 0 ? 'bad' : ''}">${money(f.low)} to ${money(f.high)}</b></p>` : ''}`;
    starts.askIn($('.begin'));
  }

  const opener = ({ kind, n, day }) => `[data-${kind === 'turn' ? 'turn' : 'hop'}="${n}"][data-on="${day}"]`;
  function drawPop() {
    const e = $('.pop'), html = open && details.html(open); e.hidden = !html; if (!html) { open = null; return; }
    e.classList.toggle('is-ground', open.kind === 'turn'); e.innerHTML = html; e.style.cssText = ''; const block = !ctx.isPhone() && $(`.week ${opener(open)}`); if (block) placeBox(root, e, block, Math.min(innerHeight, $('.forecast').getBoundingClientRect().top) - ui.popRoomPx, ui);
  }

  function draw() {
    // The game replaces these as time passes, so look the aircraft up again.
    plane = save.fleet.find((a) => a.id === plane.id) ?? plane; $('[data-plan]').hidden = $('.forecast').hidden = !confirmed; tried.clear(); were.clear();
    if (!confirmed) { drawNumbers(); tell(null); return; }
    const active = document.activeElement, inPop = Boolean(active?.closest?.('.pop')), keepFocus = active && box.contains(active) ? [...active.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${a.value}"]`).join('') : '';
    lay(); drawCrafts(); problems = draft.legs.length ? weekProblems(world, save, draft, ctx.now()) : []; clearTimeout(resting); resting = null;
    drawWeek(); $('[data-clash]').innerHTML = problems.length ? `<p class="problem-box clash">${icon('circle-alert')}<span>${problemText(ctx, plane, problems, elsewhere)}</span></p>${fixes.html(problems)}` : `${tightNote(ctx, plane, draft.legs)}${draft.legs.some((x) => x.days.length) || runs(plane) ? (changed() ? starts.html() : waits.html()) : ''}`;
    drawBar(); drawPop(); drawNumbers(); drawGhost(); drawNext(); tell(changed() ? { aircraft: plane.id, legs: draft.legs } : null);
    if (keepFocus) { const again = (inPop ? $('.pop') : box).querySelector(keepFocus); if (again && again !== document.activeElement) again.focus({ preventScroll: true }); }
  }
  // Keeps the week where it is on the screen when the box above it goes away.
  function steady(work) { const mark = [$('.week'), $('.hop-list')].find((x) => x.offsetParent), top = () => mark.getBoundingClientRect().top, before = top(); work(); scrollBy({ top: top() - before, behavior: 'instant' }); }
  const put = (legs) => { draft.legs = legs; if (legs.length) wiped.delete(plane.id); keepDraft(); draw(); }, change = (legs) => put(settle(plan(), legs, monday()));
  // Spare time in the air, for a flight that is often late.
  const spare = (f) => `<div><span class="label">Extra Flight Time</span><div class="stepper"><button type="button" data-pad="${-rules.stepMinutes}" aria-label="${rules.stepMinutes} minutes less">${icon('minus')}</button><b>${fmt.whole(f.leg.pad ?? 0)} min</b><button type="button" data-pad="${rules.stepMinutes}" aria-label="${rules.stepMinutes} minutes more">${icon('add')}</button></div></div>`;
  function padBy(by) { change(draft.legs.map((x) => { if (x.n !== open.n) return x; const { pad = 0, ...rest } = x, next = Math.max(0, Math.min(rules.mostPadMinutes, pad + by)); return next ? { ...rest, pad: next } : rest; })); }
  const details = flightBox(ctx, { at: () => ({ plane, plan: plan(), draft, week }), put, redraw: () => draw(), extra: spare }), fixes = fixButtons(ctx, { draft: () => draft, put }), starts = startDate(ctx, { draft: () => draft, redraw: () => draw() }), waits = waitingWeek(ctx, { plane: () => plane, redraw: () => { take(); starts.reset(); ctx.redraw(); } }); starts.reset();
  function start() { if (starts.holds()) { $('.begin [data-back-out]').focus({ preventScroll: true }); return; } if (beginWeek(ctx, plane, draft, starts.from)) ctx.redraw(); else draw(); }
  const shut = () => { open = null; };
  function fill() {
    const { legs, short } = fillAround(world, save, plane.id, ends, usedNumbers(), ctx.now(), numbersNow(), rest); asked = [null, null]; steady(() => change(legs));
    if (short.length) ctx.notice(`Some flights were left out, because no slot was free at ${short.map((x) => airportOf(world, x).city).join(' or ')}.`);
  }
  function onClick(e) {
    if (dropped) { dropped = false; return; }
    const b = e.target.closest('button'), d = b?.dataset ?? {}, at = b || open || ctx.isPhone() ? null : spotOf(e);
    // A click adds what is shown there. A finger can't point first, so a tap elsewhere moves the outline and a tap on it adds it.
    if (at) { if (!finger && resting) settleGhost(); if (finger ? ghost?.row === at.row && at.minutes >= ghost.from && at.minutes < ghost.until : spot) addGhost(); else { spot = at; drawGhost(); } }
    else if (d.nfClose !== undefined) { if (changed()) ctx.notice(`Your plan for ${plane.registration} is kept. Nothing changes until you start it.`); closed(); }
    else if (d.confirm !== undefined) { asked = numbersNow(); confirmed = true; draw(); $('[data-craft][aria-pressed="true"]')?.focus({ preventScroll: true }); }
    else if (d.rest) { rest = within(rest + Number(d.rest)); tried.clear(); drawNumbers(); if (confirmed) { drawCrafts(); drawGhost(); drawNext(); } }
    else if (d.again) choose(Number(d.way), Number(d.again)); else if (d.craft) { plane = save.fleet.find((a) => String(a.id) === d.craft); shut(); spot = null; shown = null; take(); starts.reset(); draw(); } else if (d.crafts !== undefined) { everyCraft = !everyCraft; drawCrafts(); }
    else if (d.hop) { open = { kind: 'flight', n: Number(d.hop), day: d.on }; draw(); } else if (d.turn) { open = { kind: 'turn', n: Number(d.turn), day: d.on }; draw(); }
    else if (d.shut !== undefined) { shut(); draw(); } else if (d.pad && open) padBy(Number(d.pad)); else if (fixes.press(d) || starts.press(d) || waits.press(d) || (open && details.press(d, open, shut))) return;
    else if (d.tab) { today = d.tab; shut(); draw(); } else if (d.clear !== undefined) { shut(); wiped.set(plane.id, draft.legs); steady(() => change([])); } else if (d.back !== undefined) { const legs = wiped.get(plane.id); steady(() => change(legs)); }
    else if (d.fill !== undefined) fill(); else if (d.add !== undefined) addGhost(); else if (d.start !== undefined) start();
    else if (d.undo !== undefined) { shut(); save.drafts = save.drafts.filter((x) => x.aircraft !== plane.id); ctx.keep(); take(); draw(); }
    else if (open && !e.target.closest('.pop, .forecast')) { shut(); draw(); }
  }
  const onChange = (e) => { if (!e.target.matches('[data-number]') && !starts.changed(e.target) && open) details.changed(e.target, open); };
  const onInput = (e) => { if (!e.target.matches('[data-number]')) return; const text = e.target.value.trim(); choose(Number(e.target.dataset.number), /^\d+$/.test(text) ? Number(text) : NaN); };
  const onKey = (e) => { if (e.key !== 'Escape' || !open) return; const was = open; shut(); draw(); $(opener(was))?.focus({ preventScroll: true }); };
  // Dragging a flight sideways moves it and everything that waits for it. It stops where the week would no longer work.
  let dropped = false, finger = false;
  function onMove(e) {
    if (drag) {
      const by = Math.round((((e.clientX - drag.x) / drag.wide) * allDay) / rules.stepMinutes) * rules.stepMinutes; if (!drag.moved && Math.abs(e.clientX - drag.x) < ui.dragPx) return;
      if (!drag.moved) { drag.moved = true; shut(); drawPop(); $('.week').classList.add('is-dragging'); } if (by === drag.by) return; drag.by = by;
      const moved = (m) => settle(plan(), drag.legs.map((x) => (x.n === drag.n ? { ...x, at: Math.max(0, Math.min(allDay - rules.stepMinutes, drag.at + m)), follows: null, shift: 0 } : x)), monday()), works = (m) => drag.bad || !weekProblems(world, save, { ...draft, legs: moved(m) }, ctx.now()).length;
      // If it can't go all the way, it goes as far as it can: each try halves the distance left.
      let good = drag.good, far = by; if (works(far)) good = far; else while (Math.abs(far - good) > rules.stepMinutes) { const half = good + Math.trunc((far - good) / 2 / rules.stepMinutes) * rules.stepMinutes; if (half === good) break; if (works(half)) good = half; else far = half; }
      if (good === drag.good) return; drag.good = good; draft.legs = moved(good); lay(); drawWeek(); return;
    }
    if (e.pointerType === 'touch' || ctx.isPhone()) return;
    const at = spotOf(e); if (at?.row === spot?.row && at?.minutes === spot?.minutes) return; spot = at;
    // Working a trip out takes a moment for a big airline, so it waits until the pointer pauses.
    clearTimeout(resting); resting = open ? null : setTimeout(settleGhost, ui.ghostRestMs);
  }
  function settleGhost() { clearTimeout(resting); resting = null; drawGhost(); }
  function onDown(e) { dropped = false; finger = e.pointerType === 'touch'; const b = e.target.closest('.week [data-hop]'); if (!b || e.button || finger) return; const leg = legOf(Number(b.dataset.hop)); drag = { n: leg.n, x: e.clientX, at: leg.at, by: 0, good: 0, legs: draft.legs, bad: problems.length > 0, wide: $('.lane').clientWidth, moved: false }; }
  function onUp() { if (!drag) return; const { moved } = drag; drag = null; if (!moved) return; dropped = true; setTimeout(() => { dropped = false; }); $('.week').classList.remove('is-dragging'); keepDraft(); draw(); }
  const onOut = () => { if (spot && !drag) { spot = null; settleGhost(); } }, grid = $('.week');
  const mine = [['click', onClick], ['change', onChange], ['input', onInput]]; for (const [on, go] of mine) box.addEventListener(on, go);
  grid.addEventListener('pointerdown', onDown); grid.addEventListener('pointerleave', onOut); addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); document.addEventListener('keydown', onKey);
  draw();
  return {
    draw,
    // The box of the flight being changed, once the page has scrolled to its week.
    showFlight() { if (editing) { open = { kind: 'flight', n: editing.out.n, day: editing.out.days[0] }; draw(); } },
    tick() { if (confirmed && !open && !drag && !spot && !box.contains(document.activeElement)) draw(); },
    stop() { clearTimeout(resting); cancelAnimationFrame(rolling); for (const [on, go] of mine) box.removeEventListener(on, go); removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); document.removeEventListener('keydown', onKey); box.innerHTML = ''; },
  };
}
