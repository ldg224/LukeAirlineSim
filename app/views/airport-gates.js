// The gates of one airport, whether you have a station there or not: from above, as a list, and one at a time in a popup. A gate is rented, and given up, here.
import { esc, icon, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { segment } from '../money.js';
import { createGateMap } from '../gatemap.js';
import { DAY, WEEK } from '../../sim/clock.js';
import { airlineOf } from '../../sim/airlines.js';
import { airportWeekly } from '../../sim/costs.js';
import { carries, planFor } from '../../sim/live.js';
import { inShared } from '../../sim/living-skies.js';
import { refMonday } from '../../sim/timetable.js';
import { allGatesAt, fits, gateAirport, gatePlan, gatesHeld, gateUse, holderOf, minimumUse, mostGates, refundable, rentOf, rentsGates, sizeFor, turnsToPay, useOf } from '../../sim/gates.js';
import { leaveGate, openStation, rentGate } from '../../sim/systems/gates.js';

const STATES = { you: 'Yours', short: 'At Risk', offered: 'For Rent', theirs: 'Other Airlines', shared: 'Shared' }, boards = { bridge: 'By Bridge', bus: 'By Bus', walk: 'Walk Out' };
const flightsOf = (g) => (g.either ? 'both' : g.abroad ? 'abroad' : 'home'), sum = (list, of) => list.reduce((n, x) => n + of(x), 0);
// Every gate at an airport with who has it: kind is one of STATES, and lease is yours if you rent it.
export function gatesNow(world, save, iata) {
  const mine = new Map(save.gates.list.filter((g) => g.at === iata).map((g) => [g.gate, g]));
  return allGatesAt(world, iata).map((g) => { const lease = mine.get(g.id), holder = holderOf(world, iata, g, save); return { ...g, lease, holder, kind: lease ? (lease.short === undefined ? 'you' : 'short') : holder === 'offered' ? holder : holder ? 'theirs' : 'shared' }; });
}
// Asking before a station opens, the same at the top of an airport's page and beside one of its gates.
export const askStation = ({ world, fmt }, a) => `<p>Opening a station at ${esc(placeName(a))} costs nothing. Once you fly here, the airport bills you ${fmt.money(airportWeekly(world, a))} a week.</p><p class="actions"><button type="button" class="button" data-keep>Not Now</button><button type="button" class="button is-main" data-open>Yes, Open It</button></p>`;
export const openHere = (ctx, a) => ctx.act('gates', (_, save, out) => openStation(ctx.world, save, out, a.iata)).problem;
// What the player last chose here, kept while they look at another part of the same airport.
let view = { at: null }; const fresh = (at) => ({ at, only: 'all', size: '', flights: '', by: 'who', down: false, pages: 1 });

export function gatesPart(box, ctx, a, wanted, opened) {
  const { world, fmt, isPhone } = ctx, { iata } = a, { satellite } = world.settings, page = world.airportPages, about = gateAirport(world, iata), rents = rentsGates(world, iata), drawn = world.gatePlans.airports.find((x) => x.iata === iata), placed = drawn?.gates ?? {}, withMap = Boolean(drawn && (Object.keys(placed).length || satellite.key));
  if (view.at !== iata) view = fresh(iata); let open = wanted ? decodeURIComponent(wanted) : null, ask = null;
  const all = () => gatesNow(world, ctx.save, iata), station = () => ctx.save.stations.some((s) => s.iata === iata), big = (g) => page.gateFits[g.size], FLIGHTS = { home: `Inside ${esc(world.region.countries[a.country])}`, abroad: 'Between Countries', both: 'Any Flight' }, dot = (kind) => `<i class="gate-key is-${kind}"></i>`, wings = (size) => `Wings Up to ${fmt.whole(world.gates.sizes[size])} m`, terminals = new Set(all().map((g) => g.terminal)).size;
  // In order of terminal and then number, as a player would walk past them.
  const inOrder = (p, q) => p.terminal.localeCompare(q.terminal, undefined, { numeric: true }) || p.name.localeCompare(q.name, undefined, { numeric: true });
  const right = (g) => (view.only === 'all' || g.kind === view.only || (view.only === 'you' && g.kind === 'short')) && (!view.size || fits(world, g, view.size)) && (!view.flights || g.either || flightsOf(g) === view.flights);
  const who = (g) => (g.kind === 'theirs' ? named(airlineOf(world, g.holder)) : `${dot(g.kind)}${STATES[g.kind]}`), rent = (g) => (g.lease?.weekly ?? (['offered', 'theirs'].includes(g.kind) && !g.held ? rentOf(world, g) : null));

  // Where our figures are our own, said once.
  function notes(list) {
    const guessed = list.filter((g) => g.guessed).length, off = list.filter((g) => !g.guessed && !placed[g.id]).length, says = [];
    if (!about) says.push('Nobody has mapped the gates here, so how many there are, and their sizes, are our estimate.');
    else { if (about.guessed?.includes('name')) says.push('No gate numbers are published here, so these are ours.'); else if (about.guessed?.includes('painted')) says.push('The numbers are the ones painted on the ground.'); if (about.guessed?.includes('size')) says.push('The sizes are our estimate.'); if (guessed) says.push(`${fmt.count(guessed, 'gate in the list is', 'gates in the list are')} our estimate, as nobody has mapped them all.`); if (withMap && off) says.push(`${fmt.count(off, 'gate isn’t', 'gates aren’t')} on the map, as nobody has published where.`); }
    return says.join(' ');
  }
  function frame() {
    const list = all(), kinds = Object.keys(STATES).filter((k) => list.some((g) => g.kind === k)), sizes = Object.keys(world.gates.sizes).filter((s) => list.some((g) => g.size === s)), ways = new Set(list.map(flightsOf)), pick = (id, label, options, now) => `<span class="choose"><select id="${id}" aria-label="${label}">${options.map(([key, name]) => `<option value="${key}" ${key === now ? 'selected' : ''}>${name}</option>`).join('')}</select>${icon('chevron-right')}</span>`;
    box.innerHTML = `<header class="card-head port-tools"><div><h2>Gates</h2><p>${rents ? 'Choose a gate to see it or rent it.' : `${fmt.count(list.length, 'gate', 'gates')}, and every airline shares them. ${esc(placeName(a))} doesn’t rent any out.`}</p></div></header>
      <div class="gates-tools">${kinds.length > 1 ? segment('only', [['all', `All <small>${fmt.whole(list.length)}</small>`], ...kinds.map((k) => [k, `${dot(k)}${STATES[k]} <small>${fmt.whole(list.filter((g) => g.kind === k).length)}</small>`])], view.only, 'Who has the gate') : ''}${sizes.length > 1 ? pick('gates-size', 'Aircraft that fit', [['', 'Any Size'], ...sizes.map((s) => [s, `Fits ${page.gateFits[s]}`])], view.size) : ''}${ways.size > 1 ? pick('gates-flights', 'Flights', [['', 'Any Flight'], ['home', `Flights ${FLIGHTS.home}`], ['abroad', `Flights ${FLIGHTS.abroad}`]], view.flights) : ''}<p aria-live="polite" data-count></p></div>
      ${withMap ? `<div data-map></div><p class="gates-credit">Gates and Terminals: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${esc(world.gates.credit)}</a>${satellite.key ? `. Pictures: <a href="${esc(satellite.creditPage)}" target="_blank" rel="noopener">${esc(satellite.credit)}</a>` : ''}</p>` : ''}
      <p class="gates-notes">${notes(list)}</p><div data-list></div><dialog class="gates-box" aria-labelledby="gate-title"></dialog>`;
  }
  let map = null;
  function drawMap() {
    if (!withMap) return; const spot = box.querySelector('[data-map]'); if (spot) { map ??= createGateMap({ plan: drawn, place: a, satellite, rules: world.gates.map, onPick: (id) => show(id) }); spot.replaceWith(map.node); }
    map.update(all().filter((g) => placed[g.id]).map((g) => ({ id: g.id, name: g.name, at: placed[g.id], look: `is-${g.kind}`, dim: !right(g), chosen: g.id === open, say: `Gate ${g.name}, ${g.terminal}, ${g.kind === 'theirs' ? airlineOf(world, g.holder).name : STATES[g.kind]}` })));
  }
  function drawList() {
    const every = all().sort(inOrder), spot = new Map(every.map((g, i) => [g.id, i])), found = every.filter(right), sizes = Object.keys(world.gates.sizes), columns = [['name', 'Gate', (g) => g.name], ...(terminals > 1 ? [['place', 'Terminal', (g) => spot.get(g.id)]] : []), ['who', 'Who Has It', (g) => `${Object.keys(STATES).indexOf(g.kind)} ${g.kind === 'theirs' ? airlineOf(world, g.holder).name : ''}`], ['flights', 'Used For', (g) => FLIGHTS[flightsOf(g)]], ['size', 'Fits Up To', (g) => sizes.indexOf(g.size)], ...(rents ? [['rent', 'Rent a Week', (g) => rent(g) ?? 0]] : [])];
    const of = columns.find(([key]) => key === view.by)?.[2] ?? ((g) => spot.get(g.id)), way = view.down ? -1 : 1, sorted = [...found].sort((p, q) => { const [x, y] = [of(p), of(q)]; return (typeof x === 'string' ? x.localeCompare(y, undefined, { numeric: true }) : x - y) * way || inOrder(p, q); }), shown = sorted.slice(0, view.pages * page.boardRows), name = (g) => `<button type="button" class="row-button" data-gate="${esc(g.id)}">Gate ${esc(g.name)}</button>`, money = (g) => (rent(g) === null ? '<span class="dim">-</span>' : fmt.money(rent(g))), guess = (g) => (g.guessed ? ' <span class="dim">Estimate</span>' : '');
    box.querySelector('[data-count]').textContent = found.length === every.length ? '' : `${fmt.whole(found.length)} of ${fmt.count(every.length, 'Gate', 'Gates')}`;
    box.querySelector('[data-list]').innerHTML = !found.length ? '<p class="empty"><b>No Gate Like That</b>Change what you are looking for.</p>' : `${isPhone()
      ? `<ul class="near-phone gates-phone">${shown.map((g) => `<li>${dot(g.kind)}<div>${name(g)}<small>${[terminals > 1 && esc(g.terminal), `Up to ${page.gateFitsShort[g.size]}`].filter(Boolean).join(', ')}${guess(g)}</small></div><div><b>${rent(g) === null ? (g.kind === 'theirs' ? esc(airlineOf(world, g.holder).name) : STATES[g.kind]) : money(g)}</b><small>${rent(g) === null ? FLIGHTS[flightsOf(g)] : g.kind === 'theirs' ? esc(airlineOf(world, g.holder).name) : STATES[g.kind]}</small></div></li>`).join('')}</ul>`
      : `<table class="ports gates-list"><thead><tr>${columns.map(([key, title]) => `<th scope="col" class="${key === 'rent' ? 'num' : ''}" aria-sort="${key === view.by ? (view.down ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${key}">${title}${icon('chevron-right')}</button></th>`).join('')}</tr></thead><tbody>${shown.map((g) => `<tr class="${g.lease ? 'is-own' : ''}"><td>${name(g)}${guess(g)}</td>${terminals > 1 ? `<td>${esc(g.terminal)}</td>` : ''}<td><span class="gates-who">${who(g)}</span></td><td>${FLIGHTS[flightsOf(g)]}</td><td>${big(g)}</td>${rents ? `<td class="num">${money(g)}</td>` : ''}</tr>`).join('')}</tbody></table>`}
      ${sorted.length > shown.length ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span>${fmt.whole(shown.length)} of ${fmt.whole(sorted.length)}</span></p>` : ''}`;
  }

  // One gate, with the one thing to do about it.
  function oneGate(g) {
    const { save } = ctx, plan = gatePlan(world, save, iata, refMonday(ctx.now()) * DAY), flown = [...new Map(save.fleet.map((x) => { const { craft } = planFor(world, x, save); return [craft.name, craft]; })).values()], ok = flown.filter((c) => fits(world, g, sizeFor(world, world.aircraftTypes.types.find((t) => t.id === c.type).wingspanM))), least = minimumUse(world, save, iata), estimate = g.guessed || about?.guessed?.includes('size');
    const facts = [['Who Has It', `<span class="gates-who">${who(g)}</span>`], ['Used For', FLIGHTS[flightsOf(g)]], ['Fits Up To', `${big(g)}<small>${wings(g.size)}${estimate ? ', Our Estimate' : ''}</small>`], ...(boards[g.boarding] ? [['Boarding', boards[g.boarding]]] : []), ...(flown.length ? [['Your Aircraft', ok.length === flown.length ? 'All of Them Fit' : ok.length ? ok.map((c) => esc(c.name)).join(', ') : 'None Fit']] : []), ...(rent(g) === null ? [] : [['Rent', `${fmt.money(rent(g))} a Week`]])];
    let end = '';
    if (g.lease) {
      const back = refundable(world, g.lease, ctx.now()); facts.push(['Your Stops', `${fmt.whole(gateUse(world, plan, g.id).turns)} a Week`], ['Used', `${fmt.percent(useOf(world, save, plan, g.lease))} of the Day${least ? `<small>At Least ${fmt.percent(least)}</small>` : ''}`]);
      end = `${g.kind === 'short' ? `<p>${pill('At Risk', 'is-warn')} Used too little. Without more stops the airport takes it back.</p>` : ''}${ask === 'leave' ? `<p>${back ? 'You rented it moments ago, so you get the first week back.' : 'The week you have paid for isn’t paid back.'}</p><p class="actions"><button type="button" class="button" data-keep>Keep It</button><button type="button" class="button is-main" data-leave="${g.lease.id}">Yes, Give It Up</button></p>` : `<p class="actions"><button type="button" class="button" data-ask="leave">Give Up${back ? ' and Get It Back' : ''}</button></p>`}`;
    } else if (g.kind === 'offered' && !station()) {
      end = ask === 'station' ? askStation(ctx, a) : '<p>You need a station here before you can rent a gate.</p><p class="actions"><button type="button" class="button is-main" data-ask="station">Open Station</button></p>';
    } else if (g.kind === 'offered') {
      const home = save.flights.filter((f) => f.landed && carries(f) && !f.abroad && (f.from === iata || f.to === iata) && f.landsAt > ctx.now() - WEEK.length * DAY), need = home.length ? turnsToPay(world, g, sum(home, (f) => f.sold) / home.length) : null, left = plan.filter((t) => !t.abroad && !t.own).length, most = mostGates(world, save, iata), no = gatesHeld(save, iata) >= most ? `You have ${fmt.count(most, 'gate', 'gates')} here, the most one player can rent at this airport.` : flown.length && !ok.length ? 'None of your aircraft fit.' : rent(g) > save.cash ? 'You do not have enough cash.' : '';
      end = `<p>Your own gate means no waiting, so people pay about ${fmt.money(world.gates.worth)} more at each end of a flight inside the country.${need === null ? '' : ` It needs about ${fmt.whole(need)} stops a week to pay for itself, and you have ${fmt.whole(left)} on shared gates.`}${least ? ` It has to be used at least ${fmt.percent(least)} of the day, or the airport takes it back.` : ''}${inShared(save) ? ` Nobody else can rent it while it is yours. One player can rent up to ${fmt.count(most, 'gate', 'gates')} here.` : ''}</p>
        <p class="hint">${no || `The first week is paid now. Change your mind within ${fmt.whole(world.gates.refundMinutes)} minutes and you get it back. What a gate costs, and is worth, are our estimates.`}</p><p class="actions"><button type="button" class="button is-main" data-rent="${esc(g.id)}" ${no ? 'disabled' : ''}>Rent Gate ${esc(g.name)}</button></p>`;
    } else if (g.held) end = '<p>Only this airline uses the terminal.</p>'; else if (g.kind === 'theirs' && inShared(save)) end = '<p>Only this airline can use the gate. You can rent it once they give it up.</p>'; else if (g.kind === 'theirs') end = station() ? `<p class="actions"><a class="button" href="#gate-deals">Share, Take Over or Swap${icon('chevron-right')}</a></p>` : '<p>Once you have a station here, you can ask to share it, take it over or swap.</p>'; else end = '<p>Any airline can be given this gate. Your flights get one by themselves.</p>';
    return `<header><div><h2 id="gate-title">Gate ${esc(g.name)}</h2>${terminals > 1 ? `<p>${esc(g.terminal)}</p>` : ''}</div><button type="button" data-close aria-label="Close">${icon('x')}</button></header><dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>${end}`;
  }
  const popup = () => box.querySelector('.gates-box');
  function show(id) { const g = all().find((x) => x.id === id); if (!g) return; open = id; popup().innerHTML = oneGate(g); drawMap(); if (!popup().open) popup().showModal(); }
  const PROBLEMS = { cash: 'You do not have enough cash.', gone: 'That gate has gone.', most: 'You have as many gates here as one player can rent.', lent: 'Another airline is using that gate. End the deal first.' };
  function run(change, done) { const { problem, answer } = ctx.act('gates', change); ask = null; popup().close(); frame(); drawMap(); drawList(); ctx.notice(problem ? PROBLEMS[problem.kind] ?? 'That could not be done.' : done(answer)); }

  // Among real players a gate is written down as yours before it is paid for.
  async function rentIt(id) {
    const x = { at: iata, gate: id }, rentNow = () => run((mine, save, out) => { const done = rentGate(world, save, mine, out, x); if (done.problem) ctx.sharedGates?.giveBack(x); return done; }, (a) => `Gate ${a.gate.name} is yours from now on.`); if (!ctx.sharedGates || !inShared(ctx.save)) { rentNow(); return; }
    const button = popup().querySelector('[data-rent]'), says = popup().querySelector('.hint'); button.disabled = true; let got; try { got = await ctx.sharedGates.take(x); } catch (error) { if (button.isConnected) { button.disabled = false; says.textContent = error.message; } return; }
    if (!box.isConnected) { if (got) ctx.sharedGates.giveBack(x); return; }
    if (got) rentNow(); else { popup().close(); frame(); drawMap(); drawList(); ctx.notice('Another player has just rented that gate. Choose another one.'); }
  }
  box.addEventListener('click', (e) => {
    if (e.target === popup()) { popup().close(); return; } const d = e.target.closest('button')?.dataset; if (!d) return; const back = (s) => box.querySelector(s)?.focus({ preventScroll: true });
    if (d.only) { view.only = d.only; view.pages = 1; box.querySelectorAll('[data-only]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.only === d.only))); drawMap(); drawList(); }
    else if (d.sort) { view.down = view.by === d.sort ? !view.down : d.sort === 'rent'; view.by = d.sort; drawList(); back(`[data-sort="${d.sort}"]`); } else if (d.more !== undefined) { view.pages += 1; drawList(); }
    else if (d.gate) { ask = null; show(d.gate); } else if (d.close !== undefined) popup().close(); else if (d.ask) { ask = d.ask; show(open); popup().querySelector('.actions button')?.focus(); } else if (d.keep !== undefined) { ask = null; show(open); popup().querySelector('.actions button')?.focus(); }
    else if (d.open !== undefined) { const problem = openHere(ctx, a); ask = null; if (problem) popup().close(); else { opened(); show(open); } popup().querySelector('.actions button')?.focus(); }
    else if (d.rent) rentIt(d.rent); else if (d.leave) run((mine, save, out) => { const done = leaveGate(world, save, mine, out, Number(d.leave)); if (!done.problem && inShared(save)) ctx.sharedGates?.giveBack({ at: iata, gate: done.gate.gate }); return done; }, (x) => (x.back ? 'You gave the gate up and got the rent back.' : 'You gave the gate up.'));
  });
  box.addEventListener('change', (e) => { const set = { 'gates-size': 'size', 'gates-flights': 'flights' }[e.target.id]; if (!set) return; view[set] = e.target.value; view.pages = 1; drawMap(); drawList(); });
  box.classList.add('gates-card'); frame(); popup().addEventListener('close', () => { const last = open; open = null; ask = null; drawMap(); (map?.node.contains(document.activeElement) ? null : box.querySelector(`.row-button[data-gate="${CSS.escape(last ?? '')}"]`))?.focus({ preventScroll: true }); });
  ctx.relayout = drawList; drawMap(); drawList(); if (open) show(open);
}
