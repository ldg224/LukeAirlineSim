// Order New: every type still being made, then one type with its order beside it. #order-new is the list and #order-new/a220-300 is one type.
import { esc, icon, photo, pill, placeName, pageHead } from '../dom.js';
import { bindPicker, searchAirports } from '../picker.js';
import { distanceKm } from '../../sim/geo.js';
import { find } from '../../sim/cabin.js';
import { typeFacts } from '../../sim/fleet.js';
import { deliveriesOf, marketOf, newQuote, readyNow, stillMade } from '../../sim/aircraft-market.js';
import { checkRegistration, nextLetters, orderNew } from '../../sim/systems/orders.js';

export const styles = ['aircraft-market.tokens', 'aircraft-market'];
// What the list was last asked for, and the order being made for each type, kept while the player looks at other pages.
const asked = { words: '', body: '', to: null, sort: 'family' }, orders = new Map();
const SORTS = { family: ['Family', (a, b) => a.family.localeCompare(b.family) || a.typicalSeats - b.typicalSeats], seats: ['Most Seats', (a, b) => b.typicalSeats - a.typicalSeats], range: ['Longest Range', (a, b) => b.rangeKm - a.rangeKm], price: ['Lowest Price', (a, b) => a.price - b.price] };

export function show(root, ctx, id) {
  const { world } = ctx, types = world.aircraftTypes.types.filter((t) => stillMade(t) && world.cabin.starts.some((s) => s.aircraft === t.id)).map((t) => ({ ...t, price: marketOf(world, t.id).newPrice }));
  const type = types.find((t) => t.id === id); return type ? showType(root, ctx, type) : showList(root, ctx, types);
}
// "3 ready now, then 1 every 12 days"
function waitOf({ world, save, fmt, now }, type) {
  const ready = readyNow(world, save, type.id, now()), { days, gapDays } = deliveriesOf(world, save, type.id, 1, now()), every = `then 1 every ${fmt.count(gapDays, 'day', 'days')}`;
  return ready ? `${fmt.whole(ready)} ready now, ${every}` : `Next one ${fmt.date(days[0], ctxZone(world, save))}, ${every}`;
}
const ctxZone = (world, save) => world.airports.find((a) => a.iata === save.airline.home).zone;

