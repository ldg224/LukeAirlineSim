// Talks to Firebase: signing in, and keeping each account's airlines. Plain web requests, so there is no library to load.
import { squash, unsquash } from '../squash.js';
import { cut, nameOf } from './pieces.js';

// kind says what the game should do about it: offline, busy, limit (the free service has done all it does in a day), signed-out, changed (someone saved first), refused, wrong (the player can fix it) or broken.
export class CloudError extends Error { constructor(kind, message, code = '') { super(message); this.kind = kind; this.code = code; } }

const SAY = [
  [/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/, 'wrong', 'That email and password don’t match an account.'],
  [/USER_DISABLED/, 'signed-out', 'This account has been turned off. Ask the game’s owner about it.'],
  [/TOKEN_EXPIRED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN|MISSING_REFRESH_TOKEN|INVALID_ID_TOKEN|CREDENTIAL_TOO_OLD/, 'signed-out', 'You have been signed out. Sign in again to carry on.'],
  [/TOO_MANY_ATTEMPTS|QUOTA_EXCEEDED|RESET_PASSWORD_EXCEED_LIMIT|RESOURCE_EXHAUSTED/, 'busy', 'Too many tries. Wait a few minutes, then try again.'],
  [/EXPIRED_OOB_CODE|INVALID_OOB_CODE/, 'wrong', 'This link has been used or has run out. Ask for a new one.'],
  [/WEAK_PASSWORD|PASSWORD_DOES_NOT_MEET/, 'wrong', 'That password is too short.'],
  [/EMAIL_EXISTS/, 'wrong', 'Another account already uses that email address.'],
  [/INVALID_EMAIL|INVALID_NEW_EMAIL|MISSING_EMAIL/, 'wrong', 'That email address doesn’t look right.'],
  [/ADMIN_ONLY_OPERATION|OPERATION_NOT_ALLOWED/, 'refused', 'This account can’t do that.'],
  [/PERMISSION_DENIED/, 'refused', 'The online store refused to open this airline.'],
  [/UNAVAILABLE|DEADLINE_EXCEEDED|INTERNAL/, 'busy', 'The online service is having trouble. Try again in a moment.'],
];
const OFFLINE = 'The online service can’t be reached. Check your connection, then try again.';

