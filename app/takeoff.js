// Taking off: how a new airline goes from the starting page to its dashboard. Green comes in from the side, a flight line
// writes the airline's name, then the green folds back to become the menu while the starting money counts up.
// Every timing is in styles/tokens.css. Any key or tap finishes it, and it is left out for anyone who has asked for less motion.
import { esc } from './dom.js';

const moving = (el) => el.getAnimations({ subtree: true }), played = (el) => Promise.all(moving(el).map((run) => run.finished.catch(() => {})));
const textBox = (el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); };

// Counts a figure up to its value, for as long as its is-counting animation runs. Stops if the player has left the page.
function countUp(el, value, draw) {
  el.classList.add('is-counting');
  const [run] = el.getAnimations(), show = (v) => { el.innerHTML = draw(v); };
  const step = () => {
    if (!el.isConnected) return;
    if (!run || run.playState === 'finished') { el.classList.remove('is-counting'); show(value); return; }
    show(Math.round(value * (1 - (1 - (run.effect.getComputedTiming().progress ?? 0)) ** 2))); requestAnimationFrame(step);
  };
  step();
  return run;
}

// open draws the dashboard, once the page is covered. money is { value, draw } for the cash figure on it, where draw turns an amount into what is shown.
export async function takeOff(app, { name, note, rules, open, money }) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { open(); return; }
  const box = document.createElement('div'), $ = (s) => box.querySelector(s);
  box.className = 'takeoff'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<div class="takeoff-name"><svg><path pathLength="1"/><circle/><circle/></svg><b>${esc(name)}</b><span>${esc(note)}</span></div>`;
  let hurried = false;
  const stage = (next) => { box.dataset.stage = next; if (hurried) for (const run of moving(box)) run.finish(); return played(box); };
  const hurry = (e) => { if (e.repeat) return; hurried = true; for (const run of [...moving(box), counting]) run?.finish(); };
  let counting = null;
  app.inert = true;
  try {
    document.body.append(box);
    for (const kind of ['keydown', 'pointerdown']) addEventListener(kind, hurry);
    await stage('cover');
    open();

    // The flight runs from the first letter to the last, however long the name is.
    const title = $('b'), wide = Math.ceil(textBox(title).width), high = Math.min(wide * rules.bowShare, rules.mostBowPx), route = `M0 ${high}Q${wide / 2} ${-high} ${wide} ${high}`;
    title.style.width = `${wide}px`; $('svg').style.width = `${wide}px`;
    $('svg').setAttribute('viewBox', `0 0 ${wide} ${high}`); $('path').setAttribute('d', route); box.style.setProperty('--route', `path("${route}")`);
    await stage('write');

    // On a phone the menu is the bar along the top, which the airline's details fill.
    const menu = app.querySelector('.menu').getBoundingClientRect(), bar = app.querySelector('.airline'), end = menu.width ? menu : bar.getBoundingClientRect();
    const from = title.getBoundingClientRect(), to = textBox(bar.querySelector('b')), start = $('.takeoff-name').getBoundingClientRect(), size = Math.min(to.width / wide, to.height / from.height);
    const set = (key, px) => box.style.setProperty(key, `${px}px`);
    set('--to-w', end.right); set('--to-h', end.bottom); set('--dx', to.left - start.left); set('--dy', to.top - start.top - (from.top - start.top) * size); box.style.setProperty('--size', size);
    app.inert = false; app.querySelector('main').focus({ preventScroll: true });
    counting = countUp(app.querySelector('.is-cash dd'), money.value, money.draw); if (hurried) counting?.finish();
    await stage('fold');
    await stage('clear');
  } finally {
    for (const kind of ['keydown', 'pointerdown']) removeEventListener(kind, hurry);
    app.inert = false; box.remove();
  }
}
