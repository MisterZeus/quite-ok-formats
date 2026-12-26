// Pictures again: see-through ones (section 6), damaged ones (9), against PNG (15), and the reader's own (17).

import { bitmap, drawPicture, prepare, text } from "./charts.js";
import { number } from "./demo.js";
import { shares, tint, trickTable } from "./map-section.js";
import { plainName, readPicture, save } from "./own-files.js";
import { getMade, PictureDemo, rawSize, share, size } from "./picture-demo.js";
import { PICTURES } from "./pictures.js";
import { canSqueeze, deflate, encode as makePng } from "./png.js";
import { ALPHA, decode, encode, END, HEADER } from "./qoi.js";
import { random } from "./random.js";
import { pixelBox } from "./sections.js";
import { trickColours, TRICKS } from "./tricks.js";

// --- see-through -------------------------------------------------------------------------

export const BACKDROPS = [["checks", "Checks"], ["sky", "Sky"], ["night", "Night"]];

/** What's behind a see-through picture. Checks are the usual sign for nothing there. */
function backdrop(ctx, name, w, h) {
  ctx.fillStyle = { checks: "#fff", sky: "#8fc4e8", night: "#1b2340" }[name];
  ctx.fillRect(0, 0, w, h);
  if (name !== "checks") return;
  const step = w / 30;
  ctx.fillStyle = "#cfcfd4";
  for (let y = 0; y * step < h; y++) for (let x = y % 2; x < 30; x += 2) ctx.fillRect(x * step, y * step, step, step);
}

export class ClearSection extends PictureDemo {
  ready() {
    this.onPoint("picture", (x, y) => {
      const { w, h } = this.made.picture;
      this.state.at = (Math.floor(y * h) * w + Math.floor(x * w)) / (w * h - 1);
    });
  }

  changed(key) {
    this.state.picture = this.state.soft ? "balloon" : "cutout";
    super.changed(key);
  }

  show(made, c) {
    const { picture, image, file, kinds, used } = made, i = this.pixelAt(), [ctx, w, h] = prepare(this.chart("picture"));
    backdrop(ctx, this.state.behind, w, h);
    if (this.state.tricks) {
      const key = made.name + trickColours(this.stage).join();
      if (this.tinted?.key !== key) this.tinted = { key, image: tint(made, trickColours(this.stage)) };
      drawPicture(ctx, this.tinted.image, w, h);
    } else drawPicture(ctx, image, w, h);
    pixelBox(ctx, c, picture, i, w, h);
    const a = picture.data[i * 4 + 3], plain = picture.w * picture.h * 4;
    this.out("solid", a === 0 ? "0: nothing there" : a === 255 ? "255: solid" : `${a} of 255`);
    this.out("stored", TRICKS[kinds[i]].name);
    this.out("alpha", `${number(used[ALPHA] / 5)}, at 5 bytes each`);
    this.out("raw", size(plain));
    this.out("qoi", `${size(file.length)} (${share(file.length / plain)})`);
  }
}

// --- damage --------------------------------------------------------------------------------

/** A copy of a file with some bits flipped, the first at `at` (0-1) and the rest anywhere, but never in the header or the end. */
export function flipBits(file, at, count, turn) {
  const next = random(200 + turn), out = file.slice(), from = HEADER * 8, room = (file.length - HEADER - END.length) * 8, seen = new Set([Math.min(room - 1, Math.floor(at * room / 8) * 8 + turn % 8)]);
  while (seen.size < Math.min(count, room)) seen.add(Math.floor(next() * room));
  for (const bit of seen) out[(from + bit) >> 3] ^= 128 >> (bit & 7);
  return out;
}

export class BrokenSection extends PictureDemo {
  ready() {
    this.button(this.$(".again"), "Flip other bits", () => { this.state.turn++; this.schedule(); });
  }

