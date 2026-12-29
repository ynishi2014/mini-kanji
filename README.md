# mini-kanji

日本語 | [English](README.en.md)

画面に書いた文字を読み取る、とても小さなモデルです。常用漢字、ひらがな、カタカナ、数字、英字、記号に対応し、**HTML1ファイル（442KB）だけで動きます。** 通信はしません。書いた字がどこかへ送られることもありません。

**試す：https://ynishi2014.github.io/mini-kanji/**

- モデルの重みは約33万5千個、4ビットに圧縮して197KB
- 計算はWebAssembly（SIMD）で、1文字あたり数ミリ秒。実機では、iPhone 14 Proで7〜8ミリ秒、iPhone 16 Proで5〜9ミリ秒ほどでした。JavaScriptだけの場合の約6〜8倍の速さです。PCのCPUを6分の1の速さに制限しても、約0.02〜0.04秒でした。対応していないブラウザではJavaScriptで動きます
- 書き方は2つ。枠に1字ずつ書く「**1文字ずつ**」と、枠を気にせず横に書く「**続けて書く**」（第3版から）
- どちらも、1ファイルのライブラリとして自分のサイトに組み込めます（`lib/`）
- 個人の実験として、ほとんどをAI（Claude）に作ってもらいました

## 成績
1番目の候補が正解だった割合です。どれも、人が画面やタブレットにペンで書いた字で、学習には使っていません。

| 試験 | 書いた人 | 「すべて」から選ぶ | 種類を絞る |
|---|---|---|---|
| 漢字中心 2,382字（`tomoe`） | 1人 | 99.4% | |
| 日本語話者の漢字 250字（`native`） | 1人 | 99.6% | |
| 学習者の漢字 250字（`learner`） | 1人 | 99.6% | |
| ひらがな 230字（`omni`） | 5人 | 99.1% | 99.6% |
| **カタカナ 225字（`omni`）** | 5人 | **86.2%** | **89.3%** |
| 数字 3,498字（`digits`） | 14人 | 97.0% | 99.5% |
| 数字 300字（`uji`） | 15人 | 94.7% | 99.0% |
| **英字 1,560字（`uji`）** | 15人 | **72.6%** | **87.9%** |
| 記号 360字（`uji`） | 15人 | 95.0% | 97.8% |

英字は、「c」と「C」のように大きさだけが違う組を同じ形と数えた値です。「すべて」では「o」を「0」、「l」を「1」と読むことが多いので、**英字は「英字」に切り替えて使ってください。** 8個並ぶ候補には、ほとんどの場合正しい字が入ります（「英字」での5番目までの正解率は97.8%）。

読むときの注意：
- **漢字を書いたのは3人だけで、丁寧な字が中心です。** 普段の走り書きでは下がると考えてください。
- **カタカナは「ソ」と「ン」、「ツ」と「シ」のような似た字が苦手です。** 濁音などのかなと、記号の一部（矢印やかぎかっこなど）は、人の字ではほとんど試せていません。
- `tomoe`、`native`、`learner`、`digits` は、学習方法を決めるときに点を見ているため、少し甘めの可能性があります。`omni` の5人と `uji` の15人の字は、学習にも設定選びにも使っていません。ただし、前の版の成績をこれらの試験で測り、かなと、英字に対する数字の弱さを知ってから、学習方法を直しました。
- 前の版（2026-12-29の最初の公開版）では、同じ5人のひらがなが87.4%、カタカナが50.2%でした。
- 「0」と「O」、「1」と「l」のように形が同じ字は、1文字だけでは区別できません。上のボタンで種類を選ぶか、候補から選んでください。

紙に書いた字の写真は読めません。線を引いた向きを使うためです。

## 2つの書き方
| | 1文字ずつ | 続けて書く |
|---|---|---|
| 書き方 | 枠に1字書いて「次の字へ」 | 横長の紙に、左から右へ続けて書く |
| 向いている使い方 | 1字ごとに候補から確かめて入力する | 単語や短い文を、手早く入力する |
| 返すもの | 候補の一覧 | 文と、1文字ごとの区切り |
| ライブラリ | `lib/mini-kanji-char.js`（280KB） | `lib/mini-kanji-line.js`（422KB） |

