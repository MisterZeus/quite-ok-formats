// QOA: the encoder and decoder, written from the one-page specification at
// https://qoaformat.org/qoa-specification.pdf. No DOM, no dependencies.
//
// A sound is { rate, channels }, where each channel holds whole numbers from -32768 to 32767.
// The encoder makes the choices that the official one does, so that the files come out the same.
// The official code uses 32-bit sums, which can overflow with extreme sounds. Math.imul and | 0 do the same.

export const SLICE = 20;          // samples in a slice
export const FRAME = 256 * SLICE; // samples in a frame, for each channel
export const SCALES = Array.from({ length: 16 }, (_, s) => Math.round((s + 1) ** 2.75));
/** What the eight choices stand for, before scaling. Even ones are up, and odd ones down. */
export const STEPS = [0.75, -0.75, 2.5, -2.5, 4.5, -4.5, 7, -7];
/** The change in height that each choice means, for each scale. Halves round away from nought. */
export const CHOICES = SCALES.map(s => STEPS.map(v => Math.sign(v) * Math.round(Math.abs(s * v))));
const PICK = [7, 7, 7, 5, 5, 3, 3, 1, 0, 0, 2, 2, 4, 4, 6, 6, 6];  // for a miss of -8 to 8 scales
const ONE_OVER = SCALES.map(s => Math.floor((65536 + s - 1) / s));
const FLAT = CHOICES.flat(), MAGIC = 0x716f6166;  // "qoaf"
const MOST_CHANNELS = 8;

const within = v => (v < -32768 ? -32768 : v > 32767 ? 32767 : v);

/** The state that guesses are made from: the last four samples, then four weights. Newest last. */
export const START = [0, 0, 0, 0, 0, 0, -8192, 16384];

export const guess = s => (Math.imul(s[4], s[0]) + Math.imul(s[5], s[1]) + Math.imul(s[6], s[2]) + Math.imul(s[7], s[3])) >> 13;

/** Nudge each weight by a sixteenth of the stored miss, up or down, and take on the new sample. */
export function learn(s, sample, miss) {
  const nudge = miss >> 4;
  for (let i = 0; i < 4; i++) s[4 + i] += s[i] < 0 ? -nudge : nudge;
  s[0] = s[1]; s[1] = s[2]; s[2] = s[3]; s[3] = sample;
}

/** Which of the eight choices is closest to a miss. */
export function pick(miss, scale) {
  let n = (Math.imul(miss, ONE_OVER[scale]) + 32768) >> 16;
  n += Math.sign(miss) - Math.sign(n);  // a small miss counts as one scale, not none
  return PICK[(n < -8 ? -8 : n > 8 ? 8 : n) + 8];
}

/**
 * Store samples from..to with one scale, starting from a state, which is changed. Fills in `picks`.
 * Returns how far off it was: the sum of the squares. Stops early, with Infinity, once that's over `limit`.
 */
function attempt(x, from, to, s, scale, picks, limit) {
  let sum = 0;
  for (let i = from; i < to; i++) {
    const guessed = guess(s), choice = pick(x[i] - guessed, scale), miss = FLAT[scale * 8 + choice], back = within(guessed + miss);
    // Weights that grow too big can cause clicks, so they count against a scale.
    const heavy = Math.max(0, ((Math.imul(s[4], s[4]) + Math.imul(s[5], s[5]) + Math.imul(s[6], s[6]) + Math.imul(s[7], s[7])) >> 18) - 0x8ff);
    sum += (x[i] - back) ** 2 + heavy * heavy;
    if (sum > limit) return Infinity;
    learn(s, back, miss);
    picks[i - from] = choice;
  }
  return sum;
}

/** One slice with one scale, in detail: { guesses, misses, picks, stored, back, off }. `off` is the typical error. */
export function trySlice(x, from, state, scale) {
  const s = Int32Array.from(state), out = { guesses: [], misses: [], picks: [], stored: [], back: [] };
  let sum = 0;
  for (let i = from; i < Math.min(x.length, from + SLICE); i++) {
    const guessed = guess(s), miss = x[i] - guessed, choice = pick(miss, scale), stored = CHOICES[scale][choice], back = within(guessed + stored);
    for (const [k, v] of Object.entries({ guesses: guessed, misses: miss, picks: choice, stored, back })) out[k].push(v);
    sum += (x[i] - back) ** 2;
    learn(s, back, stored);
  }
  return { ...out, off: Math.sqrt(sum / out.back.length) };
}

/** Which frame of a one-channel file a byte is in, and how far into it. */
export function frameAt(byte) {
  const each = 8 + 16 + 256 * 8;
  return { frame: Math.floor((byte - 8) / each), within: (byte - 8) % each };
}

export const fileSize = (n, channels) => 8 + Math.ceil(n / FRAME) * (8 + 16 * channels) + Math.ceil(n / SLICE) * 8 * channels;

