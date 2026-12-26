// Sections 6 and 7: which trick stores each pixel, and what QOI is bad at.

import { bitmap, drawPicture, prepare, text } from "./charts.js";
import { getMade, PictureDemo, rawSize, share, size } from "./picture-demo.js";
import { PICTURES } from "./pictures.js";
import { COST } from "./qoi.js";
import { keyFor, trickColours, TRICKS } from "./tricks.js";

export const KINDS = ["landscape", "dither", "blend", "mountains", "sea", "fox", "noise"];

export const MAP_HTML = `<div class="versions" role="group" aria-label="Show"><button type="button" data-view="tricks">Tricks</button><button type="button" data-view="picture">Picture</button></div>
  <div class="table-wrap"><table class="results"><thead><tr><th scope="col">Trick</th><th scope="col">Pixels</th><th scope="col">Bytes</th></tr></thead>
  <tbody>${TRICKS.map(t => `<tr><th scope="row">${keyFor(t.kind)}${t.name}</th><td></td><td></td></tr>`).join("")}</tbody></table></div>`;

/** The share of the pixels, and of the file's bytes, that go to each kind. */
export function shares({ kinds, chunks, file }) {
  const pixels = [0, 0, 0, 0, 0, 0], used = [0, 0, 0, 0, 0, 0];
  for (const k of kinds) pixels[k]++;
  for (let i = 0; i < chunks.length; i += 4) used[chunks[i]] += COST[chunks[i]];
  return { pixels: pixels.map(v => v / kinds.length), used: used.map(v => v / file.length) };
}

const parse = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** The picture, tinted with the colour of the trick that stored each pixel. */
function tint({ picture: { w, h, data }, kinds }, colours) {
  const out = new Uint8ClampedArray(data.length), tints = colours.map(parse);
  for (let i = 0, at = 0; i < kinds.length; i++, at += 4) {
    const light = 0.45 + 0.75 * (0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2]) / 255, t = tints[kinds[i]];
    out[at] = t[0] * light; out[at + 1] = t[1] * light; out[at + 2] = t[2] * light; out[at + 3] = 255;
  }
  return bitmap({ w, h, data: out });
}

export class MapSection extends PictureDemo {
  ready() {
    this.$(".versions").after(this.$(".controls"));  // everything to press sits together, above the table
    this.views = [...this.stage.querySelectorAll("[data-view]")];
    for (const b of this.views) b.addEventListener("click", () => { this.state.view = b.dataset.view; this.schedule(); });
  }

  show(made) {
    const { picture, image, file } = made, colours = trickColours(this.stage), key = made.name + colours.join();
    if (this.tinted?.key !== key) this.tinted = { key, image: tint(made, colours) };
    const [ctx, w, h] = prepare(this.chart("picture"));
    drawPicture(ctx, this.state.view === "tricks" ? this.tinted.image : image, w, h);
    for (const b of this.views) b.setAttribute("aria-pressed", b.dataset.view === this.state.view);
    const { pixels, used } = shares(made);
    this.stage.querySelectorAll(".results tbody tr").forEach((row, k) => {
      row.children[1].textContent = share(pixels[k]);
      row.children[2].textContent = share(used[k]);
    });
    this.out("raw", size(rawSize(picture)));
    this.out("qoi", `${size(file.length)} (${share(file.length / rawSize(picture))})`);
    this.out("each", `${(file.length / (picture.w * picture.h)).toFixed(2)} bytes, down from 3`);
  }
}

export class LimitsSection extends PictureDemo {
  arrive() { this.others(); }

  /** Make the rest one at a time, letting the page breathe in between. */
  async others() {
    this.sizes = {};
    for (const name of KINDS) {
      try {
        const { file, picture } = await getMade(name);
        this.sizes[name] = file.length / rawSize(picture);
      } catch { this.sizes[name] = null; }
      this.schedule();
      await new Promise(r => setTimeout(r));
    }
  }

  show({ name, picture, image, file }, c) {
    let [ctx, w, h] = prepare(this.chart("picture"));
    drawPicture(ctx, image, w, h);
    [ctx, w, h] = prepare(this.chart("kinds"));
    const tall = h / KINDS.length, room = 1.4, wide = w - 16, full = 8 + wide / room;
    KINDS.forEach((k, i) => {
      const y = i * tall, value = this.sizes?.[k], here = k === name;
      text(ctx, c, PICTURES[k].label, 8, y + 16, "left", here ? c.fg : c.muted);
      text(ctx, c, value === undefined ? "…" : value === null ? "Didn't arrive" : share(value), w - 8, y + 16, "right", here ? c.fg : c.muted);
      ctx.fillStyle = c.faint;
      ctx.fillRect(8, y + 22, wide / room, tall - 28);
      if (!value) return;
      ctx.globalAlpha = here ? 1 : 0.5;
      ctx.fillStyle = value > 1 ? c.second : c.accent;
      ctx.fillRect(8, y + 22, Math.max(1, (value * wide) / room), tall - 28);
      ctx.globalAlpha = 1;
    });
    ctx.strokeStyle = c.fg;
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    KINDS.forEach((_, i) => { ctx.moveTo(full, i * tall + 20); ctx.lineTo(full, (i + 1) * tall - 4); });
    ctx.stroke();
    ctx.setLineDash([]);
    this.out("raw", size(rawSize(picture)));
    this.out("qoi", size(file.length));
    this.out("each", `${(file.length / (picture.w * picture.h)).toFixed(2)} bytes, against 3`);
  }
}
