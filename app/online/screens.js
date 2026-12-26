// What a player sees before the game opens: signing in, a new password, and what to do when there are two copies of an airline.
import { esc, logo, photo, placeName } from '../dom.js';
import { showPrivacy } from './privacy.js';

const fieldFor = ({ id, label, type, auto, hint = '' }) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" autocomplete="${auto}" aria-describedby="${id}-hint">${hint ? `<p class="hint" id="${id}-hint">${hint}</p>` : ''}</div>`;
export const FIELDS = {
  email: { id: 'email', label: 'Email', type: 'email', auto: 'username' }, password: { id: 'password', label: 'Password', type: 'password', auto: 'current-password' },
  next: (least) => ({ id: 'next', label: 'New Password', type: 'password', auto: 'new-password', hint: `At least ${least} characters.` }), again: { id: 'again', label: 'New Password Again', type: 'password', auto: 'new-password' },
};
export const drawFields = (fields) => fields.map(fieldFor).join('');
// Says what is wrong with what has been typed, or nothing.
export function checkFields(values, least) {
  if ('email' in values && !/^\S+@\S+\.\S+$/.test(values.email.trim())) return ['email', 'Type your email address, such as name@example.com.'];
  if ('password' in values && !values.password) return ['password', 'Type your password.'];
  if ('next' in values && values.next.length < least) return ['next', `Use at least ${least} characters for the new password.`];
  if ('again' in values && values.again !== values.next) return ['again', 'The two new passwords are not the same.'];
  return null;
}
// Runs a form: checks it, shows what went wrong beside the button, and stops it being sent twice.
export function runForm(form, { least, send, done }) {
  const problem = form.querySelector('.problem'), button = form.querySelector('[type="submit"]'), words = button.textContent;
  form.onsubmit = async (e) => {
    e.preventDefault(); if (button.disabled) return;
    const values = Object.fromEntries(new FormData(form)), wrong = checkFields(values, least);
    for (const input of form.querySelectorAll('input')) input.setAttribute('aria-invalid', String(wrong?.[0] === input.id));
    problem.textContent = wrong?.[1] ?? ''; if (wrong) { form.querySelector(`#${wrong[0]}`).focus(); return; }
    button.disabled = true; button.textContent = form.dataset.busy;
    try { const got = await send(values); done(got, values); } catch (error) { if (!error.kind) console.error(error); problem.textContent = error.kind ? error.message : 'Something went wrong. Try again.'; } finally { button.disabled = false; button.textContent = words; }
  };
}