どちらかが上位版というわけではありません。1字を確実に入れたい場面と、続けて書きたい場面で使い分けてください。

## まとめて読む（「1文字ずつ」で使う）
「まとめて読む」にチェックを入れると、「次の字へ」を押すたびに、書き終わった字も含めて行全体を読み直します。「ロ」と「口」、「0」と「O」のように、形だけでは決められない字も、前後の文字から選びます。候補をタップした字は、そのまま固定されます。

文字のつながりは、直前の4文字から次の字を予想する小さなモデル（重み約15万個、4ビットで91KB）が受け持ちます。Wikipedia日本語版と、例文集Tatoebaの文で学習しました。

1文字ごとの正解率です。上の表の試験の人の字を枠ごとに1字ずつ並べ、学習に使っていない文を書きました。各1,500行、合計71,562字で、公開ページの計算そのもので測りました。

| 文 | 1文字ずつ | まとめて読む |
|---|---|---|
| Wikipediaの文 | 91.0% | 96.8% |
| 日常の文（Tatoeba） | 96.6% | 98.8% |
| 人名など（漢字3〜5字の記事名） | 95.7% | 99.4% |
| カタカナ語 | 85.6% | 91.6% |
| 英単語 | 69.4% | 92.6% |
| 数字 | 96.0% | 98.8% |
| 型番（ABC-123など） | 83.9% | 93.1% |
| でたらめな漢字4字 | 99.2% | 99.1% |

- 文と、かな・英数字を書いた人を半分に分け、前半で設定を選び、後半で測りました。漢字を書いたのは3人だけなので、前半と後半で同じ人です。
- 1文字ずつ枠に書く使い方での成績です。枠を使わない書き方は、次の「続けて書く」で測りました。
- 文字のつながりの影響には上限を付けています。上限がないと、でたらめな漢字の並びを直しすぎて、88.2%まで下がります。
- ブラウザでの計算は、1文字あたり約10ミリ秒でした（読み直しを含む）。PCのCPUを6分の1の速さに制限すると、約45〜70ミリ秒です。

## 続けて書く（第3版）
左から右へ、枠を気にせずに書きます。1画書くたびに、文字の区切りから行全体を読み直します。計算は裏側（Web Worker）で動くので、書く手は止まりません。違う字は、押すと別の読みに直せます。濁点や点は、あとから書き足してもかまいません。

1文字ごとの正解率です。「成績」の表の試験で字を書いた人の字を、間隔を変えて横に並べ、学習に使っていない文を作りました。各240行、合計2,160行・14,380字を、`lib/mini-kanji-line.js` そのもので測りました。

| 文 | 1文字ごとの正解率 | 1行すべて正解 |
|---|---|---|
| 日常の文（句読点つき） | 98.6% | 87.5% |
| 日常の文の一部 | 98.7% | 92.1% |
| Wikipediaの文の一部 | 94.8% | 79.6% |
| 人名など（漢字3〜5字の記事名） | 98.7% | 96.7% |
| 数字 | 95.2% | 86.3% |
| でたらめな漢字4字 | 97.5% | 93.3% |
| カタカナ語 | 90.3% | 61.7% |
| 型番（ABC-123など） | 89.3% | 60.4% |
| 英単語 | 87.2% | 60.8% |
| 全体 | 94.7% | 79.8% |

- **実際に続けて書いた字では、もっと下がるはずです。** これは、1文字ずつ別々に書かれた字を機械で並べた試験です。続けて書いたときの字の崩れは入っていません。
- 設定は主に、もう半分の文と書き手で選びました。漢字の書き手3人は共通です。
- 字の間隔が広いか普通なら約95%、ほとんどすき間なく詰めると91%です。
- カタカナ語、型番、英単語は苦手です。
- 字と字がつながった線、縦書き、2行以上を同時に書くことには対応していません。
- 読み直しは、このPCのブラウザで1画ごとに約10〜20ミリ秒でした。

