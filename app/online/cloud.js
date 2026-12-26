// Talks to Firebase: signing in, and keeping one airline for each account. Plain web requests, so there is no library to load.
import { squash, unsquash } from '../squash.js';

// kind says what the game should do about it: offline, busy, signed-out, changed (someone saved first), refused, wrong (the player can fix it) or broken.
export class CloudError extends Error { constructor(kind, message, code = '') { super(message); this.kind = kind; this.code = code; } }

const SAY = [
  [/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/, 'wrong', 'That email and password don’t match an account.'],
  [/USER_DISABLED/, 'signed-out', 'This account has been turned off. Ask the game’s owner about it.'],
  [/TOKEN_EXPIRED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN|MISSING_REFRESH_TOKEN|INVALID_ID_TOKEN|CREDENTIAL_TOO_OLD/, 'signed-out', 'You have been signed out. Sign in again to save online.'],
  [/TOO_MANY_ATTEMPTS|QUOTA_EXCEEDED|RESET_PASSWORD_EXCEED_LIMIT|RESOURCE_EXHAUSTED/, 'busy', 'Too many tries. Wait a few minutes, then try again.'],
  [/EXPIRED_OOB_CODE|INVALID_OOB_CODE/, 'wrong', 'This link has been used or has run out. Ask for a new one.'],
  [/WEAK_PASSWORD|PASSWORD_DOES_NOT_MEET/, 'wrong', 'That password is too short.'],
  [/EMAIL_EXISTS/, 'wrong', 'Another account already uses that email address.'],
  [/INVALID_EMAIL|INVALID_NEW_EMAIL|MISSING_EMAIL/, 'wrong', 'That email address doesn’t look right.'],
  [/ADMIN_ONLY_OPERATION|OPERATION_NOT_ALLOWED/, 'refused', 'This account can’t do that.'],
  [/PERMISSION_DENIED/, 'refused', 'The online store refused to open this airline.'],
];
const OFFLINE = 'The online service can’t be reached. Check your connection, then try again.';

