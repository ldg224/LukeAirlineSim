// Freight in the holds of the airline's flights: what each route charges, what is booked, and who else carries it.
import { esc, pill, placeName, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { airportOf, routeId, isAbroad } from '../../sim/demand.js';
import { DAY } from '../../sim/clock.js';
import { airlinesOn, airlineOf } from '../../sim/airlines.js';
import { outlook } from '../../sim/network.js';
import { craftOf } from '../../sim/fleet.js';
import { weekByRoute } from '../../sim/routes.js';
import { freightByRoute, freightOn, wantedAWeek, freightShare, usualRate, bookedShare, rateShare } from '../../sim/cargo.js';

export const styles = ['cargo.tokens', 'cargo'];
// The two airports being looked up. They last while the game is open.
let kept = null;

export function show(root, ctx) {
  const { world, fmt, fig } = ctx, { cargo: rules } = world, city = (iata) => esc(placeName(airportOf(world, iata))), nameOf = (r) => r.ends.map(city).join(' to '), labelOf = (iata) => `${placeName(airportOf(world, iata))} (${iata})`, places = world.airports.map((a) => a.iata).sort((a, b) => labelOf(a).localeCompare(labelOf(b)));
  const tonnes = (kg) => `${fmt.one(kg / 1000)} t`, kilos = (kg) => `${fmt.whole(Math.round(kg))} kg`, each = (rate) => `${fmt.cents(rate)} a kg`, meter = (v) => `<span class="meter ${v >= rules.nearlyFull ? 'is-good' : ''}"><i style="--v:${Math.min(1, v)}"></i></span>`, percent = (v) => `${v > 0 ? '+' : ''}${fmt.whole(v)}%`;
  const weeks = () => weekByRoute(world, ctx.save, ctx.now()); let rows = freightByRoute(world, ctx.save, weeks()).sort((a, b) => b.kg - a.kg), base = rows.length ? weeks() : [];
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, from: rows[0]?.route.ends[0] ?? ctx.save.airline.home, to: rows[0]?.route.ends[1] ?? '' };

  function strip() {
    const sum = (k) => rows.reduce((n, r) => n + r[k], 0), room = sum('room'), shown = [['Freight a Week', fig(fmt.whole(Math.round(sum('kg') / 1000))), 'Tonnes'], ['Space Filled', fig(fmt.percent(room ? sum('kg') / room : 0)), `Of ${tonnes(room)} After Bags`], ['Freight Sales', fig(fmt.money(Math.round(sum('sales')))), 'A Week'], ['After Handling', fig(fmt.money(Math.round(sum('profit')))), 'A Week']];
    return shown.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('');
  }
  // What a route would earn at some other rate, to say if this one is far off.
  function sells(r) { const full = r.room ? r.kg / r.room : 0; return r.room < 1 ? pill('No Room', 'is-warn') : r.asked > r.room ? pill('Full', 'is-good') : full < rules.mostlyEmpty ? pill('Mostly Empty', 'is-warn') : '<span class="dim">Some Room Left</span>'; }
  const numbers = (r) => `<span class="ca-fill"><b>${tonnes(r.kg)}</b>${meter(r.room ? r.kg / r.room : 0)}<small>of ${tonnes(r.room)} a week</small></span><span class="ca-how">${sells(r)}</span><span class="ca-share"><b>${fmt.percent(r.share)}</b><small>Our Share</small></span><span class="ca-money"><b>${fmt.money(Math.round(r.profit))}</b><small>a week</small></span>`;
  function rate(r) { const { least, most, step } = rules.rate, v = Math.round(rateShare(ctx.save, r.route.id) * 100), at = (x) => (x - least) / (most - least); return `<div class="fare"><span class="ca-rate" data-says><b>${each(r.rate)}</b> <small>${v === 100 ? 'Usual' : `${percent(v - 100)}`}</small></span><div class="rail"><input type="range" data-rate="${r.route.id}" min="${least}" max="${most}" step="${step}" value="${v}" style="--v:${at(v)}" aria-label="Freight rate, ${nameOf(r.route)}" aria-valuetext="${each(r.rate)}"><u style="--at:${at(100)}"></u></div></div>`; }
  function departures() {
    const now = ctx.now(), list = ctx.save.flights.filter((f) => f.seats && !f.left && f.leavesAt > now).sort((a, b) => a.leavesAt - b.leavesAt).slice(0, rules.departuresShown);
    return `<section class="card" data-next><header class="card-head"><div><h2>Next Departures</h2><p>Freight is booked late. It closes ${fmt.whole(rules.closesHours)} hours before a flight leaves.</p></div></header>${list.length ? `<ul class="ca-next">${list.map((f) => { const craft = craftOf(world, ctx.save.fleet.find((a) => a.id === f.aircraft)), x = freightOn(world, ctx.save, { craft, from: f.from, to: f.to, km: f.km, day: f.day }, outlook(world, ctx.save, f).sold), booked = Math.min(x.room, x.asked * bookedShare(world, f.leavesAt, now)), zone = airportOf(world, f.from).zone; return `<li><span><b>${city(f.from)} to ${city(f.to)}</b><small>${esc(ctx.save.airline.iata)}${f.number}. ${fmt.dayName(f.leavesAt, zone)} ${fmt.time(f.leavesAt, zone)}. ${esc(craft.name)}.</small></span><span class="ca-fill"><b>${kilos(booked)}</b>${meter(x.room ? booked / x.room : 0)}<small>of ${kilos(x.room)}</small></span><span class="ca-money"><b>${fmt.money(Math.round(x.sales))}</b><small>${kilos(x.kg)} Expected</small></span></li>`; }).join('')}</ul>` : '<p class="empty">No flights are due to leave.</p>'}</section>`;
  }
  function market() {
    const { from, to } = kept; if (!from || !to || from === to) return '<p class="empty">Choose two different airports.</p>';
    const id = routeId(from, to), want = wantedAWeek(world, from, to), usual = usualRate(world, want.km), others = airlinesOn(world, ctx.save, id, Math.floor(ctx.now() / DAY)), ours = freightShare(world, ctx.save, from, to), mine = ctx.save.timetables.flatMap((t) => t.legs).filter((x) => x.from === from && x.to === to).reduce((n, x) => n + x.days.length, 0), line = (airline, flights, price, share) => `<li><b>${named(airline)}</b><span>${fmt.whole(flights)}</span><span>${price}</span><b>${fmt.percent(share)}</b></li>`, offer = (x) => world.airlines.kinds[airlineOf(world, x.airline).kind].cargo, pull = (x) => x.flights * offer(x).quality * (offer(x).ratePercent / 100) ** -rules.ratePower, all = others.reduce((n, x) => n + pull(x), 0);
    return `<dl class="ca-facts"><div><dt>Freight Each Way</dt><dd>${tonnes(want.kg)}</dd><small>a week</small></div><div><dt>Distance</dt><dd>${fmt.km(Math.round(want.km))}</dd><small>${isAbroad(world, airportOf(world, from), airportOf(world, to)) ? 'Overseas' : 'Domestic'}</small></div><div><dt>Usual Rate</dt><dd>${each(usual)}</dd><small>before GST</small></div></dl>
      ${mine || others.length ? `<ul class="ca-who"><li class="is-head"><span>Airline</span><span>Flights a Week</span><span>Rate</span><span>Share</span></li>${mine ? line(ctx.save.airline, mine, each(usual * rateShare(ctx.save, id)), ours) : ''}${others.map((x) => line(airlineOf(world, x.airline), x.flights, each((usual * offer(x).ratePercent) / 100), ((1 - ours) * pull(x)) / all)).join('')}</ul>` : '<p class="empty">Nobody flies this route, so nothing is sent by air yet.</p>'}<p class="hint">One way, in a normal week. Our estimate.</p>`;
  }
  const field = (key, label) => `<div class="field"><label for="ca-${key}">${label}</label><input id="ca-${key}" list="ca-places" data-end-of="${key}" value="${kept[key] ? esc(labelOf(kept[key])) : ''}" autocomplete="off"></div>`;
  function draw() {
    const head = pageHead('Cargo', 'Freight goes in the hold with the bags. Full flights and extra bags leave less room for it.');
    root.innerHTML = `<div class="page ca-page">${head}${rows.length ? `<dl class="card strip ca-strip">${strip()}</dl><section class="card"><header class="card-head"><div><h2>Rates by Route</h2><p>A lower rate brings in more freight. ${fmt.cents(rules.handlingPerKg)} a kg goes on handling. The mark is the usual rate.</p></div></header><ul class="ca-routes">${rows.map((r) => `<li data-row="${r.route.id}"><span><b>${nameOf(r.route)}</b><small>${fmt.whole(r.flights)} Flights a Week</small></span>${rate(r)}${numbers(r)}</li>`).join('')}</ul></section>` : '<section class="card"><header class="card-head"><h2>No Freight Yet</h2></header><p class="empty">Every passenger flight carries some. Plan a route in the menu under Network, and set its freight rate here.</p></section>'}
      <div class="pair">${rows.length ? departures() : ''}<section class="card"><header class="card-head"><div><h2>Find Freight</h2><p>Look up any two airports before you fly between them.</p></div></header><div class="ca-find">${field('from', 'From')}${field('to', 'To')}<datalist id="ca-places">${places.map((x) => `<option value="${esc(labelOf(x))}"></option>`).join('')}</datalist></div><div data-market aria-live="polite">${market()}</div></section></div></div>`;
  }
  const $ = (s) => root.querySelector(s), withRate = (id, v) => { const rates = { ...ctx.save.cargo.rates }; if (v === 100) delete rates[id]; else rates[id] = v; return rates; };
  // While the slider moves only its own route is worked out again. Letting go saves the rate.
  function onInput(e) {
    const id = e.target.dataset.rate; if (!id) return; const v = Number(e.target.value), one = freightByRoute(world, { ...ctx.save, cargo: { ...ctx.save.cargo, rates: withRate(id, v) } }, base.filter((x) => x.route.id === id))[0], li = $(`[data-row="${id}"]`), { least, most } = rules.rate;
    e.target.style.setProperty('--v', (v - least) / (most - least)); e.target.setAttribute('aria-valuetext', each(one.rate)); li.querySelector('[data-says]').innerHTML = `<b>${each(one.rate)}</b> <small>${v === 100 ? 'Usual' : percent(v - 100)}</small>`;
    for (const old of [...li.children].slice(2)) old.remove(); li.insertAdjacentHTML('beforeend', numbers(one));
  }
  function onChange(e) {
    const { rate: id, endOf } = e.target.dataset;
    if (id) { const v = Number(e.target.value); ctx.act('cargo', (mine) => { mine.rates = withRate(id, v); }); rows = rows.map((r) => (r.route.id === id ? freightByRoute(world, ctx.save, base.filter((x) => x.route.id === id))[0] : r)); $('.ca-strip').innerHTML = strip(); $('[data-market]').innerHTML = market(); $('[data-next]').outerHTML = departures(); ctx.notice('Freight rate saved. Flights that have not left will use it.'); }
    if (endOf) { const text = e.target.value.trim().toLowerCase(), found = places.find((x) => x.toLowerCase() === text || labelOf(x).toLowerCase() === text) ?? places.find((x) => text && labelOf(x).toLowerCase().startsWith(text)); if (found) { kept[endOf] = found; e.target.value = labelOf(found); $('[data-market]').innerHTML = market(); } else ctx.notice('No airport has that name.'); }
  }
  root.addEventListener('input', onInput); root.addEventListener('change', onChange); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); };
}
