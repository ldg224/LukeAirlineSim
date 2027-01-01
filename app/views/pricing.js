// Fares for every cabin, route and date. Cabins and routes are one draft with one button to save it, and a special fare for some dates is added by itself.
import { esc, icon, pill, placeName, pageHead, profitChange } from '../dom.js';
import { weekProfit } from '../../sim/routes.js';
import { airportOf } from '../../sim/demand.js';
import { unsaved } from '../unsaved.js';
import { DAY, WEEK } from '../../sim/clock.js';
import { cabinFare, cabinPercent } from '../../sim/seating.js';
import { usualTimes } from '../../sim/service.js';
import { percentLimits, routeRows, filledBy, pricedCabins, planesWith, draftOf, withFares, setCabin, movedFares, tryDraft, tryDate, weeksAhead, holidaysAhead } from '../../sim/pricing.js';

export const needs = ['pricing'];
export const styles = ['pricing.tokens', 'pricing'];

const dayText = (day) => (Number.isFinite(day) ? new Date(day * DAY).toISOString().slice(0, 'yyyy-mm-dd'.length) : ''), dayOf = (text) => Date.parse(text) / DAY;
// When a seat is kept for someone changing planes, by the ids in data/connections.json.
const HOLD = [['off', 'Never'], ['well', 'When It Pays Well'], ['any', 'Whenever It Pays']];
// What the player has changed and not saved. It lasts while the game is open, so looking at another page loses nothing.
let kept = null;

