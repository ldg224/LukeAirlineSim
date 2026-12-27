// The film shown when an airline is started: real photos, moving slowly, with a line of words over each. The shots and their
// words are in data/intro.json, the timings in styles/tokens.css. An airline that starts after The Great Reset gets a film of its own. Skip ends it early.
import { esc, logo } from './dom.js';

const shotsOf = ({ intro, living }) => (living.on ? intro.afterReset : intro.shots);

// Fetches the photos while the player is still filling in the form, so the film never shows a half-loaded picture.
export const loadFilm = (world) => Promise.all(shotsOf(world).map(async ({ photo }) => { const img = new Image(); img.src = world.photos[photo].file; await img.decode(); return img; })).catch(() => null);

// Plays the film and leaves its last shot up, so the next effect can cover it. Gives back the film to take away, or nothing if it could not be shown.
export async function playFilm(app, { world, loading, words, mostWaitMs }) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  app.inert = true; let onKey;
  try {
    const images = await Promise.race([loading, new Promise((r) => { setTimeout(r, mostWaitMs, null); })]);
    if (!images) return null;
    const shots = shotsOf(world), film = document.createElement('section'), fill = (line) => line.replace(/\{(\w+)\}/g, (_, key) => words[key]);
    film.className = 'film'; film.setAttribute('aria-label', 'Introduction'); film.style.setProperty('--shots', shots.length);
    film.innerHTML = `${shots.map(({ photo, line }, n) => { const p = world.photos[photo]; return `<figure style="--n:${n};--focus:${esc(p.focus)}"><p>${esc(fill(line))}</p><figcaption>${esc(p.shows)}. Photo: ${esc(p.by)}, ${esc(p.licence)}</figcaption></figure>`; }).join('')}${logo(world.settings.game.name)}<button type="button">Skip</button><i></i>`;
    film.querySelectorAll('figure').forEach((figure, n) => { images[n].alt = ''; figure.prepend(images[n]); });
    document.body.append(film);
    const skip = film.querySelector('button'), skipped = new Promise((done) => { skip.onclick = done; onKey = (e) => { if (e.key === 'Escape') done(); }; });
    // Listens to the whole page, because a click on the picture takes the keyboard away from Skip.
    addEventListener('keydown', onKey);
    skip.focus({ preventScroll: true });
    await Promise.race([skipped, Promise.all(film.getAnimations({ subtree: true }).map((run) => run.finished.catch(() => {})))]);
    for (const run of film.getAnimations({ subtree: true })) run.pause();
    skip.remove();
    return film;
  } catch (error) { console.error(error); document.querySelector('.film')?.remove(); return null; } finally { app.inert = false; removeEventListener('keydown', onKey); }
}
