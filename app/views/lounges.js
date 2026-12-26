// The airline's lounges, and the builder for a new one or a refit. #lounges is the list, #lounges/new the builder and #lounges/3 one that is already there.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { airportOf } from '../../sim/demand.js';
import { daysSince } from '../../sim/live.js';
import { weekByRoute } from '../../sim/routes.js';
import { flightsFrom } from '../../sim/marketing.js';
import { loungeFacts, guestsFor, qualityNow, weeklyCost, staffFor, refitCost, designOf, loungeFor } from '../../sim/lounges.js';
import { departuresFrom, buildLounge, refitLounge, closeLounge, admit } from '../../sim/systems/lounges.js';

export const styles = ['lounges.tokens', 'lounges'];
let kept = null;

export function show(root, ctx, id) {
  const { world, fmt, fig } = ctx, { lounges: rules } = world, classes = world.cabin.classes, today = () => daysSince(world, ctx.save, ctx.now()), city = (iata) => esc(placeName(airportOf(world, iata))), list = () => ctx.save.lounges.list, points = (v) => fmt.whole(Math.round(v));
  const flown = [...flightsFrom(ctx.save)].sort((a, b) => b[1] - a[1]).map(([iata]) => iata), days = (n) => fmt.count(n, 'Day', 'Days'), look = (v) => (v >= rules.goodFrom ? 'is-good' : v < rules.poorBelow ? 'is-bad' : ''), meter = (v) => `<span class="meter ${look(v)}"><i style="--v:${v / 100}"></i></span>`;
  const stateOf = (x) => { const f = loungeFacts(world, x); return { f, now: qualityNow(world, f.quality, { seats: f.seats, peak: x.peak, condition: x.condition }), bill: weeklyCost(world, f, x.guests) }; };

  function drawList() {
    const all = list(), open = all.filter((x) => x.open), sums = all.map((x) => ({ x, ...stateOf(x) })), mean = open.length ? sums.filter((s) => s.x.open).reduce((n, s) => n + s.now, 0) / open.length : 0, week = open.reduce((n, x) => n + x.guests, 0), cost = sums.filter((s) => s.x.open).reduce((n, s) => n + s.bill, 0), head = pageHead('Lounges', 'Somewhere to eat, work and rest before a flight. The people you let in will pay more to fly with you.', flown.length ? '<button type="button" class="button is-main" data-new>Build Lounge</button>' : '');
    if (!all.length) { root.innerHTML = `<div class="page">${head}<section class="card"><header class="card-head"><h2>No Lounges Yet</h2></header><p class="empty">${flown.length ? 'A lounge makes more people want your front cabins, so it suits airports with many of your flights. It earns most when you raise those fares too.' : 'You can build one at any airport you have flights from. Plan the first flights in Routes, in the menu under Network.'}</p></section></div>`; return; }
    const strip = [['Lounges Open', fig(fmt.whole(open.length)), all.length > open.length ? `${fmt.whole(all.length - open.length)} Being Built` : 'None Being Built'], ['Guests a Week', fig(fmt.whole(week)), 'In a Normal Week'], ['Quality', fig(points(mean)), 'Average, Out of 100'], ['Weekly Bills', fig(fmt.money(cost)), 'Rent and Staff']];
    root.innerHTML = `<div class="page">${head}<dl class="card strip lo-strip">${strip.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>
      <section class="card"><header class="card-head"><h2>Your Lounges</h2></header><ul class="lo-list">${sums.map(({ x, f, now }) => { const crowd = x.peak > f.seats, worn = x.condition < rules.wornBelow, left = x.opens - today(); return `<li><button type="button" data-open="${x.id}"><span><b>${esc(x.name)}</b><small>${city(x.at)}. ${classes.filter((c) => x.cabins.includes(c.id)).map((c) => esc(c.name)).join(', ')}.</small></span><span class="lo-score"><b>${x.open ? points(now) : '-'}</b>${meter(x.open ? now : 0)}<small>Quality</small></span><span>${x.open ? `${fmt.whole(x.peak)} of ${fmt.whole(f.seats)}` : fmt.whole(f.seats)}<small>${x.open ? 'Seats Used at the Busiest Time' : 'Seats'}</small></span><span>${fmt.percent(x.condition / 100)}<small>Condition</small></span><span class="lo-state">${!x.open ? pill(`Opens in ${days(Math.max(1, left))}`) : crowd ? pill('Too Crowded', 'is-warn') : worn ? pill('Worn', 'is-warn') : pill('Open', 'is-good')}</span></button></li>`; }).join('')}</ul></section></div>`;
  }

  // The builder. kept holds the design while the game is open.
  const old = () => list().find((x) => String(x.id) === id);
  function start() {
    const x = old(), key = `${ctx.save.foundedAt} ${id}`; if (kept?.key === key) return; const first = rules.starts[1], at = flown[0];
    kept = x ? { key, at: x.at, name: x.name, cabins: [...x.cabins], ...designOf(x) } : { key, at, name: `${ctx.save.airline.name} Lounge`.slice(0, rules.nameLength), cabins: classes.slice(0, rules.openTo).map((c) => c.id), ...designOf(first) };
  }
  // The airline's normal week with this lounge open instead of how it is now.
  function outcome(f, guests) {
    const x = old(), others = list().filter((l) => l !== x), week = (lounges) => weekByRoute(world, { ...ctx.save, lounges: { ...ctx.save.lounges, list: lounges } }, ctx.now()).filter((r) => r.route.ends.includes(kept.at)), as = { ...kept, id: 0, open: true, condition: 100, peak: guests.peak, guests: guests.week }, wanted = (rows, kind) => rows.reduce((n, r) => n + (r.week.cabins[kind]?.asked ?? 0), 0), before = week(others), after = week([...others, as]);
    return classes.filter((c) => wanted(before, c.id)).map((c) => ({ name: c.name, was: wanted(before, c.id), now: wanted(after, c.id), seats: before.reduce((n, r) => n + (r.week.cabins[c.id]?.seats ?? 0), 0), mine: loungeFor(world, { lounges: { list: [as] } }, kept.at, c.id) })).filter((c) => c.mine);
  }
  function sideCard() {
    const x = old(), f = loungeFacts(world, kept), guests = guestsFor(world, departuresFrom(world, ctx.save, kept.at), kept.cabins), now = qualityNow(world, f.quality, { seats: f.seats, peak: guests.peak, condition: 100 }), same = x && JSON.stringify(designOf(x)) === JSON.stringify(designOf(kept)), cost = x ? refitCost(world, x, kept) : f.cost, after = ctx.save.cash - cost, crowd = guests.peak > f.seats, full = !x && list().filter((l) => l.at === kept.at).length >= rules.mostAtAirport;
    const wrong = !kept.name.trim() ? 'Give the lounge a name.' : !kept.cabins.length ? 'Choose at least one cabin to let in.' : f.seats < 1 ? 'There is no room left for seats.' : full ? `You already have ${fmt.whole(rules.mostAtAirport)} lounges at this airport.` : after < 0 ? "There isn't enough cash." : '', row = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`;
    const people = f.seats > 0 && kept.cabins.length ? outcome(f, guests) : [];
    return `<h2>${x ? 'If You Refit' : 'What You Get'}</h2><div class="lo-quality"><b>${points(now)}</b><span>Quality<small>${crowd ? `Would be ${points(f.quality)} with room for everyone` : 'Out of 100'}</small></span></div>${meter(now)}
      <dl>${row('Seats', fmt.whole(Math.max(0, f.seats)), `${fmt.whole(Math.round(guests.peak))} people at the busiest time`)}${row('Guests a Week', fmt.whole(Math.round(guests.week)))}${row('Rent and Staff', fmt.money(weeklyCost(world, f, guests.week)), `a week, with ${fmt.whole(staffFor(world, guests.week))} staff`)}${row('Food and Drink', fmt.money(Math.round(f.perGuest * guests.week * world.economy.costTimes.service)), 'a week')}${row(x ? 'Refit' : 'Build', fmt.money(cost), `takes ${days(f.days)}`)}${row('Cash Afterwards', `<span class="${after < 0 ? 'bad' : ''}">${fmt.money(after)}</span>`)}</dl>
      ${people.length ? `<h3>People Who Want to Fly with You</h3><table><thead><tr><th scope="col">Each Week</th><th scope="col">Now</th><th scope="col">With It</th><th scope="col">Seats</th></tr></thead><tbody>${people.map((p) => `<tr><th scope="row">${esc(p.name)}</th><td>${points(p.was)}</td><td class="${p.now > p.was ? 'good' : ''}">${points(p.now)}</td><td>${points(p.seats)}</td></tr>`).join('')}</tbody></table>${people.some((p) => p.now > p.seats) ? '<p class="hint">More people than seats means you could charge more for that cabin.</p>' : ''}` : ''}
      ${wrong ? `<p class="bad" role="status">${wrong}</p>` : ''}<button type="button" class="button is-main" data-build ${wrong ? 'disabled' : ''}>${x ? (same ? 'Make It New Again' : 'Start Refit') : 'Build Lounge'}</button><p class="hint">Our estimate, for a normal week.${x ? ' It is closed during a refit.' : ''}</p>`;
  }
  const FLOOR = [['seats', 'Seats'], ['food', 'Food and Bar'], ['showers', 'Showers'], ['extras', 'Extras'], ['reception', 'Reception']];
  function floor() { const f = loungeFacts(world, kept), parts = FLOOR.filter(([k]) => f.floor[k] > 0); return `<div class="lo-floor" aria-hidden="true">${parts.map(([k]) => `<i class="is-${k}" style="flex-grow:${f.floor[k]}"></i>`).join('')}</div><ul class="lo-key">${parts.map(([k, name]) => `<li><i class="is-${k}"></i>${name} ${fmt.whole(Math.round(f.floor[k]))} m²</li>`).join('')}</ul>`; }
  function drawBuilder() {
    const x = old(), slide = (key, label, { least = 0, most, step = 1 }, text) => `<div class="fare"><label for="lo-${key}">${label}</label><output class="price" data-out="${key}">${text(kept[key])}</output><div class="rail"><input type="range" id="lo-${key}" data-slide="${key}" min="${least}" max="${most}" step="${step}" value="${kept[key]}" style="--v:${(kept[key] - least) / (most - least)}"></div></div>`;
    const pick = (key, label, options, price) => `<fieldset class="lo-pick"><legend>${label}</legend>${options.map((o, i) => `<label class="lo-option"><input type="radio" name="lo-${key}" data-pick="${key}" value="${i}" ${kept[key] === i ? 'checked' : ''}><span><b>${o.name}</b><small>${price(o)}</small></span></label>`).join('')}</fieldset>`, tick = (attr, on, name, note = '') => `<label class="lo-option"><input type="checkbox" ${attr} ${on ? 'checked' : ''}><span><b>${name}</b>${note ? `<small>${note}</small>` : ''}</span></label>`, each = (o) => `${fmt.cents(o.perGuest)} a guest`;
    root.innerHTML = `<div class="page">${pageHead(x ? esc(x.name) : 'Build a Lounge', x ? `${city(x.at)}. ${x.open ? 'Open now.' : 'Not open yet.'}` : '', '<button type="button" class="button" data-back>All Lounges</button>')}
      <div class="lo-build"><div class="lo-parts">
        <section class="card lo-part"><h2>Name and Place</h2>${x ? '' : `<div class="segment">${rules.starts.map((s) => `<button type="button" data-start="${s.id}" aria-pressed="${JSON.stringify(designOf(s)) === JSON.stringify(designOf(kept))}">${s.name}</button>`).join('')}</div>`}<div class="lo-two"><div class="field"><label for="lo-name">Name</label><input id="lo-name" maxlength="${rules.nameLength}" value="${esc(kept.name)}" autocomplete="off"></div>${x ? '' : `<div class="field"><label for="lo-at">Airport</label><select id="lo-at">${flown.map((iata) => `<option value="${iata}" ${iata === kept.at ? 'selected' : ''}>${city(iata)} (${iata})</option>`).join('')}</select></div>`}</div>
          <fieldset class="lo-pick"><legend>Who Can Come In</legend>${classes.map((c) => tick(`data-cabin="${c.id}"`, kept.cabins.includes(c.id), esc(c.name))).join('')}</fieldset>${x ? '<div class="lo-actions"><button type="button" class="button" data-admit>Save Name and Guests</button></div>' : ''}</section>
        <section class="card lo-part"><h2>Size</h2><div class="lo-two">${slide('area', 'Floor', rules.area, (v) => `${fmt.whole(v)} m²`)}${slide('space', 'Room for Each Seat', rules.space, (v) => `${fmt.one(v)} m²`)}</div><div data-floor>${floor()}</div></section>
        <section class="card lo-part"><h2>Inside</h2>${pick('finish', 'Finish', rules.finishes, (o) => `${fmt.money(o.perM2)} a m²`)}${pick('food', 'Food', rules.food, each)}${pick('bar', 'Drinks', rules.bar, each)}${pick('wifi', 'Wi-Fi', rules.wifi, (o) => (o.perM2 ? `${fmt.money(o.perM2)} a m²` : 'Free'))}
          ${slide('showers', 'Showers', { most: rules.showers.most }, (v) => (v ? fmt.whole(v) : 'None'))}<fieldset class="lo-pick"><legend>Extras</legend>${rules.extras.map((o) => tick(`data-extra="${o.id}"`, kept.extras.includes(o.id), o.name, fmt.money(o.cost))).join('')}</fieldset></section>
        ${x ? '<section class="card lo-part"><h2>Close It for Good</h2><p>Its bills stop. You get nothing back, and guests go back to waiting at the gate.</p><div class="lo-actions" data-closing><button type="button" class="button is-bad" data-close>Close Lounge</button></div></section>' : ''}
      </div><aside class="card lo-side" data-side aria-live="polite">${sideCard()}</aside></div></div>`;
  }
  const $ = (s) => root.querySelector(s), refresh = () => { $('[data-side]').innerHTML = sideCard(); $('[data-floor]').innerHTML = floor(); for (const b of root.querySelectorAll('[data-start]')) b.setAttribute('aria-pressed', JSON.stringify(designOf(rules.starts.find((s) => s.id === b.dataset.start))) === JSON.stringify(designOf(kept))); };
  const building = id !== undefined && (id === 'new' ? flown.length > 0 : Boolean(old())); if (building) start();
  const draw = building ? drawBuilder : drawList, words = { cash: "There isn't enough cash.", most: 'This airport has no room for another of your lounges.', design: 'There is no room left for seats.' };
  const facts = () => ({ at: kept.at, name: kept.name.trim(), cabins: classes.filter((c) => kept.cabins.includes(c.id)).map((c) => c.id), design: designOf(kept) });
  function onClick(e) {
    const d = e.target.closest('button')?.dataset; if (!d) return; const x = old();
    if ('new' in d) ctx.go('lounges/new'); else if (d.open) ctx.go(`lounges/${d.open}`); else if ('back' in d) ctx.go('lounges');
    else if (d.start) { Object.assign(kept, designOf(rules.starts.find((s) => s.id === d.start))); drawBuilder(); $(`[data-start="${d.start}"]`).focus({ preventScroll: true }); }
    else if ('build' in d) { const done = ctx.act('lounges', (mine, save, out) => (x ? refitLounge(world, save, mine, out, x.id, facts()) : buildLounge(world, save, mine, out, facts()))); if (done.problem) return ctx.notice(words[done.problem.kind]); const n = loungeFacts(world, kept).days; kept = null; ctx.notice(x ? `Refit started. It opens again in ${days(n)}.` : `Building has started. It opens in ${days(n)}.`); ctx.go('lounges'); }
    else if ('admit' in d) { if (!kept.name.trim() || !kept.cabins.length) return ctx.notice('It needs a name and at least one cabin.'); ctx.act('lounges', (mine, save, out) => { admit(world, save, mine, out, x.id, facts()); }); drawBuilder(); ctx.notice('Saved.'); }
    else if ('close' in d) { $('[data-closing]').innerHTML = `<button type="button" class="button is-bad" data-sure>${icon('trash')}Yes, Close It</button><button type="button" class="button" data-keep>Keep It</button>`; $('[data-keep]').focus({ preventScroll: true }); } else if ('keep' in d) drawBuilder();
    else if ('sure' in d) { ctx.act('lounges', (mine, save, out) => { closeLounge(save, mine, out, x.id); }); kept = null; ctx.notice('Lounge closed.'); ctx.go('lounges'); }
  }
  let wait; const soon = () => { clearTimeout(wait); wait = setTimeout(refresh, world.settings.ui.settleMs); };
  function onInput(e) {
    const { dataset: d, value, checked, id: which } = e.target; if (!building) return;
    if (d.slide) { const { least = 0, most } = d.slide === 'showers' ? { most: rules.showers.most } : rules[d.slide]; kept[d.slide] = Number(value); e.target.style.setProperty('--v', (kept[d.slide] - least) / (most - least)); $(`[data-out="${d.slide}"]`).textContent = d.slide === 'showers' ? (kept.showers ? fmt.whole(kept.showers) : 'None') : d.slide === 'area' ? `${fmt.whole(kept.area)} m²` : `${fmt.one(kept.space)} m²`; }
    else if (d.pick) kept[d.pick] = Number(value); else if (d.cabin) kept.cabins = checked ? [...kept.cabins, d.cabin] : kept.cabins.filter((c) => c !== d.cabin); else if (d.extra) kept.extras = rules.extras.map((o) => o.id).filter((o) => (o === d.extra ? checked : kept.extras.includes(o))); else if (which === 'lo-name') kept.name = value; else if (which === 'lo-at') kept.at = value; else return;
    soon();
  }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); ctx.relayout = draw; draw();
  return () => { clearTimeout(wait); root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); };
}
