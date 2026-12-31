// The player's own logo, wherever one is chosen: the start page, Settings, and the window that asks for it.
import { esc, icon } from './dom.js';
import { smallPicture } from './pictures.js';

// The one button that puts it off, wherever a logo is asked for.
export const LATER = 'Remind Me Next Visit';
export const uploadLogo = (has, kind = '') => `<label class="button ${kind}">${icon('upload')}${has ? 'Upload New Logo' : 'Upload Logo'}<input type="file" accept="image/*" class="only-read" data-logo></label>`;
// The picture just chosen in that button, small enough to keep, or null after saying what was wrong. Nothing at all if none was chosen.
export async function logoFrom({ world, notice }, input) {
  const [file] = input.files, { logoPx: px, logoMost: most, logoQuality: quality } = world.airlineRules; input.value = ''; if (!file) return undefined;
  const picture = await smallPicture(file, { px, most, quality }); if (!picture) notice('That picture could not be used. Try a PNG or JPG.'); return picture;
}
// Gives the open airline a logo, or takes it away. Gives whether it was done.
export function keepLogo(ctx, picture) {
  const { problem } = ctx.act('company', (_, all) => { const { logo, ...rest } = all.airline; all.airline = picture ? { ...rest, logo: picture } : rest; }); if (problem) return false;
  ctx.notice(picture ? 'Your logo has been saved.' : 'Your logo has been removed.'); return true;
}

// Asks a player whose airline has no logo for one, once each time the game is opened. It waits until any other window has been closed. done is told when there is one.
export function askForLogo(ctx, done) {
  const { save } = ctx; if (!save || save.airline.logo || save.loans?.closedAt) return;
  const open = document.querySelector('dialog[open]'); if (open) { open.addEventListener('close', () => setTimeout(() => askForLogo(ctx, done)), { once: true }); return; }
  const box = document.createElement('dialog'); box.className = 'away logo-ask'; box.setAttribute('aria-labelledby', 'logo-ask-title');
  box.innerHTML = `<header><h2 id="logo-ask-title" tabindex="-1" autofocus>Add Your Logo</h2><p>${esc(save.airline.name)} has no logo yet. Every player sees it beside your name. A square picture with a clear background looks best.</p></header>
    <form method="dialog">${uploadLogo(false, 'is-main')}<button class="button">${LATER}</button></form>`;
  box.querySelector('[data-logo]').onchange = async (e) => { const picture = await logoFrom(ctx, e.target); if (picture && box.isConnected && keepLogo(ctx, picture)) { box.close(); done(); } };
  box.addEventListener('close', () => box.remove()); document.body.append(box); box.showModal();
}
