// Notices that a newer version of the game has been published while this one is open. Without it a game left open stays on old rules for days, and tells the other players things in an old way.
// The page's own date says which version this is, and the site is asked for the date it has now.
// Browsers keep the old files for a while (keptMs), and old ones mixed with new ones would break the game. So every file is fetched again before the refresh, and has to be from the new version. The site writes them within moments of each other (slackMs).
const dateIn = (reply) => Date.parse(reply.headers.get('last-modified'));
const dateOf = async () => { const reply = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }), at = dateIn(reply); return reply.ok && Number.isFinite(at) ? at : null; };
// A page whose files all carry their version (index.html) can't have old ones among them, so it needn't wait.
const isStamped = () => Boolean(globalThis.fileNow && HTMLScriptElement.supports?.('importmap'));
// openMs is how long the page has been open. One opened just now may still have files from a visit before it, which it can't list, so it waits until those have run out.
export const isNewer = (mine, found, openMs, keptMs) => found !== null && Number.isFinite(mine) && found > mine && openMs >= keptMs;

const GAME = /\.(js|css|json)$/, here = (path) => new URL(path, location.href.split('#')[0]);
// Fetches the new version of the page and every file it uses or this game has read. Gives the ones that aren't new yet. One that is gone from the new version isn't missed.
async function fetchAgain(paths, at, { slackMs, atOnce, goneStatus }) {
  const left = [...paths], late = []; await Promise.all(Array.from({ length: atOnce }, async () => { for (let path; (path = left.pop());) { const reply = await fetch(path, { cache: 'no-cache' }).catch(() => null); if (!reply || (reply.status !== goneStatus && !(reply.ok && dateIn(reply) >= at - slackMs))) late.push(path); else await reply.arrayBuffer().catch(() => late.push(path)); } })); return late;
}
async function filesNow() {
  const page = new DOMParser().parseFromString(await (await fetch(location.pathname, { cache: 'no-cache' })).text(), 'text/html'), said = [...page.querySelectorAll('link[href], script[src]')].map((x) => x.getAttribute('href') ?? x.getAttribute('src')), read = performance.getEntriesByType('resource').map((x) => x.name).filter((x) => !new URL(x).searchParams.has('v'));
  return [location.pathname, ...new Set([...said, ...read].map(here).filter((x) => x.origin === location.origin && GAME.test(x.pathname)).map((x) => x.pathname + x.search))];
}

// canReload says whether nothing would be lost now. A game nobody is looking at opens the new version by itself. One in use is stopped by a window that can't be closed: the only way on is to refresh.
// What isn't online yet is waited for, but no longer than mostMs: it is kept in this browser too, and goes up after the refresh.
export function watchForNewer({ rules, canReload, read = dateOf, mine = Date.parse(document.lastModified), reload = () => location.reload() }) {
  let found = false, touched = false, ready = false; const box = document.createElement('dialog'); box.className = 'away newer'; box.setAttribute('aria-labelledby', 'newer-title'); box.setAttribute('aria-describedby', 'newer-text');
  const typed = () => { touched = true; }; addEventListener('input', typed, true); addEventListener('hashchange', () => { touched = false; });
  const alone = () => { if (found && document.hidden && !touched && !document.querySelector('dialog[open]:not(.newer)') && ready && canReload()) reload(); };
  // Tried again until every file is new, or the old ones have run out by themselves.
  const prepare = async (at) => { const until = performance.now() + rules.keptMs; let left = null; while (!ready) { try { left = await fetchAgain(left ?? await filesNow(), at, rules); } catch { /* offline: tried again */ } ready = left?.length === 0 || performance.now() > until; if (!ready) await new Promise((done) => setTimeout(done, rules.againMs)); } alone(); };
  const show = (at) => {
    found = true; box.innerHTML = '<header><h2 id="newer-title">New Update Released</h2><p id="newer-text">Your game is outdated. Refresh to keep playing. Your airline is saved.</p></header><div><button type="button" class="button is-main">Refresh Now</button></div>';
    box.addEventListener('cancel', (e) => e.preventDefault()); box.addEventListener('close', () => { if (box.isConnected) box.showModal(); });
    box.querySelector('button').onclick = ({ currentTarget: b }) => { b.disabled = true; b.textContent = 'Refreshing'; const until = performance.now() + rules.mostMs, go = () => (ready && (canReload() || performance.now() > until) ? reload() : setTimeout(go, rules.againMs)); go(); };
    document.body.append(box); box.showModal(); prepare(at);
  };
  const look = async () => { if (found) { alone(); return; } try { const at = await read(); if (!found && isNewer(mine, at, performance.now(), isStamped() ? 0 : rules.keptMs)) show(at); } catch { /* offline: the next look will do */ } };
  document.addEventListener('visibilitychange', () => (document.hidden ? alone() : look())); setInterval(look, rules.lookMs);
}
