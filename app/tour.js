// A guided tour: rings the real buttons of one of the first steps, one at a time, with a note beside each. The stops and their words are in data/tours.json.
// It never presses, pays for or fills in anything, and nothing is kept: a tour ends when it is skipped, finished or the game is closed.
import { esc } from './dom.js';
import { stepsDone } from '../sim/summary.js';

// Whether an address, in parts, is one a stop belongs to.
export const isAt = (on, here) => [on].flat().some((want) => { const all = want.split('/'); return all.length === here.length && all.every((x, i) => x === '*' || x === here[i]); });
// The stops to try for this address, best first. at is how far the player has got. Away from every page of the tour, it is the way back in the menu.
export function stopsFor(stops, at, here) {
  if (stops[at].go === here[0]) return stopsFor(stops, at + 1, here);
  const fits = stops.map((s, i) => i).filter((i) => stops[i].on && isAt(stops[i].on, here)), ahead = fits.filter((i) => i >= at), back = fits.filter((i) => i < at && !stops[i].see).reverse();
  // A stop from much earlier, on a page the player has finished with, is no help once the next place to go is in the menu.
  return stops[at].go ? [at] : ahead.length || back.length ? [...ahead, ...back] : [stops.findLastIndex((s, i) => s.go && i <= at)];
}