export function makeScreens(root, { world, fmt, rules, cloud, factsOf, download }) {
  const least = rules.passwordMin, name = world.settings.game.name;
  // One screen beside its photo, with the same look as starting an airline.
  function page({ title, lead, body, foot = '' }) {
    document.title = `${title} - ${name}`;
    root.innerHTML = `<main class="found">${photo(world.photos[rules.photo], 'found-photo')}<div class="found-form">${logo(name)}<h1 tabindex="-1">${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}${body}<p class="hint on-foot">${foot}<button type="button" class="text-button" data-privacy>Privacy</button></p></div></main>`;
    root.querySelector('[data-privacy]').onclick = showPrivacy; scrollTo(0, 0);
    return root.querySelector('.found-form');
  }
  const form = (fields, button, busy, foot = '') => `<form class="on-form" novalidate data-busy="${busy}">${drawFields(fields)}<p class="problem" role="alert"></p><p class="actions"><button type="submit" class="button is-main">${button}</button>${foot}</p></form>`;

  async function signIn({ said = '', email = '' } = {}) {
    const here = await factsOf();
    return new Promise((done) => {
      const box = page({ title: 'Sign In', lead: said || 'Your airline is kept in your account, so you can run it from any computer or phone.', foot: 'Accounts are given out by the game’s owner. ',
        body: `${here ? `<p class="on-note"><b>${esc(here.name)} ${here.many ? 'are' : 'is'} still in this browser.</b> Sign in and you can move ${here.many ? 'them' : 'it'} to your account. <button type="button" class="text-button" data-copy>Download a Backup</button></p>` : ''}${form([FIELDS.email, FIELDS.password], 'Sign In', 'Signing In', '<button type="button" class="text-button" data-forgot>Forgot Password?</button>')}` });
      const typed = box.querySelector('#email'); typed.value = email; (email ? box.querySelector('#password') : typed).focus();
      runForm(box.querySelector('form'), { least, send: ({ email: e, password }) => cloud.signIn(e, password), done });
      box.querySelector('[data-forgot]').onclick = () => forgot(typed.value).then(done);
      if (here) box.querySelector('[data-copy]').onclick = () => download(here);
    });
  }
  function forgot(email) {
    return new Promise((done) => {
      const back = (options) => signIn(options).then(done);
      const box = page({ title: 'Forgot Password', lead: 'Type your email address and we’ll send you a link to choose a new password.', body: form([FIELDS.email], 'Send the Link', 'Sending', '<button type="button" class="text-button" data-back>Back to Sign In</button>') });
      const typed = box.querySelector('#email'); typed.value = email; typed.focus(); box.querySelector('[data-back]').onclick = () => back({ email: typed.value });
      // The same words whether or not there is an account, so nobody can find out who has one.
      runForm(box.querySelector('form'), { least, send: ({ email: e }) => cloud.forgot(e), done: (_, v) => back({ email: v.email, said: `If ${esc(v.email.trim())} has an account, a link is on its way. Check your junk folder too.` }) });
    });
  }
  // Opened from the link in an email.
  const newPassword = (code) => new Promise((done) => {
    const box = page({ title: 'Choose a New Password', lead: '', body: form([FIELDS.next(least), FIELDS.again], 'Save Password', 'Saving', '<button type="button" class="text-button" data-back>Back to Sign In</button>') });
    box.querySelector('#next').focus(); box.querySelector('[data-back]').onclick = () => done(null);
    runForm(box.querySelector('form'), { least, send: ({ next }) => cloud.newPassword(code, next), done });
  });
  // The airline can't be opened yet, and starting another would only cause trouble.
  const blocked = (error, copy) => new Promise((done) => {
    const box = page({ title: 'Your Airline Is Not Open Yet', lead: `${esc(error.message)} Nothing has been lost.`, body: `<p class="actions"><button type="button" class="button is-main" data-pick="again">Try Again</button>${copy ? '<button type="button" class="button" data-copy>Download a Backup</button>' : ''}<button type="button" class="button" data-pick="out">Sign Out</button></p>` });
    box.onclick = (e) => { const b = e.target.closest('[data-pick]'); if (b) done(b.dataset.pick); else if (e.target.closest('[data-copy]')) download(copy); }; box.querySelector('h1').focus();
  });

  const card = (f, title, pick, button, look = '') => { const at = world.airports.find((a) => a.iata === f.home); return `<section class="on-copy"><h3>${title}</h3><p class="on-name"><b>${esc(f.name)}</b><span>${esc(f.iata)} · ${esc(placeName(at))} (${esc(at.iata)})</span></p>
    <dl><div><dt>Last Changed</dt><dd>${fmt.day(f.at, at.zone)}, ${fmt.time(f.at, at.zone)}</dd></div><div><dt>Cash</dt><dd>${fmt.money(f.cash)}</dd></div><div><dt>Aircraft</dt><dd>${fmt.whole(f.fleet)}</dd></div></dl>
    <p class="actions"><button type="button" class="button ${look}" data-pick="${pick}">${button}</button><button type="button" class="text-button" data-copy="${pick}">Download a Backup</button></p></section>`; };
  // Stays until the player has picked, because carrying on without an answer is how a copy gets lost.
  const choose = ({ title, lead, cards, copies, extra = '' }) => new Promise((done) => {
    const box = document.createElement('dialog'); box.className = 'away on-choose'; box.setAttribute('aria-labelledby', 'on-choose-title');
    box.innerHTML = `<header><h2 id="on-choose-title" tabindex="-1" autofocus>${title}</h2><p>${lead}</p></header><div class="on-copies" data-count="${cards.length}">${cards.join('')}</div>${extra}`;
    box.addEventListener('cancel', (e) => e.preventDefault()); box.addEventListener('close', () => { if (box.isConnected) box.showModal(); });
    box.onclick = (e) => { const b = e.target.closest('[data-pick]'), c = e.target.closest('[data-copy]'); if (c) download(copies[c.dataset.copy]); else if (b) { box.remove(); done(b.dataset.pick); } };
    document.body.append(box); box.showModal();
  });
  const two = (here, there) => choose({ title: `Two Copies of Your ${here.many || there.many ? 'Airlines' : 'Airline'}`, lead: 'Both have changed since they last matched. The one you don’t use is removed, so download it first if you may want it.', copies: { here, there }, cards: [card(here, 'In This Browser', 'here', 'Use This Copy'), card(there, 'In Your Account', 'there', 'Use This Copy')] });
  const removed = (here) => choose({ title: 'Removed on Another Device', lead: `${esc(here.name)} ${here.many ? 'were' : 'was'} removed from your account on another device, but ${here.many ? 'they are' : 'it is'} still in this browser.`, copies: { here }, cards: [card(here, 'In This Browser', 'here', here.many ? 'Keep These Airlines' : 'Keep This Airline')], extra: `<p class="on-extra"><button type="button" class="button is-bad" data-pick="there">Remove ${here.many ? 'Them' : 'It'} Here Too</button></p>` });
  const move = (here, there) => { const [one, it, goes, is, own] = here.many ? ['These', 'Them', 'They carry on exactly where they are, and you can open them', 'They', 'Leave Them'] : ['This One', 'It', 'It carries on exactly where it is, and you can open it', 'It', 'Leave It']; return there
    ? choose({ title: 'Which Do You Want?', lead: 'Your account already has something in it. If you use that, what is in this browser is kept aside until you sign out. If you use this browser’s instead, it takes the place of what is in your account.', copies: { here, there }, cards: [card(here, 'In This Browser', 'here', `Use ${one} Instead`), card(there, 'In Your Account', 'there', there.many ? 'Use These' : 'Use This One')] })
    : choose({ title: `Move ${esc(here.name)} to Your Account?`, lead: `${goes} anywhere you sign in.`, copies: { here }, cards: [card(here, 'In This Browser', 'here', `Move ${it} to My Account`, 'is-main')], extra: `<p class="on-extra"><span>Not yours? ${is} will be kept aside in this browser until you sign out.</span><button type="button" class="button" data-pick="there">${own} and Start My Own</button></p>` }); };
  return { signIn, newPassword, blocked, two, removed, move };
}
