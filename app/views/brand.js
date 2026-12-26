// Brand & Liveries. Brand is how the airline looks: its colours, its lettering, its logo, and kits that hold a whole look. Liveries is where those three, and any pattern or picture, are painted on aircraft.
import { esc, icon, pageHead } from '../dom.js';
import { segment } from '../money.js';
import { tail } from '../tail.js';
import { smallPicture } from '../pictures.js';
import { drawPlane, inLetters, initialsOf, lookOf, paintOf, panelOf, pictureOf, placeOf, planeOf } from '../plane.js';
import { makeTemplate, readPainted, templateSize } from '../template.js';
import { coloursOf, dropLivery, liveryOf, saveKit, saveLivery, useKit, wear, wearing, wearsKit } from '../../sim/systems/brand.js';
import { typeOf } from '../../sim/fleet.js';

export const styles = ['plane.tokens', 'plane', 'brand.tokens', 'brand'], needs = ['planes'];
// Designs being worked on, so leaving the page and coming back loses nothing.
let desk = { founded: null, open: new Map() };
const copy = (x) => structuredClone(x), only = (design) => JSON.stringify([design.name, design.paint, design.pieces, design.painted ?? {}]);
const shapesOf = (rules) => [...rules.patterns, ...rules.symbols];
const shapeView = ({ patterns }, shape) => (patterns.includes(shape) ? '-200 -100 400 200' : '-50 -50 100 100');
// Some types have no wingtips to paint, or an engine that is part of the body.
const has = (plane, part) => !['tips', 'engine'].includes(part) || Boolean(plane[part]);
const failed = { name: 'Give the livery a name first.', taken: 'Another livery has that name.', full: 'You have as many liveries as you can keep. Delete one first.', pictures: 'You have as many pictures as you can keep. Take one off another livery first.', art: 'You have as many painted aircraft as you can keep. Remove one from another livery first.', design: 'That livery could not be saved.' };
const kitFailed = { name: 'Give the kit a name first.', taken: 'Another kit has that name.', full: 'You have as many kits as you can keep. Delete one first.' };
const paintFailed = { read: 'That picture could not be opened. Save it as a PNG or JPG.', small: 'That picture is too small. Keep the size of the template.', big: 'That picture has too much detail to keep. Try one with plainer colours.' };

// Changes only what is different, so the pictures of the planes stay still while you paint.
function patch(old, next) {
  if (old.nodeType !== next.nodeType || old.nodeName !== next.nodeName || old.childNodes.length !== next.childNodes.length) { old.replaceWith(next); return; }
  if (old.nodeType !== Node.ELEMENT_NODE) { if (old.nodeValue !== next.nodeValue) old.nodeValue = next.nodeValue; return; }
  for (const { name, value } of [...next.attributes]) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
  for (const { name } of [...old.attributes]) if (!next.hasAttribute(name)) old.removeAttribute(name);
  const kids = [...next.childNodes]; [...old.childNodes].forEach((kid, i) => patch(kid, kids[i]));
}
function repaint(box, html) { const next = document.createElement('div'); next.innerHTML = html; if (box.firstElementChild && next.firstElementChild) patch(box.firstElementChild, next.firstElementChild); else box.innerHTML = html; }

export function show(root, ctx, tab, id) {
  const page = tab === 'liveries' ? liveries : brand;
  root.innerHTML = `<div class="page br">${pageHead('Brand & Liveries', '', `<div class="br-tabs">${segment('tab', [['brand', 'Brand'], ['liveries', 'Liveries']], page === liveries ? 'liveries' : 'brand', 'Brand or liveries')}</div>`)}<div class="br-body"></div></div>`;
  root.querySelector('.br-tabs').onclick = (e) => { const to = e.target.closest('[data-tab]')?.dataset.tab; if (to) ctx.go(to === 'brand' ? '#brand' : '#brand/liveries'); };
  return page(root.querySelector('.br-body'), ctx, id);
}

