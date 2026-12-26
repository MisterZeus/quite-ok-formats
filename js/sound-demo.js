// SoundDemo: a sound that can be played in several versions while its charts
// follow along. The base for most sections.
//
// From Sound, Intact, without the reader's own sound. State: sound, method (the version that plays), at (the
// moment shown, 0-1), volume (0-1), and whatever else the section controls.
//
// A subclass lists its versions, charts and controls in its config, works out
// the versions in `compute(settings)`, and draws in `show(result, colours)`.

import { away } from "./away.js";
import { colours } from "./charts.js";
import { Demo, percent } from "./demo.js";
import { allowSound, Player } from "./player.js";
import { getSound, MENU, soundNow, SOUNDS } from "./sounds.js";
import { there } from "./there-and-back.js";

const SILENT = new Set(["volume", "scale", "auto", "part"]);  // and these don't change what plays
const LIGHT = new Set(["at", "method", "volume", "loud", "scale", "auto", "part"]);  // these never change the sounds themselves

/** What to tell the reader when a sound can't be made ready. */
const whatWentWrong = e => `The sound couldn't be made ready. Tap Play Sound to try again. (${e.name}: ${e.message})`;

// Whole-sound results are slow to make and big, so sections share the last few.
const recent = new Map();
export function remember(key, make) {
  if (recent.has(key)) {
    const v = recent.get(key);
    recent.delete(key);
    recent.set(key, v);
    return v;
  }
  const v = make();
  recent.set(key, v);
  if (recent.size > 24) recent.delete(recent.keys().next().value);
  return v;
}

/** Thrown when something in compute() isn't ready. settle() has it made, then tries again. */
class NotYet {
  constructor(key, make) { Object.assign(this, { key, make }); }
}

/** A sound made into QOA, and back again (there-and-back.js). Only for use in compute(), which is run again once it's ready. */
export const qoa = sound => remember(`qoa ${sound}`, () => {
  throw new NotYet(`qoa ${sound}`, wanted => away({ encode: soundNow(sound) }, () => there(soundNow(sound)), wanted));
});

/** Slow work done here, with a breath before it. Also only for use in compute(). */
export const piece = (key, make) => remember(key, () => { throw new NotYet(key, async () => {
  await new Promise(r => setTimeout(r, 16));  // long enough for the page to draw and to notice a finger
  return make();
}); });

/** Forget everything worked out from the reader's last sound, as it can be big. */
export const forgetOwn = () => { for (const key of recent.keys()) if (/ own\d/.test(key)) recent.delete(key); };

/** 16-bit whole numbers as the fractions, from -1 to 1, that browsers play. */
export const playable = (samples, by = 1) => Float32Array.from(samples, v => (Math.max(-32768, Math.min(32767, v)) * by) / 32768);

/** Do what a NotYet asks for, and remember it. */
async function getReady({ key, make }, wanted) {
  const made = await make(wanted);
  if (made !== undefined) remember(key, () => made);  // otherwise the reader moved on before its turn
}

export class SoundDemo extends Demo {
  build(stage) {
    const { versions, charts, readout, after = "" } = this.config;
    stage.innerHTML = `
      ${versions ? `<div class="versions" role="group" aria-label="Which version to hear and see"></div>` : ""}
      ${charts.map(({ name, label, side, caption, tall }) => `<figure class="chart sound${tall ? " tall" : ""}"><p class="side">↑ ${side}</p><div class="canvas-wrap"><canvas
        data-chart="${name}" role="img" aria-label="${label}"></canvas></div>
        <figcaption>${caption}</figcaption></figure>`).join("")}
      ${after}
      <div class="canvas-actions"></div>
      <p class="note" role="status"></p>
      <div class="controls"></div>
      <div class="readout"><dl>${readout.map(([name, label]) =>
        `<dt>${label}</dt><dd data-out="${name}"></dd>`).join("")}</dl><div class="actions"></div></div>`;
    this.note = this.$(".note");
    this.buttons = Object.entries(versions ?? {}).map(([name, label]) => {
      const b = this.button(this.$(".versions"), label, () => {
        this.state.method = name;
        this.changed("method");
      });
      b.dataset.version = name;
      return b;
    });
    this.buildControls([
      { kind: "select", key: "sound", label: "Sound", options: (this.config.sounds ?? MENU).map(k => [k, SOUNDS[k].label]) },
      ...this.config.controls,
      { kind: "range", key: "at", label: "Moment", min: 0, max: 1, step: 0.0005,
        format: v => `${(v * this.seconds()).toFixed(2)} s` },
      { kind: "range", key: "volume", label: "Volume", min: 0, max: 1, step: 0.01, format: percent },
    ]);
    this.player = new Player(() => this.stop());
    this.playButton = this.button(this.$(".canvas-actions"), "Play Sound", () => (this.playing ? this.stop() : this.play()));
    this.playButton.className = "main";
    this.buildReset();
    // Sound shouldn't carry on once its controls are out of reach.
    new IntersectionObserver(([e]) => { if (!e.isIntersecting && this.playing) this.stop(); }).observe(stage);
    document.addEventListener("visibilitychange", () => { if (document.hidden && this.playing) this.stop(); });
  }

