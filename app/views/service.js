// Service profiles: which flights get which profile, and the builder for what each cabin gets.
// Changes wait here, on both pages, until the player saves them. They are kept as they are made (app/unsaved.js).
import { esc, icon, placeName, profitChange } from '../dom.js';
import { airportOf, routeId } from '../../sim/demand.js';
import { planFor, changeService } from '../../sim/live.js';
import { flownRoutes, placesFrom, tryService, matchedFares, weekProfit } from '../../sim/routes.js';
import { accessOf, tiersOf } from '../../sim/lounges.js';
import { boardingChoices, boardingOf, newProfile, profileOn, workShare, profileEffect, cabinOn, routeHours, stepAt, bandAt, isServed, shownIn, leaveOut, withoutProfile } from '../../sim/service.js';
import { firstPlanes, typeFacts, typeOf } from '../../sim/fleet.js';
import { openRoutes } from '../../sim/open-routes.js';
import { cleaningChoices, cleaningOf } from '../../sim/cabin-care.js';
import { crewOn } from '../../sim/personnel.js';
import { unsaved } from '../unsaved.js';

// work is what the player has changed and not saved yet.
let work = null, cabin = null;

export function show(root, ctx, id) {
  const { world, save, fmt, fig, home } = ctx, { ui } = world.settings, rules = world.service, { classes } = world.cabin, { hours, bands, items } = rules, find = (list, key) => list.find((x) => x.id === key);
  // The same airline can be read again from the browser, for example when another tab is open, so this compares what was saved and not the object.
  const saved = JSON.stringify([save.foundedAt, save.airline.iata, save.service]); const waiting = unsaved(ctx, 'service'); if (work?.saved !== saved) work = { saved, service: save.service, match: false, ...waiting.read(saved) };
  cabin ??= classes.at(-1).id;
  const city = (iata) => placeName(airportOf(world, iata)), count = hours.length, limit = (v, low, high) => Math.min(high, Math.max(low, Math.round(v) || 0)), profile = (key) => find(work.service.profiles, key), editing = profile(Number(id)) ? Number(id) : null, current = () => profile(editing), named = (key) => profile(key).name;
  const hm = (h) => { const m = Math.round(h * 60), rest = m % 60; return [m >= 60 && `${Math.floor(m / 60)} h`, (rest || !m) && `${rest} min`].filter(Boolean).join(' '); }, starts = (i) => (i ? `From ${hm(hours[i])}` : 'Every Flight'), spot = (h) => { const i = stepAt(rules, h), next = hours[i + 1] ?? rules.endHours; return ((i + Math.min(1, (h - hours[i]) / (next - hours[i]))) / count) * 100; };
  const range = (i) => (!i ? `Under ${hm(bands[i].untilHours)}` : bands[i].untilHours ? `${hm(bands[i - 1].untilHours)} to ${hm(bands[i].untilHours)}` : `Over ${hm(bands[i - 1].untilHours)}`), dirty = () => JSON.stringify(work.service) !== JSON.stringify(save.service);
  const remember = () => waiting.write(saved, dirty() ? { service: work.service, match: work.match } : null), put = (service) => { work.service = service; remember(); };

  // The flights to show figures for: the airline's own routes, or the busiest places from home before it has any.
  const example = save.fleet[0] ?? firstPlanes(world).sort((x, y) => typeFacts(world, y.type).rangeKm - typeFacts(world, x.type).rangeKm)[0], flown = flownRoutes(save), crafts = save.fleet.map((a) => planFor(world, a, save).craft), stop = (ends, flights, plane) => { const [a, b] = ends[1] === home.iata ? [ends[1], ends[0]] : ends; return { id: routeId(a, b), a, b, flights, plane, craft: planFor(world, plane, save).craft, hours: routeHours(world, a, b) }; };
  const routes = openRoutes(save).map((r) => { const on = flown.find((x) => x.route === r); return stop(r.ends, on?.flights ?? 0, on?.planes[0] ?? example); }).sort((x, y) => x.hours - y.hours);
  function examples(plane = example) {
    const places = placesFrom(world, save, planFor(world, plane, save).craft, home.iata, ui.exampleFlights.lookAt).map((x) => stop([home.iata, x.a.iata], 0, plane));
    return bands.flatMap((_, i) => places.filter((x) => bandAt(rules, x.hours) === i).slice(0, ui.exampleFlights.each)).sort((x, y) => x.hours - y.hours);
  }
  const uses = (key) => routes.filter((r) => r.flights && profileOn(world, work, r.a, r.b).id === key), samples = routes.some((r) => r.flights) ? routes.filter((r) => r.flights) : examples(), stopsOf = (key) => { const mine = uses(key); return mine.length ? mine : samples; }, busiest = (list) => list.reduce((most, x) => (x.flights > most.flights ? x : most), list[0]);
  // A flight of each length to price a new profile on: the busiest the airline flies, or a place its longest-flying aircraft can reach from home.
  let priced = null;
  function flightFor(band) {
    const own = routes.filter((r) => r.flights && bandAt(rules, r.hours) === band); if (own.length) return busiest(own);
    priced ??= examples([...(save.fleet.length ? save.fleet : firstPlanes(world))].sort((x, y) => typeFacts(world, typeOf(world, y)).rangeKm - typeFacts(world, typeOf(world, x)).rangeKm)[0]); return priced.find((x) => bandAt(rules, x.hours) === band);
  }
  let flight = editing === null ? null : busiest(stopsOf(editing)).id, asking = null, making = null, drag = null, timer = 0;
  const stops = () => stopsOf(editing), trip = () => stops().find((x) => x.id === flight) ?? stops()[0], piece = (p = current(), kind = cabin, at = trip()) => cabinOn(world, p, kind, at.craft, at.a, at.b), set = () => current().cabins[cabin], fitted = (kind) => crafts.some((c) => c.cabins.some((x) => x.class === kind));
  // Every change makes a new profile, because the rules remember what each one is worth.
  function edit(change) { const p = structuredClone(current()); change(p, p.cabins[cabin]); put({ ...work.service, profiles: work.service.profiles.map((x) => (x.id === editing ? p : x)) }); }

  const bars = (v) => `<span class="sv-bars" aria-hidden="true">${Array.from({ length: rules.marks }, (_, i) => `<i style="--v:${Math.max(0, Math.min(1, v - i))}"></i>`).join('')}</span>`, mark = (v) => `<span class="sv-mark">${bars(v)}<em>${fmt.one(v)}</em></span>`;
  const choose = (attr, list, now, label) => `<select ${attr} aria-label="${label}">${list.map(([v, n]) => `<option value="${v}" ${String(v) === String(now) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`, everyProfile = () => work.service.profiles.map((p) => [p.id, p.name]);

  // Short words for what a cabin gets. hours is left out in the list, which covers every length.
  const { says } = rules, meal = find(items, says.food.meal), nibble = find(items, says.food.snack), mealName = (s) => `${s.hot ? 'Hot' : 'Cold'} ${rules.meal.styles[s.style].long}`;
  function barName(c, h) { const has = (key, free) => { const s = c.items[key]; return s.on && (!free || !s.sale) && (h === undefined || isServed(rules, s, h)); }; return says.bars.find((x) => (x.free ? x.free.every((key) => has(key, true)) : x.some.some((key) => has(key))))?.name ?? ''; }
  const brief = (c) => { const m = c.items[meal.id], s = c.items[nibble.id]; return [m.on ? `${m.sale ? 'Meals for Sale' : rules.meal.styles[m.style].long}${m.from ? ` Over ${hm(hours[m.from]).replaceAll(' ', '\u00a0')}` : ''}` : s.on ? (s.sale ? 'Snacks for Sale' : 'Free Snack') : 'No Food', barName(c) || 'No Alcohol']; };
  function gets(c, h) {
    const m = c.items[meal.id], s = c.items[nibble.id], here = (x) => isServed(rules, x, h), list = [here(m) ? (m.sale ? `Meals for ${fmt.money(m.price)}` : mealName(m)) : here(s) ? (s.sale ? `Snacks for ${fmt.money(s.price)}` : `Free ${nibble.quality[s.q]}`) : '', barName(c, h), ...says.extras.map((key) => (here(c.items[key]) ? find(items, key).name : ''))];
    return [...list, c.wifi === 'free' ? 'Free Wi-Fi' : '', c.bags ? fmt.count(c.bags, 'Bag', 'Bags') : '', rules.airport.every((x) => c[x.id]) ? 'Priority Everywhere' : ''].filter(Boolean).join(', ') || 'Nothing on Flights This Long';
  }

  // The list: which flights get which profile, then the profiles themselves.
  const listed = () => classes.filter((c) => work.service.profiles.some((p) => shownIn(world, p).includes(c)));
  // A new profile starts with the cabins the others list.
  const fresh = (key, name, from) => classes.filter((c) => !listed().includes(c)).reduce((p, c) => leaveOut(world, p, c.id, true), newProfile(world, key, name, from));
  function list() {
    root.innerHTML = `<div class="page" style="--sv-cabins:${listed().length}"><header class="page-head"><div><h1>Service Profiles</h1><p>Design what each cabin gets, then choose which flights get it.</p></div><button type="button" class="button is-main" data-make ${work.service.profiles.length < rules.mostProfiles ? '' : 'disabled'}><span>New Profile</span></button></header>
    <section class="card"><header class="card-head"><div><h2>Which Flights Get What</h2><p>Flights use the profile for their length.${routes.length ? ' Choose a city to give it its own.' : ''}</p></div></header><div class="lengths">${bands.map((b, i) => { const here = routes.filter((r) => bandAt(rules, r.hours) === i); return `<div><h3>${b.name}<small>${range(i)}</small></h3>${choose(`data-band="${i}"`, everyProfile(), work.service.bands[i], `Profile for ${b.name} flights`)}<div class="cities">${here.map((r) => { const own = work.service.own[r.id]; return `<button type="button" class="city ${own ? 'is-own' : ''}" data-ask="${r.id}" aria-expanded="${asking === r.id}"><span>${esc(label(r))}${own ? `<small>${esc(named(own))}</small>` : ''}</span></button>`; }).join('') || '<small>No Routes This Long</small>'}</div></div>`; }).join('')}</div></section>
    <section class="card"><div class="profile is-top" aria-hidden="true"><span>Profile</span>${listed().map((c) => `<span>${esc(c.name)}${crafts.length && !fitted(c.id) ? '<small>Not on Your Aircraft</small>' : ''}</span>`).join('')}</div><ul class="profiles">${work.service.profiles.map(row).join('')}</ul></section>${asker()}${maker()}<section class="card forecast service-bar" aria-label="Effect" hidden></section></div>`;
    const pop = root.querySelector('.ask-pop'); if (pop && !ctx.isPhone()) { const host = root.getBoundingClientRect(), b = root.querySelector(`[data-ask="${asking}"]`).getBoundingClientRect(); pop.style.left = `${Math.min(b.left - host.left, host.width - pop.offsetWidth - ui.popEdgePx)}px`; pop.style.top = `${b.bottom + ui.popRoomPx - host.top}px`; }
    drawBar();
  }
  const label = (r) => (r.a === home.iata ? city(r.b) : `${city(r.a)} to ${city(r.b)}`);
  function row(p) {
    const mine = uses(p.id), at = busiest(stopsOf(p.id)), flights = mine.reduce((n, x) => n + x.flights, 0);
    return `<li><a class="profile" href="#service/${p.id}"><span class="profile-name"><b>${esc(p.name)}</b><small>${flights ? fmt.count(flights, 'Flight a Week', 'Flights a Week') : 'Not Used Yet'}</small></span>${listed().map((c) => { if (!shownIn(world, p).includes(c)) return '<span class="gets is-out"><small>Not in This Profile</small></span>'; const [food, drink] = brief(p.cabins[c.id]); return `<span class="gets"><i>${esc(c.name)}</i>${mark(piece(p, c.id, at).score)}<small>${food}</small><small>${drink}</small></span>`; }).join('')}${icon('chevron-right')}</a></li>`;
  }
  function asker() {
    if (asking === null) return ''; const r = routes.find((x) => x.id === asking), title = `${city(r.a)} to ${city(r.b)}`;
    return `<section class="pop ask-pop" role="dialog" aria-label="Profile for ${esc(title)}"><header><div><h3>${esc(title)}</h3><small>${fmt.hours(r.hours)}, ${r.flights ? fmt.count(r.flights, 'Flight a Week', 'Flights a Week') : 'Not Flying'}</small></div><button type="button" class="shut" data-shut aria-label="Close">${icon('x')}</button></header><label>Service Profile${choose('data-own', [[0, `Same as ${bands[bandAt(rules, r.hours)].name} Flights`], ...everyProfile()], work.service.own[r.id] ?? 0, 'Service profile')}</label></section>`;
  }
  function maker() {
    if (!making) return ''; const made = making.from ? newProfile(world, 0, '', making.from) : null, at = flightFor(making.band), said = (v) => `${v < 0 ? '-' : ''}${fmt.money(Math.abs(v))}`;
    // What one passenger costs and leaves on that flight, over all its cabins, if fares match what people will pay. The same sum as the builder's.
    const worth = (key) => { if (!at) return ''; const e = profileEffect(world, newProfile(world, 0, '', key), at.craft, at.a, at.b), leaves = Math.round(e.pay + e.net); return `<span>${said(Math.round(e.food + e.other))}</span><span class="${leaves < 0 ? 'bad' : ''}">${said(leaves)}</span>`; };
    const pick = (key, name, line) => `<button type="button" data-from="${key}" aria-pressed="${making.from === key}"><span><b>${name}</b><small>${line}</small></span>${worth(key)}</button>`;
    return `<div class="veil" data-shut></div><form class="make" role="dialog" aria-modal="true" aria-label="New profile"><header><h2>New Profile</h2><button type="button" class="shut" data-shut aria-label="Close">${icon('x')}</button></header>
    <div class="make-on"><div class="segment" role="group" aria-label="Flight length">${bands.map((b, i) => `<button type="button" data-long="${i}" aria-pressed="${i === making.band}">${b.name}</button>`).join('')}</div><p class="hint">${range(making.band)}${at ? `, such as ${esc(city(at.a))} to ${esc(city(at.b))} on ${esc(at.craft.name)}` : '. None of your aircraft can fly this far from home'}.</p></div>
    <div class="make-body"><div class="picks ${at ? '' : 'is-plain'}" role="group" aria-label="Start from">${at ? '<p><span>For Each Passenger<small>Service only, not fuel, crew or aircraft</small></span><span>Costs You</span><span>Worth to You</span></p>' : ''}${rules.styles.map((s) => pick(s.id, s.name, s.line)).join('')}${pick('', 'Empty', 'Start with nothing and add it all yourself.')}</div>
    <div class="shows">${made ? `<dl>${listed().map((c) => `<div><dt>${esc(c.name)}</dt><dd>${gets(made.cabins[c.id], bands[making.band].sampleHours)}</dd></div>`).join('')}</dl>` : '<p class="hint">Every cabin starts with nothing on, and no fees.</p>'}</div></div>
    <footer><label>Name<input name="name" maxlength="${rules.name.max}" required autocomplete="off" value="${esc(making.name)}" placeholder="Short and Sweet"></label><button class="button is-main"><span>Create Profile</span></button></footer></form>`;
  }

  // The builder: one profile, one cabin at a time.
  const toggle = (attr, on, name) => `<button type="button" class="flip" role="switch" ${attr} aria-checked="${on}" aria-label="${name}"><i></i></button>`, percent = (i) => (i / count) * 100;
  function costOf(d) { const s = set().items[d.id]; if (!s.on) return ''; if (!isServed(rules, s, trip().hours)) return '<span class="dim">Not on This Flight</span>'; const v = piece().items[d.id]; if (!Math.round(v * 100)) return `<span class="dim">${s.sale ? 'Nobody Buys It' : 'No Cost'}</span>`; return `<span class="${v > 0 ? 'good' : ''}">${v > 0 ? 'Earns' : 'Costs'} ${fmt.cents(Math.abs(v))}</span>`; }
  function serving(key, name) {
    const c = set(), d = find(items, key), s = d ? c.items[key] : { on: c.wifi !== 'none', sale: c.wifi === 'sale', price: c.wifiPrice, from: 0 }, what = `${s.sale ? `For Sale, ${fmt.money(s.price)}` : 'Free'}${d?.meal ? `: ${s.hot ? 'Hot' : 'Cold'} ${rules.meal.styles[s.style].name}` : d?.quality ? `: ${d.quality[s.q]}` : ''}`;
    return `<div class="serve ${s.on ? '' : 'is-off'}"><b>${name}</b><div class="serve-lane">${s.on ? `<span class="serving ${s.sale ? 'is-sale' : 'is-free'}" style="left:${percent(s.from)}%;width:${percent(count - s.from)}%"><span>${what}</span></span>${d ? `<span class="grip" role="slider" tabindex="0" data-grip="${key}" aria-label="${name} served from" aria-valuemin="0" aria-valuemax="${count - 1}" aria-valuenow="${s.from}" aria-valuetext="${starts(s.from)}" style="left:${percent(s.from)}%"></span>` : ''}` : ''}<u style="left:${spot(trip().hours)}%"></u></div><small>${s.on ? starts(s.from) : 'Not Offered'}</small></div>`;
  }
  function board() {
    const now = trip().id;
    return `<div class="serve is-head"><span></span><div class="scale">${stops().map((r) => `<u class="${r.id === now ? 'is-on' : ''}" data-line="${r.id}" style="left:${spot(r.hours)}%"></u><button type="button" class="stop ${r.id === now ? 'is-on' : ''}" data-flight="${r.id}" aria-pressed="${r.id === now}" style="left:${spot(r.hours)}%"><span><b>${esc(label(r))}</b><abbr title="${esc(label(r))}">${r.b}</abbr></span></button>`).join('')}${hours.map((h, i) => `<em style="left:${percent(i)}%">${hm(h)}</em>`).join('')}</div><small>Served</small></div>${rules.board.map((x) => serving(x.item, x.name)).join('')}${serving('wifi', 'Wi-Fi')}`;
  }
  // City tags sit in two rows. Any that would cover another are left out, and can be chosen beside the figures instead.
  function placeStops() {
    const scale = root.querySelector('.scale'), ends = [-1, -1].map(() => -ui.stopGapPx), box = scale.getBoundingClientRect(); let left = 0, rows = 0;
    for (const b of scale.querySelectorAll('.stop')) { const at = b.getBoundingClientRect(), from = at.left - box.left, i = ends.findIndex((x) => from >= x + ui.stopGapPx), line = scale.querySelector(`[data-line="${b.dataset.flight}"]`); b.hidden = i < 0; line.hidden = i < 0 && !line.classList.contains('is-on'); if (i < 0) { left += 1; continue; } ends[i] = from + at.width; rows = Math.max(rows, i + 1); b.style.setProperty('--row', i); line.style.setProperty('--row', i); }
    scale.style.setProperty('--rows', rows); return left;
  }
  function item(d) {
    const s = set().items[d.id], own = d.id;
    return `<li class="svc ${s.on ? '' : 'is-off'}" data-item="${own}">${toggle(`data-on="${own}"`, s.on, d.name)}<span class="svc-name"><b>${d.name}</b>${d.note ? `<small>${d.note}</small>` : ''}</span>${!s.on ? '' : `
      <span class="pay">${d.price ? `<span class="segment" role="group" aria-label="${d.name}, free or for sale"><button type="button" data-pay="${own}" data-sale="0" aria-pressed="${!s.sale}">Free</button><button type="button" data-pay="${own}" data-sale="1" aria-pressed="${s.sale}">For Sale</button></span>${s.sale ? cash(`data-price="${own}"`, s.price, rules.sale.priceFrom, rules.sale.priceTo, `Price of ${d.name}`) : ''}` : '<span class="dim">Always Free</span>'}</span>
      ${d.quality ? `<span class="grade fare"><input type="range" min="0" max="${d.quality.length - 1}" data-q="${own}" value="${s.q}" aria-label="${d.name} quality" aria-valuetext="${d.quality[s.q]}" style="--v:${s.q / (d.quality.length - 1)}"><b>${d.quality[s.q]}</b></span>` : '<span></span>'}<span class="svc-cost">${costOf(d)}</span>
      ${d.meal ? `<div class="how"><span class="segment" role="group" aria-label="How it is served">${rules.meal.styles.map((x, i) => `<button type="button" data-style="${own}" data-n="${i}" aria-pressed="${s.style === i}">${x.name}</button>`).join('')}</span><label class="tick"><input type="checkbox" data-tick="${own}.hot" ${s.hot ? 'checked' : ''}>Hot</label><label class="tick"><input type="checkbox" data-tick="${own}.ahead" ${s.ahead ? 'checked' : ''}>Order Ahead</label><span class="sets">${choose(`data-pick="${own}.plate"`, rules.meal.plates.map((x, i) => [i, x.name]), s.plate, 'Plate')}${choose(`data-pick="${own}.fork"`, rules.meal.forks.map((x, i) => [i, x.name]), s.fork, 'Cutlery')}${choose(`data-pick="${own}.mains"`, Array.from({ length: rules.meal.mostMains }, (_, i) => [i + 1, i ? `${i + 1} Mains` : 'One Main']), s.mains, 'Choice of mains')}</span></div>` : ''}`}</li>`;
  }
  const cash = (attr, value, low, high, name) => `<label class="cash">$<input type="number" min="${low}" max="${high}" ${attr} value="${value}" aria-label="${name}"></label>`, group = (key) => `<ul class="svcs">${items.filter((d) => d.part === key).map(item).join('')}</ul>`;
  const section = ({ name, line }, rows, extra = '') => `<section class="card sv-part"><div><header><div><h2>${name}</h2><p>${line}</p></div>${extra}</header>${rows}</div></section>`, part = (key, extra) => section(find(rules.parts, key), group(key), extra);
  // Which quick choice matches the bar as it is now.
  const barItems = [...new Set(rules.bars.flatMap((b) => [...b.free, ...b.sale]))], barNow = (c) => rules.bars.findIndex((b) => barItems.every((key) => { const s = c.items[key], free = b.free.includes(key), sale = b.sale.includes(key); return s.on === (free || sale) && (!s.on || s.sale === sale); }));
  // Which of the player's aircraft have screens or Wi-Fi.
  const onBoard = (test, before) => { const names = [...new Set(crafts.filter(test).map((c) => c.name))]; return !crafts.length ? before : names.length ? `On your ${names.join(' and ')}` : 'None of your aircraft have it'; };
  // Cleaning is for the whole aircraft, so it is the same whichever cabin is open.
  function cleaning(p, picks) {
    const at = trip(), list = cleaningChoices(world, at.craft, at.hours), now = list.find((x) => x.id === cleaningOf(world, p).id), usual = list.find((x) => x.id === world.cabinCare.usual), beside = (v, text, up, down) => (v ? `${text(Math.abs(v))} ${v > 0 ? up : down}` : 'The Usual'), one = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    const minutes = Math.max(1, Math.round(now.minutes)), points = now.points - usual.points;
    return section({ name: 'Cleaning', line: 'The whole aircraft, after every flight.' }, `<ul class="svcs"><li class="svc is-broad"><span class="svc-name"><b>${now.name}</b><small>${now.line}</small></span>${picks('Cleaning', list.map((x) => [x.id, x.name]), now.id, 'data-clean')}</li></ul><dl class="sv-sum">${one('Time to Clean', fmt.count(minutes, 'Minute', 'Minutes'))}${one('Cost of Each Flight', beside(Math.round(now.cost), fmt.money, 'More', 'Less'))}${one('Comfort, Once It Settles', beside(points, (v) => v.toFixed(2), 'Higher', 'Lower'))}${one('Seats Last About', `${fmt.one(now.seatYears)} Years`)}</dl>`);
  }
  // So is the way people get on and off.
  function boarding(p, picks) {
    const at = trip(), list = boardingChoices(world, at.craft, cabin, workShare(world, at.a, at.b)), now = list.find((x) => x.id === boardingOf(world, p).id), rear = list.some((x) => x.helps), one = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    return section({ name: 'Boarding', line: 'How everyone gets on and off.' }, `<ul class="svcs"><li class="svc is-broad"><span class="svc-name"><b>${now.name}</b><small>${rear ? now.line : 'It makes no difference on this aircraft. Only jets with one aisle can use stairs at the back door.'}</small></span>${picks('Boarding', list.map((x) => [x.id, x.name]), now.id, 'data-board')}</li></ul><dl class="sv-sum">${one('Time Getting Off and On', fmt.count(Math.max(1, Math.round(now.minutes)), 'Minute', 'Minutes'))}${one('What People Will Pay', now.walk ? `${fmt.cents(now.walk)} Less` : 'The Usual')}</dl>`);
  }
  const tierNow = (p, kind) => tiersOf(world, save)[accessOf(world, save, p, kind)]?.id ?? null;
  function builder() {
    const p = current(), shown = shownIn(world, p), gone = classes.filter((x) => !shown.includes(x)); if (!shown.some((x) => x.id === cabin)) cabin = shown.at(-1).id;
    const c = set(), kind = find(classes, cabin), preset = barNow(c), films = rules.library.levels, flag = (x) => `<li class="svc">${toggle(`data-flag="${x.id}"`, c[x.id], x.name)}<span class="svc-name"><b>${x.name}</b><small>${x.note}</small></span></li>`, wide = (name, note, inside) => `<li class="svc is-broad"><span class="svc-name"><b>${name}</b><small>${note}</small></span>${inside}</li>`, picks = (name, list, now, attr) => `<span class="segment" role="group" aria-label="${name}">${list.map(([v, n]) => `<button type="button" ${attr}="${v}" aria-pressed="${v === now}">${n}</button>`).join('')}</span>`;
    root.innerHTML = `<div class="page sv-page" style="--sv-cabins:${shown.length}"><header class="page-head profile-head"><div><p class="crumb"><a href="#service">${icon('arrow-left')}All Profiles</a></p><h1 class="title-edit"><span class="only-read">${esc(p.name)}</span><input class="title-input" data-name aria-label="Profile name" maxlength="${rules.name.max}" value="${esc(p.name)}"></h1></div><div class="actions"><span class="fee-box">First Bag${cash('data-fee="bagFee"', p.bagFee, 0, rules.bags.feeTo, 'Fee for a first bag')}</span><span class="fee-box">Choosing a Seat${cash('data-fee="seatFee"', p.seatFee, 0, rules.seatFee.feeTo, 'Fee for choosing a seat')}</span><button type="button" class="button" data-delete>${icon('trash')}Delete</button></div></header>
    <div class="card cabin-strip" role="group" aria-label="Cabin">${strip()}</div>${gone.length ? `<div class="sv-gone">${gone.map((x) => `<button type="button" class="button" data-add="${x.id}">Add ${esc(x.name)}</button>`).join('')}<small>Any aircraft that has ${gone.length > 1 ? 'these cabins' : 'this cabin'} still gets the service you last set.</small></div>` : ''}
    <div class="sv-grid"><div class="sv-parts">
      <section class="card sv-board"><header><div><h2>${esc(kind.name)}</h2><p>Drag a handle to serve something only on longer flights.</p></div>${shown.length > 1 ? `<div class="sv-tools"><label class="copy">Copy From${choose('data-copy', [['', 'Another Cabin'], ...shown.filter((x) => x !== kind).map((x) => [x.id, x.name])], '', 'Copy from another cabin')}</label><button type="button" class="button" data-remove>Remove ${esc(kind.name)}</button></div>` : ''}</header><div class="serves">${board()}</div></section>
      ${part('meals')}${part('bar', picks('Quick choices', rules.bars.map((b, i) => [i, b.name]), preset, 'data-bar'))}${part('comfort')}
      ${section({ name: 'Screens and Wi-Fi', line: 'These only count on aircraft that have them.' }, `<ul class="svcs">${wide('Films and Shows', onBoard((x) => rules.library.needsScreens.includes(x.screens), 'On seat screens'), `<span class="grade fare"><input type="range" min="0" max="${films.length - 1}" data-library value="${c.library}" aria-label="Films and shows" aria-valuetext="${films[c.library].name}" style="--v:${c.library / (films.length - 1)}"><b>${films[c.library].name}</b></span>`)}${flag({ id: 'stream', ...rules.stream })}${wide('Wi-Fi', onBoard((x) => x.wifi !== 'none', 'On aircraft that have it'), `<span class="pay">${picks('Wi-Fi', [['none', 'Off'], ['free', 'Free'], ['sale', 'For Sale']], c.wifi, 'data-wifi')}${c.wifi === 'sale' ? cash('data-wifi-price', c.wifiPrice, rules.sale.priceFrom, rules.wifi.priceTo, 'Wi-Fi price') : ''}</span>`)}</ul>`)}
      ${section({ name: 'At the Airport', line: 'Paid to the airport for each passenger.' }, `<ul class="svcs">${rules.airport.map(flag).join('')}${wide('Lounge Access', 'Where you have a lounge of this tier or below', choose('data-lounge', [['', 'None'], ...[...tiersOf(world, save)].reverse().map((t) => [t.id, t.name])], tierNow(p, cabin) ?? '', 'Lounge access'))}${wide('Checked Bags', `${fmt.whole(rules.bags.weightKg)} kg each, included in the fare`, `<span class="pay">${picks('Checked bags included', Array.from({ length: rules.bags.most + 1 }, (_, i) => [i, i || 'None']), c.bags, 'data-bags')}</span>`)}</ul>`)}
      ${cleaning(p, picks)}
      ${boarding(p, picks)}
    </div><aside class="card trip-card" aria-live="polite"></aside></div><section class="card forecast service-bar" aria-label="Effect"></section></div>`;
    drawTrip(placeStops()); drawBar();
  }
  const strip = () => shownIn(world, current()).map((c) => `<button type="button" data-cabin="${c.id}" aria-pressed="${c.id === cabin}"><b>${esc(document.documentElement.dataset.size === 'tablet' ? rules.cabins[c.id].short : c.name)}</b>${mark(piece(current(), c.id).score)}</button>`).join('');
  function drawTrip(hidden) {
    const p = current(), at = trip(), v = piece(), whole = profileEffect(world, p, at.craft, at.a, at.b), line = (name, x, sign = '') => (Math.round(x * 100) > 0 ? `<div><dt>${name}</dt><dd>${sign}${fmt.cents(x)}</dd></div>` : ''), pay = Math.round(v.pay), leaves = Math.round(v.leaves), meals = Math.round(whole.meals), space = at.craft.meals, over = meals > space;
    // How this service would load on this flight, whichever profile the flight uses now.
    const service = { ...work.service, own: { ...work.service.own, [at.id]: p.id } }, legs = [{ from: at.b, to: at.a }, { from: at.a, to: at.b }], next = planFor(world, at.plane, { service }).ground(...legs), was = planFor(world, at.plane, save).ground(...legs), food = Math.round(next.jobs.find((j) => j.id === 'food').long), more = next.minutes - was.minutes;
    root.querySelector('.trip-card').innerHTML = `<header>${hidden ? choose('data-pick-flight', stops().map((r) => [r.id, `${city(r.a)} to ${city(r.b)}`]), at.id, 'Flight') : `<h2>${esc(city(at.a))} to ${esc(city(at.b))}</h2>`}<p>${fmt.hours(at.hours)}, ${at.flights ? fmt.count(at.flights, 'Flight a Week', 'Flights a Week') : 'An Example'}</p><p>${esc(at.craft.name)}${at.craft.cabins.some((x) => x.class === cabin) ? '' : `, Without ${esc(find(classes, cabin).name)}`}</p></header>
    <dl class="sv-sum"><div><dt>Worth Beside Usual Service</dt><dd>${pay ? `${fmt.money(Math.abs(pay))} ${pay > 0 ? 'More' : 'Less'}` : 'The Same'}</dd></div>${line('They Buy on Board', v.sold)}${line('Bag and Seat Fees', v.fees)}${line('Food and Drink', v.food, '-')}${line('Everything Else', v.other, '-')}${line('Cheaper to Sell', -v.dearer)}${line('Dearer to Sell', v.dearer, '-')}<div class="is-total"><dt>${leaves < 0 ? 'Service Costs You' : 'Service Is Worth'}</dt><dd class="${leaves < 0 ? 'bad' : ''}">${fmt.money(Math.abs(leaves))} <small>a Passenger</small></dd></div></dl>
    <p class="sv-note">“Beside Usual Service” compares with the usual fare, not yours. The total counts only this service, if fares move by that much. No fuel, crew or aircraft costs.</p>
    <div class="room"><p><span>Food Space</span><b class="${over ? 'bad' : ''}">${fmt.whole(meals)} of ${fmt.whole(space)} Meals</b></p><i style="--v:${Math.min(1, meals / space)}" class="${over ? 'is-over' : ''}"></i>${over ? `<p class="bad">${fmt.whole(meals - space)} passengers would miss out.</p>` : ''}<p><span>Cabin Crew</span><b>${fmt.whole(crewOn(world, at.craft, { save: { service }, from: at.a, to: at.b }))} on Each Flight</b></p><p><span>Loading Food</span><b>${food ? fmt.count(food, 'Minute', 'Minutes') : 'No Time'}</b></p>${more ? `<p><span>Turnaround</span><b class="${more > 0 ? 'bad' : 'good'}">${fmt.count(Math.abs(more), 'Minute', 'Minutes')} ${more > 0 ? 'Longer' : 'Shorter'}</b></p>` : ''}</div>`;
  }

  // The bar along the bottom: what the changes so far would do to a normal week.
  let tried = null;
  function drawBar() {
    const box = root.querySelector('.service-bar'), changed = dirty(), unused = editing !== null && !uses(editing).length, now = ctx.now(); if (!box) return; box.hidden = editing === null && !changed;
    tried = changed ? tryService(world, save, work.service, now, work.match) : { by: 0, fares: {} };
    const fares = changed && !work.match ? matchedFares(world, save, work.service, now) : tried.fares, routeOf = (key) => save.routes.find((r) => r.id === key), moves = Object.entries(fares).map(([key, x]) => x.fares[0] - routeOf(key).fares[0]), leaving = Object.keys(fares).filter((key) => !routeOf(key).own).length, up = Math.round(moves.reduce((n, x) => n + x, 0) / Math.max(1, moves.length)), mixed = moves.some((x) => x * up < 0);
    const by = tried.by === null ? null : Math.round(tried.by / ui.changeStep) * ui.changeStep, said = by === null || (unused && !by) ? null : profitChange(fmt, by, weekProfit(world, save, now), ui.changeStep), quiet = unused && !by, plane = tried.problem && save.fleet.find((a) => a.id === tried.aircraft).registration;
    const hint = tried.problem ? `This needs more time on the ground, and ${esc(plane)}'s week has no room for it. Move its flights apart in Routes first, choose a quicker clean, or serve less on short flights.` : quiet ? (work.service.bands.includes(editing) ? 'It starts when you fly a route this long.' : changed ? 'Save it, then choose its flights under All Profiles.' : 'Choose its flights under All Profiles.') : changed ? 'Your changes are kept as you make them. They start with seats sold after you save.' : '';
    const raise = moves.length && up && !tried.problem ? `<label class="tick sv-match"><input type="checkbox" data-match ${work.match ? 'checked' : ''}><span>${mixed ? 'Move Fares to Match' : `${up > 0 ? 'Raise' : 'Lower'} Fares to Match`}<small>${mixed ? 'By what people will now pay' : `By about ${fmt.money(Math.abs(up))} ${moves.length > 1 ? `on ${fmt.count(moves.length, 'route', 'routes')}` : 'each way'}`}${leaving ? `. ${leaving === moves.length ? (leaving > 1 ? 'They stop' : 'It stops') : `${fmt.whole(leaving)} of them ${leaving > 1 ? 'stop' : 'stops'}`} following the airline's fare` : ''}.</small></span></label>` : '', phone = ctx.isPhone();
    box.innerHTML = `<div class="likely"><small>${said ? said.label : 'Profit a Week'}</small>${by === null ? '<p class="bad">A Week No Longer Fits</p>' : quiet ? '<p>No flights use this yet.</p>' : `<div class="range ${by < 0 ? 'is-loss' : ''}">${fig(said.figure)}</div><p class="hint">${said.both}</p>`}</div>${phone ? '' : raise || '<span></span>'}
    <div class="begin">${phone ? raise : ''}<div class="actions">${changed ? '<button type="button" class="button" data-undo>Undo</button>' : ''}<button type="button" class="button is-main" data-save ${changed && !tried.problem ? '' : 'disabled'}><span>Save Changes</span></button></div><p class="hint ${tried.problem ? 'bad' : ''}">${hint}</p><p class="answer"><small>${quiet ? 'Used On' : said ? said.label : 'Profit a Week'}</small><b class="${by === null || by < 0 ? 'bad' : ''}">${by === null ? 'A Week No Longer Fits' : quiet ? 'No Flights Yet' : said.figure}</b>${said ? `<small>${said.both}</small>` : ''}</p></div>`;
  }

  // Typing and dragging change only what depends on them, so the control being used is never replaced.
  function refresh() {
    const c = set(); root.querySelector('.cabin-strip').innerHTML = strip(); root.querySelector('.serves').innerHTML = board(); drawTrip(placeStops());
    for (const li of root.querySelectorAll('[data-item]')) { const d = find(items, li.dataset.item), cost = li.querySelector('.svc-cost'); if (cost && c.items[d.id].on) cost.innerHTML = costOf(d); }
    clearTimeout(timer); timer = setTimeout(drawBar, ui.settleMs);
  }
  const KEYS = ['on', 'pay', 'style', 'cabin', 'flight', 'pickFlight', 'band', 'ask', 'bar', 'wifi', 'bags', 'flag', 'clean', 'board', 'from', 'long', 'tick', 'pick', 'grip', 'match', 'copy'], attr = (key) => `data-${key.replace(/[A-Z]/g, (x) => `-${x.toLowerCase()}`)}`;
  function draw() {
    clearTimeout(timer); const f = document.activeElement?.dataset ?? {}, extra = f.sale !== undefined ? `[data-sale="${f.sale}"]` : f.n !== undefined ? `[data-n="${f.n}"]` : '', key = KEYS.find((x) => f[x] !== undefined);
    if (editing === null) list(); else builder();
    if (key) root.querySelector(`[${attr(key)}="${f[key]}"]${extra}`)?.focus({ preventScroll: true });
  }
  const change = (next) => put({ ...work.service, ...next }), shut = () => { making = null; asking = null; }, typedName = () => root.querySelector('.make input').value;

  function onClick(e) {
    const t = e.target.closest('button, [data-shut]'), d = t?.dataset ?? {};
    if (!t) { if (asking !== null && !e.target.closest('.pop')) { asking = null; draw(); } return; }
    if (t.type === 'submit') return;
    if (d.make !== undefined) { making = { from: rules.usual, band: 1, name: '' }; asking = null; draw(); root.querySelector('.make [aria-pressed="true"]').focus(); return; }
    if (d.shut !== undefined) { const back = making ? '[data-make]' : `[data-ask="${asking}"]`; shut(); draw(); root.querySelector(back)?.focus(); return; }
    if (d.from !== undefined) making = { ...making, name: typedName(), from: d.from }; else if (d.long) making = { ...making, name: typedName(), band: Number(d.long) }; else if (d.ask) asking = asking === d.ask ? null : d.ask;
    else if (d.cabin) cabin = d.cabin; else if (d.flight) flight = d.flight;
    else if (d.on) edit((_, c) => { const s = c.items[d.on]; s.on = !s.on; }); else if (d.pay) edit((_, c) => { c.items[d.pay].sale = d.sale === '1'; }); else if (d.style) edit((_, c) => { c.items[d.style].style = Number(d.n); }); else if (d.flag) edit((_, c) => { c[d.flag] = !c[d.flag]; }); else if (d.wifi) edit((_, c) => { c.wifi = d.wifi; }); else if (d.bags) edit((_, c) => { c.bags = Number(d.bags); }); else if (d.clean) edit((x) => { x.cleaning = d.clean; }); else if (d.board) edit((x) => { x.boarding = d.board; });
    else if (d.bar) { const { free, sale } = rules.bars[Number(d.bar)]; edit((_, c) => { for (const key of barItems) Object.assign(c.items[key], { on: free.includes(key) || sale.includes(key), sale: sale.includes(key) }); }); }
    else if (d.undo !== undefined) { work = null; waiting.write(saved, null); if (editing !== null && !find(save.service.profiles, editing)) ctx.go('#service'); else ctx.redraw(); return; } else if (d.save !== undefined) { keep(); return; }
    else if (d.remove !== undefined || d.add) { const kind = d.add ?? cabin, p = leaveOut(world, current(), kind, !d.add); put({ ...work.service, profiles: work.service.profiles.map((x) => (x.id === editing ? p : x)) }); if (d.add) cabin = kind; }
    else if (d.delete !== undefined) {
      const { name } = current(), was = work.service, next = withoutProfile(was, editing); if (next === was) { ctx.notice(`${name} is your only profile, and every flight needs one. Make a new one first, then delete this.`); return; }
      const moved = bands.filter((_, i) => was.bands[i] === editing).map((b) => b.name); put(next);
      ctx.notice(`${name} is taken off the list.${moved.length ? ` ${moved.length === bands.length ? 'All' : new Intl.ListFormat('en').format(moved)} flights now get ${named(next.bands[was.bands.indexOf(editing)])}.` : ''} Save your changes to finish.`); ctx.go('#service'); return; } else return;
    draw();
  }
  function keep() {
    const done = changeService(save, work.service, ctx.now(), world, work.match ? tried.fares : {}); if (done.problem) { drawBar(); return; }
    Object.assign(save, done.save); work = null; waiting.write(saved, null); ctx.keep(); ctx.notice('Your changes are saved.'); ctx.redraw();
  }
  function onSubmit(e) { e.preventDefault(); const name = typedName().trim(), key = work.service.nextId; if (!name) return; change({ nextId: key + 1, profiles: [...work.service.profiles, fresh(key, name, making.from)] }); ctx.go(`#service/${key}`); }
  function onChange(e) {
    const t = e.target, d = t.dataset;
    if (d.band) change({ bands: work.service.bands.map((x, i) => (i === Number(d.band) ? Number(t.value) : x)) }); else if (d.own !== undefined) { const { [asking]: _, ...own } = work.service.own; if (Number(t.value)) own[asking] = Number(t.value); change({ own }); asking = null; }
    else if (d.tick) { const [key, what] = d.tick.split('.'); edit((_, c) => { c.items[key][what] = t.checked; }); } else if (d.pick) { const [key, what] = d.pick.split('.'); edit((_, c) => { c.items[key][what] = Number(t.value); }); } else if (d.copy !== undefined && t.value) edit((p) => { p.cabins[cabin] = { ...structuredClone(p.cabins[t.value]), lounge: tierNow(p, t.value) }; }); else if (d.lounge !== undefined) edit((_, c) => { c.lounge = Number(t.value) || null; });
    else if (d.pickFlight !== undefined) flight = t.value; else if (d.match !== undefined) { work.match = t.checked; remember(); drawBar(); root.querySelector('[data-match]')?.focus(); return; } else { if (d.name !== undefined && !t.value.trim()) { t.value = current().name; ctx.notice(`A profile needs a name, so this one is still ${current().name}.`); } if (t.type === 'number') t.value = d.fee ? current()[d.fee] : d.price ? set().items[d.price].price : set().wifiPrice; return; }
    draw();
  }
  function onInput(e) {
    const t = e.target, d = t.dataset, v = Number(t.value); if (editing === null || t.type === 'checkbox' || t.matches('select')) return; const grade = (names) => { t.style.setProperty('--v', v / t.max); t.setAttribute('aria-valuetext', names[v]); t.nextElementSibling.textContent = names[v]; };
    if (d.q) { edit((_, c) => { c.items[d.q].q = v; }); grade(find(items, d.q).quality); } else if (d.library !== undefined) { edit((_, c) => { c.library = v; }); grade(rules.library.levels.map((x) => x.name)); }
    else if (d.price) edit((_, c) => { c.items[d.price].price = limit(v, t.min, t.max); }); else if (d.wifiPrice !== undefined) edit((_, c) => { c.wifiPrice = limit(v, t.min, t.max); }); else if (d.fee) edit((p) => { p[d.fee] = limit(v, t.min, t.max); }); else if (d.name !== undefined) { const name = t.value.trim(); if (name) edit((p) => { p.name = name; }); } else return;
    refresh();
  }
  const slide = (key, i) => { const from = Math.max(0, Math.min(count - 1, i)); if (from === set().items[key].from) return false; edit((_, c) => { c.items[key].from = from; }); return true; };
  function onDown(e) { const g = e.target.closest('.grip'); drag = null; if (!g) return; e.preventDefault(); drag = { key: g.dataset.grip, box: g.closest('.serve-lane').getBoundingClientRect() }; root.classList.add('is-gripping'); }
  function onMove(e) { if (drag && slide(drag.key, Math.round(((e.clientX - drag.box.left) / drag.box.width) * count))) refresh(); }
  function onUp() { if (!drag) return; const { key } = drag; drag = null; root.classList.remove('is-gripping'); draw(); root.querySelector(`[data-grip="${key}"]`)?.focus({ preventScroll: true }); }
  function onKey(e) {
    if (e.key === 'Escape' && (making || asking !== null)) { root.querySelector('[data-shut]').click(); return; }
    const g = e.target.closest?.('.grip'), by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!g || !by) return; e.preventDefault(); if (slide(g.dataset.grip, set().items[g.dataset.grip].from + by)) draw();
  }
  // Only the city tags depend on the exact width. Everything else keeps what is being typed.
  const onSize = () => { if (editing !== null) drawTrip(placeStops()); };
  root.addEventListener('click', onClick); root.addEventListener('submit', onSubmit); root.addEventListener('change', onChange); root.addEventListener('input', onInput); root.addEventListener('pointerdown', onDown);
  document.addEventListener('keydown', onKey); addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('resize', onSize);
  ctx.relayout = draw; draw();
  return () => { clearTimeout(timer); document.removeEventListener('keydown', onKey); removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('resize', onSize); };
}
