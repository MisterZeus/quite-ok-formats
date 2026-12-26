#!/usr/bin/env python3
"""Checks the page in a real browser. See README.md for how to run it.

    python3 tests/check.py             every check
    python3 tests/check.py links fits  only checks with these words in their name

Any error in the console fails the check that caused it. Other sites are
blocked, so running this never adds to the visitor count.
"""

import functools
import hashlib
import http.server
import math
import shutil
import subprocess
import sys
import struct
import tempfile
import threading
import traceback
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PICTURES = ("line", "runs", "seen", "change", "steps", "map", "limits", "broken", "png", "your-picture")
SOUNDS = ("guess", "rough", "slice", "hear", "crackle", "others", "your-sound")
SECTIONS = PICTURES + ("clear",) + SOUNDS
CHECKS = []


def check(f):
    CHECKS.append(f)
    return f


class Browser:
    def __init__(self, chrome, base):
        self.chrome, self.base, self.errors, self.contexts = chrome, base, [], []

    def open(self, where="", width=390, height=800, **options):
        context = self.chrome.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, **options)
        context.route(lambda url: not url.startswith((self.base, "data:", "blob:")), lambda route: route.abort())
        self.contexts.append(context)
        page = context.new_page()
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        page.on("console", self.heard)
        page.goto(self.base + where, wait_until="domcontentloaded")
        page.wait_for_timeout(500)
        return page

    def heard(self, message):
        address = message.location.get("url", "")
        ours = not address.startswith("http") or address.startswith(self.base)
        if message.type in ("error", "warning") and ours:
            self.errors.append(message.text)


# --- helpers -------------------------------------------------------------------

def visit(page, section):
    page.eval_on_selector(f"#{section} .stage", "e => e.scrollIntoView()")
    page.wait_for_function("s => { const d = [...document.querySelectorAll(`#${s} dd`)]; return d.length && d.every(e => e.textContent); }", arg=section, timeout=15000)
    page.wait_for_timeout(150)


def out(page, section, name):
    return page.text_content(f"#{section} [data-out={name}]")


def set_range(page, section, key, value):
    page.eval_on_selector(f"#{section} input[id^=ctl-{key}-]", "(e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }", str(value))
    page.wait_for_timeout(150)


def choose(page, section, picture):
    page.select_option(f"#{section} select", picture)
    page.wait_for_timeout(500)


def drawn(page, selector):
    return page.eval_on_selector(selector, "c => c.toDataURL()")


def qoi(page, script):
    """Run a script with the page's own QOI, `Q`, its pictures, `P`, and some awkward ones, `odd`."""
    return page.evaluate("""async script => {
      const Q = await import('./js/qoi.js'), P = await import('./js/pictures.js'), M = await import('./js/map-section.js'), N = await import('./js/png.js'), next = P.random(3), odd = [];
      for (let t = 0; t < 100; t++) {
        const w = 1 + Math.floor(next() * 70), h = 1 + Math.floor(next() * 40), channels = t % 2 ? 4 : 3, data = new Uint8ClampedArray(w * h * 4), most = [1, 3, 12, 40, 255][t % 5];
        let px = [0, 0, 0, 255];
        for (let i = 0; i < w * h; i++) {
          if (next() < 0.6) px = px.map((v, k) => k === 3 ? (channels === 4 && next() < 0.1 ? Math.floor(next() * 256) : v) : (v + Math.floor((next() * 2 - 1) * most) + 256) & 255);
          if (next() < 0.03) px = [0, 0, 0, channels === 4 ? 0 : 255];
          data.set(px, i * 4);
        }
        odd.push({ w, h, channels, data });
      }
      return new (async () => {}).constructor('Q', 'P', 'M', 'odd', 'N', script)(Q, P, M, odd, N);
    }""", script)


# --- QOI itself -----------------------------------------------------------------

@check
def everything_comes_back(b):
    bad = qoi(b.open(bypass_csp=True), """const bad = [], all = [...odd];
      for (const k in P.PICTURES) all.push(await P.getPicture(k));
      all.forEach((p, i) => { const back = Q.decode(Q.encode(p).file);
        if (back.w !== p.w || back.h !== p.h || back.channels !== p.channels || back.data.some((v, k) => v !== p.data[k])) bad.push(i); });
      return bad;""")
    assert not bad, bad


@check
def other_decoders_agree(b):
    """FFmpeg must read our files, and get the same pixels."""
    if not shutil.which("ffmpeg"):
        return print("      (no ffmpeg here, so other_decoders_agree did nothing)")
    got = qoi(b.open(bypass_csp=True), """const list = [await P.getPicture('little'), await P.getPicture('tinyfox'), ...odd.slice(0, 12)];
      return list.map(p => [Array.from(Q.encode(p).file), Array.from(p.data)]);""")
    with tempfile.TemporaryDirectory() as d:
        for i, (file, pixels) in enumerate(got):
            path = Path(d) / f"{i}.qoi"
            path.write_bytes(bytes(file))
            done = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "rgba", "-"], capture_output=True)
            assert done.stdout == bytes(pixels), f"picture {i}: {done.stderr.decode()}"


