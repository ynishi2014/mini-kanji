# mini-kanji

[日本語](README.md) | English

A very small model that reads handwritten characters from pen strokes on a screen. It covers 6,377 kanji (the joyo kanji, JIS levels 1 and 2 and the kanji for names), hiragana, katakana, digits, Latin letters and common symbols, and **runs from a single 900 KB HTML file.** It makes no network requests, so what you write never leaves your device.

**Try it: https://ynishi2014.github.io/mini-kanji/** (the page itself is in Japanese)

- Version 5 uses about 706,000 weights in the character model (415 KB, mostly 4-bit). The reader uses WebAssembly SIMD with a JavaScript fallback.
- Choose **1文字ずつ** to write in boxes or **続けて書く** to write a line from left to right with automatic segmentation.
- Both modes have a [standalone JavaScript library](#using-it-in-your-own-site).
- A personal experiment built with Claude and Codex.

## Changes from version 4

- **It reads 6,377 kanji instead of 2,136**, including those in names of people and places such as 伊, 彦 and 翔. The character model grew from 215 KB to 415 KB for this.
- **It no longer uses the direction of the pen.** A shape is judged only by where there is ink. Models of the same size and training, trained twice each with and without direction, showed no difference in accuracy.
- Results on the version 4 tests (which contain none of the added kanji) are about the same. Reading of kanji did not suffer from having three times as many candidates.
- Digits fall from 99.31% to 98.56% in the table for reading a line together. That test repeats only 160 drawings of digits, so we also compared lines of digits made from other drawings (about 42,000 characters): version 4 made 518 errors and version 5 made 397. Characters of similar shape, such as 5 and S, are still confused at times.

| Task | Characters | Version 4 | Version 5 |
| --- | --- | --- | --- |
| Single character, top shape | 9,115 | 95.35% | 95.00% |
| Single character, shape in top 8 | 9,115 | — | 99.37% |
| In boxes, read together | 71,562 | 98.32% | 98.22% |
| Without boxes | 14,380 | 98.03% | 98.19% |
| Added kanji, single | 4,260 | not covered | 99.27% |

Shape scores group some similar characters, including c and C. No manual corrections are counted. The added kanji were tested on neat drawings by one person.

**Lines were composed from individually written characters.** Accuracy on natural continuous handwriting is unknown. Development and evaluation used separate sentences and different kana and alphanumeric samples, but some kanji drawings recur. The single-character and line tests also share samples. Version 5 was picked from three newly trained candidates partly by test scores, so results may be optimistic for new writers.

## Single-character shapes

| Source | Count | Version 4 | Version 5 | Version 5, restricted script |
| --- | --- | --- | --- | --- |
| Hiragana | 230 | 99.13% | 99.13% | 99.57% |
| Katakana | 225 | 93.33% | 96.00% | 96.89% |
| UJI letters | 1560 | 81.86% | 80.19% | 89.94% |
| UJI digits | 300 | 95.00% | 93.67% | 99.00% |
| UJI symbols | 420 | 95.24% | 94.76% | 98.33% |
| tomoe | 2382 | 99.50% | 99.41% | — |
| native | 250 | 99.20% | 99.60% | — |
| learner | 250 | 100.00% | 100.00% | — |
| Pendigits | 3498 | 97.86% | 97.71% | 99.49% |

Test groups use the intended character, while scoring groups similar shapes.

- **Only three people wrote the kanji in this table, mostly neatly.** Expect lower accuracy on everyday, hurried writing.
- **Katakana that look alike, such as ソ and ン or ツ and シ, are a weak point.** Voiced kana (が, パ and so on) and some symbols (arrows, Japanese brackets and so on) have hardly been tested on real handwriting.
- Characters with the same shape, such as "0" and "O" or "1" and "l", cannot be told apart one at a time. Choose the kind with the buttons, or pick from the candidates.

Photos of writing on paper will not work: the libraries take only pen strokes (lists of points).

## Two ways to write
| | One at a time (1文字ずつ) | Writing on (続けて書く) |
|---|---|---|
| How | Write one character in the box, then press "次の字へ" | Write from left to right on a wide sheet |
| Good for | Checking every character against its candidates | Entering words and short sentences quickly |
| Returns | A list of candidates | The text, and which strokes belong to which character |
| Library | `lib/mini-kanji-char.js` (536 KB) | `lib/mini-kanji-line.js` (867 KB) |

## Reading a line together (used with "one at a time")

With "まとめて読む" (read together) ticked, every press of "次の字へ" (next character) reads the whole line again, including the characters already written. Characters that shape alone cannot settle, such as ロ (katakana) and 口 (kanji) or 0 and O, are chosen from their neighbours. A character picked by tapping a candidate stays as it is.

Character accuracy and the share of lines with every character correct.

| Text | Lines | V4 characters | V5 characters | V5 exact lines |
| --- | --- | --- | --- | --- |
| Wikipedia | 1500 | 98.38% | 98.71% | 92.93% |
| Everyday text | 1500 | 99.57% | 99.61% | 97.00% |
| Names | 1500 | 99.65% | 99.70% | 98.80% |
| Katakana words | 1500 | 98.02% | 98.61% | 91.40% |
| English words | 1500 | 95.95% | 95.45% | 76.33% |
| Numbers | 1500 | 99.31% | 98.56% | 93.27% |
| Product codes | 1500 | 96.75% | 96.18% | 81.67% |
| Random kanji | 1500 | 99.53% | 99.42% | 97.67% |
| Overall | 12000 | 98.32% | 98.22% | 91.13% |

## Writing without boxes

Write from left to right without minding any boxes. After every stroke the whole line is read again, starting with where one character ends and the next begins. This runs in the background (a Web Worker), so the pen never waits. Tap a wrong character to choose another reading. Dots and voicing marks may be added later.

Character accuracy is one minus the minimum number of insertions, deletions and substitutions divided by the reference character count.

| Text | Lines | V4 characters | V5 characters | V5 exact lines |
| --- | --- | --- | --- | --- |
| Sentences with punctuation | 240 | 99.50% | 99.56% | 95.00% |
| Wikipedia | 240 | 97.19% | 97.66% | 90.83% |
| Everyday text | 240 | 99.24% | 99.19% | 94.58% |
| Names | 240 | 99.27% | 99.48% | 98.33% |
| Katakana words | 240 | 95.73% | 96.77% | 85.83% |
| English words | 240 | 95.71% | 95.44% | 80.83% |
| Numbers | 240 | 99.45% | 99.24% | 96.67% |
| Product codes | 240 | 96.54% | 96.68% | 82.92% |
| Random kanji | 240 | 98.85% | 98.96% | 96.67% |
| Overall | 2160 | 98.03% | 98.19% | 91.30% |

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

The reader draws the pen strokes into a 48 × 48 picture and scores 6,599 shapes. This step does not use the direction or the order of the strokes. Size, position and curvature refine the candidate order. The line reader combines shape and context scores and searches for character boundaries when writing without boxes, for which it also uses the order of the strokes. It also considers neighbouring strokes when placing punctuation and late dots.

No real handwritten kanji were used for training. Instead, strokes from stroke-order data are bent to match the shapes in handwriting-style fonts, then distorted at random each time to stand in for many different writers. Kana, digits, letters and some symbols also come from real pen data.

## Rebuilding the distribution

From the repository root, use the included weights and WebAssembly binary. The build needs only the Python 3 standard library. The smoke test uses Node.js.

~~~sh
python3 build.py model.bin index.html lib
node test.mjs
~~~

To recompile `web/kernel.c` first run `bash build_wasm.sh` with Zig (tested with 0.17.1).

The v5 character network has the same layers as v4 (widths 16/32/64/128, depths 1/2/3/2, depthwise kernel sizes 5/5/5/3 and an 80-dimensional embedding) with the output widened to 6,599 shapes. The normalisation averages are measured again after 4-bit quantization-aware training. The context model was also retrained with the added kanji.

## Training the character model

**These steps make the version 4 model (2,136 kanji).** The training programs of version 5 are not included yet. Use a model made this way with the `web/` folder of version 4 (commit `1b7fc4b`).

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
- [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © Electronic Dictionary Research and Development Group, CC BY-SA 4.0 (list of kanji)
- Handwriting-style fonts (SIL Open Font License 1.1; the fonts themselves are not included): Hachi Maru Pop, Iansui, Kiwi Maru, Klee One, LXGW WenKai TC, New Tegomin, Potta One, Yomogi, Yuji Boku, Yuji Mai, Yuji Syuku, Yusei Magic, Zen Kurenaido
