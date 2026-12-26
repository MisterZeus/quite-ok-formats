// The header: a landscape arrives in reading order, as QOI stores it. Each pixel first shows the
// colour of the trick that stored it, then its own. It plays once, in about five seconds; Replay
// runs it again. Readers who ask for reduced motion get the finished picture.

import { drawPicture, prepare } from "./charts.js";
import { getMade } from "./picture-demo.js";
import { trickColours } from "./tricks.js";

const SECONDS = 4.5, TRAIL = 200;  // pixels that still show their trick

export async function initHero(hero) {
  if (!hero) return;
  const canvas = document.createElement("canvas");
  canvas.className = "hero-picture";
  canvas.setAttribute("aria-hidden", "true");
  hero.prepend(canvas);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "hero-pause";
  button.textContent = "Replay";
  button.setAttribute("aria-label", "Replay the title animation");
  hero.append(button);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  button.hidden = still.matches;

  const { picture: { w: cols, h: rows }, image, kinds } = await getMade("little");
  let start = performance.now(), frame = 0, visible = true;

  function draw(p) {
    const [ctx, w, h] = prepare(canvas), sx = w / cols, sy = h / rows, colours = trickColours(hero);
    const upTo = Math.round(p * (kinds.length + TRAIL)), plain = Math.max(0, upTo - TRAIL);
    drawPicture(ctx, image, w, h);
    const x = plain % cols, y = Math.floor(plain / cols);  // rub out what hasn't arrived
    ctx.clearRect(x * sx, y * sy, w, sy);
    ctx.clearRect(0, (y + 1) * sy, w, h);
    for (let i = plain; i < Math.min(upTo, kinds.length); i++) {
      ctx.fillStyle = colours[kinds[i]];
      const left = Math.round((i % cols) * sx), top = Math.round(Math.floor(i / cols) * sy);  // whole pixels, so no seams
      ctx.fillRect(left, top, Math.round((i % cols + 1) * sx) - left, Math.round((Math.floor(i / cols) + 1) * sy) - top);
    }
  }
  function tick(now) {
    const p = still.matches || !visible ? 1 : Math.min(1, Math.max(0, (now - start) / 1000 - 0.3) / SECONDS);
    draw(p);
    frame = p < 1 ? requestAnimationFrame(tick) : 0;
  }
  function run() {
    cancelAnimationFrame(frame);
    button.hidden = still.matches;
    tick(performance.now());
  }
  button.addEventListener("click", () => { start = performance.now(); run(); });
  new ResizeObserver(run).observe(canvas);
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);
  still.addEventListener("change", run);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", run);
}
