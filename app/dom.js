// Small helpers for putting things on screen.
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`;
export const logo = (name) => `<svg class="logo" role="img" aria-label="${esc(name)}"><use href="assets/logo.svg#full"/></svg>`;
export const placeName = (airport) => airport.city || airport.name;
// A small label, such as a flight's status.
export const pill = (text, look = '', mark = '') => `<span class="pill ${look}"><span>${mark ? icon(mark) : ''}${text}</span></span>`;

export function formats(locale, currency, shortMoney) {
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const one = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const signed = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 });
  const change = new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0, signDisplay: 'exceptZero' });
  const short = new Intl.NumberFormat(locale, { style: 'currency', currency, ...shortMoney });
  const exact = new Intl.NumberFormat(locale, { style: 'currency', currency });
  const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const rate = new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const minutes = (ms) => Math.max(0, Math.round(ms / (60 * 1000)));
  const count = (n, single, many) => `${whole.format(n)} ${n === 1 ? single : many}`;
  const lasts = (ms) => { const all = minutes(ms), h = Math.floor(all / 60); return h ? `${h} h ${String(all % 60).padStart(2, '0')} min` : `${all} min`; };
  // Setting up a clock is slow, so each time zone's is kept.
  const zoned = (options) => { const made = new Map(); return (ms, timeZone) => { if (!made.has(timeZone)) made.set(timeZone, new Intl.DateTimeFormat(locale, { ...options, timeZone })); return made.get(timeZone).format(ms); }; };
  return {
    whole: (n) => whole.format(n), one: (n) => one.format(n), signed: (n) => signed.format(n), money: (n) => money.format(n),
    // Small amounts for one passenger: cents under a dollar, then dollars and cents.
    cents: (n) => (Math.round(Math.abs(n) * 100) < 100 ? `${whole.format(Math.round(n * 100))}c` : exact.format(n)),
    km: (n) => `${whole.format(n)} km`, m: (n) => `${whole.format(n)} m`, count,
    change: (n) => change.format(n), short: (n) => short.format(n), percent: (n) => share.format(n), rate: (n) => rate.format(n),
    // How long something takes, in brief for tables and in full for sentences.
    lasts,
    lastsFull: (ms) => { const all = minutes(ms), d = Math.floor(all / (24 * 60)), h = Math.floor(all / 60) % 24, m = all % 60; return [d && count(d, 'day', 'days'), h && count(h, 'hour', 'hours'), !d && m && count(m, 'minute', 'minutes')].filter(Boolean).join(' '); },
    time: zoned({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    weekday: zoned({ weekday: 'long' }), dayName: zoned({ weekday: 'short' }),
    day: zoned({ weekday: 'short', day: 'numeric', month: 'short' }), shortDay: zoned({ day: 'numeric', month: 'short' }),
    date: zoned({ day: 'numeric', month: 'long', year: 'numeric' }),
    hours: (h) => lasts(h * 60 * 60 * 1000),
  };
}

// A photo never appears without its photographer and licence.
export const photo = (p, cls = '', over = '') => `<figure class="photo ${cls}" style="--focus:${esc(p.focus ?? 'center')}"><img src="${esc(p.file)}" alt="${esc(p.alt)}">${over}
  <figcaption>${p.shows ? `${esc(p.shows)}. ` : ''}Photo: <a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.by)}</a>, <a href="${esc(p.licenceUrl)}" target="_blank" rel="noopener">${esc(p.licence)}</a>, ${esc(p.changes)}</figcaption></figure>`;
// The way back: a small link above the title, with the name of the page it goes to.
export const backTo = (href, name) => `<p class="crumb"><a href="${href}">${icon('arrow-left')}${name}</a></p>`;
// back: [href, name], for a page opened from another.
export const pageHead = (title, text = '', actions = '', back = null) => `<header class="page-head"><div>${back ? backTo(...back) : ''}<h1>${title}</h1>${text ? `<p>${text}</p>` : ''}</div><div class="actions">${actions}</div></header>`;
// A whole page with nothing in it yet: what will be here, and how to start.
export const nothingYet = (title, text) => `<section class="card"><header class="card-head"><h2>${title}</h2></header><p class="empty">${text}</p></section>`;
// Under a long list: Show More, and how many are showing. Nothing once they all are.
export const listMore = (fmt, shown, all, value = '') => (all > shown ? `<p class="list-more"><button type="button" class="button" data-more="${value}">Show More</button><span class="dim">${fmt.whole(shown)} of ${fmt.whole(all)}</span></p>` : '');
// A flight number as people write it: two letters for the airline, a space, then the figures.
export const spaced = (number) => String(number).replace(/(^|, )(..)(?=\d)/g, '$1$2 '), flightNumber = (number) => spaced(esc(number));
// What a change does to a normal week's profit, said so it can't be read as the profit itself. by is already rounded, and before is the week's profit as it is.
export function profitChange(fmt, by, before, step, then = 'after') {
  const was = Math.round(before / step) * step, say = (v) => (v < 0 ? `a ${fmt.money(-v)} loss` : fmt.money(v));
  return { label: by ? `${by < 0 ? 'Less' : 'More'} Profit a Week Than Now` : 'Profit a Week', figure: by ? fmt.money(Math.abs(by)) : 'No Change', both: by ? `${say(was)} now, ${say(was + by)} ${then}` : `${say(was)} now` };
}
