// The cabin editor. Every change shows its effect at once and is saved.
import { esc, icon, pill } from '../dom.js';
import { drawPlan, drawSpace } from '../plan.js';
import { seatPicture } from '../seat.js';
import { planCabin, rateCabins, rowsThatFit, shareRoom, layoutsFor, spacesFor, seatsFor, classesFor, serviceLevels, find, deckOf, decksOf, endsOf, withSeat, withInch, withSpace } from '../../sim/cabin.js';
import { familyOf, versionsOf, ratingsOf, suggested, seatsShown } from '../../sim/seats.js';

// trip is what the cabin is for, when it is being designed for an order: { href, words, about, paid, use }. Then there is a way back to it, with this cabin or without.
export function showEditor(root, ctx, design, trip = null) {
  const { world, fmt, keep, isPhone } = ctx, cat = world.cabin, aircraft = find(world.aircraft, design.aircraft), hourRule = cat.comfort.flightHours;
  let open = 0, tab = 'seating', placed = null, hours = hourRule.start, plan;
  // The parts folded away, by name, kept open or shut as the page is drawn again.
  const unfolded = new Set(), fold = (name, title, inside, note = '') => `<details class="cb-fold" data-fold="${name}" ${unfolded.has(name) ? 'open' : ''}><summary><b>${title}</b>${note ? `<small>${note}</small>` : ''}</summary>${inside}</details>`;
  const decks = decksOf(aircraft), deckNow = (c) => c.deck ?? 0, craftOn = (c) => deckOf(aircraft, deckNow(c)), onDeck = (deck) => design.cabins.flatMap((c, i) => (deckNow(c) === deck ? [i] : []));
  if (decks.length > 1 && !design.upper) design.upper = { front: spacesFor(cat.front, deckOf(aircraft, 1))[0].id, rear: spacesFor(cat.rear, deckOf(aircraft, 1))[0].id };
  // Doors stay clear in every design from here on, except one saved with something at a door: that one is left as it is until a change clears it.
  const keepClear = () => { if (!planCabin(design, aircraft, cat).decks.some((d) => d.blocked)) design.doorsClear = true; }; keepClear();
  const past = [], snapshot = () => JSON.stringify(design);
  let last = snapshot();
  const remember = () => { keepClear(); const next = snapshot(); if (next === last) return; past.push(last); if (past.length > world.settings.drawing.undoSteps) past.shift(); last = next; keep(); };
  const cm = (m) => Math.round(m * cat.cmPerM), inches = (m) => fmt.whole((m * cat.cmPerM) / cat.cmPerInch);
  const options = (list, chosen, name = (x) => x.name) => list.map((x) => `<option value="${esc(x.id)}" ${x.id === chosen ? 'selected' : ''}>${esc(name(x))}</option>`).join('');
  const priced = (each) => (x) => (x.price ? `${x.name}, ${fmt.money(x.price)}${each}` : x.name);
  const type = (c) => find(cat.classes, c.class), color = (c) => `--c:var(--class-${esc(c.class)});--c-ink:var(--class-${esc(c.class)}-ink)`;

  root.innerHTML = `<div class="page editor ${trip ? 'is-for' : ''}">${trip ? `<div class="card cb-for"><a class="cb-back" href="${trip.href}">${icon('arrow-left')}${esc(trip.words)}</a><p><b>${esc(trip.about)}</b><small>${esc(trip.paid)} This design stays in your list.</small></p><button type="button" class="button is-main" data-use>Use This Cabin</button></div>` : `<a class="cb-back" href="#cabins">${icon('arrow-left')}Cabin Configuration</a>`}
    <div class="editor-body"><div class="editor-main">
      <section class="card stage"><header class="card-head"><div class="title-edit"><h1 class="only-read"></h1><input id="design-name" class="title-input" aria-label="Design name" maxlength="${world.founding.name.max}"><p>${esc(aircraft.name)}, drawn to scale</p></div><div class="actions"><span class="saved">${icon('check')}Saved</span><button type="button" class="button" data-undo>${icon('undo-2')}Undo</button></div></header><div data-plan></div></section>
      <div data-problems aria-live="polite"></div>
      <div class="tabs"><div class="segment" role="group" aria-label="What to edit"><button type="button" data-tab="seating">Seating</button><button type="button" data-tab="onboard">Toilets, Food and Wi-Fi</button></div><p data-fits></p></div>
      <div data-controls></div></div>
    <aside class="editor-side" data-results></aside></div><dialog class="cb-pick" aria-labelledby="cb-pick-title"></dialog><div class="live-strip" data-strip></div></div>`;
  const $ = (s) => root.querySelector(s);
  const naming = () => { $('#design-name').value = design.name; $('h1').textContent = design.name; };
  naming();

  const stepper = (key, i, value, min, max, less, more) => `<span class="stepper"><button type="button" data-step="${key}" data-by="-1" data-i="${i}" aria-label="${less}" ${value > min ? '' : 'disabled'}>${icon('minus')}</button><input id="${key}-${i}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${value}" data-set="${key}" data-i="${i}"><button type="button" data-step="${key}" data-by="1" data-i="${i}" aria-label="${more}" ${value < max ? '' : 'disabled'}>${icon('add')}</button></span>`;
  const pick = (key, i, label, html, wide = '') => `<p class="field ${wide}"><label for="${key}-${i}">${label}</label><select id="${key}-${i}" data-set="${key}" data-i="${i}">${html}</select></p>`;

  // One line for each seat: the ones with a heart first, then each maker's, lowest price first.
  const offered = (c, keep = null) => seatsFor(c.class, craftOn(c), cat, keep);
  // What a change would do to the whole aircraft, against how it is now.
  const average = (d, p) => { const scores = rateCabins(d, p, hours, cat); return p.seats ? scores.reduce((n, r, i) => n + (r ? r.score * p.cabins[i].seats : 0), 0) / p.seats : 0; };
  const effect = (next, i = null) => {
    const p = planCabin(next, aircraft, cat), score = (d, x) => (i === null ? average(d, x) : rateCabins(d, x, hours, cat)[i]?.score ?? 0), seats = p.seats - plan.seats, comfort = score(next, p) - score(design, plan), cost = p.cost.total - plan.cost.total, sign = (n) => (n > 0 ? '+' : '-');
    const parts = [seats ? `<b class="${seats > 0 ? 'good' : 'bad'}">${sign(seats)}${fmt.count(Math.abs(seats), 'Seat', 'Seats')}</b>` : '', Math.abs(comfort) >= cat.comfort.smallest ? `<b class="${comfort > 0 ? 'good' : 'bad'}">${fmt.signed(comfort)} Comfort</b>` : '', cost ? `<span>${sign(cost)}${fmt.money(Math.abs(cost))}</span>` : ''].filter(Boolean);
    return `<span class="cb-effect">${parts.join('') || '<span>No Change</span>'}</span>`;
  };
  const swapSeat = (i, id) => { const next = withSeat(design, i, id, aircraft, cat); return next && { ...design, cabins: design.cabins.map((c, k) => (k === i ? next : c)) }; };
  const put = (next) => { const copy = structuredClone(next); for (const k of Object.keys(design)) delete design[k]; Object.assign(design, copy); };

  // Choosing a seat: a few suggestions with why, your favourites, or every seat of the class that fits here.
  const picker = { i: 0, show: 'suggested', words: '' }, box = $('.cb-pick'), first = (c) => suggested(offered(c).filter((s) => s.made?.now !== false), cat.seatComfort, world.seatExplorer.cheaperShare);
  const fitWay = (c, seat) => (offered(c).includes(seat) ? seat : versionsOf(seat, cat).find((v) => offered(c).includes(v)));
  function drawPicks() {
    const c = design.cabins[picker.i], now = familyOf(find(cat.seats, c.seat), cat), mine = [...new Set(offered(c, c.seat).map((s) => familyOf(s, cat)))], why = new Map(first(c).map((x) => [x.seat, x.why.map((key) => world.seatExplorer.reasons[key]).join(', ')]));
    const list = picker.show === 'suggested' && !picker.words.trim() ? [...why.keys()] : seatsShown(mine.filter((s) => picker.show !== 'loved' || ctx.save.seats.favourites.includes(s.id)), { words: picker.words });
    const one = (s) => { const seat = why.has(s) ? s : fitWay(c, s) ?? s, next = familyOf(seat, cat) === now ? null : swapSeat(picker.i, seat.id), rates = ratingsOf(seat, cat.seatComfort); return `<li><button type="button" class="cb-seat" data-take="${esc(seat.id)}" aria-pressed="${familyOf(seat, cat) === now}">${seatPicture(seat)}<span class="cb-seat-text">${why.has(s) ? `<small class="cb-why">${esc(why.get(s))}</small>` : ''}<b>${esc(seat.name)}</b><small>${rates.map((r) => `${esc(r.name)} ${fmt.one(r.value)}`).join(', ')}</small><small>${seat.maker ? `${esc(seat.maker)}, ` : ''}${fmt.money(seat.price)} each, ${fmt.whole(cm(seat.standardPitchM))} cm between rows</small></span>${next ? effect(next, picker.i) : pill('Chosen', 'is-good')}</button></li>`; };
    box.querySelector('[data-picks]').innerHTML = list.length ? list.map(one).join('') : `<li class="empty">${picker.show === 'loved' && !picker.words.trim() ? 'No favourites fit here. Press the heart on a seat in Seat Explorer to keep it.' : 'No seat has that name.'}</li>`;
    box.querySelectorAll('[data-list]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.list === picker.show)));
  }
  function openPicker(i) {
    Object.assign(picker, { i, show: 'suggested', words: '' }); const c = design.cabins[i];
    box.innerHTML = `<header><div><h2 id="cb-pick-title">Choose a Seat for ${esc(type(c).name)}</h2><p>What each would change on this aircraft, in the same stretch of cabin.</p></div><button type="button" class="icon-button" data-shut aria-label="Close">${icon('x')}</button></header>
      <div class="cb-pick-tools"><div class="segment" role="group" aria-label="Seats to show">${[['suggested', 'Suggested'], ['loved', 'Favourites'], ['all', 'All']].map(([key, name]) => `<button type="button" data-list="${key}">${name}</button>`).join('')}</div><div class="picker search">${icon('search')}<input type="search" data-words placeholder="Seat, Maker or Airline" aria-label="Find a seat" autocomplete="off"></div></div><ul data-picks></ul>`;
    drawPicks(); box.showModal();
  }
  box.addEventListener('input', (e) => { if (e.target.dataset.words !== undefined) { picker.words = e.target.value; drawPicks(); } });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (e.target === box || (b && 'shut' in b.dataset)) { box.close(); return; } if (!b) return; e.stopPropagation();
    if (b.dataset.list) { picker.show = b.dataset.list; drawPicks(); return; }
    if (b.dataset.take) { const { i } = picker; box.close(); open = i; if (b.getAttribute('aria-pressed') !== 'true') put(swapSeat(i, b.dataset.take)); changed(`[data-seat="${i}"]`); }
  });
  const waysOf = (c) => versionsOf(find(cat.seats, c.seat), cat).filter((s) => s.id === c.seat || offered(c).includes(s));
  const cabinCard = (c, i, rating) => {
    const seat = find(cat.seats, c.seat), room = rowsThatFit(design, i, aircraft, cat), same = onDeck(deckNow(c)), at = same.indexOf(i), lastOne = design.cabins.length - 1, inch = (by) => { const next = withInch(design, i, by, aircraft, cat); return next ? `<button type="button" class="cb-inch" data-inch="${by}" data-i="${i}"><span>${by > 0 ? 'More Space' : 'Less Space'}</span>${effect(next, i)}</button>` : ''; };
    const isOpen = i === open, chosenOf = (list, id) => find(list, id).name, ways = waysOf(c), finer = [ways.length > 1 ? seat.version ?? 'Standard' : '', c.screens === cat.screens[0].id ? 'No Screens' : chosenOf(cat.screens, c.screens), c.power === cat.power[0].id ? 'No Power' : chosenOf(cat.power, c.power)].filter(Boolean).join(', ');
    return `<li class="card cb-cabin" style="${color(c)}" data-card="${i}"><header><button type="button" class="cb-open" data-open="${i}" aria-expanded="${isOpen}"><span class="cb-code">${esc(type(c).code)}</span><span class="cb-name"><b>${esc(type(c).name)}</b><small>${isOpen ? '' : `${esc(familyOf(seat, cat).name)}, ${fmt.count(c.rows, 'row', 'rows')} of ${esc(c.layout)}`}</small></span><span class="cb-figure"><b>${fmt.whole(plan.cabins[i].seats)}</b><small>Seats</small></span><span class="cb-figure"><b>${rating ? fmt.one(rating.score) : '0'}</b><small>Comfort of ${cat.comfort.max}</small></span></button>
      <span class="icon-buttons"><button type="button" data-move="-1" data-i="${i}" aria-label="Move towards the front" title="Move towards the front" ${at ? '' : 'disabled'}>${icon('arrow-left')}</button><button type="button" data-move="1" data-i="${i}" aria-label="Move towards the back" title="Move towards the back" ${at < same.length - 1 ? '' : 'disabled'}>${icon('arrow-right')}</button><button type="button" data-remove data-i="${i}" aria-label="Remove cabin" title="Remove cabin" ${lastOne ? '' : 'disabled'}>${icon('trash')}</button></span></header>
      ${isOpen ? `<div class="cb-panel"><button type="button" class="cb-seat is-now" data-seat="${i}">${seatPicture(seat)}<span class="cb-seat-text"><b>${esc(familyOf(seat, cat).name)}</b><small>${seat.maker ? `${esc(seat.maker)}, ` : ''}${seat.estimate?.includes('width') ? 'about ' : ''}${fmt.whole(seat.cushionWidthM * cat.cmPerM)} cm wide, ${fmt.money(seat.price)} each</small></span><span class="cb-change">Change Seat</span></button>
      <div class="cb-fields">${pick('class', i, 'Class', options(classesFor(craftOn(c), cat, c.class), c.class))}${pick('layout', i, 'Seats Across', options(layoutsFor(seat, craftOn(c), cat), c.layout, (l) => l.id))}
        <div class="field"><label for="rows-${i}">Rows</label>${stepper('rows', i, c.rows, 0, cat.maxRows, 'One row fewer', 'One row more')}<span class="hint">${room === c.rows ? 'Full' : `Room for ${fmt.whole(room)}. <button type="button" class="text-button" data-fit="${i}">Use ${fmt.whole(room)}</button>`}</span></div>
        <div class="field"><label for="pitchM-${i}">Spacing, cm</label>${stepper('pitchM', i, cm(c.pitchM), cm(seat.minPitchM), cm(seat.maxPitchM), 'Less space', 'More space')}<span class="hint">${inches(c.pitchM)} inches</span></div></div>
      <div class="cb-inches">${inch(-1)}${inch(1)}</div>
      ${fold('finer', ways.length > 1 ? 'Version, Screens and Power' : 'Screens and Power', `<div class="cb-fields is-finer">${ways.length > 1 ? pick('version', i, 'Version', options(ways, c.seat, (s) => `${s.version ?? 'Standard'}, ${fmt.money(s.price)}`)) : ''}${pick('screens', i, 'Screens', options(cat.screens, c.screens, priced(' a seat')))}${pick('power', i, 'Power', options(cat.power, c.power, priced(' a seat')))}</div>`, esc(finer))}</div>` : ''}</li>`;
  };
  // One place for toilets, food or Wi-Fi: what is there now, and every other choice once it is pressed. One place is open at a time.
  const place = (key, name, picture, now, about, choices) => `<li class="cb-place"><button type="button" data-place="${key}" aria-expanded="${placed === key}">${picture}<span class="cb-place-text"><small>${esc(name)}</small><b>${esc(now)}</b><small>${about}</small></span><span class="cb-change">${placed === key ? 'Done' : 'Change'}</span></button>${placed === key ? choices() : ''}</li>`;
  const sizeOf = (x) => (x ? `${fmt.whole(cm(x.lengthM))} cm long${x.meals ? `, meals for ${fmt.whole(x.meals)}` : ''}` : 'Takes almost no room');
  // The choices are drawn side by side. null is only a dividing wall.
  const spaces = (key, at, name, list, chosen, craft) => {
    const longest = Math.max(...list.map((x) => x?.lengthM ?? 0)), now = chosen === null ? null : find(cat[key === 'before' ? 'between' : key], chosen), drawn = (x) => drawSpace(x, craft, cat, world.settings.drawing, longest);
    return place(`${key}-${at}`, name, drawn(now), now?.name ?? 'Dividing Wall', sizeOf(now), () => `<fieldset><legend class="only-read">${esc(name)}</legend><div class="cb-spaces">${list.map((x) => { const id = x?.id ?? null, on = id === chosen; return `<label class="choice cb-choice"><input type="radio" name="${key}-${at}" id="${key}-${at}-${id ?? 'none'}" data-space="${key}" data-at="${at}" value="${id ?? ''}" ${on ? 'checked' : ''}>${drawn(x)}<b>${esc(x?.name ?? 'Dividing Wall')}</b><small>${sizeOf(x)}</small>${on ? pill('Chosen', 'is-good') : effect(withSpace(design, key, at, id, aircraft, cat))}</label>`; }).join('')}</div></fieldset>`);
  };
  const wifi = () => { const now = find(cat.wifi, design.wifi), costs = (x) => (x.price ? `${fmt.money(x.price)}, for everyone on board` : 'Nothing to fit'); return place('wifi', 'Wi-Fi', `<span class="cb-place-icon">${icon('wifi')}</span>`, now.name, costs(now), () => `<fieldset><legend class="only-read">Wi-Fi</legend><div class="cb-wifi">${cat.wifi.map((x) => `<label class="choice"><input type="radio" name="wifi" id="wifi-${x.id}" data-whole="wifi" value="${x.id}" ${design.wifi === x.id ? 'checked' : ''}><span><b>${esc(x.name)}</b><small>${costs(x)}${x.note ? `. ${esc(x.note)}` : ''}</small></span></label>`).join('')}</div></fieldset>`); };
  const gapName = (before, after) => (before.class === after.class ? `Middle of ${type(after).name}` : `Between ${type(before).name} and ${type(after).name}`);
  // Nothing is said about empty floor until a whole row would go in it. Then the rows can be spread to use it.
  const spare = () => {
    if (!design.cabins.length || !decks.some((deck) => onDeck(deck).length && plan.decks[deck].freeM >= Math.min(...onDeck(deck).map((i) => design.cabins[i].pitchM)))) return '';
    const more = Math.max(...design.cabins.map((c, i) => rowsThatFit(design, i, aircraft, cat) - c.rows)), wider = shareRoom(design, aircraft, cat).cabins.some((c, i) => c.pitchM !== design.cabins[i].pitchM);
    return `<span class="dim">${more > 0 ? `Room for ${fmt.count(more, 'More Row', 'More Rows')}` : 'Room to Spare, but No More Seats Allowed'}</span>${wider ? '<button type="button" class="button" data-spread>Spread the Rows</button>' : ''}`;
  };
  const level = (effect) => (effect > 0 ? ['is-good', 'Plenty'] : effect < 0 ? ['is-warn', 'Short'] : ['is-good', 'Enough']);

  // next is where the keyboard should go afterwards, if not back to the same button.
  function draw(next = null) {
    plan = planCabin(design, aircraft, cat);
    const ratings = rateCabins(design, plan, hours, cat), rating = ratings[open], levels = serviceLevels(plan, cat);
    const focus = document.activeElement, id = focus?.id, pressed = focus?.matches?.('button') && root.contains(focus) ? [...focus.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${a.value}"]`).join('') : null;

    $('[data-plan]').innerHTML = `${drawPlan(plan, design, aircraft, cat, world.settings.drawing, { upright: isPhone(), selected: open, label: `Seat plan with ${plan.seats} seats` })}
      <ul class="legend">${design.cabins.filter((c, i, all) => all.findIndex((x) => x.class === c.class) === i).map((c) => `<li style="${color(c)}">${esc(type(c).name)}</li>`).join('')}<li class="is-toilet">Toilet</li><li class="is-galley">Food Space</li>${plan.wardrobe ? '<li class="is-wardrobe">Wardrobe</li>' : ''}<li class="is-door">Door</li><li class="is-exit">Overwing Exit</li></ul>`;
    $('[data-fits]').innerHTML = `${plan.problems.length ? pill('Does Not Fit', 'is-bad', 'x') : pill('Fits', 'is-good', 'check')}${spare()}`;
    $('[data-problems]').innerHTML = plan.problems.map((p) => {
      const box = (text, more = '') => `<p class="problem-box">${icon('circle-alert')}<span>${text}</span>${more}</p>`;
      // Offer to shorten the cabin nearest the back that would still have rows left.
      const end = design.cabins.findLastIndex((x, i) => deckNow(x) === (p.deck ?? 0) && rowsThatFit(design, i, aircraft, cat) > 0);
      if (p.kind === 'length') return box(`${decks.length > 1 ? `The ${esc(cat.deckNames[p.deck])}` : 'This layout'} is ${fmt.whole(cm(p.byM))} cm too long. Remove rows or tighten the row spacing.`, end < 0 ? '' : `<button type="button" class="button" data-fit="${end}">Cut ${esc(type(design.cabins[end]).name)} to ${fmt.count(rowsThatFit(design, end, aircraft, cat), 'Row', 'Rows')}</button>`);
      if (p.kind === 'seats') return box(`The ${esc(aircraft.short)} may carry ${fmt.whole(aircraft.maxSeats)} seats at most. This layout has ${fmt.whole(p.by)} too many.`);
      if (p.kind === 'width') return box(`${esc(type(design.cabins[p.cabin]).name)} is too wide to leave the aisle clear. Choose fewer seats across.`);
      return box('This layout has no seats. Add some rows.');
    }).join('');
    root.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));

    $('[data-controls]').innerHTML = tab === 'seating'
      ? decks.map((deck) => `<section class="cb-deck"><header><h2>${decks.length > 1 ? `${esc(cat.deckNames[deck])}, ` : 'Cabins, '}Front to Back</h2>${decks.length > 1 ? `<p>${fmt.whole(onDeck(deck).reduce((n, i) => n + plan.cabins[i].seats, 0))} seats</p>` : ''}${onDeck(deck).length < cat.maxCabins ? `<button type="button" class="button" data-add="${deck}">${icon('add')}Add Cabin</button>` : ''}</header><ol>${onDeck(deck).map((i) => cabinCard(design.cabins[i], i, ratings[i])).join('') || '<li class="card empty">No seats on this deck.</li>'}</ol></section>`).join('')
      : `<section class="card"><header class="card-head"><div><h2>Toilets, Food and Wi-Fi</h2><p>Press one to change it. Rows that no longer fit are taken off the back.</p></div></header><ul class="cb-places">${decks.map((deck) => { const craft = deckOf(aircraft, deck), ends = endsOf(design, deck), here = onDeck(deck), title = (words) => (decks.length > 1 ? `${cat.deckNames[deck]}, ${words}` : words); return spaces('front', deck, title('Front'), spacesFor(cat.front, craft), ends.front, craft) + here.slice(1).map((i, k) => { const list = spacesFor(cat.between, craft); return list.length ? spaces('before', i, title(gapName(design.cabins[here[k]], design.cabins[i])), [null, ...list], design.cabins[i].before ?? null, craft) : ''; }).join('') + spaces('rear', deck, title('Back'), spacesFor(cat.rear, craft), ends.rear, craft); }).join('')}${wifi()}</ul></section>`;

    const top = Math.max(1, ...(rating?.parts ?? []).map((p) => Math.abs(p.value)));
    const line = (name, value, l, text) => `<div><dt>${name}</dt><dd>${value}</dd>${l ? pill(level(l.effect)[1], level(l.effect)[0]) : ''}${text ? `<dd class="cb-line-note">${text}</dd>` : ''}</div>`, far = (h) => (h - hourRule.min) / (hourRule.max - hourRule.min);
    const all = average(design, plan), short = [['Toilets', levels.toilets], ['Meals', levels.meals]].filter(([, l]) => l.effect < 0).map(([name]) => name);
    // Seats, cost and comfort are always in view. Everything behind them folds away.
    $('[data-results]').innerHTML = `<section class="card cb-side"><dl class="totals"><div><dt>Seats</dt><dd>${fmt.whole(plan.seats)}<small>of ${fmt.whole(aircraft.maxSeats)}</small></dd></div><div><dt>Comfort</dt><dd>${fmt.one(all)}<small>of ${fmt.whole(cat.comfort.max)}</small></dd></div><div><dt>Cost to Fit</dt><dd>${fmt.money(plan.cost.total)}</dd></div></dl>
      ${fold('why', 'What Makes the Comfort', `<div class="field"><label for="hours">On a Flight Of <b data-hours>${fmt.hours(hours)}</b></label><input type="range" id="hours" min="${hourRule.min}" max="${hourRule.max}" step="${hourRule.step}" value="${hours}" style="--v:${far(hours)}"></div>
        ${rating ? `<h3>${esc(type(design.cabins[open]).name)}, ${fmt.one(rating.score)}</h3><ul class="cb-why-list">${rating.parts.filter((p) => Math.abs(p.value) >= cat.comfort.smallest).map((p) => `<li><span>${esc(p.name)}</span><span class="meter ${p.value < 0 ? 'is-bad' : 'is-good'}"><i style="--v:${Math.abs(p.value) / top}"></i></span><b class="${p.value < 0 ? 'bad' : 'good'}">${fmt.signed(p.value)}</b></li>`).join('')}</ul>` : ''}<p class="hint">${fmt.whole(cat.comfort.neutral)} is average. Comfort matters more on longer flights. Open another cabin to see what makes its score.</p>`)}
      ${fold('board', 'Toilets, Meals and Crew', `<dl class="cb-lines">${line('Toilets', fmt.whole(plan.toilets), levels.toilets, plan.toilets ? `${fmt.whole(plan.seats / plan.toilets)} seats for each toilet` : 'This layout has no toilets')}${line('Meals', fmt.whole(plan.meals), levels.meals, `Room to carry meals for ${fmt.whole(Math.min(plan.meals, plan.seats))} of ${fmt.count(plan.seats, 'passenger', 'passengers')}`)}${line('Cabin Crew Needed', fmt.whole(plan.crew))}</dl>`, short.length ? pill(`Short of ${short.join(' and ')}`, 'is-warn') : '')}
      ${fold('money', 'Where the Money Goes', `<table class="cb-costs"><tbody>${plan.cost.lines.map((l) => `<tr><th scope="row">${esc(l.name)}</th><td>${fmt.money(l.amount)}</td></tr>`).join('')}</tbody></table><p class="hint">It costs less on an aircraft that already has some of the parts, or when you have the seats in storage. Prices, crew and comfort scores are estimates.</p>`)}
      ${fold('fit', 'How to Fit It', '<p class="hint">Open an aircraft in Fleet Overview, choose Cabin, then pick this design.</p>')}</section>`;
    $('[data-strip]').innerHTML = `<b>${fmt.whole(plan.seats)} seats</b><span>${plan.problems.length ? 'Does Not Fit' : 'Fits'}</span><span>${plan.seats ? `Comfort ${fmt.one(all)}` : 'No seats'}</span><span>${fmt.money(plan.cost.total)}</span>`;
    $('[data-undo]').disabled = !past.length; if (trip) $('[data-use]').disabled = plan.problems.length > 0 || !plan.seats;
    // Most of the page is drawn again, so put the keyboard back where it was, or on the cabin that changed.
    const found = next ?? (id ? `#${id}` : pressed), spot = found && root.querySelector(found);
    if (found && document.activeElement !== spot) (spot && !spot.disabled ? spot : document.getElementById(`class-${open}`))?.focus({ preventScroll: true });
  }
  const changed = (next) => { remember(); draw(next); ctx.refreshMenu(); };
  ctx.relayout = () => draw();
  // Keeps a cabin valid after its class or seat changes.
  const settle = (c) => {
    if (!find(cat.seats, c.seat).classes.includes(c.class) || !offered(c, c.seat).length) { c.seat = (first(c).find((x) => x.why.includes('value'))?.seat ?? offered(c)[0]).id; c.pitchM = find(cat.seats, c.seat).standardPitchM; }
    const seat = find(cat.seats, c.seat), fits = layoutsFor(seat, craftOn(c), cat);
    c.pitchM = Math.min(seat.maxPitchM, Math.max(seat.minPitchM, c.pitchM)); if (!fits.some((l) => l.id === c.layout)) c.layout = fits[0].id;
  };
  const setNumber = (c, key, value) => { if (key === 'rows') c.rows = Math.min(cat.maxRows, Math.max(0, Math.round(value) || 0)); else { c.pitchM = (Math.round(value) || 0) / cat.cmPerM; settle(c); } };
  const onInput = (e) => { if (e.target.id === 'hours') { hours = Number(e.target.value); $('[data-hours]').textContent = fmt.hours(hours); e.target.style.setProperty('--v', (hours - hourRule.min) / (hourRule.max - hourRule.min)); } };
  const onChange = (e) => {
    const t = e.target, { set, whole } = t.dataset;
    if (t.id === 'design-name') { design.name = t.value.trim() || design.name; naming(); }
    else if (whole) design[whole] = t.value;
    else if (t.dataset.space) put(withSpace(design, t.dataset.space, Number(t.dataset.at), t.value || null, aircraft, cat));
    else if (set) {
      open = Number(t.dataset.i); const c = design.cabins[open];
      if (set === 'rows' || set === 'pitchM') setNumber(c, set, Number(t.value));
      else {
c[set === 'version' ? 'seat' : set] = t.value; if (set === 'version') c.pitchM = find(cat.seats, c.seat).standardPitchM; settle(c);
      }
    }
    changed();
  };
  const onClick = (e) => {
    const shape = e.target.closest('g[data-cabin]'), b = e.target.closest('button'), list = design.cabins;
    if (shape) { open = Number(shape.dataset.cabin); tab = 'seating'; draw(); $(`[data-card="${open}"]`).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    if (!b) return;
    const d = b.dataset, i = Number(d.i);
    let next;
    if ('use' in d) { trip.use(); return; }
    if (d.tab) tab = d.tab;
    else if (d.place) placed = placed === d.place ? null : d.place;
    else if ('open' in d) open = Number(d.open);
    else if (d.step) { open = i; setNumber(list[i], d.step, (d.step === 'rows' ? list[i].rows : cm(list[i].pitchM)) + Number(d.by)); }
    else if (d.fit) { open = Number(d.fit); list[open].rows = rowsThatFit(design, open, aircraft, cat); next = `#rows-${open}`; }
    else if (d.seat) { openPicker(Number(d.seat)); return; }
    else if ('spread' in d) { put(shareRoom(design, aircraft, cat)); next = '[data-undo]'; }
    else if (d.inch) { open = i; put(withInch(design, i, Number(d.inch), aircraft, cat)); next = `[data-inch="${d.inch}"][data-i="${i}"]`; }
    else if (d.move) { const same = onDeck(deckNow(list[i])); open = same[same.indexOf(i) + Number(d.move)]; [list[i], list[open]] = [list[open], list[i]]; next = `[data-move="${d.move}"][data-i="${open}"]`; }
    else if ('remove' in d) { list.splice(i, 1); open = Math.max(0, i - 1); next = `#class-${open}`; }
    else if (d.add) { const deck = Number(d.add), craft = deckOf(aircraft, deck), base = classesFor(craft, cat).at(-1), [seat] = seatsFor(base.id, craft, cat), c = { class: base.id, seat: seat.id, layout: '', rows: cat.defaultRows, pitchM: seat.standardPitchM, screens: cat.screens[0].id, power: cat.power[0].id, ...(deck ? { deck } : {}) }; settle(c); list.push(c); open = list.length - 1; next = `#class-${open}`; }
    else if ('undo' in d && past.length) { last = past.pop(); for (const k of Object.keys(design)) delete design[k]; Object.assign(design, JSON.parse(last)); open = Math.min(open, design.cabins.length - 1); naming(); keep(); }
    else return;
    changed(next);
  };
  // Opening or shutting a fold doesn't bubble, so it is caught on the way down.
  const onFold = (e) => { const { fold: name } = e.target.dataset ?? {}; if (name) { if (e.target.open) unfolded.add(name); else unfolded.delete(name); } };
  root.addEventListener('toggle', onFold, true); root.addEventListener('input', onInput); root.addEventListener('change', onChange); root.addEventListener('click', onClick);
  draw();
  return () => { root.removeEventListener('toggle', onFold, true); root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); root.removeEventListener('click', onClick); };
}