## サイトに組み込む
`lib/` の2つのファイルは、それぞれモデルまで入った1ファイルのJavaScriptモジュールです。ほかの部品も、文字を読むためのサーバーも要りません。使うほうだけを自分のサイトに置いてください。短い見本が `lib/example.html` にあります（[動かしてみる](https://ynishi2014.github.io/mini-kanji/lib/example.html)）。

1画は `[x, y]` の点の配列、1文字や1行は、画を書いた順に並べた配列です（yは下向き）。

**1文字ずつ**
```js
import { createCharReader } from './mini-kanji-char.js';
const reader = createCharReader();

reader.read(strokes);                               // [{ char: '漢', score: 0.98 }, ...] 確信度の高い順に最大8個
reader.read(strokes, { frame: [0, 0, 300] });       // 書いた枠の左、上、1辺。「つ」と「っ」などを大きさと位置で並べ替えます
reader.read(strokes, { allow: c => c >= '0' && c <= '9' });   // 数字だけから選ぶ
```

**続けて書く**
```js
import { createLineReader } from './mini-kanji-line.js';
const reader = createLineReader();

const r = await reader.read(strokes);               // { text: '東京', chars: [{ char: '東', strokes: [0, 1, ...], box: [左, 上, 右, 下] }, ...], ms }
const others = await reader.others(0);              // 1文字目の別の読み [{ text: '束', fixed: [...] }, ...]
await reader.read(strokes, { fixed: others[0].fixed });   // 選んだ読みに固定して読み直す
```

- 「続けて書く」は、1画書くたびに同じ配列に足して `read()` を呼んでください。新しい部分だけを計算します。書くのが速くて、次の `read()` に追い越された分は `null` が返ります。
- 計算は裏側（Web Worker）で動きます。Workerが使えない場所では、自動でページの中で計算します。
- モジュールなので、パソコンのファイルを直接開いたページ（`file://`）からは読み込めません。サーバーに置いて開いてください。
- モデルの重みにはCC BY-SA 4.0の表示が必要です。下の「ライセンス」の出典を一緒に載せてください。

## しくみ
1. ペンの線を、引いた向きごとの8枚の小さな絵（48×48）にします。書く順番は使いません。
2. 小さな畳み込みニューラルネットワークが、2,356種類の形から選びます。
3. 「C」と「c」、「つ」と「っ」、「、」「。」「.」などは、枠の中での大きさと位置で並べ替えます。「お」の点が横に寝ると「ま」や「あ」に見えるので、右上に離れた短い線があるかどうかも見ます。
4. 「まとめて読む」では、字ごとの候補の点数に文字のつながりの点数を足し、行全体で合計が最も高い読みを選びます（ビームサーチ）。
5. 「続けて書く」では、線と線のすき間から、文字の区切り方の候補をすべて挙げます。それぞれが1文字らしい形かどうかを、とても小さなネットワーク（重み約1,800個、3.5KB）で確かめて絞り、残った候補だけを2で読みます。最後に、形、大きさ、区切り、文字のつながりの点数を合わせて、いちばん良い区切り方と読みを選びます。

漢字の学習には、人が書いた字を使っていません。書き順データの線を、手書き風フォントの字形に重なるように曲げ、さらに毎回ランダムに崩して「いろいろな人の字」の代わりにしています。

## 作り直す
Python 3.12、PyTorch、CUDAが使えるGPUが必要です。`train/` で次の順に動かします。元のデータは含めていません。

| 置き場所 | 中身 |
|---|---|
| `raw/kanjivg-20260714-all.zip` | [KanjiVGのリリース](https://github.com/KanjiVG/kanjivg/releases) |
| `raw/kanjidic2.xml.gz` | [KANJIDIC2](http://www.edrdg.org/kanjidic/kanjidic2.xml.gz)（常用漢字の一覧） |
| `raw/fonts/*.ttf` | [Google Fonts](https://github.com/google/fonts)の手書き風フォント13種（下の一覧） |
| `raw/pen/pendigits-orig.tra`、`.tes` | [Pendigits](https://archive.ics.uci.edu/dataset/81/pen+based+recognition+of+handwritten+digits) |
| `raw/uji/ujipenchars2.zip` | [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) |
| `raw/omniglot/strokes_background.zip` | [Omniglot](https://github.com/brendenlake/omniglot/tree/master/python)（かな） |
| `raw/wiki/01.parquet`、`05`、`09`、`13` | [Wikipedia日本語版](https://huggingface.co/datasets/wikimedia/wikipedia/tree/main/20231101.ja)の `train-000NN-of-00015.parquet` |
| `raw/tatoeba/jpn.tsv.bz2` | [Tatoebaの日本語例文](https://downloads.tatoeba.org/exports/per_language/jpn/jpn_sentences.tsv.bz2) |
| `raw/tegaki/` | [Tegaki](https://github.com/tegaki/tegaki)（試験だけに使用） |

```
MK=data python prep.py && MK=data python prep_digits.py && MK=data python fonts.py 0 1
python prep_uji.py && python prep2.py && python fonts2.py 0 1 && python prep_omni.py final
OMNI=0 KANA=3 python train.py p 800 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.05
python train.py k 400 init=runs/p.pt lr=0.0025 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.04 ls=0.04
python train.py q 720 init=runs/k.pt bits=4 lr=0.002 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.03 ls=0.03
python prior.py runs/q.pt 0.5 runs/final.pt && python quant.py runs/final.pt 4 ../model.bin
for p in 01 05 09 13 tatoeba; do python text_ids.py $p; done
python nlm.py s 300 4 48 128 4 && python lm_export.py runs/lm_s.pt ../web/lm.bin
python lines.py
for i in 1 2 3 4; do python free_train.py part $i 2600 & done; wait
python free_train.py 14 && python free_export.py && python free_export.py lines 60
cd .. && python build.py model.bin index.html lib
```

`score.py` と `kana.py --test`（正解率）、`coarse.py`（点がまばらな線）、`order.py`（線の順番と向き）、`check.js`と`check_wasm.js`（ブラウザ側の計算）で確かめられます。まとめて読む成績は `lines.py` のあと `joint3.py s` で、数え上げの表との比較は `joint2.py` で測れます。続けて書く成績は、`node check_lib.mjs ../lib/mini-kanji-line.js 0 1` のあと `node check_lib.mjs sum 1` で測れます。文字のつながりのモデルは決まった秒数だけ学習し、Tatoebaの例文も日々増えるので、結果は少し変わります。

## ライセンス
- **プログラム：** MIT License（`LICENSE`）
- **モデルの重み（`model.bin`、`web/lm.bin`、`web/geo.bin` と、`index.html` と `lib/` に埋め込んだ同じもの）：** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja)。使うときは、次の出典も一緒に載せてください。

学習に使ったデータ（どれも変形して使用）：
- [KanjiVG](https://kanjivg.tagaini.net/) © Ulrich Apel、CC BY-SA 3.0
- [Pen-Based Recognition of Handwritten Digits](https://doi.org/10.24432/C5MG6K)、E. Alpaydin, F. Alimoglu、CC BY 4.0
- [UJI Pen Characters (Version 2)](https://doi.org/10.24432/C5FG8S)、F. Prat, M. Castro, D. Llorens, A. Marzal, J. Vilar、CC BY 4.0
- [Omniglot](https://github.com/brendenlake/omniglot) © 2015 Brenden Lake、MIT License（かな）
- [Wikipedia日本語版](https://ja.wikipedia.org/)の記事（2023年11月1日時点、[wikimedia/wikipedia](https://huggingface.co/datasets/wikimedia/wikipedia)より）、CC BY-SA 3.0／4.0（文字のつながり）
- [Tatoeba](https://tatoeba.org/)の日本語例文、CC BY 2.0 FR（文字のつながり）
- [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © Electronic Dictionary Research and Development Group、CC BY-SA 4.0（常用漢字の一覧）
- 手書き風フォント（SIL Open Font License 1.1。フォント自体は含みません）：Hachi Maru Pop、Iansui、Kiwi Maru、Klee One、LXGW WenKai TC、New Tegomin、Potta One、Yomogi、Yuji Boku、Yuji Mai、Yuji Syuku、Yusei Magic、Zen Kurenaido