@check
def bad_files_are_refused(b):
    got = qoi(b.open(bypass_csp=True), """const { file } = Q.encode(await P.getPicture('little')), tries = [file.slice(0, 10), file.slice(0, 200), new Uint8Array(40)];
      const huge = file.slice(); huge[4] = 255; tries.push(huge);
      const many = file.slice(); many[6] = 60; tries.push(many);
      return tries.map(f => { try { Q.decode(f); return 'opened'; } catch (e) { return e.message; } });""")
    assert all("QOI" in m or "early" in m for m in got), got


@check
def chunks_cover_the_file(b):
    got = qoi(b.open(bypass_csp=True), """const bad = [];
      odd.forEach((p, n) => { const { chunks, file, kinds } = Q.encode(p); let at = Q.HEADER, px = 0;
        for (let i = 0; i < chunks.length; i += 4) { const [kind, first, many, from] = chunks.subarray(i, i + 4);
          if (from !== at || first !== px || kinds.subarray(first, first + many).some(k => k !== kind)) { bad.push(n); break; }
          at += Q.COST[kind]; px += many; }
        if (at + 8 !== file.length || px !== p.w * p.h) bad.push(n); });
      return bad;""")
    assert not got, got


# --- what the text says -----------------------------------------------------------

@check
def text_matches_the_numbers(b):
    got = qoi(b.open(bypass_csp=True), """const out = {};
      for (const k in P.PICTURES) { if (["balloon", "cutout"].includes(k)) continue; const p = await P.getPicture(k), m = { ...Q.encode(p), picture: p }; out[k] = { size: m.file.length / p.w / p.h / 3, each: m.file.length / p.w / p.h, ...M.shares(m) }; }
      return out;""")
    size = {k: v["size"] for k, v in got.items()}
    assert 0.015 < size["landscape"] < 0.025 and 0.605 <= size["fox"] < 0.615, size
    assert got["landscape"]["pixels"][0] > 0.95 and got["fox"]["pixels"][0] < 0.05, got["fox"]
    assert got["fox"]["pixels"][3] > 0.75 and got["fox"]["pixels"][2] > 0.1, got["fox"]
    assert got["sea"]["used"][4] > 2 * got["sea"]["pixels"][4], got["sea"]
    assert 1.33 < size["noise"] < 1.34 and got["noise"]["pixels"][4] > 0.99, got["noise"]
    assert 0.125 / got["dither"]["each"] < 0.25 and got["dither"]["pixels"][0] + got["dither"]["pixels"][1] > 0.999, got["dither"]
    assert all(v < 1 for k, v in size.items() if k != "noise"), size


@check
def grass_looks_flat(b):
    """Section 2: steps of 1 in the grass, which Exaggerate must pull apart."""
    got = qoi(b.open(bypass_csp=True), """const { spreadOut } = await import('./js/sections.js'), p = await P.getPicture('landscape'), row = 352, at = row * p.w * 4;
      const grey = spreadOut(p, row).data; let steps = 0, most = 0, least = 255, wrong = 0;
      for (let x = 1; x < p.w; x++) { const d = Math.max(...[0, 1, 2].map(k => Math.abs(p.data[at + x * 4 + k] - p.data[at + x * 4 + k - 4]))), g = Math.abs(grey[x * 4] - grey[x * 4 - 4]);
        if (d) { steps++; most = Math.max(most, d); least = Math.min(least, g); } else if (g) wrong++; }
      return { steps, most, least, wrong };""")
    assert got["steps"] > 40 and got["most"] == 1 and got["least"] >= 10 and not got["wrong"], got
    page = b.open()
    visit(page, "runs")
    before = drawn(page, "#runs canvas[data-chart=row]")
    page.check("#runs input[type=checkbox]")
    page.wait_for_timeout(150)
    assert drawn(page, "#runs canvas[data-chart=row]") != before


@check
def green_leads(b):
    """Section 4: at every change in green, most of the photo's specks sit in the box that slides with it."""
    page = b.open()
    visit(page, "change")
    for green in (-14, 0, 14):
        set_range(page, "change", "green", green)
        assert float(out(page, "change", "fits").split("%")[0]) > 90, out(page, "change", "fits")


# --- QOA -------------------------------------------------------------------------

# The start of the SHA-256 of the file that the official encoder makes (phoboslab/qoa, qoaconv's own code, 2026-12-26).
OFFICIAL = {"loud": "ab186b7aa63589ed", "noise": "6036c6f254dc8c1c", "beeps": "f801936f1a907600", "silence": "5aaa761cbb76a9dd", "music": "42139566089c6884", "voice": "e5c8830489589a46"}


def qoa(page, script):
    """Run a script with the page's own QOA, `Q`, its sounds, `S`, and there-and-back.js, `T`."""
    return page.evaluate("""async script => {
      const Q = await import('./js/qoa.js'), S = await import('./js/sounds.js'), T = await import('./js/there-and-back.js');
      const typical = x => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length), all = {};
      for (const k in S.SOUNDS) { const x = await S.getSound(k); all[k] = { ...x, ...T.there(x) }; }
      return new (async () => {}).constructor('Q', 'S', 'T', 'typical', 'all', script)(Q, S, T, typical, all);
    }""", script)


