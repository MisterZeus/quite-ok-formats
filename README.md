# Quite OK Formats

A scrollable, interactive web page that shows, in plain English, how the
[Quite OK Image Format](https://qoiformat.org/) stores a picture without losing a pixel, and
how the [Quite OK Audio Format](https://qoaformat.org/) stores sound, losing a little. The rules for each
fit on one page. Sibling to [Sound, Intact](https://github.com/MisterZeus/sound-intact),
[Sound, Squeezed](https://github.com/MisterZeus/sound-squeezed),
[Helpful Noise](https://github.com/MisterZeus/helpful-noise) and
[Colour Dots](https://github.com/MisterZeus/colour-dots).

All 18 sections are built: nine on pictures, five on sound, then comparisons and the reader's own files.
See [PLAN.md](PLAN.md) for the decisions behind them. It's at <https://greeky.org/quite-ok-formats/>.

No build step. ES modules need HTTP, so to run it locally:

```sh
python3 -m http.server
# then open http://localhost:8000
```

## Code layout

| File | Role |
|---|---|
| `js/main.js` | What each section starts with |
| `js/qoi.js` | QOI: the encoder and decoder. No DOM, no dependencies |
| `js/pictures.js` | The pictures: drawn in code, or opened from `photos/` |
| `js/tricks.js` | What the page calls QOI's five kinds of chunk, and their colours |
| `js/picture-demo.js` | Shared by all sections: loading, layout, taps |
| `js/sections.js` | Sections 1 to 4: reading order and the tricks |
| `js/steps-section.js` | Section 5: a file, one chunk at a time |
| `js/map-section.js` | Sections 7 and 8: which trick where, and what QOI is bad at |
| `js/more-pictures.js` | Sections 6, 9, 15 and 17: see-through, damaged, against PNG, and the reader's own |
| `js/png.js` | PNG: just enough to compare with, open and save |
| `js/own-files.js`, `js/wav.js`, `js/mic-worklet.js` | Reading the reader's pictures and sounds, and saving files |
| `js/qoa.js` | QOA: the encoder and decoder. No DOM, no dependencies |
| `js/sound-sections.js` | Sections 10 to 13: how QOA stores a sound |
| `js/more-sounds.js` | Sections 14, 16 and 18: damaged, against FLAC and Opus, and the reader's own |
| `js/sound-demo.js` | Shared by those: versions, playing, getting ready |
| `js/sounds.js`, `js/player.js` | The sounds, and playing them |
| `js/there-and-back.js`, `js/away.js`, `js/away-worker.js` | A sound into a file and out again, on another thread |
| `js/flac.js` | Opens the recordings, and gives FLAC's sizes. From Sound, Intact |
| `js/random.js` | "Random" numbers that are always the same |
| `js/charts.js` | Drawing helpers |
| `js/hero.js` | The landscape in the header |
| `js/demo.js`, `js/controls.js`, `js/address.js`, `js/abbr-tips.js`, `js/csp-report.js` | Shared with the sibling projects |

## Checks

`tests/check.py` tests QOI, QOA and every section in Chrome, at four widths. If FFmpeg is
installed, it must read our files and get the same pixels. QOA files are compared with fingerprints of the official encoder's.

```sh
pip install playwright         # once; it uses the Chrome you already have
python3 tests/check.py         # all of them
python3 tests/check.py steps   # only checks with "steps" in their name
```

It only tries Chrome. Test on a real phone too.

## Licence

[Mozilla Public License 2.0](LICENSE). The photos in `photos/` and recordings in `sounds/` are in the public domain;
their sources are in [PLAN.md](PLAN.md).
