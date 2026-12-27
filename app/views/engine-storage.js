// Engine Storage: the engine sets you own that aren't on an aircraft, whose engines are at the workshop, and buying a spare. Sets are put on and taken off on an aircraft's own page.
import { esc, icon, nothingYet, pageHead, pill } from '../dom.js';
import { pictureOfPlane, pictureOfType } from '../aircraft-picture.js';
import { typeOf } from '../../sim/fleet.js';
import { engineMake, familyOf, fitsOn, isReady, usedOf } from '../../sim/engines.js';
import { buySet, sellSet, setPays, setsToBuy, spareSets, visitCost } from '../../sim/engine-visits.js';
import { setYears } from './aircraft-engines.js';

export const styles = ['maintenance.tokens', 'maintenance', 'plane.tokens', 'plane', 'aircraft-picture.tokens', 'aircraft-picture'];
export const needs = ['planes'];

export function show(root, ctx) {
  const { world, fmt, home } = ctx, rules = world.maintenance.engines, date = (ms) => fmt.date(ms, home.zone); let asking = null, problem = '';
  const pictureFor = (family) => pictureOfType(world, [...ctx.save.fleet.map((a) => typeOf(world, a)), ...world.aircraftTypes.types.map((t) => t.id)].find((t) => familyOf(world, t) === family), 'mt-engine', { small: true });
  const side = (big, small) => `<div class="mt-side"><b>${big}</b><small>${small}</small></div>`;
  function draw() {
    const { save } = ctx, now = ctx.now(), sets = [...spareSets(save)].sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0) || a.id - b.id), away = save.fleet.map((plane) => ({ plane, out: save.maintenance.planes[plane.id]?.out })).filter((x) => x.out).sort((a, b) => a.out.backAt - b.out.backAt), sale = setsToBuy(world, save);
    const stored = (s) => { const family = familyOf(world, s.type), ready = isReady(s, now), left = Math.max(0, 1 - usedOf(world, s, now)), ask = asking === `sell-${s.id}`; return `<li>${pictureFor(family)}<div><b>${esc(s.make)}</b><small>For the ${esc(family)} family. ${setYears(world, fmt, s, now)} old${s.was ? `, from ${esc(s.was)}` : ''}</small></div>${ready ? side(fmt.percent(left), 'of its time left') : side(date(s.readyAt), 'ready then')}<div class="mt-side">${!ready ? pill(s.hours ? 'At the Workshop' : 'On Its Way', 'is-warn') : ask ? `<button type="button" class="button is-bad" data-sell="${s.id}">Sell for ${fmt.money(setPays(world, s, now))}</button><button type="button" class="button" data-keep>Keep It</button>` : `<button type="button" class="button" data-ask="sell-${s.id}">Sell</button>`}</div></li>`; };
    // A new set, with how many aircraft it could stand in for and what it saves each time.
    const offer = (x) => { const fits = save.fleet.filter((p) => engineMake(world, p) === x.make && fitsOn(world, x, p)), saves = fits.length ? visitCost(world, fits[0]).hire : 0, key = `buy-${x.type}|${x.make}`, short = x.price - save.cash; return `<li>${pictureFor(x.family)}<div><b>${esc(x.make)}</b><small>For the ${esc(x.family)} family. ${fits.length ? `${fmt.count(fits.length, 'aircraft', 'aircraft')} could fly on it, saving ${fmt.money(saves)} of hire each visit` : 'None of your aircraft has this make now'}</small></div>${side(fmt.money(x.price), `comes in ${fmt.count(rules.arrivesDays, 'day', 'days')}`)}<div class="mt-side">${asking === key ? `<button type="button" class="button is-main" data-buy="${esc(key)}">Pay ${fmt.money(x.price)}</button><button type="button" class="button" data-keep>Don’t Buy</button>` : `<button type="button" class="button" data-ask="${esc(key)}" ${short > 0 ? 'disabled' : ''}>Buy a Set</button>${short > 0 ? `<small>${fmt.money(short)} short</small>` : ''}`}</div></li>`; };
    const list = (title, text, items) => `<section class="card"><header class="card-head"><div><h2>${title}</h2><p>${text}</p></div></header><ul class="mt-list is-engines">${items.join('')}</ul></section>`;
    root.innerHTML = `<div class="page mt">${pageHead('Engine Storage', 'Sets of engines you own that aren’t on an aircraft. When an aircraft’s own engines go to the workshop, a ready set flies in their place instead of a hired one.')}${problem ? `<p class="problem-box" role="alert">${icon('circle-alert')}<span>${problem}</span></p>` : ''}
      ${sets.length ? list('Your Sets', 'A set goes on any aircraft you own of its family, from that aircraft’s Engines & Equipment page.', sets.map(stored)) : nothingYet('No Spare Engines', 'You don’t need any: aircraft fly on hired sets while their own are away, and each flight already pays for that. An aircraft you own can be stripped for its engines on its own page.')}
      ${away.length ? list('At the Workshop', 'These aircraft are flying on other engines until their own are back.', away.map(({ plane, out }) => `<li>${pictureOfPlane(world, save, plane, 'mt-engine')}<div><b><a href="#aircraft/${plane.id}/equipment">${esc(plane.registration)}</a></b><small>${esc(engineMake(world, plane))}</small></div>${side(date(out.backAt), 'back about then')}<div class="mt-side">${pill(out.spare ? 'On Your Spare' : 'On a Hired Set')}</div></li>`)) : ''}
      ${sale.length ? list('Buy a Spare', 'New sets for the aircraft you have. One pays off slowly, and faster when many aircraft share it.', sale.map(offer)) : ''}</div>`;
  }
  const act = (change, said) => { const result = ctx.act('maintenance', change); asking = null; problem = result.problem ? (result.problem.kind === 'cash' ? `You are ${fmt.money(result.problem.short)} short.` : 'That couldn’t be done. Try again.') : ''; draw(); if (!result.problem) ctx.notice(said(result.answer)); };
  const click = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { ask, sell, buy } = b.dataset; if (ask) { asking = ask; draw(); root.querySelector('[data-keep]').focus(); } else if ('keep' in b.dataset) { const was = asking; asking = null; draw(); root.querySelector(`[data-ask="${CSS.escape(was)}"]`)?.focus(); }
    else if (sell) act((_, save, out) => sellSet(world, save, out, Number(sell), ctx.now()), () => 'Engines sold.'); else if (buy) { const [type, make] = buy.replace('buy-', '').split('|'); act((_, save, out) => buySet(world, save, out, { type, make }, ctx.now()), (x) => `A new set is on its way, here on ${date(x.readyAt)}.`); }
  };
  root.addEventListener('click', click); draw(); return () => root.removeEventListener('click', click);
}
