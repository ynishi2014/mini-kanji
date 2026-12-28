# mini-kanji

画面に書いた文字を1つ読み取る、とても小さなモデルです。常用漢字、ひらがな、カタカナ、数字、英字、記号に対応し、**HTML1ファイル（285KB）だけで動きます。** 通信はしません。書いた字がどこかへ送られることもありません。

*A tiny on-device recogniser for single handwritten characters: 2,136 joyo kanji, kana, digits, Latin letters and symbols, in one 285 KB HTML file. English summary at the end.*

**試す：https://ynishi2014.github.io/mini-kanji/**

- モデルの重みは約33万5千個、4ビットに圧縮して197KB
- 計算はWebAssembly（SIMD）で、1文字あたり約2ミリ秒（開発に使ったPCでの平均）。対応していないブラウザではJavaScriptで動きます
- 個人の実験として、ほとんどをAI（Claude）に作ってもらいました

## 成績
1番目の候補が正解だった割合です。どれも、人が画面やタブレットにペンで書いた字で、学習には使っていません。

| 試験 | 書いた人 | 「すべて」から選ぶ | 種類を絞る |
|---|---|---|---|
| 漢字中心 2,382字（`tomoe`） | 1人 | 99.4% | |
| 日本語話者の漢字 250字（`native`） | 1人 | 99.2% | |
| 学習者の漢字 250字（`learner`） | 1人 | 100% | |
| 数字 3,498字（`digits`） | 14人 | 97.3% | 99.3% |
| 数字 300字（`uji`） | 15人 | 96.0% | 98.7% |
| **英字 1,560字（`uji`）** | 15人 | **73.5%** | **86.9%** |
| 記号 360字（`uji`） | 15人 | 96.7% | 98.9% |

英字は、「c」と「C」のように大きさだけが違う組を同じ形と数えた値です。「すべて」では「o」を「0」、「l」を「1」と読むことが多いので、**英字は「英字」に切り替えて使ってください。** 8個並ぶ候補には、ほとんどの場合正しい字が入ります（「英字」での5番目までの正解率は97.5%）。

読むときの注意：
- **漢字とかなを書いたのは3人だけで、丁寧な字が中心です。** 普段の走り書きでは下がると考えてください。
- **カタカナと、記号の一部（矢印やかぎかっこなど）は、人の字ではほとんど試せていません。**
- `uji` 以外の試験は、学習方法を決めるときに点を見ているため、少し甘めの可能性があります。`uji` の15人は、モデルを選び終えるまで見ていません。ただし、数字だけは一つ前の版を試すときに使いました。また、「すべて」で英字より数字を優先する調整は、この試験で数字が弱いと分かってから加えました（強さは別の人の字で決めました）。
- 「0」と「O」、「1」と「l」のように形が同じ字は、1文字だけでは区別できません。上のボタンで種類を選ぶか、候補から選んでください。

紙に書いた字の写真は読めません。線を引いた向きを使うためです。

## しくみ
1. ペンの線を、引いた向きごとの8枚の小さな絵（48×48）にします。書く順番は使いません。
2. 小さな畳み込みニューラルネットワークが、2,356種類の形から選びます。
3. 「C」と「c」、「つ」と「っ」、「、」「。」「.」などは、枠の中での大きさと位置で並べ替えます。

漢字とかなの学習には、人が書いた字を使っていません。書き順データの線を、手書き風フォントの字形に重なるように曲げ、さらに毎回ランダムに崩して「いろいろな人の字」の代わりにしています。

## 作り直す
Python 3.12、PyTorch、CUDAが使えるGPUが必要です。`train/` で次の順に動かします。元のデータは含めていません。

| 置き場所 | 中身 |
|---|---|
| `raw/kanjivg-20260714-all.zip` | [KanjiVGのリリース](https://github.com/KanjiVG/kanjivg/releases) |
| `raw/kanjidic2.xml.gz` | [KANJIDIC2](http://www.edrdg.org/kanjidic/kanjidic2.xml.gz)（常用漢字の一覧） |
| `raw/fonts/*.ttf` | [Google Fonts](https://github.com/google/fonts)の手書き風フォント13種（下の一覧） |
| `raw/pen/pendigits-orig.tra`、`.tes` | [Pendigits](https://archive.ics.uci.edu/dataset/81/pen+based+recognition+of+handwritten+digits) |
| `raw/uji/ujipenchars2.zip` | [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) |
| `raw/tegaki/` | [Tegaki](https://github.com/tegaki/tegaki)（試験だけに使用） |

```
MK=data python prep.py && MK=data python prep_digits.py && MK=data python fonts.py 0 1
python prep_uji.py && python prep2.py && python fonts2.py 0 1
python train.py p 800 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.05
python train.py q 720 init=runs/p.pt bits=4 lr=0.002 'net={"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}' drop=0.03 ls=0.03
python prior.py runs/q.pt 0.5 runs/final.pt && python quant.py runs/final.pt 4 ../model.bin
cd .. && python build.py model.bin index.html
```

`score.py`（正解率）、`coarse.py`（点がまばらな線）、`order.py`（線の順番と向き）、`check.js`と`check_wasm.js`（ブラウザ側の計算）で確かめられます。

## ライセンス
- **プログラム：** MIT License（`LICENSE`）
- **モデルの重み（`model.bin` と、`index.html` に埋め込んだ同じもの）：** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja)。使うときは、次の出典も一緒に載せてください。

学習に使ったデータ（どれも変形して使用）：
- [KanjiVG](https://kanjivg.tagaini.net/) © Ulrich Apel、CC BY-SA 3.0
- [Pen-Based Recognition of Handwritten Digits](https://doi.org/10.24432/C5MG6K)、E. Alpaydin, F. Alimoglu、CC BY 4.0
- [UJI Pen Characters (Version 2)](https://doi.org/10.24432/C5FG8S)、F. Prat, M. Castro, D. Llorens, A. Marzal, J. Vilar、CC BY 4.0
- [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © Electronic Dictionary Research and Development Group、CC BY-SA 4.0（常用漢字の一覧）
- 手書き風フォント（SIL Open Font License 1.1。フォント自体は含みません）：Hachi Maru Pop、Iansui、Kiwi Maru、Klee One、LXGW WenKai TC、New Tegomin、Potta One、Yomogi、Yuji Boku、Yuji Mai、Yuji Syuku、Yusei Magic、Zen Kurenaido

## English
One HTML file recognises a single handwritten character from pen strokes (not from photos). It was trained without any real handwritten kanji or kana: KanjiVG strokes are bent onto 13 handwriting fonts and distorted at random; digits, letters and some symbols also come from real pen data. The network sees eight 48×48 maps, one per stroke direction, and ignores stroke order. Kanji and kana were tested on only three, mostly neat, writers, so expect lower accuracy on casual writing. Code: MIT. Model weights: CC BY-SA 4.0, with the attributions listed above.
