// The parts the Alliance pages share.
import { esc, pageHead } from './dom.js';
import { DAY } from '../sim/clock.js';
import { playerAlliance } from '../sim/alliances.js';

export function allyParts(ctx) {
  const { world, fmt } = ctx, { allianceRules: rules } = world, days = (n) => fmt.count(Math.max(1, Math.ceil(n)), 'day', 'days');
  const WRONG = { have: 'You are already in an alliance.', theyHave: 'They are already in an alliance.', waiting: 'You have already asked to join one. Take that back first.', invited: 'You have already invited them.', asked: 'They have already asked to join. Say yes or no to them.', refused: 'They said no a short while ago. Ask again later.', shut: 'It isn’t taking requests now. Its leader can still invite you.', self: 'Another of your own airlines is in it. A player can have one airline in an alliance.', full: `An alliance can have ${fmt.whole(rules.mostMembers)} members at most, and everyone invited has a place kept.`, cash: 'There isn’t enough cash.', name: 'Give the alliance a name.', nameTaken: 'Another alliance has that name. Choose another one.', code: `The code needs at least ${fmt.whole(rules.codeLength[0])} letters or numbers.`, codeTaken: 'Another alliance has that code. Choose another one.', late: 'Something changed first. This is how it is now.' };
  // Sends one thing to the store. Nothing else on the page can be pressed until there is an answer, and said is what to say when it worked.
  let busy = false;
  async function send(root, said, what, ...given) {
    if (busy) return false; busy = true; root.inert = true; try { const { problem } = await ctx.alliances[what](...given); ctx.notice(problem ? WRONG[problem.kind] : said); return !problem; } catch (error) { if (!error.kind) console.error(error); ctx.notice(error.kind ? error.message : 'That didn’t work. Try again.'); return false; } finally { busy = false; root.inert = false; }
  }
  return {
    days, WRONG, send, left: (until) => days((until - ctx.now()) / DAY), mine: () => playerAlliance(world, ctx.save), book: () => ctx.save.alliance, me: ctx.save.alliance.me,
    none: (title) => `<div class="page pa-page">${pageHead(title)}<section class="card"><header class="card-head"><h2>You Aren’t in an Alliance</h2></header><p class="empty">Join one or start your own in the menu under Alliance, in Overview.</p></section></div>`,
    banner: (a, text) => { const logo = ctx.alliances?.logoOf(a.id); return `<header class="page-head ally-head" style="--c:${esc(a.colour)}">${logo ? `<img class="ally-logo" src="${esc(logo)}" alt="">` : ''}<div><h1>${esc(a.name)} <small>${esc(a.code)}</small></h1><p>${text}</p></div></header>`; },
    // The name, code, words and colour, for a new alliance or a change to one.
    form: (x) => { const { nameLength, mottoLength, colours, codeLength: [, most], aboutLength } = rules; return `<div class="pa-form"><div class="field"><label for="ally-name">Name</label><input id="ally-name" maxlength="${nameLength}" value="${esc(x.name)}" autocomplete="off"></div><div class="field"><label for="ally-code">Code</label><input id="ally-code" maxlength="${most}" value="${esc(x.code)}" autocomplete="off" spellcheck="false" placeholder="From the Name"></div><div class="field"><label for="ally-motto">Motto</label><input id="ally-motto" maxlength="${mottoLength}" value="${esc(x.motto)}" autocomplete="off"></div><div class="field ally-about"><label for="ally-about">Description</label><textarea id="ally-about" maxlength="${aboutLength}">${esc(x.about)}</textarea></div><fieldset class="ally-colours"><legend>Colour</legend>${colours.map((c, i) => `<label style="--c:${c}"><input type="radio" name="ally-colour" value="${c}" ${c === x.colour ? 'checked' : ''} aria-label="Colour ${fmt.whole(i + 1)}"></label>`).join('')}</fieldset></div>`; },
    read: (root) => ({ name: root.querySelector('#ally-name').value, motto: root.querySelector('#ally-motto').value, code: root.querySelector('#ally-code').value, about: root.querySelector('#ally-about').value, colour: root.querySelector('[name="ally-colour"]:checked').value }),
    // Draws again when something is heard from the others, but never over words that are being typed.
    hear: (root, draw) => { ctx.heard = () => { if (!root.contains(document.activeElement) || !document.activeElement.matches('input:not([type="radio"]):not([type="checkbox"]), textarea')) draw(); }; ctx.alliances?.look().catch((error) => ctx.notice(error.message)); },
  };
}
