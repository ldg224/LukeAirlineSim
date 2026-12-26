// Sharing gates for some hours of every day: other airlines' gates our flights may use, and airlines that pay to use ours. Renting a gate from the airport is on Stations.
import { esc, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { dealParts } from '../deals.js';
import { airlineOf, airlinesAt } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { DAY } from '../../sim/clock.js';
import { othersGates, gatePlan, gateUse, ownShare, turnsAt, fits } from '../../sim/gates.js';
import { refMonday } from '../../sim/timetable.js';
import { chanceOf, chanceWord, dealsOf, gatePrice } from '../../sim/partnerships.js';
import { weekByRoute } from '../../sim/routes.js';

export const styles = ['partners.tokens', 'partners'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt } = ctx, { gates: rules, shown } = world.partnerships, part = dealParts(root, ctx, draw), { city, row } = part, clock = (h) => `${String(h).padStart(2, '0')}:00`, monday = () => refMonday(ctx.now()) * DAY, BOARD = { bridge: 'Bridge', bus: 'Bus', walk: 'Walk Out' };
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, chosen: null, start: rules.startAt, length: rules.lengths[0] };
  const taken = (airport, gate) => dealsOf(ctx.save, 'gate').some((d) => !d.lent && d.airport === airport && d.gate === gate);
  // Everything that could be asked for: their gates where we stop, then ours with the airlines that fly there.
  function offers() {
    const at = [...new Set(ctx.save.routes.flatMap((r) => r.ends))], day = part.day();
    const theirs = at.flatMap((iata) => { const gates = othersGates(world, iata); if (!gates.length) return []; const ours = turnsAt(world, ctx.save, iata, monday()).filter((t) => !t.abroad); return gates.filter((g) => !taken(iata, g.id) && ours.some((t) => fits(world, g, t.size))).map((g) => ({ kind: 'gate', airline: g.airline, airport: iata, gate: g.id, rent: g.weekly, free: g.freeHoursADay, boarding: g.boarding })); });
    const mine = ctx.save.gates.list.flatMap((x) => { const { freeHoursADay } = gateUse(world, gatePlan(world, ctx.save, x.at, monday()), x.gate), { country } = airportOf(world, x.at); return airlinesAt(world, ctx.save, x.at, day).filter((a) => a.routes.some((r) => r.route.split('-').every((c) => airportOf(world, c).country === country))).slice(0, shown).map((a) => ({ kind: 'gate', lent: true, airline: a.airline, airport: x.at, gate: x.gate, rent: x.weekly, free: freeHoursADay })); });
    return [...theirs.sort((a, b) => b.free - a.free), ...mine];
  }
  let all = offers(); const keyOf = (x) => `${x.airline} ${x.airport} ${x.gate} ${x.lent ? 'lent' : ''}`, chosen = () => all.find((x) => keyOf(x) === kept.chosen);
  function ask() { const { free, rent, boarding, ...x } = chosen(), length = Math.min(kept.length, rules.latest - kept.start); return { ...x, hours: { from: clock(kept.start), until: clock(kept.start + length) }, weekly: gatePrice(world, rent, length, x.lent) }; }
  const profit = (save) => weekByRoute(world, save, ctx.now()).reduce((n, r) => n + r.week.profit, 0), withDeal = (d) => { const deals = [...part.mine().deals, { ...d, id: 0, since: 0 }], save = { ...ctx.save, partnerships: { ...ctx.save.partnerships, deals } }, share = ownShare(world, save, d.airport, ctx.now()); return { share, save: { ...save, gates: { ...save.gates, share: { ...save.gates.share, [d.airport]: share } } } }; };
  const lengths = () => rules.lengths.filter((n) => n <= chosen().free && kept.start + n <= rules.latest);
  function side() {
    const x = chosen(); if (!x) return '<p class="empty">Choose a gate to see what the deal would bring.</p>';
    const can = lengths(); if (can.length && !can.includes(kept.length)) kept.length = can.at(-1);
    const a = ask(), { share, save } = withDeal(a), change = Math.round(profit(save) - profit(ctx.save)), starts = Array.from({ length: rules.latest - rules.earliest - rules.lengths[0] + 1 }, (_, i) => rules.earliest + i), late = !can.length;
    return `<h2>${named(airlineOf(world, x.airline))}</h2>${part.chance(chanceOf(world, ctx.save, { ...a, day: part.day() }))}
      <div class="pa-hours"><div class="field"><label for="pa-start">Every Day From</label><select id="pa-start">${starts.map((h) => `<option value="${h}" ${h === kept.start ? 'selected' : ''}>${clock(h)}</option>`).join('')}</select></div><div class="segment" role="group" aria-label="Hours a day">${rules.lengths.map((n) => `<button type="button" data-length="${n}" aria-pressed="${n === kept.length}" ${can.includes(n) ? '' : 'disabled'}>${fmt.whole(n)} Hours</button>`).join('')}</div></div>
      ${late ? `<p class="bad" role="status">${x.free < rules.lengths[0] ? 'This gate is hardly ever free.' : 'Choose an earlier start.'}</p>` : `<dl>${row('Gate', part.gateOf(x), `${a.hours.from} to ${a.hours.until}`)}${x.lent ? row('They Pay You', fmt.change(a.weekly), 'a week') : row('You Pay Them', fmt.money(a.weekly), 'a week')}${row('Stops at Your Own Gates', fmt.percent(share), `of your domestic stops, now ${fmt.percent(ctx.save.gates.share[x.airport] ?? 0)}`)}${row('Change in Flight Profit', fmt.change(change), 'a week, before the price above')}</dl>${part.send(a)}`}<p class="hint">Our estimate, for a normal week. The gate changes hands the day after they agree.</p>`;
  }
  const pick = (x) => { const { percent } = chanceOf(world, ctx.save, { ...x, day: part.day() }); return `<label class="pa-pick"><input type="radio" name="pa-gate" value="${esc(keyOf(x))}" ${kept.chosen === keyOf(x) ? 'checked' : ''}><span><b>${named(airlineOf(world, x.airline))}</b><small>${part.gateOf(x)}${BOARD[x.boarding] ? `. ${BOARD[x.boarding]}` : ''}</small></span><small>${x.lent ? chanceWord(world, percent) : `Free ${fmt.whole(x.free)} Hours a Day`}</small></label>`; };
  function draw() {
    all = offers(); const deals = dealsOf(ctx.save, 'gate'), theirs = all.filter((x) => !x.lent), mine = all.filter((x) => x.lent), rents = world.gates.airports.filter((a) => a.rents).map((a) => city(a.iata)).join(' and '), hours = (d) => `${d.hours.from} to ${d.hours.until}`, group = (title, text, list, empty) => `<section class="card"><header class="card-head"><div><h2>${title}</h2><p>${text}</p></div></header>${list.length ? `<div class="pa-picks">${list.map(pick).join('')}</div>` : `<p class="empty">${empty}</p>`}</section>`;
    root.innerHTML = `<div class="page pa-page">${pageHead('Gate Partnerships', 'Use another airline\'s gate for part of the day, or let others pay to use yours.')}
      ${deals.length ? `<section class="card"><header class="card-head"><h2>Your Gate Deals</h2></header><ul class="pa-list">${deals.map((d) => `<li><span><b>${named(airlineOf(world, d.airline))}</b><small>${d.lent ? 'They use yours' : 'You use theirs'}: ${part.gateOf(d)}</small></span><span><b>${hours(d)}</b><small>Every Day</small></span><span class="pa-money"><b>${fmt.change(d.lent ? d.weekly : -d.weekly)}</b><small>a week</small></span><span class="pa-end">${part.end(d.id)}</span></li>`).join('')}</ul></section>` : ''}
      ${part.waiting(['gate'], (a) => `${part.gateOf(a)}, ${hours(a)}`)}
      <div class="pa-build"><div class="pa-stack">${group('Gates You Could Use', 'Domestic gates your aircraft fit, at airports you fly to. Passengers pay a little more to use your own gate.', theirs, `None yet. Airlines hold their own domestic gates in ${rents}, so you need domestic flights there.`)}${group('Airlines That Could Use Yours', 'They fly from an airport where you rent a gate.', mine, 'You rent no gates. Rent one in the menu under Network, in Stations.')}</div><section class="card pa-side" data-side aria-live="polite">${side()}</section></div></div>`;
  }
  const $ = (s) => root.querySelector(s), again = () => { $('[data-side]').innerHTML = side(); };
  function onClick(e) { if (part.onEnd(e.target)) return; const n = Number(e.target.closest('[data-length]')?.dataset.length); if (n) { kept.length = n; again(); $(`[data-length="${n}"]`).focus(); } if (e.target.closest('[data-send]')) part.ask(ask()); }
  function onChange(e) { if (e.target.name === 'pa-gate') { kept.chosen = e.target.value; again(); } if (e.target.id === 'pa-start') { kept.start = Number(e.target.value); again(); $('#pa-start').focus(); } }
  root.addEventListener('click', onClick); root.addEventListener('change', onChange); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); };
}
