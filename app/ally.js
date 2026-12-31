// The parts the Alliance pages share.
import { esc, icon, pageHead, pill } from './dom.js';
import { smallPicture, widePicture } from './pictures.js';
import { DAY } from '../sim/clock.js';
import { needsFor, playerAlliance } from '../sim/alliances.js';

// How an alliance is shown wherever it is named: its own logo and banner, or its code and colour until it has them. art is for pictures that aren't in the store yet.
export function allyLooks(ctx) {
  const artOf = (a) => ctx.alliances?.artOf(a.id) ?? {};
  const badge = (a, art = artOf(a)) => (art.logo ? `<img class="ally-badge" src="${esc(art.logo)}" alt="">` : `<span class="ally-badge is-plain" style="--c:${esc(a.colour)}; --n:${Math.max(a.code.length, 2)}" aria-hidden="true">${esc(a.code)}</span>`);
  const strip = (a, art = artOf(a)) => `<div class="ally-banner" style="--c:${esc(a.colour)}">${art.banner ? `<img src="${esc(art.banner)}" alt="">` : ''}</div>`;
  // Its banner, with its logo and name under it. after goes below, inside the same card.
  const cover = (a, { text = '', name = esc(a.name), tag = 'h1', back = '', side = '', after = '', art = artOf(a) } = {}) => `<section class="card ally-cover">${strip(a, art)}<header>${badge(a, art)}<div>${back}<${tag}>${name} <small>${esc(a.code)}</small></${tag}>${text ? `<p>${text}</p>` : ''}</div>${side}</header>${after}</section>`;
  // A requirement in words, and how one airline is doing with it.
  const { world, fmt } = ctx, checkOf = (x) => world.allianceRules.needs.checks.find((c) => c.id === x.check), needWords = (x) => (x.own ? esc(x.own) : checkOf(x).say[x.least === 1 ? 0 : 1].replace('{n}', fmt.whole(x.least)));
  const needPill = (x) => (x.met === null ? pill('Not Known Yet') : pill(x.met ? 'Met' : 'Not Met', x.met ? 'is-good' : 'is-bad', x.met ? 'check' : 'x')), needHas = (x) => (x.check && x.has !== null ? checkOf(x).has.replace('{n}', fmt.whole(x.has)) : '');
  // The list for somebody who isn't a member. Its leader judges the ones in their own words, so those say nothing yet.
  const needList = (a, id) => `<ul class="ally-asks">${needsFor(world, ctx.save, a, id, ctx.now()).map((x) => `<li><span>${needWords(x)}${needHas(x) ? `<small>${needHas(x)}</small>` : ''}</span>${x.own ? '' : needPill(x)}</li>`).join('')}</ul>`;
  return { artOf, badge, strip, cover, needWords, needPill, needHas, needList };
}
export function allyParts(ctx) {
  const looks = allyLooks(ctx), { world, fmt } = ctx, { allianceRules: rules } = world, days = (n) => fmt.count(Math.max(1, Math.ceil(n)), 'day', 'days');
  const WRONG = { have: 'You are already in an alliance.', theyHave: 'They are already in an alliance.', waiting: 'You have already asked to join one. Take that back first.', invited: 'You have already invited them.', asked: 'They have already asked to join. Say yes or no to them.', refused: 'They said no a short while ago. Ask again later.', shut: 'It isn’t taking requests now. Its leader can still invite you.', self: 'Another of your own airlines is in it. A player can have one airline in an alliance.', full: `An alliance can have ${fmt.whole(rules.mostMembers)} members at most, and everyone invited has a place kept.`, cash: 'There isn’t enough cash.', name: 'Give the alliance a name.', nameTaken: 'Another alliance has that name. Choose another one.', code: `The code needs at least ${fmt.whole(rules.codeLength[0])} letters or numbers.`, long: 'That is too much to keep. Shorten the description or a requirement.', codeTaken: 'Another alliance has that code. Choose another one.', sharing: 'You already have a codeshare with them.', shareWaiting: 'There is already an offer between you. Answer it or take it back first.', notAlly: 'They aren’t in your alliance.', terms: 'Choose a commission from the list.', most: 'You have too many offers and contracts open. End one first.', late: 'Something changed first. This is how it is now.' };
  // Sends one thing to the store. Nothing else on the page can be pressed until there is an answer, and said is what to say when it worked.
  let busy = false;
  async function send(root, said, what, ...given) {
    if (busy) return false; busy = true; root.inert = true; try { const { problem } = await (ctx.alliances[what] ? ctx.alliances : ctx.agreements)[what](...given); ctx.notice(problem ? WRONG[problem.kind] : said); return !problem; } catch (error) { if (!error.kind) console.error(error); ctx.notice(error.kind ? error.message : 'That didn’t work. Try again.'); return false; } finally { busy = false; root.inert = false; }
  }
  return {
    days, WRONG, send, left: (until) => days((until - ctx.now()) / DAY), mine: () => playerAlliance(world, ctx.save), book: () => ctx.save.alliance, me: ctx.save.alliance.me,
    none: (title) => `<div class="page pa-page">${pageHead(title)}<section class="card"><header class="card-head"><h2>You Aren’t in an Alliance</h2></header><p class="empty">Join one or start your own in the menu under Alliance, in Overview.</p></section></div>`,
    ...looks, banner: (a, text) => looks.cover(a, { text }),
    // The name, code and words, for a new alliance or a change to one.
    form: (x) => { const { nameLength, mottoLength, codeLength: [, most], aboutLength } = rules; return `<div class="pa-form"><div class="field"><label for="ally-name">Name</label><input id="ally-name" maxlength="${nameLength}" value="${esc(x.name)}" autocomplete="off"></div><div class="field"><label for="ally-code">Code</label><input id="ally-code" maxlength="${most}" value="${esc(x.code)}" autocomplete="off" spellcheck="false" placeholder="From the Name"></div><div class="field"><label for="ally-motto">Motto</label><input id="ally-motto" maxlength="${mottoLength}" value="${esc(x.motto)}" autocomplete="off"></div><div class="field ally-about"><label for="ally-about">Description</label><textarea id="ally-about" maxlength="${aboutLength}">${esc(x.about)}</textarea></div></div>`; },
    // Its banner, logo and colour. pictureFrom gives what was chosen, as { banner } or { logo }, or null after saying what was wrong.
    branding: ({ colour }, { logo, banner }) => { const { banner: size, colours } = rules, row = (what, name, note, has) => `<li><span><b>${name}</b><small>${note}</small></span><span class="ally-buttons"><label class="button">${icon('upload')}${has ? 'Change' : 'Add'} ${name}<input type="file" accept="image/*" class="only-read" data-picture="${what}"></label>${has ? `<button type="button" class="button" data-no-picture="${what}">Remove ${name}</button>` : ''}</span></li>`; return `<ul class="pa-list ally-branding">${row('banner', 'Banner', `A wide picture, ${fmt.whole(size.w)} by ${fmt.whole(size.h)}. The edges of any other shape are trimmed.`, banner)}${row('logo', 'Logo', 'A square picture with a clear background looks best.', logo)}<li><span><b>Colour</b><small>Stands in for a banner or logo you haven’t added.</small></span><fieldset class="ally-colours"><legend class="only-read">Colour</legend>${colours.map((c, i) => `<label style="--c:${c}"><input type="radio" name="ally-colour" value="${c}" ${c === colour ? 'checked' : ''} aria-label="Colour ${fmt.whole(i + 1)}"></label>`).join('')}</fieldset></li></ul>`; },
    async pictureFrom(input, colour) { const [file] = input.files, what = input.dataset.picture, { logoPx: px, logoMost: most, logoQuality: quality } = world.airlineRules; input.value = ''; if (!file) return null; const made = await (what === 'banner' ? widePicture(file, rules.banner, colour) : smallPicture(file, { px, most, quality })); if (!made) ctx.notice('That picture could not be used. Try a PNG or JPG.'); return made && { [what]: made }; },
    read: (root) => ({ name: root.querySelector('#ally-name').value, motto: root.querySelector('#ally-motto').value, code: root.querySelector('#ally-code').value, about: root.querySelector('#ally-about').value }),
    // Draws again when something is heard from the others, but never over words that are being typed.
    hear: (root, draw) => { ctx.heard = () => { if (!root.contains(document.activeElement) || !document.activeElement.matches('input:not([type="radio"]):not([type="checkbox"]), textarea')) draw(); }; Promise.all([ctx.alliances, ctx.agreements].map((x) => x?.look())).catch((error) => ctx.notice(error.message)); },
  };
}
