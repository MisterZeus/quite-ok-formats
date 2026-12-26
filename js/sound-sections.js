// Sections 8 to 11: how QOA stores a sound.

import { minus, prepareWave, sideAxis, text, wave, waveAxis } from "./charts.js";
import { number } from "./demo.js";
import { save } from "./own-files.js";
import { share, size } from "./picture-demo.js";
import { CHOICES, SCALES, SLICE, trySlice } from "./qoa.js";
import { piece, playable, qoa, SoundDemo } from "./sound-demo.js";
import { soundNow } from "./sounds.js";
import { tapped } from "./steps-section.js";

export const typical = (x, from = 0, to = x.length) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i] ** 2;
  return Math.sqrt(sum / Math.max(1, to - from));
};
export const biggest = (x, from = 0, to = x.length) => {
  let most = 1;
  for (let i = Math.max(0, from); i < Math.min(x.length, to); i++) most = Math.max(most, Math.abs(x[i]));
  return most;
};
const short = v => (v < 10 ? v.toFixed(1) : number(v));
export const original = sound => piece(`play ${sound}`, () => playable(soundNow(sound).samples, soundNow(sound).down));

/** Something faint, turned up to be about as loud as the sound, without going over the top. */
export const louder = (x, { samples, down = 1 }) => playable(x, down * Math.min(typical(samples) / (typical(x) || 1), (0.9 * 32768) / biggest(x)));

export const minusEach = (x, y) => x.map((v, i) => v - y[i]);

/** Section 8: a guess from the last four samples, with weights that learn. */
export class GuessSection extends SoundDemo {
  compute({ sound }) {
    const { samples, down } = soundNow(sound), made = qoa(sound), misses = piece(`misses ${sound}`, () => minusEach(samples, made.guesses));
    return { made, misses, loud: piece(`loud misses ${sound}`, () => louder(misses, soundNow(sound))),
      versions: { original: original(sound), guesses: piece(`guesses ${sound}`, () => playable(made.guesses, down)), mistakes: piece(`play misses ${sound}`, () => playable(misses, down)) } };
  }

  samples() { return this.state.loud && this.state.method === "mistakes" ? this.result.loud : super.samples(); }

  show({ made, misses }, c) {
    const { samples } = this.sound, { method } = this.state, n = 40, at = this.moment(samples.length);
    let [ctx, w, h] = prepareWave(this.chart("guess"));
    const from = Math.max(0, Math.min(samples.length - n, at - n / 2)), middle = h / 2, step = w / n, x = i => (i - from + 0.5) * step;
    const peak = Math.max(biggest(samples, from, from + n), biggest(made.guesses, from, from + n)), scale = (middle - 8) / peak, y = v => middle - v * scale;
    ctx.fillStyle = c.faint;  // the sample whose numbers are given below
    ctx.fillRect(x(at) - step / 2, 0, step, h);
    waveAxis(ctx, c, w, middle, scale, peak);
    const stress = name => { ctx.globalAlpha = method === name || (method === "original" && name !== "mistakes") ? 1 : 0.55; };
    stress("mistakes");
    ctx.fillStyle = c.second;
    for (let i = from; i < from + n; i++) ctx.fillRect(x(i) - step * 0.35, middle, step * 0.7, y(misses[i]) - middle);
    stress("original");
    ctx.fillStyle = c.accent;
    for (let i = from; i < from + n; i++) { ctx.beginPath(); ctx.arc(x(i), y(samples[i]), 3.2, 0, 7); ctx.fill(); }
    stress("guesses");
    ctx.fillStyle = c.fg;
    for (let i = from; i < from + n; i++) ctx.fillRect(x(i) - step * 0.45, y(made.guesses[i]) - 0.75, step * 0.9, 1.5);
    ctx.globalAlpha = 1;

    [ctx, w, h] = prepareWave(this.chart("weights"));
    const slices = made.scales.length, now = Math.floor(at / SLICE), weight = (k, i) => made.states[k * 8 + 7 - i] / 8192;  // i = 0 is for the newest sample
    let low = -1, high = 1;
    for (let k = 0; k < slices; k += 7) for (let i = 0; i < 4; i++) { low = Math.min(low, weight(k, i)); high = Math.max(high, weight(k, i)); }
    const up = v => h - 8 - ((v - low) / (high - low)) * (h - 16), marks = [];
    for (let v = Math.ceil(low); v <= high; v++) marks.push([up(v), v]);
    sideAxis(ctx, c, w, marks);
    [c.accent, c.second, c.third, c.fg].forEach((colour, i) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let px = 0; px <= w; px++) {  // the average for each pixel across
        const a = Math.floor((px / (w + 1)) * slices), b = Math.max(a + 1, Math.floor(((px + 1) / (w + 1)) * slices));
        let sum = 0;
        for (let k = a; k < b; k++) sum += weight(k, i);
        ctx.lineTo(px, up(sum / (b - a)));
      }
      ctx.stroke();
    });
    marker(ctx, c, (at / samples.length) * w, h);

    this.out("real", minus(samples[at]));
    this.out("guess", minus(made.guesses[at]));
    this.out("miss", minus(misses[at]));
    this.out("weights", [0, 1, 2, 3].map(i => minus(+weight(now, i).toFixed(1) || 0)).join(", "));
    if (this.known !== misses) { this.known = misses; this.sizes = [typical(samples), typical(misses)].map(short); }
    this.out("before", this.sizes[0]);
    this.out("after", this.sizes[1]);
  }
}

