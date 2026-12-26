// Every aircraft's week, one line each. #schedules/<aircraft id> is one of them: its whole week, and tools that change all of it at once.
// One flight opens the same box as on its route's page. Its fares are on that page only.
import { esc, icon, pageHead, pill, placeName } from '../dom.js';
import { bindPicker, searchAirports } from '../picker.js';
import { allDay, axis, beginWeek, busyTimes, isChanged, layOutWeek, pieces, place, problemText, refused, share } from '../week.js';
import { slotLine } from '../ground.js';
import { fixButtons, flightBox, placeBox, queuedOf, startDate, waitingWeek, weekOf } from '../planner.js';
import { MINUTE, DAY, WEEK, localAt, weekday } from '../../sim/clock.js';
import { airportOf, routeId } from '../../sim/demand.js';
import { homeZone, marketOf, planFor, startOf } from '../../sim/live.js';
import { routeChecks, weekProblems } from '../../sim/routes.js';
import { numbersTaken, refMonday } from '../../sim/timetable.js';
import { copyDay, faresFor, shiftWeek, swapWeeks, timeFor, tripLegs, weekFacts, weekResult, withTrip } from '../../sim/schedule.js';

export const styles = ['network.tokens', 'network', 'schedules.tokens', 'schedules'];
const GROUPS = { none: 'No Groups', type: 'By Aircraft Type', state: 'By State' }, SORTS = { name: 'Registration', most: 'Most Hours', least: 'Fewest Hours' };
const STATES = { flying: ['Flying', 'is-good', 'check'], changed: ['Changes Not Started', 'is-some'], draft: ['Not Started', 'is-some'], waits: ['Starts Later', 'is-some', 'clock'], empty: ['Nothing Planned', ''], look: ['Needs a Look', 'is-bad', 'circle-alert'] };
const view = { show: 'all', group: 'none', sort: 'name', text: '' };

const runningOf = (save, id) => save.timetables.find((t) => t.aircraft === id), draftOf = (save, id) => save.drafts.find((d) => d.aircraft === id);
const codes = (legs, home) => [...new Set(legs.filter((x) => x.days.length).flatMap((x) => [x.from, x.to]))].filter((x) => x !== home);

export function show(root, ctx, id = '') {
  const plane = ctx.save.fleet.find((a) => String(a.id) === id); return plane ? showWeek(root, ctx, plane.id) : showList(root, ctx);
}

