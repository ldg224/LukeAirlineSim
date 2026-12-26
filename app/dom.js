// Small helpers for putting things on screen.
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`;
export const placeName = (airport) => airport.city || airport.name;

export function formats(locale, currency) {
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const one = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const signed = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 });
  const zoned = (options) => (ms, timeZone) => new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(ms);
  return {
    whole: (n) => whole.format(n), one: (n) => one.format(n), signed: (n) => signed.format(n), money: (n) => money.format(n),
    km: (n) => `${whole.format(n)} km`, m: (n) => `${whole.format(n)} m`, count: (n, single, many) => `${whole.format(n)} ${n === 1 ? single : many}`,
    time: zoned({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    day: zoned({ weekday: 'short', day: 'numeric', month: 'short' }),
    date: zoned({ day: 'numeric', month: 'long', year: 'numeric' }),
    hours: (h) => { const total = Math.round(h * 60); return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')} min`; },
  };
}

// A photo never appears without its photographer and licence.
export const photo = (p, cls = '', over = '') => `<figure class="photo ${cls}"><img src="${esc(p.file)}" alt="${esc(p.alt)}">${over}
  <figcaption>Photo: <a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.by)}</a>, <a href="${esc(p.licenceUrl)}" target="_blank" rel="noopener">${esc(p.licence)}</a>, ${esc(p.changes)}</figcaption></figure>`;
export const pageHead = (title, text, actions = '') => `<header class="card page-head"><div><h1>${title}</h1><p>${text}</p></div><div class="actions">${actions}</div></header>`;
