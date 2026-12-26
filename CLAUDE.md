# CLAUDE.md

Quite OK Formats is a scrollable, interactive page that explains QOI and QOA. Read
[PLAN.md](PLAN.md) for the sections, decisions and milestones, and record new decisions there.
[README.md](README.md) has the code map.

- No build step. Serve the folder (`python3 -m http.server`); ES modules don't load from `file://`.
- Style, controls and conventions follow MisterZeus/sound-intact. Keep `abbr-tips.js`, `address.js`, `csp-report.js`, `controls.js` and `demo.js` in step with it.
- **Pixels stay exact.** Never read a picture back from a canvas: some browsers alter it. Photos are QOI files.
- Every number on the page comes from `js/qoi.js` and `js/qoa.js`, which make real files, the same as the official encoders'. If a demo simplifies something, the text must say so.
- Main text in plain English; real terms and links go in "The technical bit". British spelling, short sentences. Explain terms with `<abbr title>`.
- The five tricks keep the names and colours in `js/tricks.js` everywhere, always beside a label.
- Sound: one channel, 16 bits, and each sound has its own rate. Nothing plays until tapped.
- A box full of small things to tap uses `tapped()`, not `e.target` alone.
- The page has a strict Content-Security-Policy: no inline styles or scripts in HTML, and no WebAssembly.
- Anything that moves needs a way to stop it and stays still under `prefers-reduced-motion`.
- A new module needs a `modulepreload` line in `index.html`.
- Run `python3 tests/check.py` before pushing. Add a check with each new feature, and for each claim in the text that depends on numbers (`text_matches_the_numbers`).
