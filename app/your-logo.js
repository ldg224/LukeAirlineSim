// The player's own logo, wherever one is chosen: the start page, Settings, and the window that asks for it.
import { esc, icon } from './dom.js';
import { pixelsOf, smallPicture } from './pictures.js';
import { colourFor, mainColours } from '../sim/airline-colour.js';
import { airlineOf, airlinesIn } from '../sim/airlines.js';
import { airlinesNow } from '../sim/living.js';

// The one button that puts it off, wherever a logo is asked for.
export const LATER = 'Remind Me Next Visit';
export const uploadLogo = (has, kind = '') => `<label class="button ${kind}">${icon('upload')}${has ? 'Upload New Logo' : 'Upload Logo'}<input type="file" accept="image/*" class="only-read" data-logo></label>`;
// The colour for an airline with this logo. save is its save, if it has begun.
async function colourOfLogo(world, logo, save = null) { const others = save ? airlinesNow(world, save).map((id) => airlineOf(world, id)) : airlinesIn(world); return colourFor(world, mainColours(world, await pixelsOf(logo)), others.filter(Boolean).map((x) => x.colour)); }
// The logo just chosen in that button, small enough to keep, and the airline's colour with it, or null after saying what was wrong. Nothing at all if none was chosen.
export async function logoFrom({ world, notice, save }, input) {
  const [file] = input.files, { logoPx: px, logoMost: most, logoQuality: quality } = world.airlineRules; input.value = ''; if (!file) return undefined;
  const picture = await smallPicture(file, { px, most, quality }); if (!picture) { notice('That picture could not be used. Try a PNG or JPG.'); return null; } return { logo: picture, colour: await colourOfLogo(world, picture, save) };
}
// Gives the open airline a logo, or takes it away. Gives whether it was done.
export function keepLogo(ctx, made) {
  const { problem } = ctx.act('company', (_, all) => { const { logo, ...rest } = all.airline; all.airline = { ...rest, ...made }; }); if (problem) return false;
  ctx.notice(made ? 'Your logo has been saved.' : 'Your logo has been removed.'); return true;
}

// Asks a player whose airline has no logo for one, once each time the game is opened. It waits until any other window has been closed. done is told when there is one.
export function askForLogo(ctx, done) {
  const { save } = ctx; if (!save || save.airline.logo || save.loans?.closedAt) return;
  const open = document.querySelector('dialog[open]'); if (open) { open.addEventListener('close', () => setTimeout(() => askForLogo(ctx, done)), { once: true }); return; }
  const box = document.createElement('dialog'); box.className = 'away logo-ask'; box.setAttribute('aria-labelledby', 'logo-ask-title');
  box.innerHTML = `<header><h2 id="logo-ask-title" tabindex="-1" autofocus>Add Your Logo</h2><p>${esc(save.airline.name)} has no logo yet. Every player sees it beside your name. A square picture with a clear background looks best.</p></header>
    <form method="dialog">${uploadLogo(false, 'is-main')}<button class="button">${LATER}</button></form>`;
  box.querySelector('[data-logo]').onchange = async (e) => { const made = await logoFrom(ctx, e.target); if (made && box.isConnected && keepLogo(ctx, made)) { box.close(); done(); } };
  box.addEventListener('close', () => box.remove()); document.body.append(box); box.showModal();
}
