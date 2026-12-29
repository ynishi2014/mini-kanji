# mini-kanji

[日本語](README.md) | English

A very small model that reads handwritten characters from pen strokes on a screen. It covers the 2,136 joyo kanji, hiragana, katakana, digits, Latin letters and common symbols (2,413 characters in all), and **runs from a single 411 KB HTML file.** It makes no network requests, so what you write never leaves your device.

**Try it: https://ynishi2014.github.io/mini-kanji/** (the page itself is in Japanese)

- About 335,000 weights, compressed to 4 bits: 197 KB
- Runs in WebAssembly (SIMD) in a few milliseconds per character (on real phones: 7 to 8 ms on an iPhone 14 Pro, mostly 5 to 9 ms on an iPhone 16 Pro), about 6 to 8 times faster than plain JavaScript. With a PC's CPU throttled to one sixth of its speed, a character still took about 0.02 to 0.04 seconds. Browsers without support fall back to JavaScript
- From version 2, it can also read a whole line again using the neighbouring characters ("read together")
- A personal experiment, built mostly by an AI (Claude)

## Accuracy
How often the first candidate was right. Every test character was written by a person with a pen on a screen or tablet, and none was used for training.

| Test | Writers | All characters allowed | Limited to its kind |
|---|---|---|---|
| Mostly kanji, 2,382 characters (`tomoe`) | 1 | 99.4% | |
| Kanji by a Japanese speaker, 250 (`native`) | 1 | 99.6% | |
| Kanji by a learner, 250 (`learner`) | 1 | 99.6% | |
| Hiragana, 230 (`omni`) | 5 | 99.1% | 99.6% |
| **Katakana, 225 (`omni`)** | 5 | **86.2%** | **89.3%** |
| Digits, 3,498 (`digits`) | 14 | 97.0% | 99.5% |
| Digits, 300 (`uji`) | 15 | 94.7% | 99.0% |
| **Latin letters, 1,560 (`uji`)** | 15 | **72.6%** | **87.9%** |
| Symbols, 360 (`uji`) | 15 | 95.0% | 97.8% |

For letters, pairs that differ only in size, such as "c" and "C", count as the same shape. With all characters allowed, "o" is often read as "0" and "l" as "1", so **switch to the letter mode (英字) for letters.** The page shows eight candidates, and the right letter is nearly always among them (97.8% within the first five in letter mode).

Please keep in mind:
- **Only three people wrote the kanji, mostly neatly.** Expect lower accuracy on everyday, hurried writing.
- **Katakana that look alike, such as ソ and ン or ツ and シ, are a weak point.** Voiced kana (が, パ and so on) and some symbols (arrows, Japanese brackets and so on) have hardly been tested on real handwriting.
- I looked at the scores of `tomoe`, `native`, `learner` and `digits` while deciding how to train, so they may be slightly optimistic. The writing of the 5 `omni` writers and the 15 `uji` writers was used neither for training nor for choosing settings. However, earlier versions were measured on these tests, and the training was changed after they showed that kana, and digits against letters, were weak.
- In the first published version (also 2026-12-29), the same five people's hiragana scored 87.4% and katakana 50.2%.
- Characters with the same shape, such as "0" and "O" or "1" and "l", cannot be told apart one at a time. Choose the kind with the buttons, or pick from the candidates.

Photos of writing on paper will not work, because the model uses the direction in which each stroke was drawn.

## Reading a line together (version 2)
With "まとめて読む" (read together) ticked, every press of "次の字へ" (next character) reads the whole line again, including the characters already written. Characters that shape alone cannot settle, such as ロ (katakana) and 口 (kanji) or 0 and O, are chosen from their neighbours. A character picked by tapping a candidate stays as it is.

The neighbours are handled by a small model that predicts the next character from the previous four (about 150,000 weights, 91 KB at 4 bits), trained on Japanese Wikipedia and the Tatoeba example sentences.

Accuracy per character. The test writers' characters (from the table above) were placed one per box to write sentences that were not used for training: 1,500 lines of each kind, 71,562 characters in all, read by the code of the public page itself.

| Text | One at a time | Read together |
|---|---|---|
| Wikipedia sentences | 91.0% | 96.8% |
| Everyday sentences (Tatoeba) | 96.6% | 98.8% |
| Names and other titles of 3 to 5 kanji | 95.7% | 99.4% |
| Katakana words | 85.6% | 91.6% |
| English words | 69.4% | 92.6% |
| Numbers | 96.0% | 98.8% |
| Codes (such as ABC-123) | 83.9% | 93.1% |
| Random strings of 4 kanji | 99.2% | 99.1% |

- The texts, and the writers of kana, letters and digits, were split in half: settings were chosen on the first half, results are from the second. Only three people wrote the kanji, so they appear in both halves.
- These figures are for writing one character per box. Writing a line freely without boxes is not supported yet.
- The influence of the neighbours is capped. Without the cap, random kanji strings are "corrected" too often and fall to 88.2%.
- In the browser, a character took about 10 ms including reading the line again, and about 45 to 70 ms with the PC's CPU throttled to one sixth of its speed.