@check
def same_files_as_the_official_encoder(b):
    got = qoa(b.open(bypass_csp=True), "return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, Array.from(v.file)]));")
    for name, start in OFFICIAL.items():
        assert hashlib.sha256(bytes(got[name])).hexdigest().startswith(start), f"{name} has changed"


@check
def sound_adds_up(b):
    """The guesses and the slices shown on the page must lead to what comes out of the file, and bad files must be refused."""
    got = qoa(b.open(bypass_csp=True), """const bad = [];
      for (const [name, { samples, scales, states, back, guesses }] of Object.entries(all)) for (let k = 0; k < scales.length; k += 13) {
        const from = k * 20, s = Q.trySlice(samples, from, states.subarray(k * 8, k * 8 + 8), scales[k]);
        if (s.back.some((v, i) => v !== back[from + i]) || s.guesses.some((v, i) => v !== guesses[from + i])) { bad.push(name + k); break; } }
      const next = (await import('./js/random.js')).random(4);
      for (const n of [1, 19, 21, 5120, 5121]) { const channels = [0, 1, 2].map(() => Int32Array.from({ length: n }, () => Math.floor(next() * 9000) - 4500)), d = Q.decode(Q.encode({ rate: 8000, channels }).file);
        if (d.channels.length !== 3 || d.rate !== 8000 || d.channels.some(c => c.length !== n)) bad.push(n); }
      const f = all.voice.file, wrong = f.slice(); wrong[0] = 0; const other = f.slice(); other[8] = 2;
      for (const t of [f.slice(0, 9), f.slice(0, 5000), wrong, other]) try { Q.decode(t); bad.push('opened a bad file'); } catch { /* good */ }
      return bad;""")
    assert not got, got


@check
def sound_text_matches_the_numbers(b):
    got = qoa(b.open(bypass_csp=True), """const out = {};
      for (const [k, v] of Object.entries(all)) { const lost = v.samples.map((x, i) => x - v.back[i]), missed = v.samples.map((x, i) => x - v.guesses[i]); let best = 0, n = 0;
        let shaker = [0, 0, 0, 0];
        lost.forEach((x, i) => { const at = (i / v.rate) % 0.25 > 0.125 && (i / v.rate) % 0.25 < 0.225 ? 0 : 2; shaker[at] += x * x; shaker[at + 1]++; });
        const parts = Array.from({ length: 160 }, (_, i) => [missed, lost].map(x => typical(x.subarray(i * x.length / 160, (i + 1) * x.length / 160)))).sort((a, b) => a[0] - b[0]);
        for (let q = 0; q < v.scales.length; q += 29, n++) { const off = Q.SCALES.map((_, s) => Q.trySlice(v.samples, q * 20, v.states.subarray(q * 8, q * 8 + 8), s).off); best += off[v.scales[q]] === Math.min(...off); }
        out[k] = { sound: typical(v.samples), miss: typical(v.samples.map((x, i) => x - v.guesses[i])), lost: typical(lost), most: lost.reduce((a, x) => Math.max(a, Math.abs(x)), 0), changed: lost.filter(x => x).length / lost.length,
          share: v.file.length / v.samples.length / 2, best: best / n, shaker: Math.sqrt(shaker[0] / shaker[1] / (shaker[2] / shaker[3])), quiet: parts.slice(0, 40).reduce((a, p) => a + p[1], 0), noisy: parts.slice(-40).reduce((a, p) => a + p[1], 0) }; }
      return { out, scales: Q.SCALES, choices: Q.CHOICES };""")
    x = got["out"]
    assert got["scales"][0] == 1 and got["scales"][-1] == 2048 and all(v for row in got["choices"] for v in row), "no choice may be nought"
    assert len({round(v["share"], 3) for v in x.values()}) == 1 and all(0.2 <= v["share"] < 0.21 for v in x.values()), x
    assert x["noise"]["miss"] > x["noise"]["sound"] and all(x[k]["miss"] < x[k]["sound"] / 4 for k in ("music", "voice", "orchestra")), x
    assert x["silence"]["most"] == 1 and x["silence"]["changed"] > 0.5, x["silence"]
    assert all(x[k]["changed"] > 0.95 and x[k]["noisy"] > 1.5 * x[k]["quiet"] for k in ("music", "voice", "orchestra")), x
    assert x["music"]["shaker"] > 1.5, x["music"]
    assert all(v["best"] > 0.99 for v in x.values()), x
    assert x["beeps"]["lost"] / x["beeps"]["sound"] > 2 * x["voice"]["lost"] / x["voice"]["sound"], x


@check
def sounds_can_be_changed_and_played(b):
    page = b.open()
    for s in SOUNDS:
        visit(page, s)
        for sound in page.eval_on_selector_all(f"#{s} select option", "o => o.map(e => e.value)"):
            page.select_option(f"#{s} select", sound)
            page.wait_for_timeout(200)
            page.wait_for_function("s => !document.querySelector(`#${s} .stage.busy`)", arg=s, timeout=20000)
        page.wait_for_function("s => !document.querySelector(`#${s} .note`).textContent.startsWith('Getting')", arg=s, timeout=20000)
        for v in page.query_selector_all(f"#{s} [data-version]"):
            v.click()
        page.click(f"#{s} button:text-is('Play Sound')")
        page.wait_for_timeout(900)
        moment = page.eval_on_selector(f"#{s} input[id^=ctl-at-]", "e => +e.value")
        page.wait_for_timeout(500)
        assert page.eval_on_selector(f"#{s} input[id^=ctl-at-]", "e => +e.value") > moment, f"{s} isn't moving"
        page.click(f"#{s} button:text-is('Stop')")
        note = page.text_content(f"#{s} .note")
        assert "couldn't" not in note and "blocking" not in note, note


