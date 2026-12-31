// A picture the player chose, made small enough to keep in the save: whole, in the middle of a clear square. null if the browser can't read it or it is still too big.
export async function smallPicture(file, { px, most, quality }) {
  const url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch { return null; } finally { URL.revokeObjectURL(url); }
  const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px }), scale = px / Math.max(img.naturalWidth, img.naturalHeight), w = img.naturalWidth * scale, h = img.naturalHeight * scale;
  canvas.getContext('2d').drawImage(img, (px - w) / 2, (px - h) / 2, w, h); const data = canvas.toDataURL('image/webp', quality); return data.length <= most ? data : null;
}
// The same for a wide picture: it fills the whole shape, and what is outside it is trimmed. colour is what is behind it if the browser can only write a JPG.
export async function widePicture(file, { w, h, most, qualities }, colour) {
  const url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch { return null; } finally { URL.revokeObjectURL(url); }
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = canvas.getContext('2d'), scale = Math.max(w / img.naturalWidth, h / img.naturalHeight), draw = () => c.drawImage(img, (w - img.naturalWidth * scale) / 2, (h - img.naturalHeight * scale) / 2, img.naturalWidth * scale, img.naturalHeight * scale); draw();
  const kind = canvas.toDataURL('image/webp').startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg'; if (kind === 'image/jpeg') { c.fillStyle = colour; c.fillRect(0, 0, w, h); draw(); }
  for (const quality of qualities) { const data = canvas.toDataURL(kind, quality); if (data.length <= most) return data; }
  return null;
}
// Every dot of a picture the game made: red, green, blue and how solid, one after another.
export async function pixelsOf(data) { const img = new Image(); img.src = data; await img.decode(); const { naturalWidth: width, naturalHeight: height } = img, c = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d'); c.drawImage(img, 0, 0); return c.getImageData(0, 0, width, height).data; }