  /** The sound now shown. */
  get sound() { return soundNow(this.settled?.sound ?? this.state.sound); }
  seconds() { return this.sound ? this.sound.samples.length / this.sound.rate : 8; }

  // --- getting ready --------------------------------------------------------------

  arrive() { this.settle(); }

  /** Take on the settings the sliders now show, and work out the versions. */
  async settle() {
    const wanted = { ...this.state }, turn = (this.turn = (this.turn ?? 0) + 1);
    if (!soundNow(wanted.sound) || !this.result) this.say("Getting the sound ready…");
    try {
      await getSound(wanted.sound);
      if (turn !== this.turn) return;  // the reader has moved on
      this.stage.classList.add("busy");
      const result = await this.work(wanted, () => turn === this.turn);
      if (!result) return;  // the reader has moved on
      this.stage.classList.remove("busy");
      this.result = result;
      this.settled = wanted;
      this.say(this.about(wanted.sound));
    } catch (e) {
      console.error(e);
      if (turn !== this.turn) return;
      this.stage.classList.remove("busy");
      this.cancelWait();
      this.say(whatWentWrong(e));
      return;
    }
    if (this.waiting) {
      this.cancelWait();
      this.play();
    } else if (this.playing) this.send();
    this.controlFor.at.sync();
    this.schedule();
  }

  /** Run compute(), squeezing whatever it asks for. Gives up, with null, when no longer wanted. */
  async work(wanted, still) {
    while (true) {
      try { return this.compute(wanted); } catch (e) {
        if (!(e instanceof NotYet)) throw e;
        await getReady(e, still);
        if (!still()) return null;
      }
    }
  }

  /** Words to go under the chart once a sound is ready. */
  about() { return ""; }

  say(words) { this.note.textContent = words; }

  /** Hand the player what to play. */
  send(starting = false) {
    this.player.play(this.samples(), this.sound.rate, this.state.at, starting);
  }

  /** What plays. */
  samples() { return this.result.versions[this.state.method]; }

  changed(key) {
    if (key === undefined || key === "volume") this.player.setVolume(this.state.volume);
    if (key === undefined || !LIGHT.has(key)) {
      // Wait for the slider to rest a moment, as this can take a while on a phone.
      clearTimeout(this.timer);
      if (this.near) this.timer = setTimeout(() => this.settle(), 90);
    } else if (this.playing && !SILENT.has(key)) {
      if (key === "at") this.player.silence();
      this.swap ??= requestAnimationFrame(() => {
        this.swap = null;
        if (this.playing) this.send();
      });
    }
    this.schedule();
  }

  play() {
    if (!this.result) {  // not ready yet: start as soon as it is
      if (this.waiting) return this.cancelWait();
      allowSound();
      this.waiting = true;
      this.playButton.textContent = "Getting ready…";
      this.settle();
      return;
    }
    this.player.setVolume(this.state.volume);
    this.send(true);
    this.playing = true;
    this.playButton.textContent = "Stop";
    setTimeout(() => {
      if (this.playing && this.player.blocked) this.say("Your browser is blocking sound from this page. Check its autoplay setting for this site.");
    }, 1500);
    this.follow();
  }

  /** Keep the charts with the sound, about ten times a second: slow enough to read, and easy on batteries. */
  follow() {
    clearTimeout(this.following);
    if (!this.playing) return;
    this.following = setTimeout(() => requestAnimationFrame(() => {
      if (this.playing && this.player.playing) {
        this.state.at = +this.player.heard().toFixed(4);
        this.draw();
        this.controlFor.at.sync();  // after drawing, so that the page is only laid out once
      }
      this.follow();
    }), 80);
  }

  cancelWait() {
    if (!this.waiting) return;
    this.waiting = false;
    this.playButton.textContent = "Play Sound";
  }

  stop() {
    this.cancelWait();
    this.playing = false;
    this.player.silence();
    this.playButton.textContent = "Play Sound";
  }

  // --- drawing ----------------------------------------------------------------------

  draw() {
    for (const b of this.buttons) b.setAttribute("aria-pressed", b.dataset.version === this.state.method);
    if (!this.result) return;
    this.show(this.result, colours(this.stage));
  }

  chart(name) { return this.$(`[data-chart=${name}]`); }

  /** The sample at the moment shown. */
  moment(length) { return Math.round(this.state.at * (length - 1)); }
}
