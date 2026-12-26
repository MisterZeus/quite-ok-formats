// Section 5: a real QOI file, one chunk at a time.

import { drawPicture, minus, outline, prepare } from "./charts.js";
import { number } from "./demo.js";
import { bytes, colourOf, PictureDemo } from "./picture-demo.js";
import { change, COST, FULL, HEADER, RUN, SEEN, TINY } from "./qoi.js";
import { veil } from "./sections.js";
import { keyFor, SOLID, TRICKS } from "./tricks.js";

const bits = (v, n) => v.toString(2).padStart(n, "0");
const hex = v => v.toString(16).toUpperCase().padStart(2, "0");

/**
 * What was tapped, out of many small things in a box that listens for them all. Firefox on Android may say it was the
 * box itself, and a finger can land in a gap, so if need be this finds the nearest from where the tap was.
 */
export function tapped(e, selector, reach = 24) {
  const hit = e.target.closest(selector);
  if (hit) return hit;
  let best = null, least = reach;
  for (const thing of e.currentTarget.querySelectorAll(selector)) {
    const { left, right, top, bottom } = thing.getBoundingClientRect();
    const away = Math.hypot(Math.max(left - e.clientX, 0, e.clientX - right), Math.max(top - e.clientY, 0, e.clientY - bottom));
    if (away < least) { least = away; best = thing; }
  }
  return best;
}

export const STEPS_HTML = `<div class="canvas-actions steps"></div>
  <div class="bytes" tabindex="0" role="group" aria-label="The bytes of the file"></div>
  <p class="legend">${SOLID.map(t => `<span class="nowrap">${keyFor(t.kind)}${t.name}</span>`).join(" ")}</p>
  <div class="table-wrap"><table class="meanings"><caption></caption><thead><tr><th scope="col">Bits</th><th scope="col">Meaning</th></tr></thead><tbody></tbody></table></div>`;

/** What the bits of a chunk say: [bits, meaning]. */
export function meanings(kind, file, at, before, after) {
  const v = file[at], next = file[at + 1], [dr, dg, db] = after.map((x, k) => change(before[k], x));
  const by = d => (d ? `${d > 0 ? "up" : "down"} ${Math.abs(d)}` : "stays put");
  if (kind === RUN) return [["11", "Same again"], [bits(v & 63, 6), `${(v & 63) + 1} pixel${v & 63 ? "s" : ""}. It's stored as one less, since a run of none is never needed`]];
  if (kind === SEEN) return [["00", "Seen it"], [bits(v & 63, 6), `Look in place ${v & 63}`]];
  if (kind === TINY) return [["01", "Tiny change"], ...["Red", "Green", "Blue"].map((name, k) => [bits((v >> (4 - 2 * k)) & 3, 2), `${name} ${by([dr, dg, db][k])}`])];
  if (kind !== FULL) return [["10", "Small change"], [bits(v & 63, 6), `Green ${by(dg)}`],
    [bits(next >> 4, 4), `Red's change is green's ${plus(dr - dg)}, so red ${by(dr)}`], [bits(next & 15, 4), `Blue's change is green's ${plus(db - dg)}, so blue ${by(db)}`]];
  return [["11111110", "In full"], ...["Red", "Green", "Blue"].map((name, k) => [bits(after[k], 8), `${name} ${after[k]}`])];
}
const plus = v => (v < 0 ? `${minus(v)}` : `+${v}`);

export class StepsSection extends PictureDemo {
  ready() {
    const row = this.$(".steps");
    this.back = this.button(row, "Back", () => this.move(-1));
    this.next = this.button(row, "Next", () => this.move(1));
    this.next.className = "main";
    this.$(".bytes").addEventListener("click", e => this.tapByte(tapped(e, "[data-chunk]")));
    this.onPoint("picture", (x, y) => {
      const { picture: { w, h }, chunks } = this.made, i = Math.floor(y * h) * w + Math.floor(x * w);
      let k = 0;
      while (chunks[(k + 1) * 4 + 1] <= i) k++;
      this.state.at = k / (chunks.length / 4 - 1);
    });
  }

  /** Go to the chunk that a tapped byte belongs to, and bring the picture back if it's off the screen. */
  tapByte(byte) {
    if (!byte || !this.made) return;
    this.state.at = byte.dataset.chunk / (this.made.chunks.length / 4 - 1);
    this.sync();
    this.schedule();
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.chart("picture").scrollIntoView({ block: "nearest", behavior: calm ? "instant" : "smooth" });
  }

  /** List every byte, once for each picture, and mark the ones in this chunk. */
  markBytes(file, chunks, now) {
    const list = this.$(".bytes");
    if (this.listed !== file) {
      this.listed = file;
      let html = "";
      for (let k = 0; k < chunks.length / 4; k++) {
        const kind = chunks[k * 4], from = chunks[k * 4 + 3];
        for (let p = from; p < from + COST[kind]; p++) html += `<i class="trick-${TRICKS[kind].key}" data-chunk="${k}">${hex(file[p])}</i>`;
      }
      list.innerHTML = html;
    }
    for (const byte of list.querySelectorAll(".now")) byte.classList.remove("now");
    const marked = [...list.querySelectorAll(`[data-chunk="${now}"]`)];
    for (const byte of marked) byte.classList.add("now");
    // Only move the list if the marked bytes are out of sight, so a tapped one stays under the finger.
    const top = marked[0].offsetTop - list.offsetTop, bottom = marked.at(-1).offsetTop - list.offsetTop + marked[0].offsetHeight;
    if (top < list.scrollTop || bottom > list.scrollTop + list.clientHeight) list.scrollTop = (top + bottom - list.clientHeight) / 2;
  }

  /** The chunk on show. */
  get now() { return Math.round(this.state.at * (this.made.chunks.length / 4 - 1)); }

  move(by) {
    if (!this.made) return;
    const last = this.made.chunks.length / 4 - 1;
    this.state.at = Math.min(last, Math.max(0, this.now + by)) / last;
    this.sync();
    this.schedule();
  }

  show({ picture, image, file, chunks }, c) {
    const now = this.now, last = chunks.length / 4 - 1, [kind, first, n, at] = chunks.subarray(now * 4, now * 4 + 4);
    const [ctx, w, h] = prepare(this.chart("picture")), { w: cols, h: rows } = picture, sx = w / cols, sy = h / rows;
    drawPicture(ctx, image, w, h);
    veil(ctx, c, picture, first + n - 1, w, h);
    for (let i = first; i < first + n;) {  // a run can carry on over several rows
      const x = i % cols, wide = Math.min(cols - x, first + n - i);
      outline(ctx, c, x * sx, Math.floor(i / cols) * sy, wide * sx, sy);
      i += wide;
    }

    this.markBytes(file, chunks, now);
    const after = colourOf(picture, first), before = colourOf(picture, first - 1);
    this.$(".meanings caption").textContent = `Chunk ${number(now + 1)} of ${number(last + 1)}: ${COST[kind]} byte${COST[kind] > 1 ? "s" : ""}`;
    this.$(".meanings tbody").innerHTML = meanings(kind, file, at, before, after).map(([b, m]) => `<tr><th scope="row">${b}</th><td>${m}</td></tr>`).join("");
    this.back.disabled = now === 0;
    this.next.disabled = now === last;
    this.out("before", before.join(", "));
    this.out("after", kind === RUN ? "The same" : after.join(", "));
    this.out("sofar", number(at + COST[kind] - HEADER));
    this.out("pixels", number(first + n));
    this.out("raw", bytes((first + n) * 3));
  }
}
