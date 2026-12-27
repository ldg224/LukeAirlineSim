// Gates other airlines hold. Sharing: using one, or lending ours, for some hours of the week. Swapping: trading a lease, taking one over or handing one over. Renting a gate from the airport is on that airport's own page.
import { esc, icon, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { dealParts } from '../deals.js';
import { airlineOf, airlinesAt } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { DAY, MINUTE, WEEK, localAt, minutesOf, weekday } from '../../sim/clock.js';
import { gatesAt, othersGates, gatePlan, gateUse, hoursAWeek, clash, ownShare, rentOf, turnsAt, fits } from '../../sim/gates.js';
import { moveGate } from '../../sim/systems/gates.js';
import { mostTheyPay } from '../../sim/systems/partnerships.js';
import { refMonday } from '../../sim/timetable.js';
import { chanceOf, chanceWord, dealsOf, gatePrice, gateWorth } from '../../sim/partnerships.js';
import { weekByRoute } from '../../sim/routes.js';

export const styles = ['partners.tokens', 'partners'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt } = ctx, { gates: rules, swaps, shown } = world.partnerships, part = dealParts(root, ctx, draw), { city, row, gateName } = part, two = (n) => String(n).padStart(2, '0'), clock = (m) => `${two(Math.floor(m / 60))}:${two(m % 60)}`, monday = () => refMonday(ctx.now()) * DAY, BOARD = { bridge: 'Bridge', bus: 'Bus', walk: 'Walk Out' }, full = () => [{ days: [...WEEK], from: clock(rules.startAt * 60), until: clock((rules.startAt + rules.lengths[0]) * 60) }];
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, swap: false, chosen: null, windows: full(), rent: 100, at: null, way: 'swap', takes: null, gives: null, money: 0 };
  const taken = (airport, gate) => dealsOf(ctx.save, 'gate').some((d) => !d.lent && d.airport === airport && d.gate === gate), served = () => [...new Set(ctx.save.routes.flatMap((r) => r.ends))], ours = (iata) => turnsAt(world, ctx.save, iata, monday()).filter((t) => !t.abroad);
  // Their gates that fit an aircraft of ours which stops there.
  const theirGates = () => served().flatMap((iata) => { const gates = othersGates(world, iata, ctx.save); if (!gates.length) return []; const stops = ours(iata); return gates.filter((g) => stops.some((t) => fits(world, g, t.size))).map((g) => ({ ...g, airport: iata })); });
  function offers() {
    const day = part.day(), theirs = theirGates().filter((g) => !taken(g.airport, g.id)).map((g) => ({ kind: 'gate', airline: g.airline, airport: g.airport, gate: g.id, rent: g.weekly, free: g.freeHoursADay, boarding: g.boarding }));
    const mine = ctx.save.gates.list.flatMap((x) => { const { freeHoursADay } = gateUse(world, gatePlan(world, ctx.save, x.at, monday()), x.gate); return flyersAt(x.at, day).map((airline) => ({ kind: 'gate', lent: true, airline, airport: x.at, gate: x.gate, rent: x.weekly, free: freeHoursADay })); });
    return [...theirs.sort((a, b) => b.free - a.free), ...mine];
  }
  const flyersAt = (iata, day) => { const { country } = airportOf(world, iata); return airlinesAt(world, ctx.save, iata, day).filter((a) => a.routes.some((r) => r.route.split('-').every((c) => airportOf(world, c).country === country))).slice(0, shown).map((a) => a.airline); };
  // One airport at a time: those with a gate to use or to trade, starting with the one where we stop most.
  function airports() {
    const gates = theirGates(), list = [...new Set([...gates.map((g) => g.airport), ...ctx.save.gates.list.map((x) => x.at)])];
    if (!list.includes(kept.at)) kept.at = list.length ? list.reduce((most, x) => (ours(x).length > ours(most).length ? x : most)) : null;
    return list.map((iata) => ({ iata, name: city(iata), gates: gates.filter((g) => g.airport === iata).length })).sort((a, b) => a.name.localeCompare(b.name));
  }
  let all = []; const keyOf = (x) => `${x.airline} ${x.airport} ${x.gate} ${x.lent ? 'lent' : ''}`, chosen = () => all.find((x) => keyOf(x) === kept.chosen);

  // Sharing by the hour.
  const fair = (x) => gatePrice(world, x.rent, hoursAWeek(kept) / WEEK.length, x.lent), says = (v) => `${fmt.money(Math.round((fair(chosen()) * v) / 100))} <small>a Week</small>`;
  const share = () => { const { free, rent, boarding, ...x } = chosen(); return { ...x, windows: kept.windows, weekly: Math.round((fair(chosen()) * kept.rent) / 100), ...part.termDates(kept) }; };
  // Every stop without a gate of ours, once each, with the days and hours it needs.
  function stops(x) {
    const { zone } = airportOf(world, x.airport), gate = gatesAt(world, x.airport).find((g) => g.id === x.gate), found = new Map();
    for (const t of gatePlan(world, ctx.save, x.airport, monday()).filter((y) => !y.abroad && !y.own && fits(world, gate, y.size) && y.leavesAt - y.landsAt < DAY / 2)) { const a = localAt(t.landsAt - rules.marginMinutes * MINUTE, zone), b = localAt(t.leavesAt + rules.marginMinutes * MINUTE, zone); if (a.day !== b.day) continue; const step = rules.stepMinutes, key = `${t.n} ${t.next}`, one = found.get(key) ?? { n: t.n, next: t.next, days: [], from: a.minutes, until: b.minutes }; one.days.push(weekday(a.day)); one.from = Math.floor(Math.min(one.from, a.minutes) / step) * step; one.until = Math.min(Math.ceil(Math.max(one.until, b.minutes) / step) * step, 24 * 60 - 1); found.set(key, one); }
    return [...found.values()];
  }
  function windows() {
    const x = chosen(), list = x.lent ? [] : stops(x), code = ctx.save.airline.iata;
    return `${list.length ? `<div class="field"><label for="pa-stop">Fill From a Stop</label><select id="pa-stop"><option value="">Choose a Stop</option>${list.map((s, i) => `<option value="${i}">${esc(code)}${s.n} then ${esc(code)}${s.next}, ${clock(s.from)} to ${clock(s.until)}</option>`).join('')}</select><small>Stops with no gate of your own</small></div>` : ''}
      ${kept.windows.map((w, i) => `<div class="pa-window"><div class="pa-days" role="group" aria-label="Days">${WEEK.map((d) => `<button type="button" data-day="${i} ${d}" aria-pressed="${w.days.includes(d)}">${d}</button>`).join('')}</div><div class="field"><label for="pa-from-${i}">From</label><input type="time" id="pa-from-${i}" data-time="${i} from" value="${w.from}"></div><div class="field"><label for="pa-until-${i}">Until</label><input type="time" id="pa-until-${i}" data-time="${i} until" value="${w.until}"></div>${kept.windows.length > 1 ? `<button type="button" class="button" data-remove="${i}" aria-label="Remove these hours">${icon('x')}</button>` : ''}</div>`).join('')}<button type="button" class="button" data-add>Add Hours</button>`;
  }
  const profit = (save) => weekByRoute(world, save, ctx.now()).reduce((n, r) => n + r.week.profit, 0), withShare = (save, airport) => { const now = ownShare(world, save, airport, ctx.now()); return { now, save: { ...save, gates: { ...save.gates, share: { ...save.gates.share, [airport]: now } } } }; };
  const effect = (airport, { now, save }) => `${row('Stops at Your Own Gates', fmt.percent(now), `of your domestic stops, now ${fmt.percent(ctx.save.gates.share[airport] ?? 0)}`)}${row('Change in Flight Profit', fmt.change(Math.round(profit(save) - profit(ctx.save))), 'a week, before the rent above')}`;
  // The hours asked for on the fullest day.
  const longest = () => Math.max(...WEEK.map((d) => hoursAWeek({ windows: kept.windows.map((w) => ({ ...w, days: w.days.filter((x) => x === d) })) }))), wrongHours = (x) => (kept.windows.some((w, i) => kept.windows.some((v, k) => k > i && clash({ windows: [w] }, { windows: [v] }))) ? 'Two of these overlap.' : kept.windows.some((w) => minutesOf(w.until) <= minutesOf(w.from)) ? 'Each time must end after it starts.' : longest() > x.free ? `This gate is only free about ${fmt.whole(x.free)} hours a day.` : '');
  function shareResult() {
    const x = chosen(), wrong = wrongHours(x); if (wrong) return `<p class="bad" role="status">${wrong}</p>`; const a = share(), save = { ...ctx.save, partnerships: { ...ctx.save.partnerships, deals: [...part.mine().deals, { ...a, id: 0, since: 0 }] } };
    return `${part.chance(a)}<dl>${row('Gate', gateName(x.airport, x.gate), city(x.airport))}${row('Hours', fmt.whole(hoursAWeek(a)), 'a week')}${row(x.lent ? 'They Pay You' : 'You Pay Them', x.lent ? fmt.change(a.weekly) : fmt.money(a.weekly), 'a week')}${effect(x.airport, withShare(save, x.airport))}</dl>${part.send(a)}<p class="hint">Our estimate, for a normal week. The usual rent is ${fmt.money(fair(x))}.</p>`;
  }
  const shareSide = () => { const x = chosen(); return x ? `<h2>${named(airlineOf(world, x.airline))}</h2><div class="pa-terms"><div class="pa-hours" data-windows>${windows()}</div>${part.slide('rent', x.lent ? 'Rent You Ask' : 'Rent You Offer', { least: 0, most: rules.rentMostTimes * 100, step: rules.rentStep }, kept.rent, says)}${part.dates(kept)}</div><div class="pa-result" data-result aria-live="polite">${shareResult()}</div>` : '<p class="empty">Choose a gate to see what the deal would bring.</p>'; };

  // Trading leases. The gate we want sets the airport and airline; without one, our gate and a chosen airline do.
  const own = () => ctx.save.gates.list.map((x) => ({ ...gatesAt(world, x.at).find((g) => g.id === x.gate), airport: x.at, weekly: x.weekly })), wanted = () => theirGates().find((g) => `${g.airport} ${g.id}` === kept.takes), given = () => own().find((g) => `${g.airport} ${g.id}` === kept.gives);
  function trade() {
    const takes = kept.way === 'hand' ? null : wanted(), gives = kept.way === 'take' ? null : given(), airport = (takes ?? gives)?.airport; if ((kept.way !== 'hand' && !takes) || (kept.way !== 'take' && !gives) || (takes && gives && takes.airport !== gives.airport)) return null; const airline = takes?.airline ?? kept.to; if (!airline) return null;
    return { kind: 'swap', airline, airport, ...(takes && { takes: takes.id }), ...(gives && { gives: gives.id }), money: kept.money, ...part.termDates({ begins: kept.begins }) };
  }
  const payRange = (a) => { const { step } = swaps, round = (v) => Math.floor(v / step) * step; return { least: -round(mostTheyPay(world, a)), most: round(swaps.payMostTimes * rentOf(world, gatesAt(world, a.airport).find((g) => g.id === (a.takes ?? a.gives)))), step }; }, paySays = (v) => (v ? `${fmt.money(Math.abs(v))} <small>${v > 0 ? 'You Pay' : 'They Pay'}</small>` : 'Nothing');
  function tradeResult() {
    const a = trade(), side = (id) => (id ? gatesAt(world, a.airport).find((g) => g.id === id) : null), get = side(a.takes), give = side(a.gives), save = JSON.parse(JSON.stringify(ctx.save)); moveGate(world, save, save.gates, { day: part.today(), at: ctx.now(), pay() {}, resell() {} }, a); const rent = (g) => (g ? rentOf(world, g) : 0), cell = (g, of) => `<td>${g ? of(g) : 'None'}</td>`, line = (name, of) => `<tr><th>${name}</th>${cell(give, of)}${cell(get, of)}</tr>`;
    return `<table class="pa-weeks"><thead><tr><th></th><th>You Give</th><th>You Get</th></tr></thead><tbody>${line('Gate', (g) => `${esc(g.name)}, ${esc(g.terminal)}`)}${line('Aircraft Size', (g) => g.size)}${[get, give].some((g) => BOARD[g?.boarding]) ? line('Boarding', (g) => BOARD[g.boarding] ?? 'Not Known') : ''}${line('Rent a Week', (g) => fmt.money(rent(g)))}${line('Worth', (g) => fmt.money(gateWorth(world, a.airport, g.id)))}</tbody></table>${part.chance(a)}<dl>${row('Change in Your Rent', fmt.change(rent(get) - rent(give)), 'a week')}${effect(a.airport, withShare(save, a.airport))}</dl>${part.send(a)}<p class="hint">Our estimate. What a gate is worth is some weeks of its rent, more with a bridge.</p>`;
  }
  function tradeSide() {
    const a = trade(); if (!a) return `<p class="empty">${kept.way === 'swap' ? 'Choose a gate of yours and one of theirs.' : kept.way === 'take' ? 'Choose the gate you want.' : 'Choose a gate of yours and an airline.'}</p>`; const range = payRange(a); kept.money = Math.max(range.least, Math.min(range.most, kept.money));
    return `<h2>${named(airlineOf(world, a.airline))}</h2><div class="pa-terms">${part.slide('money', 'Payment', range, kept.money, paySays)}</div><div class="pa-result" data-result aria-live="polite">${tradeResult()}</div>`;
  }
  const side = () => (kept.swap ? tradeSide() : shareSide()), result = () => (kept.swap ? tradeResult() : shareResult());

  const pick = (name, value, on, title, text, note) => `<label class="pa-pick"><input type="radio" name="${name}" value="${esc(value)}" ${on ? 'checked' : ''}><span><b>${title}</b><small>${text}</small></span><small>${note}</small></label>`, facts = (g) => `${BOARD[g.boarding] ? `${BOARD[g.boarding]}, ` : ''}Size ${g.size}`;
  const sharePick = (x) => pick('pa-gate', keyOf(x), kept.chosen === keyOf(x), named(airlineOf(world, x.airline)), `${gateName(x.airport, x.gate)}${BOARD[x.boarding] ? `. ${BOARD[x.boarding]}` : ''}`, x.lent ? chanceWord(world, chanceOf(world, ctx.save, { kind: 'gate', lent: true, airline: x.airline, day: part.day() }).percent) : `Free ${fmt.whole(x.free)} Hours a Day`);
  const group = (title, text, list, empty) => `<section class="card"><header class="card-head"><div><h2>${title}</h2><p>${text}</p></div></header>${list.length ? `<div class="pa-picks">${list.join('')}</div>` : `<p class="empty">${empty}</p>`}</section>`;
  const noneOurs = () => (ctx.save.gates.list.length ? `You rent no gates in ${city(kept.at)}. Choose another airport to use one you have.` : 'You rent no gates. Rent one on an airport’s own page, under Gates.');
  function sharing(none) { const here = all.filter((x) => x.airport === kept.at), theirs = here.filter((x) => !x.lent), mine = here.filter((x) => x.lent); return `${group('Gates You Could Use', 'Domestic gates your aircraft fit. Passengers pay a little more to use your own gate.', theirs.map(sharePick), none)}${group('Airlines That Could Use Yours', 'They fly from an airport where you rent a gate.', mine.map(sharePick), noneOurs())}`; }
  function trading(none) {
    const mine = own().filter((g) => g.airport === kept.at), want = theirGates().filter((g) => g.airport === kept.at), WAYS = { swap: ['Swap', 'Trade one of your gates for one of theirs. Each side takes over the other\'s rent.'], take: ['Take Over', 'Their gate becomes yours, and so does its rent.'], hand: ['Hand Over', 'Your gate becomes theirs, and you stop paying its rent.'] };
    return `<section class="card"><header class="card-head"><div><h2>Swap or Move a Gate</h2><p>${WAYS[kept.way][1]}</p></div></header><div class="pa-form"><div class="segment" role="group" aria-label="What to do">${Object.entries(WAYS).map(([key, [name]]) => `<button type="button" data-way="${key}" aria-pressed="${key === kept.way}">${name}</button>`).join('')}</div></div></section>
      ${kept.way === 'take' ? '' : group('Your Gate', 'The one you would give up.', mine.map((g) => pick('pa-gives', `${g.airport} ${g.id}`, kept.gives === `${g.airport} ${g.id}`, gateName(g.airport, g.id), facts(g), `${fmt.money(g.weekly)} a Week`)), noneOurs())}
      ${kept.way === 'hand' ? (given() ? group('Who Gets It', 'Airlines with domestic flights there.', flyersAt(given().airport, part.day()).map((id) => pick('pa-to', id, kept.to === id, named(airlineOf(world, id)), airlineOf(world, id).iata, '')), 'No other airline flies there.') : '') : group('Their Gate', 'The one you would get.', want.map((g) => pick('pa-takes', `${g.airport} ${g.id}`, kept.takes === `${g.airport} ${g.id}`, gateName(g.airport, g.id), `${named(airlineOf(world, g.airline))}. ${facts(g)}`, `${fmt.money(g.weekly)} a Week`)), none)}`;
  }
  function draw() {
    all = offers(); const places = airports(), none = places.some((x) => x.gates) ? `No other airline has a gate for you in ${city(kept.at)}. Choose another airport.` : 'None yet. You need domestic flights at a big airport where other airlines rent gates. Each airport’s own page says who has them, under Gates.';
    const main = kept.swap ? trading(none) : sharing(none), beside = side();
    root.innerHTML = `<div class="page pa-page">${pageHead('Gate Partnerships', 'Share a gate with another airline for some hours of the week, or trade gates for good.')}
      ${part.running('Your Gate Deals', ['gate', 'swap'], (d) => (d.kind === 'swap' ? '' : `<b>${fmt.change(d.lent ? d.weekly : -d.weekly)}</b><small>a week, ${fmt.whole(hoursAWeek(d))} hours</small>`))}
      <div class="pa-bar"><div class="segment" role="group" aria-label="Kind of gate deal"><button type="button" data-swap="" aria-pressed="${!kept.swap}">Share by the Hour</button><button type="button" data-swap="yes" aria-pressed="${kept.swap}">Swap or Move</button></div>${places.length ? `<div class="field"><label for="pa-at">Airport</label><select id="pa-at">${places.map((x) => `<option value="${x.iata}" ${x.iata === kept.at ? 'selected' : ''}>${x.name}, ${fmt.count(x.gates, 'Gate', 'Gates')}</option>`).join('')}</select></div>` : ''}</div>
      <div class="pa-build"><div class="pa-stack">${main}</div><section class="card pa-side" data-side>${beside}</section></div></div>`;
  }
  const $ = (s) => root.querySelector(s), aside = () => { $('[data-side]').innerHTML = side(); }, again = () => { if (!kept.swap) { const out = $('[data-says="rent"]'); if (out) out.innerHTML = says(kept.rent); } if ($('[data-result]')) $('[data-result]').innerHTML = result(); }, rows = (focus) => { $('[data-windows]').innerHTML = windows(); again(); $(focus)?.focus(); };
  function onClick(e) {
    const { target: t } = e, on = t.closest('[data-swap]'), way = t.closest('[data-way]')?.dataset.way, d = t.closest('[data-day]')?.dataset.day, gone = t.closest('[data-remove]')?.dataset.remove; if (on) { kept.swap = Boolean(on.dataset.swap); draw(); $(`[data-swap="${on.dataset.swap}"]`).focus(); } if (way) { kept.way = way; draw(); $(`[data-way="${way}"]`).focus(); }
    if (d) { const [i, name] = d.split(' '), w = kept.windows[i]; w.days = WEEK.filter((x) => (x === name) !== w.days.includes(x)); rows(`[data-day="${d}"]`); } if (gone) { kept.windows.splice(Number(gone), 1); rows('[data-add]'); } if (t.closest('[data-add]')) { kept.windows.push(full()[0]); rows(`[data-time="${kept.windows.length - 1} from"]`); }
    if (t.closest('[data-send]')) part.ask(kept.swap ? trade() : share());
  }
  function onInput(e) { const { target: t } = e; if (t.matches('[data-term]')) { if (t.dataset.term === 'money') kept.money = part.slid(t, paySays); else kept.rent = part.slid(t, says); again(); } if (t.matches('[data-date]')) { part.dated(t, kept); again(); } if (t.dataset.time && t.value) { const [i, end] = t.dataset.time.split(' '); kept.windows[i][end] = t.value; again(); } }
  function onChange(e) { const { target: t } = e; if (t.id === 'pa-at') { Object.assign(kept, { at: t.value, chosen: null, takes: null, gives: null, to: null }); draw(); $('#pa-at').focus(); return; } if (t.name === 'pa-gate') { kept.chosen = t.value; kept.windows = full(); kept.rent = 100; aside(); } if (t.id === 'pa-stop' && t.value) { const s = stops(chosen())[t.value]; kept.windows = [{ days: WEEK.filter((d) => s.days.includes(d)), from: clock(s.from), until: clock(s.until) }]; rows('#pa-stop'); } if (t.name === 'pa-takes') { kept.takes = t.value; aside(); } if (t.name === 'pa-gives') { kept.gives = t.value; draw(); $('[name="pa-gives"]:checked').focus(); } if (t.name === 'pa-to') { kept.to = t.value; aside(); } }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('change', onChange); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); };
}
