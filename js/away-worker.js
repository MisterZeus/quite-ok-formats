// The other thread (see away.js). Runs QOA, and makes the music that is made in code.
// Gives back { id, made } or { id, error }.

import { there } from "./there-and-back.js";
import { flacSize, SOUNDS } from "./sounds.js";

onmessage = ({ data: { id, make, encode, flac } }) => {
  try {
    postMessage({ id, made: make ? SOUNDS[make].compose() : flac ? flacSize(flac) : there(encode) });
  } catch (e) {
    postMessage({ id, error: String(e?.message ?? e) });
  }
};