function showList(root, ctx) {
  const { world, save, fmt, fig, isPhone, home } = ctx, zone = homeZone(world, save), begun = ctx.now(), city = (iata) => placeName(airportOf(world, iata));
  const rows = save.fleet.map((plane) => {
    const plan = planFor(world, plane, save), running = runningOf(save, plane.id), draft = draftOf(save, plane.id), waits = queuedOf(save, plane.id), legs = (running ?? waits ?? draft)?.legs ?? [], wrong = running ? weekProblems(world, save, { aircraft: plane.id, legs }, begun)[0] : null;
    const state = wrong ? 'look' : draft && running ? 'changed' : waits ? 'waits' : running ? 'flying' : legs.length ? 'draft' : 'empty'; return { waits, plane, plan, legs, running, state, wrong, facts: legs.length ? weekFacts(plan, legs, begun) : { flights: 0, hours: 0, hoursADay: 0, share: 0 }, week: legs.length ? layOutWeek(plan, legs, begun, zone) : [], to: codes(legs, home.iata) };
  });
  const flying = rows.filter((x) => x.running), sum = (of) => flying.reduce((all, x) => all + of(x), 0), mean = (of) => (flying.length ? sum(of) / flying.length : 0);
  root.innerHTML = `<div class="page">${pageHead('Schedules', rows.length ? 'What each aircraft does all week. Choose one to change its whole week at once.' : '')}
    ${rows.length ? `<dl class="card strip sc-strip"><div><dt>Aircraft Flying</dt><dd>${fig(fmt.whole(flying.length))}</dd><p>of ${fmt.whole(rows.length)}</p></div><div><dt>Flights a Week</dt><dd>${fig(fmt.whole(sum((x) => x.facts.flights)))}</dd><p>With Passengers</p></div><div><dt>Hours in the Air</dt><dd>${fig(fmt.whole(Math.round(mean((x) => x.facts.hoursADay))))}</dd><p>A Day for Each Aircraft</p></div><div><dt>Time in the Air</dt><dd>${fig(fmt.percent(mean((x) => x.facts.share)))}</dd><p>of the Whole Week</p></div></dl>
    <section class="card"><div class="net-tools sc-tools"><div class="segment net-kinds" role="group" aria-label="Aircraft to show"></div><div class="field is-find"><div class="picker search">${icon('search')}<input type="search" data-find placeholder="Aircraft or City" aria-label="Find an aircraft or city" autocomplete="off" spellcheck="false"></div></div>
      ${[['group', GROUPS, 'Groups'], ['sort', SORTS, 'Order']].map(([key, names, label]) => `<span class="choose"><select data-set="${key}" aria-label="${label}">${Object.entries(names).map(([value, name]) => `<option value="${value}" ${view[key] === value ? 'selected' : ''}>${name}</option>`).join('')}</select>${icon('chevron-right')}</span>`).join('')}</div><div data-weeks></div></section>`
    : '<section class="card"><p class="empty net-first"><b>No Aircraft Yet</b>Lease your first one, plan its week on a route, and the week will show here.</p></section>'}</div>`;
  if (!rows.length) return; const $ = (s) => root.querySelector(s); $('[data-find]').value = view.text;

  function ribbon(x, now) {
    const air = new Set(save.flights.filter((f) => f.aircraft === x.plane.id && f.left && !f.landed).map((f) => `${f.number}${weekday(f.day)}`)), at = localAt(now, zone), today = WEEK.indexOf(weekday(at.day)), whole = WEEK.length, put = (row, from, minutes) => `left:${(row * 100 + share(from)) / whole}%;width:${share(minutes) / whole}%`;
    const blocks = x.week.flatMap((f) => pieces(f.row, f.start, (f.landsAt - f.leavesAt) / MINUTE).map((p) => `<i class="${x.running ? '' : 'is-plan'} ${air.has(`${f.n}${weekday(f.day)}`) ? 'is-now' : ''}" style="${put(p.row, p.at, p.minutes)}"></i>`)).join('');
    return `<div class="sc-ribbon" role="img" aria-label="${x.week.length ? `${fmt.count(x.facts.flights, 'flight', 'flights')} a week` : 'An empty week'}">${blocks}<u style="left:${(today * 100 + share(at.minutes)) / whole}%"></u></div>`;
  }
  const badge = (x) => { const [text, look, mark] = STATES[x.state]; return pill(x.state === 'waits' ? `${x.waits.legs.length ? (x.running ? 'Changes' : 'Starts') : 'Stops'} ${fmt.day(x.waits.cut, zone)}` : text, look, mark); }, hours = (x) => (x.facts.hours ? `${fmt.one(x.facts.hoursADay)} h` : '-'), to = (x) => (x.to.length ? x.to.map((c) => `<abbr title="${esc(city(c))}">${c}</abbr>`).join(', ') : '-');
  function draw() {
    const now = ctx.now(), kinds = { all: ['All', () => true], flying: ['Flying', (x) => x.running], waiting: ['Not Started', (x) => x.state === 'changed' || x.state === 'draft'], later: ['Starts Later', (x) => x.waits], empty: ['Nothing Planned', (x) => x.state === 'empty'], look: ['Needs a Look', (x) => x.state === 'look'] };
    const counts = Object.entries(kinds).map(([key, [name, is]]) => [key, name, rows.filter(is).length]).filter(([key, , n]) => key === 'all' || n); if (!counts.some(([key]) => key === view.show)) view.show = 'all';
    $('.net-kinds').innerHTML = counts.map(([key, name, n]) => `<button type="button" data-kind="${key}" aria-pressed="${key === view.show}">${name}<span>${fmt.whole(n)}</span></button>`).join('');
    const typed = view.text.trim().toLowerCase(), by = { name: (a, b) => a.plane.registration.localeCompare(b.plane.registration), most: (a, b) => b.facts.hours - a.facts.hours, least: (a, b) => a.facts.hours - b.facts.hours }[view.sort];
    const list = rows.filter(kinds[view.show][1]).filter((x) => !typed || [x.plane.registration, x.plan.craft.name, ...x.to, ...x.to.map(city)].join('|').toLowerCase().includes(typed)).sort(by), groups = new Map();
    for (const x of list) { const key = view.group === 'type' ? x.plan.craft.name : view.group === 'state' ? STATES[x.state][0] : ''; groups.set(key, [...(groups.get(key) ?? []), x]); }
    const days = `<div class="sc-days">${WEEK.map((d) => `<span>${d}</span>`).join('')}</div>`, head = (key, items) => `<b>${esc(key)}</b> <span class="dim">${fmt.count(items.length, 'Aircraft', 'Aircraft')}</span>`;
    $('[data-weeks]').innerHTML = !list.length ? '<p class="empty"><b>Nothing Matches</b>Try another aircraft or city.</p>'
      : isPhone() ? [...groups].map(([key, items]) => `${key ? `<p class="sc-group">${head(key, items)}</p>` : ''}<ul class="net-list sc-list">${items.map((x) => `<li><a href="#schedules/${x.plane.id}"><span><b>${esc(x.plane.registration)}</b><small>${esc(x.plan.craft.name)}</small></span>${badge(x)}${days}${ribbon(x, now)}<small>${x.facts.flights ? `${fmt.count(x.facts.flights, 'Flight', 'Flights')} a Week, ${hours(x)} a Day. ${x.to.join(', ')}` : `In ${esc(city(x.plane.at))}`}</small></a></li>`).join('')}</ul>`).join('')
      : `<table class="net-table sc-table"><thead><tr><th scope="col">Aircraft</th><th scope="col" class="sc-week">${days}</th><th scope="col">Flies To</th><th scope="col" class="num">Flights a Week</th><th scope="col" class="num">Hours a Day</th><th scope="col">State</th></tr></thead>${[...groups].map(([key, items]) => `<tbody>${key ? `<tr class="net-group-row"><th colspan="6" scope="rowgroup"><p class="sc-group">${head(key, items)}</p></th></tr>` : ''}${items.map((x) => `<tr><td><a href="#schedules/${x.plane.id}">${esc(x.plane.registration)}</a><small>${esc(x.plan.craft.name)}</small></td><td class="sc-week">${ribbon(x, now)}</td><td class="sc-to">${to(x)}</td><td class="num">${x.facts.flights ? fmt.whole(x.facts.flights) : '-'}</td><td class="num">${hours(x)}</td><td>${badge(x)}</td></tr>`).join('')}</tbody>`).join('')}</table>`;
  }
  root.oninput = (e) => { if (e.target.matches('[data-find]')) { view.text = e.target.value; draw(); } };
  root.onchange = (e) => { const key = e.target.dataset.set; if (key) { view[key] = e.target.value; draw(); } };
  root.onclick = (e) => { const kind = e.target.closest('[data-kind]')?.dataset.kind; if (kind) { view.show = kind; draw(); root.querySelector(`[data-kind="${kind}"]`)?.focus({ preventScroll: true }); } };
  ctx.relayout = draw; draw(); const timer = setInterval(draw, world.settings.ui.daylightRefreshMs); return () => { clearInterval(timer); root.oninput = root.onchange = root.onclick = null; };
}

