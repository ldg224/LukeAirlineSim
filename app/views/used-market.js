// Used Market: aircraft other airlines have finished with, to lease or buy. #used-market is the list and #used-market/<id> opens one aircraft.
import { esc, icon, photo, placeName, pageHead } from '../dom.js';
import { distanceKm } from '../../sim/geo.js';
import { find } from '../../sim/cabin.js';
import { usedOn, usedTerms } from '../../sim/aircraft-market.js';
import { checkRegistration, nextLetters, takeUsed } from '../../sim/systems/orders.js';

export const styles = ['aircraft-market.tokens', 'aircraft-market'];
const asked = { finance: 'lease', years: null, words: '', body: '', age: '', near: false, sort: 'type' }, unfolded = new Set();
const SORTS = { type: ['Type', (a, b) => a.facts.name.localeCompare(b.facts.name)], price: ['Lowest Price', null], age: ['Newest', (a, b) => a.years - b.years], condition: ['Best Condition', (a, b) => b.condition - a.condition], close: ['Closest', (a, b) => a.awayKm - b.awayKm] };

export function show(root, ctx, id) {
  const { world, save, fmt, home } = ctx, rules = world.orders; asked.years ??= rules.leaseUsed.usual;
  const at = (iata) => world.airports.find((a) => a.iata === iata), all = usedOn(world, save, ctx.now()).map((x) => ({ ...x, awayKm: distanceKm(at(x.at), home, world.astronomy) })), open = all.find((x) => x.id === id);
  const priceOf = (x) => (asked.finance === 'buy' ? x.value : usedTerms(world, x).find((t) => t.years === asked.years).weekly), years = (n) => (n < 1 ? 'Under 1 year' : fmt.count(Math.floor(n), 'year', 'years')), look = (x) => { const [good, fair] = rules.used.conditionLooks; return x.condition >= good ? 'is-good' : x.condition >= fair ? 'is-warn' : 'is-bad'; };
  const condition = (x) => `<span class="am-condition"><span class="meter ${look(x)}"><i style="--v:${x.condition}"></i></span><b>${fmt.percent(x.condition)}</b></span>`;
  return open ? showOne() : showList();

  function showList() {
    const bodies = Object.entries(rules.bodies).filter(([key]) => all.some((x) => x.facts.body === key)), near = all.filter((x) => x.awayKm <= rules.used.nearKm).length;
    root.innerHTML = `<div class="page am">${pageHead('Used Market', 'Aircraft other airlines have finished with. They cost less than new ones and are ready today.', `<div class="segment" role="group" aria-label="Lease or buy"><button type="button" data-finance="lease">Lease</button><button type="button" data-finance="buy">Buy</button></div>`)}
      ${id ? `<p class="problem-box">${icon('circle-alert')}<span>That aircraft is no longer for sale.</span></p>` : ''}
      <section class="card am-ask"><div class="picker search am-find">${icon('search')}<input type="search" data-words value="${esc(asked.words)}" placeholder="Find a type or place" aria-label="Find a type or place" autocomplete="off"></div>
        <div class="segment" role="group" aria-label="Size">${[['', { name: 'All' }], ...bodies].map(([key, b]) => `<button type="button" data-body="${key}">${esc(b.name)}</button>`).join('')}</div>
        <div class="field is-inline" data-term><span class="dim">Lease For</span><div class="segment" role="group" aria-label="Lease length">${rules.leaseUsed.terms.map((t) => `<button type="button" data-years="${t.years}">${fmt.count(t.years, 'Year', 'Years')}</button>`).join('')}</div></div>
        <label class="field is-inline"><span>Age</span><select data-age><option value="">Any</option>${rules.used.ages.map((n) => `<option value="${n}" ${String(n) === asked.age ? 'selected' : ''}>Up to ${fmt.count(n, 'Year', 'Years')}</option>`).join('')}</select></label>
        <label class="field is-inline"><span>Sort By</span><select data-sort>${Object.entries(SORTS).map(([key, [name]]) => `<option value="${key}" ${key === asked.sort ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
        <button type="button" class="button" data-near>Near ${esc(placeName(home))} <span>${fmt.whole(near)}</span></button></section>
      <p class="dim" data-count aria-live="polite"></p><section class="card am-used" data-list></section><p class="hint">These listings are invented for the game. Prices are estimates made from published valuations.</p></div>`;
    const $ = (s) => root.querySelector(s);
    const row = (x) => `<li><a href="#used-market/${esc(x.id)}"><span class="am-name"><b>${asked.sort === 'type' ? years(x.years) : esc(x.facts.name)}</b><small>${asked.sort === 'type' ? `Built ${fmt.date(x.built, 'UTC').split(' ').at(-1)}` : years(x.years)}</small></span>${condition(x)}<span class="am-at"><b>${esc(placeName(at(x.at)))}</b><small>${x.awayKm < 1 ? 'Your home airport' : `${fmt.km(x.awayKm)} away`}</small></span><span class="am-check"><b>${fmt.date(x.checkDue, 'UTC').split(' ').slice(-2).join(' ')}</b><small>Next big check</small></span><span class="am-money"><b>${fmt.money(priceOf(x))}</b><small>${asked.finance === 'buy' ? 'to buy' : 'a week'}</small></span></a></li>`;
    function draw() {
      const words = asked.words.trim().toLowerCase().split(/\s+/), list = all.filter((x) => (!asked.body || x.facts.body === asked.body) && (!asked.age || x.years <= Number(asked.age)) && (!asked.near || x.awayKm <= rules.used.nearKm) && words.every((w) => `${x.facts.name} ${placeName(at(x.at))} ${x.at}`.toLowerCase().includes(w))).sort(SORTS[asked.sort][1] ?? ((a, b) => priceOf(a) - priceOf(b)));
      for (const key of ['finance', 'body', 'years']) root.querySelectorAll(`[data-${key}]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[key] === String(asked[key])))); $('[data-near]').setAttribute('aria-pressed', String(asked.near)); $('[data-term]').hidden = asked.finance === 'buy';
      $('[data-count]').textContent = `${fmt.count(list.length, 'aircraft', 'aircraft')} on the market`;
      const groups = [...new Set(list.map((x) => x.type))].map((t) => list.filter((x) => x.type === t));
      $('[data-list]').innerHTML = !list.length ? '<p class="empty am-none"><b>No Aircraft Match</b>Try another size, age or word. New ones come up every day.</p>' : asked.sort !== 'type' ? `<ul>${list.map(row).join('')}</ul>`
        : groups.map((some) => { const shot = world.photos[some[0].facts.photo], ages = some.map((x) => x.years), best = Math.min(...some.map(priceOf)); return `<details data-type="${esc(some[0].type)}" ${unfolded.has(some[0].type) || groups.length === 1 ? 'open' : ''}><summary>${icon('chevron-right')}${shot ? `<img src="${esc(shot.file)}" alt="" style="--focus:${esc(shot.focus ?? 'center')}">` : '<span class="am-noshot"></span>'}<span class="am-name"><b>${esc(some[0].facts.name)}</b><small>${fmt.whole(some[0].facts.seats)} seats, ${fmt.km(some[0].facts.rangeKm)}</small></span><span class="am-many"><b>${fmt.whole(some.length)}</b><small>For ${asked.finance === 'buy' ? 'Sale' : 'Lease'}</small></span><span class="am-ages"><b>${some.length > 1 ? `${fmt.whole(Math.floor(Math.min(...ages)))} to ${fmt.whole(Math.floor(Math.max(...ages)))}` : fmt.whole(Math.floor(ages[0]))}</b><small>Years Old</small></span><span class="am-money"><b>${fmt.money(best)}</b><small>${some.length > 1 ? 'from' : asked.finance === 'buy' ? 'to buy' : 'a week'}</small></span></summary><ul>${some.sort((a, b) => a.years - b.years).map(row).join('')}</ul></details>`; }).join('');
      root.querySelectorAll('details').forEach((d) => { d.ontoggle = () => { if (d.open) unfolded.add(d.dataset.type); else unfolded.delete(d.dataset.type); }; });
    }
    $('[data-words]').oninput = (e) => { asked.words = e.target.value; draw(); }; $('[data-age]').onchange = (e) => { asked.age = e.target.value; draw(); }; $('[data-sort]').onchange = (e) => { asked.sort = e.target.value; draw(); }; $('[data-near]').onclick = () => { asked.near = !asked.near; draw(); };
    root.querySelectorAll('[data-finance], [data-body], [data-years]').forEach((b) => { b.onclick = () => { const { finance, body, years: long } = b.dataset; if (finance) asked.finance = finance; if (body !== undefined) asked.body = body; if (long) asked.years = Number(long); draw(); }; });
    draw();
  }

  function showOne() {
    const x = open, { facts } = x, spot = at(x.at), terms = usedTerms(world, x), prefix = world.registrations.prefixes[home.country], cabin = x.came ? find(world.cabin.starts, x.came) : null, far = x.awayKm > facts.rangeKm;
    const row = (name, value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`, choice = (value, on, title, note, price) => `<label class="am-choice"><input type="radio" name="term" value="${value}" ${on ? 'checked' : ''}><b>${title}</b><b>${price}</b><small>${note}</small></label>`; let pick = asked.finance === 'buy' ? 'buy' : String(asked.years);
    root.innerHTML = `<div class="page am"><a class="am-back" href="#used-market">${icon('arrow-left')}All Used Aircraft</a><div class="am-order"><div class="am-build"><section class="card am-top ${facts.photo ? '' : 'is-plain'}">${facts.photo ? photo(world.photos[facts.photo], 'am-photo') : ''}<div class="am-title"><h1>${esc(facts.name)}</h1><p class="dim">${years(x.years)} old, offered by ${esc(x.lessor)}</p>
        <table class="facts"><tbody>${row('Condition', condition(x))}${row('Flown', `${fmt.whole(x.hours)} hours, ${fmt.whole(x.cycles)} landings`)}${row('Next Big Check', fmt.date(x.checkDue, home.zone))}${row('Engines', esc(x.engines))}${row('Seats', x.offer ? esc(x.offer.layout) : `${fmt.whole(ctx.planOf(cabin).seats)}, ${esc(cabin.name)}`)}${row('Range', fmt.km(facts.rangeKm))}${row('Runway Needed', fmt.m(facts.runwayM))}${row('Parked At', `${esc(placeName(spot))} (${esc(spot.iata)})${far ? `<small class="bad">Too far to fly to ${esc(placeName(home))} in one go</small>` : ''}`)}</tbody></table></div></section>
        ${x.came ? `<section class="card am-step"><h2>Its Cabin</h2>${ctx.cabinPlan(cabin)}</section>` : ''}</div>
      <aside class="card am-sum"><h2>Lease or Buy</h2><div class="am-choices">${terms.map((t) => choice(t.years, pick === String(t.years), `Lease for ${fmt.count(t.years, 'Year', 'Years')}`, `${fmt.money(t.deposit)} deposit`, `${fmt.money(t.weekly)} a week`)).join('')}${choice('buy', pick === 'buy', 'Buy It', 'No rent, and you can sell it later', fmt.money(x.value))}</div>
        <div class="field"><label for="letters">Registration</label><div class="reg"><span>${esc(prefix)}</span><input id="letters" maxlength="${world.registrations.letters}" autocomplete="off" spellcheck="false" value="${esc(nextLetters(world, save))}" aria-describedby="am-problem"></div></div><p class="problem" id="am-problem" role="alert"></p><button type="button" class="button is-main" data-go></button><p class="hint" data-hint></p></aside></div></div>`;
    const $ = (s) => root.querySelector(s), box = $('#letters'), problem = $('#am-problem');
    const draw = () => { const due = pick === 'buy' ? x.value : terms.find((t) => String(t.years) === pick).deposit, short = due - save.cash; $('[data-go]').textContent = `${pick === 'buy' ? 'Buy' : 'Lease'} It for ${fmt.money(due)}`; $('[data-go]').disabled = short > 0; $('[data-hint]').textContent = short > 0 ? `You are ${fmt.money(short)} short.` : pick === 'buy' ? '' : 'You pay the deposit now. Rent starts with its first flight.'; };
    root.onchange = (e) => { if (e.target.name === 'term') { pick = e.target.value; draw(); } }; box.oninput = () => { box.value = box.value.toUpperCase().replace(/[^A-Z]/g, ''); problem.textContent = ''; box.setAttribute('aria-invalid', 'false'); };
    $('[data-go]').onclick = () => {
      const wrong = checkRegistration(world, save, box.value); problem.textContent = wrong; box.setAttribute('aria-invalid', String(Boolean(wrong))); if (wrong) { box.focus(); return; }
      let plane = null; const done = ctx.act('orders', (_, mine, out) => { const result = takeUsed(world, mine, out, { id: x.id, finance: pick === 'buy' ? 'buy' : 'lease', years: pick === 'buy' ? null : Number(pick), letters: box.value }, ctx.now()); plane = result.plane; return result; });
      if (done.problem) { problem.textContent = done.problem.text ?? (done.problem.kind === 'cash' ? `You are ${fmt.money(done.problem.short)} short.` : 'Someone else has taken this aircraft. Choose another one.'); return; }
      ctx.notice(`${plane.registration} is yours.`); ctx.go(`#aircraft/${plane.id}`);
    };
    draw(); return () => { root.onchange = null; };
  }
}