  show(made, c) {
    const { picture, image, file, name } = made, { at, flips, turn, method } = this.state, key = [name, at, flips, turn].join();
    if (this.broken?.key !== key) {
      const got = decode(flipBits(file, at, flips, turn), true), { data } = picture, marks = new Uint8ClampedArray(data.length);
      let wrong = 0, first = -1;
      for (let i = 0; i < data.length; i += 4) {
        const off = Math.max(Math.abs(data[i] - got.data[i]), Math.abs(data[i + 1] - got.data[i + 1]), Math.abs(data[i + 2] - got.data[i + 2]));
        if (off) { wrong++; if (first < 0) first = i / 4; }
        marks[i] = marks[i + 1] = marks[i + 2] = off ? 95 + off * 0.63 : 0;
        marks[i + 3] = 255;
      }
      this.broken = { key, image: bitmap(got), marks: bitmap({ ...got, data: marks }), wrong, first };
    }
    const { wrong, first } = this.broken, n = picture.w * picture.h, [ctx, w, h] = prepare(this.chart("picture"));
    drawPicture(ctx, { original: image, damaged: this.broken.image, changes: this.broken.marks }[method], w, h);
    this.pressed(method);
    this.out("first", first < 0 ? "None" : `Row ${number(Math.floor(first / picture.w) + 1)} of ${number(picture.h)}`);
    this.out("wrong", `${number(wrong)} (${share(wrong / n)})`);
  }
}

// --- against PNG -----------------------------------------------------------------------------

export const PNG_KINDS = ["fox", "sea", "mountains", "landscape", "dither", "blend", "noise"];
const pngs = new Map();
/** A picture as PNG, and its QOI file squeezed again. Made once. */
const getPng = name => {
  if (!pngs.has(name)) pngs.set(name, getMade(name).then(async ({ picture, file }) => ({ png: await makePng(picture), zipped: (await deflate(file)).length })));
  return pngs.get(name);
};

export class PngSection extends PictureDemo {
  ready() { this.rowsChoose("both", PNG_KINDS); }

  arrive() { this.others(); }

  /** One at a time, letting the page breathe in between. */
  async others() {
    this.sizes = {};
    if (!canSqueeze()) return void (this.$(".note").textContent = "Your browser can't make the PNG files for this section. A newer one could.");
    for (const name of PNG_KINDS) {
      try {
        const { file, picture } = await getMade(name), { png, zipped } = await getPng(name);
        this.sizes[name] = { qoi: file.length, png: png.length, zipped, raw: rawSize(picture) };
      } catch (e) { console.error(e); }
      this.schedule();
      await new Promise(r => setTimeout(r));
    }
  }

  show({ name, picture, image, file }, c) {
    let [ctx, w, h] = prepare(this.chart("picture"));
    drawPicture(ctx, image, w, h);
    [ctx, w, h] = prepare(this.chart("both"));
    const tall = h / PNG_KINDS.length, wide = (w - 16) / 1.4;
    PNG_KINDS.forEach((k, i) => {
      const y = i * tall, got = this.sizes?.[k], here = k === name;
      text(ctx, c, PICTURES[k].label, 8, y + 16, "left", here ? c.fg : c.muted);
      text(ctx, c, got ? `${share(got.qoi / got.raw)} / ${share(got.png / got.raw)}` : "…", w - 8, y + 16, "right", here ? c.fg : c.muted);
      ctx.globalAlpha = here ? 1 : 0.5;
      ["qoi", "png"].forEach((kind, row) => {
        ctx.fillStyle = c.faint;
        ctx.fillRect(8, y + 22 + row * 11, wide, 9);
        if (!got) return;
        ctx.fillStyle = row ? c.third : c.accent;
        ctx.fillRect(8, y + 22 + row * 11, Math.max(1.5, (got[kind] / got.raw) * wide), 9);
      });
      ctx.globalAlpha = 1;
    });
    const got = this.sizes?.[name];
    this.out("raw", size(rawSize(picture)));
    this.out("qoi", size(file.length));
    this.out("png", got ? size(got.png) : "…");
    this.out("zipped", got ? size(got.zipped) : "…");
  }
}

// --- the reader's own --------------------------------------------------------------------------

export const OWN_HTML = trickTable(TRICKS);
const SAFE = "Your pictures stay on this device. They're never uploaded or kept.";

export class OwnPictureSection extends PictureDemo {
  ready() {
    const row = this.$(".again"), input = document.createElement("input");
    input.type = "file";
    input.hidden = true;
    this.stage.append(input);
    // Two buttons, as phones hide files of a kind they don't know when asked for pictures.
    const ask = kind => { input.accept = kind; input.click(); };
    this.button(row, "Choose a picture", () => ask("image/*")).className = "main";
    this.button(row, "Open a .qoi file", () => ask(""));
    input.addEventListener("change", () => { const file = input.files[0]; input.value = ""; if (file) this.open(file); });
    this.saveQoi = this.button(row, "Download .qoi", () => save(this.made.file, `${this.made.title ?? this.made.name}.qoi`, "image/qoi"));
    this.savePng = this.button(row, "Download .png", async () => {
      this.savePng.disabled = true;
      try { save(await this.getPng(this.made), `${this.made.title ?? this.made.name}.png`, "image/png"); } finally { this.savePng.disabled = false; }
    });
    this.saveQoi.classList.add("download");
    this.savePng.classList.add("download");
    this.$(".versions").after(this.$(".controls"));
    this.say(SAFE);
  }

