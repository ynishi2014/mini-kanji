# mini-kanji

日本語 | [English](README.en.md)

画面に書いた文字を読み取る、とても小さなモデルです。常用漢字、ひらがな、カタカナ、数字、英字、記号に対応し、**HTML1ファイル（411KB）だけで動きます。** 通信はしません。書いた字がどこかへ送られることもありません。

**試す：https://ynishi2014.github.io/mini-kanji/**

- モデルの重みは約33万5千個、4ビットに圧縮して197KB
- 計算はWebAssembly（SIMD）で、1文字あたり数ミリ秒。実機では、iPhone 14 Proで7〜8ミリ秒、iPhone 16 Proで5〜9ミリ秒ほどでした。JavaScriptだけの場合の約6〜8倍の速さです。PCのCPUを6分の1の速さに制限しても、約0.02〜0.04秒でした。対応していないブラウザではJavaScriptで動きます
- 第2版から、書いた字を前後の文字から読み直す「まとめて読む」に対応しました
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

## まとめて読む（第2版）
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
- 1文字ずつ枠に書く使い方での成績です。枠を使わずに1行を続けて書いた字は、まだ読めません。
- 文字のつながりの影響には上限を付けています。上限がないと、でたらめな漢字の並びを直しすぎて、88.2%まで下がります。
- ブラウザでの計算は、1文字あたり約10ミリ秒でした（読み直しを含む）。PCのCPUを6分の1の速さに制限すると、約45〜70ミリ秒です。

## サイトに組み込む
`index.html` の `<script>` に、必要なものが全部入っています。外部の部品もサーバーも使いません。文字を読むのは `read(strokes)` です。1画を `[x, y]` の点の配列にして、画の配列を渡すと、`[文字, 確信度]` の一覧が確信度の高い順に返ります。大きさと位置による並べ替え（「つ」と「っ」など）は `names()` が行います。まとめて読むには `lineReader(bytes)` を使います。字ごとの候補と点数を `{c: [[文字, 点数], ...], fixed: null}` の形で並べて `best(並び)` に渡すと、行全体で最も自然な読みが返ります。組み込むときは、下の「ライセンス」の出典表示も一緒に載せてください。

## しくみ
1. ペンの線を、引いた向きごとの8枚の小さな絵（48×48）にします。書く順番は使いません。
2. 小さな畳み込みニューラルネットワークが、2,356種類の形から選びます。
3. 「C」と「c」、「つ」と「っ」、「、」「。」「.」などは、枠の中での大きさと位置で並べ替えます。
4. 「まとめて読む」では、字ごとの候補の点数に文字のつながりの点数を足し、行全体で合計が最も高い読みを選びます（ビームサーチ）。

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
cd .. && python build.py model.bin index.html
```

`score.py` と `kana.py --test`（正解率）、`coarse.py`（点がまばらな線）、`order.py`（線の順番と向き）、`check.js`と`check_wasm.js`（ブラウザ側の計算）で確かめられます。まとめて読む成績は `lines.py` のあと `joint3.py s` で、数え上げの表との比較は `joint2.py` で測れます。文字のつながりのモデルは決まった秒数だけ学習し、Tatoebaの例文も日々増えるので、結果は少し変わります。

## ライセンス
- **プログラム：** MIT License（`LICENSE`）
- **モデルの重み（`model.bin`、`web/lm.bin` と、`index.html` に埋め込んだ同じもの）：** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja)。使うときは、次の出典も一緒に載せてください。

学習に使ったデータ（どれも変形して使用）：
- [KanjiVG](https://kanjivg.tagaini.net/) © Ulrich Apel、CC BY-SA 3.0
- [Pen-Based Recognition of Handwritten Digits](https://doi.org/10.24432/C5MG6K)、E. Alpaydin, F. Alimoglu、CC BY 4.0
- [UJI Pen Characters (Version 2)](https://doi.org/10.24432/C5FG8S)、F. Prat, M. Castro, D. Llorens, A. Marzal, J. Vilar、CC BY 4.0
- [Omniglot](https://github.com/brendenlake/omniglot) © 2015 Brenden Lake、MIT License（かな）
- [Wikipedia日本語版](https://ja.wikipedia.org/)の記事（2023年11月1日時点、[wikimedia/wikipedia](https://huggingface.co/datasets/wikimedia/wikipedia)より）、CC BY-SA 3.0／4.0（文字のつながり）
- [Tatoeba](https://tatoeba.org/)の日本語例文、CC BY 2.0 FR（文字のつながり）
- [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © Electronic Dictionary Research and Development Group、CC BY-SA 4.0（常用漢字の一覧）
- 手書き風フォント（SIL Open Font License 1.1。フォント自体は含みません）：Hachi Maru Pop、Iansui、Kiwi Maru、Klee One、LXGW WenKai TC、New Tegomin、Potta One、Yomogi、Yuji Boku、Yuji Mai、Yuji Syuku、Yusei Magic、Zen Kurenaido