function brand(root, ctx) {
  const { world, save, notice } = ctx, rules = world.liveries, own = world.airlineRules; let dropping = null;
  // Every change here also makes the logo again, because a logo made in the game uses the colours, the lettering and the name.
  const set = async (change, said) => {
    const draft = { airline: { ...save.airline }, brand: copy(save.brand) }; change(draft.brand, draft.airline); if (draft.brand.mark) draft.airline.logo = await pictureOf(world, lookOf(draft));
    const { problem } = ctx.act('brand', (mine, all) => { Object.assign(mine, draft.brand); all.airline = { ...draft.airline }; }); if (problem) return; draw(); if (said) notice(said);
  };
  function draw() {
    const look = lookOf(save), colours = coloursOf(save), mark = save.brand.mark, a = save.airline, shown = save.brand.liveries.find((l) => l.id === save.brand.fleet) ?? rules.starts[0], type = save.fleet.length ? typeOf(world, save.fleet[0]) : rules.shown[0], held = document.activeElement?.dataset?.key, { scrollY: top } = window;
    const dots = (key, now) => `<div class="br-dots is-few">${rules.colours.map((c) => `<button type="button" data-key="${key}-${c.id}" data-mark="${key}" data-to="${c.id}" aria-pressed="${now === c.id}" aria-label="${c.name}" title="${c.name}" style="--c:${esc(colours[c.id])}"></button>`).join('')}</div>`, start = mark ?? { symbol: null, back: 'fin', colour: 'second', backColour: 'main' };
    const symbol = (s) => `<button type="button" data-key="s-${s.id}" data-mark="symbol" data-to="${s.id}" aria-pressed="${start.symbol === s.id}" title="${s.name}" aria-label="${s.name}">${s.path ? `<svg viewBox="-50 -50 100 100"><path d="${s.path}"/></svg>` : `<b>${esc(initialsOf(world, a.name))}</b>`}</button>`;
    const kit = (k) => { const worn = wearsKit(save, k), painted = save.brand.liveries.find((l) => l.id === k.livery) ?? shown; const its = { ...look, colours: { main: k.main, second: k.second, third: k.third }, lettering: k.lettering, mark: k.mark, logo: k.logo }, on = planeOf(world, type) ? type : rules.shown[0]; return `<article class="${worn ? 'is-open' : ''}"><span class="plane-box" style="${panelOf(world, painted, its, [on])}">${drawPlane(world, on, painted, its, { small: true })}</span><div><h3>${esc(k.name)}</h3><p class="dim">${worn ? 'In Use' : esc(painted.name)}</p>${dropping === k.id ? `<p>Delete ${esc(k.name)} for good? Its livery is kept.</p><p class="actions"><button type="button" class="button is-bad" data-drop-kit="${k.id}">Delete</button><button type="button" class="button" data-keep-kit>Keep</button></p>` : `<p class="actions">${worn ? '' : `<button type="button" class="button" data-use="${k.id}">Use This Kit</button>`}<button type="button" class="button" data-ask-kit="${k.id}">Delete</button></p>`}</div></article>`; };
    root.innerHTML = `<section class="br-stage is-brand" style="${panelOf(world, shown, look, [planeOf(world, type) ? type : rules.shown[0]])}"><div>${drawPlane(world, planeOf(world, type) ? type : rules.shown[0], shown, look, { label: `${a.name}'s brand on an aircraft` })}</div></section>
    <div class="pair"><section class="card side-card"><h2>Colours</h2><p class="lead">Your liveries and logo use these, so they change with them.</p><div class="br-three">${rules.colours.map((c) => `<label><input type="color" data-key="c-${c.id}" data-colour="${c.id}" value="${esc(colours[c.id])}"><span>${c.name}</span></label>`).join('')}</div>
      <h3>Ready-Made Sets</h3><div class="br-sets">${rules.sets.map((s, i) => `<button type="button" data-key="set-${i}" data-set="${i}" aria-pressed="${rules.colours.every((c) => s[c.id] === colours[c.id])}"><span>${rules.colours.map((c) => `<i style="--c:${s[c.id]}"></i>`).join('')}</span>${s.name}</button>`).join('')}</div></section>
    <section class="card side-card"><h2>Lettering</h2><p class="lead">How your name is written on your aircraft.</p><div class="br-letters">${rules.letterings.map((l) => `<button type="button" data-key="l-${l.id}" data-lettering="${l.id}" aria-pressed="${look.lettering === l.id}"><b style="font-family:${l.font};font-weight:${l.weight};letter-spacing:${l.space}em;transform:skewX(${-l.lean}deg)">${esc(inLetters(l, a.name))}</b><span>${l.name}</span></button>`).join('')}</div></section></div>
    <section class="card side-card"><h2>Logo</h2><div class="br-logo"><div class="br-badge">${tail(a)}<p class="lead">${a.logo ? 'Shown wherever your airline is listed.' : 'You have a plain tail for now. Pick a symbol to make a logo, or bring your own picture.'}</p><p class="actions"><label class="button">${icon('upload')}Use My Own Picture<input type="file" accept="image/*" class="only-read" data-file></label>${a.logo ? '<button type="button" class="button" data-no-logo>Remove Logo</button>' : ''}</p><p class="hint">A square picture with a clear background looks best.</p></div>
      <div class="br-make"><h3>Symbol</h3><div class="br-symbols">${[...rules.symbols, rules.letterSymbol].map(symbol).join('')}</div>${mark ? `<div class="br-choices"><div><h3>Symbol Colour</h3>${dots('colour', start.colour)}</div><div><h3>Behind It</h3>${segment('back', rules.backs.map((b) => [b.id, b.name]), start.back, 'Shape behind the symbol')}</div>${start.back === rules.backs[0].id ? '' : `<div><h3>Shape Colour</h3>${dots('backColour', start.backColour)}</div>`}</div>` : ''}</div></div></section>
    <section class="card"><header class="card-head"><div><h2>Kits</h2><p>A kit holds your colours, lettering, logo and fleet livery together, so you can change your whole look in one go.</p></div></header><div class="br-saved">${save.brand.kits.map(kit).join('')}
      ${save.brand.kits.length < rules.most.kits && !save.brand.kits.some((k) => wearsKit(save, k)) ? `<form class="br-kit" novalidate><p class="field"><label for="kit">Save This Look as a Kit</label><input id="kit" maxlength="${rules.most.name}" placeholder="Kit Name"></p><p class="problem" role="alert"></p><button type="submit" class="button">Save Kit</button></form>` : ''}</div></section>`;
    const form = root.querySelector('.br-kit'); if (form) form.onsubmit = (e) => { e.preventDefault(); const { problem } = ctx.act('brand', (mine) => saveKit(world, mine, save.airline, form.querySelector('input').value)); if (problem) { form.querySelector('.problem').textContent = kitFailed[problem.kind]; form.querySelector('input').focus(); return; } draw(); notice('Your kit has been saved.'); };
    root.querySelectorAll('[data-colour]').forEach((x) => { x.onchange = () => set((mine, airline) => { if (x.dataset.colour === 'main') airline.colour = x.value; else mine[x.dataset.colour] = x.value; }); });
    root.querySelector('[data-file]').onchange = async (e) => { const logo = await smallPicture(e.target.files[0], { px: own.logoPx, most: own.logoMost, quality: own.logoQuality }); if (!logo) { notice('That picture could not be used. Try a PNG or JPG.'); e.target.value = ''; return; } set((mine, airline) => { mine.mark = null; airline.logo = logo; }, 'Your logo has been saved.'); };
    if (held) root.querySelector(`[data-key="${held}"]`)?.focus({ preventScroll: true }); scrollTo(0, top);
  }
  root.onclick = (e) => {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) return; const mark = save.brand.mark ?? { symbol: null, back: 'fin', colour: 'second', backColour: 'main' };
    if (d.set) set((mine, airline) => { const { main, second, third } = rules.sets[d.set]; airline.colour = main; Object.assign(mine, { second, third }); });
    else if (d.lettering) set((mine) => { mine.lettering = d.lettering; });
    else if (d.mark) set((mine) => { mine.mark = { ...mark, [d.mark]: d.to }; });
    else if (d.back) set((mine) => { mine.mark = { ...mark, back: d.back }; });
    else if (d.use) set((mine, airline) => useKit(mine, airline, Number(d.use)), 'Your airline wears this kit now.');
    else if (d.askKit) { dropping = Number(d.askKit); draw(); root.querySelector('[data-keep-kit]').focus(); }
    else if ('keepKit' in d) { dropping = null; draw(); }
    else if (d.dropKit) { dropping = null; set((mine) => { mine.kits = mine.kits.filter((k) => k.id !== Number(d.dropKit)); }); }
    else if ('noLogo' in d) set((mine, airline) => { mine.mark = null; delete airline.logo; }, 'Your logo has been removed.');
  };
  draw();
}

function liveries(root, ctx, asked) {
  const { world, save, fmt, notice } = ctx, rules = world.liveries, look = () => { const now = lookOf(save); return { ...now, pictures: { ...now.pictures, ...state.pictures }, art: { ...now.art, ...state.art } }; };
  if (desk.founded !== save.foundedAt) desk = { founded: save.foundedAt, open: new Map() };
  const unused = (name) => { const taken = new Set(save.brand.liveries.map((l) => l.name.toLowerCase())); let n = 1, x = name; while (taken.has(x.toLowerCase())) x = `${name} ${++n}`; return x; };
  const from = (start) => ({ name: unused(start.name), paint: copy(start.paint), pieces: copy(start.pieces) });
  const mineOf = (key) => save.brand.liveries.find((l) => String(l.id) === key), key = asked && (asked === 'new' || mineOf(asked)) ? asked : save.brand.fleet ? String(save.brand.fleet) : 'new';
  function open(k) { if (!desk.open.has(k)) { const old = mineOf(k), design = old ? copy(old) : from(rules.starts[0]); desk.open.set(k, { design, saved: old ? only(design) : '', was: [], pick: 'fin', panel: old ? null : 'starts', type: null, pictures: {}, art: {} }); } return desk.open.get(k); }
  let now = key, state = open(key);
  const names = new Map(world.aircraftTypes.types.map((t) => [t.id, t.name])), types = [...new Set([...save.fleet.map((a) => typeOf(world, a)), ...rules.shown])].filter((t) => planeOf(world, t)).slice(0, rules.shown.length); state.type ??= types[0];
  const $ = (s) => root.querySelector(s), piece = () => state.design.pieces[state.pick], shapeOf = (p) => shapesOf(rules).find((s) => s.id === p.shape), called = (p) => ({ name: 'Airline Name', logo: 'Logo', picture: 'Picture' })[p.kind] ?? shapeOf(p).name;
  const paints = (p) => p.kind === 'name' || p.kind === 'pattern' || (p.kind === 'logo' && Boolean(save.brand.mark)), changed = () => only(state.design) !== state.saved, inList = types.includes(state.type) ? types : [...types.slice(0, -1), state.type];
  let shown = inList, moving = false, answer = '';

  root.innerHTML = `<div class="br-top"><p class="field"><label for="livery">Livery Name</label><input id="livery" maxlength="${rules.most.name}"></p><span data-state></span><div class="actions"><button type="button" class="button" data-undo>${icon('undo-2')}Undo</button><button type="button" class="button" data-starts>${icon('rotate-ccw')}Start Again</button><button type="button" class="button is-main" data-save>Save Livery</button></div></div><p class="problem" role="alert"></p>
  <div class="br-desk"><section class="card side-card br-parts" aria-label="Parts of the aircraft"></section><section class="br-stage"><div data-main></div><div class="br-types"></div></section><section class="card side-card br-panel"></section></div>
  <section class="card side-card br-own"></section>
  <section class="card"><header class="card-head"><div><h2>Your Liveries</h2></div></header><div class="br-saved"></div></section>`;

  // Undo goes back one change at a time. A drag or a slide counts as one.
  const remember = () => { state.was.push(copy(state.design)); if (state.was.length > rules.most.undo) state.was.shift(); };
  const change = (fn, again = true) => { if (!moving) remember(); fn(state.design); paint(); if (again) { parts(); panel(); } };
  const slide = (fn) => { if (!moving) { remember(); moving = true; } fn(state.design); paint(); };

  function grip() {
    const svg = $('[data-main] svg'), g = piece() && svg.querySelector(`g[data-pick="${state.pick}"]`), old = svg.querySelector('.br-grip'); old?.remove(); if (!g) return;
    const box = g.getBBox(), into = svg.getScreenCTM().inverse().multiply(g.getScreenCTM()), { width: w, height: h } = svg.viewBox.baseVal, dot = rules.gripPx * w / svg.getBoundingClientRect().width, keep = (v, most) => Math.min(most, Math.max(0, v));
    const at = [[box.x, box.y], [box.x + box.width, box.y], [box.x + box.width, box.y + box.height], [box.x, box.y + box.height]].map(([x, y]) => { const p = new DOMPoint(x, y).matrixTransform(into); return [keep(p.x, w), keep(p.y, h)]; });
    svg.insertAdjacentHTML('beforeend', `<g class="br-grip"><polygon points="${at.join(' ')}"/>${at.map(([x, y]) => `<circle data-dot cx="${x}" cy="${y}" r="${dot}"/>`).join('')}</g>`);
  }
  function paint() {
    $('[data-main] .br-grip')?.remove(); repaint($('[data-main]'), drawPlane(world, state.type, state.design, look(), { id: 'plMain', label: `${state.design.name} on ${names.get(state.type)}`, registration: save.fleet.find((a) => typeOf(world, a) === state.type)?.registration ?? '' })); grip();
    const tried = [...root.querySelectorAll('.br-types button')].map((b) => b.dataset.type); $('.br-stage').style.cssText = panelOf(world, state.design, look(), [state.type, ...tried]);
    root.querySelectorAll('.br-types button').forEach((b, i) => repaint(b.firstElementChild, drawPlane(world, b.dataset.type, state.design, look(), { small: true, id: `plType${i}` })));
    $('[data-undo]').disabled = !state.was.length; $('[data-state]').innerHTML = changed() ? '<span class="pill is-warn"><span>Not Saved</span></span>' : '';
    const p = piece(); for (const input of root.querySelectorAll('[data-slide]')) if (p && document.activeElement !== input) input.value = p[input.dataset.slide];
  }
  const own = () => state.design.painted?.[planeOf(world, state.type).id], nextId = (letter, list) => `${letter}${Math.max(0, ...Object.keys(list).map((x) => Number(x.slice(1)))) + 1}`;
  async function download() {
    const name = names.get(state.type), blob = await makeTemplate(world, state.type, [name, 'Paint on a new layer, over the white shape. The grey parts stay as they are.', 'Keep this size and save as a PNG. Anything outside the aircraft is left out.']), link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${name}.png` }); link.click(); URL.revokeObjectURL(link.href);
  }
  const chip = (colour) => `<i style="--c:${esc(paintOf(look(), colour))}"></i>`;
  function parts() {
    const { paint: coats, pieces } = state.design, full = pieces.length >= rules.most.pieces ? 'disabled' : '', plane = planeOf(world, state.type), row = (pick, name, mark, bin = '') => `<li><button type="button" data-choose="${pick}" aria-pressed="${!state.panel && String(state.pick) === String(pick)}">${mark}<span>${name}</span></button>${bin}</li>`;
    $('.br-parts').innerHTML = `<h2>Paint</h2><ul>${rules.parts.filter((x) => has(plane, x.id)).map((x) => row(x.id, x.name, chip(coats[x.id]))).join('')}</ul><h2>On the Plane</h2>${pieces.length ? `<ul>${pieces.map((p, i) => row(i, called(p), paints(p) ? chip(p.colour) : '<i class="is-picture"></i>', `<button type="button" class="br-bin" data-bin="${i}" aria-label="Remove ${called(p)}">${icon('trash')}</button>`)).reverse().join('')}</ul>` : '<p class="hint">Nothing yet. Add your name, your logo or a pattern.</p>'}
      <div class="br-add"><h3>Add</h3><div class="actions"><button type="button" class="button" data-add="name" ${full}>Name</button><button type="button" class="button" data-add="logo" ${full} ${save.airline.logo ? '' : 'disabled title="Make a logo on the Brand tab first"'}>Logo</button><button type="button" class="button" data-shapes aria-expanded="${state.panel === 'shapes'}" ${full}>Pattern</button><label class="button ${full && 'is-off'}">Picture<input type="file" accept="image/*" class="only-read" data-picture ${full}></label></div></div>`;
    $('.br-own').innerHTML = `<div><h2>Paint It Yourself</h2><p class="lead">${own() ? `Your ${esc(names.get(state.type))} wears your own painting. Your other types keep this design.` : `Download the ${esc(names.get(state.type))}, paint it in Photoshop or any paint app, and bring it back. Your other types keep this design.`}</p><p class="problem" data-paint-problem role="alert"></p></div><div class="actions"><button type="button" class="button" data-template>${icon('download')}Download Template</button><label class="button">${icon('upload')}Upload Painting<input type="file" accept="image/*" class="only-read" data-painted></label>${own() ? '<button type="button" class="button" data-unpaint>Remove My Painting</button>' : ''}</div>`;
    $('[data-painted]').onchange = async (e) => {
      const { type } = state, done = await readPainted(world, type, e.target.files[0]); e.target.value = ''; if (done.problem) { $('[data-paint-problem]').textContent = paintFailed[done.problem] ?? `That picture is the wrong shape. Keep the template's size, ${templateSize(world, type).join(' by ')}.`; return; }
      const id = nextId('a', { ...save.brand.art, ...state.art }); state.art[id] = done.data; change((d) => { d.painted = { ...d.painted, [planeOf(world, type).id]: { picture: id, dark: done.dark, tones: done.tones } }; });
    };
    $('[data-picture]').onchange = async (e) => {
      const { most } = rules, data = await smallPicture(e.target.files[0], { px: most.picturePx, most: most.pictureLetters, quality: world.airlineRules.logoQuality }); if (!data) { notice('That picture could not be used. Try a smaller PNG or JPG.'); e.target.value = ''; return; }
      const id = nextId('p', { ...save.brand.pictures, ...state.pictures }); state.pictures[id] = data; add({ kind: 'picture', picture: id, on: 'body', x: 100 / 2, y: 100 / 2, size: 60, turn: 0, colour: 'main' });
    };
  }
  const add = (p) => { state.panel = null; state.pick = state.design.pieces.length; change((d) => d.pieces.push(p)); };
  const slider = (id, name, value, [least, most]) => `<label class="br-range"><span>${name}</span><input type="range" data-slide="${id}" min="${least}" max="${most}" value="${value}"></label>`;
  function panel() {
    const box = $('.br-panel'), p = piece();
    if (state.panel === 'starts') { box.innerHTML = `<h2>Start From</h2><div class="br-starts">${rules.starts.map((s, i) => `<button type="button" data-start="${s.id}"><span class="plane-box" style="${panelOf(world, s, look(), [state.type])}">${drawPlane(world, state.type, s, look(), { small: true, id: `plStart${i}` })}</span>${s.name}</button>`).join('')}</div>${state.saved || state.was.length ? '<p class="actions"><button type="button" class="button" data-close>Keep What I Have</button></p>' : ''}`; return; }
    if (state.panel === 'shapes') { const shape = (s) => `<button type="button" data-shape="${s.id}"><svg viewBox="${shapeView(rules, s)}" preserveAspectRatio="xMidYMid slice"><path d="${s.path}"/></svg><span>${s.name}</span></button>`; box.innerHTML = `<h2>Add a Pattern</h2><div class="br-shapes">${rules.patterns.map(shape).join('')}</div><h3>Symbols</h3><div class="br-shapes">${rules.symbols.map(shape).join('')}</div><p class="actions"><button type="button" class="button" data-close>Cancel</button></p>`; return; }
    const part = rules.parts.find((x) => x.id === state.pick), colour = p ? p.colour : state.design.paint[state.pick], coloured = !p || paints(p), dot = (to, hex, name) => `<button type="button" data-to="${to}" aria-pressed="${colour === to}" aria-label="${name}" title="${name}" style="--c:${esc(hex)}"></button>`, { limits } = rules;
    box.innerHTML = `<h2>${p ? called(p) : part.name}</h2>${coloured ? `<div><h3>Your Colours</h3><div class="br-dots is-few">${rules.colours.map((c) => dot(c.id, coloursOf(save)[c.id], c.name)).join('')}</div></div><div><h3>Other Colours</h3><div class="br-dots">${rules.swatches.map((hex) => dot(hex, hex, hex)).join('')}</div></div><label class="br-any"><input type="color" value="${esc(paintOf(look(), colour))}" data-any>Any Colour</label>` : ''}
      ${p ? `<div><h3>Goes On</h3>${segment('on', rules.places, p.on, 'Goes on')}</div>${slider('size', 'Size', p.size, limits.size)}${slider('x', 'Front to Back', p.x, limits.x)}${slider('y', 'Up and Down', p.y, limits.y)}${slider('turn', 'Turn', p.turn, limits.turn)}<p class="actions"><button type="button" class="button" data-layer="1" ${state.pick < state.design.pieces.length - 1 ? '' : 'disabled'}>Bring Forward</button><button type="button" class="button" data-layer="-1" ${state.pick ? '' : 'disabled'}>Send Back</button></p>` : ''}`;
  }
  function drawTypes() {
    $('.br-types').innerHTML = `${shown.map((t) => `<button type="button" data-type="${t}" aria-pressed="${t === state.type}"><span></span>${esc(names.get(t))}</button>`).join('')}<label><span class="only-read">Try it on another aircraft</span><select data-other><option value="">Another Aircraft</option>${[...world.planes.types].filter((t) => names.has(t.id) && !shown.includes(t.id)).sort((a, b) => names.get(a.id).localeCompare(names.get(b.id))).map((t) => `<option value="${t.id}">${esc(names.get(t.id))}</option>`).join('')}</select></label>`;
    $('[data-other]').onchange = (e) => { const { value } = e.target; if (value) { shown = [...shown.slice(0, -1), value]; look2(value); } };
  }
  const look2 = (type) => { state.type = type; if (piece() === undefined && !has(planeOf(world, type), state.pick)) state.pick = 'body'; $('[data-main]').innerHTML = ''; drawTypes(); paint(); parts(); panel(); };
  function drawSaved() {
    const { liveries: all, fleet, own } = save.brand;
    $('.br-saved').innerHTML = `${all.map((l) => {
      const who = wearing(save, l.id), others = save.fleet.length - who.length, alone = save.fleet.filter((a) => own[a.id] === l.id), free = save.fleet.filter((a) => liveryOf(save, a.id)?.id !== l.id), says = l.id === fleet ? (others ? `Whole Fleet, Except ${fmt.whole(others)}` : 'Whole Fleet') : who.length ? who.map((a) => esc(a.registration)).join(', ') : 'Not Used';
      return `<article class="${String(l.id) === now ? 'is-open' : ''}"><button type="button" class="plane-box" style="${panelOf(world, l, lookOf(save), [state.type])}" data-edit="${l.id}" aria-label="Edit ${esc(l.name)}">${drawPlane(world, state.type, l, lookOf(save), { small: true })}</button><div><h3>${esc(l.name)}</h3><p class="dim">${says}</p>${answer === l.id ? `<p>Delete ${esc(l.name)} for good?${who.length && all.length > 1 ? ' Aircraft wearing it change to your fleet livery.' : ''}</p><p class="actions"><button type="button" class="button is-bad" data-delete="${l.id}">Delete</button><button type="button" class="button" data-keep>Keep</button></p>`
        : `<p class="actions">${l.id === fleet ? '' : `<button type="button" class="button" data-fleet="${l.id}">Use for Whole Fleet</button>`}<button type="button" class="button" data-copy="${l.id}">Copy</button><button type="button" class="button" data-ask="${l.id}">Delete</button></p>${free.length && l.id !== fleet ? `<label class="only-read" for="wear-${l.id}">Put ${esc(l.name)} on one aircraft</label><select id="wear-${l.id}" data-wear="${l.id}"><option value="">Put on One Aircraft</option>${free.map((a) => `<option value="${a.id}">${esc(a.registration)}, ${esc(names.get(typeOf(world, a)))}</option>`).join('')}</select>` : ''}${alone.length ? `<p class="actions">${alone.map((a) => `<button type="button" class="button" data-back="${a.id}">Put ${esc(a.registration)} Back</button>`).join('')}</p>` : ''}`}</div></article>`;
    }).join('')}${all.length ? '' : '<p class="empty"><b>No Liveries Saved Yet</b>Save your first one and your whole fleet wears it, new aircraft included.</p>'}${all.length && all.length < rules.most.liveries ? `<button type="button" class="br-new" data-new>${icon('add')}New Livery</button>` : ''}`;
    root.querySelectorAll('[data-wear]').forEach((x) => { x.onchange = () => wears(Number(x.dataset.wear), Number(x.value)); });
  }
  const wears = (livery, aircraft) => { const { problem } = ctx.act('brand', (mine) => wear(mine, livery, aircraft)); if (!problem) { drawSaved(); notice(aircraft === null ? 'Your whole fleet wears it now.' : 'That aircraft has been repainted.'); } };
  const go = (k) => { now = k; state = open(k); state.type ??= shown[0]; history.replaceState(null, '', `#brand/liveries/${k}`); $('.problem').textContent = ''; $('#livery').value = state.design.name; $('[data-main]').innerHTML = ''; drawTypes(); paint(); parts(); panel(); drawSaved(); };
  const pick = (to) => { state.panel = null; state.pick = to in state.design.paint ? to : Number(to); grip(); parts(); panel(); };

  $('#livery').onfocus = () => { remember(); }; $('#livery').oninput = (e) => { state.design.name = e.target.value; $('[data-state]').innerHTML = '<span class="pill is-warn"><span>Not Saved</span></span>'; }; $('#livery').onblur = () => { if (state.was.at(-1)?.name === state.design.name) state.was.pop(); paint(); };
  root.oninput = (e) => { const { slide: what } = e.target.dataset; if (what) slide((d) => { d.pieces[state.pick][what] = Number(e.target.value); }); else if ('any' in e.target.dataset) slide((d) => { if (piece()) d.pieces[state.pick].colour = e.target.value; else d.paint[state.pick] = e.target.value; }); };
  root.onchange = (e) => { if (!moving) return; moving = false; parts(); if ('any' in e.target.dataset) panel(); };
  root.onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.choose) pick(d.choose);
    else if (d.to) change((x) => { if (piece()) x.pieces[state.pick].colour = d.to; else x.paint[state.pick] = d.to; });
    else if (d.on) change((x) => { const p = x.pieces[state.pick]; if ((p.on === 'tail') !== (d.on === 'tail')) Object.assign(p, { x: 100 / 2, y: 100 / 2 }); p.on = d.on; });
    else if (d.bin) { const i = Number(d.bin); state.pick = 'body'; change((x) => x.pieces.splice(i, 1)); }
    else if (d.layer) { const i = state.pick, to = i + Number(d.layer); state.pick = to; change((x) => { [x.pieces[i], x.pieces[to]] = [x.pieces[to], x.pieces[i]]; }); }
    else if (d.add) add({ ...copy(rules.starts[0].pieces.find((p) => p.kind === d.add)) });
    else if (d.shape) { const { id: shape, on = 'body', x = 100 / 2, y = 100 / 2, size = 60 } = shapesOf(rules).find((s) => s.id === d.shape); add({ kind: 'pattern', shape, on, x, y, size, turn: 0, colour: 'second' }); }
    else if ('shapes' in d) { state.panel = state.panel === 'shapes' ? null : 'shapes'; parts(); panel(); }
    else if ('starts' in d) { state.panel = 'starts'; parts(); panel(); $('.br-panel').scrollIntoView({ block: 'nearest' }); }
    else if ('close' in d) { state.panel = null; parts(); panel(); }
    else if (d.start) { const start = rules.starts.find((s) => s.id === d.start); state.pick = 'fin'; state.panel = null; change((x) => { const { name, ...rest } = from(start); Object.assign(x, rest, state.saved ? {} : { name }); }); $('#livery').value = state.design.name; }
    else if ('template' in d) download();
    else if ('unpaint' in d) change((x) => { delete x.painted[planeOf(world, state.type).id]; });
    else if ('undo' in d) { state.design = state.was.pop(); if (!(state.pick in state.design.paint) && !piece()) state.pick = 'body'; $('#livery').value = state.design.name; paint(); parts(); panel(); }
    else if ('save' in d) {
      const { problem } = ctx.act('brand', (mine) => saveLivery(world, mine, { ...state.design, id: mineOf(now)?.id }, { pictures: state.pictures, art: state.art })); $('.problem').textContent = problem ? failed[problem.kind] ?? failed.design : ''; if (problem) return;
      const kept = save.brand.liveries.find((l) => l.name === state.design.name.trim()); state.design = copy(kept); state.saved = only(kept); if (now === 'new') { desk.open.delete('new'); desk.open.set(String(kept.id), state); } state.panel = null; go(String(kept.id)); notice(save.brand.fleet === kept.id ? `${kept.name} is saved. Your whole fleet wears it.` : `${kept.name} is saved.`);
    } else if (d.type) look2(d.type);
    else if (d.edit) { go(d.edit); scrollTo({ top: 0 }); }
    else if ('new' in d) { go('new'); scrollTo({ top: 0 }); }
    else if (d.copy) { const old = mineOf(d.copy); desk.open.delete('new'); go('new'); state.panel = null; state.design = { ...copy(old), name: unused(old.name) }; delete state.design.id; $('#livery').value = state.design.name; paint(); parts(); panel(); scrollTo({ top: 0 }); }
    else if (d.fleet) wears(Number(d.fleet), null);
    else if (d.back) wears(save.brand.fleet, Number(d.back));
    else if (d.ask) { answer = Number(d.ask); drawSaved(); $('[data-keep]').focus(); }
    else if ('keep' in d) { answer = ''; drawSaved(); }
    else if (d.delete) { ctx.act('brand', (mine) => dropLivery(mine, Number(d.delete))); desk.open.delete(d.delete); answer = ''; if (now === d.delete) go(save.brand.fleet ? String(save.brand.fleet) : 'new'); else drawSaved(); }
  };
  // Moving and resizing on the plane itself. The sliders do the same for a keyboard.
  const stage = $('[data-main]'); let hold = null, mine = false;
  // A finger can't land exactly on a corner, so one close by counts, unless it is on the piece itself.
  const corner = (e, on) => e.target.closest('[data-dot]') ?? (e.pointerType !== 'touch' || on === String(state.pick) ? null : [...stage.querySelectorAll('[data-dot]')].map((dot) => { const b = dot.getBoundingClientRect(); return { dot, far: Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY) }; }).filter((x) => x.far <= rules.finger).sort((a, b) => a.far - b.far)[0]?.dot);
  stage.onpointerdown = (e) => {
    const on = e.target.closest('[data-pick]')?.dataset.pick, dot = corner(e, on); mine = Boolean(piece()) && (Boolean(dot) || on === String(state.pick)); if (!dot && on === undefined) return; if (!dot && String(state.pick) !== on) pick(on); else if (!dot && state.panel) pick(on); const p = piece(); if (!p) return;
    const into = stage.firstElementChild.getScreenCTM().inverse(), at = (x) => new DOMPoint(x.clientX, x.clientY).matrixTransform(into), place = placeOf(planeOf(world, state.type), p), start = at(e); e.preventDefault(); stage.setPointerCapture(e.pointerId);
    hold = { at, start, was: { ...p }, place, dot: Boolean(dot), far: Math.hypot(start.x - place.x, start.y - place.y) || 1 };
  };
  // Without this a phone takes the finger for a scroll and stops the move. A piece that isn't picked still lets the page scroll.
  const still = (e) => { if (mine && e.cancelable) e.preventDefault(); }; stage.addEventListener('touchstart', still, { passive: false });
  const round = (v) => Math.round(v * 2) / 2, inside = (v, [least, most]) => Math.min(most, Math.max(least, round(v)));
  stage.onpointermove = (e) => {
    if (!hold) return; const q = hold.at(e), { was, place, start } = hold, { limits } = rules, step = was.on === 'tail' ? place.unit : 1000 / 100; if (!moving && Math.hypot(q.x - start.x, q.y - start.y) < 2) return;
    slide((d) => { const p = d.pieces[state.pick]; if (hold.dot) p.size = inside(was.size * Math.hypot(q.x - place.x, q.y - place.y) / hold.far, limits.size); else Object.assign(p, { x: inside(was.x + (q.x - start.x) / step, limits.x), y: inside(was.y + (q.y - start.y) / place.unit, limits.y) }); });
  };
  stage.onpointerup = () => { hold = null; moving = false; }; stage.onpointercancel = () => { if (hold && moving) { state.design = state.was.pop(); paint(); } hold = null; moving = false; };
  $('#livery').value = state.design.name; drawTypes(); paint(); parts(); panel(); drawSaved(); document.fonts.ready.then(() => { if (root.isConnected) paint(); });
  const wide = new ResizeObserver(() => { if (root.isConnected) grip(); }); wide.observe(stage); return () => wide.disconnect();
}