  say(words) { this.$(".note").textContent = words; }

  async open(blob) {
    this.say("Opening…");
    await new Promise(r => setTimeout(r, 30));  // so that the words show before the work starts
    try {
      const { picture, how, size: before } = await readPicture(blob), big = picture.w * picture.h > 1e6;
      const made = { name: "own", title: plainName(blob.name ?? "picture"), picture, image: bitmap(picture), how, before, ...encode(picture, !big) };
      this.own = made;
      const menu = this.controlFor.picture.input;
      if (![...menu.options].some(o => o.value === "own")) menu.add(new Option("Your picture", "own"));
      this.state.picture = "own";
      this.made = null;
      this.sync();
      this.schedule();
      this.say(`${{ qoi: "That was already a QOI file, so here's what was in it.", exact: "Your file was read exactly, pixel for pixel.", browser: "Your browser opened that one, and passed its pixels on.",
        shrunk: `That was very big, so it was shrunk to ${number(picture.w)} by ${number(picture.h)}.`, altered: "Your browser slightly changes the pixels that pages read, to protect your privacy. So this copy has faint specks, and is bigger than it should be. PNG files don't have this problem here." }[how]} ${SAFE}`);
    } catch (e) {
      console.warn(e);
      this.say(e.message === "Too big" ? "That picture is too big for this page. Try one under 13 million pixels." : "That file couldn't be opened. Try a JPEG, PNG, WebP or QOI picture.");
    }
  }

  /** The reader's picture is kept here, not in the shared cache, so that the last one can be forgotten. */
  fetchMade(name) { return name === "own" ? Promise.resolve(this.own) : super.fetchMade(name); }

  getPng(made) { return (made.png ??= made.name === "own" ? makePng(made.picture) : getPng(made.name).then(p => p.png)); }

  show(made, c) {
    const { picture, image, file, used } = made, { method } = this.state, canvas = this.chart("picture"), colours = trickColours(this.stage);
    // Any shape of picture, but never so tall that the buttons are off the screen.
    canvas.style.aspectRatio = `${Math.max(picture.w / picture.h, 0.8)}`;
    const [ctx, w, h] = prepare(canvas), by = Math.min(w / picture.w, h / picture.h), pw = picture.w * by, ph = picture.h * by, key = made.name + made.title + colours.join();
    if (method === "tricks" && (this.tinted?.key !== key || this.tinted.made !== made)) this.tinted = { key, made, image: tint(made, colours) };
    ctx.translate((w - pw) / 2, (h - ph) / 2);
    if (picture.channels === 4) backdrop(ctx, "checks", pw, ph);
    drawPicture(ctx, method === "tricks" ? this.tinted.image : image, pw, ph);
    this.pressed(method);
    const { pixels, used: part } = shares(made), plain = picture.w * picture.h * picture.channels;
    this.stage.querySelectorAll(".results tbody tr").forEach((row, k) => {
      row.children[1].textContent = share(pixels[k]);
      row.children[2].textContent = share(part[k]);
    });
    this.out("shape", `${number(picture.w)} × ${number(picture.h)}`);
    this.out("before", made.before ? size(made.before) : "Made here");
    this.out("raw", size(plain));
    this.out("qoi", `${size(file.length)} (${share(file.length / plain)})`);
    if (made.pngSize) this.out("png", `${size(made.pngSize)} (${share(made.pngSize / plain)})`);
    else if (!canSqueeze()) { this.out("png", "Not in this browser"); this.savePng.disabled = true; }
    else {
      this.out("png", "…");
      this.getPng(made).then(png => { made.pngSize = png.length; if (this.made === made) this.schedule(); }).catch(e => { console.error(e); this.out("png", "Couldn't be made"); });
    }
    if (made.wrong === undefined) {
      const back = new Uint32Array(decode(file).data.buffer), first = new Uint32Array(picture.data.buffer, picture.data.byteOffset, back.length);
      made.wrong = back.reduce((n, v, i) => n + (v !== first[i]), 0);
    }
    this.out("changed", number(made.wrong));
  }
}
