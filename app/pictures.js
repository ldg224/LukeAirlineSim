// A picture the player chose, made small enough to keep in the save: whole, in the middle of a clear square. null if the browser can't read it or it is still too big.
export async function smallPicture(file, { px, most, quality }) {
  const url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch { return null; } finally { URL.revokeObjectURL(url); }
  const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px }), scale = px / Math.max(img.naturalWidth, img.naturalHeight), w = img.naturalWidth * scale, h = img.naturalHeight * scale;
  canvas.getContext('2d').drawImage(img, (px - w) / 2, (px - h) / 2, w, h); const data = canvas.toDataURL('image/webp', quality); return data.length <= most ? data : null;
}
