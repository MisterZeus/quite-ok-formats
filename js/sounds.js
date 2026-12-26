// The sounds to try things on: music and beeps made here in code, and public-domain recordings. From Sound, Intact.
//
// A sound is { rate, samples, down }: one channel of 16-bit whole numbers. `down` is how much to turn it down to play it.
// The reader's own may have two, as `sides`, and then `samples` is the left.

import { away } from "./away.js";
import { decode, encode } from "./flac.js";
import { random } from "./random.js";

export const RATE = 44100;  // samples a second on a CD, and in the music made here
export const SECONDS = 8;
const LENGTH = RATE * SECONDS;

const SHAKER = 0.75;

/** A filter that keeps the pitches around `centre` (in Hz). Low q is wide. */
function bandpass(centre, q) {
  const w = (2 * Math.PI * centre) / RATE, a = Math.sin(w) / (2 * q), k = 1 / (1 + a);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => {
    const y = k * (a * (x - x2) + 2 * Math.cos(w) * y1 - (1 - a) * y2);
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/**
 * Four bars of made-up music, as [left, right]: plucked notes, a bass, a drum and a shaker.
 * The notes swap sides, each with an echo on the other, and the shaker is on the right.
 */
function music() {
  const middle = new Float32Array(LENGTH), left = new Float32Array(LENGTH), right = new Float32Array(LENGTH);
  const shaker = new Float32Array(LENGTH), next = random(5);
  const add = (out, at, seconds, f) => {
    const start = Math.round(at * RATE), n = Math.round(seconds * RATE);
    for (let i = 0; i < n; i++) out[(start + i) % LENGTH] += f(i / RATE) * Math.min(1, (n - i) / 400);
  };
  const pluck = (out, step, at, loud, life, harmonics) => {
    const f = 220 * 2 ** (step / 12), start = Math.round(at * RATE);
    for (let h = 1; h <= harmonics && f * h < 16000; h++) {
      // A dying note is a point going round a shrinking circle: turn and shrink
      // it a little per sample. Higher harmonics die away sooner.
      const shrink = Math.exp(-h / (life * RATE)), turn = (2 * Math.PI * f * h) / RATE;
      const c = Math.cos(turn) * shrink, s = Math.sin(turn) * shrink;
      let x = loud / h ** 1.3, y = 0;
      const end = Math.min(3, (8 * life) / h) * RATE, attack = 0.002 * RATE;
      for (let i = 0, j = start; i < end; i++, j++) {
        if (j >= LENGTH) j -= LENGTH;  // tails run on into the loop's start
        out[j] += y * Math.min(1, i / attack, (end - i) / 400);
        const turned = x * c - y * s;
        y = x * s + y * c;
        x = turned;
      }
    }
  };
  const chords = [[0, 3, 7, 12], [-4, 0, 3, 8], [3, 7, 10, 15], [-2, 2, 5, 10]];
  const order = [0, 2, 3, 1, 2, 3, 1, 2];
  chords.forEach((chord, bar) => {
    order.forEach((n, i) => pluck(i % 2 ? right : left, chord[n] + (i > 4 ? 12 : 0), bar * 2 + i * 0.25, i % 4 ? 0.3 : 0.42, 0.4, 14));
    pluck(middle, chord[0] - 24, bar * 2, 0.6, 0.8, 6);
    pluck(middle, chord[0] - 24, bar * 2 + 1.25, 0.45, 0.6, 6);
    for (let beat = 0; beat < 4; beat += 2) {  // a soft drum, falling in pitch
      add(middle, bar * 2 + beat / 2, 0.25, t => 0.75 * Math.exp(-t / 0.06) * Math.sin(2 * Math.PI * (48 * t + 5 * (1 - Math.exp(-t / 0.03)))));
    }
    // A shaker: bursts of noise around 7,000 Hz. They fall between the notes,
    // where they're easy to hear, soft and strong by turns. More than this gets annoying.
    for (let i = 0; i < 8; i++) {
      const loud = i % 2 ? SHAKER : SHAKER * 0.4, hiss = bandpass(7000, 0.9);
      add(shaker, bar * 2 + i * 0.25 + 0.125, 0.12, t => loud * hiss(next() * 2 - 1) * Math.min(1, t / 0.012) * Math.exp(-t / 0.04));
    }
  });
  const late = Math.round(RATE * 0.375);
  const [close, across, echo] = [0.72, 0.28, 0.25];
  const mix = (near, far, shake) => near.map((v, i) =>
    middle[i] + close * v + across * far[i] + echo * far[(i - late + LENGTH) % LENGTH] + shake * shaker[i]);
  const sides = [mix(left, right, 0.1), mix(right, left, 0.9)];
  let peak = 0;
  for (const side of sides) for (const v of side) peak = Math.max(peak, Math.abs(v));
  return sides.map(side => side.map(v => (v * 0.7) / peak));
}

/**
 * As 16-bit whole numbers, with a hiss too faint to hear (about -64 dB). Real recordings always have
 * some.
 */
function recorded(side, seed, loud = 20) {
  const next = random(seed), hiss = () => loud * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return Int32Array.from(side, v => Math.round(v * 32767 + hiss()));
}
const both = (a, b) => a.map((v, i) => (v + b[i]) >> 1);

/** The song as if by an over-keen producer: turned up until its peaks flatten out. */
const squashed = side => side.map(v => Math.round(32000 * Math.tanh((v / 32768) * 9)));

/** A beepy tune whose waves repeat exactly, as in old computer games. */
function beeps() {
  const samples = new Int32Array(LENGTH), notes = [84, 100, 126, 168, 126, 100, 84, 63, 75, 94, 112, 150, 112, 94, 75, 56], long = RATE / 8;
  for (let i = 0; i < LENGTH; i++) {
    const at = i % long, wave = notes[Math.floor(i / long) % notes.length];
    if (at < long * 0.8) samples[i] = at % wave < wave / 2 ? 5000 : -5000;
  }
  return samples;
}

const plain = samples => ({ rate: RATE, samples });
async function fetched(path) {
  const file = await fetch(path);
  if (!file.ok) throw new Error(`${path}: ${file.status}`);
  const { rate, channels: [samples] } = decode(new Uint8Array(await file.arrayBuffer()));
  return { rate, samples: samples.slice(0, rate * SECONDS) };
}

const made = {};
export const SOUNDS = {
  music: { label: "Music, made in code", compose: () => plain(both(...music().map((side, i) => recorded(side, 70 + i)))) },
  voice: { label: "A voice", make: () => fetched("sounds/voice.flac") },
  orchestra: { label: "An orchestra", make: () => fetched("sounds/orchestra.flac") },
  loud: { label: "The music, squashed loud", compose: () => ({ ...plain(squashed(SOUNDS.music.compose().samples)), down: 0.35 }) },
  beeps: { label: "Beeps from an old game", compose: () => plain(beeps()) },
  noise: { label: "Pure noise", compose: () => {
    const next = random(12);
    return { ...plain(Int32Array.from({ length: LENGTH }, () => Math.floor(next() * 65536) - 32768)), down: 0.15 };
  } },
  silence: { label: "Silence", compose: () => plain(new Int32Array(LENGTH)) },
};

export const MENU = ["music", "voice", "orchestra"];

/** Bytes in a sound as FLAC. */
export const flacSize = ({ rate, samples }) => encode({ rate, bits: 16, channels: [samples] }).file.length;

let count = 0;
/** Keep the reader's own sound until the next one, or until the page closes. Gives the name to ask for it by. */
export function setOwnSound(sound) {
  delete made[`own${count}`];
  made[`own${++count}`] = sound;
  return `own${count}`;
}

const making = {};
/** Make or fetch a sound. Once done, `soundNow` has it at once. */
export async function getSound(name) {
  return (made[name] ??= await (making[name] ??= SOUNDS[name].compose ? away({ make: name }, () => SOUNDS[name].compose()) : SOUNDS[name].make())
    .finally(() => delete making[name]));
}
export const soundNow = name => made[name];