export function makeCloud({ rules, now, fetch = globalThis.fetch.bind(globalThis), renewed = () => {} }) {
  let account = null, token = null;
  async function ask(url, options, waitMs = rules.waitMs) {
    let reply, body;
    try {
      // A small save still gets there if the page is closed while it is being sent. Browsers only allow that for small ones.
      reply = await fetch(url, { ...options, keepalive: String(options.body).length < rules.closingLetters, signal: AbortSignal.timeout(waitMs) }); body = await reply.json(); } catch { throw new CloudError(reply && !reply.ok ? 'busy' : 'offline', OFFLINE); }
    if (reply.ok) return body;
    const error = (Array.isArray(body) ? body[0] : body).error ?? {}, code = `${error.status ?? ''} ${error.message ?? ''}`, known = SAY.find(([words]) => words.test(code));
    if (known) throw new CloudError(known[1], known[2], code);
    throw new CloudError('broken', 'The online service had a problem. Try again in a few minutes.', code);
  }
  const post = (body, headers = {}) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const accounts = (what, body) => ask(`${rules.addresses.accounts}:${what}?key=${rules.key}`, post(body));
  const hold = (id, expiresIn) => { token = { id, until: now() + Number(expiresIn) * 1000 - rules.renewEarlyMs }; };

  async function idToken() {
    if (!account) throw new CloudError('signed-out', 'Sign in to save online.');
    if (token && now() < token.until) return token.id;
    const got = await ask(`${rules.addresses.tokens}?key=${rules.key}`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: account.refresh }) });
    hold(got.id_token, got.expires_in);
    if (got.refresh_token !== account.refresh) { account = { ...account, refresh: got.refresh_token }; renewed(account); }
    return token.id;
  }
  async function signIn(email, password) {
    const got = await accounts('signInWithPassword', { email: email.trim(), password, returnSecureToken: true });
    account = { uid: got.localId, email: got.email, refresh: got.refreshToken }; hold(got.idToken, got.expiresIn);
    return account;
  }
  // Anything that changes the account asks for the password again, because the browser may have been left open.
  const sure = async (password) => { await signIn(account.email, password); return token.id; };

  const docs = `projects/${rules.project}/databases/(default)/documents`, airline = (uid) => `${docs}/airlines/${uid}`, part = (uid, i) => `${airline(uid)}/parts/${i}`;
  async function store(what, body, waitMs) {
    const url = `${rules.addresses.store}/${docs}:${what}`, send = async () => ask(url, post(body, { Authorization: `Bearer ${await idToken()}` }), waitMs);
    // A key can be cancelled before it runs out. One new key is worth trying before giving up.
    try { return await send(); } catch (error) { if (!/UNAUTHENTICATED/.test(error.code)) throw error; token = null; return send(); }
  }
  const headOf = ({ fields: f, updateTime }) => ({ time: updateTime, name: f.name.stringValue, at: Number(f.at.integerValue), stamp: f.stamp.stringValue, root: f.root.stringValue, parts: Number(f.parts.integerValue) });
  const read = async (names, waitMs = rules.sendWaitMs) => new Map((await store('batchGet', { documents: names }, waitMs)).map((x) => [x.found?.name ?? x.missing, x.found ?? null]));
  // Every write says which copy it replaces, so a copy saved by another device in the meantime is never written over.
  const commit = async (writes) => {
    try { return await store('commit', { writes }, rules.sendWaitMs); } catch (error) { if (/FAILED_PRECONDITION|ALREADY_EXISTS|NOT_FOUND|ABORTED/.test(error.code)) throw new CloudError('changed', 'Another device saved first.', error.code); throw error; }
  };
  const still = (head) => ({ currentDocument: head ? { updateTime: head.time } : { exists: false } });
  const partsFrom = (uid, first, last) => Array.from({ length: Math.max(0, last - first) }, (_, i) => ({ delete: part(uid, first + i) }));

  return {
    use: (kept) => { account = kept; token = null; }, account: () => account, signIn,
    forgot: (email) => accounts('sendOobCode', { requestType: 'PASSWORD_RESET', email: email.trim() }),
    // The links in emails. finish does whatever the link was for, except a new password, which the player has to type.
    finish: (code) => accounts('update', { oobCode: code }),
    async newPassword(code, password) { const { email } = await accounts('resetPassword', { oobCode: code, newPassword: password }); return signIn(email, password); },
    async changePassword(old, next) {
      const got = await accounts('update', { idToken: await sure(old), password: next, returnSecureToken: true });
      account = { ...account, refresh: got.refreshToken }; hold(got.idToken, got.expiresIn); renewed(account);
    },
    async changeEmail(password, email) { await accounts('sendOobCode', { requestType: 'VERIFY_AND_CHANGE_EMAIL', idToken: await sure(password), newEmail: email.trim() }); },
    async deleteAccount(password) {
      const id = await sure(password), { uid } = account;
      await commit([{ delete: airline(uid) }, ...partsFrom(uid, 0, rules.mostParts)]);
      await accounts('delete', { idToken: id }); account = token = null;
    },
    // What is kept online, without fetching the save itself.
    async head(uid) { const found = (await read([airline(uid)], rules.waitMs)).get(airline(uid)); return found && headOf(found); },
    async load(uid, { parts }) {
      const names = [airline(uid), ...Array.from({ length: parts }, (_, i) => part(uid, i))], found = await read(names), head = found.get(names[0]) && headOf(found.get(names[0]));
      // Saved again since we looked: the caller looks again.
      if (!head || head.parts !== parts) throw new CloudError('changed', 'Another device saved first.');
      const pieces = names.slice(1).map((name) => found.get(name)?.fields);
      if (pieces.some((p) => p?.stamp.stringValue !== head.stamp)) throw new CloudError('broken', 'Your online airline is missing a part, so it was left alone.');
      return { head, text: await unsquash(pieces.map((p) => p.data.bytesValue).join('')) };
    },
    async save(uid, { text, name, at, stamp, root }, head) {
      const letters = await squash(text), count = Math.ceil(letters.length / rules.partLetters);
      if (count > rules.mostParts) throw new CloudError('refused', 'This airline is too big to save online. Download a backup in Settings.');
      const piece = (i) => letters.slice(i * rules.partLetters, (i + 1) * rules.partLetters), fields = { name: { stringValue: name }, at: { integerValue: String(at) }, stamp: { stringValue: stamp }, root: { stringValue: root }, parts: { integerValue: String(count) } };
      const done = await commit([{ update: { name: airline(uid), fields }, ...still(head) }, ...Array.from({ length: count }, (_, i) => ({ update: { name: part(uid, i), fields: { stamp: { stringValue: stamp }, data: { bytesValue: piece(i) } } } })), ...partsFrom(uid, count, head?.parts ?? 0)]);
      return { time: done.writeResults[0].updateTime ?? done.commitTime, parts: count };
    },
    async remove(uid, head) { if (head) await commit([{ delete: airline(uid), ...still(head) }, ...partsFrom(uid, 0, head.parts)]); return null; },
  };
}
