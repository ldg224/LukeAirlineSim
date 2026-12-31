// While You Were Away: shown once when the game opens, and only if something happened while it was closed.
import { esc, placeName } from '../dom.js';
import { placesNow, tableSince } from '../../sim/race.js';
import { yourNote, yourZone } from '../your-time.js';

export function showAway({ world, save, fmt, fig, home, go }, report, since, now) {
  const city = (iata) => esc(placeName(world.airports.find((a) => a.iata === iata))), trip = (f) => `${esc(save.airline.iata)} ${esc(f.number)}, ${city(f.from)} to ${city(f.to)}`;
  const { best, worst, bills, empty } = report, paid = bills.reduce((total, b) => total - b.amount, 0), name = (b) => esc(world.bills.find((x) => x.id === b.bill).name);
  const day = 24 * 60 * 60 * 1000, when = now - since < world.settings.ui.lookBackDays * day ? fmt.weekday(since, yourZone()) : fmt.date(since, yourZone());
  const sum = (title, value) => `<div><dt>${title}</dt><dd>${fig(value)}</dd></div>`, row = (title, text, amount, bad = false) => `<li><span>${title}</span><b>${text}</b><em class="${bad ? 'bad' : ''}">${amount}</em></li>`;
  // A new table came out: the player's place in it, and how far that is from the week before.
  const table = tableSince(world, save, since, now) ? placesNow(world, save) : [], me = table.find((x) => x.own), moved = me?.moved, place = me ? row('Your Place', `${fmt.whole(me.place)} of ${fmt.whole(table.length)}`, Number.isFinite(moved) && moved ? `${moved > 0 ? 'Up' : 'Down'} ${fmt.whole(Math.abs(moved))}` : '', moved < 0) : '';
  const box = document.createElement('dialog');
  box.className = 'away'; box.setAttribute('aria-labelledby', 'away-title');
  box.innerHTML = `<header><h2 id="away-title" tabindex="-1" autofocus>While You Were Away</h2><p>${fmt.lastsFull(now - since)}, since ${fmt.time(since, yourZone())}${yourNote(fmt, since, home.zone)} on ${when}.</p></header>
    <dl>${sum('Flight Profit', fmt.money(report.profit))}${sum('Flights Landed', fmt.whole(report.landed))}${sum('Passengers Carried', fmt.whole(report.passengers))}</dl>
    <ul>${place}${best && best.profit > 0 ? row('Best Flight', trip(best), `Made ${fmt.money(best.profit)}`) : ''}${worst ? row('Went Wrong', trip(worst), `Left ${fmt.whole(worst.lateMinutes)} Min Late`, true) : ''}${empty.length ? row('Flown Empty', empty.length > 1 ? `${fmt.whole(empty.length)} Flights to Reach a Route` : trip(empty[0]), `Cost ${fmt.money(empty.reduce((total, f) => total - f.profit, 0))}`) : ''}${bills.length ? row(bills.length > 1 ? 'Bills Paid' : 'Bill Paid', [...new Set(bills.map(name))].join(', '), `Paid ${fmt.money(paid)}`) : ''}</ul>
    <form method="dialog"><button class="button is-main" value="go">Go to Dashboard</button></form>`;
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => { box.remove(); if (box.returnValue) go('#dashboard'); });
  document.body.append(box); box.showModal();
}
