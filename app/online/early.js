// Asks for the player's airlines while the rest of the game is still loading. On a slow phone fetching them is the longest wait, so it starts first. online.js carries on with what has come.
// It only does anything with accounts on, for someone who is signed in already. The page loads it ahead of main.js.
import { browser, read } from '../browser.js';
import { clock } from './clock.js';
import { makeCloud } from './cloud.js';

async function begin() {
  const rules = await read('config/online.json'); if (!rules.on || new URLSearchParams(location.search).has('mode')) return null;
  const key = rules.keys.account; let account = null; try { account = JSON.parse(browser.read(key)); } catch { /* online.js asks them to sign in */ } if (!account?.uid) return null;
  // The key and the airlines are in two places. Reaching the second while the first answers saves a moment.
  document.head.append(Object.assign(document.createElement('link'), { rel: 'preconnect', href: new URL(rules.addresses.store).origin, crossOrigin: '' }));
  const cloud = makeCloud({ rules, now: clock.now, hear: clock.hear, renewed: (next) => browser.write(key, JSON.stringify(next)) }); cloud.use(account); let hear = () => {}, last = null;
  const coming = (async () => { const head = await cloud.head(account.uid); if (head) await cloud.load(account.uid, head, { arrived: (...n) => { last = n; hear(...n); } }); })();
  // Nobody may be listening yet when it fails. Whoever waits for it still hears why.
  coming.catch(() => {}); return { cloud, uid: account.uid, coming, listen(tell) { hear = tell; if (last) tell(...last); } };
}
export const early = globalThis.document ? begin().catch(() => null) : null;
