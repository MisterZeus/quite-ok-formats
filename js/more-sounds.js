// Sounds again: damaged ones (section 14), against FLAC and Opus (16), and the reader's own (18).

import { away } from "./away.js";
import { barList, prepareWave, wave, waveAxis } from "./charts.js";
import { number } from "./demo.js";
import { LONGEST, plainName, readSound, record, save } from "./own-files.js";
import { share, size } from "./picture-demo.js";
import { decode, FRAME, frameAt } from "./qoa.js";
import { random } from "./random.js";
import { allowSound } from "./player.js";
import { forgetOwn, piece, playable, qoa, SoundDemo } from "./sound-demo.js";
import { biggest, decibels, HearSection, minusEach, original, typical } from "./sound-sections.js";
import { flacSize, setOwnSound, soundNow } from "./sounds.js";
import { writeWav } from "./wav.js";

// --- damage -----------------------------------------------------------------------------------

/** A copy of a file with some bits flipped, but never in the labels at its start and the start of each frame. */
export function flipBits(file, count, turn) {
  const next = random(300 + turn), out = file.slice(), seen = new Set();
  while (seen.size < count) {
    const at = 16 + Math.floor(next() * (file.length - 16));
    if (frameAt(at).within >= 8) seen.add(at * 8 + Math.floor(next() * 8));
  }
  for (const bit of seen) out[bit >> 3] ^= 128 >> (bit & 7);
  return { file: out, frames: [...new Set([...seen].map(b => frameAt(b >> 3).frame))].sort((a, b) => a - b) };
}

export class CrackleSection extends SoundDemo {
  constructor(root, config) {
    super(root, config);
    this.jump = true;  // show the first damage as soon as there is some
    const row = this.$(".canvas-actions");
    this.button(row, "Next damage", () => this.next());
    this.button(row, "Flip other bits", () => { this.state.turn++; this.jump = true; this.changed("turn"); });
  }

  changed(key) {
    if (key === undefined || key === "flips" || key === "sound") this.jump = true;
    super.changed(key);
  }

  compute({ sound, flips, turn }) {
    const { samples } = soundNow(sound), made = qoa(sound);
    const got = piece(`broken ${sound} ${flips} ${turn}`, () => {
      const { file, frames } = flipBits(made.file, flips, turn), broken = decode(file).channels[0], heard = playable(broken), usual = 1.5 * typical(samples);
      let wrong = 0, worst = 0;
      for (const k of frames) {
        const from = k * FRAME, to = Math.min(samples.length, from + FRAME), by = Math.min(1, usual / (typical(broken, from, to) || 1));
        for (let i = from; i < to; i++) { heard[i] *= by; const off = Math.abs(broken[i] - made.back[i]); if (off) wrong++; worst = Math.max(worst, off); }
      }
      return { frames, broken, heard, wrong, worst };
    });
    if (this.jump) { this.jump = false; this.goTo(got.frames[0], samples.length); }
    return { made, ...got, versions: { whole: piece(`play back ${sound}`, () => playable(made.back)), broken: got.heard } };
  }

  goTo(k, length) {
    this.state.at = Math.min(1, ((k + 0.5) * FRAME) / (length - 1));
    this.controlFor.at.sync();
  }

  next() {
    const { frames } = this.result ?? {}, n = this.sound?.samples.length;
    if (!frames) return;
    this.goTo(frames.find(k => k > Math.floor(this.moment(n) / FRAME)) ?? frames[0], n);
    this.changed("at");
  }