@check
def scales_and_bits(b):
    page = b.open()
    visit(page, "rough")
    best = int(out(page, "rough", "best"))
    error = lambda: float(out(page, "rough", "after").replace(",", ""))
    least = error()
    for scale in range(16):
        set_range(page, "rough", "scale", scale)
        assert not page.is_checked("#rough input[type=checkbox]") and error() >= least - 0.05, scale
    page.check("#rough input[type=checkbox]")
    page.wait_for_timeout(100)
    assert page.eval_on_selector("#rough input[id^=ctl-scale-]", "e => +e.value + 1") == best
    visit(page, "slice")
    assert len("".join(page.eval_on_selector_all("#slice .bits i", "l => l.map(e => e.textContent)"))) == 64
    page.click("#slice .bits i:first-child")
    page.wait_for_timeout(100)
    assert out(page, "slice", "says").startswith("Scale")
    page.click("#slice .bits i:last-child")
    page.wait_for_timeout(100)
    n = lambda name: int(out(page, "slice", name).replace(",", "").replace("\u2212", "-"))
    says = out(page, "slice", "says").replace(",", "").split()
    assert n("guess") + (1 if says[0] == "Up" else -1) * int(says[1]) == n("back"), says


@check
def png_is_real(b):
    """Our PNG files must open in FFmpeg with the same pixels, and in our own decoder. The text's comparisons must hold."""
    got = qoi(b.open(bypass_csp=True), """const out = {}, all = Object.fromEntries(await Promise.all(Object.keys(P.PICTURES).map(async k => [k, await P.getPicture(k)])));
      odd.slice(0, 20).forEach((p, i) => { all['odd' + i] = p; });
      for (const [k, p] of Object.entries(all)) { const png = await N.encode(p), back = await N.decode(png);
        if (back.data.some((v, i) => v !== p.data[i])) throw new Error(k);
        out[k] = { png: png.length, qoi: Q.encode(p).file.length, zipped: (await N.deflate(Q.encode(p).file)).length, file: k.startsWith('odd') || p.w < 100 ? [Array.from(png), Array.from(p.data)] : null }; }
      return out;""")
    if shutil.which("ffmpeg"):
        for k, v in got.items():
            if v["file"]:
                done = subprocess.run(["ffmpeg", "-v", "error", "-f", "png_pipe", "-i", "-", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], input=bytes(v["file"][0]), capture_output=True)
                assert done.stdout == bytes(v["file"][1]), (k, done.stderr)
    for k in ("fox", "sea", "mountains"):
        assert 0.75 < got[k]["png"] / got[k]["qoi"] < 1 and got[k]["zipped"] < got[k]["qoi"] * 0.9, (k, got[k]["png"], got[k]["qoi"])
    assert 0.005 < got["blend"]["png"] / got["blend"]["qoi"] < 0.02 and got["dither"]["png"] < got["dither"]["qoi"] / 5


@check
def see_through_as_the_text_says(b):
    got = qoi(b.open(bypass_csp=True), """const out = {};
      for (const k of ['balloon', 'cutout']) { const p = await P.getPicture(k), { file, kinds, used } = Q.encode(p); let edges = 0, dear = 0, empty = 0;
        for (let i = 0; i < kinds.length; i++) { const a = p.data[i * 4 + 3]; if (a && a !== 255 && a !== 179 && a !== 178) { edges++; dear += kinds[i] === 5; } if (!a) empty++; }
        out[k] = { size: file.length, first: kinds[0], edges, dear, empty: empty / kinds.length, alpha: used[5] / file.length }; }
      return out;""")
    soft, hard = got["balloon"], got["cutout"]
    assert soft["first"] == 1 and 0.5 < soft["dear"] / soft["edges"] < 0.8 and hard["size"] < 0.7 * soft["size"] and soft["empty"] > 0.5, got


@check
def damaged_pictures(b):
    """One wrong bit: often healed soon, but sometimes everything after it slides."""
    got = qoi(b.open(bypass_csp=True), """const { flipBits } = await import('./js/more-pictures.js'), out = [];
      for (const k of ['fox', 'sea', 'mountains', 'landscape']) { const p = await P.getPicture(k), { file } = Q.encode(p);
        for (let t = 0; t < 24; t++) { const bad = flipBits(file, t / 24, 1, t), d = Q.decode(bad, true).data; let first = -1, n = 0, bits = 0;
          bad.forEach((v, i) => { bits += v !== file[i]; });
          if (bits !== 1 || bad.subarray(0, 14).some((v, i) => v !== file[i])) return 'the header was hit';
          for (let i = 0; i < d.length; i += 4) if (d[i] !== p.data[i] || d[i + 1] !== p.data[i + 1] || d[i + 2] !== p.data[i + 2]) { n++; if (first < 0) first = i / 4; }
          out.push(first < 0 ? 0 : n / (d.length / 4 - first)); } }
      return out;""")
    assert isinstance(got, list), got
    assert sum(v < 0.05 for v in got) > len(got) / 3 and sum(v > 0.3 for v in got) > len(got) / 10, sorted(got)


