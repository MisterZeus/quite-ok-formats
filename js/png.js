// Just enough PNG to compare with, and to open and save pictures without a canvas, which some browsers
// don't let a page read exactly. The browser's own DEFLATE does the squeezing. Written from
// https://www.w3.org/TR/png-3/.

const SIGN = [137, 80, 78, 71, 13, 10, 26, 10];
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (bytes, from, to) => { let c = -1; for (let i = from; i < to; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const breath = () => new Promise(r => setTimeout(r));

export const canSqueeze = () => typeof CompressionStream !== "undefined";

/** Bytes through the browser's own DEFLATE. */
export async function deflate(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
}

const join = parts => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
function chunk(name, body) {
  const out = new Uint8Array(body.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(body, 8);
  view.setUint32(8 + body.length, crc(out, 4, 8 + body.length));
  return out;
}
function header(w, h, depth, type) {
  const out = new Uint8Array(13), view = new DataView(out.buffer);
  view.setUint32(0, w);
  view.setUint32(4, h);
  out[8] = depth; out[9] = type;
  return chunk("IHDR", out);
}

const paeth = (a, b, c) => { const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c); return x <= y && x <= z ? a : y <= z ? b : c; };
/** PNG's five ways to guess a byte, from the ones to the left (a), above (b), and above left (c). */
const guess = (way, a, b, c) => (way === 0 ? 0 : way === 1 ? a : way === 2 ? b : way === 3 ? (a + b) >> 1 : paeth(a, b, c));

/** Each row with whichever guess leaves the smallest mistakes: what most encoders do. */
async function filtered({ w, h, channels, data }) {
  const wide = w * channels, out = new Uint8Array((wide + 1) * h), tries = Array.from({ length: 5 }, () => new Uint8Array(wide));
  let above = new Uint8Array(wide), row = new Uint8Array(wide);
  for (let y = 0; y < h; y++) {
    for (let x = 0, i = 0, at = y * w * 4; x < w; x++, at += 4) for (let k = 0; k < channels; k++) row[i++] = data[at + k];
    let best = 0, least = Infinity;
    for (let way = 0; way < 5; way++) {
      const to = tries[way];
      let sum = 0;
      for (let i = 0; i < wide && sum < least; i++) {
        const left = i >= channels, v = to[i] = row[i] - guess(way, left ? row[i - channels] : 0, above[i], left ? above[i - channels] : 0);
        sum += Math.abs((v << 24) >> 24);
      }
      if (sum < least) { least = sum; best = way; }
    }
    out[y * (wide + 1)] = best;
    out.set(tries[best], y * (wide + 1) + 1);
    [above, row] = [row, above];
    if (w * (y + 1) % 250000 < w) await breath();
  }
  return out;
}

/** With 256 colours or fewer, a list of them, and a small number for each pixel. */
function listed({ w, h, channels, data }) {
  if (channels !== 3) return null;
  const list = new Map(), pixels = new Uint32Array(data.buffer, data.byteOffset, w * h), index = new Uint8Array(w * h);
  for (let i = 0; i < pixels.length; i++) {
    let n = list.get(pixels[i]);
    if (n === undefined) { if (list.size === 256) return null; list.set(pixels[i], n = list.size); }
    index[i] = n;
  }
  const depth = list.size <= 2 ? 1 : list.size <= 4 ? 2 : list.size <= 16 ? 4 : 8, wide = Math.ceil((w * depth) / 8), rows = new Uint8Array((wide + 1) * h);
  index.forEach((n, i) => { const x = i % w; rows[Math.floor(i / w) * (wide + 1) + 1 + Math.floor((x * depth) / 8)] |= n << (8 - depth - (x * depth) % 8); });
  const colours = new Uint8Array(list.size * 3), whole = new Uint8Array(Uint32Array.from(list.keys()).buffer);
  for (let i = 0; i < list.size; i++) colours.set(whole.subarray(i * 4, i * 4 + 3), i * 3);
  return { depth, rows, colours };
}

/** Make a PNG file, the smaller of the two ways. */
export async function encode(picture) {
  const { w, h, channels } = picture, few = listed(picture), end = chunk("IEND", new Uint8Array(0));
  const full = join([SIGN, header(w, h, 8, channels === 4 ? 6 : 2), chunk("IDAT", await deflate(await filtered(picture))), end]);
  if (!few) return full;
  const small = join([SIGN, header(w, h, few.depth, 3), chunk("PLTE", few.colours), chunk("IDAT", await deflate(few.rows)), end]);
  return small.length < full.length ? small : full;
}

const PER_PIXEL = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/**
 * Open a PNG file exactly. Gives null for the rarer kinds (interlaced, 16-bit, or with one see-through
 * colour) and for more than `most` pixels, which are left to the browser. Throws if the file is broken.
 */
export async function decode(file, most = Infinity) {
  if (SIGN.some((v, i) => file[i] !== v)) throw new Error("Not a PNG file");
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength), body = [], name = at => String.fromCharCode(...file.subarray(at, at + 4));
  let w, h, depth, type, colours, solid;
  for (let at = 8; at + 12 <= file.length;) {
    const length = view.getUint32(at), kind = name(at + 4), from = at + 8;
    if (from + length + 4 > file.length) throw new Error("The file stops early");
    if (kind === "IHDR") {
      w = view.getUint32(from); h = view.getUint32(from + 4); depth = file[from + 8]; type = file[from + 9];
      if (file[from + 12] || depth > 8 || (depth < 8 && type !== 3 && type !== 0) || !PER_PIXEL[type] || w * h > most) return null;
    } else if (kind === "PLTE") colours = file.subarray(from, from + length);
    else if (kind === "tRNS") { if (type !== 3) return null; solid = file.subarray(from, from + length); }
    else if (kind === "acTL") return null;  // it moves
    else if (kind === "IDAT") body.push(file.subarray(from, from + length));
    else if (kind === "IEND") break;
    at = from + length + 4;
  }
  if (!w || !h || !body.length || (type === 3 && !colours)) throw new Error("Not a proper PNG file");
  const wide = Math.ceil((w * depth * PER_PIXEL[type]) / 8), step = Math.max(1, (depth * PER_PIXEL[type]) >> 3), raw = await inflate(body, (wide + 1) * h);
  const data = new Uint8ClampedArray(w * h * 4), nothing = new Uint8Array(wide), stretch = 255 / (2 ** depth - 1);
  let above = nothing, seeThrough = false;
  for (let y = 0, to = 0; y < h; y++) {
    const from = y * (wide + 1), way = raw[from], row = raw.subarray(from + 1, from + 1 + wide);
    if (way > 4) throw new Error("Not a proper PNG file");
    if (way) for (let i = 0; i < wide; i++) row[i] += guess(way, i >= step ? row[i - step] : 0, above[i], i >= step ? above[i - step] : 0);
    above = row;
    for (let x = 0; x < w; x++, to += 4) {
      if (type === 2 || type === 6) {
        const i = x * step;
        data[to] = row[i]; data[to + 1] = row[i + 1]; data[to + 2] = row[i + 2]; data[to + 3] = type === 6 ? row[i + 3] : 255;
      } else if (type === 4) {
        data[to] = data[to + 1] = data[to + 2] = row[x * 2];
        data[to + 3] = row[x * 2 + 1];
      } else {
        const n = row[(x * depth) >> 3] >> (8 - depth - (x * depth) % 8) & (2 ** depth - 1);
        for (let k = 0; k < 3; k++) data[to + k] = type === 3 ? colours[n * 3 + k] : n * stretch;
        data[to + 3] = type === 3 ? solid?.[n] ?? 255 : 255;
      }
      seeThrough ||= data[to + 3] < 255;
    }
    if (w * (y + 1) % 500000 < w) await breath();
  }
  return { w, h, channels: seeThrough ? 4 : 3, data };
}

/** Undo DEFLATE. Stops at the size the picture needs, however much more there is. */
async function inflate(parts, size) {
  const out = new Uint8Array(size), reader = new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  let at = 0;
  while (at < size) {
    const { done, value } = await reader.read();
    if (done) throw new Error("The file stops early");
    out.set(value.subarray(0, size - at), at);
    at += value.length;
  }
  reader.cancel().catch(() => {});
  return out;
}
