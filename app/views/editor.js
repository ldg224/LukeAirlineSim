// The cabin editor. Every change shows its effect at once and is saved.
import { esc } from '../dom.js';
import { drawPlan } from '../plan.js';
import { planCabin, rateCabins, rowsThatFit, layoutsFor, find } from '../../sim/cabin.js';

export function showEditor(root, ctx, design) {
  const { world, fmt, keep, phone } = ctx, cat = world.cabin, aircraft = find(world.aircraft, design.aircraft), hourRule = cat.comfort.flightHours;
  let open = 0, hours = hourRule.start, plan;
  const past = [];
  const snapshot = () => JSON.stringify(design);
  let last = snapshot();
  const remember = () => { const next = snapshot(); if (next === last) return; past.push(last); if (past.length > world.settings.drawing.undoSteps) past.shift(); last = next; keep(); };
  const cm = (m) => `${fmt.whole(m * cat.cmPerM)} cm (${fmt.whole((m * cat.cmPerM) / cat.cmPerInch)} in)`;
  const options = (list, chosen, name = (x) => x.name) => list.map((x) => `<option value="${esc(x.id)}" ${x.id === chosen ? 'selected' : ''}>${esc(name(x))}</option>`).join('');
  const priced = (each) => (x) => (x.price ? `${x.name}, ${fmt.money(x.price)}${each}` : x.name);
  const className = (c) => find(cat.classes, c.class).name;

  root.innerHTML = `<div class="editor"><header class="page-head"><p class="crumb"><a href="#cabins">Cabin designs</a></p><div class="title-row"><h1 class="only-read">${esc(design.name)}</h1><input id="design-name" class="title-input" aria-label="Design name" value="${esc(design.name)}" maxlength="${world.founding.name.max}"><span class="saved">Changes save as you go</span><button type="button" class="button" data-undo>Undo</button></div><p class="lead">${esc(aircraft.name)}, drawn to scale. ${phone ? 'Tap' : 'Click'} a cabin to change it.</p></header>
    <section class="stage" data-plan></section><section data-problems aria-live="polite"></section>
    <div class="editor-body"><section class="controls" data-controls></section><section class="results" data-results></section></div>${phone ? '<div class="live-strip" data-strip></div>' : ''}</div>`;
  const $ = (s) => root.querySelector(s);

  const parts = {
    plan: () => { $('[data-plan]').innerHTML = `${drawPlan(plan, design, aircraft, cat, world.settings.drawing, { upright: phone, selected: open, label: `Seat plan with ${plan.seats} seats` })}
      <ul class="legend">${design.cabins.map((c, i) => `<li style="--c:var(--class-${esc(c.class)})"><button type="button" data-open="${i}" aria-pressed="${i === open}">${esc(className(c))} <b>${fmt.whole(plan.cabins[i].seats)}</b></button></li>`).join('')}<li class="is-facility">Toilets <b>${fmt.whole(plan.toilets)}</b></li><li class="is-door">Door</li><li class="is-exit">Overwing exit</li></ul>`; },
    problems: () => { $('[data-problems]').innerHTML = plan.problems.map((p) => {
      const last = design.cabins.length - 1;
      if (p.kind === 'length') return `<p class="problem-box">This layout is ${fmt.whole(p.byM * cat.cmPerM)} cm too long. Remove rows or tighten the row spacing.<button type="button" class="button" data-fit="${last}">Cut ${esc(className(design.cabins[last]))} to ${fmt.whole(rowsThatFit(design, last, aircraft, cat))} rows</button></p>`;
      if (p.kind === 'seats') return `<p class="problem-box">The ${esc(aircraft.short)} may carry ${fmt.whole(aircraft.maxSeats)} seats at most. This layout has ${fmt.whole(p.by)} too many.</p>`;
      if (p.kind === 'width') return `<p class="problem-box">${esc(className(design.cabins[p.cabin]))} is too wide to leave the aisle clear. Choose fewer seats across.</p>`;
      return '<p class="problem-box">This layout has no seats. Add a cabin or some rows.</p>';
    }).join(''); },
    results: () => {
      const ratings = rateCabins(design, plan, hours, cat), rating = ratings[open];
      const used = 1 - Math.max(0, plan.freeM) / aircraft.cabinLengthM;
      if (phone) $('[data-strip]').innerHTML = `<b>${fmt.whole(plan.seats)} seats</b><span>${plan.freeM < 0 ? `${fmt.whole(-plan.freeM * cat.cmPerM)} cm too long` : `${fmt.whole(plan.freeM * cat.cmPerM)} cm free`}</span><span>${rating ? `Comfort ${fmt.one(rating.score)}` : 'No seats'}</span><span>${fmt.money(plan.cost.total)}</span>`;
      const worst = Math.max(1, ...(rating?.parts ?? []).map((p) => Math.abs(p.value)));
      $('[data-results]').innerHTML = `<div class="total"><strong>${fmt.whole(plan.seats)}</strong><span>seats</span></div>
      <dl class="facts"><div><dt>Free length</dt><dd>${fmt.whole(plan.freeM * cat.cmPerM)} cm</dd></div><div><dt>Cabin crew</dt><dd>${fmt.whole(plan.crew)}</dd></div><div><dt>Seats per toilet</dt><dd>${plan.toilets ? fmt.whole(plan.seats / plan.toilets) : 'No toilets'}</dd></div></dl>
      <div class="gauge" role="img" aria-label="${fmt.whole(used * 100)}% of the cabin length is used"><i style="--v:${used}"></i></div>
      <h2>How it feels</h2><p class="field"><label for="hours">On a flight of <output data-hours>${fmt.hours(hours)}</output></label><input type="range" id="hours" min="${hourRule.min}" max="${hourRule.max}" step="${hourRule.step}" value="${hours}"></p>
      <table class="scores"><thead><tr><th scope="col">Cabin</th><th scope="col">Comfort out of ${cat.comfort.max}</th></tr></thead><tbody>${design.cabins.map((c, i) => `<tr class="${i === open ? 'is-open' : ''}" style="--c:var(--class-${esc(c.class)})"><th scope="row">${esc(className(c))}</th><td>${ratings[i] ? `<span class="score-bar"><i style="--v:${ratings[i].score / cat.comfort.max}"></i></span><b>${fmt.one(ratings[i].score)}</b>` : 'No seats'}</td></tr>`).join('')}</tbody></table>
      ${rating ? `<h3>What makes up ${esc(className(design.cabins[open]))}</h3><p class="hint">An average seat scores ${fmt.whole(cat.comfort.neutral)}. Each line moves it up or down. Comfort matters more on longer flights.</p><ul class="parts">${rating.parts.map((p) => `<li><span>${esc(p.name)}</span><span class="part-bar ${p.value < 0 ? 'is-less' : ''}"><i style="--v:${Math.abs(p.value) / worst}"></i></span><b>${fmt.signed(p.value)}</b></li>`).join('')}</ul>` : ''}
      <h2>Cost to fit each aircraft</h2><table class="costs"><tbody>${plan.cost.lines.map((l) => `<tr><th scope="row">${esc(l.name)}</th><td>${fmt.money(l.amount)}</td></tr>`).join('')}</tbody><tfoot><tr><th scope="row">Total</th><td>${fmt.money(plan.cost.total)}</td></tr></tfoot></table><p class="hint">Nothing is charged for designing. Seat prices and comfort scores are the game's estimates.</p>`;
    },
    controls: () => {
      $('[data-controls]').innerHTML = `<h2>Cabins, front to back</h2><ol class="cabin-list">${design.cabins.map((c, i) => {
        const type = find(cat.classes, c.class), seat = find(cat.seats, c.seat), room = rowsThatFit(design, i, aircraft, cat);
        const head = `<h3 style="--c:var(--class-${esc(c.class)})"><button type="button" data-open="${i}" aria-expanded="${i === open}">${esc(type.name)}<span data-seats="${i}">${fmt.whole(plan.cabins[i].seats)} seats</span></button></h3>`;
        if (i !== open) return `<li>${head}</li>`;
        return `<li class="is-open">${head}<div class="cabin-form">
          <p class="field"><label for="class">Class</label><select id="class" data-set="class">${options(cat.classes, c.class)}</select></p>
          <p class="field"><label for="layout">Seats across</label><select id="layout" data-set="layout">${options(layoutsFor(seat, aircraft, cat), c.layout, (l) => l.id)}</select></p>
          <fieldset class="field is-full"><legend>Seat</legend><div class="choices">${type.seats.map((id) => find(cat.seats, id)).map((s) => `<label><input type="radio" name="seat" data-set="seat" id="seat-${s.id}" value="${s.id}" ${s.id === c.seat ? 'checked' : ''}><span><b>${esc(s.name)}</b><small>${esc(s.note)}</small><small>${fmt.whole(s.cushionWidthM * cat.cmPerM)} cm wide, ${fmt.money(s.price)} each</small></span></label>`).join('')}</div></fieldset>
          <p class="field"><label for="rows">Rows</label><span class="stepper"><button type="button" data-rows="-1" aria-label="One row fewer" ${c.rows ? '' : 'disabled'}>−</button><input id="rows" type="number" inputmode="numeric" min="0" max="${cat.maxRows}" value="${c.rows}" data-set="rows"><button type="button" data-rows="1" aria-label="One row more" ${c.rows < cat.maxRows ? '' : 'disabled'}>+</button></span><span class="hint" data-room>Room for ${fmt.whole(room)}</span>${room !== c.rows ? `<button type="button" class="text-button" data-fit="${i}">Use ${fmt.whole(room)}</button>` : ''}</p>
          <p class="field"><label for="pitch">Row spacing <output data-pitch>${cm(c.pitchM)}</output></label><input type="range" id="pitch" data-set="pitchM" min="${seat.minPitchM}" max="${seat.maxPitchM}" step="${cat.pitchStepM}" value="${c.pitchM}"></p>
          <p class="field"><label for="screens">Screens</label><select id="screens" data-set="screens">${options(cat.screens, c.screens, priced(' a seat'))}</select></p>
          <p class="field"><label for="power">Power</label><select id="power" data-set="power">${options(cat.power, c.power, priced(' a seat'))}</select></p>
          <p class="actions is-full"><button type="button" class="button" data-move="-1" ${i ? '' : 'disabled'}>Move forward</button><button type="button" class="button" data-move="1" ${i < design.cabins.length - 1 ? '' : 'disabled'}>Move back</button><button type="button" class="button" data-remove ${design.cabins.length > 1 ? '' : 'disabled'}>Remove cabin</button></p></div></li>`;
      }).join('')}</ol>${design.cabins.length < cat.maxCabins ? '<p><button type="button" class="button" data-add>Add a cabin</button></p>' : `<p class="hint">${fmt.whole(cat.maxCabins)} cabins is the most one aircraft can have.</p>`}
      <h2>Toilets, food and Wi-Fi</h2><div class="cabin-form"><p class="field is-full"><label for="front">Front of the aircraft</label><select id="front" data-whole="front">${options(cat.front, design.front, priced(''))}</select></p><p class="field is-full"><label for="rear">Back of the aircraft</label><select id="rear" data-whole="rear">${options(cat.rear, design.rear, priced(''))}</select></p><p class="field is-full"><label for="wifi">Wi-Fi</label><select id="wifi" data-whole="wifi">${options(cat.wifi, design.wifi, priced(' an aircraft'))}</select></p></div>`;
    },
  };
  const refresh = (names) => {
    plan = planCabin(design, aircraft, cat);
    const focus = document.activeElement?.id, key = document.activeElement?.closest?.('[data-rows],[data-open]')?.dataset;
    names.forEach((n) => parts[n]());
    $('[data-undo]').disabled = !past.length;
    if (focus && document.activeElement?.id !== focus) document.getElementById(focus)?.focus();
    else if (key && !document.activeElement?.closest('.editor')) root.querySelector(key.rows ? `[data-rows="${key.rows}"]` : `.controls [data-open="${key.open}"]`)?.focus();
  };
  const all = () => { remember(); refresh(['plan', 'problems', 'results', 'controls']); };
  // Keeps a cabin valid after its class or seat changes.
  const settle = (c) => {
    const type = find(cat.classes, c.class); if (!type.seats.includes(c.seat)) { c.seat = type.seats[0]; c.pitchM = find(cat.seats, c.seat).standardPitchM; }
    const seat = find(cat.seats, c.seat), fits = layoutsFor(seat, aircraft, cat);
    c.pitchM = Math.min(seat.maxPitchM, Math.max(seat.minPitchM, c.pitchM)); if (!fits.some((l) => l.id === c.layout)) c.layout = fits[0].id;
  };
  const onInput = (e) => {
    const t = e.target, c = design.cabins[open];
    if (t.id === 'hours') { hours = Number(t.value); $('[data-hours]').textContent = fmt.hours(hours); return; }
    if (t.dataset.set === 'pitchM') { c.pitchM = Number(t.value); $('[data-pitch]').textContent = cm(c.pitchM); refresh(['plan', 'problems', 'results']); $('[data-room]').textContent = `Room for ${fmt.whole(rowsThatFit(design, open, aircraft, cat))}`; }
  };
  const onChange = (e) => {
    const t = e.target, c = design.cabins[open];
    if (t.id === 'hours') { refresh(['results']); return; }
    if (t.id === 'design-name') { design.name = t.value.trim() || design.name; t.value = design.name; $('h1').textContent = design.name; remember(); refresh([]); return; }
    if (t.dataset.whole) design[t.dataset.whole] = t.value;
    else if (t.dataset.set === 'rows') c.rows = Math.min(cat.maxRows, Math.max(0, Math.round(Number(t.value) || 0)));
    else if (t.dataset.set === 'pitchM') c.pitchM = Number(t.value);
    else if (t.dataset.set) { const was = c.seat; c[t.dataset.set] = t.value; if (t.dataset.set === 'seat' && was !== c.seat) c.pitchM = find(cat.seats, c.seat).standardPitchM; settle(c); }
    all();
  };
  const onClick = (e) => {
    const shape = e.target.closest('g[data-cabin]'), b = e.target.closest('button'), list = design.cabins;
    if (shape) { open = Number(shape.dataset.cabin); all(); return; }
    if (!b) return;
    const d = b.dataset;
    if ('open' in d) open = Number(d.open);
    else if (d.rows) list[open].rows += Number(d.rows);
    else if (d.fit) list[Number(d.fit)].rows = rowsThatFit(design, Number(d.fit), aircraft, cat);
    else if (d.move) { const to = open + Number(d.move); [list[open], list[to]] = [list[to], list[open]]; open = to; }
    else if ('remove' in d) { list.splice(open, 1); open = Math.max(0, open - 1); }
    else if ('add' in d) { const type = cat.classes[cat.classes.length - 1], c = { class: type.id, seat: type.seats[0], layout: '', rows: cat.defaultRows, pitchM: find(cat.seats, type.seats[0]).standardPitchM, screens: cat.screens[0].id, power: cat.power[0].id }; settle(c); list.push(c); open = list.length - 1; }
    else if ('undo' in d && past.length) { last = past.pop(); for (const k of Object.keys(design)) delete design[k]; Object.assign(design, JSON.parse(last)); open = Math.min(open, list.length - 1, design.cabins.length - 1); $('#design-name').value = design.name; $('h1').textContent = design.name; keep(); }
    all();
  };
  root.addEventListener('input', onInput); root.addEventListener('change', onChange); root.addEventListener('click', onClick);
  refresh(['plan', 'problems', 'results', 'controls']);
  return () => { root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); root.removeEventListener('click', onClick); };
}