export function show(root, ctx) {
  const { world, fmt, fig, isPhone } = ctx, { pricing: rules, cabinFares } = world, save = () => ctx.save, now = () => ctx.now(), city = (iata) => esc(placeName(airportOf(world, iata))), nameOf = (route) => `${city(route.ends[0])} to ${city(route.ends[1])}`;
  const last = world.cabin.classes.at(-1), routeOf = (id) => save().routes.find((r) => r.id === id), today = () => Math.floor(now() / DAY);
  if (!routeRows(world, save(), now()).length) { root.innerHTML = `<div class="page">${pageHead('Pricing', 'What every seat sells for, by cabin, route and date.')}<section class="card"><header class="card-head"><h2>Nothing for Sale Yet</h2></header><p class="empty">Fares appear here once an aircraft with seats has a week of flights. Look in the menu under Network, in Routes.</p></section></div>`; return; }
  const waiting = unsaved(ctx, 'pricing'), from = () => JSON.stringify([save().pricing.cabins, save().pricing.routes]);
  if (kept?.founded !== save().foundedAt) kept = { founded: save().foundedAt, draft: { ...draftOf(save()), ...waiting.read(from()) }, scope: '', ticked: new Set(), date: null };
  kept.draft = { ...kept.draft, flights: draftOf(save()).flights }; // A flight's own fare is set on its own page, so they are always the saved ones here.
  const same = () => JSON.stringify([kept.draft.cabins, kept.draft.routes]) === JSON.stringify([save().pricing.cabins, save().pricing.routes]) && !Object.keys(kept.draft.fares).length;
  // Every cabin of the airline moved together. Routes and flights with a fare of their own stay as they are.
  const within = (kind, v) => { const [low, high] = percentLimits(world, kind); return Math.max(low, Math.min(high, v)); }, allAt = (by) => [...pricedCabins(world, save()), last].every((c) => (kept.draft.cabins[c.id] ?? 100) === within(c.id, 100 + by));
  const special = () => (kept.date ??= { from: today() + 1, until: today() + WEEK.length, percent: rules.special.start, route: '' });

  root.innerHTML = `<div class="page pricing-page">${pageHead('Pricing', 'What every seat sells for, by cabin, route and date. People who have booked keep their price.')}
    <section class="card pr-cabins"><header class="card-head"><div><h2>Cabin Fares</h2><p data-follows></p></div><div class="field is-inline pr-scope"><label for="pr-scope">Set For</label><select id="pr-scope"></select></div></header><div class="pr-steps pr-presets" role="group" aria-label="Every cabin together"><span>Every Cabin</span>${rules.presets.map((p) => `<button type="button" class="button" data-preset="${p}" aria-pressed="false">${p ? `${Math.abs(p)}% ${p > 0 ? 'More' : 'Less'}` : 'Usual Fares'}</button>`).join('')}</div><ul data-cabins></ul></section>
    <section class="card pr-routes"><header class="card-head"><div><h2>Fares by Route</h2><p>How full each cabin gets in a normal week.</p></div><div class="pr-steps" role="group" aria-label="Change the ${esc(last.name)} fare on ticked routes"><span data-ticked></span>${[...rules.steps.slice(0, rules.steps.length / 2), null, ...rules.steps.slice(rules.steps.length / 2)].map((p) => `<button type="button" class="button" data-step="${p ?? ''}">${p === null ? 'Follow the Airline' : `${Math.abs(p)}% ${p > 0 ? 'More' : 'Less'}`}</button>`).join('')}</div></header><div data-routes></div></section>
    <section class="card pr-hold"><header class="card-head"><div><h2>Seats for Connections</h2><p>People changing planes get the empty seats. A seat can also be kept for them when their ticket pays more than the fares it turns away. Codeshare trips only get empty seats.</p></div></header><div class="pr-steps pr-presets" role="group" aria-label="Seats for Connections">${HOLD.map(([id, name]) => `<button type="button" class="button" data-hold="${id}">${name}</button>`).join('')}</div></section>
    <section class="card pr-year"><header class="card-head"><div><h2>Busy and Quiet Weeks</h2><p>People flying on your routes against an average week. Our estimate.</p></div></header><ol data-year></ol></section>
    <div class="pair"><section class="card pr-dates"><header class="card-head"><h2>Busiest Dates Ahead</h2></header><ul data-holidays></ul><div data-specials></div></section>
    <section class="card pr-new"><header class="card-head"><div><h2>Special Fare</h2><p>For flights that leave on these dates.</p></div></header><form data-form></form></section></div>
    <section class="card forecast pr-bar" aria-label="Effect" hidden></section></div>`;
  const $ = (s) => root.querySelector(s), signs = (n) => `${fmt.percent(Math.abs(n))} ${n > 0 ? 'More' : 'Fewer'} People`, span = (x) => (x.from === x.until ? fmt.day(x.from * DAY, 'UTC') : `${fmt.day(x.from * DAY, 'UTC')} to ${fmt.day(x.until * DAY, 'UTC')}`);
  const monthName = new Intl.DateTimeFormat(world.settings.locale, { month: 'short', timeZone: 'UTC' });
  let before = [], after = [];

  function drawCabins() {
    const list = pricedCabins(world, save()), next = withFares(save(), kept.draft, world, now()), scope = kept.scope && routeOf(kept.scope) ? kept.scope : '', shown = scope ? after.filter((r) => r.id === scope) : after, was = scope ? before.filter((r) => r.id === scope) : before, open = after.filter((r) => list.some((c) => planesWith(world, save(), r.id, c.id)));
    $('.pr-scope').hidden = !open.length; $('#pr-scope').innerHTML = `<option value="">Every Route</option>${open.map((r) => `<option value="${r.id}" ${r.id === scope ? 'selected' : ''}>${nameOf(r.route)}</option>`).join('')}`;
    const single = Object.keys(kept.draft.flights).length, base = kept.draft.cabins[last.id] ?? 100, [low, high] = percentLimits(world, last.id), at = (v) => (v - low) / (high - low), big = after.filter((r) => !r.route.own).sort((x, y) => y.sold - x.sold)[0];
    const alone = after.filter((r) => r.route.own).length, own = `${last.name} fare of ${alone > 1 ? 'their' : 'its'} own`;
    $('[data-follows]').textContent = `${alone ? `${fmt.count(alone, 'route has', 'routes have')} an ${own}, so nothing here changes it. Change it below, in Fares by Route.` : 'Every route uses these fares, and so will new ones.'}${single ? ` ${fmt.count(single, 'flight number has', 'flight numbers have')} a fare of ${single > 1 ? 'their' : 'its'} own.` : ''}`;
    $('.pr-presets').hidden = Boolean(scope); root.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', allAt(Number(b.dataset.preset))));
    const economy = scope ? '<span class="pr-only">Change it below, in Fares by Route.</span>' : `<div class="fare"><div class="rail"><input type="range" data-cabin="${last.id}" min="${low}" max="${high}" step="5" value="${base}" style="--v:${at(base)}" aria-label="${esc(last.name)} fare" aria-valuetext="${fmt.whole(base)}% of usual"><u style="--at:${at(100)}"></u><span style="--at:${at(100)}">Usual</span></div></div><div class="pr-price"><output>${big ? fmt.money(big.route.fares[0]) : `${fmt.whole(base)}%`}</output><small><b>${big ? `${fmt.whole(base)}% of Usual` : 'Of Usual'}</b>${big ? nameOf(big.route) : 'For New Routes'}</small></div>`;
    const fills = (kind) => { const a = filledBy(was, kind), b = filledBy(shown, kind); return b === null ? '<div class="pr-fill"><small>Not Flying</small></div>' : `<div class="pr-fill"><b>${fmt.percent(b)} Full</b><span class="meter"><i style="--v:${b}"></i></span><small>${a !== null && fmt.percent(a) !== fmt.percent(b) ? `Now ${fmt.percent(a)}` : ''}</small></div>`; };
    $('[data-cabins]').innerHTML = list.map((c) => {
      const percent = cabinPercent(next, scope, c.id), { lowestPercent: low, highestPercent: high } = cabinFares, where = shown.filter((r) => r.cabins.some((x) => x.id === c.id)).sort((x, y) => y.sold - x.sold)[0], id = where?.id ?? shown[0].id, route = next.routes.find((r) => r.id === id), at = (v) => (v - low) / (high - low), own = scope && kept.draft.routes[scope]?.[c.id] !== undefined;
      return `<li style="--c:var(--class-${c.id})"><div class="pr-name"><b>${esc(c.name)}</b><small>${scope ? (own ? 'Own Fare on This Route' : 'Same as Every Route') : `On ${fmt.count(c.aircraft, 'Aircraft', 'Aircraft')}`}</small></div>
        <div class="fare"><div class="rail"><input type="range" data-cabin="${c.id}" min="${low}" max="${high}" step="5" value="${percent}" style="--v:${at(percent)}" aria-label="${esc(c.name)} fare" aria-valuetext="${fmt.one((usualTimes(world, c.id, ...id.split('-')) * percent) / 100)} times ${esc(last.name)}"><u style="--at:${at(100)}"></u><span style="--at:${at(100)}">Usual</span></div></div>
        <div class="pr-price"><output>${fmt.money(cabinFare(world, next, id, c.id, route.fares[0]))}</output><small><b>${fmt.one((usualTimes(world, c.id, ...id.split('-')) * percent) / 100)} Times ${esc(last.name)}</b>${scope ? '' : `${nameOf(route)}`}</small></div>${fills(c.id)}${own ? `<button type="button" class="button" data-same="${c.id}">Same as Every Route</button>` : ''}</li>`;
    }).join('') + `<li class="is-last" style="--c:var(--class-${last.id})"><div class="pr-name"><b>${esc(last.name)}</b><small>${scope ? '' : 'Every Route Without Its Own'}</small></div>${economy}${fills(last.id)}</li>`;
  }

  const told = (r) => { const out = r.cabins.filter((c) => c.early), few = r.cabins.filter((c) => c.empty), days = (c) => Math.max(1, Math.round(c.early)), name = (c) => esc(world.service.cabins[c.id].short); return [...out.map((c) => pill(`${name(c)} Sells Out ${fmt.count(days(c), 'Day', 'Days')} Early`, 'is-good')), ...few.map((c) => pill(`${name(c)} Mostly Empty`, 'is-warn'))].join(''); };
  function drawRoutes() {
    const both = (v) => (v[0] === v[1] ? fmt.money(v[0]) : `${fmt.money(v[0])} and ${fmt.money(v[1])}`), price = (r) => { const v = r.route.fares, old = before.find((x) => x.id === r.id).route.fares, by = Math.round((r.times - 1) * 100); return `<b>${both(v)}</b><small>${old.join() !== v.join() ? `Now ${both(old)}` : by ? `${Math.abs(by)}% ${by > 0 ? 'Above' : 'Below'} Usual` : 'Usual Fare'}${r.route.own ? ', Its Own' : ''}</small>`; };
    const bars = (r) => `<div class="pr-bars">${r.cabins.map((c) => `<span style="--c:var(--class-${c.id})"><small>${esc(world.service.cabins[c.id].short)}</small><span class="meter"><i style="--v:${c.filled}"></i></span><b>${fmt.percent(c.filled)}</b></span>`).join('')}</div>`, tick = (r) => `<input type="checkbox" data-tick="${r.id}" aria-label="${nameOf(r.route)}" ${kept.ticked.has(r.id) ? 'checked' : ''}>`, all = after.every((r) => kept.ticked.has(r.id)), profit = (r) => `<b class="${r.profit < 0 ? 'bad' : ''}">${fmt.change(Math.round(r.profit / 100) * 100)}</b><small class="is-extra"> a Week</small>`;
    $('[data-routes]').innerHTML = isPhone() ? `<label class="tick pr-all"><input type="checkbox" data-all ${all ? 'checked' : ''}>Every Route</label><ul class="pr-list">${after.map((r) => `<li><label class="tick">${tick(r)}<b>${nameOf(r.route)}</b></label><div class="pr-price">${price(r)}</div>${bars(r)}<div class="pr-told">${told(r) || '<span class="dim">Steady</span>'}</div><div class="pr-profit">${profit(r)}</div></li>`).join('')}</ul>`
      : `<table class="pr-table"><thead><tr><th scope="col" class="tick"><input type="checkbox" data-all aria-label="Every Route" ${all ? 'checked' : ''}></th><th scope="col">Route</th><th scope="col" class="num">${esc(last.name)} Fare</th><th scope="col">Seats Filled</th><th scope="col" class="pr-sells">How It Sells</th><th scope="col" class="num pr-profit">Profit a Week</th></tr></thead><tbody>${after.map((r) => `<tr class="${kept.ticked.has(r.id) ? 'is-ticked' : ''}"><td class="tick">${tick(r)}</td><td><b>${nameOf(r.route)}</b><small>${fmt.count(r.flights, 'Flight', 'Flights')} a Week</small></td><td class="num">${price(r)}</td><td>${bars(r)}</td><td class="pr-sells"><div class="pr-told">${told(r) || '<span class="dim">Steady</span>'}</div></td><td class="num pr-profit">${profit(r)}</td></tr>`).join('')}</tbody></table>`;
    const n = after.filter((r) => kept.ticked.has(r.id)).length; $('[data-ticked]').textContent = n ? `${fmt.count(n, 'Route', 'Routes')} Ticked` : 'Tick Routes to Change'; root.querySelectorAll('[data-step]').forEach((b) => { b.disabled = !n; });
  }

  const held = () => save().pricing.hold ?? world.connections.hold.usual, drawHold = () => root.querySelectorAll('[data-hold]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.hold === held()));

  function drawYear() {
    const weeks = weeksAhead(world, save(), now(), isPhone() ? rules.phoneWeeks : rules.weeks), most = Math.max(...weeks.map((w) => Math.abs(w.times - 1))), month = (w) => new Date(w.monday * DAY).getUTCMonth(), high = weeks.reduce((a, b) => (b.times > a.times ? b : a)), low = weeks.reduce((a, b) => (b.times < a.times ? b : a)), date = special(), by = (w) => Math.round((w.times - 1) * 100);
    $('[data-year]').innerHTML = weeks.map((w, i) => { const text = `Week of ${fmt.day(w.monday * DAY, 'UTC')}, ${by(w) ? signs(w.times - 1) : 'about average'}`, on = date.from <= w.monday + WEEK.length - 1 && date.until >= w.monday; return `<li><button type="button" class="${by(w) < 0 ? 'is-low' : ''} ${w.special.length ? 'is-special' : ''}" data-week="${w.monday}" aria-pressed="${on}" aria-label="${text}" title="${text}" style="--v:${most ? Math.abs(w.times - 1) / most : 0}"><i></i>${w === high || w === low ? `<b>${by(w) > 0 ? '+' : ''}${by(w)}%</b>` : ''}</button><span>${!i || month(w) !== month(weeks[i - 1]) ? monthName.format(w.monday * DAY) : ''}</span></li>`; }).join('');
  }
  function drawDates() {
    const ahead = holidaysAhead(world, save(), now(), rules.nextHolidays), { dates } = save().pricing, on = (d) => (d.routes.length ? nameOf(routeOf(d.routes[0]) ?? { ends: d.routes[0].split('-') }) : 'Every Route');
    $('[data-holidays]').innerHTML = ahead.map((h, i) => `<li><div><b>${esc(h.name)}</b><small>${span(h)}</small></div><span class="good">${signs(h.times - 1)}</span><button type="button" class="button" data-holiday="${i}">Use Dates</button></li>`).join(''); $('[data-holidays]').ahead = ahead;
    $('[data-specials]').innerHTML = dates.length ? `<h3>Your Special Fares</h3><ul>${dates.map((d) => `<li><div><b>${Math.abs(d.percent)}% ${d.percent > 0 ? 'More' : 'Less'}</b><small>${span(d)}, ${on(d)}</small></div>${d.until < today() ? '<span class="dim">Over</span>' : d.from <= today() ? pill('On Now', 'is-good') : '<span></span>'}<button type="button" class="button" data-remove="${d.id}" aria-label="Remove the special fare for ${span(d)}">${icon('trash')}Remove</button></li>`).join('')}</ul>` : '';
  }
  // The dates typed so far, or what is wrong with them.
  function checked() { const d = special(), { mostDays } = rules.special; return !(d.from >= today()) ? 'Choose a first day from today on.' : !(d.until >= d.from) ? 'The last day has to be on or after the first.' : d.until - d.from >= mostDays ? `Choose ${fmt.whole(mostDays)} days or fewer.` : ''; }
  const asDate = (d) => ({ from: d.from, until: d.until, percent: d.percent, routes: d.route ? [d.route] : [] });
  function drawForm() {
    const d = special(), { lowest, highest, step } = rules.special, at = (v) => (v - lowest) / (highest - lowest);
    $('[data-form]').innerHTML = `<div class="field"><label for="pr-from">First Day</label><input type="date" id="pr-from" min="${dayText(today())}" value="${dayText(d.from)}"></div><div class="field"><label for="pr-until">Last Day</label><input type="date" id="pr-until" min="${dayText(today())}" value="${dayText(d.until)}"></div>
      <div class="field is-wide"><label for="pr-route">Routes</label><select id="pr-route"><option value="">Every Route</option>${after.map((r) => `<option value="${r.id}" ${r.id === d.route ? 'selected' : ''}>${nameOf(r.route)}</option>`).join('')}</select></div>
      <div class="fare is-wide"><label for="pr-percent">Fares</label><output class="price" data-percent></output><div class="rail"><input type="range" id="pr-percent" min="${lowest}" max="${highest}" step="${step}" value="${d.percent}" style="--v:${at(d.percent)}"><u style="--at:${at(0)}"></u><span style="--at:${at(0)}">No Change</span></div></div>
      <p class="pr-effect is-wide" aria-live="polite"></p><button type="submit" class="button">Add Special Fare</button>`;
    drawEffect();
  }
  let wait = 0;
  function drawEffect() {
    const d = special(), wrong = checked(), { lowest, highest } = rules.special; $('[data-percent]').textContent = d.percent ? `${Math.abs(d.percent)}% ${d.percent > 0 ? 'More' : 'Less'}` : 'No Change'; $('#pr-percent').style.setProperty('--v', (d.percent - lowest) / (highest - lowest)); $('[type="submit"]').disabled = Boolean(wrong) || !d.percent;
    const box = $('.pr-effect'); box.classList.toggle('bad', Boolean(wrong)); clearTimeout(wait); if (wrong || !d.percent) { box.textContent = wrong || 'Move the slider to see what a change would do.'; return; }
    // Trying out many weeks takes a moment, so it waits until the slider rests.
    wait = setTimeout(() => { const by = Math.round(tryDate(world, save(), asDate(d), now()) / 100) * 100; box.innerHTML = `About <b class="${by < 0 ? 'bad' : 'good'}">${fmt.money(Math.abs(by))} ${by < 0 ? 'less' : 'more'}</b> profit than now over these dates.`; }, world.settings.ui.settleMs);
  }

  function drawBar() {
    const bar = $('.pr-bar'), changed = !same(), { cabins, routes, fares } = kept.draft; waiting.write(from(), changed ? { cabins, routes, fares } : null); bar.hidden = !changed; if (!changed) return; const by = Math.round(tryDraft(world, save(), kept.draft, now()) / 100) * 100, said = profitChange(fmt, by, weekProfit(world, save(), now()), 100);
    bar.innerHTML = `<div class="likely"><small>${said.label}</small><div class="range ${by < 0 ? 'is-loss' : ''}">${fig(said.figure)}</div><p class="hint">${said.both}</p></div><p class="hint">Your changes are kept until you save them. Flights already on sale change too. Anyone who has booked keeps their price.</p><div class="begin"><div class="actions"><button type="button" class="button" data-undo>Undo</button><button type="button" class="button is-main" data-save><span>Save Fares</span></button></div><p class="answer"><small>${said.label}</small><b class="${by < 0 ? 'bad' : ''}">${said.figure}</b><small>${said.both}</small></p></div>`;
  }
  const count = () => { after = same() ? before : routeRows(world, withFares(save(), kept.draft, world, now()), now()); }, redraw = () => { count(); drawCabins(); drawRoutes(); drawBar(); };
  function drawAll() { before = routeRows(world, save(), now()); redraw(); drawHold(); drawYear(); drawDates(); drawForm(); }
  const hold = (selector, draw) => { draw(); root.querySelector(selector)?.focus({ preventScroll: true }); };

  function onInput(e) {
    const { cabin } = e.target.dataset;
    if (cabin) { kept.draft = setCabin(kept.draft, cabin === last.id ? '' : kept.scope, cabin, Number(e.target.value)); hold(`[data-cabin="${cabin}"]`, redraw); }
    else if (e.target.id === 'pr-percent') { special().percent = Number(e.target.value); drawEffect(); }
  }
  function onChange(e) {
    const { target: t } = e, { tick } = t.dataset;
    if (t.id === 'pr-scope') { kept.scope = t.value; drawCabins(); }
    else if (tick) { if (t.checked) kept.ticked.add(tick); else kept.ticked.delete(tick); hold(`[data-tick="${tick}"]`, drawRoutes); }
    else if (t.dataset.all !== undefined) { kept.ticked = new Set(t.checked ? after.map((r) => r.id) : []); hold('[data-all]', drawRoutes); }
    else if (t.id === 'pr-route') { special().route = t.value; drawEffect(); }
    else if (t.id === 'pr-from' || t.id === 'pr-until') { special()[t.id === 'pr-from' ? 'from' : 'until'] = dayOf(t.value); if (special().from > special().until && t.id === 'pr-from') { special().until = special().from; $('#pr-until').value = t.value; } drawEffect(); drawYear(); }
  }
  function useDates(from, until) { Object.assign(special(), { from: Math.max(from, today()), until }); drawForm(); drawYear(); }
  function onClick(e) {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.step !== undefined) { const percent = d.step === '' ? null : Number(d.step), next = { ...kept.draft.fares }; for (const r of after) if (kept.ticked.has(r.id)) { if (percent === null) { if (routeOf(r.id).own) next[r.id] = null; else delete next[r.id]; } else { const fares = movedFares(world, r.route, r.route.fares, percent, now()); if (routeOf(r.id).own && fares.join() === routeOf(r.id).fares.join()) delete next[r.id]; else next[r.id] = fares; } } kept.draft = { ...kept.draft, fares: next }; redraw(); }
    else if (d.preset) { for (const c of [...pricedCabins(world, save()), last]) kept.draft = setCabin(kept.draft, '', c.id, within(c.id, 100 + Number(d.preset))); hold(`[data-preset="${d.preset}"]`, redraw); }
    else if (d.same) { kept.draft = setCabin(kept.draft, kept.scope, d.same, null); hold(`[data-cabin="${d.same}"]`, redraw); }
    else if (d.week) useDates(Number(d.week), Number(d.week) + WEEK.length - 1);
    else if (d.holiday) { const h = $('[data-holidays]').ahead[d.holiday]; useDates(h.from, h.until); $('#pr-percent').focus({ preventScroll: true }); }
    else if (d.hold) { if (d.hold === held()) return; ctx.act('pricing', (mine, s, out) => { mine.hold = d.hold; out.resell(); }); hold(`[data-hold="${d.hold}"]`, drawAll); ctx.notice('Seats for connections saved.'); }
    else if (d.undo !== undefined) { kept.draft = draftOf(save()); redraw(); }
    else if (d.save !== undefined) {
      const { draft } = kept, done = ctx.act('pricing', (mine, s, out) => { const next = withFares(s, draft, world, now()); Object.assign(mine, { cabins: next.pricing.cabins, routes: next.pricing.routes }); s.routes = next.routes; s.drafts = next.drafts; out.resell(); });
      if (done.problem) { ctx.notice('These fares could not be saved. Undo them and try again.'); return; } kept.draft = draftOf(save()); drawAll(); ctx.notice('Fares saved.');
    } else if (d.remove) { ctx.act('pricing', (mine, s, out) => { mine.dates = mine.dates.filter((x) => x.id !== Number(d.remove)); out.resell(); }); drawAll(); ctx.notice('Special fare removed.'); }
  }
  function onSubmit(e) { e.preventDefault(); if (checked() || !special().percent) return; const d = asDate(special()); ctx.act('pricing', (mine, s, out) => { mine.dates.push({ id: mine.nextId, ...d }); mine.nextId += 1; out.resell(); }); kept.date = null; drawAll(); ctx.notice(`Special fare added for ${span(d)}.`); }
  const on = { input: onInput, change: onChange, click: onClick, submit: onSubmit }; for (const [name, f] of Object.entries(on)) root.addEventListener(name, f);
  ctx.relayout = drawAll; drawAll();
  return () => { clearTimeout(wait); for (const [name, f] of Object.entries(on)) root.removeEventListener(name, f); };
}
