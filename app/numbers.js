// Why a new flight can't have the number asked for, in words. found is from newNumberProblem in sim/network.js, or { why: 'same' } when two of them were given one number.
import { esc, icon, placeName } from './dom.js';
import { airportOf } from '../sim/demand.js';
import { numberProblem, renumber } from '../sim/network.js';

export function numberWrong({ world, save }, { why, n, leg }) {
  const city = (iata) => placeName(airportOf(world, iata)), { lowest, highest } = world.flying.numbers;
  if (why === 'used') return `${save.airline.iata} ${n} is taken. It flies from ${city(leg.from)} to ${city(leg.to)}.`;
  return why === 'same' ? 'Each flight needs a number of its own.' : why === 'empty' ? 'That number is kept for flights without passengers.' : `Choose a number from ${lowest} to ${highest}.`;
}

// Why a flight that already flies can't be given a number. The keys are what numberProblem in sim/network.js gives.
export const renumberWrong = ({ world, fmt }) => ({ range: `Use a whole number from ${fmt.whole(world.flying.numbers.lowest)} to ${world.flying.numbers.highest}.`, used: 'Another of your flights has that number.', empty: 'That number is kept for your empty flights.', flown: 'A flight with that number has already left today. Choose another, or try again tomorrow.' });

// A flight number with a pencil beside it, and the box to change it in. draw draws the page's list again. press, type, submit and key are given the page's events, and say whether they dealt with them.
export function numberEditor(ctx, { $, draw }) {
  const { world } = ctx, code = esc(ctx.save.airline.iata), wrong = renumberWrong(ctx); let naming = null; // { n, text } while a number is being changed.
  const wanted = () => (/^\d+$/.test(naming.text.trim()) ? Number(naming.text) : NaN), badName = () => { const p = numberProblem(world, ctx.save, naming.n, wanted()); return p ? wrong[p] : ''; };
  function name(n) { const was = naming?.n; naming = n === null ? null : { n, text: String(n) }; draw(); if (naming) $('#new-number')?.select(); else $(`[data-rename="${was}"]`)?.focus({ preventScroll: true }); }
  return {
    html: (n, to = `#flight-numbers/${n}`) => (naming?.n === n ? `<form class="net-edit" data-edit><label for="new-number">${code}<span class="only-read"> ${n}, new number</span></label><input id="new-number" inputmode="numeric" enterkeyhint="done" autocomplete="off" maxlength="${String(world.flying.numbers.highest).length}" value="${esc(naming.text)}" aria-describedby="edit-says"><button type="submit" class="button">Save</button><small id="edit-says" role="status">${badName()}</small></form>`
      : `<span class="net-name"><a href="${to}">${code} ${n}</a><button type="button" data-rename="${n}" aria-label="Change the number of ${code} ${n}">${icon('pencil')}</button></span>`),
    busy: () => Boolean(naming),
    // Pressing anywhere else leaves the number as it was.
    press(e) { const n = e.target.closest('[data-rename]')?.dataset.rename; if (n) { name(Number(n)); return true; } if (naming && !e.target.closest('[data-edit]')) name(null); return false; },
    type(e) { if (e.target.id !== 'new-number') return false; naming.text = e.target.value; const bad = badName(); e.target.setAttribute('aria-invalid', String(Boolean(bad))); $('#edit-says').textContent = bad; return true; },
    submit(e) {
      if (!e.target.matches('[data-edit]')) return; e.preventDefault(); const { n } = naming, to = wanted(); if (to === n) { name(null); return; } if (badName()) return;
      const done = renumber(ctx.save, n, to, ctx.now(), world); if (done.problem) { ctx.notice(wrong[done.problem]); return; }
      Object.assign(ctx.save, done.save); ctx.keep(); ctx.notice('Number changed. Everyone who has booked keeps their seat.'); ctx.redraw();
    },
    key(e) { if (e.key !== 'Escape' || !naming) return false; e.preventDefault(); name(null); return true; },
  };
}
