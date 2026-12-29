// Notices that a newer version of the game has been published while this one is open. Without it a game left open stays on old rules for days, and tells the other players things in an old way.
// The page's own date says which version this is, and the site is asked for the date it has now. A new one is only offered once every file of the old one has run out in browsers (keptMs), so that the two are never mixed.
const dateOf = async () => { const reply = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }), at = Date.parse(reply.headers.get('last-modified')); return reply.ok && Number.isFinite(at) ? { at, now: Date.parse(reply.headers.get('date')) || Date.now() } : null; };
export const isNewer = (mine, found, keptMs) => Boolean(found) && Number.isFinite(mine) && found.at > mine && found.now >= found.at + keptMs;

// canReload says whether nothing would be lost now. A game nobody is looking at opens the new version by itself, and one in use only offers it.
export function watchForNewer({ rules, canReload, read = dateOf, mine = Date.parse(document.lastModified), reload = () => location.reload() }) {
  let found = false, touched = false; const box = document.createElement('div'); box.className = 'newer'; box.setAttribute('role', 'status');
  const typed = () => { touched = true; }; addEventListener('input', typed, true); addEventListener('hashchange', () => { touched = false; });
  const alone = () => { if (found && document.hidden && !touched && !document.querySelector('dialog[open]') && canReload()) reload(); };
  const show = () => { found = true; if (!box.isConnected) { document.body.append(box); box.innerHTML = '<p><b>New Version Ready</b><span>Update to stay in step with the other players.</span></p><button type="button" class="button is-main">Update Now</button>'; box.querySelector('button').onclick = (e) => { e.currentTarget.disabled = true; const go = () => (canReload() ? reload() : setTimeout(go, rules.againMs)); go(); }; } alone(); };
  const look = async () => { if (found) { alone(); return; } try { if (isNewer(mine, await read(), rules.keptMs)) show(); } catch { /* offline: the next look will do */ } };
  document.addEventListener('visibilitychange', () => (document.hidden ? alone() : look())); setInterval(look, rules.lookMs);
}