let stop = () => {};
export function startTour(id, ctx) {
  stop();
  const { words, tours } = ctx.world.tours, tour = tours.find((t) => t.id === id), { stops } = tour, app = document.getElementById('app');
  const ring = Object.assign(document.createElement('i'), { className: 'tour-ring' }), note = Object.assign(document.createElement('aside'), { className: 'tour' }); ring.setAttribute('aria-hidden', 'true'); note.setAttribute('aria-label', 'Guided Tour');
  note.innerHTML = '<div role="status"><small></small><p></p></div><div class="actions"><button type="button" class="button" data-next></button><button type="button" class="button" data-skip>Skip Tour</button></div>'; document.body.append(ring, note);
  const count = note.querySelector('small'), says = note.querySelector('p'), next = note.querySelector('[data-next]'), skip = note.querySelector('[data-skip]');
  let at = 0, now = null, target = null, waiting = 0, shown = '';

  const seen = (el) => Boolean(el?.getClientRects().length), still = matchMedia('(prefers-reduced-motion: reduce)');
  // What to ring: the button, or the list or card around it. A table is drawn as separate rows on a phone, so there it is whatever holds it.
  const aim = (el, around) => { let box = around ? el.closest(around) : el; while (box && !box.getBoundingClientRect().height) box = box.parentElement; return box ?? el; };
  // The link in the menu, or the closed folder it is in.
  function wayTo(page) {
    const ways = [...app.querySelectorAll(`.menu nav a[href="#${page}"]`)].filter((a) => !a.closest('.likes')).map((a) => { let el = a; for (let box = a.closest('.folder, .sheet'); box; box = box.parentElement.closest('.folder, .sheet')) { const button = app.querySelector(`[aria-controls="${box.id}"]`); if (button.getAttribute('aria-expanded') !== 'true') el = button; } return el; });
    return ways[0] ?? null;
  }
  const find = (s) => (s.go ? wayTo(s.go) : [...app.querySelectorAll(`main :is(${s.find})`)].find((el) => seen(el) && !el.matches('[aria-current="page"]')) ?? null);

  function place() {
    waiting = 0; if (!app.querySelector('.menu') || (stepsDone(ctx.save)[id] && !tour.goesOn)) { stop(); return; }
    const tries = stopsFor(stops, at, location.hash.slice(1).split('/')), i = tries.find((x) => find(stops[x])) ?? tries[0], s = stops[i], el = find(s), aimed = el ? `${i} ${location.hash} ${s.go ? el.getAttribute('aria-controls') : ''}` : ''; target = el && aim(el, s.around); now = i;
    const folder = s.go && el?.matches('[aria-controls]') && el.innerText.trim(), text = `${s.text}${folder ? ` ${words.inside.replace('{name}', folder)}` : !el ? ` ${s.missing ?? words.missing}` : el.disabled ? ` ${words.off}` : ''}`, held = document.activeElement === next;
    if (says.innerHTML !== esc(text)) says.innerHTML = esc(text);
    count.textContent = `${ctx.fmt.whole(i + 1)} of ${ctx.fmt.whole(stops.length)}`; next.hidden = !s.see || !el; next.textContent = i === stops.length - 1 ? 'Done' : 'Next'; if (held && next.hidden) skip.focus();
    ring.hidden = !target;
    if (target && shown !== aimed) { const r = target.getBoundingClientRect(), pane = target.closest('.menu-list, .sheet')?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight }, on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), covered = on && !target.contains(on) && !on.contains(target) && !note.contains(on); if (r.top < pane.top || r.bottom > pane.bottom || covered) target.scrollIntoView({ block: r.height > innerHeight ? 'start' : 'center', behavior: still.matches ? 'auto' : 'smooth' }); }
    shown = aimed; sit();
  }
  // Puts the ring on the button and the note beside it: to the right, the left, below or above, wherever there is room.
  function sit() {
    const own = note.getBoundingClientRect(), gap = parseFloat(getComputedStyle(note).scrollMarginTop), wide = document.documentElement.clientWidth, tabs = ctx.isPhone() ? app.querySelector('.menu nav').getBoundingClientRect().height : 0, high = innerHeight - tabs, keep = (v, most) => Math.max(gap, Math.min(most - gap, v));
    const put = (x, y) => { note.style.left = `${x}px`; note.style.top = `${y}px`; }, low = high - own.height - gap;
    if (!target) { put(wide - own.width - gap, low); return; }
    // A list taller than the screen is ringed as far as it can be seen.
    const all = target.getBoundingClientRect(), tall = all.height > high, top = tall ? Math.max(gap, Math.min(all.top, high)) : all.top, r = new DOMRect(all.left, top, all.width, tall ? Math.max(0, Math.min(all.bottom, high - gap) - top) : all.height);
    Object.assign(ring.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const x = keep(r.left, wide - own.width), y = keep(r.top, high - own.height), up = r.top - gap - own.height, down = r.bottom + gap;
    if (ctx.isPhone()) put((wide - own.width) / 2, r.bottom > low && up > gap ? gap : low);
    else if (r.right + gap + own.width + gap < wide) put(r.right + gap, y); else if (r.left - gap - own.width > gap) put(r.left - gap - own.width, y);
    else if (down < low) put(x, Math.max(gap, down)); else if (up > gap) put(x, up); else put(wide - own.width - gap, low);
  }
  const later = () => { waiting ||= requestAnimationFrame(place); };
  const pass = () => { if (now === stops.length - 1) stop(); else { at = now + 1; later(); } };
  // The page deals with the press first.
  const pressed = (e) => { if (!stops[now]?.go && !stops[now]?.see && target?.contains(e.target)) setTimeout(pass); };
  const keyed = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !e.target.closest?.('input, select, textarea, dialog')) stop(); };
  const watch = new MutationObserver(later); watch.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'disabled', 'open', 'hidden'] });
  const moves = () => { if (now !== null) sit(); };
  next.onclick = pass; skip.onclick = () => stop();
  document.addEventListener('click', pressed, true); document.addEventListener('keydown', keyed); addEventListener('hashchange', later); app.addEventListener('transitionend', later); addEventListener('scroll', moves, { capture: true, passive: true }); addEventListener('resize', later);
  stop = () => { stop = () => {}; watch.disconnect(); cancelAnimationFrame(waiting); ring.remove(); note.remove(); document.removeEventListener('click', pressed, true); document.removeEventListener('keydown', keyed); removeEventListener('hashchange', later); app.removeEventListener('transitionend', later); removeEventListener('scroll', moves, { capture: true }); removeEventListener('resize', later); };
  place();
}
