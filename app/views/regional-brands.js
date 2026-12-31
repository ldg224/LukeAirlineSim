// Regional Brands: a name and a livery for some of the airline's flights, ones other players make for it, ones it makes for them, or its own. #regional-brands/ and a number shows one of them.
import { esc, icon, pageHead } from '../dom.js';
import { routeText } from '../contract.js';
import { drawPlane, drawnAs, hasPaint, isPainted, planeOf } from '../plane.js';
import { pictureOfTheirs } from '../aircraft-picture.js';
import { smallPicture } from '../pictures.js';
import { tail } from '../tail.js';
import { airlineOf } from '../../sim/airlines.js';
import { exampleOf, mondayAt } from '../../sim/agreements.js';
import { contractsOf, typesUnder } from '../../sim/contract-flights.js';
import { typeFacts, typeOf } from '../../sim/fleet.js';
import { brandOf, brandOffered, brandUnder, wornFor } from '../../sim/regional-brands.js';
import { addBrand, dropBrand, nameBrand, putAircraft, putFlights, setBrandLivery, setBrandLogo, takeBrand } from '../../sim/systems/regional-brands.js';

export const styles = ['plane.tokens', 'plane', 'aircraft-picture.tokens', 'aircraft-picture', 'brand.tokens', 'brand', 'regional-brands.tokens', 'regional-brands'], needs = ['planes'];
const WRONG = { name: 'Give the brand a longer name.', taken: 'An airline or a brand already has that name. Choose another.', most: 'You have as many brands as you can. Delete one first.', gone: 'That has just changed. Look again.', picture: 'That picture could not be used. Try a PNG or JPG.' };

// The type of aircraft a brand is shown on: one the player has in it, or that flies its contracts, now or in a week that waits to start, as long as its livery has a painting of that. Then any other type with a painting. With none it is one under a contract, one in the brand, or the first in the fleet, in white.
export function shownOn(world, save, b, contracts) {
  const { flights: sold, aircraft } = save.regionalBrands, brand = brandOf(save, null, b.id), own = save.fleet.filter((a) => !a.freighter), inIt = own.filter((a) => aircraft[a.id] === b.id), all = contracts.filter((x) => sold[x.ref] === b.id), painted = (type) => hasPaint(world, brand, type);
  const found = [...inIt.map((a) => typeOf(world, a)), ...all.flatMap((c) => typesUnder(world, save, c))].find(painted) ?? Object.keys(brand.livery?.painted ?? {}).find((id) => world.aircraftTypes.types.some((t) => t.id === id)); if (found) return found;
  const [c] = all, plane = inIt[0] ?? own[0]; return c ? typesUnder(world, save, c)[0] ?? (c.open ? exampleOf(world, c.terms)?.type : c.terms.type) ?? null : plane ? typeOf(world, plane) : null;
}
// The aircraft in a brand without a livery, which go on in their own paint: { all, white }, with white the ones that have none.
export function unpaintedIn(world, save, b) {
  if (save.brand.liveries.some((l) => l.id === b.livery)) return { all: [], white: [] }; const all = save.fleet.filter((a) => save.regionalBrands.aircraft[a.id] === b.id); return { all, white: all.filter((a) => !a.wears && !isPainted(world, save, a) && !hasPaint(world, wornFor(world, save, a), drawnAs(world, a))) };
}