@check
def damaged_sounds_stop_at_the_frame(b):
    got = qoa(b.open(bypass_csp=True), """const { flipBits } = await import('./js/more-sounds.js'); let worst = 0;
      for (const k of ['music', 'voice', 'orchestra']) for (let t = 0; t < 12; t++) { const { back, file } = all[k], { file: bad, frames } = flipBits(file, 3, t), y = Q.decode(bad).channels[0];
        for (let i = 0; i < y.length; i++) if (y[i] !== back[i]) { worst = Math.max(worst, Math.abs(y[i] - back[i])); if (!frames.includes(Math.floor(i / 5120))) return `${k} ${t}: sample ${i} is outside`; } }
      return worst;""")
    assert not isinstance(got, str) and got > 20000, got


@check
def opus_as_the_text_says(b):
    page = b.open()
    visit(page, "others")
    for sound in ("music", "voice", "orchestra"):
        page.select_option("#others select", sound)
        page.wait_for_timeout(300)
        page.wait_for_function("() => !document.querySelector('#others .stage.busy')", timeout=20000)
        page.wait_for_timeout(200)
        ours, opus = (int(out(page, "others", k).split()[0]) for k in ("qoa", "opus"))
        assert ours > opus + 8 and opus > 10, (sound, ours, opus)
        rates = [int(v) for v in out(page, "others", "second").replace(" kb/s", "").split(" and ")]
        assert 0.28 < rates[1] / rates[0] < 0.72, rates


def wav(rate, channels, n):
    data = b"".join(struct.pack("<h", int(9000 * math.sin(i / (9 + 4 * c)))) for i in range(n) for c in range(channels))
    return b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, channels, rate, rate * channels * 2, channels * 2, 16) + b"data" + struct.pack("<I", len(data)) + data


def give(page, section, name, data, mime="application/octet-stream"):
    page.set_input_files(f"#{section} input[type=file]", {"name": name, "mimeType": mime, "buffer": data})
    page.wait_for_timeout(1200)
    page.wait_for_function("s => !document.querySelector(`#${s} .stage.busy`)", arg=section, timeout=20000)


def saved(page, section, text):
    with page.expect_download() as d:
        page.click(f"#{section} button:text-is('{text}')")
    return d.value.suggested_filename, Path(d.value.path()).read_bytes()


@check
def own_pictures(b):
    page = b.open()
    visit(page, "your-picture")
    page.wait_for_function("() => document.querySelector('#your-picture [data-out=png]').textContent.length > 3", timeout=20000)
    name, qoi_file = saved(page, "your-picture", "Download .qoi")
    name, png = saved(page, "your-picture", "Download .png")
    assert name == "sea.png" and png[:4] == b"\x89PNG"
    give(page, "your-picture", "My sea & <b>.png", png, "image/png")
    assert "read exactly" in page.text_content("#your-picture .note") and out(page, "your-picture", "changed") == "0"
    name, again = saved(page, "your-picture", "Download .qoi")
    assert again == qoi_file and name == "My sea  b.qoi", name
    give(page, "your-picture", "back.qoi", qoi_file)
    assert "already a QOI" in page.text_content("#your-picture .note")
    if shutil.which("ffmpeg"):
        jpg = subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=s=300x900", "-frames:v", "1", "-f", "mjpeg", "-"], capture_output=True).stdout
        give(page, "your-picture", "tall.jpg", jpg, "image/jpeg")
        assert "Your browser opened" in page.text_content("#your-picture .note") and out(page, "your-picture", "shape") == "300 × 900"
    give(page, "your-picture", "broken.png", png[:900], "image/png")
    assert "couldn't be opened" in page.text_content("#your-picture .note")
    huge = b"qoif" + struct.pack(">IIBB", 60000, 60000, 3, 0) + bytes(400)
    give(page, "your-picture", "huge.qoi", huge)
    assert "too big" in page.text_content("#your-picture .note")
    page.click("#your-picture button:text-is('Reset')")
    page.wait_for_timeout(300)
    assert page.eval_on_selector("#your-picture select", "e => e.value") == "sea"
    b.errors.clear()  # broken files are meant to be mentioned there


@check
def altered_pixels_are_noticed(b):
    """Some browsers change what a page reads from a canvas. The reader must be told."""
    page = b.open()
    page.evaluate("""() => { const real = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function (...a) { const d = real.apply(this, a); for (let i = 0; i < d.data.length; i += 404) d.data[i] ^= 1; return d; }; }""")
    visit(page, "your-picture")
    rows = b"".join(bytes((x * 3 % 256, y * 4 % 256, 90)) for y in range(60) for x in range(80))
    bmp = b"BM" + struct.pack("<IHHI", 54 + len(rows), 0, 0, 54) + struct.pack("<IiiHHIIiiII", 40, 80, 60, 1, 24, 0, len(rows), 0, 0, 0, 0) + rows
    give(page, "your-picture", "a.bmp", bmp, "image/bmp")
    assert "slightly changes the pixels" in page.text_content("#your-picture .note"), page.text_content("#your-picture .note")


