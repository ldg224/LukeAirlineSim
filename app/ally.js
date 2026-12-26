// The parts the Alliance pages share.
import { esc, pageHead } from './dom.js';
import { localAt } from '../sim/clock.js';
import { daysSince } from '../sim/live.js';
import { playerAlliance } from '../sim/alliance.js';

export function allyParts(ctx) {
  const { world, fmt } = ctx, days = (n) => fmt.count(Math.max(1, n), 'day', 'days');
  const WRONG = { have: 'You are already in an alliance.', waiting: 'They are still thinking about it.', refused: 'They said no a short while ago. Ask again later.', needs: "Your airline isn't ready yet. See What They Look For.", cash: "There isn't enough cash.", name: 'Give the alliance a name.', code: `The code needs at least ${fmt.whole(world.allianceRules.codeLength[0])} letters or numbers.`, full: `An alliance can have ${fmt.whole(world.allianceRules.mostMembers)} members at most.`, asked: 'They have already asked to join. Say yes or no to them.', gone: 'They have stopped waiting for an answer.' };
  return {
    days, WRONG, day: () => localAt(ctx.now(), ctx.home.zone).day, today: () => daysSince(world, ctx.save, ctx.now()), mine: () => playerAlliance(world, ctx.save),
    none: (title) => `<div class="page pa-page">${pageHead(title)}<section class="card"><header class="card-head"><h2>You Aren't in an Alliance</h2></header><p class="empty">Join one or start your own in the menu under Alliance, in Overview.</p></section></div>`,
    banner: (a, text) => `<header class="page-head al-head" style="--c:${esc(a.colour)}">${a.logo ? `<img class="al-logo" src="${esc(a.logo)}" alt="">` : ''}<div><h1>${esc(a.name)}${a.code ? ` <small>${esc(a.code)}</small>` : ''}</h1><p>${text}</p></div></header>`,
    // The name, code, words and colour, for a new alliance or a change to one.
    form: (x) => { const { nameLength, mottoLength, colours, codeLength: [, most], aboutLength } = world.allianceRules; return `<div class="pa-form"><div class="field"><label for="al-name">Name</label><input id="al-name" maxlength="${nameLength}" value="${esc(x.name)}" autocomplete="off"></div><div class="field"><label for="al-code">Code</label><input id="al-code" maxlength="${most}" value="${esc(x.code)}" autocomplete="off" spellcheck="false" placeholder="From the Name"></div><div class="field"><label for="al-motto">Motto</label><input id="al-motto" maxlength="${mottoLength}" value="${esc(x.motto)}" autocomplete="off"></div><div class="field al-about"><label for="al-about">Description</label><textarea id="al-about" maxlength="${aboutLength}">${esc(x.about)}</textarea></div><fieldset class="al-colours"><legend>Colour</legend>${colours.map((c, i) => `<label style="--c:${c}"><input type="radio" name="al-colour" value="${c}" ${c === x.colour ? 'checked' : ''} aria-label="Colour ${fmt.whole(i + 1)}"></label>`).join('')}</fieldset></div>`; },
    read: (root) => ({ name: root.querySelector('#al-name').value, motto: root.querySelector('#al-motto').value, code: root.querySelector('#al-code').value, about: root.querySelector('#al-about').value, colour: root.querySelector('[name="al-colour"]:checked').value }),
  };
}
