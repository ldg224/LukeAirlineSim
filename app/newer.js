// Notices that a newer version of the game has been published while this one is open. Without it a game left open stays on old rules for days, and tells the other players things in an old way.
// The page's own date says which version this is, and the site is asked for the date it has now. A new one is only offered once every file of the old one has run out in browsers (keptMs), so that the two are never mixed.
const dateOf = async () => { const reply = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }), at = Date.parse(reply.headers.get('last-modified')); return reply.ok && Number.isFinite(at) ? { at, now: Date.parse(reply.headers.get('date')) || Date.now() } : null; };
export const isNewer = (mine, found, keptMs) => Boolean(found) && Number.isFinite(mine) && found.at > mine && found.now >= found.at + keptMs;

// canReload says whether nothing would be lost now. A game nobody is looking at opens the new version by itself. One in use is stopped by a window that can't be closed: the only way on is to refresh.
// What isn't online yet is waited for, but no longer than mostMs: it is kept in this browser too, and goes up after the refresh.
export function watchForNewer({ rules, canReload, read = dateOf, mine = Date.parse(document.lastModified), reload = () => location.reload() }) {
  let found = false, touched = false; const box = document.createElement('dialog'); box.className = 'away newer'; box.setAttribute('aria-labelledby', 'newer-title'); box.setAttribute('aria-describedby', 'newer-text');
  const typed = () => { touched = true; }; addEventListener('input', typed, true); addEventListener('hashchange', () => { touched = false; });
  const alone = () => { if (found && document.hidden && !touched && !document.querySelector('dialog[open]:not(.newer)') && canReload()) reload(); };
  const show = () => {
    found = true; box.innerHTML = '<header><h2 id="newer-title">New Update Released</h2><p id="newer-text">Your game is outdated. Refresh to keep playing. Your airline is saved.</p></header><div><button type="button" class="button is-main">Refresh Now</button></div>';
    box.addEventListener('cancel', (e) => e.preventDefault()); box.addEventListener('close', () => { if (box.isConnected) box.showModal(); });
    box.querySelector('button').onclick = ({ currentTarget: b }) => { b.disabled = true; b.textContent = 'Refreshing'; const until = performance.now() + rules.mostMs, go = () => (canReload() || performance.now() > until ? reload() : setTimeout(go, rules.againMs)); go(); };
    document.body.append(box); box.showModal(); alone();
  };
  const look = async () => { if (found) { alone(); return; } try { if (isNewer(mine, await read(), rules.keptMs) && !found) show(); } catch { /* offline: the next look will do */ } };
  document.addEventListener('visibilitychange', () => (document.hidden ? alone() : look())); setInterval(look, rules.lookMs);
}
