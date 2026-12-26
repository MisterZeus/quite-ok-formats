# Quite OK Formats: Project Plan

One scrollable, interactive page about two file formats whose rules each fit on a single page:
QOI for pictures, which loses nothing, and QOA for sound, which does.

> Status: part 1 (pictures) built as a prototype, 2026-12-26. Not listed on greeky.org yet.

Based on [Sound, Intact](https://github.com/MisterZeus/sound-intact), whose style and code it follows.

## 1. Decisions

| Question | Decision |
|---|---|
| Name | Quite OK Formats |
| Pages | One, for both formats: the contrast is the interesting part |
| Encoders | Our own, in JavaScript, from the specifications. No WebAssembly |
| Delivery | In stages: pictures, sound, comparisons and the reader's own files, then greeky.org |
| Accent colour | Amber (Colour Dots is red, Helpful Noise teal, Sound, Squeezed blue, Sound, Intact purple) |
| Header | A small landscape arrives in reading order, each pixel first showing its trick. Once, with Replay |
| Credit | The footer names Dominic Szablewski, and says he had no part in the page |
| Speed | No race against PNG: our JavaScript against a browser's built-in code wouldn't be fair |
| Licence | Mozilla Public License 2.0 |

## 2. Page structure

### Part 1: pictures (built)

1. **One long line.** Reading order, and a file made and opened again.
2. **Same again.** Runs, row by row.
3. **Seen it before.** The 64 remembered colours.
4. **A small change.** One byte or two, and why green leads.
5. **The whole file, step by step.** Every chunk, bit by bit, including pixels in full.
6. **Which trick where?** A photo tinted by trick.
7. **What it's bad at.** Seven pictures, from flat to noise.

### Part 2: sound (to do)

8. **Guess the next sample**, from the last four, adjusting as it goes.
9. **Store the miss roughly**: 3 bits each, which is where the loss happens.
10. **The 64-bit slice**: 20 samples and a scale. The encoder tries all 16 scales.
11. **Hear it**: original, QOA, and only what was lost.

### Part 3: was it worth it? (to do)

12. **QOI against PNG, QOA against FLAC and Opus.**
13. **Try your own**: convert, download, or open a `.qoi` or `.qoa` file.

## 3. Technical notes

- **Checked against the official code** (phoboslab/qoi), 2026-12-26: the same file, byte for byte, for 129 pictures:
  the nine on the page, and 120 awkward ones, half with alpha. All open again exactly. `tests/check.py` compares with FFmpeg.
- **Nothing is read back from a canvas.** Some browsers alter what a page reads, to stop it being used to track people. So photos
  are stored as QOI and opened by our decoder, and drawn pictures are worked out as numbers. Part 3's own-picture demo
  can't avoid it for JPEG and PNG, so it must check for it and say so.
- **The black and white dots shrink to 18%.** The first plan expected dithering to grow a file. It doesn't with two colours, as the
  remembered colours always catch them, though it still takes over four times what one bit a pixel would. Only noise grows.
- **Section 2's cost for a row** counts the bytes of chunks that begin in it, since runs carry on over rows.
- **The grass is shaded on purpose**, in steps of 1. A reader took the many short stretches for a bug, so section 2 now says so,
  and *Exaggerate* gives each colour in the row its own grey, evenly spread.
- **Section 4's chart** leaves out changes that wrap around (255 to 0), as well as pixels stored by the first two tricks.

## 4. Photos

All marked public domain on Wikimedia Commons. Taken from the 960 × 720 crops in Helpful Noise, shrunk to 480 × 360 with
ImageMagick (Lanczos) and saved with the official encoder.

| File | Photo | By |
|---|---|---|
| `fox.qoi` | [Red fox](https://commons.wikimedia.org/wiki/File:Red_fox_furbearing_mammal.jpg) | Lissa Haggblom, U.S. Fish and Wildlife Service |
| `sea.qoi` | [Sunset over the Ross Sea](https://commons.wikimedia.org/wiki/File:Sunset_over_the_Ross_Sea_-_NOAA.jpg) | Michael Van Woert, NOAA |
| `mountains.qoi` | [Mountain Range - Sunset](https://commons.wikimedia.org/wiki/File:Mountain_Range_-_Sunset.jpg) | Tim Rains, National Park Service |

## 5. Milestones

| # | Milestone | State |
|---|---|---|
| 1 | QOI encoder and decoder, checked against others | Done |
| 2 | Part 1 | Built, to be tried on a phone |
| 3 | Part 2 | |
| 4 | Part 3 | |
| 5 | Link-preview image, `llms.txt`, and an entry on greeky.org | |