@check
def recording_looks_alive(b):
    """The button counts down and shows the loudness, and it ends on time even if the browser holds up its timers."""
    page = b.open()
    visit(page, "your-sound")
    page.evaluate("() => { const real = setTimeout; self.setTimeout = (f, ms, ...a) => real(f, ms >= 1000 ? ms + 60000 : ms, ...a); }")
    before = page.eval_on_selector("#your-sound .stage", "e => e.offsetHeight")
    page.click("#your-sound button:text-is('Record 5 seconds')")
    words, loud, tall = set(), set(), set()
    for _ in range(45):
        page.wait_for_timeout(100)
        button = page.query_selector("#your-sound button.recording")
        if button:
            words.add(button.text_content())
            loud.add(button.evaluate("e => e.style.getPropertyValue('--loud')"))
            tall.add(page.eval_on_selector("#your-sound .stage", "e => e.offsetHeight"))
    assert len(words) >= 4 and len(loud) > 1 and len(tall) == 1 and before in tall, (words, loud, tall, before)
    page.wait_for_function("() => document.querySelector('#your-sound .note').textContent.includes('your recording')", timeout=6000)
    assert page.is_enabled("#your-sound button:text-is('Record 5 seconds')") and out(page, "your-sound", "raw").endswith("kB")


@check
def own_sounds(b):
    page = b.open()
    visit(page, "your-sound")
    give(page, "your-sound", "two sides.wav", wav(32000, 2, 64000), "audio/wav")
    note = page.text_content("#your-sound .note")
    assert "number for number" in note and "stereo" in note, note
    name, file = saved(page, "your-sound", "Download .qoa")
    assert name == "two sides.qoa" and file[:4] == b"qoaf" and file[8] == 2, name
    name, back = saved(page, "your-sound", "Download .wav")
    assert name == "two sides from QOA.wav" and len(back) == 44 + 64000 * 4
    give(page, "your-sound", "again.qoa", file)
    assert "already a QOA" in page.text_content("#your-sound .note") and out(page, "your-sound", "lost") == "Nothing"
    assert saved(page, "your-sound", "Download .qoa")[1] == file and saved(page, "your-sound", "Download .wav")[1] == back
    page.click("#your-sound button:text-is('Play Sound')")
    page.wait_for_timeout(400)
    page.click("#your-sound button:text-is('Stop')")
    give(page, "your-sound", "long.wav", wav(8000, 1, 8000 * 33))
    assert "first 30 seconds" in page.text_content("#your-sound .note")
    page.click("#your-sound button:text-is('Record 5 seconds')")
    page.wait_for_timeout(8000)
    assert "your recording" in page.text_content("#your-sound .note"), page.text_content("#your-sound .note")
    give(page, "your-sound", "bad.qoa", b"qoaf" + bytes(50))
    assert "couldn't be used" in page.text_content("#your-sound .note")
    b.errors.clear()


# --- the page ---------------------------------------------------------------------

@check
def every_section_works(b):
    page = b.open()
    for s in SECTIONS:
        visit(page, s)
        for c in page.query_selector_all(f"#{s} canvas"):
            assert c.evaluate("c => new Set(c.getContext('2d').getImageData(0, 0, c.width, c.height).data).size > 3"), f"{s} drew nothing"
    assert out(page, "line", "changed") == "0"


@check
def pictures_can_be_changed(b):
    page = b.open()
    for s in PICTURES:
        visit(page, s)
        for p in page.eval_on_selector_all(f"#{s} select option", "o => o.map(e => e.value)"):
            before = drawn(page, f"#{s} canvas[data-chart=picture]") if s != "change" else None
            choose(page, s, p)
            assert before is None or p == page.eval_on_selector(f"#{s} select", "e => e.options[0].value") or drawn(page, f"#{s} canvas[data-chart=picture]") != before or s in ("map", "limits", "broken", "png", "your-picture"), (s, p)
        page.click(f"#{s} .actions button:text-is('Reset')")


@check
def map_controls_together(b):
    """Section 6: the picture menu comes straight after the Tricks and Picture buttons."""
    page = b.open()
    visit(page, "map")
    assert page.eval_on_selector("#map .versions", "e => e.nextElementSibling.matches('.controls') && !!e.nextElementSibling.querySelector('select')")


@check
def bars_choose_pictures(b):
    page = b.open()
    for s, chart in (("limits", "kinds"), ("png", "both")):
        visit(page, s)
        names = page.eval_on_selector_all(f"#{s} select option", "o => o.map(e => e.value)")
        canvas = page.locator(f"#{s} canvas[data-chart={chart}]")
        box = canvas.bounding_box()
        for i in (4, 0, len(names) - 1):
            canvas.click(position={"x": 120, "y": (i + 0.5) * box["height"] / len(names)})
            page.wait_for_timeout(300)
            assert page.eval_on_selector(f"#{s} select", "e => e.value") == names[i], (s, i)


