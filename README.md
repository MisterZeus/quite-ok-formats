# Quite OK Formats

A scrollable, interactive web page that shows, in plain English, how the
[Quite OK Image Format](https://qoiformat.org/) stores a picture without losing a pixel, and,
in time, how the [Quite OK Audio Format](https://qoaformat.org/) stores sound. The rules for each
fit on one page. Sibling to [Sound, Intact](https://github.com/MisterZeus/sound-intact),
[Sound, Squeezed](https://github.com/MisterZeus/sound-squeezed),
[Helpful Noise](https://github.com/MisterZeus/helpful-noise) and
[Colour Dots](https://github.com/MisterZeus/colour-dots).

The seven sections about pictures are built, as a prototype. Sound comes next: see [PLAN.md](PLAN.md).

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
| `js/map-section.js` | Sections 6 and 7: which trick where, and what QOI is bad at |
| `js/charts.js` | Drawing helpers |
| `js/hero.js` | The landscape in the header |
| `js/demo.js`, `js/controls.js`, `js/address.js`, `js/abbr-tips.js`, `js/csp-report.js` | Shared with the sibling projects |

## Checks

`tests/check.py` tests QOI and every section in Chrome, at four widths. If FFmpeg is
installed, it must read our files and get the same pixels.

```sh
pip install playwright         # once; it uses the Chrome you already have
python3 tests/check.py         # all of them
python3 tests/check.py steps   # only checks with "steps" in their name
```

It only tries Chrome. Test on a real phone too.

## Licence

[Mozilla Public License 2.0](LICENSE). The photos in `photos/` are in the public domain;
their sources are in [PLAN.md](PLAN.md).