  show({ made, frames, broken, wrong, worst }, c) {
    const { samples, rate } = this.sound, { method } = this.state, last = Math.ceil(samples.length / FRAME), now = Math.min(last - 1, Math.floor(this.moment(samples.length) / FRAME));
    const from = Math.max(0, Math.min(last - 3, now - 1)) * FRAME, n = Math.min(3 * FRAME, samples.length - from), [ctx, w, h] = prepareWave(this.chart("damage")), x = i => ((i - from) / (3 * FRAME)) * w;
    ctx.fillStyle = c.faint;
    for (const k of frames) {
      const a = Math.max(0, x(k * FRAME)), b = Math.min(w, x((k + 1) * FRAME));
      if (b > a) ctx.fillRect(a, 0, b - a, h);
    }
    const shown = method === "whole" ? made.back : broken, peak = Math.max(biggest(made.back, from, from + n), biggest(shown, from, from + n)), scale = (h / 2 - 6) / peak;
    waveAxis(ctx, c, w, h / 2, scale, peak);
    for (let k = from / FRAME; k * FRAME < from + n; k++) {
      const a = k * FRAME, b = Math.min(samples.length, a + FRAME), hit = method !== "whole" && frames.includes(k);
      wave(ctx, i => shown[i], a, b - a, [x(a), x(b) - x(a)], h / 2, scale, hit ? c.second : c.accent, 1);
    }
    this.out("frames", `${frames.length} of ${last}`);
    this.out("lasts", `${(FRAME / rate).toFixed(2)} seconds`);
    this.out("wrong", `${number(wrong)} (${share(wrong / samples.length)})`);
    this.out("worst", number(worst));
  }
}

// --- against FLAC and Opus ----------------------------------------------------------------------

/** A ready-made Opus file, opened by the browser: its size, and the sound as 16-bit whole numbers. */
async function openOpus(name, { rate, samples }) {
  const file = await fetch(`sounds/${name}.opus`);
  if (!file.ok) throw new Error(`${name}.opus: ${file.status}`);
  const buffer = await file.arrayBuffer(), bytes = buffer.byteLength, x = (await new OfflineAudioContext(1, 1, rate).decodeAudioData(buffer)).getChannelData(0);
  return { size: bytes, back: samples.map((_, i) => Math.round((x[i] ?? 0) * 32768)) };
}

export class OthersSection extends SoundDemo {
  compute({ sound }) {
    const now = soundNow(sound), { samples } = now, made = qoa(sound), opus = piece(`opus ${sound}`, () => openOpus(sound, now)), flac = piece(`flac ${sound}`, () => away({ flac: now }, () => flacSize(now)));
    const lost = piece(`lost ${sound}`, () => minusEach(samples, made.back)), lostOpus = piece(`lost opus ${sound}`, () => minusEach(samples, opus.back));
    return { made, opus, flac, lost, lostOpus, versions: { original: original(sound), qoa: piece(`play back ${sound}`, () => playable(made.back)), opus: piece(`play opus ${sound}`, () => playable(opus.back)),
      lost: piece(`play lost ${sound}`, () => playable(lost)), lostOpus: piece(`play lost opus ${sound}`, () => playable(lostOpus)) } };
  }

  show({ made, opus, flac, lost, lostOpus }, c) {
    const { samples, rate } = this.sound, plain = samples.length * 2, bar = (label, bytes, colour, strong = true) => ({ label, value: bytes / plain, note: `${size(bytes)} (${share(bytes / plain)})`, colour, strong });
    barList(this.chart("sizes"), c, [bar("Plain", plain, c.muted), bar("FLAC", flac, c.third), bar("QOA", made.file.length, c.accent), bar("Opus", opus.size, c.second)]);
    const n = Math.round(rate * 0.004), from = Math.max(0, Math.min(samples.length - n, this.moment(samples.length) - (n >> 1))), [ctx, w, h] = prepareWave(this.chart("wave"));
    const peak = Math.max(biggest(samples, from, from + n), biggest(opus.back, from, from + n)), scale = (h / 2 - 6) / (peak * 1.1), line = (x, colour, thick) => wave(ctx, i => x[i], from, n, [0, w], h / 2, scale, colour, thick);
    waveAxis(ctx, c, w, h / 2, scale, peak);
    line(samples, c.muted, 6);
    line(opus.back, c.second, 2);
    line(made.back, c.accent, 2);
    if (this.known !== lostOpus) { this.known = lostOpus; this.quieter = [lost, lostOpus].map(x => Math.round(decibels(typical(samples)) - decibels(typical(x)))); }
    this.out("flac", "Nothing");
    this.out("qoa", `${this.quieter[0]} dB quieter`);
    this.out("opus", `${this.quieter[1]} dB quieter`);
    this.out("second", [made.file.length, opus.size].map(b => `${Math.round((b * 8) / (samples.length / rate) / 1000)}`).join(" and ") + " kb/s");
  }
}

