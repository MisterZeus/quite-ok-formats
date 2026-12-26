# Quite OK Formats: Project Plan

One scrollable, interactive page about two file formats whose rules each fit on a single page:
QOI for pictures, which loses nothing, and QOA for sound, which does.

> Status: live, and listed on greeky.org. All 18 sections built, 2026-12-26.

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
| Introduction | Who made the formats and why, from his own announcements ([QOI](https://phoboslab.org/log/2021/11/qoi-fast-lossless-image-compression), [QOA](https://phoboslab.org/log/2023/02/qoa-time-domain-audio-compression)) |
| Speed | No race against PNG: our JavaScript against a browser's built-in code wouldn't be fair |
| Licence | Mozilla Public License 2.0 |

## 2. Page structure

### Part 1: pictures

1. **One long line.** Reading order, and a file made and opened again.
2. **Same again.** Runs, row by row.
3. **Seen it before.** The 64 remembered colours.
4. **A small change.** One byte or two, and why green leads.
5. **The whole file, step by step.** Every chunk, bit by bit, including pixels in full.
6. **See-through pictures.** Alpha, and what soft edges cost.
7. **Which trick where?** A photo tinted by trick.
8. **What it's bad at.** Seven pictures, from flat to noise.
9. **When a file is damaged.** Flipped bits: some heal, and some make everything slide.

### Part 2: sound

10. **Guess the next sample.** From the last four, with weights that learn.
11. **Eight choices.** Each miss rounded, and the scale that spreads the choices. This is where the loss happens.
12. **Twenty samples, 64 bits.** All sixteen scales tried, and every bit of a slice explained.
13. **Hear what's lost.** Original, QOA, and the difference.
14. **When a sound is damaged.** The crackle stops at the end of the frame.

### Part 3: was it worth it?

15. **QOI against PNG.** Seven pictures both ways.
16. **QOA against FLAC and Opus.** Opus changes more, and sounds good at a fraction of the size.
17. **Try your own picture**, and 18. **Try your own sound.** Convert, download, or open a `.qoi` or `.qoa` file.

## 3. Technical notes

- **Checked against the official code** (phoboslab/qoi), 2026-12-26: the same file, byte for byte, for 129 pictures:
  the nine on the page, and 120 awkward ones, half with alpha. All open again exactly. `tests/check.py` compares with FFmpeg.
- **Nothing is read back from a canvas.** Some browsers alter what a page reads, to stop it being used to track people. So photos
  are stored as QOI and opened by our decoder, and drawn pictures are worked out as numbers. The reader's own
  JPEG can't avoid it, so section 17 checks whether the canvas is honest, and says if it isn't. Most PNG files are read by `js/png.js`, which needs no canvas.
- **The black and white dots shrink to 18%.** The first plan expected dithering to grow a file. It doesn't with two colours, as the
  remembered colours always catch them, though it still takes over four times what one bit a pixel would. Only noise grows.
- **Section 2's cost for a row** counts the bytes of chunks that begin in it, since runs carry on over rows.
- **The grass is shaded on purpose**, in steps of 1. A reader took the many short stretches for a bug, so section 2 now says so,
  and *Exaggerate* gives each colour in the row its own grey, evenly spread.
- **Section 4's chart** leaves out changes that wrap around (255 to 0), as well as pixels stored by the first two tricks.

- **QOA was checked against the official code** (phoboslab/qoa), 2026-12-26: the same file, byte for byte, for 69 sounds, with one to three
  channels, and the same samples out. `tests/check.py` holds fingerprints of six of those files.
- **QOA's 32-bit sums can overflow** with extreme sounds in the official code. `Math.imul` and `>>` wrap round in the same way.
- **What each demo shows comes from the real encoder.** It keeps the scale and starting state of every slice, and `trySlice()` works a slice out
  again in detail. A check makes sure that it gives what comes out of the file.
- **What's lost follows how hard a moment is to guess**, not simply how loud it is: the quiet shaker in the music costs more than the notes.
- **The sound kit** (`sound-demo.js`, `sounds.js`, `player.js`, `away.js`, `flac.js`) is from Sound, Intact, apart from the reader's own sound,
  which only section 18 takes. `flac.js` opens the recordings, and gives section 16 its sizes.
- **Taps on small things** go through `tapped()`. A reader's Firefox on Android ignored taps on the bytes in section 5, probably because it
  reported the grid as the target. This fixed it.

- **Damage** (sections 9 and 14) never touches the headers, which would mostly just stop the file from opening. In 450 trials of one
  flipped bit, QOA's damage never got past the end of the frame. With QOI, more than a third of single bits heal almost at once, and at
  least a tenth upset over 30% of what follows.
- **PNG files** (section 15) use the five filters, picking the one with the smallest sum of mistakes for each row, and the browser's `CompressionStream`.
  With 256 colours or fewer, a palette is tried too. ImageMagick at level 9 was within 5% for the photos, and up to 14% smaller for the other pictures there.
- **Section 16's Opus files** were made by FFmpeg 6.1 with libopus, from the same 16-bit samples, in one channel at 48 kb/s:
  `ffmpeg -f s16le -ar RATE -ac 1 -i x.raw -c:a libopus -b:a 48k -application audio x.opus`. If the music in `sounds.js` changes, make `music.opus` again.
- **The reader's files** are limited to 13 million pixels, or 30 seconds in one or two channels. Bigger pictures are shrunk. Nothing is kept or sent.
  There are separate buttons for `.qoi` and `.qoa` files, as phones hide unknown kinds when asked for pictures or sounds.
- **Recording** ends when five seconds of samples have come, not on a timer. In Firefox on Android it looked frozen, as nothing on the page moved
  meanwhile and a timer may have been held up. The button now counts down and shows the loudness. The sibling pages still use the timer.
- **Review, 2026-12-26.** In Chrome at a quarter of a desktop's speed, 390 px wide, with 1.6 Mb/s and 150 ms delay: first text at 0.8 s, and 96 kB to
  start with. Photos and recordings are fetched when needed, about 1 MB in all. Nothing runs when idle. A 12-million-pixel PNG opens in about 5 s at that speed.
  Fixed: the header moved as it loaded, headings skipped a level, and big sizes were in kB.

## 4. Photos and recordings

All marked public domain on Wikimedia Commons. Taken from the 960 × 720 crops in Helpful Noise, shrunk to 480 × 360 with
ImageMagick (Lanczos) and saved with the official encoder.

| File | Photo | By |
|---|---|---|
| `fox.qoi` | [Red fox](https://commons.wikimedia.org/wiki/File:Red_fox_furbearing_mammal.jpg) | Lissa Haggblom, U.S. Fish and Wildlife Service |
| `sea.qoi` | [Sunset over the Ross Sea](https://commons.wikimedia.org/wiki/File:Sunset_over_the_Ross_Sea_-_NOAA.jpg) | Michael Van Woert, NOAA |
| `mountains.qoi` | [Mountain Range - Sunset](https://commons.wikimedia.org/wiki/File:Mountain_Range_-_Sunset.jpg) | Tim Rains, National Park Service |

`sounds/voice.flac` is LJ001-0005 from the [LJ Speech Dataset](https://keithito.com/LJ-Speech-Dataset/), read by Linda Johnson for LibriVox.
`sounds/orchestra.flac` is 8 seconds of Beethoven's *Egmont* overture, played by the Czech National Symphony Orchestra for
[Musopen](https://musopen.org/). Both are in the public domain and came from Sound, Intact. The orchestra was mixed to one channel and cut to 16 bits.

## 5. Milestones

| # | Milestone | State |
|---|---|---|
| 1 | QOI encoder and decoder, checked against others | Done |
| 2 | Part 1 | Published |
| 3 | Part 2 | Published |
| 4 | Part 3, see-through pictures and damage | Published. The reader's own pictures and Opus tried in Firefox on a phone |
| 5 | Link-preview image, `llms.txt`, and an entry on greeky.org | Done |
