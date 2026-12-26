// A sound made into a QOA file, and the file opened again.

import { decode, encode, follow } from "./qoa.js";

/**
 * { file, scales, states, back, backs, guesses }: `backs` is every channel that came out of the file, `back` the first, and
 * `guesses` is QOA's guess for each sample of that one. If the sound was a QOA file already (`file`), it isn't made again.
 */
export function there({ rate, samples, sides, file }) {
  if (file) return { file, back: samples, backs: sides ?? [samples] };
  const made = encode({ rate, channels: sides ?? [samples] }), backs = decode(made.file).channels;
  return { ...made, back: backs[0], backs, guesses: follow(samples, made) };
}