/** A dashed line at the moment shown. */
function marker(ctx, c, x, h) {
  ctx.strokeStyle = c.muted;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, h);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** The slice at the moment shown: its number, first sample and starting state, and the scale chosen. */
function sliceNow(demo, { scales, states }) {
  const k = Math.min(scales.length - 1, Math.floor(demo.moment(demo.sound.samples.length) / SLICE));
  return { k, from: k * SLICE, state: states.subarray(k * 8, k * 8 + 8), best: scales[k] };
}

class OneSlice extends SoundDemo {
  compute({ sound }) { return { made: qoa(sound), versions: { original: original(sound) } }; }
}

/** Section 9: twenty misses, rounded to one of eight choices. */
export class RoughSection extends OneSlice {
  changed(key) {
    if (key === "scale") { this.state.auto = false; this.controlFor.auto.sync(); }
    super.changed(key);
  }

  show({ made }, c) {
    const { samples } = this.sound, { from, state, best } = sliceNow(this, made);
    if (this.state.auto && this.state.scale !== best) { this.state.scale = best; this.controlFor.scale.sync(); }
    const { scale } = this.state, { misses, stored, off } = trySlice(samples, from, state, scale), choices = CHOICES[scale];
    const [ctx, w, h] = prepareWave(this.chart("choices")), peak = Math.max(choices[6], biggest(misses)) * 1.05, y = v => h / 2 - (v / peak) * (h / 2 - 8);
    // Number the lines that have room, biggest first.
    const marks = [];
    for (const v of [6, 7, 4, 5, 2, 3, 0, 1].map(i => choices[i])) if (marks.every(([at]) => Math.abs(at - y(v)) > 13)) marks.push([y(v), v]);
    if (!marks.length || y(-choices[6]) - y(choices[6]) < 14) marks.splice(0, 9, [h / 2, 0]);
    sideAxis(ctx, c, w, marks, false);
    ctx.strokeStyle = c.muted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const v of choices) { ctx.moveTo(0, y(v)); ctx.lineTo(w, y(v)); }
    ctx.stroke();
    const step = w / SLICE;
    misses.forEach((v, i) => {
      const x = (i + 0.5) * step;
      ctx.fillStyle = c.second;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(x - 1.5, Math.min(y(v), y(stored[i])), 3, Math.abs(y(v) - y(stored[i])));
      ctx.globalAlpha = 1;
      ctx.fillStyle = c.accent;
      ctx.beginPath();
      ctx.arc(x, y(v), 4, 0, 7);
      ctx.fill();
      ctx.fillStyle = c.fg;
      ctx.fillRect(x - step * 0.36, y(stored[i]) - 1.5, step * 0.72, 3);
    });
    this.out("times", number(SCALES[scale]));
    this.out("most", `± ${number(choices[6])}`);
    this.out("before", short(typical(misses)));
    this.out("after", short(off));
    this.out("best", `${best + 1}`);
  }
}

