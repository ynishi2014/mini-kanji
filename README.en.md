# mini-kanji

[日本語](README.md) | English

A very small model that reads handwritten characters from pen strokes on a screen. It covers the 2,136 joyo kanji, hiragana, katakana, digits, Latin letters and common symbols (2,413 characters in all), and **runs from a single 542 KB HTML file.** It makes no network requests, so what you write never leaves your device.

**Try it: https://ynishi2014.github.io/mini-kanji/** (the page itself is in Japanese)

- Version 4 uses about 362,000 weights in the character model (215 KB, mostly 4-bit). The reader uses WebAssembly SIMD with a JavaScript fallback.
- Choose **1文字ずつ** to write in boxes or **続けて書く** to write a line from left to right with automatic segmentation.
- Both modes have a [standalone JavaScript library](#using-it-in-your-own-site).
- A personal experiment built with Claude and Codex.

## Changes from version 3

Three readers were evaluated on identical pen strokes. Version 4 accounts for slant, isolated pen-coordinate spikes, punctuation and voicing marks, and letter case within words.

| Task | Characters | Version 3 | New decoding only | Version 4 |
| --- | --- | --- | --- | --- |
| Single character, top shape | 9,115 | 93.33% | 93.49% | 95.35% |
| Single character, literal top choice | 9,115 | 89.82% | 90.55% | 92.33% |
| Single character, literal top 8 | 9,115 | 98.85% | 98.92% | 99.30% |
| In boxes, read together | 71,562 | 96.07% | 97.40% | 98.32% |
| Without boxes | 14,380 | 94.75% | 97.16% | 98.03% |

We chose the release by weighting the top shape, boxed text and unboxed text scores equally. Shape scores group some similar characters, including c and C. Literal scores check the actual output of the single-character library without a frame, including case. No manual corrections are counted.

**Lines were composed from individually written characters.** Accuracy on natural continuous handwriting is unknown. Development and evaluation used separate sentences and different kana and alphanumeric samples, but some kanji drawings recur. The single-character and line tests also share samples. Previous scores informed development and these comparisons determined the release, so results may be optimistic for new writers.

The exact-line rate rose from 82.74% to 91.53% in boxes and from 79.81% to 90.23% without boxes. On an additional set of unboxed arithmetic expressions, errors fell from 854 to 423, while updating only the decoder gave 328. Check operators and units carefully.

## Single-character shapes

| Source | Count | Version 3 | Version 4 | Version 4, restricted script |
| --- | --- | --- | --- | --- |
| Hiragana | 230 | 99.57% | 99.13% | 100.00% |
| Katakana | 225 | 86.22% | 93.33% | 94.67% |
| UJI letters | 1560 | 72.95% | 81.86% | 90.77% |
| UJI digits | 300 | 94.67% | 95.00% | 98.67% |
| UJI symbols | 420 | 95.00% | 95.24% | 97.86% |
| tomoe | 2382 | 99.41% | 99.50% | — |
| native | 250 | 99.60% | 99.20% | — |
| learner | 250 | 99.60% | 100.00% | — |
| Pendigits | 3498 | 97.11% | 97.86% | 99.37% |

Test groups use the intended character, while scoring groups similar shapes. Some denominators differ from the original version 3 table.

- **Only three people wrote the kanji, mostly neatly.** Expect lower accuracy on everyday, hurried writing.
- **Katakana that look alike, such as ソ and ン or ツ and シ, are a weak point.** Voiced kana (が, パ and so on) and some symbols (arrows, Japanese brackets and so on) have hardly been tested on real handwriting.
- Characters with the same shape, such as "0" and "O" or "1" and "l", cannot be told apart one at a time. Choose the kind with the buttons, or pick from the candidates.

Photos of writing on paper will not work, because the model uses the direction in which each stroke was drawn.

## Two ways to write
| | One at a time (1文字ずつ) | Writing on (続けて書く) |
|---|---|---|
| How | Write one character in the box, then press "次の字へ" | Write from left to right on a wide sheet |
| Good for | Checking every character against its candidates | Entering words and short sentences quickly |
| Returns | A list of candidates | The text, and which strokes belong to which character |
| Library | `lib/mini-kanji-char.js` (311 KB) | `lib/mini-kanji-line.js` (508 KB) |

## Reading a line together (used with "one at a time")

With "まとめて読む" (read together) ticked, every press of "次の字へ" (next character) reads the whole line again, including the characters already written. Characters that shape alone cannot settle, such as ロ (katakana) and 口 (kanji) or 0 and O, are chosen from their neighbours. A character picked by tapping a candidate stays as it is.

Character accuracy and the share of lines with every character correct.

| Text | Lines | V3 characters | V4 characters | V4 exact lines |
| --- | --- | --- | --- | --- |
| Wikipedia | 1500 | 96.82% | 98.38% | 90.80% |
| Everyday text | 1500 | 98.79% | 99.57% | 96.80% |
| Names | 1500 | 99.36% | 99.65% | 98.60% |
| Katakana words | 1500 | 91.61% | 98.02% | 88.00% |
| English words | 1500 | 92.57% | 95.95% | 78.80% |
| Numbers | 1500 | 98.85% | 99.31% | 96.93% |
| Product codes | 1500 | 93.08% | 96.75% | 84.13% |
| Random kanji | 1500 | 99.12% | 99.53% | 98.20% |
| Overall | 12000 | 96.07% | 98.32% | 91.53% |

## Writing without boxes

Write from left to right without minding any boxes. After every stroke the whole line is read again, starting with where one character ends and the next begins. This runs in the background (a Web Worker), so the pen never waits. Tap a wrong character to choose another reading. Dots and voicing marks may be added later.

Character accuracy is one minus the minimum number of insertions, deletions and substitutions divided by the reference character count.

| Text | Lines | V3 characters | V4 characters | V4 exact lines |
| --- | --- | --- | --- | --- |
| Sentences with punctuation | 240 | 98.59% | 99.50% | 95.00% |
| Wikipedia | 240 | 94.79% | 97.19% | 86.67% |
| Everyday text | 240 | 98.70% | 99.24% | 95.00% |
| Names | 240 | 98.74% | 99.27% | 97.50% |
| Katakana words | 240 | 90.30% | 95.73% | 80.00% |
| English words | 240 | 87.19% | 95.71% | 80.42% |
| Numbers | 240 | 95.21% | 99.45% | 98.33% |
| Product codes | 240 | 89.34% | 96.54% | 82.92% |
| Random kanji | 240 | 97.50% | 98.85% | 96.25% |
| Overall | 2160 | 94.75% | 98.03% | 90.23% |

- Characters joined by one line, vertical writing, and writing more than one line at once are not supported.

## Using it in your own site
Each of the two files in `lib/` is a JavaScript module with the model inside. There is nothing else to load, and no server does the reading. Copy the one you need to your site. A short example is in `lib/example.html` ([try it](https://ynishi2014.github.io/mini-kanji/lib/example.html)).

A stroke is an array of `[x, y]` points; a character or a line is an array of strokes in the order written (y points down).

**One at a time**
```js
import { createCharReader } from './mini-kanji-char.js';
const reader = createCharReader();

reader.read(strokes);                               // [{ char: '漢', score: 0.98 }, ...] up to 8, best first
reader.read(strokes, { frame: [0, 0, 300] });       // left, top and side of the box written in: tells つ from っ by size and place
reader.read(strokes, { allow: c => c >= '0' && c <= '9' });   // digits only
```

**Writing on**
```js
import { createLineReader } from './mini-kanji-line.js';
const reader = createLineReader();

const r = await reader.read(strokes);               // { text: '東京', chars: [{ char: '東', strokes: [0, 1, ...], box: [left, top, right, bottom] }, ...], ms }
const others = await reader.others(0);              // other readings of the first character: [{ text: '束', fixed: [...] }, ...]
await reader.read(strokes, { fixed: others[0].fixed });   // keep the chosen one and read again
```

- For writing on, add every new stroke to the same array and call `read()` after each one; only what is new is worked out. A call that was overtaken by a later one returns `null`.
- The work is done in the background (a Web Worker). Where workers are not available it is done in the page instead.
- These are modules, so a page opened directly from disk (`file://`) cannot load them. Open it through a server.
- The model weights need attribution (CC BY-SA 4.0). Please include the sources listed under "Licence".

## How it works

The reader rasterizes pen motion into eight directional maps of 48 × 48 pixels and scores 2,356 shapes. Size, position and curvature refine the candidate order. The line reader combines shape and context scores and searches for character boundaries when writing without boxes. It also considers neighbouring strokes when placing punctuation and late dots.

No real handwritten kanji were used for training. Instead, strokes from stroke-order data are bent to match the shapes in handwriting-style fonts, then distorted at random each time to stand in for many different writers. Kana, digits, letters and some symbols also come from real pen data.

## Rebuilding the distribution

From the repository root, use the included weights and WebAssembly binary. The build needs only the Python 3 standard library. The smoke test uses Node.js.

~~~sh
python3 build.py model.bin index.html lib
node test.mjs
~~~

To recompile `web/kernel.c` first run `bash build_wasm.sh` with Zig (tested with 0.17.1).

The v4 character network has widths 16/32/64/128, depths 1/2/3/2, depthwise kernel sizes 5/5/5/3 and an 80-dimensional embedding. Training used 16,000 batches of 768 samples followed by 16,000 updates with 4-bit quantization-aware training. Class offsets estimated on five folds are folded into the output layer.

## Training the character model

Run the commands in `train/` with Python 3.12, NumPy, Pillow, PyTorch and a CUDA GPU with bfloat16 support. Supply the source data in the following locations.

| Location | Contents |
|---|---|
| `raw/kanjivg-20260714-all.zip` | [KanjiVG release](https://github.com/KanjiVG/kanjivg/releases) |
| `raw/kanjidic2.xml.gz` | [KANJIDIC2](http://www.edrdg.org/kanjidic/kanjidic2.xml.gz) (list of joyo kanji) |
| `raw/fonts/*.ttf` | 13 handwriting-style fonts from [Google Fonts](https://github.com/google/fonts) (listed below) |
| `raw/pen/pendigits-orig.tra`, `.tes` | [Pendigits](https://archive.ics.uci.edu/dataset/81/pen+based+recognition+of+handwritten+digits) |
| `raw/uji/ujipenchars2.zip` | [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) |
| `raw/omniglot/strokes_background.zip` | [Omniglot](https://github.com/brendenlake/omniglot/tree/master/python) (kana and lowercase Latin letters) |
| `raw/tegaki/` | [Tegaki](https://github.com/tegaki/tegaki) (used only for testing) |

~~~sh
MK=data python prep.py && MK=data python prep_digits.py && MK=data python fonts.py 0 1
python prep_uji.py && python prep2.py && python fonts2.py 0 1 && python prep_omni.py final
python fonts3.py 0 1
python prep_latin.py
python v4/run.py --out runs/character-v4.bin
cd ..
python3 build.py train/runs/character-v4.bin preview.html
~~~

Run `python v4/run.py --smoke --out smoke.bin` to exercise both stages with 100 updates each. Training uses 45 UJI writers, 15 Omniglot writer indices and the training portion of Pendigits. The v4 class offsets are supplied in `v4/config.json`. The input and depthwise convolution weights use 8 bits. Retraining results may vary by environment.

These commands train the glyph network. They reuse the shipped parameters for text, segmentation and reranking. See the [version 3 instructions](https://github.com/ynishi2014/mini-kanji/blob/9314b507faf28c7911ba36431bd437ea0f7a521b/README.en.md#building-it-yourself) for the older training scripts.

## Licence
- **Code:** MIT License (`LICENSE`)
- **Model weights (`model.bin`, `web/lm.bin`, `web/geo.bin`, class offsets in `train/v4/config.json`, learned coefficients in JavaScript, and the same data inside `index.html` and `lib/`):** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). If you use them, please include these attributions.

Training data (all of it modified):
- [KanjiVG](https://kanjivg.tagaini.net/) © Ulrich Apel, CC BY-SA 3.0
- [Pen-Based Recognition of Handwritten Digits](https://doi.org/10.24432/C5MG6K), E. Alpaydin and F. Alimoglu, CC BY 4.0
- [UJI Pen Characters (Version 2)](https://doi.org/10.24432/C5FG8S), F. Prat, M. Castro, D. Llorens, A. Marzal and J. Vilar, CC BY 4.0
- [Omniglot](https://github.com/brendenlake/omniglot) © 2015 Brenden Lake, MIT License (kana and lowercase Latin letters)
- Articles of [Japanese Wikipedia](https://ja.wikipedia.org/) (as of 1 November 2023, via [wikimedia/wikipedia](https://huggingface.co/datasets/wikimedia/wikipedia)), CC BY-SA 3.0 / 4.0 (character model)
- Japanese sentences from [Tatoeba](https://tatoeba.org/), CC BY 2.0 FR (character model)
- [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © Electronic Dictionary Research and Development Group, CC BY-SA 4.0 (list of joyo kanji)
- Handwriting-style fonts (SIL Open Font License 1.1; the fonts themselves are not included): Hachi Maru Pop, Iansui, Kiwi Maru, Klee One, LXGW WenKai TC, New Tegomin, Potta One, Yomogi, Yuji Boku, Yuji Mai, Yuji Syuku, Yusei Magic, Zen Kurenaido
