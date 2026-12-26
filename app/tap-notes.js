// Notes that show when a mouse rests on something (its title) can't be read with a thumb. On a touch screen, a tap shows them.
import { esc } from './dom.js';

export function tapNotes(root = document) {
  let note = null;
  const hide = () => { note?.remove(); note = null; };
  root.addEventListener('click', (e) => {
    hide(); const from = e.target.closest?.('[title]');
    if (!from?.title || !matchMedia('(hover: none)').matches || e.target.closest('a, button, input, select, label, summary')) return;
    note = document.createElement('p'); note.className = 'tap-note'; note.setAttribute('role', 'status'); note.innerHTML = esc(from.title); document.body.append(note);
    const box = from.getBoundingClientRect(), own = note.getBoundingClientRect(), wide = document.documentElement.clientWidth;
    note.style.left = `${Math.max(0, Math.min(wide - own.width, box.left + box.width / 2 - own.width / 2))}px`; note.style.top = `${box.top > own.height ? box.top - own.height : box.bottom}px`;
  });
  addEventListener('scroll', hide, { capture: true, passive: true }); addEventListener('hashchange', hide);
}
