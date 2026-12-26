// Liveries: what the airline's aircraft wear, and its logo. The player downloads the white plane, paints it in any app and uploads it here, one kind of aircraft at a time. Everything is saved as it is done.
import { esc, icon, pageHead } from '../dom.js';
import { segment } from '../money.js';
import { tail } from '../tail.js';
import { smallPicture } from '../pictures.js';
import { drawnAs, drawPlane, lookOf, planeOf } from '../plane.js';
import { makeTemplate, readPainted, templateSize } from '../template.js';
import { addLivery, cleanPlane, colourFrom, dropLivery, freighterDrawing, liveryOf, nameLivery, paintPlane, plainLivery, wear, wearing } from '../../sim/systems/brand.js';

export const styles = ['plane.tokens', 'plane', 'brand.tokens', 'brand'], needs = ['planes'];
// Which livery and aircraft were on show, so leaving the page and coming back loses nothing.
let desk = {};
const failed = { name: 'Give the livery a name.', taken: 'Another livery has that name.', full: 'You have as many liveries as you can keep. Delete one first.', art: 'You have as many paintings as you can keep. Remove one first.', design: 'That painting could not be saved.' };
const unread = { read: 'That picture could not be opened. Save it as a PNG or JPG.', small: 'That picture is too small. Keep the size of the white plane.', big: 'That picture has too much detail to keep. Try one with plainer colours.', blank: 'Nothing is painted on that picture yet.' };

