# mini-kanji

[日本語](README.md) | English

A very small model that reads one handwritten character at a time from pen strokes on a screen. It covers the 2,136 joyo kanji, hiragana, katakana, digits, Latin letters and common symbols (2,413 characters in all), and **runs from a single 285 KB HTML file.** It makes no network requests, so what you write never leaves your device.

**Try it: https://ynishi2014.github.io/mini-kanji/** (the page itself is in Japanese)

- About 335,000 weights, compressed to 4 bits: 197 KB
- Runs in WebAssembly (SIMD) in a few milliseconds per character, 7 to 8 times faster than plain JavaScript. With a PC's CPU throttled to one sixth of its speed, a character still took about 0.02 to 0.03 seconds. Browsers without support fall back to JavaScript
- A personal experiment, built mostly by an AI (Claude)

## Accuracy
How often the first candidate was right. Every test character was written by a person with a pen on a screen or tablet, and none was used for training.

| Test | Writers | All characters allowed | Limited to its kind |
|---|---|---|---|
| Mostly kanji, 2,382 characters (`tomoe`) | 1 | 99.4% | |
| Kanji by a Japanese speaker, 250 (`native`) | 1 | 99.2% | |
| Kanji by a learner, 250 (`learner`) | 1 | 100% | |
| Digits, 3,498 (`digits`) | 14 | 97.3% | 99.3% |
| Digits, 300 (`uji`) | 15 | 96.0% | 98.7% |
| **Latin letters, 1,560 (`uji`)** | 15 | **73.5%** | **86.9%** |
| Symbols, 360 (`uji`) | 15 | 96.7% | 98.9% |

For letters, pairs that differ only in size, such as "c" and "C", count as the same shape. With all characters allowed, "o" is often read as "0" and "l" as "1", so **switch to the letter mode (英字) for letters.** The page shows eight candidates, and the right letter is nearly always among them (97.5% within the first five in letter mode).

Please keep in mind:
- **Only three people wrote the kanji and kana, mostly neatly.** Expect lower accuracy on everyday, hurried writing.
- **Katakana and some symbols (arrows, Japanese brackets and so on) have hardly been tested on real handwriting.**
- I looked at the scores of every test except `uji` while deciding how to train, so they may be slightly optimistic. The 15 `uji` writers were kept aside until the model had been chosen, with two exceptions: their digits were used once to try an earlier version, and the adjustment that favours digits over letters was added after this test showed that digits were weak (its strength was set on other writers).
- Characters with the same shape, such as "0" and "O" or "1" and "l", cannot be told apart one at a time. Choose the kind with the buttons, or pick from the candidates.

Photos of writing on paper will not work, because the model uses the direction in which each stroke was drawn.

## Using it in your own site
The `<script>` in `index.html` contains everything; there are no external libraries and no server. `read(strokes)` does the reading: pass an array of strokes, each an array of `[x, y]` points, and it returns a list of `[character, confidence]`, best first. `names()` then reorders characters that differ only in size or position, such as つ and っ. Please include the attributions listed under "Licence".

## How it works
1. The pen strokes become eight small 48×48 pictures, one per drawing direction. Stroke order is ignored.
2. A small convolutional neural network chooses among 2,356 shapes.
3. Characters such as "C" and "c", つ and っ, or 、 。 and "." are ordered by their size and position in the frame.

No real handwritten kanji or kana were used for training. Instead, strokes from stroke-order data are bent to match the shapes in handwriting-style fonts, then distorted at random each time to stand in for many different writers. Digits, letters and some symbols also come from real pen data.

## Building it yourself
You need Python 3.12, PyTorch and a GPU with CUDA. Run the following in `train/`. The source data is not included.

| Location | Contents |
|---|---|
| `raw/kanjivg-20260714-all.zip` | [KanjiVG release](https://github.com/KanjiVG/kanjivg/releases) |
| `raw/kanjidic2.xml.gz` | [KANJIDIC2](http://www.edrdg.org/kanjidic/kanjidic2.xml.gz) (list of joyo kanji) |
| `raw/fonts/*.ttf` | 13 handwriting-style fonts from [Google Fonts](https://github.com/google/fonts) (listed below) |
| `raw/pen/pendigits-orig.tra`, `.tes` | [Pendigits](https://archive.ics.uci.edu/dataset/81/pen+based+recognition+of+handwritten+digits) |
| `raw/uji/ujipenchars2.zip` | [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) |
| `raw/tegaki/` | [Tegaki](https://github.com/tegaki/tegaki) (used only for testing) |

```
MK=data python prep.py && MK=data python prep_digits.py && MK=data python fonts.py 0 1
python prep_uji.py && python prep2.py && python fonts2.py 0 1
python train.py p 800 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.05
python train.py q 720 init=runs/p.pt bits=4 lr=0.002 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.03 ls=0.03
python prior.py runs/q.pt 0.5 runs/final.pt && python quant.py runs/final.pt 4 ../model.bin
cd .. && python build.py model.bin index.html
```

`score.py` (accuracy), `coarse.py` (strokes with few points), `order.py` (stroke order and direction), and `check.js` and `check_wasm.js` (the browser's arithmetic) let you check the result.

## Licence
- **Code:** MIT License (`LICENSE`)
- **Model weights (`model.bin`, and the same data inside `index.html`):** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). If you use them, please include these attributions.

Training data (all of it modified):
- [KanjiVG](https://kanjivg.tagaini.net/) © Ulrich Apel, CC BY-SA 3.0
- [Pen-Based Recognition of Handwritten Digits](https://doi.org/10.24432/C5MG6K), E. Alpaydin and F. Alimoglu, CC BY 4.0
- [UJI Pen Characters (Version 2)](https://doi.org/10.24432/C5FG8S), F. Prat, M. Castro, D. Llorens, A. Marzal and J. Vilar, CC BY 4.0
- [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © Electronic Dictionary Research and Development Group, CC BY-SA 4.0 (list of joyo kanji)
- Handwriting-style fonts (SIL Open Font License 1.1; the fonts themselves are not included): Hachi Maru Pop, Iansui, Kiwi Maru, Klee One, LXGW WenKai TC, New Tegomin, Potta One, Yomogi, Yuji Boku, Yuji Mai, Yuji Syuku, Yusei Magic, Zen Kurenaido