@check
def loading_message_goes(b):
    """A slow picture shows a message, which must go when it arrives, however often the section was drawn meanwhile."""
    for s in ("png", "your-picture"):
        page = b.open()
        page.evaluate("() => { const real = fetch; self.fetch = async (...a) => { await new Promise(r => setTimeout(r, 1500)); return real(...a); }; }")
        page.eval_on_selector(f"#{s} .stage", "e => e.scrollIntoView()")
        waited = False
        for width in (391, 392, 393, 394, 395, 390):  # each makes it draw again
            page.set_viewport_size({"width": width, "height": 800})
            page.wait_for_timeout(150)
            waited = waited or "Getting" in page.text_content(f"#{s} .note")
        page.wait_for_timeout(2500)
        note = page.text_content(f"#{s} .note")
        assert waited and "Getting" not in note, (s, waited, note)
        assert s == "png" or "never" in note, note


@check
def stepping_through(b):
    page = b.open()
    visit(page, "steps")
    set_range(page, "steps", "at", 0)
    assert page.is_disabled("#steps .steps button:text-is('Back')") and "Chunk 1 of" in page.text_content("#steps caption")
    seen = set()
    for _ in range(90):
        page.click("#steps .steps button:text-is('Next')")
        page.wait_for_timeout(25)
        seen.add(page.text_content("#steps .meanings tbody tr td"))
    assert "Chunk 91 of" in page.text_content("#steps caption") and len(seen) >= 3, seen
    set_range(page, "steps", "at", 1000)
    assert page.is_disabled("#steps .steps button:text-is('Next')") and out(page, "steps", "pixels") == "1,200"
    page.click("#steps canvas", position={"x": 5, "y": 5})
    page.wait_for_timeout(100)
    assert "Chunk 1 of" in page.text_content("#steps caption")


@check
def tapping_bytes(b):
    """A tapped byte marks its whole chunk, stays where it was, and brings the picture back into view."""
    page = b.open(reduced_motion="reduce")
    visit(page, "steps")
    for picture in ("tinyfox", "little"):
        choose(page, "steps", picture)
        for share in (0, 0.3, 0.7, 0.999):
            page.eval_on_selector("#steps .bytes", "(e, s) => { e.scrollTop = s * e.scrollHeight; }", share)
            byte = page.evaluate_handle("""() => { const l = document.querySelector('#steps .bytes'), r = l.getBoundingClientRect();
              return [...l.children].find(e => { const b = e.getBoundingClientRect(); return b.top >= r.top + 20 && b.bottom <= r.bottom; }) ?? l.lastElementChild; }""").as_element()
            page.evaluate("scrollBy(0, 230)")  # push the picture mostly off the top
            scrolled = page.eval_on_selector("#steps .bytes", "e => e.scrollTop")
            byte.click()
            page.wait_for_timeout(120)
            k = int(byte.get_attribute("data-chunk"))
            assert f"Chunk {k + 1:,} of" in page.text_content("#steps caption"), (picture, share, k)
            assert page.eval_on_selector_all("#steps .now", "(l, k) => l.length > 0 && l.every(e => e.dataset.chunk == k)", k)
            assert page.eval_on_selector("#steps .bytes", "e => e.scrollTop") == scrolled, "the list moved"
            assert page.eval_on_selector("#steps canvas", "e => e.getBoundingClientRect().top >= -1"), "the picture is off the screen"


@check
def taps_without_a_target(b):
    """Firefox on Android can say that the grid was tapped, not the byte. The place of the tap must be enough."""
    page = b.open()
    for section, grid, thing, key in (("steps", ".bytes", "[data-chunk]", "chunk"), ("slice", ".bits", "[data-part]", "part")):
        visit(page, section)
        want, got = page.evaluate("""async ([section, grid, thing, key]) => {
          const box = document.querySelector(`#${section} ${grid}`), r = box.getBoundingClientRect(), t = [...box.querySelectorAll(thing)].filter(e => { const b = e.getBoundingClientRect(); return b.top >= r.top && b.bottom <= r.bottom; }).at(-1), b = t.getBoundingClientRect(), want = t.dataset[key];
          box.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: b.right + 1, clientY: b.top + b.height / 2 }));
          await new Promise(r => setTimeout(r, 200));
          return [want, box.querySelector('.now').dataset[key]]; }""", [section, grid, thing, key])
        assert want == got, (section, want, got)


@check
def every_step_explained(b):
    """The bits listed must be the bits in the file."""
    got = qoi(b.open(bypass_csp=True), """const { meanings } = await import('./js/steps-section.js'), { colourOf } = await import('./js/picture-demo.js'), bad = [], kindsSeen = new Set();
      for (const name of ['little', 'tinyfox', 'mountains']) { const p = await P.getPicture(name), { chunks, file } = Q.encode(p);
        for (let i = 0; i < Math.min(chunks.length, 8000); i += 4) { const [kind, first, , at] = chunks.subarray(i, i + 4); kindsSeen.add(kind);
          const said = meanings(kind, file, at, colourOf(p, first - 1), colourOf(p, first)).map(m => m[0]).join('');
          const real = Array.from(file.subarray(at, at + Q.COST[kind]), v => v.toString(2).padStart(8, '0')).join('');
          if (said !== real) bad.push([name, i]); } }
      return [bad.slice(0, 5), kindsSeen.size];""")
    assert got == [[], 5], got


@check
def jumping_to_seen(b):
    page = b.open()
    visit(page, "seen")
    for _ in range(5):
        page.click("#seen button:text-is('Next one used')")
        page.wait_for_timeout(60)
        assert out(page, "seen", "there") == "This very colour" and out(page, "seen", "stored").startswith("Yes")


