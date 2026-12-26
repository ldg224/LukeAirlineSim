// Your Account: what is saved online, and everything the player can do about their account. Settings shows it as a block.
import { esc } from '../dom.js';
import { FIELDS, drawFields, runForm } from './screens.js';
import { showPrivacy } from './privacy.js';

export function drawCard(root, { online, rules, fmt, zone, notice, download }) {
  const least = rules.passwordMin, passwordNow = { ...FIELDS.password, label: 'Current Password' };
  const tasks = {
    email: { button: 'Change Email', fields: [{ ...FIELDS.email, label: 'New Email', auto: 'email' }, passwordNow], send: 'Send the Link', busy: 'Sending', lead: 'We’ll email a link to the new address. It changes once you open the link, then you sign in with it.',
      run: (v) => online.cloud.changeEmail(v.password, v.email), done: (_, v) => { shut(); notice(`A link is on its way to ${v.email.trim()}.`); } },
    password: { button: 'Change Password', fields: [passwordNow, FIELDS.next(least), FIELDS.again], send: 'Save Password', busy: 'Saving', lead: 'Your other devices will need to sign in again.',
      run: (v) => online.cloud.changePassword(v.password, v.next), done: () => { shut(); notice('Password changed.'); } },
    out: { button: 'Sign Out', send: 'Sign Out', busy: 'Saving Your Airline', fields: [], lead: '', run: () => online.signOut(), done: () => {} },
    gone: { button: 'Delete Account', bad: true, fields: [passwordNow], send: 'Delete My Account and Airline', busy: 'Deleting', lead: 'This removes your account and your airline for good, online and in this browser. Only a backup can bring the airline back.', copy: true,
      run: (v) => online.deleteAccount(v.password), done: () => {} },
  };
  const status = () => {
    const { problem, waiting, sentAt, email } = online.state(), line = root.querySelector('[data-status]'); if (!line) return;
    root.querySelector('[data-email]').textContent = email;
    line.textContent = problem ? problem : waiting ? 'Saving online now.' : sentAt ? `Saved online at ${fmt.time(sentAt, zone())}, ${fmt.day(sentAt, zone())}.` : 'Your airline is saved online as you play.';
    line.classList.toggle('bad', Boolean(problem)); root.querySelector('[data-ended]').hidden = !online.state().ended;
  };
  const place = () => root.querySelector('[data-task]');
  function shut(back) { place().innerHTML = `<p class="actions">${Object.entries(tasks).map(([id, t]) => `<button type="button" class="button${t.bad ? ' is-bad' : ''}" data-open="${id}">${t.button}</button>`).join('')}</p>`; if (back) place().querySelector(`[data-open="${back}"]`).focus(); }
  function open(id) {
    const t = tasks[id];
    place().innerHTML = `<form class="on-form" novalidate data-busy="${t.busy}"><h3>${t.button}</h3>${t.lead ? `<p class="lead">${t.lead}</p>` : ''}<input class="only-read" type="text" autocomplete="username" value="${esc(online.state().email)}" tabindex="-1" aria-hidden="true" readonly>${drawFields(t.fields)}<p class="problem" role="alert"></p><p class="actions"><button type="submit" class="button${t.bad ? ' is-bad' : ''}">${t.send}</button>${t.copy && download ? '<button type="button" class="button" data-copy>Download Backup</button>' : ''}<button type="button" class="button" data-back="${id}">Cancel</button></p></form>`;
    runForm(place().querySelector('form'), { least, send: t.run, done: t.done }); place().querySelector('.field input')?.focus();
  }
  root.innerHTML = `<h2>Your Account</h2><p class="on-who"><b data-email></b></p><p class="lead" data-status role="status"></p><p class="actions on-again" data-ended hidden><button type="button" class="button" data-again>Sign In Again</button></p><div data-task></div><p class="hint"><button type="button" class="text-button" data-privacy>Privacy</button></p>`;
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open === 'out') { b.disabled = true; b.textContent = tasks.out.busy; tasks.out.run(); } else if (b.dataset.open) open(b.dataset.open); else if (b.dataset.back) shut(b.dataset.back);
    else if ('copy' in b.dataset) download(); else if ('privacy' in b.dataset) showPrivacy(); else if ('again' in b.dataset) online.signInAgain();
  });
  shut(); status(); return online.watch(status);
}
