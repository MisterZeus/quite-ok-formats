// The five ways QOI can store a pixel: what this page calls them, and their colours (--trick-… in style.css).
// A sixth, for a change in transparency, is only in the text, as no picture here is see-through.

import { FULL, RUN, SEEN, SMALL, TINY } from "./qoi.js";

export const TRICKS = [
  { name: "Same again", key: "run", kind: RUN, bytes: "1, for up to 62 pixels" },
  { name: "Seen it", key: "seen", kind: SEEN, bytes: "1" },
  { name: "Tiny change", key: "tiny", kind: TINY, bytes: "1" },
  { name: "Small change", key: "small", kind: SMALL, bytes: "2" },
  { name: "In full", key: "full", kind: FULL, bytes: "4" },
];

export const keyFor = kind => `<span class="key trick-${TRICKS[kind].key}"></span>`;

/** The colours, in the order of the kinds, from the page's current theme. */
export function trickColours(element) {
  const style = getComputedStyle(element);
  return TRICKS.map(t => style.getPropertyValue(`--trick-${t.key}`).trim());
}
