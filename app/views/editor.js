// The cabin editor. Every change shows its effect at once and is saved.
import { esc, icon, pill } from '../dom.js';
import { drawPlan } from '../plan.js';
import { planCabin, rateCabins, rowsThatFit, layoutsFor, spacesFor, seatsFor, classesFor, serviceLevels, find } from '../../sim/cabin.js';
import { familyOf, versionsOf } from '../../sim/seats.js';

export function showEditor(root, ctx, design) {
  const { world, fmt, keep, isPhone } = ctx, cat = world.cabin, aircraft = find(world.aircraft, design.aircraft), hourRule = cat.comfort.flightHours;
  let open = 0, tab = 'seating', hours = hourRule.start, plan;
  const past = [], snapshot = () => JSON.stringify(design);
  let last = snapshot();
  const remember = () => { const next = snapshot(); if (next === last) return; past.push(last); if (past.length > world.settings.drawing.undoSteps) past.shift(); last = next; keep(); };
  const cm = (m) => Math.round(m * cat.cmPerM), inches = (m) => fmt.whole((m * cat.cmPerM) / cat.cmPerInch);
  const options = (list, chosen, name = (x) => x.name) => list.map((x) => `<option value="${esc(x.id)}" ${x.id === chosen ? 'selected' : ''}>${esc(name(x))}</option>`).join('');
  const priced = (each) => (x) => (x.price ? `${x.name}, ${fmt.money(x.price)}${each}` : x.name);
  const type = (c) => find(cat.classes, c.class), color = (c) => `--c:var(--class-${esc(c.class)});--c-ink:var(--class-${esc(c.class)}-ink)`;

  root.innerHTML = `<div class="page editor"><p class="crumb"><a href="#cabins">Cabin Configuration</a>${icon('chevron-right')}<span data-crumb></span></p>
    <div class="editor-body"><div class="editor-main">
      <section class="card stage"><header class="card-head"><div class="title-edit"><h1 class="only-read"></h1><input id="design-name" class="title-input" aria-label="Design name" maxlength="${world.founding.name.max}"><p>${esc(aircraft.name)}, drawn to scale</p></div><div class="actions"><span class="saved">${icon('check')}Saved</span><button type="button" class="button" data-undo>${icon('undo-2')}Undo</button></div></header><div data-plan></div></section>
      <div data-problems aria-live="polite"></div>
      <div class="tabs"><p data-count></p><div class="segment" role="group" aria-label="What to edit"><button type="button" data-tab="seating">${icon('armchair')}Seating</button><button type="button" data-tab="onboard">${icon('utensils')}Toilets, Food and Wi-Fi</button></div></div>
      <section class="card" data-controls></section></div>
    <aside class="editor-side" data-results></aside></div><div class="live-strip" data-strip></div></div>`;
  const $ = (s) => root.querySelector(s);
  const naming = () => { $('#design-name').value = design.name; $('h1').textContent = design.name; $('[data-crumb]').textContent = design.name; };
  naming();

  const stepper = (key, i, value, min, max, less, more) => `<span class="stepper"><button type="button" data-step="${key}" data-by="-1" data-i="${i}" aria-label="${less}" ${value > min ? '' : 'disabled'}>${icon('minus')}</button><input id="${key}-${i}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${value}" data-set="${key}" data-i="${i}"><button type="button" data-step="${key}" data-by="1" data-i="${i}" aria-label="${more}" ${value < max ? '' : 'disabled'}>${icon('add')}</button></span>`;
  const pick = (key, i, label, html, wide = '') => `<p class="field ${wide}"><label for="${key}-${i}">${label}</label><select id="${key}-${i}" data-set="${key}" data-i="${i}">${html}</select></p>`;

  // One line for each seat: the ones with a heart first, then each maker's, lowest price first.
  const offered = (c, keep = null) => seatsFor(c.class, aircraft, cat, keep);
  function seatList(c) {
    const now = familyOf(find(cat.seats, c.seat), cat), list = [...new Set(offered(c, c.seat).map((s) => familyOf(s, cat)))], isLoved = (s) => ctx.save.seats.favourites.includes(s.id), makers = [...new Set(list.map((s) => s.maker ?? 'Other'))].sort();
    const group = (label, seats) => (seats.length ? `<optgroup label="${esc(label)}">${options(seats, now.id, (s) => `${s.maker ? `${s.maker} ` : ''}${s.name}, ${fmt.money(s.price)} each`)}</optgroup>` : '');
    return group('Favourites', list.filter(isLoved)) + makers.map((maker) => group(maker, list.filter((s) => (s.maker ?? 'Other') === maker && !isLoved(s)))).join('');
  }
  const waysOf = (c) => versionsOf(find(cat.seats, c.seat), cat).filter((s) => s.id === c.seat || offered(c).includes(s));
  const cabinCard = (c, i, rating) => {
    const seat = find(cat.seats, c.seat), room = rowsThatFit(design, i, aircraft, cat), lastOne = design.cabins.length - 1;
    return `<li class="cabin-card ${i === open ? 'is-open' : ''}" style="${color(c)}" data-card="${i}"><header><span class="class-code">${esc(type(c).code)}</span><h3>${esc(type(c).name)}</h3>
      <p class="cabin-sum"><b>${fmt.whole(plan.cabins[i].seats)}</b> seats<span>Comfort <b>${rating ? fmt.one(rating.score) : '0'}</b> / ${cat.comfort.max}</span></p>
      <span class="icon-buttons"><button type="button" data-move="-1" data-i="${i}" aria-label="Move towards the front" title="Move towards the front" ${i ? '' : 'disabled'}>${icon('arrow-left')}</button><button type="button" data-move="1" data-i="${i}" aria-label="Move towards the back" title="Move towards the back" ${i < lastOne ? '' : 'disabled'}>${icon('arrow-right')}</button><button type="button" data-remove data-i="${i}" aria-label="Remove cabin" title="Remove cabin" ${lastOne ? '' : 'disabled'}>${icon('trash')}</button></span></header>
      <div class="cabin-fields">${pick('class', i, 'Class', options(classesFor(aircraft, cat, c.class), c.class))}${pick('seat', i, 'Seat', seatList(c), 'is-wide')}${waysOf(c).length > 1 ? pick('version', i, 'Version', options(waysOf(c), c.seat, (s) => `${s.version ?? 'Standard'}, ${fmt.money(s.price)}`), 'is-wide') : ''}${pick('layout', i, 'Seats Across', options(layoutsFor(seat, aircraft, cat), c.layout, (l) => l.id))}
        <div class="field"><label for="rows-${i}">Rows</label>${stepper('rows', i, c.rows, 0, cat.maxRows, 'One row fewer', 'One row more')}<span class="hint">${room === c.rows ? 'Full' : `Room for ${fmt.whole(room)}. <button type="button" class="text-button" data-fit="${i}">Use ${fmt.whole(room)}</button>`}</span></div>
        <div class="field"><label for="pitchM-${i}">Spacing, cm</label>${stepper('pitchM', i, cm(c.pitchM), cm(seat.minPitchM), cm(seat.maxPitchM), 'Less space', 'More space')}<span class="hint">${inches(c.pitchM)} inches</span></div>
        ${pick('screens', i, 'Screens', options(cat.screens, c.screens, priced(' a seat')), 'is-wide')}${pick('power', i, 'Power', options(cat.power, c.power, priced(' a seat')), 'is-wide')}</div><p class="hint">${seat.note ? `${esc(seat.note)} ` : ''}${seat.estimate?.includes('width') ? 'About ' : ''}${fmt.whole(seat.cushionWidthM * cat.cmPerM)} cm wide.</p></li>`;
  };
  const level = (effect) => (effect > 0 ? ['is-good', 'Plenty'] : effect < 0 ? ['is-warn', 'Short'] : ['is-good', 'Enough']);

  // next is where the keyboard should go afterwards, if not back to the same button.
  function draw(next = null) {
    plan = planCabin(design, aircraft, cat);
    const ratings = rateCabins(design, plan, hours, cat), rating = ratings[open], levels = serviceLevels(plan, cat);
    const focus = document.activeElement, id = focus?.id, pressed = focus?.matches?.('button') && root.contains(focus) ? [...focus.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${a.value}"]`).join('') : null;

    $('[data-plan]').innerHTML = `${drawPlan(plan, design, aircraft, cat, world.settings.drawing, { upright: isPhone(), selected: open, label: `Seat plan with ${plan.seats} seats` })}
      <ul class="legend">${design.cabins.filter((c, i, all) => all.findIndex((x) => x.class === c.class) === i).map((c) => `<li style="${color(c)}">${esc(type(c).name)}</li>`).join('')}<li class="is-toilet">Toilet</li><li class="is-galley">Food Space</li>${plan.front.wardrobe ? '<li class="is-wardrobe">Wardrobe</li>' : ''}<li class="is-door">Door</li><li class="is-exit">Overwing Exit</li></ul>`;
    $('[data-count]').innerHTML = `${plan.problems.length ? pill('Does Not Fit', 'is-bad', 'x') : pill('Fits', 'is-good', 'check')}${plan.freeM > 0 ? `<span class="dim">${fmt.whole(cm(plan.freeM))} cm free</span>` : ''}`;
    $('[data-problems]').innerHTML = plan.problems.map((p) => {
      const box = (text, more = '') => `<p class="problem-box">${icon('circle-alert')}<span>${text}</span>${more}</p>`;
      // Offer to shorten the cabin nearest the back that would still have rows left.
      const end = design.cabins.findLastIndex((_, i) => rowsThatFit(design, i, aircraft, cat) > 0);
      if (p.kind === 'length') return box(`This layout is ${fmt.whole(cm(p.byM))} cm too long. Remove rows or tighten the row spacing.`, end < 0 ? '' : `<button type="button" class="button" data-fit="${end}">Cut ${esc(type(design.cabins[end]).name)} to ${fmt.count(rowsThatFit(design, end, aircraft, cat), 'Row', 'Rows')}</button>`);
      if (p.kind === 'seats') return box(`The ${esc(aircraft.short)} may carry ${fmt.whole(aircraft.maxSeats)} seats at most. This layout has ${fmt.whole(p.by)} too many.`);
      if (p.kind === 'width') return box(`${esc(type(design.cabins[p.cabin]).name)} is too wide to leave the aisle clear. Choose fewer seats across.`);
      return box('This layout has no seats. Add some rows.');
    }).join('');
    root.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));

    $('[data-controls]').innerHTML = tab === 'seating'
      ? `<header class="card-head"><div><h2>Cabins, Front to Back</h2><p>The plan and ratings change as you edit.</p></div>${design.cabins.length < cat.maxCabins ? `<button type="button" class="button" data-add>${icon('add')}Add Cabin</button>` : ''}</header><ol class="cabin-list">${design.cabins.map((c, i) => cabinCard(c, i, ratings[i])).join('')}</ol>`
      : `<header class="card-head"><div><h2>Toilets, Food and Wi-Fi</h2><p>These affect everyone on board. More space here means fewer rows.</p></div></header><div class="onboard">${[['front', 'Front of the Aircraft', spacesFor(cat.front, aircraft)], ['rear', 'Back of the Aircraft', spacesFor(cat.rear, aircraft)], ['wifi', 'Wi-Fi', cat.wifi]].map(([key, name, list]) => `<fieldset><legend>${name}</legend>${list.map((x) => `<label class="choice"><input type="radio" name="${key}" id="${key}-${x.id}" data-whole="${key}" value="${x.id}" ${design[key] === x.id ? 'checked' : ''}><span><b>${esc(x.name)}</b><small>${x.lengthM ? `${fmt.whole(cm(x.lengthM))} cm long, meals for ${fmt.whole(x.meals)}` : x.price ? 'For everyone on board' : 'Nothing to fit'}</small></span><b>${x.price ? fmt.money(x.price) : 'Free'}</b></label>`).join('')}</fieldset>`).join('')}</div>`;

    const top = Math.max(1, ...(rating?.parts ?? []).map((p) => Math.abs(p.value)));
    const gauge = (mark, name, count, l, text) => `<div class="gauge"><h3><span class="gauge-icon is-${mark}">${icon(mark === 'toilet' ? 'toilet' : 'utensils')}</span>${name} <b>${count}</b>${pill(level(l.effect)[1], level(l.effect)[0])}</h3><span class="meter ${l.effect < 0 ? 'is-warn' : 'is-good'}"><i style="--v:${l.share}"></i></span><p class="hint">${text}</p></div>`;
    $('[data-results]').innerHTML = `<section class="card totals"><div><dt>Seats</dt><dd>${fmt.whole(plan.seats)}<small>of ${fmt.whole(aircraft.maxSeats)}</small></dd></div><div><dt>Cost to Fit</dt><dd>${fmt.money(plan.cost.total)}</dd></div></section>
      <section class="card side-card"><h2>Passenger Comfort</h2><div class="field"><label for="hours">On a Flight Of <b data-hours>${fmt.hours(hours)}</b></label><input type="range" id="hours" min="${hourRule.min}" max="${hourRule.max}" step="${hourRule.step}" value="${hours}"></div>
        <ul class="scores">${design.cabins.map((c, i) => `<li style="${color(c)}"><button type="button" data-open="${i}" aria-pressed="${i === open}"><span>${esc(type(c).name)}</span><span class="meter"><i style="--v:${ratings[i] ? ratings[i].score / cat.comfort.max : 0}"></i></span><b>${ratings[i] ? fmt.one(ratings[i].score) : '0'}</b></button></li>`).join('')}</ul>
        ${rating ? `<h3>What Makes Up the ${esc(type(design.cabins[open]).name)} Score</h3><ul class="parts">${rating.parts.filter((p) => Math.abs(p.value) >= cat.comfort.smallest).map((p) => `<li><span>${esc(p.name)}</span><span class="meter ${p.value < 0 ? 'is-bad' : 'is-good'}"><i style="--v:${Math.abs(p.value) / top}"></i></span><b class="${p.value < 0 ? 'bad' : 'good'}">${fmt.signed(p.value)}</b></li>`).join('')}</ul><p class="hint">${fmt.whole(cat.comfort.neutral)} is average. Comfort matters more on longer flights.</p>` : ''}</section>
      <section class="card side-card"><h2>On Board</h2>${gauge('toilet', 'Toilets', fmt.whole(plan.toilets), levels.toilets, plan.toilets ? `${fmt.whole(plan.seats / plan.toilets)} seats for each toilet` : 'This layout has no toilets')}${gauge('galley', 'Meals', fmt.whole(plan.meals), levels.meals, `Room to carry meals for ${fmt.whole(Math.min(plan.meals, plan.seats))} of ${fmt.count(plan.seats, 'passenger', 'passengers')}`)}<p class="crew">${icon('users')}Cabin Crew Needed <b>${fmt.whole(plan.crew)}</b></p></section>
      <section class="card side-card"><h2>Where the Money Goes</h2><table class="costs"><tbody>${plan.cost.lines.map((l) => `<tr><th scope="row">${esc(l.name)}</th><td>${fmt.money(l.amount)}</td></tr>`).join('')}</tbody></table><p class="hint">Prices, crew and comfort scores are estimates.</p></section>`;
    $('[data-strip]').innerHTML = `<b>${fmt.whole(plan.seats)} seats</b><span>${plan.freeM < 0 ? `${fmt.whole(cm(-plan.freeM))} cm too long` : `${fmt.whole(cm(plan.freeM))} cm free`}</span><span>${rating ? `Comfort ${fmt.one(rating.score)}` : 'No seats'}</span><span>${fmt.money(plan.cost.total)}</span>`;
    $('[data-undo]').disabled = !past.length;
    // Most of the page is drawn again, so put the keyboard back where it was, or on the cabin that changed.
    const found = next ?? (id ? `#${id}` : pressed), spot = found && root.querySelector(found);
    if (found && document.activeElement !== spot) (spot && !spot.disabled ? spot : document.getElementById(`class-${open}`))?.focus({ preventScroll: true });
  }
  const changed = (next) => { remember(); draw(next); ctx.refreshMenu(); };
  ctx.relayout = () => draw();
  // Keeps a cabin valid after its class or seat changes.
  const settle = (c) => {
    if (!find(cat.seats, c.seat).classes.includes(c.class)) { c.seat = offered(c)[0].id; c.pitchM = find(cat.seats, c.seat).standardPitchM; }
    const seat = find(cat.seats, c.seat), fits = layoutsFor(seat, aircraft, cat);
    c.pitchM = Math.min(seat.maxPitchM, Math.max(seat.minPitchM, c.pitchM)); if (!fits.some((l) => l.id === c.layout)) c.layout = fits[0].id;
  };
  const setNumber = (c, key, value) => { if (key === 'rows') c.rows = Math.min(cat.maxRows, Math.max(0, Math.round(value) || 0)); else { c.pitchM = (Math.round(value) || 0) / cat.cmPerM; settle(c); } };
  const onInput = (e) => { if (e.target.id === 'hours') { hours = Number(e.target.value); $('[data-hours]').textContent = fmt.hours(hours); } };
  const onChange = (e) => {
    const t = e.target, { set, whole } = t.dataset;
    if (t.id === 'design-name') { design.name = t.value.trim() || design.name; naming(); }
    else if (whole) design[whole] = t.value;
    else if (set) {
      open = Number(t.dataset.i); const c = design.cabins[open];
      if (set === 'rows' || set === 'pitchM') setNumber(c, set, Number(t.value));
      else {
        const isSeat = set === 'seat' || set === 'version'; c[isSeat ? 'seat' : set] = t.value;
        // A seat can be too wide for this aircraft the usual way, and fit the way another airline has it.
        if (set === 'seat' && !layoutsFor(find(cat.seats, c.seat), aircraft, cat).length) c.seat = waysOf(c).find((s) => offered(c).includes(s))?.id ?? c.seat;
        if (isSeat) c.pitchM = find(cat.seats, c.seat).standardPitchM; settle(c);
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
    if (d.tab) tab = d.tab;
    else if ('open' in d) open = Number(d.open);
    else if (d.step) { open = i; setNumber(list[i], d.step, (d.step === 'rows' ? list[i].rows : cm(list[i].pitchM)) + Number(d.by)); }
    else if (d.fit) { open = Number(d.fit); list[open].rows = rowsThatFit(design, open, aircraft, cat); next = `#rows-${open}`; }
    else if (d.move) { open = i + Number(d.move); [list[i], list[open]] = [list[open], list[i]]; next = `[data-move="${d.move}"][data-i="${open}"]`; }
    else if ('remove' in d) { list.splice(i, 1); open = Math.max(0, i - 1); next = `#class-${open}`; }
    else if ('add' in d) { const base = classesFor(aircraft, cat).at(-1), [seat] = seatsFor(base.id, aircraft, cat), c = { class: base.id, seat: seat.id, layout: '', rows: cat.defaultRows, pitchM: seat.standardPitchM, screens: cat.screens[0].id, power: cat.power[0].id }; settle(c); list.push(c); open = list.length - 1; next = `#class-${open}`; }
    else if ('undo' in d && past.length) { last = past.pop(); for (const k of Object.keys(design)) delete design[k]; Object.assign(design, JSON.parse(last)); open = Math.min(open, design.cabins.length - 1); naming(); keep(); }
    else return;
    changed(next);
  };
  root.addEventListener('input', onInput); root.addEventListener('change', onChange); root.addEventListener('click', onClick);
  draw();
  return () => { root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); root.removeEventListener('click', onClick); };
}
