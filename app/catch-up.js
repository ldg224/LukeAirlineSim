// Flying an airline a long way on, after days away or with the computer asleep, without the page freezing. It goes a stretch at a time and lets the screen draw in between.

// Gives the page a turn. A page nobody can see draws nothing, so it doesn't wait long for that.
const rest = (ms) => new Promise((done) => { globalThis.requestAnimationFrame?.(() => setTimeout(done)); setTimeout(done, ms); });

// Takes steps (inSteps in sim/live.js) to their end and gives back what they give. tell(moment) hears how far it has come before each rest. If still() says no after one, it stops and gives nothing.
export async function inTurns(steps, { ui, tell = () => {}, still = () => true }) {
  for (let since = performance.now();;) {
    const { done, value } = steps.next(); if (done) return value;
    if (performance.now() - since < ui.catchUpWorkMs || globalThis.document?.hidden) continue;
    tell(value); await rest(ui.catchUpWorkMs); if (!still()) return undefined; since = performance.now();
  }
}

// The window that says which day it has come to. It only opens if there is still a good part to go after a moment, so a short time away never flashes it.
export function catchingUp({ ui, from, until, day }) {
  const began = performance.now(); let box;
  return {
    tell(moment) {
      const share = (moment - from) / (until - from), past = performance.now() - began; if (!box && past / share - past < ui.catchUpShowMs) return;
      if (!box) {
        box = document.createElement('dialog'); box.className = 'away is-catching-up'; box.setAttribute('aria-labelledby', 'catching-up');
        box.innerHTML = '<header><h2 id="catching-up" tabindex="-1" autofocus>Catching Up</h2><p>Flying everything that was due while you were away.</p></header><div><span class="meter" role="progressbar" aria-label="How far along it is" aria-valuemin="0" aria-valuemax="100"><i style="--v:0"></i></span><b></b></div>';
        // Only the game takes it away.
        box.addEventListener('cancel', (e) => e.preventDefault()); box.addEventListener('close', () => { if (box.isConnected) box.showModal(); }); document.body.append(box); box.showModal();
      }
      const meter = box.querySelector('.meter'); meter.firstElementChild.style.setProperty('--v', share); meter.setAttribute('aria-valuenow', Math.round(share * 100)); meter.setAttribute('aria-valuetext', day(moment)); box.querySelector('b').textContent = day(moment);
    },
    close() { box?.remove(); },
  };
}
