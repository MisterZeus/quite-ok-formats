// Drawing helpers. Every chart asks `prepare` for a cleared canvas at the
// screen's own resolution, measured in CSS pixels. Cut down from Sound, Intact.

export function colours(element) {
  const style = getComputedStyle(element);
  const get = name => style.getPropertyValue(`--${name}`).trim();
  return { fg: get("fg"), bg: get("bg"), muted: get("muted"), line: get("line"), faint: get("faint"),
    accent: get("accent"), second: get("second"), third: get("third"), font: style.fontFamily };
}

export function prepare(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return [ctx, w, h];
}

/** A number as text, with commas and a proper minus sign. */
export const minus = v => v.toLocaleString("en-GB", { maximumFractionDigits: 3 }).replace("-", "\u2212");

export function text(ctx, c, words, x, y, align = "center", colour = c.muted, size = 12) {
  ctx.font = `${size}px ${c.font}`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(words, x, y);
}

/** Pixels as a canvas of their own, ready to be drawn at any size. */
export function bitmap({ w, h, data }) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
  return canvas;
}

/** Draw a picture to fill a chart. Little ones keep their square pixels. */
export function drawPicture(ctx, image, w, h) {
  ctx.imageSmoothingEnabled = image.width > 100;
  ctx.drawImage(image, 0, 0, w, h);
}

/** An outline that shows on any colour. */
export function outline(ctx, c, x, y, w, h) {
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#000";
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#fff";
  ctx.strokeRect(x, y, w, h);
}
