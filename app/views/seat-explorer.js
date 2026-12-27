// Seat Explorer: every seat you can fit, starting from a few suggestions for each class. Choosing one shows how airlines fit it, where it goes, how passengers rate it and what it has. A heart keeps it, and up to four go side by side.
import { esc, icon, pageHead } from '../dom.js';
import { drawSeat, seatPicture } from '../seat.js';
import { find } from '../../sim/cabin.js';
import { seatParts, seatsShown, acrossFor, winners, ratingsOf, familyOf, versionsOf, placesFor, suggested, SORTS } from '../../sim/seats.js';
import { favour } from '../../sim/systems/seats.js';
import { stillHere } from '../../sim/aircraft-market.js';

export const styles = ['seat-explorer.tokens', 'seat-explorer'];
export const needs = ['seat-explorer'];
// What the player last asked to see, kept while they look at other pages.
const nothing = () => ({ class: '', words: '', fits: '', hearts: false, kinds: new Set(), features: new Set(), maker: '', least: {}, most: {}, old: false });
const asked = { ...nothing(), show: 'suggested', look: 'list', sort: 'simple', group: 'kind', more: false }, picked = new Set(), unfolded = new Set();

export function show(root, ctx, id) {
  const { world, fmt, isPhone } = ctx, cat = world.cabin, drawing = world.settings.drawing, all = cat.seats.filter((s) => !s.plain), seats = all.filter((s) => !s.of), rules = cat.seatComfort, choices = world.seatExplorer, types = world.aircraft.filter(stillHere(world, ctx.save));
  const cm = (m) => `${fmt.whole(m * cat.cmPerM)} cm`, inches = (m) => `${fmt.one((m * cat.cmPerM) / cat.cmPerInch)} in`, loved = (s) => ctx.save.seats.favourites.includes(familyOf(s, cat).id), kindOf = (s) => rules.kinds[s.kind], guessed = (s, key) => s.estimate.includes(key), about = (s, key, words) => (guessed(s, key) ? `<span class="dim">About ${words}</span>` : words), plane = () => types.find((a) => a.id === asked.fits), across = (s, a) => acrossFor(s, a, cat), fitsOn = (s) => types.filter((a) => across(s, a)).map((a) => `${esc(a.short)} <b>${esc(across(s, a).id)}</b>`).join('<br>') || 'Needs a Wider Aircraft', sure = (s, key, value) => (guessed(s, key) ? NaN : value);
  let open = all.find((s) => s.id === id) ?? null, lead = null; const isOpen = (s) => (open ? familyOf(open, cat) : lead) === s;
  const rated = new Map(all.map((s) => [s.id, Object.fromEntries(ratingsOf(s, rules).map((r) => [r.id, r.value]))])), byRating = (key) => (a, b) => rated.get(b.id)[key] - rated.get(a.id)[key] || a.price - b.price, order = () => SORTS[asked.sort] ?? byRating(asked.sort), options = (list, chosen) => list.map(([key, name]) => `<option value="${esc(key)}" ${key === chosen ? 'selected' : ''}>${esc(name)}</option>`).join('');
  const comfort = (s) => `<span class="sx-comfort"><span class="meter"><i style="--v:${s.comfort / cat.comfort.max}"></i></span><b>${fmt.one(s.comfort)}</b></span>`;
  const lying = (s) => (s.slopeM ? about(s, 'bed', `${cm(s.slopeM)} Angled Bed`) : s.bedLengthM ? about(s, 'bed', `${cm(s.bedLengthM)} Bed`) : s.reclineM ? cm(s.reclineM) : '<span class="dim">Not Known</span>');
  const tick = (s) => `<label class="tick sx-tick"><input type="checkbox" data-pick="${esc(s.id)}" ${picked.has(s.id) ? 'checked' : ''} ${!picked.has(s.id) && picked.size >= rules.compareMost ? 'disabled' : ''}><span class="only-read">Compare ${esc(s.name)}</span></label>`;
  const heart = (s) => `<button type="button" class="sx-heart" data-heart="${esc(familyOf(s, cat).id)}" aria-pressed="${loved(s)}" aria-label="Favourite ${esc(s.name)}" title="${loved(s) ? 'Take Out of Favourites' : 'Add to Favourites'}">${icon(loved(s) ? 'heart-full' : 'heart')}</button>`;

  root.innerHTML = `<div class="page sx"><p class="crumb sx-back"><a href="#seat-explorer">Seat Explorer</a>${icon('chevron-right')}<span data-crumb></span></p>${pageHead('Seat Explorer', `${fmt.whole(seats.length)} real seats. Press the heart to keep the ones you like: they come first when you design a cabin. Prices, ratings and any size marked About are estimates.`)}
    <section class="card sx-ask" data-ask></section>
    <div class="sx-body"><section class="card sx-list" data-list></section><aside class="sx-side" data-side></aside></div><div data-tray></div><dialog class="sx-compare" aria-labelledby="sx-compare-title"></dialog></div>`;
  const $ = (s) => root.querySelector(s), box = $('dialog');

  // Every filter on its own, so a choice can say how many seats it would leave with all the others still on.
  const within = (key, value) => !(value < asked.least[key]) && !(value > asked.most[key]);
  const tests = { class: (s) => !asked.class || s.classes.includes(asked.class), fits: (s) => !asked.fits || (plane() ? Boolean(across(s, plane())) : s.forBody.includes(asked.fits)), hearts: (s) => !asked.hearts || loved(s), kinds: (s) => !asked.kinds.size || asked.kinds.has(s.kind), features: (s) => [...asked.features].every((key) => s[key]), maker: (s) => !asked.maker || s.maker === asked.maker,
    price: (s) => within('price', s.price), spacing: (s) => within('spacing', s.standardPitchM * cat.cmPerM), width: (s) => within('width', s.cushionWidthM * cat.cmPerM), old: (s) => asked.old || asked.hearts || Boolean(asked.words.trim()) || s.made?.now !== false };
  const passes = (s, except) => Object.entries(tests).every(([key, test]) => key === except || test(s)), named = () => seatsShown(seats, { words: asked.words, order: order() }), listed = () => named().filter((s) => passes(s));
  // What the list shows, in groups: [name, seats, why each is suggested].
  function groupsShown() {
    const list = listed(), whole = (pairs) => pairs.filter(([, some]) => some.length);
    if (asked.show === 'suggested') return whole(cat.classes.filter((c) => !asked.class || c.id === asked.class).map((c) => { const some = suggested(list.filter((s) => (asked.class || s.classes[0]) === c.id), rules, choices.cheaperShare); return [c.name, some.map((x) => x.seat), new Map(some.map((x) => [x.seat, x.why.map((key) => choices.reasons[key])]))]; }));
    if (asked.group === 'kind') return whole(Object.entries(rules.kinds).map(([key, k]) => [k.many, list.filter((s) => s.kind === key)]));
    return asked.group === 'class' ? whole(cat.classes.map((c) => [c.name, list.filter((s) => (asked.class || s.classes[0]) === c.id)])) : whole([['All Seats', list]]);
  }
  const moreOn = () => asked.kinds.size + asked.features.size + [asked.maker, asked.old, ...Object.values(asked.least), ...Object.values(asked.most)].filter(Boolean).length, anyOn = () => moreOn() || asked.class || asked.words || asked.fits || asked.hearts;
  function drawAsk() {
    const segment = (label, key, list) => `<div class="segment" role="group" aria-label="${label}">${list.map(([id, name]) => `<button type="button" data-set="${key}" data-to="${esc(id)}" aria-pressed="${asked[key] === id}">${esc(name)}${key === 'class' ? `<small data-n="class:${esc(id)}"></small>` : ''}</button>`).join('')}</div>`, choose = (id, label, key, inside) => `<p class="field is-inline"><label for="${id}">${label}</label><select id="${id}" data-choose="${key}">${inside}</select></p>`;
    const chips = (label, key, list) => `<fieldset><legend>${label}</legend><div class="sx-chips">${list.map(([id, name]) => `<label class="sx-chip"><input type="checkbox" data-chip="${key}" value="${esc(id)}" ${asked[key].has(id) ? 'checked' : ''}><span>${esc(name)}</span><small data-n="${key}:${esc(id)}"></small></label>`).join('')}</div></fieldset>`;
    const number = (end, key, label, shown) => `<input type="number" inputmode="decimal" min="0" data-${end}="${key}" aria-label="${label}" placeholder="${shown}" value="${asked[end][key] ?? ''}">`, sizes = { price: seats.map((s) => s.price), spacing: seats.map((s) => s.standardPitchM * cat.cmPerM), width: seats.map((s) => s.cushionWidthM * cat.cmPerM) }, low = (key) => Math.round(Math.min(...sizes[key])), high = (key) => Math.round(Math.max(...sizes[key]));
    const span = (key, name, unit) => `<fieldset><legend>${name}</legend><p class="sx-span">${number('least', key, `${name}, from`, low(key))}<span>to</span>${number('most', key, `${name}, to`, high(key))}<span>${unit}</span></p></fieldset>`, makers = [...new Set(seats.map((s) => s.maker))].sort((a, b) => a.localeCompare(b));
    $('[data-ask]').innerHTML = `<div class="sx-line">${segment('Show', 'show', [['suggested', 'Suggested'], ['all', 'All']])}${segment('Class', 'class', [['', 'Any Class'], ...cat.classes.map((c) => [c.id, c.name])])}</div>
      <div class="sx-line"><div class="search sx-find"><label class="only-read" for="sx-words">Search seats</label>${icon('search')}<input id="sx-words" type="search" placeholder="Seat, Maker or Airline" autocomplete="off" value="${esc(asked.words)}"></div>
      ${choose('sx-fits', 'Fits', 'fits', `${options([['', 'Any Aircraft']], asked.fits)}<optgroup label="Any of This Size">${options(cat.bodies.map((x) => [x.id, x.name]), asked.fits)}</optgroup><optgroup label="One Aircraft">${options(types.map((a) => [a.id, a.short]), asked.fits)}</optgroup>`)}
      ${asked.show === 'all' ? choose('sx-sort', 'Sort By', 'sort', options(choices.sorts, asked.sort)) + choose('sx-group', 'Group By', 'group', options(choices.groups, asked.group)) : ''}
      <button type="button" class="button sx-loved" data-hearts>${icon('heart')}Favourites<span data-loved></span></button><button type="button" class="button" data-more aria-expanded="${asked.more}" aria-controls="sx-more">More Filters<span data-on></span></button><button type="button" class="button" data-clear hidden>Clear All</button>${segment('Show As', 'look', [['list', 'List'], ['pictures', 'Pictures']])}</div>
      <div class="sx-more" id="sx-more" ${asked.more ? '' : 'hidden'}>${chips('Kind of Seat', 'kinds', Object.entries(rules.kinds).map(([key, k]) => [key, k.many]))}${chips('Has', 'features', choices.features.map((key) => [key, rules.features[key].name]))}
        <div class="sx-spans">${span('price', 'Price Each', 'dollars')}${span('spacing', 'Row Spacing', 'cm')}<fieldset><legend>Width</legend><p class="sx-span"><span>At least</span>${number('least', 'width', 'Width, at least', low('width'))}<span>cm</span></p></fieldset>
        <p class="field"><label for="sx-maker">Maker</label><select id="sx-maker" data-choose="maker">${options([['', 'Any Maker'], ...makers.map((x) => [x, x])], asked.maker)}</select></p><label class="sx-chip"><input type="checkbox" data-old ${asked.old ? 'checked' : ''}><span>Include Seats No Longer Made</span><small data-n="old:"></small></label></div></div>`;
  }
  function drawCounts() {
    const some = named(), has = { class: (id) => (s) => !id || s.classes.includes(id), kinds: (id) => (s) => s.kind === id, features: (id) => (s) => Boolean(s[id]) && tests.features(s), old: () => (s) => s.made?.now === false };
    for (const box of root.querySelectorAll('[data-n]')) { const [key, id] = box.dataset.n.split(':'), n = some.filter((s) => passes(s, key) && has[key](id)(s)).length, button = box.parentElement.querySelector('input') ?? box.parentElement; box.textContent = fmt.whole(n); button.disabled = !n && !button.checked && asked[key] !== id; }
    const kept = seats.filter(loved).length, on = moreOn(); $('[data-hearts]').setAttribute('aria-pressed', String(asked.hearts)); $('[data-loved]').textContent = kept ? fmt.whole(kept) : ''; $('[data-on]').textContent = on ? fmt.whole(on) : ''; $('[data-clear]').hidden = !anyOn();
  }
  const link = (s, inside) => `<a href="#seat-explorer/${esc(s.id)}" data-open="${esc(s.id)}" ${isOpen(s) ? 'aria-current="true"' : ''}>${inside}</a>`;
  const reason = (why = []) => (why.length ? `<span class="sx-why">${why.map((x) => `<em>${esc(x)}</em>`).join('')}</span>` : '');
  const rowOf = (s, why) => `<tr class="${isOpen(s) ? 'is-open' : ''}" data-row="${esc(s.id)}"><td>${tick(s)}</td><td class="sx-drawn">${seatPicture(s)}</td><th scope="row">${link(s, `<b>${esc(s.name)}</b><small>${esc(s.maker)}</small>${reason(why)}`)}</th><td>${about(s, 'width', cm(s.cushionWidthM))}</td><td class="sx-row">${about(s, 'pitch', cm(s.standardPitchM))}</td><td class="sx-lying">${lying(s)}</td>${plane() ? `<td>${esc(across(s, plane()).id)}</td>` : ''}<td>${comfort(s)}</td><td class="sx-price">${fmt.money(s.price)}</td><td>${heart(s)}</td></tr>`;
  const cardOf = (s, why) => `<li>${tick(s)}${link(s, `<span class="sx-drawn">${seatPicture(s)}</span><span class="sx-words"><b>${esc(s.name)}</b><small>${esc(s.maker)}</small><small>${about(s, 'width', `${cm(s.cushionWidthM)} wide`)}</small>${reason(why)}</span><span class="sx-right"><b>${fmt.money(s.price)}</b>${comfort(s)}</span>`)}${heart(s)}</li>`;
  const pictureOf = (s, why) => `<li class="${isOpen(s) ? 'is-open' : ''}">${link(s, `${seatPicture(s)}${reason(why)}<b>${esc(s.name)}</b><small>${esc(s.maker)}</small><span class="sx-under"><b>${fmt.money(s.price)}</b>${comfort(s)}</span>`)}${tick(s)}${heart(s)}</li>`;
  const firstShown = () => groupsShown()[0]?.[1][0] ?? null;
  function drawList() {
    // Until one is chosen, the first in the list is the one shown beside it.
    const groups = groupsShown(); lead = open || isPhone() ? null : groups[0]?.[1][0] ?? null; const columns = [['', '<span class="only-read">Compare</span>'], ['', ''], ['', 'Seat'], ['', 'Width'], ['sx-row', 'Row Spacing'], ['sx-lying', 'Recline or Bed'], ...(plane() ? [['', 'Seats Across']] : []), ['', 'Comfort'], ['sx-price', 'Price Each'], ['', '<span class="only-read">Favourite</span>']], each = (draw, [, some, why]) => some.map((s) => draw(s, why?.get(s))).join('');
    drawCounts();
    $('[data-list]').innerHTML = !groups.length && asked.hearts && !seats.some(loved) ? '<p class="empty sx-none"><b>No Favourites Yet</b>Press the heart beside a seat to keep it here.</p>'
      : !groups.length ? `<p class="empty sx-none"><b>No Seat Matches</b>${asked.words ? `Nothing here is called "${esc(asked.words)}". ` : ''}Take off a filter, or press Clear All.</p>`
      : asked.look === 'pictures' || isPhone() ? groups.map((g) => `<h2 class="sx-group">${esc(g[0])}<small>${fmt.whole(g[1].length)}</small></h2>${asked.look === 'pictures' ? `<ul class="sx-pictures">${each(pictureOf, g)}</ul>` : `<ul class="sx-cards">${each(cardOf, g)}</ul>`}`).join('')
      : `<table><thead><tr>${columns.map(([kind, name]) => `<th scope="col" class="${kind}">${name}</th>`).join('')}</tr></thead>${groups.map((g) => `<tbody><tr class="sx-group"><th colspan="${columns.length}" scope="rowgroup">${esc(g[0])}<small>${fmt.whole(g[1].length)}</small></th></tr>${each(rowOf, g)}</tbody>`).join('')}</table>`;
  }
  const fact = (name, value) => (value ? `<tr><th scope="row">${name}</th><td>${value}</td></tr>` : ''), sold = (list) => list.filter((x) => x.price).map((x) => `${esc(x.name)} ${fmt.money(x.price)}`).join(', ');
  const fold = (key, title, inside) => `<details class="sx-fold" data-fold="${key}" ${unfolded.has(key) ? 'open' : ''}><summary>${icon('chevron-right')}${title}</summary><div>${inside}</div></details>`;
  const row = (layout) => `<span class="sx-seats" aria-hidden="true">${layout.letters.map((group) => `<span>${'<i></i>'.repeat(group.length)}</span>`).join('')}</span><b>${esc(layout.id)}</b>`;
  const near = (s, key) => (guessed(s, key) ? 'about ' : '');
  // How each airline fits it. Choosing one changes every figure below.
  const ways = (s) => versionsOf(s, cat).map((v) => `<label class="sx-way"><input type="radio" name="sx-way" value="${esc(v.id)}" ${v === s ? 'checked' : ''}><b>${esc(v.version ?? 'Standard')}</b><b>${fmt.money(v.price)}</b><small>${[`${near(v, 'width')}${cm(v.cushionWidthM)} wide`, `rows ${near(v, 'pitch')}${cm(v.standardPitchM)} apart`, v.slopeM ? `${near(v, 'bed')}${cm(v.slopeM)} angled bed` : v.bedLengthM ? `${near(v, 'bed')}${cm(v.bedLengthM)} bed` : v.reclineM ? `${cm(v.reclineM)} recline` : '', v.screenM ? `${cm(v.screenM)} screen` : '', v.flown ? `${esc(v.flown)} across` : '', `${fmt.one(v.comfort)} comfort`].filter(Boolean).map((words) => `<span>${words}</span>`).join('')}</small></label>`).join('');
  function features(s) {
    const has = Object.entries(rules.features).filter(([key, x]) => s[key] || x.always).map(([key, x]) => [x.name, Boolean(s[key]), (key === 'bedLengthM' || key === 'slopeM') && s[key] ? about(s, 'bed', cm(s[key])) : '']);
    return [...has, ['Screen', true, `${sold(cat.screens)} a seat`], ['Power', true, `${sold(cat.power)} a seat`]].map(([name, yes, note]) => `<li class="${yes ? '' : 'is-none'}">${icon(yes ? 'check' : 'minus')}<b>${esc(name)}</b><span>${yes ? note : 'Not on This Seat'}</span></li>`).join('');
  }
  function drawSide(fresh = false) {
    const s = open ?? (isPhone() ? null : firstShown()), side = $('[data-side]'); if (!s) { side.innerHTML = ''; return; }
    const first = familyOf(s, cat), versions = versionsOf(s, cat), parts = seatParts(s, rules).filter((p) => p.id === 'kind' || Math.abs(p.value) >= cat.comfort.smallest), top = Math.max(...parts.filter((p) => p.id !== 'kind').map((p) => Math.abs(p.value)), 1);
    const spacing = s.minPitchM === s.maxPitchM ? cm(s.minPitchM) : `${fmt.whole(s.minPitchM * cat.cmPerM)} to ${cm(s.maxPitchM)}`, made = first.made, tile = (name, value, small, key) => `<div><dt>${name}</dt><dd>${value}</dd>${[small, guessed(s, key) ? 'Estimate' : ''].filter(Boolean).map((x) => `<dd class="dim">${x}</dd>`).join('')}</div>`;
    const kept = side.firstElementChild?.scrollTop ?? 0;
    side.innerHTML = `<section class="card sx-one"><figure class="sx-photo">${seatPicture(s, `${s.name} from the front`)}<figcaption>Picture generated to show this kind of seat</figcaption></figure>
      <header><div><p class="sx-kind">${esc(kindOf(s).name)}</p><h2>${esc(s.name)}</h2><p class="dim">${esc(s.maker)}</p></div>${heart(s)}</header>
      ${made?.why ? fold('made', made.now ? 'Still Made' : 'No Longer Made', `<p>${esc(made.why)}${made.url ? ` <a href="${esc(made.url)}" target="_blank" rel="noopener">Source</a>` : ''}</p>`) : `<p class="dim">${made ? (made.now ? 'Still Made' : 'No Longer Made') : 'Not Known if It Is Still Made'}</p>`}
      ${versions.length > 1 || s.version ? fold('ways', fmt.count(versions.length, 'Version', 'Versions'), `<div class="sx-ways" role="radiogroup" aria-label="Versions">${ways(s)}</div>`) : ''}
      ${first.about || first.note ? `<p>${esc(first.about ?? first.note)}</p>` : ''}
      <dl class="sx-tiles">${tile('Width', cm(s.cushionWidthM), inches(s.cushionWidthM), 'width')}${tile('Spacing', cm(s.standardPitchM), inches(s.standardPitchM), 'pitch')}${tile('Price Each', fmt.money(s.price), '', 'price')}</dl>
      <h3>Fits In</h3><p class="sx-classes">${s.classes.map((c) => `<span class="class-tag" style="--c:var(--class-${esc(c)});--c-ink:var(--class-${esc(c)}-ink)">${esc(find(cat.classes, c).name)}</span>`).join('')}</p>
      <table class="facts sx-fits"><tbody>${placesFor(s, types, cat).map((body) => `<tr class="${body.places.length ? '' : 'is-none'}"><th scope="row">${esc(body.name)}</th><td>${body.places.map((p) => `<p>${row(p.layout)}<small>${esc(p.names.join(', '))}</small></p>`).join('') || 'Not Available'}</td></tr>`).join('')}</tbody></table>
      <p class="hint">Each seat takes ${near(s, 'installed')}${cm(s.installedWidthM)} of cabin width once fitted.</p>
      <h3>Passenger Ratings</h3><ul class="parts sx-ratings">${ratingsOf(s, rules).map((r) => `<li><span>${esc(r.name)}</span><span class="meter"><i style="--v:${r.value / rules.max}"></i></span><b>${fmt.one(r.value)}</b></li>`).join('')}</ul>
      ${fold('comfort', 'What Makes Its Comfort', `<ul class="parts">${parts.map((p) => (p.id === 'kind' ? `<li><span>${esc(p.name)}</span><span></span><b>${fmt.one(p.value)}</b></li>` : `<li><span>${esc(p.name)}</span><span class="meter ${p.value < 0 ? 'is-bad' : 'is-good'}"><i style="--v:${Math.abs(p.value) / top}"></i></span><b class="${p.value < 0 ? 'bad' : 'good'}">${fmt.signed(p.value)}</b></li>`)).join('')}</ul>`)}
      <h3>Features</h3><ul class="sx-features">${features(s)}</ul>
      ${fold('sizes', 'Sizes and Sources', `<figure class="sx-big">${drawSeat(s, cat, drawing, { sizes: { width: cm(s.cushionWidthM), spacing: cm(s.standardPitchM) }, label: `${s.name} from above` })}</figure>
      <table class="facts"><tbody>${fact('Rows Can Be', about(s, 'range', `${spacing} apart`))}${s.bedLengthM ? '' : fact('Recline', s.reclineM ? cm(s.reclineM) : '')}${fact('First Flown', first.firstFlew ?? '')}${fact('Weight Each', s.weightKg ? `${fmt.one(s.weightKg)} kg` : '')}${fact('Flown By', first.usedBy.map((x) => `<span class="sx-air">${esc(x)}</span>`).join(''))}</tbody></table>
      <p class="hint">Sizes from ${first.sources.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join(', ')}.</p>`)}</section>`;
    side.firstElementChild.scrollTop = fresh ? 0 : kept;
  }
  const chosen = () => [...picked].map((key) => find(seats, key));
  function drawTray() {
    $('[data-tray]').innerHTML = picked.size ? `<div class="sx-tray"><ul>${chosen().map((s) => `<li>${esc(s.name)}<button type="button" data-drop="${esc(s.id)}" aria-label="Take ${esc(s.name)} out">${icon('x')}</button></li>`).join('')}</ul><button type="button" class="button" data-empty>Clear</button><button type="button" class="button is-main" data-compare ${picked.size < 2 ? 'disabled' : ''}>${picked.size < 2 ? 'Pick Another to Compare' : `Compare ${fmt.whole(picked.size)} Seats`}</button></div>` : '';
  }
  const lines = [{ id: 'price', name: 'Price Each', low: true, value: (s) => s.price, say: (s) => fmt.money(s.price) }, { id: 'comfort', name: 'Comfort', value: (s) => s.comfort, say: (s) => `${fmt.one(s.comfort)} of ${fmt.whole(cat.comfort.max)}` }, ...ratingsOf(seats[0], rules).slice(1).map((r) => ({ id: r.id, name: r.name, value: (s) => rated.get(s.id)[r.id], say: (s) => `${fmt.one(rated.get(s.id)[r.id])} of ${fmt.whole(rules.max)}` })),
    { id: 'width', name: 'Seat Width', value: (s) => sure(s, 'width', s.cushionWidthM), say: (s) => about(s, 'width', cm(s.cushionWidthM)) },
    { id: 'spacing', name: 'Usual Row Spacing', value: (s) => sure(s, 'pitch', s.standardPitchM), say: (s) => about(s, 'pitch', cm(s.standardPitchM)) }, { id: 'tight', name: 'Tightest Spacing', low: true, value: (s) => sure(s, 'range', s.minPitchM), say: (s) => about(s, 'range', cm(s.minPitchM)) }, { id: 'floor', name: 'Floor It Takes', low: true, value: (s) => sure(s, 'pitch', sure(s, 'installed', s.installedWidthM * s.standardPitchM)), say: (s) => about(s, 'installed', `${fmt.one(s.installedWidthM * s.standardPitchM)} m²`) },
    { id: 'lying', name: 'Recline or Bed', value: (s) => (s.bedLengthM ? sure(s, 'bed', s.bedLengthM) : s.reclineM ?? NaN), say: lying }, { id: 'weight', name: 'Weight Each', low: true, value: (s) => s.weightKg ?? NaN, say: (s) => (s.weightKg ? `${fmt.one(s.weightKg)} kg` : '<span class="dim">Not Known</span>') }];
  function drawCompare() {
    const list = chosen(), best = winners(list, lines);
    box.innerHTML = `<header><h2 id="sx-compare-title">Compare Seats</h2><button type="button" class="shut" data-shut aria-label="Close">${icon('x')}</button></header><div class="sx-scroll"><table style="--n:${list.length}"><thead><tr><td></td>${list.map((s) => `<th scope="col">${seatPicture(s)}<b><a href="#seat-explorer/${esc(s.id)}" data-open="${esc(s.id)}">${esc(s.name)}</a></b><small>${esc(s.maker)}, ${esc(kindOf(s).name)}</small><button type="button" class="shut" data-drop="${esc(s.id)}" aria-label="Take ${esc(s.name)} out">${icon('x')}</button></th>`).join('')}</tr></thead>
      <tbody>${lines.map((l) => `<tr><th scope="row">${l.name}</th>${list.map((s) => { const won = best.get(l.id).includes(s.id); return `<td class="${won ? 'is-best' : ''}">${l.say(s)}${won ? '<small>Best</small>' : ''}</td>`; }).join('')}</tr>`).join('')}<tr><th scope="row">Has</th>${list.map((s) => `<td><ul class="sx-has">${choices.features.map((key) => `<li class="${s[key] ? '' : 'is-none'}">${icon(s[key] ? 'check' : 'minus')}${esc(rules.features[key].name)}${s[key] ? '' : '<span class="only-read">, not on this seat</span>'}</li>`).join('')}</ul></td>`).join('')}</tr><tr><th scope="row">Seats Across</th>${list.map((s) => `<td>${fitsOn(s)}</td>`).join('')}</tr></tbody></table></div>`;
    if (!box.open) box.showModal();
  }
  const draw = (fresh = true) => { root.querySelector('.sx').classList.toggle('is-one', Boolean(open) && isPhone()); $('[data-crumb]').textContent = open?.name ?? ''; drawList(); drawSide(fresh); drawTray(); };
  ctx.relayout = () => draw(false);
  // After a choice that changes the controls themselves, the keyboard stays on the one just pressed.
  const renew = (find) => { open = null; drawAsk(); draw(); $(find)?.focus({ preventScroll: true }); };

  const onClick = (e) => {
    if (e.target === box) { box.close(); return; }
    const a = e.target.closest('[data-open]'), b = e.target.closest('button'), row = !e.target.closest('label, input, a, button') && e.target.closest('[data-row]');
    if (a || row) { if (box.open) box.close(); if (isPhone() || e.ctrlKey || e.metaKey) return; e.preventDefault(); open = find(seats, a ? a.dataset.open : row.dataset.row); history.replaceState(null, '', `#seat-explorer/${open.id}`); drawList(); drawSide(true); root.querySelector('[aria-current="true"]')?.focus({ preventScroll: true }); return; }
    if (!b) return;
    if (b.dataset.heart) {
      const key = b.dataset.heart, inside = b.closest('[data-side]') ? '[data-side]' : '[data-list]'; ctx.act('seats', (mine) => { favour(mine, key); });
      drawList(); drawSide(); (root.querySelector(`${inside} [data-heart="${CSS.escape(key)}"]`) ?? $('[data-hearts]')).focus({ preventScroll: true });
    } else if ('hearts' in b.dataset) { asked.hearts = !asked.hearts; if (asked.hearts) asked.show = 'all'; renew('[data-hearts]'); }
    else if (b.dataset.set) { const { set, to } = b.dataset; asked[set] = to; renew(`[data-set="${set}"][data-to="${to}"]`); }
    else if ('more' in b.dataset) { asked.more = !asked.more; drawAsk(); drawCounts(); $('[data-more]').focus(); }
    else if ('clear' in b.dataset) { Object.assign(asked, nothing()); renew('[data-more]'); }
    else if ('empty' in b.dataset) { picked.clear(); drawList(); drawTray(); }
    else if (b.dataset.drop) { picked.delete(b.dataset.drop); drawList(); drawTray(); if (box.open) { if (picked.size > 1) drawCompare(); else box.close(); } }
    else if ('compare' in b.dataset) drawCompare();
    else if ('shut' in b.dataset) box.close();
  };
  const onChange = (e) => {
    const t = e.target;
    if (t.dataset.pick) { if (t.checked) picked.add(t.dataset.pick); else picked.delete(t.dataset.pick); const key = t.dataset.pick; drawList(); drawTray(); root.querySelector(`[data-pick="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); }
    else if (t.name === 'sx-way') { open = find(all, t.value); history.replaceState(null, '', `#seat-explorer/${open.id}`); drawSide(); root.querySelector('[name="sx-way"]:checked')?.focus({ preventScroll: true }); }
    else if (t.dataset.choose) { asked[t.dataset.choose] = t.value; open = null; draw(); }
    else if (t.dataset.chip) { const set = asked[t.dataset.chip]; if (t.checked) set.add(t.value); else set.delete(t.value); open = null; draw(); }
    else if ('old' in t.dataset) { asked.old = t.checked; open = null; draw(); }
  };
  const onInput = (e) => { 
    const t = e.target, { least, most } = t.dataset;
    if (least || most) { const ends = asked[least ? 'least' : 'most'], n = t.valueAsNumber; if (Number.isFinite(n)) ends[least ?? most] = n; else delete ends[least ?? most]; drawList(); if (!open) drawSide(); }
    else if (t.id === 'sx-words') {
      asked.words = t.value; const looking = asked.words.trim() && asked.show !== 'all'; if (looking) { asked.show = 'all'; const at = t.selectionStart; drawAsk(); $('#sx-words').focus(); $('#sx-words').setSelectionRange(at, at); }
      drawList(); if (!open) drawSide();
    }
  };
  const onFold = (e) => { const key = e.target.dataset?.fold; if (key) { if (e.target.open) unfolded.add(key); else unfolded.delete(key); } };
  root.addEventListener('toggle', onFold, true); root.addEventListener('click', onClick); root.addEventListener('change', onChange); root.addEventListener('input', onInput);
  drawAsk(); draw();
  return () => { root.removeEventListener('toggle', onFold, true); root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); root.removeEventListener('input', onInput); };
}