export const BITS_HTML = `<div class="bits" role="group" aria-label="The 64 bits of this slice"></div>`;

/** Section 10: all sixteen scales, and the 64 bits of a slice. */
export class SliceSection extends OneSlice {
  constructor(root, config) {
    super(root, config);
    this.$(".bits").addEventListener("click", e => {
      const part = tapped(e, "[data-part]")?.dataset.part;
      if (part === undefined) return;
      this.state.part = +part;
      this.sync();
      this.schedule();
    });
  }

  show({ made }, c) {
    const { samples } = this.sound, { k, from, state, best } = sliceNow(this, made), { part } = this.state;
    if (this.tried?.made !== made || this.tried.k !== k) this.tried = { made, k, tries: SCALES.map((_, s) => trySlice(samples, from, state, s)) };
    const { tries } = this.tried, slice = tries[best];

    // Each line up the side is ten times the last, as the worst scales can be hundreds of times worse.
    let [ctx, w, h] = prepareWave(this.chart("tries"));
    const foot = 20, tens = Math.max(2, Math.ceil(Math.log10(Math.max(...tries.map(t => t.off))))), y = v => h - foot - (Math.log10(Math.max(1, v)) / tens) * (h - foot - 10);
    sideAxis(ctx, c, w, Array.from({ length: tens + 1 }, (_, i) => [y(10 ** i), 10 ** i]));
    tries.forEach(({ off }, s) => {
      const x = ((s + 0.5) / 16) * w;
      ctx.strokeStyle = ctx.fillStyle = s === best ? c.third : c.accent;
      ctx.globalAlpha = s === best ? 1 : 0.6;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, h - foot);
      ctx.lineTo(x, y(off));
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y(off), s === best ? 6 : 4, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
      text(ctx, c, `${s + 1}`, x, h - 5, "center", s === best ? c.fg : c.muted);
    });

    [ctx, w, h] = prepareWave(this.chart("rebuilt"));
    const real = samples.subarray(from, from + SLICE), top = Math.max(biggest(real), biggest(slice.back)), scale = (h / 2 - 8) / top, step = w / SLICE, at = i => (i + 0.5) * step;
    if (part) { ctx.fillStyle = c.faint; ctx.fillRect((part - 1) * step, 0, step, h); }
    waveAxis(ctx, c, w, h / 2, scale, top);
    ctx.strokeStyle = c.muted;
    ctx.lineWidth = 5;
    ctx.beginPath();
    real.forEach((v, i) => ctx.lineTo(at(i), h / 2 - v * scale));
    ctx.stroke();
    ctx.fillStyle = c.accent;
    slice.back.forEach((v, i) => { ctx.beginPath(); ctx.arc(at(i), h / 2 - v * scale, 3.2, 0, 7); ctx.fill(); });

    const words = [[best, 4], ...slice.picks.map(p => [p, 3])].map(([v, n]) => v.toString(2).padStart(n, "0"));
    this.$(".bits").innerHTML = words.map((b, i) => `<i data-part="${i}" class="${i ? "" : "scale"}${i === part ? " now" : ""}">${b}</i>`).join("");
    const i = part - 1, has = i < slice.back.length;
    this.out("says", !part ? `Scale ${best + 1}, which is × ${number(SCALES[best])}` : has ? `${slice.stored[i] > 0 ? "Up" : "Down"} ${number(Math.abs(slice.stored[i]))} from the guess` : "Nothing: the sound is over");
    this.out("guess", part && has ? minus(slice.guesses[i]) : "Pick a sample");
    this.out("back", part && has ? minus(slice.back[i]) : "Pick a sample");
    this.out("real", part && has ? minus(real[i]) : "Pick a sample");
    this.out("number", `${number(k + 1)} of ${number(made.scales.length)}`);
  }
}

