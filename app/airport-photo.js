// A still satellite picture of a whole airport, filling the node it is given. A map you can move is on the airport's Gates part.
import { esc } from './dom.js';
import { flatX, flatY } from './gatemap.js';

// highM is how many metres of ground fit from top to bottom. onFail runs if no picture comes: no internet, or the month's free amount is used up.
export function airportPhoto(node, { place, highM, satellite, earthM, label, onFail }) {
  const around = earthM * Math.cos((place.lat * Math.PI) / 180), centre = [flatX(place.lon), flatY(place.lat)]; let wide = 0, came = 0;
  node.innerHTML = `<div role="img" aria-label="${esc(label)}"></div><a class="gate-logo" href="${esc(satellite.home)}" target="_blank" rel="noopener"><img src="${esc(satellite.logo)}" alt="${esc(satellite.name)}"></a><a class="port-photo-by" href="${esc(satellite.creditPage)}" target="_blank" rel="noopener">${esc(satellite.credit)}</a>`;
  const photos = node.firstElementChild;
  function draw() {
    const w = node.clientWidth, h = node.clientHeight; if (!w || w === wide) return; wide = w;
    const px = h / highM, z = Math.min(satellite.closest, Math.max(0, Math.round(Math.log2((around * px) / satellite.tilePx)))), many = 2 ** z, side = (around * px) / many, first = (at, half) => Math.floor(at * many - half / side), last = (at, half) => Math.floor(at * many + half / side); let left = 0;
    photos.replaceChildren(); came = 0;
    for (let i = first(centre[0], w / 2); i <= last(centre[0], w / 2); i++) for (let j = first(centre[1], h / 2); j <= last(centre[1], h / 2); j++) {
      const img = new Image(), done = () => { left -= 1; if (!left && !came && img.isConnected) { watch.disconnect(); onFail(); } }; left += 1; img.alt = ''; img.draggable = false;
      img.onload = () => { came += 1; img.dataset.ready = ''; done(); }; img.onerror = done;
      img.style.cssText = `width:${side + 1}px;height:${side + 1}px;transform:translate(${(i - centre[0] * many) * side + w / 2}px,${(j - centre[1] * many) * side + h / 2}px)`;
      img.src = satellite.pictures.replace('{z}', z).replace('{x}', ((i % many) + many) % many).replace('{y}', j).replace('{key}', satellite.key); photos.append(img);
    }
  }
  const watch = new ResizeObserver(draw); watch.observe(node); return () => watch.disconnect();
}