// hear is told the store's own time with every answer (clock.js).
export function makeCloud({ rules, now, fetch = globalThis.fetch.bind(globalThis), renewed = () => {}, hear = () => {} }) {
  // have is every piece of the copy last fetched or saved, by name.
  let account = null, token = null, have = new Map();
  async function ask(url, options, waitMs = rules.waitMs) {
    let reply, body;
    try { reply = await fetch(url, { ...options, signal: AbortSignal.timeout(waitMs) }); body = await reply.json(); } catch { throw new CloudError(reply && !reply.ok ? 'busy' : 'offline', OFFLINE); }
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
  // A new account is signed in straight away.
  async function signUp(email, password) {
    const got = await accounts('signUp', { email: email.trim(), password, returnSecureToken: true });
    account = { uid: got.localId, email: got.email, refresh: got.refreshToken }; hold(got.idToken, got.expiresIn);
    return account;
  }
  // Anything that changes the account asks for the password again, because the browser may have been left open.
  const sure = async (password) => { await signIn(account.email, password); return token.id; };

  const player = (uid) => `${docs}/players/${uid}`, claimed = (name) => `${docs}/market/${name}`, named = (key) => `${docs}/names/${key}`, gated = (key) => `${docs}/gates/${key}`;
  const docs = `projects/${rules.project}/databases/(default)/documents`, airline = (uid) => `${docs}/airlines/${uid}`, part = (uid, i) => `${airline(uid)}/parts/${i}`;
  async function store(what, body, waitMs) {
    // A small save still gets there if the page is closed while it is being sent. Browsers only allow that for small ones.
    const url = `${rules.addresses.store}/${docs}:${what}`, send = async () => { const sent = post(body, { Authorization: `Bearer ${await idToken()}` }); const got = await ask(url, { ...sent, keepalive: what === 'commit' && sent.body.length < rules.closingLetters }, waitMs); hear(Array.isArray(got) ? got.findLast((x) => x.readTime)?.readTime : got.commitTime); return got; };
    // A key can be cancelled before it runs out. One new key is worth trying before giving up.
    try { return await send(); } catch (error) { if (/RESOURCE_EXHAUSTED/.test(error.code)) throw new CloudError('limit', 'Online saving has reached its free limit for today.', error.code); if (!/UNAUTHENTICATED/.test(error.code)) throw error; token = null; return send(); }
  }
  const headOf = ({ fields: f, updateTime }) => ({ time: updateTime, stamp: f.stamp.stringValue, root: f.root.stringValue, parts: f.parts.stringValue });
  // An airline's list of pieces, in order: the place each is kept in, and its name.
  const listed = (parts) => parts.split(' ').filter(Boolean).map((x) => { const [slot, name] = x.split(':'); return { slot: Number(slot), name }; }), dropAll = (uid, head) => [...new Set(listed(head?.parts ?? '').map(({ slot }) => slot))].map((slot) => ({ delete: part(uid, slot) }));
  const read = async (names, waitMs = rules.sendWaitMs) => new Map((await store('batchGet', { documents: names }, waitMs)).map((x) => [x.found?.name ?? x.missing, x.found ?? null]));
  // Every write says which copy it replaces, so a copy saved by another device in the meantime is never written over.
  const commit = async (writes, waitMs = rules.sendWaitMs) => {
    try { return await store('commit', { writes }, waitMs); } catch (error) { if (/FAILED_PRECONDITION|ALREADY_EXISTS|NOT_FOUND|ABORTED/.test(error.code)) throw new CloudError('changed', 'Another device saved first.', error.code); throw error; }
  };
  // Writes one thing down for an airline, unless it is written down already. Gives who has it.
  async function first(name, by) {
    try { await commit([{ update: { name, fields: { by: { stringValue: by } } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }], rules.waitMs); return by; } catch (error) {
      // The answer may have been lost on the way back, and the store refuses a second one in more than one way, so what is written there decides.
      const there = (await read([name], rules.waitMs)).get(name); if (there) return there.fields.by.stringValue; throw error;
    }
  }
  // Everything of one kind that is written down for a player's airlines, by its full name, and since when. ':' comes straight after the digits.
  const ofPlayer = async (kind, uid) => {
    const side = (op, value) => ({ fieldFilter: { field: { fieldPath: 'by' }, op, value: { stringValue: value } } });
    return (await store('runQuery', { structuredQuery: { from: [{ collectionId: kind }], where: { compositeFilter: { op: 'AND', filters: [side('GREATER_THAN_OR_EQUAL', `${uid}-`), side('LESS_THAN', `${uid}-:`)] } }, limit: rules.mostParts } })).filter((x) => x.document).map(({ document: d }) => ({ name: d.name, at: Date.parse(d.fields.at.timestampValue) }));
  };
  // Removes something written down for the player. The store refuses that for one that is gone already, or that somebody else has had since: either way it isn't the player's any more.
  async function drop(name, uid = account?.uid) {
    try { await commit([{ delete: name }], rules.waitMs); } catch (error) { if (!['refused', 'changed'].includes(error.kind)) throw error; if ((await read([name], rules.waitMs)).get(name)?.fields.by.stringValue.startsWith(`${uid}-`)) throw error; }
  }
  // Everything of one kind that was written down after a moment, oldest first. The store gives so many at a time, so it is asked until there are no more.
  async function after(kind, since, most) {
    const out = []; for (let from = since; ;) {
      const found = (await store('runQuery', { structuredQuery: { from: [{ collectionId: kind }], ...(from ? { where: { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN', value: { timestampValue: from } } } } : {}), orderBy: [{ field: { fieldPath: 'at' }, direction: 'ASCENDING' }], limit: most } })).filter((x) => x.document).map((x) => x.document);
      out.push(...found); if (found.length < most) return out; from = found.at(-1).fields.at.timestampValue;
    }
  }
  const contract = (slot) => `${docs}/agreements/${slot}`, moment = (ms) => ({ timestampValue: new Date(ms).toISOString() }), stamps = (names) => names.map((fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' }));
  // One contract as sim/agreements.js reads it, with its times as numbers.
  const contractOf = ({ name, fields: f, updateTime }) => { const text = (key) => f[key]?.stringValue, time = (key) => (f[key] ? Date.parse(f[key].timestampValue) : undefined); return { slot: name.split('/').at(-1), version: updateTime, state: text('state'), from: text('from'), to: text('to'), by: text('by'), text: text('terms') ?? '', made: time('made'), until: time('until'), over: time('over'), answered: time('answered'), notice: time('notice') }; };
  // One record about alliances: its text as it is, its times as numbers. stamp is when it was written, as the store says it.
  const allyOf = ({ name, fields: f, updateTime }) => ({ id: name.split('/').at(-1), version: updateTime, stamp: f.at.timestampValue, ...Object.fromEntries(Object.entries(f).map(([key, x]) => [key, x.stringValue ?? x.booleanValue ?? Date.parse(x.timestampValue)])) });
  const still = (head) => ({ currentDocument: head ? { updateTime: head.time } : { exists: false } });

  return {
    // The free allowance starts again at midnight where Firebase counts its days.
    limitEnds() { const at = now(), [hours, minutes] = new Intl.DateTimeFormat('en-GB', { timeZone: rules.limitZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at).split(':').map(Number); return at + ((24 - hours) * 60 - minutes) * 60 * 1000; },
    use: (kept) => { account = kept; token = null; }, account: () => account, signIn, signUp,
    forgot: (email) => accounts('sendOobCode', { requestType: 'PASSWORD_RESET', email: email.trim() }),
    // The links in emails. finish does whatever the link was for, except a new password, which the player has to type.
    finish: (code) => accounts('update', { oobCode: code }),
    async newPassword(code, password) { const { email } = await accounts('resetPassword', { oobCode: code, newPassword: password }); return signIn(email, password); },
    async changePassword(old, next) {
      const got = await accounts('update', { idToken: await sure(old), password: next, returnSecureToken: true });
      account = { ...account, refresh: got.refreshToken }; hold(got.idToken, got.expiresIn); renewed(account);
    },
    async changeEmail(password, email) { await accounts('sendOobCode', { requestType: 'VERIFY_AND_CHANGE_EMAIL', idToken: await sure(password), newEmail: email.trim() }); },
    // first is done once the password is known to be right, before anything goes.
    async deleteAccount(password, first = async () => {}) {
      const id = await sure(password), { uid } = account; await first();
      const head = await this.head(uid);
      if (head) await commit([{ delete: airline(uid), ...still(head) }, ...dropAll(uid, head)]);
      await commit([{ delete: player(uid) }]);
      const mine = (await Promise.all(['market', 'names', 'gates'].map((kind) => ofPlayer(kind, uid)))).flat(); if (mine.length) await commit(mine.map(({ name }) => ({ delete: name })));
      await accounts('delete', { idToken: id }); account = token = null; have = new Map();
    },
    // ---- The cards other players see (sim/players.js) ----
    // Everyone's, or only the ones sent since the last time: [{ player, at, text }]. A card that can't be read is left out.
    async cards(since, most) {
      return (await Promise.all((await after('players', since, most)).map(async (d) => { try { return { player: d.name.split('/').at(-1), at: d.fields.at.timestampValue, text: await unsquash(d.fields.data.bytesValue) }; } catch { return null; } }))).filter(Boolean);
    },
    // Puts up the player's own. The store writes down when.
    async sendCard(uid, text, mostLetters) {
      const data = await squash(text); if (data.length > mostLetters) throw new CloudError('refused', 'This airline is too big for others to see.');
      await commit([{ update: { name: player(uid), fields: { data: { bytesValue: data } } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }]);
    },
    // Takes it down, when the account has no airline.
    removeCard: (uid) => commit([{ delete: player(uid) }], rules.waitMs),
    // ---- Used aircraft that are taken (app/online/claims.js) ----
    claims: async (since, most) => (await after('market', since, most)).map((d) => ({ name: d.name.split('/').at(-1), by: d.fields.by.stringValue, at: d.fields.at.timestampValue })),
    // Writes one down for an airline, unless it is written down already. Gives who has it.
    claim: (name, by) => first(claimed(name), by),
    unclaim: (name) => drop(claimed(name)),
    // ---- Airline names and codes that are taken (app/online/names.js) ----
    claimNameFor: (key, by) => first(named(key), by), dropName: (key) => drop(named(key)),
    namesOf: async (uid) => (await ofPlayer('names', uid)).map(({ name, at }) => ({ key: name.slice(named('').length), at })),
    // ---- Contracts with other players (app/online/agreements.js) ----
    // Every one the player is in, whoever offered it.
    agreements: async (uid, most) => (await store('runQuery', { structuredQuery: { from: [{ collectionId: 'agreements' }], where: { fieldFilter: { field: { fieldPath: 'people' }, op: 'ARRAY_CONTAINS', value: { stringValue: uid } } }, limit: most } })).filter((x) => x.document).map(({ document: d }) => contractOf(d)),
    // Puts an offer in one of the player's places. version is the one there that it takes the place of, or null. The store writes down when.
    offerAgreement: ({ slot, version }, { from, to, text, until, over }) => commit([{ update: { name: contract(slot), fields: { from: { stringValue: from }, to: { stringValue: to }, people: { arrayValue: { values: [from, to].map((x) => ({ stringValue: x.split('-')[0] })) } }, state: { stringValue: 'offered' }, terms: { stringValue: text }, until: moment(until), over: moment(over) } }, updateTransforms: stamps(['made', 'at']), currentDocument: version ? { updateTime: version } : { exists: false } }], rules.waitMs),
    // Changes only what is given, and stamps the store's own time on the names in at.
    changeAgreement: ({ slot, version }, fields, at = []) => commit([{ update: { name: contract(slot), fields: Object.fromEntries(Object.entries(fields).map(([key, x]) => [key, { stringValue: x }])) }, updateMask: { fieldPaths: Object.keys(fields) }, updateTransforms: stamps([...at, 'at']), currentDocument: { updateTime: version } }], rules.waitMs),
    // Removes one that is over.
    dropAgreement: ({ slot, version }) => commit([{ delete: contract(slot), currentDocument: { updateTime: version } }], rules.waitMs),
    // ---- Alliances (app/online/alliances.js) ----
    // Records of one kind that were written after the one with this stamp, or every one: each as { id, version, stamp } with what it says, its times as numbers.
    allyNews: async (kind, since, most) => (await after(kind, since, most)).map(allyOf),
    allyInvites: async (field, value, most) => (await store('runQuery', { structuredQuery: { from: [{ collectionId: 'invites' }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } }, limit: most } })).filter((x) => x.document).map((x) => allyOf(x.document)),
    // Several changes that all happen or none does. set is what each record is to say, stamps the names that get the store's own time, and version the copy it is made from: null for a new one. whole replaces everything that was there, and drop removes it.
    allyChange: (list) => commit(list.map(({ kind, id, set, stamps: marks, version, whole, drop: gone }) => { const name = `${docs}/${kind}/${id}`; return gone ? { delete: name } : { update: { name, fields: Object.fromEntries(Object.entries(set).map(([key, x]) => [key, typeof x === 'boolean' ? { booleanValue: x } : x.time ? moment(x.time) : { stringValue: x }])) }, ...(version && !whole && { updateMask: { fieldPaths: Object.keys(set) } }), updateTransforms: stamps([...marks, 'at']), currentDocument: version ? { updateTime: version } : { exists: false } }; }), rules.waitMs),
    // ---- Airport gates that are rented (app/online/gates.js) ----
    claimGate: (key, by) => first(gated(key), by), dropGate: (key) => drop(gated(key)),
    gatesOf: async (uid) => (await ofPlayer('gates', uid)).map(({ name, at }) => ({ key: name.slice(gated('').length), at })),
    // What is kept online, without fetching the airlines themselves.
    async head(uid) { const found = (await read([airline(uid)], rules.waitMs)).get(airline(uid)); return found && headOf(found); },
    // Only fetches the pieces that aren't here already. whole fetches every one of them, to be sure of what is online.
    async load(uid, head, { whole = false, arrived = () => {} } = {}) {
      const list = listed(head.parts), missing = [...new Map(list.filter(({ name }) => whole || !have.has(name)).map((x) => [x.name, x])).values()], batches = Array.from({ length: Math.ceil(missing.length / rules.partsAtOnce) }, (_, i) => missing.slice(i * rules.partsAtOnce, (i + 1) * rules.partsAtOnce)), got = new Map(whole ? [] : have); let here = 0;
      // What has arrived is kept, so trying again after a lost connection carries on from there.
      // Only a few batches are asked for at once, so on a slow connection they come one after another and the player can see how far along it is.
      const waiting = [...batches], fetchOn = async () => { while (waiting.length) await fetchBatch(waiting.shift()); }, fetchBatch = async (batch) => { const found = await read(batch.map(({ slot }) => part(uid, slot)), rules.sendWaitMs * rules.batchesAtOnce); for (const { slot, name } of batch) { const data = found.get(part(uid, slot))?.fields.data.bytesValue, piece = data && await unsquash(data).catch(() => null); if (piece && await nameOf(piece, rules.pieces.nameLetters) === name) { got.set(name, piece); have.set(name, piece); } } arrived(here += batch.length, missing.length); };
      const done = await Promise.allSettled(Array.from({ length: rules.batchesAtOnce }, fetchOn));
      const failed = done.find((x) => x.status === 'rejected'); if (failed) throw failed.reason;
      if (list.some(({ name }) => !got.has(name))) throw (await this.head(uid))?.time === head.time ? new CloudError('broken', 'Your online airline is missing a piece, so it was left alone.') : new CloudError('changed', 'Another device saved first.');
      have = new Map(list.map(({ name }) => [name, got.get(name)])); return { head, text: list.map(({ name }) => got.get(name)).join('') };
    },
    // Sends only the pieces that aren't online yet, into places nothing needs any more. It all arrives together or not at all.
    async save(uid, { text, stamp, root }, head) {
      const named = new Map([...have].map(([n, piece]) => [piece, n])), pieces = cut(text, rules.pieces, have.values()), names = await Promise.all(pieces.map((piece) => named.get(piece) ?? nameOf(piece, rules.pieces.nameLetters))), slots = new Map(listed(head?.parts ?? '').map((x) => [x.name, x.slot])), needed = new Map(names.map((n, i) => [n, pieces[i]]));
      const fresh = [...needed.keys()].filter((n) => !slots.has(n)), free = [...slots].filter(([n]) => !needed.has(n)).map(([, slot]) => slot), taken = new Set(slots.values()); let next = 0;
      for (const n of fresh) { let slot = free.shift(); if (slot === undefined) { while (taken.has(next)) next++; slot = next; taken.add(slot); } slots.set(n, slot); }
      const data = await Promise.all(fresh.map((n) => squash(needed.get(n)))), letters = data.reduce((sum, x) => sum + x.length, 0);
      if (needed.size > rules.mostParts || letters > rules.mostLetters) throw new CloudError('refused', 'This airline is too big to save online. Download a backup in Settings.');
      const parts = names.map((n) => `${slots.get(n)}:${n}`).join(' '), fields = { stamp: { stringValue: stamp }, root: { stringValue: root }, parts: { stringValue: parts } };
      const done = await commit([{ update: { name: airline(uid), fields }, ...still(head) }, ...fresh.map((n, i) => ({ update: { name: part(uid, slots.get(n)), fields: { data: { bytesValue: data[i] } } } })), ...free.map((slot) => ({ delete: part(uid, slot) }))], rules.sendWaitMs + Math.round(letters / rules.slowestPerMs));
      have = needed; return { time: done.writeResults[0].updateTime ?? done.commitTime, parts };
    },
    async remove(uid, head) { if (head) await commit([{ delete: airline(uid), ...still(head) }, ...dropAll(uid, head)]); return null; },
  };
}
