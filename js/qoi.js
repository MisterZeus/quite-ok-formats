// QOI: the encoder and decoder, written from the one-page specification at
// https://qoiformat.org/qoi-specification.pdf. No DOM, no dependencies.
//
// A picture is { w, h, channels, data }, with 4 bytes (red, green, blue, alpha)
// for each pixel in `data`, whatever `channels` says. With 3 channels, alpha is 255.

export const RUN = 0, SEEN = 1, TINY = 2, SMALL = 3, FULL = 4, ALPHA = 5;
/** Bytes that each kind of chunk takes. */
export const COST = [1, 1, 1, 2, 4, 5];
export const HEADER = 14, END = [0, 0, 0, 0, 0, 0, 0, 1];
const MAGIC = [0x71, 0x6f, 0x69, 0x66];  // "qoif"
const MOST_PIXELS = 4e8;  // the official code's limit

/** Which of the 64 places a colour goes in. */
export const placeOf = (r, g, b, a) => (r * 3 + g * 5 + b * 7 + a * 11) % 64;
/** The change from one byte to another, the short way round: -128 to 127. */
export const change = (from, to) => ((to - from) << 24) >> 24;

/** The cheapest way to store a change in colour, when the pixel can't be found any other way. */
export function kindOfChange(dr, dg, db) {
  if (dr >= -2 && dr <= 1 && dg >= -2 && dg <= 1 && db >= -2 && db <= 1) return TINY;
  const rg = dr - dg, bg = db - dg;
  return dg >= -32 && dg <= 31 && rg >= -8 && rg <= 7 && bg >= -8 && bg <= 7 ? SMALL : FULL;
}

/**
 * Make a QOI file. Returns { file, kinds, used, chunks }: `kinds` has the kind of chunk that covers
 * each pixel, `used` has the bytes that went to each kind, and `chunks` has [kind, first pixel, number of
 * pixels, first byte] for each one, in one flat list. Big pictures can do without that list.
 */
export function encode({ w, h, channels = 3, data }, listChunks = true) {
  const n = w * h, out = new Uint8Array(HEADER + n * (channels + 1) + END.length), kinds = new Uint8Array(n), used = [0, 0, 0, 0, 0, 0], chunks = [];
  const view = new DataView(out.buffer);
  out.set(MAGIC);
  view.setUint32(4, w);
  view.setUint32(8, h);
  out[12] = channels;
  out[13] = 0;  // sRGB
  const seen = new Uint8Array(64 * 4);
  let p = HEADER, run = 0, r = 0, g = 0, b = 0, a = 255;
  const chunk = (kind, i, many) => {
    used[kind] += COST[kind];
    if (listChunks) chunks.push(kind, i, many, p);
  };
  const endRun = i => {
    if (!run) return;
    chunk(RUN, i - run, run);
    out[p++] = 0xc0 | (run - 1);
    run = 0;
  };
  for (let i = 0, at = 0; i < n; i++, at += 4) {
    const R = data[at], G = data[at + 1], B = data[at + 2], A = channels === 4 ? data[at + 3] : 255;
    if (R === r && G === g && B === b && A === a) {
      run++;  // kinds[i] is already RUN
      if (run === 62) endRun(i + 1);
      continue;
    }
    endRun(i);
    const place = placeOf(R, G, B, A), s = place * 4;
    let kind;
    if (seen[s] === R && seen[s + 1] === G && seen[s + 2] === B && seen[s + 3] === A) {
      kind = SEEN;
      chunk(kind, i, 1);
      out[p++] = place;
    } else {
      seen[s] = R; seen[s + 1] = G; seen[s + 2] = B; seen[s + 3] = A;
      const dr = change(r, R), dg = change(g, G), db = change(b, B);
      // The red and blue changes are compared with green's as signed bytes, as in the official code.
      kind = A !== a ? ALPHA : kindOfChange(dr, dg, db);
      chunk(kind, i, 1);
      if (kind === TINY) out[p++] = 0x40 | (dr + 2) << 4 | (dg + 2) << 2 | (db + 2);
      else if (kind === SMALL) {
        out[p++] = 0x80 | (dg + 32);
        out[p++] = (dr - dg + 8) << 4 | (db - dg + 8);
      } else {
        out[p++] = kind === FULL ? 0xfe : 0xff;
        out[p++] = R; out[p++] = G; out[p++] = B;
        if (kind === ALPHA) out[p++] = A;
      }
    }
    kinds[i] = kind;
    r = R; g = G; b = B; a = A;
  }
  endRun(n);
  out.set(END, p);
  return { file: out.slice(0, p + END.length), kinds, used, chunks: Uint32Array.from(chunks) };
}

/**
 * Open a QOI file. Throws if it isn't one, or if it stops early. With `careless`, a file that
 * stops early is filled up with its last colour.
 */
export function decode(file, careless = false) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < HEADER + END.length || MAGIC.some((v, i) => file[i] !== v)) throw new Error("Not a QOI file");
  const w = view.getUint32(4), h = view.getUint32(8), channels = file[12], n = w * h;
  if (!n || n > MOST_PIXELS || (channels !== 3 && channels !== 4) || file[13] > 1) throw new Error("Not a proper QOI file");
  const end = file.length - END.length;
  if (!careless && n > (end - HEADER) * 62) throw new Error("The file stops early");  // before making room for it
  const data = new Uint8ClampedArray(n * 4), seen = new Uint8Array(64 * 4);
  let p = HEADER, run = 0, r = 0, g = 0, b = 0, a = 255;
  for (let at = 0; at < data.length; at += 4) {
    if (run) run--;
    else if (p >= end) {
      if (!careless) throw new Error("The file stops early");
      run = Infinity;
    } else {
      const v = file[p++], tag = v >> 6;
      if (v === 0xfe || v === 0xff) {
        r = file[p++]; g = file[p++]; b = file[p++];
        if (v === 0xff) a = file[p++];
      } else if (tag === 0) {
        const s = v * 4;
        r = seen[s]; g = seen[s + 1]; b = seen[s + 2]; a = seen[s + 3];
      } else if (tag === 1) {
        r = (r + (v >> 4 & 3) - 2) & 255; g = (g + (v >> 2 & 3) - 2) & 255; b = (b + (v & 3) - 2) & 255;
      } else if (tag === 2) {
        const dg = (v & 63) - 32, more = file[p++];
        r = (r + dg + (more >> 4) - 8) & 255; g = (g + dg) & 255; b = (b + dg + (more & 15) - 8) & 255;
      } else run = v & 63;
      const s = placeOf(r, g, b, a) * 4;
      seen[s] = r; seen[s + 1] = g; seen[s + 2] = b; seen[s + 3] = a;
    }
    data[at] = r; data[at + 1] = g; data[at + 2] = b; data[at + 3] = a;
  }
  return { w, h, channels, data };
}
