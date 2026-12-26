// Fleet Overview: every aircraft, which are free and when, and changes to many at once. #aircraft/<id> opens one, in aircraft-one.js.
import { esc, icon, pageHead, pill, placeName } from '../dom.js';
import { airportOf } from '../../sim/demand.js';
import { craftOf, typeOf } from '../../sim/fleet.js';
import { act } from '../../sim/live.js';
import { droppedLine } from '../week.js';
import { DAY } from '../../sim/clock.js';
import { healthOf } from '../../sim/maintenance.js';
import { availabilityOf, numbersFor, setNumbers } from '../../sim/fleet-work.js';
import { weekOf } from '../../sim/systems/maintenance.js';
import { groupOf, moveTo } from '../../sim/systems/sub-fleets.js';
import { giveUp } from '../../sim/systems/orders.js';
import { fitCabin } from '../../sim/systems/seats.js';
import { wearsNow } from '../plane.js';
import { pictureOfType } from '../aircraft-picture.js';
import { showOne } from './aircraft-one.js';

export const styles = ['network.tokens', 'network', 'maintenance.tokens', 'maintenance', 'cabins', 'aircraft-cabin.tokens', 'aircraft-cabin', 'aircraft-market.tokens', 'aircraft-market', 'plane.tokens', 'plane', 'aircraft-picture', 'aircraft.tokens', 'aircraft'];
export const needs = ['planes'];
const LOOKS = { working: 'is-good', now: 'is-some', soon: '', later: '', coming: '' }, GROUPS = { none: 'No Groups', type: 'By Type', place: 'By Airport', group: 'By Sub-Fleet' }, SORTS = { name: 'Registration', free: 'Free First', most: 'Most Hours', least: 'Fewest Hours', worst: 'Worst Condition', rent: 'Highest Rent' }, HELD = { lease: 'Leased', own: 'Owned' };
// Kept while the player looks at one aircraft and comes back.
const start = () => ({ show: 'all', type: '', cabin: '', group: '', place: '', held: '', text: '' }), view = { ...start(), by: 'none', sort: 'name' }, ticked = new Set();

export const conditionLook = (world, v) => { const [good, fair] = world.orders.used.conditionLooks; return v >= good ? 'is-good' : v >= fair ? 'is-warn' : 'is-bad'; };
export const conditionBar = (world, fmt, v) => `<span class="am-condition"><span class="meter ${conditionLook(world, v)}"><i style="--v:${v}"></i></span><b>${fmt.percent(v)}</b></span>`;

export function show(root, ctx, id = '', tab) { const plane = ctx.save.fleet.find((a) => String(a.id) === id); return plane ? showOne(root, ctx, plane, tab) : showList(root, ctx); }

