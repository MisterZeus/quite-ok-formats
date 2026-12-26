// PictureDemo: what every section about pictures shares. It loads the picture, makes a
// real QOI file of it, and lays out the charts, controls and readout.
//
// A subclass fills in `show(made, c)`, where `made` is { name, picture, image, file, kinds, chunks }.

import { bitmap, colours } from "./charts.js";
import { Demo } from "./demo.js";
import { getPicture, PICTURES } from "./pictures.js";
import { encode } from "./qoi.js";

const GETTING = "Getting the picture…", LOST = "The picture didn't arrive. Check your connection, then choose it again.";
const cache = new Map();

/** A picture and its QOI file, made once and shared by every section. */
export function getMade(name) {
  if (!cache.has(name)) {
    const job = getPicture(name).then(picture => ({ name, picture, image: bitmap(picture), ...encode(picture) }));
    job.catch(() => cache.delete(name));
    cache.set(name, job);
  }
  return cache.get(name);
}

export const bytes = v => `${v.toLocaleString("en-GB")} bytes`;
export const size = v => (v < 1e4 ? bytes(v) : v < 999500 ? `${(v / 1000).toFixed(v < 1e5 ? 1 : 0)} kB` : `${(v / 1e6).toFixed(1)} MB`);
export const rawSize = ({ w, h }) => w * h * 3;
export const share = v => (v === 0 ? "0%" : v > 0 && v < 0.0005 ? "under 0.1%" : `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`);
export class PictureDemo extends Demo {
  build(stage) {
    const { charts = [], before = "", after = "", readout, pictures, controls } = this.config;
    stage.innerHTML = `${before}${charts.map(({ name, label, caption, type = "picture" }) => `
      <figure class="chart ${type}"><div class="canvas-wrap"><canvas data-chart="${name}" role="img" aria-label="${label}"></canvas></div>
      ${caption ? `<figcaption>${caption}</figcaption>` : ""}</figure>`).join("")}${after}
      <p class="note" role="status"></p>
      <div class="controls"></div>
      <div class="readout"><dl>${readout.map(([key, label]) => `<dt>${label}</dt><dd data-out="${key}"></dd>`).join("")}</dl><div class="actions"></div></div>`;
    const choose = pictures && { kind: "select", key: "picture", label: "Picture", options: pictures.map(p => [p, PICTURES[p].label]) };
    this.buildControls([...(choose ? [choose] : []), ...controls]);
    this.buildReset();
    this.views = [...stage.querySelectorAll("[data-view]")];
    for (const b of this.views) b.addEventListener("click", () => { this.state.method = b.dataset.view; this.schedule(); });
    this.ready();
  }

  /** The page parts are in place: listen for taps and add buttons here. */
  ready() {}

  chart(name) { return this.$(`[data-chart=${name}]`); }

  /** Call back with where the reader taps or drags on a chart, as shares of its width and height. */
  onPoint(name, f) {
    const canvas = this.chart(name);
    canvas.classList.add("touchable");
    const point = e => {
      const box = canvas.getBoundingClientRect(), keep = v => Math.min(0.9999, Math.max(0, v));
      f(keep((e.clientX - box.left) / box.width), keep((e.clientY - box.top) / box.height));
      this.sync();
      this.changed();
    };
    canvas.addEventListener("click", point);
    canvas.addEventListener("pointermove", e => { if (e.buttons && e.pointerType === "mouse") point(e); });
  }

  /** Let a chart with a row for each picture choose between them. The menu does the same for keyboards. */
  rowsChoose(name, pictures) {
    this.onPoint(name, (_, y) => { this.state.picture = pictures[Math.floor(y * pictures.length)]; });
    this.chart(name).classList.add("rows");
  }

  changed(key) {
    if (key === "picture" || !key) this.pictureChanged?.();
    this.schedule();
  }

  async draw() {
    const name = this.state.picture;
    if (this.made?.name !== name) {
      const note = this.$(".note"), wait = setTimeout(() => (note.textContent = GETTING), 300);
      // Several draws can wait for one picture, so don't take another's message for the words to put back.
      if (![GETTING, LOST].includes(note.textContent)) this.words = note.textContent;
      try {
        const made = await this.fetchMade(name);
        if (this.state.picture !== name) return;  // the reader has moved on
        this.made = made;
        note.textContent = this.words;
      } catch (e) {
        console.error(e);
        if (this.state.picture === name) note.textContent = LOST;
        return;
      } finally { clearTimeout(wait); }
    }
    this.show(this.made, colours(this.stage));
  }

  fetchMade(name) { return getMade(name); }

  /** Show which version is chosen. */
  pressed(method) { for (const b of this.views) b.setAttribute("aria-pressed", b.dataset.view === method); }

  /** The number of the pixel that a slider from 0 to 1000 points at. */
  pixelAt(at = this.state.at) { return Math.min(this.count - 1, Math.round(at * (this.count - 1))); }
  get count() { return this.made ? this.made.picture.w * this.made.picture.h : 1; }
}

/** The colour of pixel i, as [red, green, blue]. Before the first, it's black. */
export const colourOf = ({ data }, i) => (i < 0 ? [0, 0, 0] : [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
export const rgb = ([r, g, b]) => `rgb(${r}, ${g}, ${b})`;
