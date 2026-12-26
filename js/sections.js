// Sections 1 to 4: reading order, and QOI's four tricks.

import { bitmap, drawPicture, minus, outline, prepare, text } from "./charts.js";
import { number } from "./demo.js";
import { bytes, colourOf, PictureDemo, rawSize, rgb, share } from "./picture-demo.js";
import { decode, FULL, kindOfChange, placeOf, RUN, TINY } from "./qoi.js";
import { trickColours, TRICKS } from "./tricks.js";

const LINE = 24;  // pixels shown in the line of the latest ones

/** Fade the pixels that haven't been read yet. */
export function veil(ctx, c, { w: cols, h: rows }, i, w, h) {
  const x = i % cols, y = Math.floor(i / cols), sx = w / cols, sy = h / rows;
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = c.bg;
  ctx.fillRect((x + 1) * sx, y * sy, w - (x + 1) * sx, sy);
  ctx.fillRect(0, (y + 1) * sy, w, h);
  ctx.globalAlpha = 1;
}

export function pixelBox(ctx, c, { w: cols, h: rows }, i, w, h) {
  const sx = w / cols, sy = h / rows;
  outline(ctx, c, (i % cols) * sx, Math.floor(i / cols) * sy, sx, sy);
}

/** Section 1: a picture read as one long line, and put back again. */
export class LineSection extends PictureDemo {
  ready() {
    this.onPoint("picture", (x, y) => {
      const { w, h } = this.made.picture;
      this.state.at = (Math.floor(y * h) * w + Math.floor(x * w)) / (w * h - 1);
    });
    const save = this.button(this.$(".readout .actions"), "Download .qoi", () => {
      const link = document.createElement("a"), url = URL.createObjectURL(new Blob([this.made.file], { type: "image/qoi" }));
      link.href = url;
      link.download = `${PICTURES_FILE[this.made.name] ?? this.made.name}.qoi`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    save.className = "download";
  }

  show(made, c) {
    const { picture, image, file } = made, i = this.pixelAt();
    let [ctx, w, h] = prepare(this.chart("picture"));
    drawPicture(ctx, image, w, h);
    veil(ctx, c, picture, i, w, h);
    pixelBox(ctx, c, picture, i, w, h);

    [ctx, w, h] = prepare(this.chart("line"));
    const wide = w / LINE;
    for (let k = 0; k < LINE; k++) {
      const n = i - LINE + 1 + k;
      if (n < 0) continue;
      ctx.fillStyle = rgb(colourOf(picture, n));
      ctx.fillRect(k * wide, 0, wide + 0.5, h);
    }
    outline(ctx, c, (LINE - 1) * wide - 1, 1, wide, h - 2);

    this.out("pixel", `${number(i + 1)} of ${number(this.count)}`);
    this.out("colour", colourOf(picture, i).join(", "));
    this.out("raw", bytes(rawSize(picture)));
    this.out("qoi", `${bytes(file.length)} (${share(file.length / rawSize(picture))})`);
    if (this.checked !== made) {
      this.checked = made;
      const back = decode(file).data;
      let wrong = 0;
      for (let at = 0; at < back.length; at += 4) if ([0, 1, 2, 3].some(k => back[at + k] !== picture.data[at + k])) wrong++;
      this.wrong = wrong;
    }
    this.out("changed", number(this.wrong));
  }
}
const PICTURES_FILE = { little: "little-landscape", tinyfox: "little-fox" };

/** One row, with each different colour as its own shade of grey, spread evenly from dark to light. */
export function spreadOut(picture, row) {
  const { w } = picture, key = Array.from({ length: w }, (_, x) => { const [r, g, b] = colourOf(picture, row * w + x); return r * 65536 + g * 256 + b; });
  const light = v => 0.2126 * (v >> 16) + 0.7152 * (v >> 8 & 255) + 0.0722 * (v & 255);
  const order = [...new Set(key)].sort((a, b) => light(a) - light(b) || a - b), rank = new Map(order.map((v, k) => [v, k]));
  const data = new Uint8ClampedArray(w * 4);
  key.forEach((v, x) => data.fill(30 + 210 * (order.length > 1 ? rank.get(v) / (order.length - 1) : 0.5), x * 4, x * 4 + 3).fill(255, x * 4 + 3, x * 4 + 4));
  return { w, h: 1, data };
}

/** Section 2: runs of the same colour along one row. */
export class RunSection extends PictureDemo {
  ready() { this.onPoint("picture", (_, y) => { this.state.row = y; }); }

  show(made, c) {
    const { picture, image, chunks, kinds } = made, { w: cols, h: rows } = picture, row = Math.min(rows - 1, Math.floor(this.state.row * rows));
    let [ctx, w, h] = prepare(this.chart("picture"));
    drawPicture(ctx, image, w, h);
    const tall = Math.max(4, h / rows);
    outline(ctx, c, 1, ((row + 0.5) / rows) * h - tall / 2, w - 2, tall);

    // Stretches of one colour in this row, from the pixels themselves.
    const stretches = [];
    for (let x = 0; x < cols; x++) {
      const at = row * cols + x;
      if (x && kinds[at] === RUN) stretches.at(-1)[1]++;
      else stretches.push([x, 1]);
    }
    [ctx, w, h] = prepare(this.chart("row"));
    const bar = h - 26;
    ctx.imageSmoothingEnabled = false;
    if (this.state.spread) ctx.drawImage(bitmap(spreadOut(picture, row)), 0, 0, cols, 1, 0, 0, w, bar);
    else ctx.drawImage(image, 0, row, cols, 1, 0, 0, w, bar);
    ctx.strokeStyle = c.fg;
    ctx.lineWidth = 1;
    for (const [x, n] of stretches) {
      const a = (x / cols) * w, b = ((x + n) / cols) * w;
      ctx.beginPath();
      if (b - a < 4) {  // no room for a bracket: just a tick
        ctx.moveTo((a + b) / 2, bar + 3); ctx.lineTo((a + b) / 2, bar + 8);
        ctx.stroke();
        continue;
      }
      ctx.moveTo(a + 1.5, bar + 3); ctx.lineTo(a + 1.5, bar + 8); ctx.lineTo(b - 1.5, bar + 8); ctx.lineTo(b - 1.5, bar + 3);
      ctx.stroke();
      if (b - a > 26) text(ctx, c, `${n}`, (a + b) / 2, bar + 22, "center", c.fg);
    }
    let cost = 0;
    const from = row * cols, to = from + cols;
    for (let k = 0; k < chunks.length; k += 4) {
      const start = chunks[k + 1];
      if (start >= to) break;
      if (start >= from) cost += [1, 1, 1, 2, 4, 5][chunks[k]];
    }
    this.out("stretches", number(stretches.length));
    this.out("longest", `${number(Math.max(...stretches.map(s => s[1])))} pixels`);
    this.out("raw", bytes(cols * 3));
    this.out("cost", bytes(cost));
    this.out("all", share(kinds.reduce((n, k) => n + (k === RUN), 0) / kinds.length));
  }
}

/** Section 3: the 64 remembered colours. */
export class SeenSection extends PictureDemo {
  ready() {
    this.onPoint("picture", (x, y) => {
      const { w, h } = this.made.picture;
      this.state.at = (Math.floor(y * h) * w + Math.floor(x * w)) / (w * h - 1);
    });
    for (const [label, way] of [["Last one used", -1], ["Next one used", 1]]) {
      this.button(this.$(".jumps"), label, () => {
        const { kinds } = this.made;
        let i = this.pixelAt() + way;
        while (i >= 0 && i < kinds.length && kinds[i] !== 1) i += way;
        if (i < 0 || i >= kinds.length) return;
        this.state.at = i / (kinds.length - 1);
        this.sync();
        this.schedule();
      });
    }
  }

  show({ picture, image, kinds }, c) {
    const i = this.pixelAt(), colour = colourOf(picture, i), place = placeOf(...colour, 255), kind = kinds[i];
    let [ctx, w, h] = prepare(this.chart("picture"));
    drawPicture(ctx, image, w, h);
    veil(ctx, c, picture, i, w, h);
    pixelBox(ctx, c, picture, i, w, h);

    const memory = Array(64);
    for (let k = 0; k < i; k++) { const v = colourOf(picture, k); memory[placeOf(...v, 255)] = v; }
    [ctx, w, h] = prepare(this.chart("memory"));
    const cols = 16, cell = w / cols, tall = h / 4;
    memory.forEach((v, k) => {
      ctx.fillStyle = rgb(v);
      ctx.fillRect((k % cols) * cell + 1, Math.floor(k / cols) * tall + 1, cell - 2, tall - 2);
    });
    for (let k = 0; k < 64; k++) {
      if (memory[k]) continue;
      ctx.strokeStyle = c.line;
      ctx.lineWidth = 1;
      ctx.strokeRect((k % cols) * cell + 1.5, Math.floor(k / cols) * tall + 1.5, cell - 3, tall - 3);
    }
    outline(ctx, c, (place % cols) * cell + 2, Math.floor(place / cols) * tall + 2, cell - 4, tall - 4);

    const sum = colour[0] * 3 + colour[1] * 5 + colour[2] * 7 + 255 * 11, there = memory[place];
    this.out("colour", colour.join(", "));
    this.out("place", `${place}, from ${number(sum)}`);
    this.out("there", !there ? "Nothing yet" : there.join() === colour.join() ? "This very colour" : "Another colour");
    this.out("stored", kind === RUN ? "Same as the last" : kind === 1 ? "Yes: 1 byte" : "No: try the next");
    this.out("all", share(kinds.reduce((n, k) => n + (k === 1), 0) / kinds.length));
  }
}

const REACH = 44;  // changes shown on the chart, either way

/** Section 4: which changes in colour fit into one byte, or two. */
export class ChangeSection extends PictureDemo {
  ready() {
    this.onPoint("fit", (x, y) => {
      this.state.red = Math.round((x * 2 - 1) * REACH);
      this.state.blue = Math.round((1 - y * 2) * REACH);
    });
  }

  /** How often each change comes up in the picture, by green, then red and blue. */
  tally(made) {
    if (this.counted === made) return this.changes;
    this.counted = made;
    const { picture: { data }, kinds } = made, found = new Map();
    for (let i = 1; i < kinds.length; i++) {
      if (kinds[i] < TINY) continue;
      const [r, g, b] = [0, 1, 2].map(k => data[i * 4 + k] - data[i * 4 + k - 4]);
      if (!found.has(g)) found.set(g, new Map());
      const key = `${r},${b}`, list = found.get(g);
      list.set(key, (list.get(key) ?? 0) + 1);
    }
    return (this.changes = found);
  }

  show(made, c) {
    const { red, green, blue } = this.state, colours = trickColours(this.stage), kind = kindOfChange(red, green, blue);
    const [ctx, w, h] = prepare(this.chart("fit")), step = w / (REACH * 2 + 1), x = v => (v + REACH) * step, y = v => (REACH - v) * step;
    const box = (r0, r1, b0, b1, colour) => {
      ctx.fillStyle = colour;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(x(r0), y(b1), (r1 - r0 + 1) * step, (b1 - b0 + 1) * step);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2;
      ctx.strokeRect(x(r0), y(b1), (r1 - r0 + 1) * step, (b1 - b0 + 1) * step);
    };
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const v of [-40, -20, 0, 20, 40]) {
      ctx.moveTo(x(v) + step / 2, 0); ctx.lineTo(x(v) + step / 2, h);
      ctx.moveTo(0, y(v) + step / 2); ctx.lineTo(w, y(v) + step / 2);
    }
    ctx.stroke();
    if (green >= -32 && green <= 31) box(green - 8, green + 7, green - 8, green + 7, colours[3]);
    if (green >= -2 && green <= 1) box(-2, 1, -2, 1, colours[2]);

    const list = this.tally(made).get(green) ?? new Map(), most = Math.max(1, ...list.values());
    let total = 0, fits = 0;
    ctx.fillStyle = c.fg;
    for (const [key, n] of list) {
      const [r, b] = key.split(",").map(Number);
      total += n;
      if (kindOfChange(r, green, b) !== FULL) fits += n;
      if (Math.abs(r) > REACH || Math.abs(b) > REACH) continue;
      ctx.globalAlpha = 0.25 + 0.75 * Math.sqrt(n / most);
      ctx.fillRect(x(r), y(b), Math.max(1.5, step), Math.max(1.5, step));
    }
    ctx.globalAlpha = 1;
    outline(ctx, c, x(red) - 3, y(blue) - 3, step + 6, step + 6);
    for (const v of [-40, -20, 20, 40]) {
      text(ctx, c, minus(v), x(v) + step / 2, h - 6);
      if (v > -40) text(ctx, c, minus(v), 6, y(v) + step / 2 + 4, "left");  // the corner is taken
    }

    // A middling colour, so there's room to change in both directions.
    const from = [128, 128, 128], to = [128 + red, 128 + green, 128 + blue];
    const [ctx2, w2, h2] = prepare(this.chart("pair"));
    ctx2.fillStyle = rgb(from);
    ctx2.fillRect(0, 0, w2 / 2, h2);
    ctx2.fillStyle = rgb(to);
    ctx2.fillRect(w2 / 2, 0, w2 / 2, h2);

    this.out("stored", `${TRICKS[kind].name}: ${kind === FULL ? 4 : kind === TINY ? 1 : 2} byte${kind === TINY ? "" : "s"}`);
    this.out("against", `Red ${minus(red - green)}, blue ${minus(blue - green)}`);
    this.out("fits", total ? `${share(fits / total)} of ${number(total)}` : "None in this picture");
  }
}
