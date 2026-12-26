// A sound made into a QOA file, and the file opened again.

import { decode, encode, follow } from "./qoa.js";

/** { file, scales, states, back, guesses }: `back` is what came out of the file, and `guesses` is QOA's guess for each sample. */
export function there({ rate, samples }) {
  const made = encode({ rate, channels: [samples] });
  return { ...made, back: decode(made.file).channels[0], guesses: follow(samples, made) };
}