export function show(root, ctx, open) {
  const { world, fmt, notice, airlineRules = world.airlineRules } = ctx, { max } = world.founding.name, mine = () => ctx.save.regionalBrands, current = () => mine().list.find((b) => String(b.id) === String(open)) ?? mine().list[0] ?? null; let asking = false, adding = false;
  const act = (make) => ctx.act('regionalBrands', (part, all) => make(part, all) ?? {});
  const flights = () => contractsOf(world, ctx.save).filter((c) => mondayAt(world, c.last) > ctx.now()), nameOf = (c) => esc(airlineOf(world, c.other)?.name ?? 'An airline that has closed');
  const form = (key, label, value, button, more = '') => `<form class="rb-form" data-${key} novalidate><label for="rb-${key}">${label}</label><div><input id="rb-${key}" maxlength="${max}" value="${esc(value)}" autocomplete="off"><button type="submit" class="button ${key === 'add' ? 'is-main' : ''}">${button}</button>${more}</div><p class="problem" role="alert"></p></form>`;

  function look(b) {
    const { liveries } = ctx.save.brand, shown = brandOf(ctx.save, null, b.id), type = shownOn(world, ctx.save, b, flights()), painted = type && hasPaint(world, shown, type), name = type && esc(typeFacts(world, type).name), livery = liveries.find((l) => l.id === b.livery);
    const says = !livery ? 'White, with the brand’s name.' : painted ? `Shown on the ${name}.` : `${esc(livery.name)} has no painting for the ${name} yet, so it is white with the brand’s name.`;
    const { all, white } = unpaintedIn(world, ctx.save, b), names = white.length > 2 ? `${fmt.whole(white.length)} of them` : white.map((a) => esc(a.registration)).join(' and '), one = white.length === 1, keep = !all.length ? '' : `<p>Without a livery, aircraft in this brand keep their own paint.${white.length ? ` ${names} ${one ? 'has' : 'have'} none, so ${one ? 'it is' : 'they are'} plain white.` : ''}</p>`;
    return `<section class="card br-stage"><header><div><h2>${esc(b.name)}</h2><p>${says}</p>${keep}</div></header>${type ? `<div class="rb-plane"><div class="br-view">${painted ? drawPlane(world, planeOf(world, type).id, shown.livery, shown.art, { label: `${name} in ${esc(livery.name)}` }) : pictureOfTheirs(world, { ...ctx.save.airline, player: true }, { type, brand: { ...shown, livery: null } }, '', { small: false })}</div></div>` : ''}
      <footer><div class="field"><label for="rb-livery">Livery</label><span class="choose"><select id="rb-livery"><option value="">None</option>${liveries.map((l) => `<option value="${l.id}" ${l.id === b.livery ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>${icon('chevron-right')}</span></div>${liveries.length ? '' : '<p class="dim">Paint a livery on the Liveries page to use it here.</p>'}</footer></section>`;
  }
  const chooser = (b, id, at) => at !== undefined && at !== b.id ? `<small>In ${esc(mine().list.find((x) => x.id === at).name)}</small>` : '';
  // The other airline of each contract, to choose who the brand is with: the mainline airlines this one flies for, or the operators that fly for it.
  function side(b, flies) {
    const list = flights().filter((c) => c.flies === flies), row = (c) => { const at = mine().flights[c.ref], used = flies && at === b.id ? brandUnder(ctx.save, c.ref, c.other, null) : null; return `<li><label class="tick"><input type="checkbox" data-flights="${esc(c.ref)}" ${at === b.id ? 'checked' : ''}><span><b>${nameOf(c)}</b><small>${esc(routeText(world, c.terms))}, ${fmt.whole(2 * c.terms.flights)} Flights a Week</small>${chooser(b, c.ref, at)}${flies && at === b.id && used?.maker !== null ? `<small>${nameOf(c)} has chosen ${used ? esc(used.name) : 'its own name'} for these</small>` : ''}</span></label></li>`; };
    const words = flies ? ['Mainline Airline', 'These flights go under this brand, on the mainline airline’s tickets. It can choose a brand of its own instead.', 'Sign a contract to fly for another player, and that airline is listed here.'] : ['Operator', 'Sold under your code. Aircraft that mostly fly these wear the brand’s livery.', 'Sign a contract with another player to fly for you, and that airline is listed here.'];
    return `<section class="card side-card"><h2>${words[0]}</h2>${list.length ? `<ul class="rb-list">${list.map(row).join('')}</ul><p class="dim">${words[1]}</p>` : `<p class="dim">${words[2]}</p>`}</section>`;
  }
  // Brands that the operators made for flights this airline sells.
  function offered() {
    const list = flights().filter((c) => !c.flies && mine().flights[c.ref] === undefined).map((c) => ({ c, brand: brandOffered(ctx.save, c.ref, null, c.other) })).filter((x) => x.brand); if (!list.length) return '';
    return `<section class="card side-card"><h2>Made by Your Operators</h2><ul class="rb-list">${list.map(({ c, brand }) => `<li><label class="tick"><input type="checkbox" data-take="${esc(c.ref)}" ${mine().plain.includes(c.ref) ? '' : 'checked'}><span><b>${esc(brand.name)}</b><small>Made by ${nameOf(c)} for ${esc(routeText(world, c.terms))}</small></span></label></li>`).join('')}</ul><p class="dim">Untick one to sell its flights under your airline’s own name.</p></section>`;
  }
  function own(b) {
    const { aircraft } = mine(), { fleet } = ctx.save; return `<section class="card side-card"><h2>Your Aircraft</h2>${fleet.length ? `<div class="br-who">${fleet.map((a) => `<button type="button" data-plane="${a.id}" aria-pressed="${aircraft[a.id] === b.id}" ${aircraft[a.id] !== undefined && aircraft[a.id] !== b.id ? `title="In ${esc(mine().list.find((x) => x.id === aircraft[a.id]).name)}"` : ''}>${esc(a.registration)}</button>`).join('')}</div><p class="dim">Press one to put it in this brand or take it out. It is painted in the brand’s livery, and nothing else about it changes.</p>` : '<p class="dim">You have no aircraft yet.</p>'}</section>`;
  }
  function about(b) {
    const shown = brandOf(ctx.save, null, b.id), logo = `<label class="button">${icon('upload')}${b.logo ? 'Upload New Logo' : 'Upload Logo'}<input type="file" accept="image/*" class="only-read" data-logo></label>${b.logo ? '<button type="button" class="button" data-no-logo>Remove Logo</button>' : ''}`;
    return `<section class="card side-card"><h2>Name and Logo</h2>${form('name', 'Name', b.name, 'Save Name')}<div class="rb-logo">${tail({ ...shown, colour: ctx.save.airline.colour })}<p class="dim">${b.logo ? 'Shown beside the brand’s name.' : 'Your airline’s own badge, until you add a logo.'}</p></div><div class="actions">${logo}</div></section>
      <section class="card side-card"><h2>Delete This Brand</h2><p class="dim">Its flights and aircraft go on under your airline’s name.</p><div class="actions">${asking ? `<span class="br-sure" role="alert"><b>Delete ${esc(b.name)}?</b><button type="button" class="button is-bad" data-drop>Delete</button><button type="button" class="button" data-keep>Keep</button></span>` : '<button type="button" class="button" data-ask>Delete Brand</button>'}</div></section>`;
  }
  function draw(focus) {
    const b = current(), { list } = mine(), full = list.length >= world.regionalBrands.most, held = document.activeElement, key = !focus && root.contains(held) && [...held.attributes].find((a) => a.name.startsWith('data-') || a.name === 'id'), { scrollY: top } = window;
    root.innerHTML = `<div class="page br rb">${pageHead('Regional Brands', b ? '' : 'A name and livery of their own for flights to smaller places. Make one for flights others fly for you, for ones you fly for another airline, or for your own.', b && !full && !adding ? `<button type="button" class="button" data-new>${icon('add')}New Brand</button>` : '')}
      ${list.length > 1 ? `<nav class="page-tabs" aria-label="Your Regional Brands">${list.map((x) => `<a href="#regional-brands/${x.id}" ${x === b ? 'aria-current="page"' : ''}>${esc(x.name)}</a>`).join('')}</nav>` : ''}
      ${!b || adding ? `<section class="card side-card">${form('add', 'New Brand’s Name', '', 'Create Brand', b ? '<button type="button" class="button" data-cancel>Cancel</button>' : '')}</section>` : ''}
      ${b ? `${look(b)}<div class="pair">${side(b, true)}${side(b, false)}${own(b)}${about(b)}</div>` : ''}${offered()}</div>`;
    if (focus) root.querySelector(focus)?.focus({ preventScroll: true }); else if (key) root.querySelector(`[${key.name}="${CSS.escape(key.value)}"]`)?.focus({ preventScroll: true }); scrollTo(0, top);
  }
  const say = ({ problem }, done, focus) => { if (problem) notice(WRONG[problem.kind]); else if (done) notice(done); draw(focus); };

  root.onclick = (e) => {
    const b = e.target.closest('button'), d = b?.dataset, id = current()?.id; if (!d) return;
    if ('new' in d) { adding = true; draw('#rb-add'); } else if ('cancel' in d) { adding = false; draw('[data-new]'); }
    else if ('ask' in d) { asking = true; draw('[data-keep]'); } else if ('keep' in d) { asking = false; draw('[data-ask]'); }
    else if ('drop' in d) { const { name } = current(); asking = false; act((part, all) => dropBrand(part, all, id)); open = null; ctx.go('#regional-brands'); draw(); notice(`${name} has been deleted.`); }
    else if (d.plane) { const plane = Number(d.plane), out = mine().aircraft[plane] === id; say(act((part, all) => putAircraft(part, all, plane, out ? null : id))); }
    else if ('noLogo' in d) say(act((part) => setBrandLogo(world, part, id, null)), 'The logo has been removed.', '[data-logo]');
  };
  root.onchange = async ({ target: t }) => {
    const id = current()?.id, [picture] = t.files ?? [];
    if (t.id === 'rb-livery') say(act((part, all) => setBrandLivery(part, all, id, t.value ? Number(t.value) : null)), 'Livery changed.');
    else if (t.dataset.flights) say(act((part, all) => putFlights(world, part, all, t.dataset.flights, t.checked ? id : null)));
    else if (t.dataset.take) say(act((part, all) => takeBrand(world, part, all, t.dataset.take, t.checked)));
    else if ('logo' in t.dataset && picture) { t.value = ''; const logo = await smallPicture(picture, { px: airlineRules.logoPx, most: airlineRules.logoMost, quality: airlineRules.logoQuality }); if (!root.isConnected) return; if (!logo) { notice(WRONG.picture); return; } say(act((part) => setBrandLogo(world, part, id, logo)), 'The logo has been saved.'); }
  };
  root.onsubmit = (e) => {
    e.preventDefault(); const make = 'add' in e.target.dataset, input = e.target.querySelector('input'), id = current()?.id; if (!make && input.value.trim() === current().name) return;
    let made; const { problem } = act((part, all) => { const answer = make ? addBrand(world, part, all, input.value) : nameBrand(world, part, all, id, input.value); made = answer.id; return answer; }); if (problem) { e.target.querySelector('.problem').textContent = WRONG[problem.kind]; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
    if (make) { adding = false; open = made; ctx.go(`#regional-brands/${made}`); draw('#rb-livery'); } else { draw(); notice('Name saved.'); }
  };
  ctx.heard = () => { if (!root.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') draw(); }; draw();
  return () => { for (const on of ['onclick', 'onchange', 'onsubmit']) root[on] = null; };
}