function showWeek(root, ctx, id) {
  const { world, save, fmt, fig, home } = ctx, { ui } = world.settings, { moves, mostStops } = world.flying.wholeWeek, zone = homeZone(world, save), code = esc(save.airline.iata), airport = (iata) => airportOf(world, iata), city = (iata) => placeName(airport(iata)), fullDay = (d) => fmt.weekday((refMonday(ctx.now()) + WEEK.indexOf(d)) * DAY, 'UTC'), clock = (m) => fmt.time(m * MINUTE, 'UTC');
  const planeNow = () => save.fleet.find((a) => a.id === id), plan = () => planFor(world, planeNow(), save), running = () => runningOf(save, id), take = () => { const kept = draftOf(save, id); return { aircraft: id, legs: (kept ?? weekOf(save, id))?.legs ?? [], fares: kept?.fares ?? {} }; };
  let draft = take(), week = [], problems = [], open = null, shut = () => { open = null; }, today = weekday(localAt(ctx.now(), zone).day), stops = [], days = [...WEEK], source = WEEK[0], copies = [], other = '', trip = null;
  const used = () => numbersTaken(save, draft), base = () => (draft.legs.length ? weekFacts(plan(), draft.legs, ctx.now()).restsAt : startsAt());
  // A new week starts at home, or where the aircraft is when home is out of its reach.
  const startsAt = () => { const { at } = planeNow(), get = at !== home.iata && routeChecks(world, save, plan().craft, at, home.iata); return get && !(get.range.ok && get.runway.ok) ? at : home.iata; };
  // Fares only need to be given for routes nobody has set yet.
  function change(legs) {
    const all = faresFor(world, save, { legs, fares: draft.fares }, ctx.now()); draft = { aircraft: id, legs, fares: Object.fromEntries(Object.entries(all).filter(([route]) => draft.fares[route] || !save.routes.some((r) => r.id === route))) };
    save.drafts = [...save.drafts.filter((d) => d.aircraft !== id), ...(isChanged(save, draft) ? [draft] : [])]; ctx.keep(); trip = null; draw();
  }
  const box = flightBox(ctx, { at: () => ({ plane: planeNow(), plan: plan(), draft, week }), put: change, redraw: () => draw(), extra: (f) => { const list = tripOf(f); return `<p class="hint">${list.length > 2 ? `Part of the trip ${esc([list[0].from, ...list.map((x) => x.to)].map(city).join(', '))}. <button type="button" class="as-link" data-remove-trip>Remove the Whole Trip</button>` : `Fares are on the <a href="#routes/${f.from}-${f.to}">Route's Page</a>.`}</p>`; } });
  const fixes = fixButtons(ctx, { draft: () => draft, put: change }), starts = startDate(ctx, { draft: () => draft, redraw: () => draw() }), waits = waitingWeek(ctx, { plane: planeNow, redraw: () => { draft = take(); starts.reset(); draw(); } }); starts.reset();

  root.innerHTML = `<div class="page"><header class="sc-top"><p class="crumb"><a href="#schedules">${icon('arrow-left')}Schedules</a></p><div class="net-title"><h1></h1><span data-state></span><p class="dim" data-type></p></div></header>
    <dl class="card strip sc-strip" data-facts></dl>
    <section class="card"><header class="card-head week-head"><div><h2>The Whole Week</h2><ul class="key"></ul></div></header><div data-none></div><div class="segment day-tabs" role="group" aria-label="Day">${WEEK.map((d) => `<button type="button" data-tab="${d}">${d[0]}<span class="only-read">${fullDay(d).slice(1)}</span></button>`).join('')}</div><ul class="hop-list"></ul><div class="week sc-board"></div><p class="hint sc-hint"></p><div data-clash></div></section>
    <div class="pair sc-pair"><section class="card side-card sc-trip"><h2>Add a Trip</h2><p class="lead" data-from></p><div class="sc-stops"></div><div class="field sc-next"><label for="stop">Next Stop</label><div class="picker search">${icon('search')}<input id="stop" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="stop-list"><ul id="stop-list" role="listbox" aria-label="Matching airports" hidden></ul></div></div><div><span class="label">Flies On</span><div class="days" data-trip-days></div></div><div data-trip aria-live="polite"></div></section>
      <section class="card side-card sc-all"><h2>Change the Whole Week</h2><div data-all></div></section></div>
    <section class="card forecast" aria-label="Likely profit"><div class="likely"></div><p class="sc-change"></p><div class="begin"></div></section></div><section class="pop" role="dialog" aria-label="Details" hidden></section>`;
  const $ = (s) => root.querySelector(s), all = (s) => root.querySelectorAll(s);

  // A trip that calls at more than one place before it is back: every flight from leaving the aircraft's own airport until it returns.
  function tripOf(f) { const from = base(), i = week.indexOf(f), list = []; for (let k = i; k >= 0; k--) { list.unshift(week[k]); if (week[k].from === from) break; } for (let k = i + 1; list.at(-1).to !== from && k < week.length; k++) list.push(week[k]); return list; }

  function drawBoard() {
    const now = ctx.now(), at = localAt(now, zone), rest = base(), air = new Map(save.flights.filter((f) => f.aircraft === id && f.left && !f.landed).map((f) => [f.number, weekday(f.day)])), up = (f) => air.get(f.n) === weekday(f.day), wrong = (f) => problems.some((p) => p.f?.n === f.n && p.day === weekday(f.day)), box = $('.week');
    const looks = (f) => `${f.from === rest ? '' : f.to === rest ? 'is-back' : 'is-other'} ${up(f) ? 'is-flying-now' : ''} ${wrong(f) ? 'is-wrong' : ''}`, between = week.some((f) => f.from !== rest && f.to !== rest), abroad = week.some((f) => f.zones.some((z) => localAt(f.leavesAt, z).minutes !== localAt(f.leavesAt, zone).minutes));
    $('.key').innerHTML = !week.length ? '' : `<li style="--c:var(--accent)">Leaving ${esc(city(rest))}</li><li style="--c:var(--class-premium)">Back to ${esc(city(rest))}</li>${between ? '<li style="--c:var(--sc-between)">Between Other Airports</li>' : ''}<li class="is-turn">Turnaround, in Minutes</li>${air.size ? '<li style="--c:var(--orange)">Flying Now</li>' : ''}${abroad ? `<li class="is-note">Grid in ${esc(placeName(home))} Time, Blocks in Local Time</li>` : ''}`;
    if (!$('.lane')) box.innerHTML = '<div class="day"><b></b><div class="lane"></div></div>'; const wide = $('.lane').clientWidth, least = (wide * share(Math.min(...week.map((f) => (f.landsAt - f.leavesAt) / MINUTE)))) / 100, isOpen = (kind, f) => open?.kind === kind && open.n === f.n && open.day === weekday(f.day);
    box.hidden = !week.length; for (const [name, px] of [['is-tight', ui.tightHopPx], ['is-tiny', ui.tinyHopPx], ['is-bare', ui.bareHopPx]]) box.classList.toggle(name, least < px);
    const rows = WEEK.map(() => []), busy = busyTimes(world);
    for (const f of week) {
      const minutes = (f.landsAt - f.leavesAt) / MINUTE, leaves = fmt.time(f.leavesAt, f.zones[0]), day = weekday(f.day), lands = f.start + minutes;
      pieces(f.row, f.start, minutes).forEach((p, i, parts) => rows[p.row].push(`<button type="button" class="hop ${looks(f)} ${isOpen('flight', f) ? 'is-picked' : ''}" data-hop="${f.n}" data-on="${day}" style="${place(p)}" aria-label="${code} ${f.n}, ${fullDay(day)}, leaves ${esc(city(f.from))} ${leaves}"><span>${parts.length > 1 && (wide * share(p.minutes)) / 100 < ui.tightHopPx ? '' : i ? `<b>${fmt.time(f.landsAt, f.zones[1])}</b><span><em>lands </em>${f.to}</span>` : `<b>${leaves}</b><span><em>to </em>${f.to}</span>`}</span></button>`));
      pieces(f.row + Math.floor(lands / allDay), lands % allDay, f.long).forEach((p) => rows[p.row].push(`<button type="button" class="turn ${f.work.short ? 'is-wrong' : ''} ${isOpen('turn', f) ? 'is-picked' : ''}" data-turn="${f.n}" data-on="${day}" style="${place(p)}" aria-label="Turnaround in ${esc(city(f.to))}, ${fullDay(day)}, ${f.long} minutes">${(wide * share(p.minutes)) / 100 < ui.turnWordsPx ? '' : `<b>${fmt.whole(f.long)}</b>`}</button>`));
      // Only a wait away from its own airport is worth words.
      if (f.to !== rest && f.next.from === f.to) pieces(f.row + Math.floor((lands + f.long) / allDay), (lands + f.long) % allDay, f.work.gap - f.long).forEach((p) => { if ((wide * share(p.minutes)) / 100 > ui.waitWordsPx) rows[p.row].push(`<span class="sc-wait" style="${place(p)}">In ${esc(city(f.to))}</span>`); });
    }
    const count = weekFacts(plan(), draft.legs, now).byDay;
    box.innerHTML = `<div class="hours"><span></span>${axis(ctx)}</div>${WEEK.map((d, i) => `<div class="day"><b>${d}<small>${fmt.count(count[i], 'Flight', 'Flights')}</small></b><div class="lane">${busy.map((p) => `<i style="${place(p)}"></i>`).join('')}${running() && weekday(at.day) === d ? `<u style="left:${share(at.minutes)}%"></u>` : ''}${rows[i].join('')}</div></div>`).join('')}`;
    all('.axis em').forEach((em) => em.classList.toggle('is-short', em.scrollWidth > em.clientWidth)); all('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === today))); $('.day-tabs').hidden = !week.length;
    $('.hop-list').innerHTML = !week.length ? '' : week.filter((f) => WEEK[f.row] === today).map((f) => `<li><button type="button" class="${looks(f)}" data-hop="${f.n}" data-on="${weekday(f.day)}" aria-pressed="${isOpen('flight', f)}"><i></i><span><b>${fmt.time(f.leavesAt, f.zones[0])} to ${fmt.time(f.landsAt, f.zones[1])}</b><small>${esc(city(f.from))} to ${esc(city(f.to))}</small></span><span class="dim">${up(f) ? 'Flying Now' : `${code} ${f.n}`}</span></button></li>`).join('') || '<li class="empty">No Flights This Day</li>';
    $('[data-none]').innerHTML = week.length ? '' : `<p class="empty"><b>Nothing Planned</b>${esc(planeNow().registration)} is in ${esc(city(planeNow().at))}. Add a trip below, or plan flights there and back on a route's page.</p>`;
    $('.sc-hint').textContent = week.length ? 'Choose a flight or a turnaround to change it.' : '';
    $('[data-clash]').innerHTML = problems.length ? `<p class="problem-box clash">${icon('circle-alert')}<span>${problemText(ctx, planeNow(), problems)}</span></p>${fixes.html(problems)}` : isChanged(save, draft) ? (running() || draft.legs.length ? starts.html() : '') : waits.html();
    drawBox();
  }

  function drawBox() {
    const e = $('.pop'), html = open && box.html(open); e.hidden = !html; if (!html) { open = null; return; }
    e.classList.toggle('is-ground', open.kind === 'turn'); e.innerHTML = html; e.style.cssText = ''; const block = !ctx.isPhone() && $(`.week [data-${open.kind === 'turn' ? 'turn' : 'hop'}="${open.n}"][data-on="${open.day}"]`); if (block) placeBox(root, e, block, $('.forecast').hidden ? innerHeight : $('.forecast').getBoundingClientRect().top - ui.popRoomPx, ui);
  }

  function drawFacts() {
    const p = planeNow(), { craft } = plan(), facts = draft.legs.length ? weekFacts(plan(), draft.legs, ctx.now()) : null, dirty = isChanged(save, draft), state = problems.length ? 'look' : running() ? (dirty ? 'changed' : 'flying') : draft.legs.length ? 'draft' : 'empty', [text, look, mark] = STATES[state];
    $('h1').textContent = p.registration; $('[data-state]').innerHTML = pill(text, look, mark); $('[data-type]').textContent = `${craft.name}, ${fmt.count(craft.seats, 'seat', 'seats')}`;
    $('[data-facts]').innerHTML = [['Flights a Week', facts ? fmt.whole(facts.flights) : '0', facts ? `To ${fmt.count(codes(draft.legs, facts.restsAt).length, 'Airport', 'Airports')}` : 'Nothing Planned'], ['Hours in the Air', facts ? fmt.whole(Math.round(facts.hours)) : '0', 'A Week'], ['Each Day', facts ? fmt.whole(Math.round(facts.hoursADay)) : '0', 'Hours in the Air'], ['Time in the Air', facts ? fmt.percent(facts.share) : fmt.percent(0), facts ? `Waits Longest in ${esc(city(facts.restsAt))}` : 'of the Whole Week']].map(([a, b, c]) => `<div><dt>${a}</dt><dd>${fig(b)}</dd><p>${c}</p></div>`).join('');
  }

  const effect = (by) => (Math.abs(by) < 1000 / 2 ? 'Changes Little' : `${by > 0 ? 'Adds' : 'Loses'} About ${fmt.money(Math.round(Math.abs(by) / 1000) * 1000)} a Week`);
  // Looks for a time only when the stops, the days or the week change, because that takes some working out.
  function drawTrip() {
    const from = base(), full = stops.length >= mostStops, list = [from, ...stops, from];
    $('[data-from]').textContent = `Leaves ${city(from)}, calls at up to ${fmt.whole(mostStops)} airports in turn, and comes back.`;
    $('.sc-stops').innerHTML = stops.length ? list.map((x, i) => `${i ? icon('arrow-right') : ''}<span class="sc-stop"><b>${x}</b><small>${esc(city(x))}</small>${i && i < list.length - 1 ? `<button type="button" data-unstop="${i - 1}" aria-label="Take ${esc(city(x))} out">${icon('x')}</button>` : ''}</span>`).join('') : '';
    $('.sc-next').hidden = full; $('[data-trip-days]').innerHTML = WEEK.map((d) => `<button type="button" data-trip-day="${d}" aria-label="${fullDay(d)}" aria-pressed="${days.includes(d)}">${d.slice(0, 2)}</button>`).join('');
    if (!stops.length) { trip = null; $('[data-trip]').innerHTML = '<p class="hint">Choose the first stop to see when it fits and what it would make.</p>'; return; }
    trip ??= plotTrip(list);
    $('[data-trip]').innerHTML = `<ul class="sc-legs">${list.slice(1).map((to, i) => { const go = plan().trip(list[i], to), m = marketOf(world, list[i], to); return `<li><span>${esc(city(list[i]))} to ${esc(city(to))}</span><small>${fmt.lasts(go.ms)}, ${fmt.whole(Math.round(m.peopleAWeek))} Passengers a Week</small></li>`; }).join('')}</ul>
      ${trip.why ? `<p class="problem-box">${icon('circle-alert')}<span>${trip.why}</span></p>` : `<p class="verdict">${icon('check')}<span>Leaves ${esc(city(from))} at ${clock(trip.at)} and is back at ${trip.back}. <b class="${trip.adds < 0 ? 'bad' : 'good'}">${effect(trip.adds)}</b></span></p>`}<p class="actions"><button type="button" class="button" data-add ${trip.why ? 'disabled' : ''}>${icon('add')}Add Trip</button></p>`;
  }
  function plotTrip(list) {
    const now = ctx.now(), numbers = used(), p = planeNow(), first = withTrip(world, plan(), draft, tripLegs(world, list, numbers, 0, days), now), hard = weekProblems(world, save, first, now).filter((x) => ['rights', 'range', 'runway', 'limit', 'money'].includes(x.kind) || x.problem === 'range');
    if (hard.length) return { why: problemText(ctx, p, hard) }; if (!days.length) return { why: 'Choose at least one day.' };
    const at = timeFor(world, save, draft, list, numbers, days, now); if (at === null) return { why: problems.length ? 'Fix the problem in this week first.' : 'There is no room for this trip on these days. Try fewer days, or a shorter trip.' };
    const next = withTrip(world, plan(), draft, tripLegs(world, list, numbers, at, days), now), landing = layOutWeek(plan(), next.legs, now, zone).find((f) => f.n === next.legs.at(-1).n), was = weekResult(world, save, draft, now).is; return { at, legs: next.legs, back: fmt.time(landing.landsAt, landing.zones[1]), adds: weekResult(world, save, next, now).is - was };
  }

  function drawAll() {
    const legs = draft.legs.length > 0, begins = legs && Math.min(...draft.legs.filter((x) => x.follows === null).map((x) => x.at)), others = save.fleet.filter((a) => a.id !== id), target = others.find((a) => String(a.id) === other);
    $('[data-all]').innerHTML = `${legs ? `<div class="sc-tool"><div><h3>Move Every Flight</h3><p>The day starts at ${clock(begins)}.</p></div><div class="sc-moves">${moves.map((m) => `<button type="button" class="button" data-shift="${m}">${m < 0 ? '-' : '+'}${Math.abs(m) % 60 ? `${Math.abs(m)} min` : `${Math.abs(m) / 60} h`}</button>`).join('')}</div></div>
      <div class="sc-tool"><div><h3>Copy a Day</h3><p>Every flight that starts on one day also flies on others.</p></div><div class="sc-copy"><span class="choose"><select data-source aria-label="Day to copy">${WEEK.map((d) => `<option value="${d}" ${d === source ? 'selected' : ''}>${fullDay(d)}</option>`).join('')}</select>${icon('chevron-right')}</span><span class="label">Onto</span><div class="days">${WEEK.map((d) => `<button type="button" data-copy="${d}" aria-label="${fullDay(d)}" aria-pressed="${copies.includes(d)}" ${d === source ? 'disabled' : ''}>${d.slice(0, 2)}</button>`).join('')}</div><button type="button" class="button" data-copy-go ${copies.length ? '' : 'disabled'}>Copy</button></div></div>` : ''}
      <div class="sc-tool"><div><h3>Swap Weeks</h3><p>${others.length ? 'Two aircraft take over each other\'s flights from tomorrow. Everyone who has booked keeps their flight.' : 'You need a second aircraft to swap with.'}</p></div>${others.length ? `<div class="sc-swap"><span class="choose"><select data-other aria-label="Aircraft to swap with"><option value="">Choose an Aircraft</option>${others.map((a) => { const n = (runningOf(save, a.id)?.legs ?? []).reduce((sum, x) => sum + x.days.length, 0); return `<option value="${a.id}" ${String(a.id) === other ? 'selected' : ''}>${esc(a.registration)}, ${esc(planFor(world, a, save).craft.name)}, ${n ? `${fmt.count(n, 'Flight', 'Flights')} a Week` : 'Empty Week'}</option>`; }).join('')}</select>${icon('chevron-right')}</span></div>${target ? drawSwap(target) : ''}` : ''}</div>`;
  }
  let swap = null;
  function drawSwap(target) {
    const waiting = [planeNow(), target].filter((a) => draftOf(save, a.id) || queuedOf(save, a.id)); swap = null;
    if (waiting.length) return `<p class="problem-box">${icon('circle-alert')}<span>${esc(waiting.map((a) => a.registration).join(' and '))} ${waiting.length > 1 ? 'have' : 'has'} changes that haven't started yet. Start them or take them back first.</span></p>`;
    if (!running() && !runningOf(save, target.id)) return '<p class="hint">Neither of them has a week to swap.</p>';
    const done = swapWeeks(save, id, target.id, ctx.now(), world);
    if (done.problem) { const who = save.fleet.find((a) => a.id === done.problem.aircraft); return `<p class="problem-box">${icon('circle-alert')}<span>${esc(who.registration)} can't fly the other week. ${problemText(ctx, who, done.problem.problems)}</span></p>`; }
    swap = done; return `<p class="verdict">${icon('check')}<span>${done.lost ? `Both can fly it, but ${fmt.count(done.lost, 'passenger who has booked won\'t fit and gets', 'passengers who have booked won\'t fit and get')} their money back.` : 'Both can fly it, and nobody loses a seat.'}</span></p><p class="actions"><button type="button" class="button" data-swap>Swap Weeks</button></p>`;
  }

  function drawBar() {
    const now = ctx.now(), runs = running(), dirty = isChanged(save, draft), empty = !draft.legs.some((x) => x.days.length), ready = !problems.length && dirty && (!empty || runs), begins = ready && !empty ? startOf(world, save, planeNow(), draft.legs, now, starts.from) : null, { is, was } = weekResult(world, save, draft, now), by = Math.round((is - was) / 1000) * 1000, money = (v) => fmt.money(Math.round(v / 1000) * 1000), next = runs && save.flights.filter((x) => x.aircraft === id && !x.left).sort((a, b) => a.leavesAt - b.leavesAt)[0], date = (ms, at) => `${fmt.weekday(ms, at)} at ${fmt.time(ms, at)}`;
    const hint = problems.length ? 'Fix the problem in the week first.' : begins ? `First ${runs ? 'changed ' : ''}flight ${date(begins.at, begins.first.zones[0])}.${begins.empty ? ` It flies there empty from ${city(begins.empty.from)} first, for ${fmt.money(begins.empty.cost)}.` : runs ? " Today's flights stay as they are." : ''}` : empty && runs ? "It stops after today's flights." : next ? `Next flight ${date(next.leavesAt, airport(next.from).zone)}.` : 'Its week needs at least one trip.';
    $('.forecast').hidden = empty && !runs && !dirty; $('.likely').innerHTML = `<small>Likely Profit on Its Routes in a Normal Week</small><div class="range ${is < 0 ? 'is-loss' : ''}">${fig(money(is))}</div>`;
    $('.sc-change').innerHTML = dirty && runs ? `<small>Against the Week It Flies Now</small><b class="${by < 0 ? 'bad' : by > 0 ? 'good' : ''}">${by ? fmt.change(by) : 'No Change'}</b>` : '';
    $('.begin').innerHTML = `<div class="actions">${runs && dirty ? '<button type="button" class="button" data-undo>Undo</button>' : ''}${runs && !dirty ? pill('Flying', 'is-good', 'check') : `<button type="button" class="button is-main" data-start ${ready ? '' : 'disabled'}>${!runs ? 'Start Flying' : empty ? 'Stop Flying' : 'Save Changes'}</button>`}</div><p class="hint">${esc(hint)}${ready && !empty ? ` ${slotLine(ctx, draft)}` : ''}</p><p class="answer"><small>Likely Profit a Week</small><b class="${is < 0 ? 'bad' : ''}">${money(is)}</b></p>`;
  }

  function draw() {
    const active = document.activeElement, keep = active && root.contains(active) ? [...active.attributes].filter((a) => a.name.startsWith('data-') || a.name === 'id').map((a) => `[${a.name}="${a.value}"]`).join('') : '';
    week = draft.legs.length ? layOutWeek(plan(), draft.legs, ctx.now(), zone) : []; problems = draft.legs.length ? weekProblems(world, save, draft, ctx.now()) : [];
    drawFacts(); drawBoard(); drawTrip(); drawAll(); drawBar(); if (keep && !root.contains(document.activeElement)) root.querySelector(keep)?.focus({ preventScroll: true });
  }
  bindPicker($('#stop'), $('#stop-list'), { find: (text) => { const from = stops.at(-1) ?? base(); return searchAirports(world, text).filter((x) => x.code !== from).map((x) => { const c = routeChecks(world, save, plan().craft, from, x.code), why = !c.rights.ok ? 'Not Allowed' : !c.range.ok ? `${fmt.km(c.range.over)} Too Far` : !c.runway.ok ? (c.runway.ok === null ? 'Runway Not Recorded' : 'Runway Too Short') : ''; return { ...x, why, limit: c.limit, note: why || x.note }; }); }, nothing: 'No airport matches. Try a city or a 3-letter code.',
    onPick: (x) => { $('#stop').value = ''; if (x.why) { ctx.notice(x.limit.allowed ? `${x.title}: ${x.why}.` : refused[x.limit.why] ?? refused.other); return; } stops = [...stops, x.code]; trip = null; drawTrip(); (stops.length < mostStops ? $('#stop') : $('[data-add]'))?.focus({ preventScroll: true }); } });
  root.onclick = (e) => {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) { if (open && !e.target.closest('.pop, .forecast')) { shut(); drawBoard(); } return; }
    if (d.hop || d.turn) { const next = { kind: d.hop ? 'flight' : 'turn', n: Number(d.hop ?? d.turn), day: d.on }; open = open?.kind === next.kind && open.n === next.n && open.day === next.day ? null : next; drawBoard(); $('.pop:not([hidden]) :is([data-time], [data-shut])')?.focus({ preventScroll: true }); }
    else if (d.shut !== undefined) { shut(); drawBoard(); } else if (d.removeTrip !== undefined) { const gone = new Set(tripOf(week.find((f) => f.n === open.n && weekday(f.day) === open.day)).map((f) => f.n)); shut(); change(draft.legs.filter((x) => !gone.has(x.n)).map((x) => (gone.has(x.follows) ? { ...x, follows: null, shift: 0 } : x))); }
    else if (fixes.press(d) || starts.press(d) || waits.press(d) || (open && box.press(d, open, shut))) return;
    else if (d.tab) { today = d.tab; shut(); drawBoard(); } else if (d.shift) { const legs = shiftWeek(plan(), draft.legs, Number(d.shift), ctx.now()); if (legs) change(legs); else ctx.notice('One flight has its own time on some days, and those would land on another date. Move it by itself.'); }
    else if (d.tripDay) { days = WEEK.filter((x) => (x === d.tripDay ? !days.includes(x) : days.includes(x))); trip = null; drawTrip(); $(`[data-trip-day="${d.tripDay}"]`).focus({ preventScroll: true }); } else if (d.unstop) { stops = stops.filter((_, i) => i !== Number(d.unstop)); trip = null; drawTrip(); $('#stop').focus({ preventScroll: true }); }
    else if (d.add !== undefined) { const { legs } = trip; stops = []; change(legs); ctx.notice('Trip added. Start or save the week to fly it.'); }
    else if (d.copy) { copies = copies.includes(d.copy) ? copies.filter((x) => x !== d.copy) : [...copies, d.copy]; drawAll(); $(`[data-copy="${d.copy}"]`).focus({ preventScroll: true }); } else if (d.copyGo !== undefined) { const to = copies; copies = []; change(copyDay(draft.legs, source, to)); }
    else if (d.swap !== undefined && swap) { const partner = save.fleet.find((a) => String(a.id) === other).registration; Object.assign(save, swap.save); other = ''; swap = null; ctx.keep(); draft = take(); draw(); ctx.notice(`Done. ${planeNow().registration} and ${partner} swap from tomorrow.`); }
    else if (d.undo !== undefined) { save.drafts = save.drafts.filter((x) => x.aircraft !== id); ctx.keep(); draft = take(); trip = null; shut(); starts.reset(); draw(); } else if (d.start !== undefined) { if (beginWeek(ctx, planeNow(), draft, starts.from)) { draft = take(); trip = null; shut(); starts.reset(); } draw(); }
  };
  root.onchange = (e) => { if (starts.changed(e.target) || (open && box.changed(e.target, open))) return; if (e.target.matches('[data-source]')) { source = e.target.value; copies = copies.filter((x) => x !== source); drawAll(); } else if (e.target.matches('[data-other]')) { other = e.target.value; drawAll(); $('[data-other]').focus({ preventScroll: true }); } };
  ctx.relayout = draw; draw();
  // Only what moves with the clock is drawn again, so nothing the player is filling in is touched.
  const timer = setInterval(() => { if (open) return; drawBoard(); drawBar(); }, ui.daylightRefreshMs), onSize = () => drawBoard(); addEventListener('resize', onSize);
  const onKey = (e) => { if (e.key !== 'Escape' || !open) return; const was = open; shut(); drawBoard(); $(`.week [data-${was.kind === 'turn' ? 'turn' : 'hop'}="${was.n}"][data-on="${was.day}"]`)?.focus({ preventScroll: true }); }; document.addEventListener('keydown', onKey);
  return () => { clearInterval(timer); document.removeEventListener('keydown', onKey); removeEventListener('resize', onSize); root.onclick = root.onchange = null; };
}