/**
 * Make a QOA file. Returns { file, scales, states }: the scale chosen for each slice of the first
 * channel, and the state that the slice began with (eight numbers each).
 */
export function encode({ rate, channels }) {
  const n = channels[0].length, count = channels.length, file = new Uint8Array(fileSize(n, count)), view = new DataView(file.buffer);
  const scales = new Uint8Array(Math.ceil(n / SLICE)), states = new Int32Array(scales.length * 8);
  const now = channels.map(() => Int32Array.from(START)), trial = new Int32Array(8), best = new Int32Array(8);
  let picks = new Uint8Array(SLICE), bestPicks = new Uint8Array(SLICE), p = 8;
  view.setUint32(0, MAGIC);
  view.setUint32(4, n);
  for (let start = 0; start < n; start += FRAME) {
    const end = Math.min(n, start + FRAME), size = 8 + count * (16 + 8 * Math.ceil((end - start) / SLICE)), last = channels.map(() => 0);
    view.setUint32(p, (count << 24 | rate) >>> 0);
    view.setUint16(p + 4, end - start);
    view.setUint16(p + 6, size);
    p += 8;
    for (const s of now) for (const v of s) { view.setInt16(p, v); p += 2; }
    for (let from = start; from < end; from += SLICE) {
      const to = Math.min(end, from + SLICE);
      channels.forEach((x, c) => {
        if (!c) states.set(now[0], (from / SLICE) * 8);
        let least = Infinity, chosen = 0;
        for (let k = 0; k < 16; k++) {
          const scale = (k + last[c]) & 15;  // the last slice's scale first, as it's often the best again
          trial.set(now[c]);
          const off = attempt(x, from, to, trial, scale, picks, least);
          if (off < least) { least = off; chosen = scale; best.set(trial); [picks, bestPicks] = [bestPicks, picks]; }
        }
        last[c] = chosen;
        now[c].set(best);
        if (!c) scales[from / SLICE] = chosen;
        writeSlice(view, p, chosen, bestPicks, to - from);
        p += 8;
      });
    }
  }
  return { file, scales, states };
}

/** 4 bits for the scale and 3 for each choice: 64 in all, as two halves of 32. Choice 9 sits across the join. */
function writeSlice(view, p, scale, picks, n) {
  const at = i => (i < n ? picks[i] : 0);
  let high = scale, low = 0;
  for (let i = 0; i < 9; i++) high = high << 3 | at(i);
  high = high << 1 | at(9) >> 2;
  low = at(9) & 3;
  for (let i = 10; i < SLICE; i++) low = low << 3 | at(i);
  view.setUint32(p, high >>> 0);
  view.setUint32(p + 4, low >>> 0);
}

/** Open a QOA file. Throws if it isn't one, or if it stops early. */
export function decode(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < 16 || view.getUint32(0) !== MAGIC) throw new Error("Not a QOA file");
  const n = view.getUint32(4), count = file[8], rate = view.getUint32(8) & 0xffffff;
  if (!n || !rate || !count || count > MOST_CHANNELS) throw new Error("Not a proper QOA file");
  if (file.length < fileSize(n, count)) throw new Error("The file stops early");  // before making room for it
  const channels = Array.from({ length: count }, () => new Int32Array(n)), s = channels.map(() => new Int32Array(8));
  let p = 8;
  for (let start = 0; start < n; start += FRAME) {
    const end = Math.min(n, start + FRAME);
    if (file[p] !== count || (view.getUint32(p) & 0xffffff) !== rate || view.getUint16(p + 4) !== end - start) throw new Error("Not a proper QOA file");
    p += 8;
    for (const state of s) for (let i = 0; i < 8; i++, p += 2) state[i] = view.getInt16(p);
    for (let from = start; from < end; from += SLICE) {
      for (let c = 0; c < count; c++, p += 8) {
        const high = view.getUint32(p), low = view.getUint32(p + 4), scale = high >>> 28, out = channels[c], state = s[c];
        for (let i = 0, at = from; i < SLICE && at < end; i++, at++) {
          const choice = i < 9 ? high >>> (25 - 3 * i) & 7 : i === 9 ? (high & 1) << 2 | low >>> 30 : low >>> (57 - 3 * i) & 7;
          const miss = FLAT[scale * 8 + choice];
          learn(state, (out[at] = within(guess(state) + miss)), miss);
        }
      }
    }
  }
  return { rate, channels };
}

/** The guess for every sample, found by going through the slices again with the scales chosen. */
export function follow(x, { scales, states }) {
  const out = new Int32Array(x.length), s = new Int32Array(8);
  for (let i = 0; i < x.length; i++) {
    const k = Math.floor(i / SLICE);
    if (i % SLICE === 0) s.set(states.subarray(k * 8, k * 8 + 8));
    out[i] = guess(s);
    const miss = FLAT[scales[k] * 8 + pick(x[i] - out[i], scales[k])];
    learn(s, within(out[i] + miss), miss);
  }
  return out;
}