export function show(root, ctx, ...asked) {
  const { world, save, fmt, notice } = ctx, { liveries: rules, airlineRules } = world, mine = () => save.brand, wanted = Number(asked.find((x) => Number(x)));
  if (desk.founded !== save.foundedAt) desk = { founded: save.foundedAt };
  if (wanted) desk.livery = wanted;
  const names = new Map(); for (const t of world.aircraftTypes.types) for (const [id, name] of [[t.id, t.name], [freighterDrawing(t.id), `${t.name} Freighter`]]) { const at = world.planes.types.some((x) => x.id === id) && planeOf(world, id).id; if (at) names.set(at, [...(names.get(at) ?? []), name]); }
  const called = (drawing) => names.get(drawing).join(' and '), drawingOf = (a) => planeOf(world, drawnAs(world, a))?.id, own = Map.groupBy(save.fleet.filter(drawingOf), drawingOf), every = [...names.keys()].sort((a, b) => called(a).localeCompare(called(b))), sample = save.fleet[0]?.registration ?? '';
  desk.every ??= !own.size; let asking = null, busy = false;
  const list = () => (desk.every ? every : [...own.keys()]), livery = () => mine().liveries.find((l) => l.id === desk.livery) ?? mine().liveries.find((l) => l.id === mine().fleet) ?? null, worn = () => livery() ?? plainLivery(world), painting = () => worn().painted[desk.drawing];
  // The colour that stands for the airline follows what its fleet wears.
  const change = (fn) => ctx.act('brand', (part, all) => { const answer = fn(part) ?? {}; if (!answer.problem) all.airline = { ...all.airline, colour: colourFrom(world, all) }; return answer; });
  const plane = (drawing, more = {}) => drawPlane(world, drawing, worn(), lookOf(save), { registration: own.get(drawing)?.[0].registration ?? sample, ...more });
  const file = (attribute, label, main = false) => `<label class="button ${main ? 'is-main' : ''}">${icon('upload')}${label}<input type="file" accept="image/*" class="only-read" ${attribute}></label>`;
  const sure = (key, question, yes) => (asking === key ? `<span class="br-sure" role="alert"><b>${question}</b><button type="button" class="button is-bad" data-sure="${key}">${yes}</button><button type="button" class="button" data-keep>Keep</button></span>` : null);

  function stage() {
    const l = livery(), done = painting(), count = own.get(desk.drawing)?.length, { show = true, colour = null } = l?.registration ?? {}, states = [done ? 'Painted' : l?.pieces.length ? 'In the Design You Made Earlier' : 'Not Painted Yet', count ? `${fmt.whole(count)} in Your Fleet` : 'Not in Your Fleet'], one = list().length < 2 ? 'disabled' : '';
    return `<header><div><h2>${esc(called(desk.drawing))}</h2><p>${states.join(', ')}</p></div><button type="button" class="button" data-close aria-pressed="${Boolean(desk.close)}">${icon('search')}Closer Look</button></header>
      <div class="br-show"><button type="button" class="br-step" data-step="-1" aria-label="Previous Aircraft" ${one}>${icon('arrow-left')}</button><div class="br-view ${desk.close ? 'is-close' : ''}" data-view tabindex="-1">${plane(desk.drawing, { id: 'plMain', label: `${called(desk.drawing)}, ${states[0].toLowerCase()}` })}</div><button type="button" class="br-step" data-step="1" aria-label="Next Aircraft" ${one}>${icon('arrow-right')}</button></div>
      <p class="problem" data-problem role="alert"></p>
      ${done ? `<footer><div class="actions">${sure('clean', 'Remove this painting?', 'Remove') ?? `${file('data-painted', 'Upload New Painting')}<button type="button" class="button" data-template>${icon('download')}Download White Plane</button><button type="button" class="button" data-ask="clean">Remove Painting</button>`}</div><label class="tick"><input type="checkbox" data-shade ${done.whole ? '' : 'checked'}>Add Windows and Shading</label></footer>`
        : `<ol class="br-steps"><li><b>Download</b><p>The white ${esc(called(desk.drawing))}, ${templateSize(world, desk.drawing).join(' by ')}.</p><button type="button" class="button is-main" data-template>${icon('download')}Download White Plane</button></li><li><b>Paint</b><p>Use any paint app and keep the picture's size. Windows, doors and shading go back on top, and anything outside the plane is left out.</p></li><li><b>Upload</b><p>${l ? `Every ${esc(called(desk.drawing))} in ${esc(l.name)} wears it.` : 'It starts your first livery, and your whole fleet wears it.'}</p>${file('data-painted', 'Upload Painting')}</li></ol>`}
      ${l && sample ? `<footer class="br-reg"><label class="tick"><input type="checkbox" data-reg ${show ? 'checked' : ''}>Show Registration</label>${show ? `<label class="br-colour"><input type="color" data-reg-colour value="${esc(colour ?? rules.registration.colour)}">Registration Colour</label>${colour ? '<button type="button" class="text-button" data-reg-auto>Choose for Me</button>' : '<span class="dim">Chosen to Stand Out</span>'}` : ''}</footer>` : ''}`;
  }
  const tiles = () => `<header class="card-head"><h2>Aircraft</h2>${own.size ? segment('every', [['', 'Your Fleet'], ['1', 'Every Type']], desk.every ? '1' : '', 'Which aircraft') : ''}</header><div class="br-tiles">${list().map((d) => { const done = worn().painted[d]; return `<button type="button" data-drawing="${d}" aria-pressed="${d === desk.drawing}"><span class="plane-box">${plane(d, { small: true })}</span><b>${esc(called(d))}</b><small class="${done ? 'good' : ''}">${done ? 'Painted' : worn().pieces.length ? 'Earlier Design' : 'Not Painted'}</small></button>`; }).join('')}</div>`;
  function about() {
    const l = livery(); if (!l) return ''; const { fleet, own: special } = mine(), all = l.id === fleet, on = wearing(save, l.id), others = save.fleet.length - on.length;
    return `<section class="card side-card br-about"><h2>This Livery</h2><form class="field" data-name novalidate><label for="livery">Name</label><input id="livery" maxlength="${rules.most.name}" value="${esc(l.name)}" autocomplete="off"><p class="problem" role="alert"></p></form>
      <div><h3>Who Wears It</h3><p class="dim">${all ? `Your whole fleet${others ? `, except ${fmt.count(others, 'aircraft', 'aircraft')}` : ''}. New aircraft arrive in it.` : on.length ? `${fmt.whole(on.length)} aircraft. Press one to put it on or take it off.` : 'No aircraft yet. Press one to put it on.'}</p>${all ? '' : `<div class="br-who">${save.fleet.map((a) => `<button type="button" data-wear="${a.id}" aria-pressed="${special[a.id] === l.id}">${esc(a.registration)}</button>`).join('')}</div>`}</div>
      <div class="actions">${sure('drop', `Delete ${esc(l.name)} and its paintings?`, 'Delete') ?? `${all ? '' : '<button type="button" class="button" data-fleet>Use for Whole Fleet</button>'}<button type="button" class="button" data-copy>Copy Livery</button><button type="button" class="button" data-ask="drop">Delete Livery</button>`}</div></section>`;
  }
  const badge = () => `<section class="card side-card br-badge"><h2>Logo</h2><div>${tail(save.airline)}<p class="dim">${save.airline.logo ? 'Shown beside your name in lists.' : 'You have a plain tail for now.'} A square picture with a clear background looks best.</p></div><div class="actions">${file('data-logo', save.airline.logo ? 'Upload New Logo' : 'Upload Logo')}${save.airline.logo ? '<button type="button" class="button" data-no-logo>Remove Logo</button>' : ''}</div></section>`;

  function draw() {
    const { liveries } = mine(), now = livery(), held = document.activeElement, key = root.contains(held) && [...held.attributes].find((a) => a.name.startsWith('data-')), { scrollY: top } = window; desk.livery = now?.id; if (!list().includes(desk.drawing)) [desk.drawing] = list();
    root.innerHTML = `<div class="page br">${pageHead('Liveries', '', liveries.length && liveries.length < rules.most.liveries ? `<button type="button" class="button" data-new>${icon('add')}New Livery</button>` : '')}
      ${liveries.length > 1 ? `<nav class="page-tabs" aria-label="Your Liveries">${liveries.map((l) => `<a href="#brand/${l.id}" ${l === now ? 'aria-current="page"' : ''}>${esc(l.name)}</a>`).join('')}</nav>` : ''}
      <section class="card br-stage">${stage()}</section><section class="card">${tiles()}</section><div class="pair">${about()}${badge()}</div></div>`;
    if (key) root.querySelector(`[${key.name}="${CSS.escape(key.value)}"]`)?.focus({ preventScroll: true }); scrollTo(0, top); aim(1 / 2, middle());
  }
  const say = (text) => { root.querySelector('[data-problem]').textContent = text; };
  // Looking closely shows part of the plane. The mouse moves over the rest of it, and a finger drags.
  const aim = (x, y) => { const v = root.querySelector('.br-view.is-close'); if (v) v.scrollTo(x * (v.scrollWidth - v.clientWidth), y * (v.scrollHeight - v.clientHeight)); };
  const middle = () => { const p = planeOf(world, desk.drawing); return (p.top + p.low) / 2 / p.h; }, closer = (x = 1 / 2, y = middle()) => { desk.close = !desk.close; draw(); aim(x, y); };
  const spot = (e) => { const r = root.querySelector('.br-view').getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };

  async function download() {
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await makeTemplate(world, desk.drawing)), download: `${called(desk.drawing)}.png` }); link.click(); setTimeout(() => URL.revokeObjectURL(link.href), world.settings.ui.daylightRefreshMs);
  }
  async function upload(picture) {
    if (!picture || busy) return; busy = true; const { drawing } = desk, done = await readPainted(world, drawing, picture); busy = false; if (!root.isConnected) return;
    if (done.problem) { say(unread[done.problem] ?? `That picture is the wrong shape. Keep the white plane's size, ${templateSize(world, drawing).join(' by ')}.`); return; }
    const first = !livery(), { problem } = change((part) => { if (first) desk.livery = addLivery(world, part, 'Livery').id; return paintPlane(world, part, desk.livery, drawing, done); }); if (problem) { say(failed[problem.kind]); return; }
    desk.drawing = drawing; draw(); notice(`Your ${called(drawing)} is painted.`);
  }
  // Changes one thing about how the livery on show is drawn.
  const set = (fn) => { change((part) => { fn(part.liveries.find((l) => l.id === desk.livery)); }); draw(); };

  root.onclick = (e) => {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) { if (e.target.closest('.br-view')) closer(...spot(e)); return; }
    if ('close' in d) closer(); else if (d.step) { const all = list(); desk.drawing = all.at((all.indexOf(desk.drawing) + Number(d.step)) % all.length); asking = null; draw(); }
    else if (d.drawing) { desk.drawing = d.drawing; asking = null; draw(); root.querySelector('.br-stage').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else if ('every' in d) { desk.every = Boolean(d.every); draw(); }
    else if ('template' in d) download();
    else if (d.ask) { asking = d.ask; draw(); root.querySelector('[data-keep]').focus({ preventScroll: true }); } else if ('keep' in d) { asking = null; draw(); }
    else if (d.sure === 'clean') { asking = null; change((part) => { cleanPlane(part, desk.livery, desk.drawing); }); draw(); notice('The painting has been removed.'); }
    else if (d.sure === 'drop') { const { name } = livery(); asking = null; change((part) => { dropLivery(part, desk.livery); }); desk.livery = null; ctx.go('#brand'); draw(); notice(`${name} has been deleted.`); }
    else if ('new' in d || 'copy' in d) { const old = 'copy' in d ? livery() : null, { answer, problem } = change((part) => addLivery(world, part, old?.name ?? 'Livery', old?.id)); if (problem) { notice(failed[problem.kind]); return; } desk.livery = answer?.id ?? mine().liveries.at(-1).id; ctx.go(`#brand/${desk.livery}`); draw(); }
    else if ('fleet' in d) { change((part) => wear(part, desk.livery)); draw(); notice('Your whole fleet wears it now.'); }
    else if (d.wear) { const id = Number(d.wear), on = liveryOf(save, id)?.id === desk.livery; change((part) => wear(part, on ? part.fleet : desk.livery, id)); draw(); }
    else if ('regAuto' in d) set((l) => { l.registration = { show: true, colour: null }; });
    else if ('noLogo' in d) { ctx.act('brand', (part, all) => { const { logo, ...rest } = all.airline; all.airline = rest; }); draw(); notice('Your logo has been removed.'); }
  };
  root.onchange = async (e) => {
    const { target } = e, d = target.dataset, [picture] = target.files ?? [];
    if ('painted' in d) { target.value = ''; upload(picture); }
    else if ('shade' in d) set((l) => { l.painted = { ...l.painted, [desk.drawing]: { ...l.painted[desk.drawing], whole: !target.checked } }; });
    else if ('reg' in d) set((l) => { l.registration = { colour: l.registration?.colour ?? null, show: target.checked }; });
    else if ('regColour' in d) set((l) => { l.registration = { show: true, colour: target.value }; });
    else if ('logo' in d) { target.value = ''; const logo = picture && await smallPicture(picture, { px: airlineRules.logoPx, most: airlineRules.logoMost, quality: airlineRules.logoQuality }); if (!logo) { notice('That picture could not be used. Try a PNG or JPG.'); return; } ctx.act('brand', (part, all) => { all.airline = { ...all.airline, logo }; }); draw(); notice('Your logo has been saved.'); }
    else if (target.id === 'livery') rename(target);
  };
  const rename = (input) => { if (input.value.trim() === livery().name) return; const { problem } = change((part) => nameLivery(world, part, desk.livery, input.value)); if (problem) { input.form.querySelector('.problem').textContent = failed[problem.kind]; return; } draw(); notice('Name saved.'); };
  root.onsubmit = (e) => { e.preventDefault(); rename(e.target.querySelector('input')); };
  root.onpointermove = (e) => { if (e.pointerType === 'mouse' && desk.close && e.target.closest('.br-view')) aim(...spot(e)); };
  // A painting can also be dropped on the plane.
  root.ondragover = (e) => { if (e.target.closest('.br-stage')) e.preventDefault(); }; root.ondrop = (e) => { if (e.target.closest('.br-stage')) { e.preventDefault(); upload(e.dataTransfer.files[0]); } };
  draw(); document.fonts.ready.then(() => { if (root.isConnected && livery()?.pieces.length) draw(); });
  return () => { for (const on of ['onclick', 'onchange', 'onsubmit', 'onpointermove', 'ondragover', 'ondrop']) root[on] = null; };
}
