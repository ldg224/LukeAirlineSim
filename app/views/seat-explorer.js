// Seat Explorer: every seat you can fit, with its picture, its sizes, its price, what makes its comfort, and up to four side by side.
import { esc, icon, pageHead } from '../dom.js';
import { drawSeat, seatPicture } from '../seat.js';
import { find } from '../../sim/cabin.js';
import { seatParts, seatsShown, acrossFor, winners } from '../../sim/seats.js';

export const styles = ['seat-explorer.tokens', 'seat-explorer'];
// What the player last asked to see, kept while they look at other pages.
const asked = { class: '', sort: 'simple', words: '', aircraft: '' }, picked = new Set();

export function show(root, ctx, id) {
  const { world, fmt, isPhone } = ctx, cat = world.cabin, drawing = world.settings.drawing, seats = cat.seats.filter((s) => !s.plain), rules = cat.seatComfort;
  const cm = (m) => `${fmt.whole(m * cat.cmPerM)} cm`, kindOf = (s) => rules.kinds[s.kind], guessed = (s, key) => s.estimate.includes(key), about = (s, key, words) => (guessed(s, key) ? `<span class="dim">About ${words}</span>` : words), plane = () => world.aircraft.find((a) => a.id === asked.aircraft), across = (s, a) => acrossFor(s, a, cat), fitsOn = (s) => world.aircraft.filter((a) => across(s, a)).map((a) => `${esc(a.short)} <b>${esc(across(s, a).id)}</b>`).join('<br>') || 'Needs a Wider Aircraft', sure = (s, key, value) => (guessed(s, key) ? NaN : value);
  let open = seats.find((s) => s.id === id) ?? null;
  const sorts = [['simple', 'Lowest Price'], ['comfort', 'Most Comfortable'], ['width', 'Widest'], ['spacing', 'Most Room Between Rows']], options = (list, chosen) => list.map(([key, name]) => `<option value="${esc(key)}" ${key === chosen ? 'selected' : ''}>${esc(name)}</option>`).join('');
  const comfort = (s) => `<span class="sx-comfort"><span class="meter"><i style="--v:${s.comfort / cat.comfort.max}"></i></span><b>${fmt.one(s.comfort)}</b></span>`;
  const lying = (s) => (s.bedLengthM ? about(s, 'bed', `${cm(s.bedLengthM)} Bed`) : s.reclineM ? cm(s.reclineM) : '<span class="dim">Not Known</span>');
  const tick = (s) => `<label class="tick sx-tick"><input type="checkbox" data-pick="${esc(s.id)}" ${picked.has(s.id) ? 'checked' : ''} ${!picked.has(s.id) && picked.size >= rules.compareMost ? 'disabled' : ''}><span class="only-read">Compare ${esc(s.name)}</span></label>`;

  root.innerHTML = `<div class="page sx"><p class="crumb sx-back"><a href="#seat-explorer">Seat Explorer</a>${icon('chevron-right')}<span data-crumb></span></p>${pageHead('Seat Explorer', `${fmt.whole(seats.length)} real seats. The pictures are generated to show what each kind looks like, not photos of it. Prices, comfort scores and any size marked About are estimates.`)}
    <section class="card sx-ask"><div class="segment" role="group" aria-label="Class">${[['', 'All'], ...cat.classes.map((c) => [c.id, c.name])].map(([key, name]) => `<button type="button" data-class="${esc(key)}">${esc(name)}</button>`).join('')}</div>
      <div class="search sx-find"><label class="only-read" for="sx-words">Search seats</label>${icon('search')}<input id="sx-words" type="search" placeholder="Seat, Maker or Airline" autocomplete="off" value="${esc(asked.words)}"></div>
      <p class="field is-inline"><label for="sx-aircraft">Fits</label><select id="sx-aircraft">${options([['', 'Any Aircraft'], ...world.aircraft.map((a) => [a.id, a.short])], asked.aircraft)}</select></p>
      <p class="field is-inline"><label for="sx-sort">Sort By</label><select id="sx-sort">${options(sorts, asked.sort)}</select></p></section>
    <div class="sx-body"><section class="card sx-list" data-list></section><aside class="sx-side" data-side></aside></div><div data-tray></div><dialog class="sx-compare" aria-labelledby="sx-compare-title"></dialog></div>`;
  const $ = (s) => root.querySelector(s), box = $('dialog');

  const listed = () => seatsShown(seats, { classes: asked.class ? seats.filter((s) => s.classes.includes(asked.class)).map((s) => s.id) : null, words: asked.words, fits: plane() ? (s) => across(s, plane()) : null, sort: asked.sort });
  const link = (s, inside) => `<a href="#seat-explorer/${esc(s.id)}" data-open="${esc(s.id)}" ${s === open ? 'aria-current="true"' : ''}>${inside}</a>`;
  const rowOf = (s) => `<tr class="${s === open ? 'is-open' : ''}" data-row="${esc(s.id)}"><td>${tick(s)}</td><td class="sx-drawn">${seatPicture(s)}</td><th scope="row">${link(s, `<b>${esc(s.name)}</b><small>${esc(s.maker)}, ${esc(kindOf(s).name)}</small>`)}</th><td>${about(s, 'width', cm(s.cushionWidthM))}</td><td class="sx-row">${about(s, 'pitch', cm(s.standardPitchM))}</td><td class="sx-lying">${lying(s)}</td>${plane() ? `<td>${esc(across(s, plane()).id)}</td>` : ''}<td>${comfort(s)}</td><td>${fmt.money(s.price)}</td></tr>`;
  const cardOf = (s) => `<li>${tick(s)}${link(s, `<span class="sx-drawn">${seatPicture(s)}</span><span class="sx-words"><b>${esc(s.name)}</b><small>${esc(s.maker)}, ${esc(kindOf(s).name)}</small><small>${about(s, 'width', `${cm(s.cushionWidthM)} wide`)}</small></span><span class="sx-right"><b>${fmt.money(s.price)}</b>${comfort(s)}</span>`)}</li>`;
  function drawList() {
    const list = listed(), columns = [['', '<span class="only-read">Compare</span>'], ['', ''], ['', 'Seat'], ['', 'Width'], ['sx-row', 'Row Spacing'], ['sx-lying', 'Recline or Bed'], ...(plane() ? [['', 'Seats Across']] : []), ['', 'Comfort'], ['', 'Price Each']];
    root.querySelectorAll('[data-class]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.class === asked.class)));
    $('[data-list]').innerHTML = !list.length ? `<p class="empty sx-none"><b>No Seat Matches</b>${asked.words ? `Nothing here is called "${esc(asked.words)}". ` : ''}Try another class, aircraft or word.</p>`
      : isPhone() ? `<ul class="sx-cards">${list.map(cardOf).join('')}</ul>` : `<table><thead><tr>${columns.map(([kind, name]) => `<th scope="col" class="${kind}">${name}</th>`).join('')}</tr></thead><tbody>${list.map(rowOf).join('')}</tbody></table>`;
  }
  const fact = (name, value) => (value ? `<tr><th scope="row">${name}</th><td>${value}</td></tr>` : '');
  function drawSide() {
    const s = open ?? (isPhone() ? null : listed()[0] ?? null); if (!s) { $('[data-side]').innerHTML = ''; return; }
    const parts = seatParts(s, rules).filter((p) => p.id === 'kind' || Math.abs(p.value) >= cat.comfort.smallest), top = Math.max(...parts.filter((p) => p.id !== 'kind').map((p) => Math.abs(p.value)), 1);
    const spacing = s.minPitchM === s.maxPitchM ? cm(s.minPitchM) : `${fmt.whole(s.minPitchM * cat.cmPerM)} to ${cm(s.maxPitchM)}`;
    $('[data-side]').innerHTML = `<section class="card sx-one">${seatPicture(s, `${s.name} from the front`)}<header><h2>${esc(s.name)}</h2><p class="dim">${esc(s.maker)}, ${esc(kindOf(s).name)}</p></header>${s.note ? `<p>${esc(s.note)}</p>` : ''}
      <figure class="sx-big">${drawSeat(s, cat, drawing, { sizes: { width: cm(s.cushionWidthM), spacing: cm(s.standardPitchM) }, label: `${s.name} from above` })}</figure>
      <table class="facts"><tbody>${fact('Seat Width', about(s, 'width', cm(s.cushionWidthM)))}${fact('Price Each', `${fmt.money(s.price)}`)}${fact('Row Spacing', about(s, 'pitch', spacing))}${fact(s.bedLengthM ? 'Bed Length' : 'Recline', s.bedLengthM ? about(s, 'bed', cm(s.bedLengthM)) : s.reclineM ? cm(s.reclineM) : '')}${fact('Weight Each', s.weightKg ? `${fmt.one(s.weightKg)} kg` : '')}${fact('Has', esc(Object.entries(rules.extras).filter(([key]) => s[key]).map(([, x]) => x.name).join(', ')))}${fact('Flown By', s.usedBy.map((x) => `<span class="sx-air">${esc(x)}</span>`).join(''))}${fact('Seats Across', fitsOn(s))}</tbody></table>
      <h3>Comfort ${fmt.one(s.comfort)} of ${fmt.whole(cat.comfort.max)}</h3><ul class="parts">${parts.map((p) => (p.id === 'kind' ? `<li><span>${esc(p.name)}</span><span></span><b>${fmt.one(p.value)}</b></li>` : `<li><span>${esc(p.name)}</span><span class="meter ${p.value < 0 ? 'is-bad' : 'is-good'}"><i style="--v:${Math.abs(p.value) / top}"></i></span><b class="${p.value < 0 ? 'bad' : 'good'}">${fmt.signed(p.value)}</b></li>`)).join('')}</ul>
      <p class="hint">Sizes from ${s.sources.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join(', ')}.</p></section>`;
  }
  const chosen = () => [...picked].map((key) => find(seats, key));
  function drawTray() {
    $('[data-tray]').innerHTML = picked.size ? `<div class="sx-tray"><ul>${chosen().map((s) => `<li>${esc(s.name)}<button type="button" data-drop="${esc(s.id)}" aria-label="Take ${esc(s.name)} out">${icon('x')}</button></li>`).join('')}</ul><button type="button" class="button is-main" data-compare ${picked.size < 2 ? 'disabled' : ''}>${picked.size < 2 ? 'Pick Another to Compare' : `Compare ${fmt.whole(picked.size)} Seats`}</button></div>` : '';
  }
  const lines = [{ id: 'price', name: 'Price Each', low: true, value: (s) => s.price, say: (s) => fmt.money(s.price) }, { id: 'comfort', name: 'Comfort', value: (s) => s.comfort, say: (s) => `${fmt.one(s.comfort)} of ${fmt.whole(cat.comfort.max)}` }, { id: 'width', name: 'Seat Width', value: (s) => sure(s, 'width', s.cushionWidthM), say: (s) => about(s, 'width', cm(s.cushionWidthM)) },
    { id: 'spacing', name: 'Usual Row Spacing', value: (s) => sure(s, 'pitch', s.standardPitchM), say: (s) => about(s, 'pitch', cm(s.standardPitchM)) }, { id: 'tight', name: 'Tightest Spacing', low: true, value: (s) => sure(s, 'pitch', s.minPitchM), say: (s) => about(s, 'pitch', cm(s.minPitchM)) }, { id: 'floor', name: 'Floor It Takes', low: true, value: (s) => sure(s, 'pitch', sure(s, 'installed', s.installedWidthM * s.standardPitchM)), say: (s) => about(s, 'installed', `${fmt.one(s.installedWidthM * s.standardPitchM)} m²`) },
    { id: 'lying', name: 'Recline or Bed', value: (s) => (s.bedLengthM ? sure(s, 'bed', s.bedLengthM) : s.reclineM ?? NaN), say: lying }, { id: 'weight', name: 'Weight Each', low: true, value: (s) => s.weightKg ?? NaN, say: (s) => (s.weightKg ? `${fmt.one(s.weightKg)} kg` : '<span class="dim">Not Known</span>') }];
  function drawCompare() {
    const list = chosen(), best = winners(list, lines);
    box.innerHTML = `<header><h2 id="sx-compare-title">Compare Seats</h2><button type="button" class="shut" data-shut aria-label="Close">${icon('x')}</button></header><div class="sx-scroll"><table style="--n:${list.length}"><thead><tr><td></td>${list.map((s) => `<th scope="col">${seatPicture(s)}<b>${esc(s.name)}</b><small>${esc(s.maker)}, ${esc(kindOf(s).name)}</small></th>`).join('')}</tr></thead>
      <tbody>${lines.map((l) => `<tr><th scope="row">${l.name}</th>${list.map((s) => { const won = best.get(l.id).includes(s.id); return `<td class="${won ? 'is-best' : ''}">${l.say(s)}${won ? '<small>Best</small>' : ''}</td>`; }).join('')}</tr>`).join('')}<tr><th scope="row">Seats Across</th>${list.map((s) => `<td>${fitsOn(s)}</td>`).join('')}</tr></tbody></table></div>`;
    if (!box.open) box.showModal();
  }
  const draw = () => { root.querySelector('.sx').classList.toggle('is-one', Boolean(open) && isPhone()); $('[data-crumb]').textContent = open?.name ?? ''; drawList(); drawSide(); drawTray(); };
  ctx.relayout = draw;

  const onClick = (e) => {
    if (e.target === box) { box.close(); return; }
    const a = e.target.closest('[data-open]'), b = e.target.closest('button'), row = !e.target.closest('label, input, a, button') && e.target.closest('[data-row]');
    if (a || row) { if (isPhone() || e.ctrlKey || e.metaKey) return; e.preventDefault(); open = find(seats, a ? a.dataset.open : row.dataset.row); history.replaceState(null, '', `#seat-explorer/${open.id}`); drawList(); drawSide(); root.querySelector('[aria-current="true"]')?.focus({ preventScroll: true }); return; }
    if (!b) return;
    if ('class' in b.dataset) { asked.class = b.dataset.class; open = null; draw(); }
    else if (b.dataset.drop) { picked.delete(b.dataset.drop); drawList(); drawTray(); }
    else if ('compare' in b.dataset) drawCompare();
    else if ('shut' in b.dataset) box.close();
  };
  const onChange = (e) => {
    const t = e.target;
    if (t.dataset.pick) { if (t.checked) picked.add(t.dataset.pick); else picked.delete(t.dataset.pick); const key = t.dataset.pick; drawList(); drawTray(); root.querySelector(`[data-pick="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); }
    else if (t.id === 'sx-aircraft') { asked.aircraft = t.value; draw(); } else if (t.id === 'sx-sort') { asked.sort = t.value; draw(); }
  };
  const onInput = (e) => { if (e.target.id === 'sx-words') { asked.words = e.target.value; drawList(); if (!open) drawSide(); } };
  root.addEventListener('click', onClick); root.addEventListener('change', onChange); root.addEventListener('input', onInput);
  draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); root.removeEventListener('input', onInput); };
}
