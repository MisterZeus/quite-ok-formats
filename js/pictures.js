// The pictures. Drawn ones are worked out pixel by pixel, and photos are QOI files that
// our own decoder opens. Nothing is ever read back from a canvas: some browsers slightly
// change what a page reads, to stop it being used to track people, and here every pixel counts.

import { decode } from "./qoi.js";
import { random } from "./random.js";
export { random };

const COMMONS = "https://commons.wikimedia.org/wiki/File:";

export const PICTURES = {
  little: { label: "Little landscape", make: () => landscape(40, 30) },
  tinyfox: { label: "Little fox", make: async () => shrink(await getPicture("fox"), 40, 30) },
  landscape: { label: "Drawn landscape", make: () => landscape(480, 360) },
  fox: { label: "Fox", file: "photos/fox.qoi", credit: "Lissa Haggblom, U.S. Fish and Wildlife Service", page: `${COMMONS}Red_fox_furbearing_mammal.jpg` },
  sea: { label: "Sea at sunset", file: "photos/sea.qoi", credit: "Michael Van Woert, NOAA", page: `${COMMONS}Sunset_over_the_Ross_Sea_-_NOAA.jpg` },
  mountains: { label: "Mountains", file: "photos/mountains.qoi", credit: "Tim Rains, National Park Service", page: `${COMMONS}Mountain_Range_-_Sunset.jpg` },
  dither: { label: "Fox in black and white dots", make: async () => dither(await getPicture("fox")) },
  blend: { label: "Smooth blend", make: blend },
  noise: { label: "Noise", make: noise },
  balloon: { label: "Balloon, with soft edges", make: () => balloon(true) },
  cutout: { label: "Balloon, with hard edges", make: () => balloon(false) },
};

const cache = new Map();

/** One of PICTURES, as { w, h, channels, data }. */
export function getPicture(name) {
  if (!cache.has(name)) {
    const { make, file } = PICTURES[name];
    const job = make ? Promise.resolve().then(make) : fetch(file).then(async r => {
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      return decode(new Uint8Array(await r.arrayBuffer()));
    });
    job.catch(() => cache.delete(name));  // let a failed download be tried again
    cache.set(name, job);
  }
  return cache.get(name);
}

/** Make a picture from a function that gives [red, green, blue] for each pixel. */
function paint(w, h, f) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const [r, g, b] = f(x, y);
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
    }
  }
  return { w, h, channels: 3, data };
}

/** Flat sky, a sun, two hills and a house. The near hill's shade changes gently from side to side. */
export function landscape(w, h) {
  const sky = [[112, 176, 222], [146, 196, 228], [188, 217, 230], [240, 222, 190]];
  return paint(w, h, (px, py) => {
    const x = (px + 0.5) / w * 4 / 3, y = (py + 0.5) / h;  // y runs from 0 to 1, and x from 0 to 1.33
    const near = 0.76 + 0.05 * Math.sin(x * 4 + 0.6), far = 0.58 + 0.09 * Math.sin(x * 5.2 + 2);
    if (x > 0.84 && x < 1.1 && y > 0.6 && y < 0.8) {  // the house
      if (x > 0.94 && x < 1 && y > 0.69) return [92, 58, 44];
      if (((x > 0.87 && x < 0.915) || (x > 1.025 && x < 1.07)) && y > 0.65 && y < 0.72) return [255, 226, 130];
      return [236, 228, 214];
    }
    if (y > 0.47 && y <= 0.6 && Math.abs(x - 0.97) < (y - 0.47) * 1.25) return [186, 74, 58];
    if (y > near) {
      const s = Math.round(7 * Math.sin(x * 9) + 26 * (y - near));
      return [92 + s, 148 + s, 74 + s];
    }
    if (y > far) return [70, 122, 104];
    if ((x - 0.36) ** 2 + (y - 0.27) ** 2 < 0.0121) return [255, 206, 84];
    return sky[Math.min(3, Math.floor(y / 0.17))];
  });
}

/** Average blocks of pixels, to make a small copy. */
function shrink(picture, w, h) {
  return paint(w, h, (x, y) => {
    const x0 = Math.floor(x * picture.w / w), x1 = Math.floor((x + 1) * picture.w / w), y0 = Math.floor(y * picture.h / h), y1 = Math.floor((y + 1) * picture.h / h);
    const sum = [0, 0, 0];
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) for (let k = 0; k < 3; k++) sum[k] += picture.data[(v * picture.w + u) * 4 + k];
    return sum.map(s => s / ((x1 - x0) * (y1 - y0)));
  });
}

/** Black and white dots, placed by an 8 by 8 pattern (ordered dither). */
function dither({ w, h, data }) {
  const bayer = (x, y) => { let v = 0; for (let k = 0; k < 3; k++) v = v * 4 + ((((x ^ y) >> k) & 1) * 2 + ((y >> k) & 1)); return (v + 0.5) / 64; };
  return paint(w, h, (x, y) => {
    const i = (y * w + x) * 4, light = (0.2126 * data[i] ** 2.2 + 0.7152 * data[i + 1] ** 2.2 + 0.0722 * data[i + 2] ** 2.2) / 255 ** 2.2;
    const v = Math.min(1, light * 1.6) > bayer(x & 7, y & 7) ? 255 : 0;
    return [v, v, v];
  });
}

/** Every pixel is slightly different from the last, in both directions. */
function blend() {
  return paint(480, 360, (x, y) => [40 + 200 * x / 479, 70 + 110 * y / 359, 210 - 130 * x / 479]);
}

/** A cut-out balloon behind a thin cloud, on nothing at all. Soft edges are partly see-through. */
function balloon(soft) {
  const w = 60, h = 45, data = new Uint8ClampedArray(w * h * 4), fine = 4;
  const at = (x, y) => {  // the colour at a point, or nothing
    const dx = x - 30, dy = y - 17;
    if (y > 38 && y < 42 && Math.abs(dx) < 3.2) return [122, 78, 46];
    if (dx * dx + dy * dy < 196 || (dy > 0 && dy < 19 && Math.abs(dx) < 14 - dy * 0.6)) return Math.floor((dx / Math.sqrt(1.02 - Math.min(1, dy * dy / 260)) + 60) / 5) % 2 ? [222, 74, 62] : [250, 214, 120];
    if (dy > 0 && y < 39 && Math.abs(Math.abs(dx) - 2.6) < 0.5) return [70, 60, 56];
    return null;
  };
  const inCloud = (x, y) => [[12, 30, 5], [19, 27.5, 7], [27, 30, 5.5]].some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 < r * r) && y < 32;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      let there = 0, colour = null, cloud = 0;
      for (let k = 0; k < fine * fine; k++) {
        const u = x + (k % fine + 0.5) / fine, v = y + (Math.floor(k / fine) + 0.5) / fine, found = at(u, v);
        if (found) { there++; colour ??= found; }
        cloud += inCloud(u, v);
      }
      let a = there / fine / fine, c = cloud / fine / fine * 0.7;
      if (!soft) { a = a >= 0.5 ? 1 : 0; c = c >= 0.35 ? 0.7 : 0; }
      const all = c + a * (1 - c);  // the cloud is in front
      if (all) for (let k = 0; k < 3; k++) data[i + k] = (255 * c + (colour?.[k] ?? 0) * a * (1 - c)) / all;
      data[i + 3] = 255 * all;
    }
  }
  return { w, h, channels: 4, data };
}

function noise() {
  const next = random(7), v = () => Math.floor(next() * 256);
  return paint(480, 360, () => [v(), v(), v()]);
}
