// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here.

import { initAbbrTips } from "./abbr-tips.js";
import { keepPlace } from "./address.js";
import { minus } from "./charts.js";
import { initHero } from "./hero.js";
import { KINDS, LimitsSection, MapSection, MAP_HTML } from "./map-section.js";
import { ChangeSection, LineSection, RunSection, SeenSection } from "./sections.js";
import { BITS_HTML, GuessSection, HearSection, RoughSection, SliceSection } from "./sound-sections.js";
import { MENU } from "./sounds.js";
import { STEPS_HTML, StepsSection } from "./steps-section.js";

const along = (label, max = 1000) => ({ kind: "range", key: "at", label, min: 0, max, toSlider: v => Math.round(v * max), fromSlider: v => v / max, format: v => `${Math.round(v * 100)}%` });
const changeBy = (key, label) => ({ kind: "range", key, label, min: -40, max: 40, format: minus });
const start = { sound: "music", at: 0.3013, volume: 0.5 };
const HEIGHT = "Height of the wave, as the numbers in the file";
const LITTLE = ["little", "tinyfox"], BIG = ["landscape", "fox", "sea", "mountains"];

const SECTIONS = {
  line: {
    type: LineSection, pictures: LITTLE,
    charts: [
      { name: "picture", label: "A small picture, read from the top left, with the part not yet read faded" },
      { name: "line", type: "strip", label: "The last 24 pixels read, side by side in a line", caption: "The last 24 pixels read. The newest is on the right." },
    ],
    controls: [along("Read so far", 1199)],
    readout: [["pixel", "Pixel"], ["colour", "Red, green, blue"], ["raw", "Plain"], ["qoi", "As QOI"], ["changed", "Pixels changed"]],
    state: { picture: "little", at: 0.5296 },
  },
  runs: {
    type: RunSection, pictures: BIG,
    charts: [
      { name: "picture", label: "A picture, with one row marked" },
      { name: "row", type: "row", label: "That row on its own, split into stretches of one colour", caption: "The marked row, stretched taller. Each bracket is one stretch, with its number of pixels if there's room. Very short ones are just a tick." },
    ],
    controls: [{ kind: "range", key: "row", label: "Row", min: 0, max: 359, toSlider: v => Math.floor(v * 360), fromSlider: v => (v + 0.5) / 360, format: v => `${Math.floor(v * 360) + 1}` }, { kind: "toggle", key: "spread", label: "Exaggerate" }],
    readout: [["stretches", "Stretches in this row"], ["longest", "Longest"], ["raw", "This row, plain"], ["cost", "This row, as QOI"], ["all", "Whole picture, same again"]],
    state: { picture: "landscape", row: 0.24, spread: false },
  },
  seen: {
    type: SeenSection, pictures: LITTLE,
    charts: [
      { name: "picture", label: "A small picture, with one pixel marked" },
      { name: "memory", type: "memory", label: "The 64 remembered colours, with this pixel's place marked", caption: "The 64 places, just before this pixel. Its own place is marked." },
    ],
    after: `<div class="canvas-actions jumps"></div>`,
    controls: [along("Read so far", 1199)],
    readout: [["colour", "This pixel"], ["place", "Its place"], ["there", "What's there"], ["stored", "Seen it?"], ["all", "Whole picture"]],
    state: { picture: "little", at: 761 / 1199 },
  },
  change: {
    type: ChangeSection, pictures: ["fox", "sea", "mountains"],
    charts: [
      { name: "pair", type: "strip", label: "The last pixel's colour beside the new one", caption: "The last pixel, and the new one." },
      { name: "fit", type: "square", label: "Which changes in red and blue fit in one byte or two, for the chosen change in green", caption: `Change in red goes across, and in blue goes up. The specks are real changes in the picture, where green changes by this much.<br><span class="nowrap"><span class="key trick-tiny"></span>One byte, if green is −2 to 1</span> <span class="nowrap"><span class="key trick-small"></span>Two bytes</span>` },
    ],
    controls: [changeBy("green", "Green"), changeBy("red", "Red"), changeBy("blue", "Blue")],
    readout: [["stored", "Stored as"], ["against", "Against green"], ["fits", "Specks in a box"]],
    state: { picture: "fox", green: 14, red: 17, blue: 11 },
  },
  steps: {
    type: StepsSection, pictures: LITTLE,
    charts: [{ name: "picture", label: "A small picture, with the pixels in this chunk marked" }],
    after: STEPS_HTML,
    controls: [along("Along the file")],
    readout: [["before", "Pixel before"], ["after", "This pixel"], ["pixels", "Pixels so far"], ["sofar", "Bytes so far"], ["raw", "Stored plainly"]],
    state: { picture: "little", at: 0.6 },
  },
  map: {
    type: MapSection, pictures: BIG,
    charts: [{ name: "picture", label: "A picture, tinted to show which trick stored each pixel" }],
    after: MAP_HTML,
    controls: [],
    readout: [["raw", "Plain"], ["qoi", "As QOI"], ["each", "For each pixel"]],
    state: { picture: "fox", view: "tricks" },
  },
  limits: {
    type: LimitsSection, pictures: KINDS,
    charts: [
      { name: "picture", label: "The chosen picture" },
      { name: "kinds", type: "kinds", label: "The size of each picture as QOI, against its plain size", caption: "Size as QOI. The dashed line is the plain size, at 3 bytes a pixel." },
    ],
    controls: [],
    readout: [["raw", "Plain"], ["qoi", "As QOI"], ["each", "For each pixel"]],
    state: { picture: "noise" },
  },
  guess: {
    type: GuessSection, sounds: [...MENU, "noise"],
    versions: { original: "Sound", guesses: "Guesses", mistakes: "Misses" },
    charts: [
      { name: "guess", tall: true, side: HEIGHT, label: "Forty samples in a row, with the guess for each and how far it missed", caption: `<span class="key accent"></span>Real <span class="key ink"></span>Guess <span class="key second"></span>Miss` },
      { name: "weights", side: "The four weights, all through the sound", label: "How the four weights change as the sound goes on", caption: `<span class="nowrap"><span class="key accent"></span>Last sample</span> <span class="nowrap"><span class="key second"></span>One before</span> <span class="nowrap"><span class="key third"></span>Two before</span> <span class="nowrap"><span class="key ink"></span>Three before</span>` },
    ],
    controls: [{ kind: "toggle", key: "loud", label: "Turn up misses" }],
    readout: [["real", "Shaded sample"], ["guess", "Its guess"], ["miss", "Missed by"], ["weights", "Weights now"], ["before", "Typical sample"], ["after", "Typical miss"]],
    state: { ...start, method: "original", loud: true },
  },
  rough: {
    type: RoughSection, sounds: [...MENU, "silence"],
    versions: null,
    charts: [{ name: "choices", tall: true, side: "How far each guess missed", label: "Twenty misses in a row, each rounded to one of eight choices", caption: `Twenty samples. The lines are the eight choices.<br><span class="key accent"></span>Miss <span class="key ink"></span>Choice stored <span class="key second"></span>Error` }],
    controls: [{ kind: "range", key: "scale", label: "Scale", min: 0, max: 15, format: v => `${v + 1} of 16` }, { kind: "toggle", key: "auto", label: "Pick the best" }],
    readout: [["times", "This scale multiplies by"], ["most", "Biggest choice"], ["before", "Typical miss"], ["after", "Typical error"], ["best", "Best scale here"]],
    state: { ...start, method: "original", scale: 0, auto: true },
  },
  slice: {
    type: SliceSection, sounds: [...MENU, "beeps"],
    versions: null,
    charts: [
      { name: "tries", side: "Typical error. Each line is ten times the one below", label: "The error left by each of the sixteen scales", caption: `The sixteen scales. <span class="key third"></span>The one used` },
      { name: "rebuilt", side: HEIGHT, label: "The twenty samples, before and after", caption: `<span class="key grey"></span>Original <span class="key accent"></span>Rebuilt from the bits below` },
    ],
    after: BITS_HTML,
    controls: [{ kind: "range", key: "part", label: "Bits", min: 0, max: 20, format: v => (v ? `Sample ${v}` : "Scale") }],
    readout: [["says", "These bits say"], ["guess", "The guess"], ["back", "Rebuilt"], ["real", "Really"], ["number", "Slice"]],
    state: { ...start, method: "original", part: 4 },
  },
  hear: {
    type: HearSection, sounds: [...MENU, "beeps", "loud", "noise", "silence"],
    versions: { original: "Original", qoa: "From QOA", lost: "What's lost" },
    charts: [
      { name: "wave", side: HEIGHT, label: "A close-up of the wave, before and after, with what was lost", caption: `<span class="key grey"></span>Original <span class="key accent"></span>From QOA <span class="key second"></span>Lost` },
      { name: "levels", side: "Loudness in dB. 0 is the loudest there is", label: "How loud the sound is, and what was lost, all the way through", caption: `<span class="key accent"></span>The sound <span class="key second"></span>What's lost` },
    ],
    controls: [{ kind: "toggle", key: "loud", label: "Turn up losses" }],
    readout: [["raw", "Plain"], ["qoa", "As QOA"], ["lost", "What's lost is"], ["changed", "Samples changed"]],
    state: { ...start, method: "qoa", loud: false },
  },
};

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  new config.type(root, config);
}
keepPlace();
initAbbrTips({ focusable: ".text abbr" });