function showList(root, ctx) {
  const { world, save, fmt, fig, home, isPhone } = ctx, { soonDays, arrivingDays, numberMax } = world.fleetWork, names = { working: 'On a Schedule', now: 'Free Now', soon: `Free Within ${soonDays} Days`, later: 'Free Later', coming: 'On Order' };
  if (!save.fleet.length && !save.orders.waiting.length) { root.innerHTML = `<div class="page">${pageHead('Fleet Overview')}<section class="card"><p class="empty net-first"><b>No Aircraft Yet</b>Your aircraft will be listed here. In the menu under Fleet, Used Market has aircraft you can fly today, and Order New has them straight from the maker.</p></section></div>`; return; }
  const city = (iata) => placeName(airportOf(world, iata)), date = (ms) => fmt.day(ms, home.zone); let doing = null;
  const about = (plane, now) => {
    const craft = craftOf(world, plane), free = availabilityOf(world, save, plane, now), week = weekOf(world, save, plane, now), trip = save.flights.find((f) => f.aircraft === plane.id && f.left && !f.landed);
    return { plane, id: plane.id, craft, ...free, when: free.state === 'soon' || free.state === 'later' ? date(free.freeAt) : '', hours: week.hours / world.leases.rentEveryDays, health: healthOf(world, save, plane, now), cabin: plane.freighter ? 'Freighter' : plane.cabin?.name ?? 'As Leased', group: groupOf(save, plane.id)?.name ?? 'No Sub-Fleet', held: plane.bought ? 'own' : 'lease', flying: Boolean(trip), at: trip?.to ?? plane.at, freeIn: free.at };
  };
  const coming = (w) => ({ plane: w, id: null, craft: craftOf(world, { ...w, id: 0, built: w.dueAt, at: home.iata }), state: 'coming', at: home.iata, freeAt: w.dueAt, when: date(w.dueAt), hours: 0, health: 1, cabin: w.cabin?.name ?? '', group: 'No Sub-Fleet', held: w.bought ? 'own' : 'lease' });
  let rows = []; const load = () => { const now = ctx.now(); rows = [...save.fleet.map((a) => about(a, now)), ...save.orders.waiting.map(coming)]; for (const id of ticked) if (!save.fleet.some((a) => a.id === id)) ticked.delete(id); };
  load();
  const picks = { type: ['Type', (x) => x.craft.name], cabin: ['Cabin', (x) => x.cabin], group: ['Sub-Fleet', (x) => x.group], place: ['Airport', (x) => city(x.at)], held: ['Leased or Owned', (x) => HELD[x.held]] };
  root.innerHTML = `<div class="page fo">${pageHead('Fleet Overview', 'Who is flying, who is free and when. Tick aircraft to change several at once.')}<div class="card fo-tiles" role="group" aria-label="Aircraft to show"></div>
    <section class="card"><div class="net-tools"><div class="field is-find"><div class="picker search">${icon('search')}<input type="search" data-find placeholder="Aircraft, Type or City" aria-label="Find an aircraft, type or city" autocomplete="off" spellcheck="false"></div></div><span class="fo-picks"></span><span class="net-count" aria-live="polite"></span></div><div data-bulk></div><div data-rows></div></section></div>`;
  const $ = (s) => root.querySelector(s); $('[data-find]').value = view.text;

  function drawTiles() {
    $('.fo-tiles').innerHTML = Object.entries(names).map(([key, name]) => { const some = rows.filter((x) => x.state === key), types = [...new Set(some.map((x) => x.craft.name))], next = key === 'coming' && some.length ? some.filter((x) => x.freeAt <= ctx.now() + arrivingDays * DAY).length : 0; return `<button type="button" data-show="${key}" aria-pressed="${view.show === key}" ${some.length ? '' : 'disabled'}><span>${name}</span><b>${fig(fmt.whole(some.length))}</b><small>${key === 'coming' && some.length ? `${fmt.whole(next)} Within ${fmt.whole(arrivingDays)} Days` : types.length === 1 ? esc(types[0]) : types.length ? `${fmt.whole(types.length)} Types` : 'None'}</small></button>`; }).join('');
  }
  function drawPicks() {
    const choose = (key, label, options, value) => `<span class="choose"><select data-set="${key}" aria-label="${label}">${options.map(([v, n]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>${icon('chevron-right')}</span>`;
    // A filter is only there when it has something to choose between.
    $('.fo-picks').innerHTML = `${Object.entries(picks).map(([key, [label, of]]) => { const all = [...new Set(rows.map(of))].sort((a, b) => a.localeCompare(b)); if (!all.includes(view[key])) view[key] = ''; return all.length > 1 ? choose(key, label, [['', key === 'held' ? label : `Any ${label}`], ...all.map((n) => [n, n])], view[key]) : ''; }).join('')}${rows.length > 1 ? choose('by', 'Groups', Object.entries(GROUPS), view.by) + choose('sort', 'Order', Object.entries(SORTS), view.sort) : ''}${Object.keys(start()).some((key) => view[key] !== start()[key]) ? '<button type="button" class="button" data-clear>Clear Filters</button>' : ''}`;
  }
  const shown = () => {
    const typed = view.text.trim().toLowerCase(), order = ['now', 'soon', 'later', 'working', 'coming'], by = { name: () => 0, free: (a, b) => order.indexOf(a.state) - order.indexOf(b.state) || (a.freeAt ?? 0) - (b.freeAt ?? 0), most: (a, b) => b.hours - a.hours, least: (a, b) => a.hours - b.hours, worst: (a, b) => a.health - b.health, rent: (a, b) => b.plane.weekly - a.plane.weekly }[view.sort];
    return rows.filter((x) => (view.show === 'all' || x.state === view.show) && Object.entries(picks).every(([key, [, of]]) => !view[key] || of(x) === view[key]) && (!typed || [x.plane.registration, x.plane.number, x.craft.name, x.at, city(x.at), x.cabin, x.group].join('|').toLowerCase().includes(typed))).sort((a, b) => by(a, b) || a.plane.registration.localeCompare(b.plane.registration));
  };
  const state = (x) => `${pill(names[x.state], LOOKS[x.state])}${x.when ? `<small>${x.state === 'coming' ? 'Arrives' : 'From'} ${x.when}${x.freeIn && x.freeIn !== x.at ? ` in ${esc(city(x.freeIn))}` : ''}</small>` : ''}`, tick = (x) => (x.id === null ? '' : `<label class="fo-tick"><input type="checkbox" data-tick="${x.id}" ${ticked.has(x.id) ? 'checked' : ''} aria-label="Choose ${esc(x.plane.registration)}"></label>`), hours = (x) => (x.hours ? `${fmt.one(x.hours)} h` : '-'), rent = (x) => (x.held === 'own' ? 'Owned' : fmt.money(x.plane.weekly));
  const name = (x) => { const worn = x.id === null ? '' : wearsNow(world, save, x.plane), words = `${worn ? `<span class="fo-worn">${worn}</span>` : pictureOfType(world, typeOf(world, x.plane), 'fo-white') || '<i></i>'}<span><b>${esc(x.plane.registration)}</b>${x.plane.number ? `<small>${esc(x.plane.number)}</small>` : ''}</span>`; return x.id === null ? `<span class="fo-name">${words}</span>` : `<a class="fo-name" href="#aircraft/${x.id}">${words}</a>`; }, where = (x) => `${x.flying ? 'Flying to ' : ''}${esc(city(x.at))}`;
  function drawRows() {
    const list = shown(), groups = new Map(), of = { none: () => '', type: picks.type[1], place: picks.place[1], group: picks.group[1] }[view.by]; for (const x of list) groups.set(of(x), [...(groups.get(of(x)) ?? []), x]);
    const can = list.filter((x) => x.id !== null), all = can.length && can.every((x) => ticked.has(x.id)), parts = [...groups].sort(([a], [b]) => a.localeCompare(b)), head = (key, some) => `<b>${esc(key)}</b> <span class="dim">${fmt.count(some.length, 'Aircraft', 'Aircraft')}</span>`;
    $('.net-count').textContent = `${fmt.whole(list.length)} of ${fmt.whole(rows.length)} Aircraft`;
    $('[data-rows]').innerHTML = !list.length ? '<p class="empty net-first"><b>Nothing Matches</b>Clear the filters, or try another aircraft or city.</p>'
      : isPhone() ? parts.map(([key, some]) => `${key ? `<p class="fo-group">${head(key, some)}</p>` : ''}<ul class="fo-list">${some.map((x) => `<li>${tick(x)}${name(x)}<span class="fo-state">${state(x)}</span><p>${esc(x.craft.name)}, ${where(x)}</p><dl><div><dt>Hours a Day</dt><dd>${hours(x)}</dd></div><div><dt>Condition</dt><dd>${fmt.percent(x.health)}</dd></div><div><dt>Rent a Week</dt><dd>${rent(x)}</dd></div></dl></li>`).join('')}</ul>`).join('')
        : `<table class="net-table fo-table"><thead><tr><th scope="col"><input type="checkbox" data-all ${all ? 'checked' : ''} ${can.length ? '' : 'disabled'} aria-label="Choose every aircraft shown"></th><th scope="col">Aircraft</th><th scope="col">Type and Cabin</th><th scope="col">State</th><th scope="col">Where</th><th scope="col" class="num">Hours a Day</th><th scope="col">Condition</th><th scope="col" class="num">Rent a Week</th></tr></thead>${parts.map(([key, some]) => `<tbody>${key ? `<tr class="net-group-row"><th colspan="8" scope="rowgroup"><p>${head(key, some)}</p></th></tr>` : ''}${some.map((x) => `<tr><td>${tick(x)}</td><td>${name(x)}</td><td class="fo-wraps">${esc(x.craft.name)}<small>${esc(x.cabin)}${x.craft.freight ? '' : `, ${fmt.whole(x.craft.seats)} seats`}</small></td><td>${state(x)}</td><td class="fo-wraps">${where(x)}</td><td class="num">${hours(x)}</td><td>${x.id === null ? '-' : conditionBar(world, fmt, x.health)}</td><td class="num">${rent(x)}</td></tr>`).join('')}</tbody>`).join('')}</table>`;
  }

  // Changes to every ticked aircraft. Each is tried on a copy of the airline first, so what it says is what will happen.
  const chosen = () => save.fleet.filter((a) => ticked.has(a.id)), each = (run) => (_, copy, out) => { const list = []; for (const { id } of chosen()) { const done = run(copy, out, id); if (done?.problem) return { problem: { ...done.problem, id } }; list.push(done); } return { list }; };
  const jobs = {
    cabin: { name: 'Fit a Cabin', system: 'seats', can: () => (chosen().some((a) => a.freighter) ? 'A freighter can’t have a cabin.' : new Set(chosen().map((a) => typeOf(world, a))).size > 1 ? 'Tick aircraft of one type to fit them with the same cabin.' : designs().length ? '' : `You have no designs for the ${esc(craftOf(world, chosen()[0]).name)} yet. Make one in Cabin Configuration first.`),
      form: () => `<label class="field"><span>Cabin</span><select data-value>${designs().map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label>`,
      run: (value) => each((copy, out, id) => { const design = copy.cabins.find((d) => String(d.id) === value), done = fitCabin(world, copy, out, id, design, ctx.now()); return done.problem?.kind === 'same' ? { skip: true } : done; }),
      says: ({ list }, done) => { const work = list.filter((x) => !x.skip), { dropped } = done, kept = new Set(done.save.flights.map((f) => f.id)), flights = save.flights.filter((f) => ticked.has(f.aircraft) && f.seats && !f.left && !kept.has(f.id)).length; return work.length ? `Costs ${fmt.money(work.reduce((n, x) => n + x.job.total, 0))} and takes up to ${fmt.lastsFull(Math.max(...work.map((x) => x.job.ms)))} each.${flights ? ` ${fmt.count(flights, 'flight', 'flights')} in that time will be cancelled.` : ''}${dropped.lost ? ` ${droppedLine(ctx, dropped).text}` : ''}${work.length < list.length ? ` ${fmt.count(list.length - work.length, 'aircraft already has', 'aircraft already have')} it.` : ''}` : 'They all have this cabin already.'; }, none: ({ list }) => list.every((x) => x.skip), go: 'Fit This Cabin', done: 'The new cabins are being fitted.' },
    group: { name: 'Put in a Sub-Fleet', system: 'subFleets', can: () => (save.subFleets.groups.length ? '' : 'You have no sub-fleets yet. Name one on the Sub-Fleets page first.'),
      form: () => `<label class="field"><span>Sub-Fleet</span><select data-value>${save.subFleets.groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}<option value="">None</option></select></label>`,
      run: (value) => (mine) => { chosen().forEach((a) => moveTo(mine, a.id, Number(value) || null)); return {}; }, says: () => '', go: 'Move Them', done: 'The sub-fleet has been changed.' },
    number: { name: 'Number Them', system: 'seats', can: () => '',
      form: () => `<label class="field"><span>Starts With</span><input data-value maxlength="${numberMax}" value="${esc(save.airline.iata)}-" autocomplete="off" spellcheck="false"></label><label class="field"><span>First Number</span><input data-from type="number" min="1" value="1" inputmode="numeric"></label>`,
      run: (value, from) => (_, copy) => setNumbers(world, copy, chosen().map((a) => a.id), value.trim(), from), says: ({ list }) => list.map(esc).join(', '), go: 'Save Numbers', done: 'The aircraft have their fleet numbers.' },
    leave: { name: 'Hand Back or Sell', system: 'orders', bad: true, can: () => '', form: () => '', run: () => each((copy, out, id) => giveUp(world, copy, out, id, ctx.now())),
      says: ({ list }) => { const all = list.map((x) => x.leaving), sum = all.reduce((n, x) => n + x.amount, 0), booked = all.reduce((n, x) => n + x.booked, 0), fees = all.reduce((n, x) => n + (x.fee ?? 0), 0); return `${fees ? `Leaving leases early costs ${fmt.money(fees)}, taken from the deposits. ` : ''}${sum > 0 ? `You would receive ${fmt.money(sum)}.` : sum ? `You would pay ${fmt.money(-sum)}.` : 'Nothing is left to come back.'} ${booked ? `${fmt.count(booked, 'flight', 'flights')} already on sale will be cancelled. ` : ''}They leave your airline for good.`; }, go: 'Yes, Let Them Go', done: 'The aircraft have left your airline.' },
  };
  const designs = () => { const [first] = chosen(); return first ? save.cabins.filter((d) => d.aircraft === typeOf(world, first)) : []; };
  const why = (p) => { const reg = esc(save.fleet.find((a) => a.id === p.id)?.registration ?? ''); return { cash: `You are ${fmt.money(p.short ?? 0)} short.`, flying: `${reg ? `${reg} is` : 'One is'} in the air. Wait until it lands.`, busy: `${reg} is already being worked on.`, fits: 'This design does not fit. Open it in Cabin Configuration to see what is wrong.', length: `A fleet number can have up to ${fmt.whole(numberMax)} characters.` }[p.kind] ?? 'That could not be done.'; };
  const asked = () => [$('[data-value]')?.value ?? '', Math.max(1, Math.floor(Number($('[data-from]')?.value) || 1))];
  function drawBulk() {
    const n = ticked.size, box = $('[data-bulk]'); if (!n) { box.innerHTML = ''; doing = null; return; } const job = doing && jobs[doing], stop = job?.can();
    box.innerHTML = `<div class="fo-bulk"><b aria-live="polite">${fmt.whole(n)} Chosen</b>${Object.entries(jobs).map(([key, x]) => `<button type="button" class="button" data-job="${key}" aria-pressed="${key === doing}">${x.name}</button>`).join('')}<button type="button" class="text-button" data-none>Choose None</button></div>${job ? `<form class="fo-job" novalidate>${stop ? `<p>${stop}</p>` : `${job.form()}<p data-says aria-live="polite"></p><button type="submit" class="button ${job.bad ? 'is-bad' : ''}" data-go>${job.go}</button>`}</form>` : ''}`;
    if (job && !stop) tryJob();
  }
  function tryJob() { const job = jobs[doing], done = act(save, ctx.now(), world, job.system, job.run(...asked())), bad = done.problem; $('[data-says]').innerHTML = bad ? `<span class="bad">${why(bad)}</span>` : job.says(done.answer, done); $('[data-go]').disabled = Boolean(bad || job.none?.(done.answer)); }
  const all = () => { load(); drawTiles(); drawPicks(); drawBulk(); drawRows(); }, list = () => { drawTiles(); drawPicks(); drawRows(); };
  root.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { show: only, job } = b.dataset;
    if (only) { view.show = view.show === only ? 'all' : only; list(); root.querySelector(`[data-show="${only}"]`)?.focus({ preventScroll: true }); } else if ('clear' in b.dataset) { Object.assign(view, start()); $('[data-find]').value = ''; list(); $('[data-find]').focus({ preventScroll: true }); }
    else if (job) { doing = doing === job ? null : job; drawBulk(); root.querySelector(`[data-job="${job}"]`).focus({ preventScroll: true }); } else if ('none' in b.dataset) { ticked.clear(); drawBulk(); drawRows(); }
  };
  root.oninput = (e) => { if (e.target.matches('[data-find]')) { view.text = e.target.value; drawPicks(); drawRows(); } else if (e.target.closest('.fo-job')) tryJob(); };
  root.onchange = (e) => {
    const t = e.target, { set, tick: id } = t.dataset; if (set) { view[set] = t.value; list(); root.querySelector(`[data-set="${set}"]`)?.focus({ preventScroll: true }); return; }
    if (id) { if (t.checked) ticked.add(Number(id)); else ticked.delete(Number(id)); } else if ('all' in t.dataset) shown().forEach((x) => { if (x.id !== null) { if (t.checked) ticked.add(x.id); else ticked.delete(x.id); } }); else return;
    drawBulk(); drawRows(); root.querySelector(id ? `[data-tick="${id}"]` : '[data-all]')?.focus({ preventScroll: true });
  };
  root.onsubmit = (e) => { e.preventDefault(); const job = jobs[doing], done = ctx.act(job.system, job.run(...asked())); if (done.problem) { $('[data-says]').innerHTML = `<span class="bad">${why(done.problem)}</span>`; return; } ctx.notice(job.done); doing = null; if (job.bad) ticked.clear(); all(); };
  ctx.relayout = drawRows; all(); const timer = setInterval(() => { load(); drawTiles(); drawRows(); }, world.settings.ui.dashboardRefreshMs);
  return () => { clearInterval(timer); root.onclick = root.oninput = root.onchange = root.onsubmit = null; };
}