function showList(root, ctx, types) {
  const { world, save, fmt, home } = ctx, bodies = Object.entries(world.orders.bodies).filter(([key]) => types.some((t) => t.body === key));
  const away = () => (asked.to ? distanceKm(home, find2(asked.to), world.astronomy) : 0), find2 = (iata) => world.airports.find((a) => a.iata === iata), farthest = Math.max(...types.map((t) => t.rangeKm));
  // Why a type can't fly the route being checked, if it can't.
  const cannot = (t) => { if (!asked.to) return ''; const to = find2(asked.to), long = (a) => Math.max(0, ...a.runways.map((r) => r.lengthM)); return away() > t.rangeKm ? `${fmt.km(away() - t.rangeKm)} too far` : [home, to].filter((a) => long(a) < t.runwayM).map((a) => `Runway at ${a.iata} is too short`)[0] ?? ''; };
  root.innerHTML = `<div class="page am">${pageHead('Order New', 'Aircraft straight from their maker, with the cabin you choose already fitted.')}
    ${save.orders.waiting.length ? `<section class="card"><header class="card-head"><h2>On Order</h2></header><ul class="am-waiting">${[...save.orders.waiting].sort((a, b) => a.dueAt - b.dueAt).map((w) => `<li><b>${esc(w.registration)}</b><span>${esc(typeFacts(world, w.type).name)}</span><span>${fmt.date(w.dueAt, home.zone)}</span></li>`).join('')}</ul></section>` : ''}
    <section class="card am-ask"><div class="picker search am-find">${icon('search')}<input type="search" data-words value="${esc(asked.words)}" placeholder="Find an aircraft" aria-label="Find an aircraft" autocomplete="off"></div>
      <div class="segment" role="group" aria-label="Size">${[['', { name: 'All' }], ...bodies].map(([key, b]) => `<button type="button" data-body="${key}">${esc(b.name)}</button>`).join('')}</div>
      <label class="field is-inline"><span>Sort By</span><select data-sort>${Object.entries(SORTS).map(([key, [name]]) => `<option value="${key}" ${key === asked.sort ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
      <div class="field is-inline am-route"><label for="am-to">Can It Fly from ${esc(home.iata)} To</label><div class="picker search">${icon('search')}<input id="am-to" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="am-to-list" aria-autocomplete="list" placeholder="Any airport" value="${asked.to ? esc(placeName(find2(asked.to))) : ''}"><ul id="am-to-list" role="listbox" aria-label="Airports" hidden></ul></div><span class="dim" data-away></span></div></section>
    <div class="am-families" data-list></div></div>`;
  const $ = (s) => root.querySelector(s);
  const row = (t) => { const no = cannot(t), rent = newQuote(world, { type: t.id, count: 1, finance: 'lease', years: world.orders.leaseNew.usual }).weekly;
    return `<li class="${no ? 'is-out' : ''}"><a href="#order-new/${esc(t.id)}"><span class="am-name"><b>${esc(t.name)}</b><small>${no ? `<span class="bad">${esc(no)}</span>` : `${fmt.whole(t.typicalSeats)} seats, up to ${fmt.whole(t.mostSeats)}`}</small></span>
      <span class="am-range"><span class="meter"><i style="--v:${t.rangeKm / farthest}"></i></span><small>${fmt.km(t.rangeKm)}</small></span><span class="am-runway"><b>${fmt.m(t.runwayM)}</b><small>Runway</small></span><span class="am-fuel"><b>${fmt.one(t.fuelKgPerKm)} kg</b><small>Fuel a km</small></span>
      <span class="am-money"><b>${fmt.money(rent)}</b><small>a week</small></span><span class="am-money"><b>${fmt.money(t.price)}</b><small>to buy</small></span></a></li>`; };
  function draw() {
    const words = asked.words.trim().toLowerCase(), list = types.filter((t) => (!asked.body || t.body === asked.body) && words.split(/\s+/).every((w) => `${t.name} ${t.maker} ${t.family}`.toLowerCase().includes(w))).sort(SORTS[asked.sort][1]);
    // In family order each family is together under its photo. In any other order it is one plain list.
    const groups = asked.sort === 'family' ? [...new Set(list.map((t) => t.family))].map((f) => list.filter((t) => t.family === f)) : list.length ? [list] : [];
    root.querySelectorAll('[data-body]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.body === asked.body))); $('[data-away]').textContent = asked.to ? fmt.km(away()) : '';
    $('[data-list]').innerHTML = groups.map((some) => { const shot = asked.sort === 'family' && some.map((t) => typeFacts(world, t.id).photo).find(Boolean);
      return `<section class="card am-family">${asked.sort === 'family' ? `<header>${shot ? `<img src="${esc(world.photos[shot].file)}" alt="" style="--focus:${esc(world.photos[shot].focus ?? 'center')}">` : ''}<div><h2>${esc(some[0].family)}</h2><p class="dim">${esc(some[0].maker)}</p><p class="dim">${waitOf(ctx, some[0])}</p></div></header>` : ''}<ul>${some.map(row).join('')}</ul></section>`; }).join('') || '<section class="card"><p class="empty am-none"><b>No Aircraft Match</b>Try another size or word.</p></section>';
  }
  $('[data-words]').oninput = (e) => { asked.words = e.target.value; draw(); }; $('[data-sort]').onchange = (e) => { asked.sort = e.target.value; draw(); };
  root.querySelectorAll('[data-body]').forEach((b) => { b.onclick = () => { asked.body = b.dataset.body; draw(); }; });
  bindPicker($('#am-to'), $('#am-to-list'), { find: (text) => searchAirports(world, text), nothing: 'No airport found. Try a city or an airport code.', onType: () => { if (!$('#am-to').value && asked.to) { asked.to = null; draw(); } }, onPick: (x) => { asked.to = x.value === home ? null : x.value.iata; $('#am-to').value = asked.to ? placeName(x.value) : ''; draw(); } });
  draw();
}

function showType(root, ctx, type) {
  const { world, save, fmt, home, planOf } = ctx, rules = world.orders, facts = typeFacts(world, type.id), { engines } = marketOf(world, type.id), zone = home.zone, prefix = world.registrations.prefixes[home.country];
  const cabins = [...save.cabins.filter((d) => d.aircraft === type.id).map((d) => [`mine-${d.id}`, d]), ...world.cabin.starts.filter((s) => s.aircraft === type.id).map((s) => [s.id, s])].filter(([, d]) => !planOf(d).problems.length);
  const kept = orders.get(type.id), want = kept && cabins.some(([key]) => key === kept.cabin) ? kept : { finance: 'lease', years: rules.leaseNew.usual, engines: engines[0], cabin: cabins[0]?.[0], count: 1 }; orders.set(type.id, want);
  let letters = nextLetters(world, save); const design = () => cabins.find(([key]) => key === want.cabin)[1], ask = () => ({ type: type.id, count: want.count, finance: want.finance, years: want.years, design: design(), engines: want.engines, letters });
  const tile = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`, line = (name, value, look = '') => `<tr class="${look}"><th scope="row">${name}</th><td>${value}</td></tr>`, choice = (name, value, on, title, note, price = '') => `<label class="am-choice"><input type="radio" name="${name}" value="${esc(value)}" ${on ? 'checked' : ''}><b>${esc(title)}</b><b>${price}</b><small>${note}</small></label>`;
  const mix = (d) => planOf(d).cabins.map((c, i) => `${fmt.whole(c.seats)} ${find(world.cabin.classes, d.cabins[i].class).name}`).join(', '), leaseOne = () => newQuote(world, { type: type.id, count: 1, finance: 'lease', years: want.years }), buyOne = newQuote(world, { type: type.id, count: 1, finance: 'buy' });
  root.innerHTML = `<div class="page am"><a class="am-back" href="#order-new">${icon('arrow-left')}All New Aircraft</a><div class="am-order"><div class="am-build">
    <section class="card am-top ${facts.photo ? '' : 'is-plain'}">${facts.photo ? photo(world.photos[facts.photo], 'am-photo') : ''}<div class="am-title"><h1>${esc(type.name)}</h1><p class="dim">${waitOf(ctx, type)}</p>
      <dl class="am-tiles">${tile('Seats', `${fmt.whole(type.typicalSeats)} to ${fmt.whole(type.mostSeats)}`)}${tile('Range', fmt.km(type.rangeKm))}${tile('Runway', fmt.m(type.runwayM))}${tile('Cruise', `${fmt.whole(type.cruiseKmh)} km/h`)}${tile('Fuel a Km', `${fmt.one(type.fuelKgPerKm)} kg`)}${tile('Pilots', fmt.whole(type.crewPilots))}</dl></div></section>
    <section class="card am-step"><h2>Lease or Buy</h2><div class="am-choices is-pair" data-finance></div><div class="field am-years" data-years><label for="years">Lease Length <b></b></label><input id="years" type="range" min="0" max="${rules.leaseNew.years.length - 1}" value="${rules.leaseNew.years.indexOf(want.years)}"><small class="dim">A longer lease has a lower rent, but leaving early costs up to ${fmt.count(rules.breakWeeks, 'week', 'weeks')} of rent.</small></div></section>
    ${engines.length > 1 ? `<section class="card am-step"><h2>Engines</h2><div class="am-choices is-pair">${engines.map((e) => choice('engines', e, e === want.engines, e, 'Included in the price')).join('')}</div></section>` : ''}
    <section class="card am-step"><h2>Cabin</h2><p class="dim">Fitted before delivery. Cabins you design for this aircraft appear here too.</p><div class="am-choices">${cabins.map(([key, d]) => choice('cabin', key, key === want.cabin, d.name, `${fmt.whole(planOf(d).seats)} seats: ${esc(mix(d))}`, fmt.money(newQuote(world, { type: type.id, count: 1, finance: 'buy', design: d }, save.seats.store).fitting))).join('')}</div><div data-plan></div></section></div>
    <aside class="card am-sum"><h2>Your Order</h2><div class="field"><label for="count">How Many</label><div class="stepper"><button type="button" data-step="-1" aria-label="One fewer">${icon('minus')}</button><input id="count" type="number" min="1" max="${rules.mostAtOnce}" value="${want.count}"><button type="button" data-step="1" aria-label="One more">${icon('add')}</button></div><small class="dim">${rules.discounts.map(([from, off]) => `${fmt.whole(from)} or more: ${fmt.percent(off)} off`).join('<br>')}</small></div>
      <div class="field"><label for="letters">First Registration</label><div class="reg"><span>${esc(prefix)}</span><input id="letters" maxlength="${world.registrations.letters}" autocomplete="off" spellcheck="false" value="${esc(letters)}" aria-describedby="am-problem"></div></div>
      <table class="facts am-lines"><tbody data-lines></tbody></table><h3>Delivery</h3><ol class="am-days" data-days></ol><p class="problem" id="am-problem" role="alert"></p><button type="button" class="button is-main" data-go></button><p class="hint" data-hint></p><p class="hint">Prices are estimates made from published lists and valuations.</p></aside></div></div>`;
  const $ = (s) => root.querySelector(s), problem = $('#am-problem');
  function draw() {
    const q = newQuote(world, ask(), save.seats.store), { days } = deliveriesOf(world, save, type.id, want.count, ctx.now()), short = q.dueNow - save.cash, lease = want.finance === 'lease', many = want.count > 1;
    $('[data-finance]').innerHTML = choice('finance', 'lease', lease, 'Lease', `${fmt.count(rules.leaseNew.depositWeeks, 'week', 'weeks')} of rent as a deposit, which you get back`, `${fmt.money(leaseOne().weekly)} a week`) + choice('finance', 'buy', !lease, 'Buy', 'No rent, and you can sell it later', fmt.money(buyOne.each));
    $('[data-years]').hidden = !lease; $('[data-years] b').textContent = fmt.count(want.years, 'Year', 'Years'); $('[data-plan]').innerHTML = ctx.cabinPlan(design());
    $('[data-lines]').innerHTML = (lease ? line('Rent a Week', fmt.money(q.weekly * want.count)) + line('Deposit', fmt.money(q.deposit * want.count)) : line('Aircraft', fmt.money(q.price * want.count)) + (q.off ? line('Discount', `−${fmt.money((q.price - q.each) * want.count)}`, 'good') : '')) + line('Cabin', fmt.money(q.fitting)) + (q.stored ? line('From Your Storage', `${fmt.count(q.stored, 'seat', 'seats')}, saving ${fmt.money(q.saved)}`) : '') + line('Pay Now', fmt.money(q.dueNow), 'am-total') + (lease ? line('Rent for the Whole Lease', fmt.money(q.whole * want.count)) : '');
    $('[data-days]').innerHTML = days.map((d) => `<li>${d <= ctx.now() ? 'Ready Now' : fmt.date(d, zone)}</li>`).join('');
    $('[data-go]').textContent = `${lease ? 'Lease' : 'Buy'} ${many ? `${fmt.whole(want.count)} Aircraft` : 'Aircraft'}`; $('[data-go]').disabled = short > 0; $('[data-hint]').textContent = short > 0 ? `You are ${fmt.money(short)} short.` : many ? 'The others get the next free registrations.' : '';
    root.querySelectorAll('[data-step]').forEach((b) => { const next = want.count + Number(b.dataset.step); b.disabled = next < 1 || next > rules.mostAtOnce; });
  }
  root.onchange = (e) => { const { name, value } = e.target; if (['finance', 'engines', 'cabin'].includes(name)) { want[name] = value; draw(); if (name === 'finance') $(`[name="finance"][value="${value}"]`).focus({ preventScroll: true }); } };
  $('#years').oninput = (e) => { want.years = rules.leaseNew.years[e.target.value]; draw(); };
  const setCount = (n) => { want.count = Math.min(rules.mostAtOnce, Math.max(1, Math.round(n) || 1)); $('#count').value = want.count; draw(); };
  $('#count').onchange = (e) => setCount(Number(e.target.value)); root.querySelectorAll('[data-step]').forEach((b) => { b.onclick = () => setCount(want.count + Number(b.dataset.step)); });
  const box = $('#letters'); box.oninput = () => { letters = box.value = box.value.toUpperCase().replace(/[^A-Z]/g, ''); problem.textContent = ''; box.setAttribute('aria-invalid', 'false'); };
  $('[data-go]').onclick = () => {
    const wrong = checkRegistration(world, save, letters); problem.textContent = wrong; box.setAttribute('aria-invalid', String(Boolean(wrong))); if (wrong) { box.focus(); return; }
    let made = null; const done = ctx.act('orders', (_, mine, out) => { const result = orderNew(world, mine, out, ask(), ctx.now()); made = result.made; return result; });
    if (done.problem) { problem.textContent = done.problem.text ?? (done.problem.kind === 'cash' ? `You are ${fmt.money(done.problem.short)} short.` : 'This order could not be placed. Choose again, then try once more.'); return; }
    want.count = 1; const here = made.filter((m) => !m.dueAt).length; ctx.notice(here === made.length ? `${made.map((m) => m.registration).join(', ')} ${here > 1 ? 'are' : 'is'} at ${placeName(home)}, ready to fly.` : `Ordered. ${here ? `${fmt.whole(here)} ready now, and the` : 'The'} rest arrive${here ? '' : 's'} by ${fmt.date(made.at(-1).dueAt, zone)}.`); ctx.go('#order-new');
  };
  draw(); return () => { root.onchange = null; };
}
