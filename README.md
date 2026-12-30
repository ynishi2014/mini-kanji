# mini-kanji

日本語 | [English](README.en.md)

画面に書いた文字を読み取る、とても小さなモデルです。漢字6,377字（常用漢字、JIS第1・第2水準、人名用漢字）、ひらがな、カタカナ、数字、英字、記号に対応し、**HTML1ファイル（900KB）だけで動きます。** 通信はしません。書いた字がどこかへ送られることもありません。

**試す：https://ynishi2014.github.io/mini-kanji/**

- 第5版の文字モデルは重み約71万個、主に4ビットで415KB。WebAssembly（SIMD）に対応していないブラウザではJavaScriptで計算します。
- **「1文字ずつ」** は枠に1字ずつ書く方式です。**「続けて書く」** は横書きの区切りと文字を一緒に認識します。
- それぞれ1ファイルのライブラリとして利用できます。[組み込み方](#サイトに組み込む)
- Claude と Codex を使って作った個人の実験です。

## 第4版との違い

- **読める漢字を2,136字から6,377字に増やしました。** 「伊」「彦」「翔」のような人名や地名の漢字も読めます。そのため、文字モデルは215KBから415KBになりました。
- **線を引いた向きを使うのをやめました。** 字の形は、線のある場所だけで判定します。同じ大きさ・同じ学習量のモデルを2回ずつ作って比べても、向きを使う場合との差は見られませんでした。
- 成績は、第4版の試験（増えた漢字は出てきません）でほぼ同じです。候補が約3倍になりましたが、漢字の読みは落ちていません。
- 数字は、下の「まとめて読む」の表では99.31%から98.56%に下がっています。この表の数字は160個の字の繰り返しなので、別の字で作った数字だけの行（約4万2千字）でも比べたところ、間違いは第4版の518字に対して第5版は397字でした。「5」と「S」のように形が似た字は、今も間違えることがあります。

| 試験 | 文字数 | 第4版 | 第5版 |
| --- | --- | --- | --- |
| 単字の形が1位 | 9,115 | 95.35% | 95.00% |
| 単字の形が8候補以内 | 9,115 | — | 99.37% |
| 枠ありでまとめて読む | 71,562 | 98.32% | 98.22% |
| 枠なし | 14,380 | 98.03% | 98.19% |
| 増やした漢字（単字） | 4,260 | 対応なし | 99.27% |

単字の「形」は、見分けにくい一部の字を同じクラスとして採点します。例えば「c」と「C」は同じ形です。候補の手修正は含みません。増やした漢字の試験は、1人が1字ずつ丁寧に書いた字です。

**行の試験は、1字ずつ書いた筆跡を機械で並べたものです。** 人が実際に続けて書いた文での精度は未確認です。文の調整用と評価用では文とかな・英数字の筆跡を分けましたが、漢字の筆跡を一部共用しています。単字の試験と行の試験にも重複があります。第5版は、学習し直した3つの候補から試験の成績も見て選んだので、全く新しい利用者の成績を保証する値ではありません。

## 単字の形

| 資料 | 字数 | 第4版 | 第5版 | 第5版・字種指定 |
| --- | --- | --- | --- | --- |
| ひらがな | 230 | 99.13% | 99.13% | 99.57% |
| カタカナ | 225 | 93.33% | 96.00% | 96.89% |
| UJI 英字 | 1560 | 81.86% | 80.19% | 89.94% |
| UJI 数字 | 300 | 95.00% | 93.67% | 99.00% |
| UJI 記号 | 420 | 95.24% | 94.76% | 98.33% |
| tomoe | 2382 | 99.50% | 99.41% | — |
| native | 250 | 99.20% | 99.60% | — |
| learner | 250 | 100.00% | 100.00% | — |
| Pendigits | 3498 | 97.86% | 97.71% | 99.49% |

記号などの区分は正解の文字で分け、各字の採点では同じ形の候補をまとめます。

- **この表の漢字を書いたのは3人だけで、丁寧な字が中心です。** 普段の走り書きでは下がると考えてください。
- **カタカナは「ソ」と「ン」、「ツ」と「シ」のような似た字が苦手です。** 濁音などのかなと、記号の一部（矢印やかぎかっこなど）は、人の字ではほとんど試せていません。
- 「0」と「O」、「1」と「l」のように形が同じ字は、1文字だけでは区別できません。上のボタンで種類を選ぶか、候補から選んでください。

紙に書いた字の写真は読めません。ライブラリが受け取るのは、ペンの動き（画ごとの点の並び）だけです。

## 2つの書き方
| | 1文字ずつ | 続けて書く |
|---|---|---|
| 書き方 | 枠に1字書いて「次の字へ」 | 横長の紙に、左から右へ続けて書く |
| 向いている使い方 | 1字ごとに候補から確かめて入力する | 単語や短い文を、手早く入力する |
| 返すもの | 候補の一覧 | 文と、1文字ごとの区切り |
| ライブラリ | `lib/mini-kanji-char.js`（536KB） | `lib/mini-kanji-line.js`（867KB） |

## まとめて読む（「1文字ずつ」で使う）

「まとめて読む」にチェックを入れると、「次の字へ」を押すたびに、書き終わった字も含めて行全体を読み直します。「ロ」と「口」、「0」と「O」のように、形だけでは決められない字も、前後の文字から選びます。候補をタップした字は、そのまま固定されます。

枠ごとの文字の一致率と、行のすべての字が正しい割合です。

| 種類 | 行数 | 第4版・文字 | 第5版・文字 | 第5版・全文一致 |
| --- | --- | --- | --- | --- |
| Wikipedia | 1500 | 98.38% | 98.71% | 92.93% |
| 日常の文 | 1500 | 99.57% | 99.61% | 97.00% |
| 人名など | 1500 | 99.65% | 99.70% | 98.80% |
| カタカナ語 | 1500 | 98.02% | 98.61% | 91.40% |
| 英単語 | 1500 | 95.95% | 95.45% | 76.33% |
| 数字 | 1500 | 99.31% | 98.56% | 93.27% |
| 型番 | 1500 | 96.75% | 96.18% | 81.67% |
| ランダムな漢字 | 1500 | 99.53% | 99.42% | 97.67% |
| 全体 | 12000 | 98.32% | 98.22% | 91.13% |

## 続けて書く

左から右へ、枠を気にせずに書きます。1画書くたびに、文字の区切りから行全体を読み直します。計算は裏側（Web Worker）で動くので、書く手は止まりません。違う字は、押すと別の読みに直せます。濁点や点は、あとから書き足してもかまいません。

文字の一致率は、挿入・削除・置換の最小回数を正解の文字数で割り、1から引きます。

| 種類 | 行数 | 第4版・文字 | 第5版・文字 | 第5版・全文一致 |
| --- | --- | --- | --- | --- |
| 句読点つきの文 | 240 | 99.50% | 99.56% | 95.00% |
| Wikipedia | 240 | 97.19% | 97.66% | 90.83% |
| 日常の文 | 240 | 99.24% | 99.19% | 94.58% |
| 人名など | 240 | 99.27% | 99.48% | 98.33% |
| カタカナ語 | 240 | 95.73% | 96.77% | 85.83% |
| 英単語 | 240 | 95.71% | 95.44% | 80.83% |
| 数字 | 240 | 99.45% | 99.24% | 96.67% |
| 型番 | 240 | 96.54% | 96.68% | 82.92% |
| ランダムな漢字 | 240 | 98.85% | 98.96% | 96.67% |
| 全体 | 2160 | 98.03% | 98.19% | 91.30% |

- 字と字がつながった線、縦書き、2行以上を同時に書くことには対応していません。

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

ペンの線を48×48の画像にし、6,599種類の形から候補を選びます。どちら向きに引いたか、どの順に書いたかは、この判定には使いません。文字の大きさや位置、線の曲がり方から候補の順を決めます。行では、文字のつながりと形の得点を合わせ、枠がなければ字の切れ目も探索します。「続けて書く」では、字を区切るために書いた順番も使います。句読点や後から書き足した点は、その周りの字や画の配置も見ます。

漢字の学習には、人が書いた字を使っていません。書き順データの線を、手書き風フォントの字形に重なるように曲げ、さらに毎回ランダムに崩して「いろいろな人の字」の代わりにしています。

## 配布ファイルを作り直す

付属の重みとWebAssemblyを使って、リポジトリのルートで実行します。ビルドはPython 3の標準ライブラリだけを使います。動作確認にはNode.jsを使います。

~~~sh
python3 build.py model.bin index.html lib
node test.mjs
~~~

`web/kernel.c`から作り直す場合は先に`bash build_wasm.sh`を実行します（Zig 0.17.1 で確認）。

第5版の文字モデルは、第4版と同じ作り（各段の幅16・32・64・128、深さ1・2・3・2、畳み込みサイズ5・5・5・3、埋め込み80）で、出力だけを6,599種類に増やしたものです。4ビット量子化を考慮した学習のあとに、正規化の平均を測り直しています。文字のつながりのモデルも、増えた漢字を含めて学習し直しました。

## 文字モデルの学習

**以下は第4版（漢字2,136字）のモデルを作る手順です。** 第5版の学習用プログラムは、まだ収録していません。この手順で作ったモデルは、第4版（コミット`1b7fc4b`）の`web/`と組み合わせてください。

`train/` で実行します。Python 3.12、NumPy、Pillow、PyTorchと、CUDAでbfloat16を使えるGPUが必要です。学習データは同梱していません。元のデータを次の場所に用意してください。

| 置き場所 | 中身 |
|---|---|
| `raw/kanjivg-20260714-all.zip` | [KanjiVGのリリース](https://github.com/KanjiVG/kanjivg/releases) |
| `raw/kanjidic2.xml.gz` | [KANJIDIC2](http://www.edrdg.org/kanjidic/kanjidic2.xml.gz)（常用漢字の一覧） |
| `raw/fonts/*.ttf` | [Google Fonts](https://github.com/google/fonts)の手書き風フォント13種（下の一覧） |
| `raw/pen/pendigits-orig.tra`、`.tes` | [Pendigits](https://archive.ics.uci.edu/dataset/81/pen+based+recognition+of+handwritten+digits) |
| `raw/uji/ujipenchars2.zip` | [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) |
| `raw/omniglot/strokes_background.zip` | [Omniglot](https://github.com/brendenlake/omniglot/tree/master/python)（かな・英小文字） |
| `raw/tegaki/` | [Tegaki](https://github.com/tegaki/tegaki)（試験だけに使用） |

~~~sh
MK=data python prep.py && MK=data python prep_digits.py && MK=data python fonts.py 0 1
python prep_uji.py && python prep2.py && python fonts2.py 0 1 && python prep_omni.py final
python fonts3.py 0 1
python prep_latin.py
python v4/run.py --out runs/character-v4.bin
~~~

`python v4/run.py --smoke --out smoke.bin` を実行すると、各段階を100回ずつに短縮して動作を確認できます。学習に使うのはUJIの45人分とOmniglotの15人分、Pendigitsの学習側の筆跡などです。`v4/config.json` には第4版で求めた補正量も含めました。量子化した重みのうち入力と深さ方向の畳み込みは8ビットです。再学習の数値は実行環境によって変わります。

この手順では文字の形を読むモデルを作り直します。行の読みや区切り、似た文字の再判定には配布済みの係数を使います。従来の学習スクリプトは[第3版の手順](https://github.com/ynishi2014/mini-kanji/blob/9314b507faf28c7911ba36431bd437ea0f7a521b/README.md#作り直す)を参照してください。

## ライセンス
- **プログラム：** MIT License（`LICENSE`）
- **モデルの重み（`model.bin`、`web/lm.bin`、`web/geo.bin`、`train/v4/config.json` の文字補正値、JavaScript内の学習済み係数と、`index.html` と `lib/` に埋め込んだ同じもの）：** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja)。使うときは、次の出典も一緒に載せてください。

学習に使ったデータ（どれも変形して使用）：
- [KanjiVG](https://kanjivg.tagaini.net/) © Ulrich Apel、CC BY-SA 3.0
- [Pen-Based Recognition of Handwritten Digits](https://doi.org/10.24432/C5MG6K)、E. Alpaydin, F. Alimoglu、CC BY 4.0
- [UJI Pen Characters (Version 2)](https://doi.org/10.24432/C5FG8S)、F. Prat, M. Castro, D. Llorens, A. Marzal, J. Vilar、CC BY 4.0
- [Omniglot](https://github.com/brendenlake/omniglot) © 2015 Brenden Lake、MIT License（かな・英小文字）
- [Wikipedia日本語版](https://ja.wikipedia.org/)の記事（2023年11月1日時点、[wikimedia/wikipedia](https://huggingface.co/datasets/wikimedia/wikipedia)より）、CC BY-SA 3.0／4.0（文字のつながり）
- [Tatoeba](https://tatoeba.org/)の日本語例文、CC BY 2.0 FR（文字のつながり）
- [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) © Electronic Dictionary Research and Development Group、CC BY-SA 4.0（漢字の一覧）
- 手書き風フォント（SIL Open Font License 1.1。フォント自体は含みません）：Hachi Maru Pop、Iansui、Kiwi Maru、Klee One、LXGW WenKai TC、New Tegomin、Potta One、Yomogi、Yuji Boku、Yuji Mai、Yuji Syuku、Yusei Magic、Zen Kurenaido