// --- the reader's own ----------------------------------------------------------------------------

const RECORD_SECONDS = 5, SAFE = `Your sounds stay on this device. They're never uploaded or kept. Up to ${LONGEST} seconds are used.`;

export class OwnSoundSection extends HearSection {
  constructor(root, config) {
    super(root, config);
    const row = this.$(".canvas-actions"), input = document.createElement("input");
    input.type = "file";
    input.hidden = true;
    this.stage.append(input);
    // Two buttons, as phones hide files of a kind they don't know when asked for sounds.
    const ask = kind => { input.accept = kind; input.click(); };
    this.button(row, "Choose a sound", () => ask("audio/*"));
    this.button(row, "Open a .qoa file", () => ask(""));
    input.addEventListener("change", async () => {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      this.stop();
      this.say("Opening…");
      try { this.use(await readSound(file), plainName(file.name)); } catch (e) {
        console.warn(e);
        this.say("That file couldn't be used. Try a FLAC, WAV, MP3 or QOA file.");
      }
    });
    if (navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== "undefined") {
      const label = `Record ${RECORD_SECONDS} seconds`, still = matchMedia("(prefers-reduced-motion: reduce)"), mic = this.button(row, label, async () => {
        this.stop();
        mic.disabled = true;
        this.say("Waiting for permission to use the microphone…");
        mic.style.minWidth = `${mic.offsetWidth}px`;  // so that the buttons stay put as the words change
        const onStart = () => {
          this.say(`Recording for ${RECORD_SECONDS} seconds. Say or sing something!`);
          mic.classList.add("recording");
        };
        const onSound = (left, loud) => {
          mic.textContent = `Recording: ${Math.ceil(left)}`;
          if (!still.matches) mic.style.setProperty("--loud", `${Math.round(Math.sqrt(loud) * 100)}%`);
        };
        try { this.use(await record(RECORD_SECONDS, onStart, onSound), "recording"); } catch (e) {
          this.say(e.name === "NotAllowedError" ? "The microphone wasn't allowed, so nothing was recorded." : "Nothing usable was recorded. Check your microphone and try again.");
        }
        mic.classList.remove("recording");
        mic.removeAttribute("style");
        mic.textContent = label;
        mic.disabled = false;
      });
    }
    this.button(row, "Download .wav", () => this.downloadWav()).className = "download";
  }

  use(sound, title) {
    allowSound();
    forgetOwn();
    const name = setOwnSound({ ...sound, title }), menu = this.controlFor.sound.input;
    [...menu.options].find(o => o.value.startsWith("own"))?.remove();
    menu.add(new Option("Your sound", name));
    Object.assign(this.state, { sound: name, at: 0 });
    this.sync();
    this.changed();
  }

  about(name) {
    const { how, bits, sides, seconds } = soundNow(name);
    if (!how) return SAFE;
    return `${{ qoa: "That was already a QOA file, so here's what was in it, and nothing more is lost.", exact: bits > 16 ? `Your file was read exactly, then rounded from ${bits} bits to 16.` : "Your file was read exactly, number for number.",
      browser: "Your browser opened that one, and it was rounded to 16 bits.", microphone: "That's your recording, straight from the microphone." }[how]}${sides ? " It's in stereo. The charts show the left side." : ""}${seconds > LONGEST ? ` Only the first ${LONGEST} seconds are used.` : ""} ${SAFE}`;
  }

  downloadWav() {
    if (!this.result) return;
    const { made } = this.result;
    save(writeWav(this.sound.rate, made.backs), `${this.fileName()} from QOA.wav`, "audio/wav");
  }
}