const BLOCKS = 160;  // steps along the loudness chart
/** Loudness in decibels, where 0 is as loud as 16 bits can go. */
export const decibels = v => Math.max(-100, 20 * Math.log10(Math.max(v, 1e-9) / 32768));

/** Section 11: there, back, and what was lost. */
export class HearSection extends SoundDemo {
  constructor(root, config) {
    super(root, config);
    this.button(this.$(".canvas-actions"), "Download .qoa", () => this.download()).className = "download";
  }

  compute({ sound }) {
    const now = soundNow(sound), { samples, sides, down } = now, made = qoa(sound), lost = piece(`lost ${sound}`, () => minusEach(samples, made.back));
    // Stereo, if the reader's own sound is in it, is only for listening to.
    const play = (left, all) => (sides ? all().map(x => playable(x, down)) : playable(left, down)), other = () => sides.map((x, i) => minusEach(x, made.backs[i]));
    return { made, lost, loud: piece(`loud lost ${sound}`, () => louder(lost, now)),
      levels: piece(`levels ${sound}`, () => [samples, lost].map(x => Array.from({ length: BLOCKS }, (_, i) => decibels(typical(x, Math.floor((i * x.length) / BLOCKS), Math.floor(((i + 1) * x.length) / BLOCKS)))))),
      changed: piece(`changed ${sound}`, () => lost.reduce((n, v) => n + (v !== 0), 0) / lost.length),
      versions: { original: piece(`play ${sound}`, () => play(samples, () => sides)), qoa: piece(`play back ${sound}`, () => play(made.back, () => made.backs)), lost: piece(`play lost ${sound}`, () => play(lost, other)) } };
  }

  samples() { return this.state.loud && this.state.method === "lost" ? this.result.loud : super.samples(); }

  show({ made, lost, levels, changed }, c) {
    const { samples, rate } = this.sound, { method } = this.state, n = Math.round(rate * 0.004), centre = this.moment(samples.length);
    let [ctx, w, h] = prepareWave(this.chart("wave"));
    // Start where the wave crosses upwards, so the picture holds still as it plays.
    let from = Math.max(0, Math.min(samples.length - n, centre - (n >> 1)));
    for (let i = 0; i < rate * 0.01; i++) if (samples[from + i] <= 0 && samples[from + i + 1] > 0) { from += i; break; }
    const peak = biggest(samples, from, from + n), scale = (h / 2 - 6) / (peak * 1.15);
    waveAxis(ctx, c, w, h / 2, scale, peak);
    const line = (x, colour, thick) => wave(ctx, i => x[i] ?? 0, from, n, [0, w], h / 2, scale, colour, thick);
    line(samples, c.muted, method === "original" ? 2.5 : 6);
    if (method !== "original") line(made.back, c.accent, 2);
    line(lost, c.second, method === "lost" ? 2.5 : 1.5);

    [ctx, w, h] = prepareWave(this.chart("levels"));
    const y = v => 8 - (v / 100) * (h - 16);
    sideAxis(ctx, c, w, [0, -25, -50, -75, -100].map(v => [y(v), v]));
    [[levels[0], c.accent], [levels[1], c.second]].forEach(([list, colour]) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2;
      ctx.beginPath();
      list.forEach((v, i) => ctx.lineTo(((i + 0.5) / BLOCKS) * w, y(v)));
      ctx.stroke();
    });
    marker(ctx, c, (centre / samples.length) * w, h);

    const plain = samples.length * 2 * (this.sound.sides ? 2 : 1), quieter = decibels(typical(samples)) - decibels(typical(lost));
    this.out("raw", size(plain));
    this.out("qoa", `${size(made.file.length)} (${share(made.file.length / plain)})`);
    this.out("lost", typical(lost) < 1e-9 ? "Nothing" : typical(samples) < 1 ? "All there is to hear" : `${Math.round(quieter)} dB quieter`);
    this.out("changed", share(changed));
  }

  fileName() { return this.sound.title ?? this.settled.sound; }

  download() { if (this.result) save(this.result.made.file, `${this.fileName()}.qoa`, "audio/qoa"); }
}