@check
def downloads(b):
    page = b.open()
    visit(page, "line")
    with page.expect_download() as d:
        page.click("#line .download")
    data = Path(d.value.path()).read_bytes()
    assert d.value.suggested_filename == "little-landscape.qoi" and data[:4] == b"qoif" and f"{len(data)} bytes" in out(page, "line", "qoi")
    visit(page, "hear")
    with page.expect_download() as d:
        page.click("#hear .download")
    data = Path(d.value.path()).read_bytes()
    assert d.value.suggested_filename == "music.qoa" and data[:4] == b"qoaf" and len(data) == 142784


@check
def fits_the_screen(b):
    for width in (320, 390, 768, 1200):
        page = b.open(width=width)
        for s in SECTIONS:
            visit(page, s)
        wide = page.evaluate("document.documentElement.scrollWidth")
        assert wide <= width, f"{wide} px wide on a {width} px screen"


@check
def nothing_jumps(b):
    """Moving a slider, or stepping, must not change a section's height."""
    page, moved = b.open(), []
    for s, key, values in (("line", "at", (0, 600, 1199)), ("runs", "row", (0, 100, 200, 300, 359)), ("seen", "at", (0, 300, 700, 761, 1199)), ("steps", "at", range(0, 1001, 40)), ("change", "green", (-40, 0, 14, 40)),
                              ("guess", "at", (0, 0.3, 0.7, 1)), ("rough", "scale", range(16)), ("slice", "part", range(21)), ("slice", "at", (0, 0.4, 1)), ("hear", "at", (0, 0.5, 1)),
                              ("clear", "at", (0, 0.29, 0.5, 1)), ("broken", "at", (0, 0.35, 0.8, 1)), ("crackle", "at", (0, 0.5, 1)), ("others", "at", (0, 0.5, 1))):
        visit(page, s)
        tall = set()
        for v in values:
            set_range(page, s, key, v)
            tall.add(page.eval_on_selector(f"#{s} .stage", "e => Math.round(e.getBoundingClientRect().height)"))
        if max(tall) - min(tall) > 1:
            moved.append((s, tall))
    assert not moved, moved


@check
def links_and_modules(b):
    page = b.open()
    broken = page.evaluate("[...document.querySelectorAll('a[href^=\"#\"]')].filter(a => !document.querySelector(a.getAttribute('href'))).map(a => a.href)")
    assert not broken, broken
    html = (ROOT / "index.html").read_text()
    missing = [f.name for f in (ROOT / "js").glob("*.js") if f.name not in html and f.name not in ("away-worker.js", "mic-worklet.js")]
    assert not missing, f"no modulepreload for {missing}"


@check
def nothing_moves_while_loading(b):
    page = b.open()
    page.evaluate("self.moved = 0; new PerformanceObserver(l => l.getEntries().forEach(e => { moved += e.value; })).observe({ type: 'layout-shift', buffered: true })")
    page.wait_for_timeout(1500)
    assert page.evaluate("moved") < 0.02, page.evaluate("moved")


@check
def headings_and_names(b):
    """No heading level is skipped, everything that can be pressed has a name, and no id is used twice."""
    page = b.open(width=1200)
    for s in SECTIONS:
        visit(page, s)
    got = page.evaluate("""() => ({ levels: [...document.querySelectorAll('h1, h2, h3')].map(h => +h.tagName[1]), ids: [...document.querySelectorAll('[id]')].map(e => e.id),
      nameless: [...document.querySelectorAll('button, input:not([hidden]), select, a[href], canvas[role=img]')].filter(e => !(e.ariaLabel || e.labels?.[0]?.textContent || e.textContent || '').trim()).map(e => e.outerHTML.slice(0, 90)) })""")
    assert not got["nameless"] and len(got["ids"]) == len(set(got["ids"])), got
    assert all(b - a <= 1 for a, b in zip(got["levels"], got["levels"][1:])), got["levels"]
    numbers = page.eval_on_selector_all(".demo h3", "l => l.map(h => parseInt(h.textContent))")
    assert numbers == list(range(1, len(SECTIONS) + 1)), numbers


@check
def still_when_asked(b):
    page = b.open(reduced_motion="reduce")
    first = drawn(page, ".hero-picture")
    page.wait_for_timeout(700)
    assert drawn(page, ".hero-picture") == first and page.locator(".hero-pause").is_hidden()


def main():
    words = sys.argv[1:]
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base, failed = f"http://127.0.0.1:{server.server_port}/", 0
    with sync_playwright() as p:
        chrome = p.chromium.launch(channel="chrome", args=["--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
        for f in CHECKS:
            if words and not any(w in f.__name__ for w in words):
                continue
            b = Browser(chrome, base)
            try:
                f(b)
                assert not b.errors, f"errors in the console: {b.errors[:3]}"
                print(f"ok    {f.__name__}")
            except Exception as e:
                failed += 1
                print(f"FAIL  {f.__name__}: {e if isinstance(e, AssertionError) and str(e) else traceback.format_exc()}")
            for c in b.contexts:
                c.close()
        chrome.close()
    print(f"{failed} failed" if failed else "All passed")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