## Using it in your own site
The `<script>` in `index.html` contains everything; there are no external libraries and no server. `read(strokes)` does the reading: pass an array of strokes, each an array of `[x, y]` points, and it returns a list of `[character, confidence]`, best first. `names()` then reorders characters that differ only in size or position, such as つ and っ. For reading a line, `lineReader(bytes)` gives `best(entries)`: pass the candidates of each character as `{c: [[character, score], ...], fixed: null}`, and it returns the most likely reading of the whole line. Please include the attributions listed under "Licence".

## How it works
1. The pen strokes become eight small 48×48 pictures, one per drawing direction. Stroke order is ignored.
2. A small convolutional neural network chooses among 2,356 shapes.
3. Characters such as "C" and "c", つ and っ, or 、 。 and "." are ordered by their size and position in the frame.
4. When reading together, the score of each candidate is added to the score of the character model, and a beam search picks the reading of the whole line with the highest total.

No real handwritten kanji were used for training. Instead, strokes from stroke-order data are bent to match the shapes in handwriting-style fonts, then distorted at random each time to stand in for many different writers. Kana, digits, letters and some symbols also come from real pen data.

## Building it yourself
You need Python 3.12, PyTorch and a GPU with CUDA. Run the following in `train/`. The source data is not included.

| Location | Contents |
|---|---|
| `raw/kanjivg-20260714-all.zip` | [KanjiVG release](https://github.com/KanjiVG/kanjivg/releases) |
| `raw/kanjidic2.xml.gz` | [KANJIDIC2](http://www.edrdg.org/kanjidic/kanjidic2.xml.gz) (list of joyo kanji) |
| `raw/fonts/*.ttf` | 13 handwriting-style fonts from [Google Fonts](https://github.com/google/fonts) (listed below) |
| `raw/pen/pendigits-orig.tra`, `.tes` | [Pendigits](https://archive.ics.uci.edu/dataset/81/pen+based+recognition+of+handwritten+digits) |
| `raw/uji/ujipenchars2.zip` | [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) |
| `raw/omniglot/strokes_background.zip` | [Omniglot](https://github.com/brendenlake/omniglot/tree/master/python) (kana) |
| `raw/wiki/01.parquet`, `05`, `09`, `13` | `train-000NN-of-00015.parquet` of [Japanese Wikipedia](https://huggingface.co/datasets/wikimedia/wikipedia/tree/main/20231101.ja) |
| `raw/tatoeba/jpn.tsv.bz2` | [Tatoeba Japanese sentences](https://downloads.tatoeba.org/exports/per_language/jpn/jpn_sentences.tsv.bz2) |
| `raw/tegaki/` | [Tegaki](https://github.com/tegaki/tegaki) (used only for testing) |

```
MK=data python prep.py && MK=data python prep_digits.py && MK=data python fonts.py 0 1
python prep_uji.py && python prep2.py && python fonts2.py 0 1 && python prep_omni.py final
OMNI=0 KANA=3 python train.py p 800 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.05
python train.py k 400 init=runs/p.pt lr=0.0025 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.04 ls=0.04
python train.py q 720 init=runs/k.pt bits=4 lr=0.002 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.03 ls=0.03
python prior.py runs/q.pt 0.5 runs/final.pt && python quant.py runs/final.pt 4 ../model.bin
for p in 01 05 09 13 tatoeba; do python text_ids.py $p; done
python nlm.py s 300 4 48 128 4 && python lm_export.py runs/lm_s.pt ../web/lm.bin
cd .. && python build.py model.bin index.html
```

`score.py` and `kana.py --test` (accuracy), `coarse.py` (strokes with few points), `order.py` (stroke order and direction), and `check.js` and `check_wasm.js` (the browser's arithmetic) let you check the result. For reading together, run `lines.py` and then `joint3.py s`; `joint2.py` compares with counted character tables. The character model trains for a fixed number of seconds and Tatoeba keeps growing, so results will differ a little.

## Licence
- **Code:** MIT License (`LICENSE`)
- **Model weights (`model.bin`, `web/lm.bin`, and the same data inside `index.html`):** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). If you use them, please include these attributions.

Training data (all of it modified):
- [KanjiVG](https://kanjivg.tagaini.net/) © Ulrich Apel, CC BY-SA 3.0
- [Pen-Based Recognition of Handwritten Digits](https://doi.org/10.24432/C5MG6K), E. Alpaydin and F. Alimoglu, CC BY 4.0
- [UJI Pen Characters (Version 2)](https://doi.org/10.24432/C5FG8S), F. Prat, M. Castro, D. Llorens, A. Marzal and J. Vilar, CC BY 4.0
- [Omniglot](https://github.com/brendenlake/omniglot) © 2015 Brenden Lake, MIT License (kana)
- Articles of [Japanese Wikipedia](https://ja.wikipedia.org/) (as of 1 November 2023, via [wikimedia/wikipedia](https://huggingface.co/datasets/wikimedia/wikipedia)), CC BY-SA 3.0 / 4.0 (character model)
- Japanese sentences from [Tatoeba](https://tatoeba.org/), CC BY 2.0 FR (character model)
- [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © Electronic Dictionary Research and Development Group, CC BY-SA 4.0 (list of joyo kanji)
- Handwriting-style fonts (SIL Open Font License 1.1; the fonts themselves are not included): Hachi Maru Pop, Iansui, Kiwi Maru, Klee One, LXGW WenKai TC, New Tegomin, Potta One, Yomogi, Yuji Boku, Yuji Mai, Yuji Syuku, Yusei Magic, Zen Kurenaido
