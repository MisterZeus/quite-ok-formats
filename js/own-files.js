// The reader's own pictures and sounds. They're read here, on their device, and never uploaded or kept.

import { decode as openFlac } from "./flac.js";
import { decode as openPng } from "./png.js";
import { decode as openQoa } from "./qoa.js";
import { decode as openQoi } from "./qoi.js";
import { RATE } from "./sounds.js";
import { readWav } from "./wav.js";

/** Save some bytes as a file. */
export function save(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type })), a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** A file's name without its ending, safe to use for another. */
export const plainName = name => name.replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 80) || "file";

const starts = (bytes, word) => [...word].every((c, i) => bytes[i] === c.charCodeAt(0));

// --- pictures ------------------------------------------------------------------------

const MOST_PIXELS = 13e6;  // a phone's usual photo. More could use up its memory

/** Whether the browser gives a canvas's pixels back as they were put. Some change a few, to stop pages tracking people. */
export function canvasIsHonest() {
  const size = 128, canvas = document.createElement("canvas"), data = new Uint8ClampedArray(size * size * 4);
  canvas.width = canvas.height = size;
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : (i * 7919) >> 4;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.putImageData(new ImageData(data.slice(), size, size), 0, 0);
  return ctx.getImageData(0, 0, size, size).data.every((v, i) => v === data[i]);
}

/** Read a picture as { picture, how, size }. `how` is "qoi" or "exact" if every pixel is as it was in the file, "browser", "shrunk" or "altered". */
export async function readPicture(blob) {
  if (blob.size > 100e6) throw new Error("Too big");
  const bytes = new Uint8Array(await blob.arrayBuffer()), size = bytes.length;
  if (starts(bytes, "qoif")) {
    const view = new DataView(bytes.buffer);
    if (size > 12 && view.getUint32(4) * view.getUint32(8) > MOST_PIXELS) throw new Error("Too big");
    return { picture: openQoi(bytes), how: "qoi", size };
  }
  if (starts(bytes, "\x89PNG") && typeof DecompressionStream !== "undefined") {
    const picture = await openPng(bytes, MOST_PIXELS).catch(() => null);  // the browser may still manage
    if (picture) return { picture, how: "exact", size };
  }
  const image = await createImageBitmap(blob), by = Math.min(1, Math.sqrt(MOST_PIXELS / (image.width * image.height)));
  const w = Math.max(1, Math.floor(image.width * by)), h = Math.max(1, Math.floor(image.height * by)), canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, w, h);
  image.close();
  const { data } = ctx.getImageData(0, 0, w, h);
  let channels = 3;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) { channels = 4; break; }
  return { picture: { w, h, channels, data }, how: !canvasIsHonest() ? "altered" : by < 1 ? "shrunk" : "browser", size };
}

// --- sounds --------------------------------------------------------------------------

export const LONGEST = 30;  // seconds

/** The first LONGEST seconds, one or two channels, 16 bits. */
function prepare({ rate, bits = 16, channels, ...rest }) {
  if (rate < 3000 || rate > 384000) throw new Error("An unusual rate");
  const down = 2 ** (bits - 16), cut = channels.slice(0, 2).map(c => {
    const x = c.subarray(0, rate * LONGEST);
    return bits === 16 ? Int32Array.from(x) : Int32Array.from(x, v => Math.max(-32768, Math.min(32767, Math.round(v / down))));
  });
  if (cut[0].length < rate / 20) throw new Error("Too short");
  return { rate, samples: cut[0], sides: cut.length === 2 ? cut : undefined, bits, seconds: channels[0].length / rate, ...rest };
}

const rounded = (channels, rate) => ({ rate, channels: channels.map(c => Int32Array.from(c, v => Math.max(-32768, Math.min(32767, Math.round(v * 32768))))) });

/** Read a sound. `how` is "qoa", "exact" for FLAC and WAV, or "browser". */
export async function readSound(blob) {
  if (blob.size > 100e6) throw new Error("Too big");
  const buffer = await blob.arrayBuffer(), bytes = new Uint8Array(buffer);
  if (starts(bytes, "qoaf")) {
    const sound = openQoa(bytes), short = sound.channels[0].length <= sound.rate * LONGEST && sound.channels.length <= 2;
    return prepare({ ...sound, how: "qoa", file: short ? bytes : undefined });
  }
  const read = starts(bytes, "fLaC") ? openFlac : starts(bytes, "RIFF") ? readWav : null;
  if (read) try { return prepare({ ...read(bytes, LONGEST + 1), how: "exact" }); } catch { /* the browser may still manage */ }
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(buffer);
  return prepare({ ...rounded(Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c)), RATE), how: "browser" });
}

/**
 * Record from the microphone, straight from its samples: a browser's own recorder would squeeze them
 * first. Nothing is played back meanwhile, so it can't howl. onStart runs once the reader has allowed it, and then onSound about ten times a second,
 * with the seconds left and how loud it is (0-1).
 */
export async function record(seconds, onStart, onSound) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const ctx = new AudioContext();
  try {
    await ctx.audioWorklet.addModule(new URL("./mic-worklet.js", import.meta.url));
    const listener = new AudioWorkletNode(ctx, "mic", { numberOfOutputs: 1, outputChannelCount: [1] }), pieces = [];
    // It ends when enough sound has come. A phone can hold up a timer, so that's only for when none comes.
    let heard = 0, shown = 0, peak = 0, enough;
    const done = new Promise(r => (enough = r)), whole = seconds * ctx.sampleRate;
    listener.port.onmessage = ({ data }) => {
      pieces.push(data);
      heard += data.length;
      for (const v of data) peak = Math.max(peak, Math.abs(v));
      if (heard >= whole) enough();
      else if (heard - shown > ctx.sampleRate / 10) { onSound((whole - heard) / ctx.sampleRate, Math.min(1, peak)); shown = heard; peak = 0; }
    };
    ctx.createMediaStreamSource(stream).connect(listener).connect(ctx.destination);  // the worklet's output is silent
    await ctx.resume();
    onStart();
    setTimeout(enough, (seconds + 2) * 1000);
    await done;
    listener.port.onmessage = null;
    const all = new Float32Array(heard);
    let at = 0;
    for (const p of pieces) { all.set(p, at); at += p.length; }
    return prepare({ ...rounded([all], ctx.sampleRate), how: "microphone" });
  } finally {
    stream.getTracks().forEach(t => t.stop());
    ctx.close();
  }
}
