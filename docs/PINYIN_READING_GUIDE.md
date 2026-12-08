# カナ読み補助

2026-12-08。音節の綴りだけでは読み始められないというユーザー指定に対応する。新しい音声は生成せず、既存の母語録音や単語音声も加工しない。

## 表記の考え方

本機能は、カタカナ・調音バッジ・録音を一緒に使う学習補助である。カナだけをネイティブ発音の完全な転写として扱わない。漢字の日本語音読みや英語読みへの変換でもない。

東京外国語大学の発音教材とUniversity of Washingtonの普通話音節・韻母表を照合し、独自の短い日本語表記を作成した。教材本文・図・音声を転載する方式ではない。IPAは広い発音のモデルであり、収録音声を実測した精密転写ではない。engなどの母音の細かな実現やrの摩擦の強さには変異があり、文字列を固定的な唯一の音としない。

- カナ本体とバッジは一体で表示する。カナだけを取り出すと、ba/pa、ju/zhuなど重要な対比が失われる。
- 声調は既存の声調表示で示す。第1声を長音、第4声を促音などと機械的に表さない。
- カナの文字数を日本語の拍数として読まない。各ピンインをひとつの音節としてつなぐ。
- 答えを思い出す問題の出題前には読み補助を出さず、学習画面・ヒント操作・回答後に限る。学習画面の切替と保存はUI側で管理する。
- 人の実聴・母語話者による全表校閲を済ませたとはしない。

## 重要な対比

| ピンイン | カナの入口 | 必須の区別 |
|---|---|---|
| ba / pa | パ / パ | 息少 / 息強 |
| da / ta | タ / タ | 息少 / 息強 |
| ga / ka | カ / カ | 息少 / 息強 |
| zhi / ji | チ / チィ | 舌先↑ / 舌先↓ |
| shi / xi | シ / シィ | 舌先↑ / 舌先↓ |
| zi / zu | ツ / ツゥ | 唇横・舌の音 / 唇丸 |
| wu / yu | ウ / イュ | 唇丸 / イの舌＋唇丸 |
| lu / lü | ル / リュ | 唇丸 / イの舌＋唇丸 |
| an / ang | アン〔前〕 / アン〔奥〕 | 鼻前 / ア奥＋鼻奥 |
| in / ing | イン〔前〕 / イン〔奥〕 | 鼻前 / 鼻奥 |
| ian / iang | イェン〔前〕 / イァン〔奥〕 | 前のe寄り母音 / 奥のa寄り母音 |
| e / eng | ウ / ウン〔奥〕 | 口開・唇平（普通のウやオへの固定ではない） |
| en / eng / ong | エン〔前〕 / ウン〔奥〕 / オン〔奥〕 | 母音の構えと前後の鼻尾を分ける |

b/d/g/j/zh/zは、日本語の有声バ・ダ・ガ・ジ・ザへ固定しない。無気・有気を息のバッジで分ける。fは下唇と歯、hは舌の奥と口の奥の隙間に息を通す構えを示す。

zh/ch/sh/rでは舌先を上げる。j/q/xでは舌先を下の歯側へ置き、舌の前面で構える。zhi/chi/shi/riとzi/ci/siのiには、日本語のイを追加しない。rは単純な日本語ラ行への置換を避け、`ㇽ`と「舌先↑・はじかない」のバッジを組み合わせる。これはルの発音や長さを表す一般的な表音記号ではなく、本機能の補助記号である。

üの`イュ`は「イ→ユ」の二つの母音ではなく、イの舌の位置と丸い唇を合わせる一つの母音の手がかり。j/q/x/yの後の省点uも、このü系列へ戻して扱う。ju/qu/xu/yuを普通のu系列へ混ぜない。

n/ngは、カナ末尾の「ン」に前・奥の印を付け、鼻のバッジも保持する。ngへグを足さず、anとangを長さだけで区別しない。

## 綴りから音への処理

ゼロ声母のyi/ya/ye/you/yan/yin/yang/ying/yong/yu/yue/yuan/yunとwu/wa/wo/wai/wei/wan/wen/wang/wengを、対応する音のモデルへ展開する。iu/ui/unは文脈に応じてiou/uei/uenへ戻す。j/q/xの後のunはünでありuenではない。ian/üanのaを、そのまま普通のアとして読む変換にはしない。

普通話の410音節は`PINYIN_READING_GUIDES`へ生成する。独立したi/u/üや、韻母だけのian等は`PINYIN_COMPONENT_GUIDES`という別表で提供し、410項目を水増ししない。無効な綴りを日本語ローマ字読みへフォールバックする処理はない。

## 儿化・独立er・軽声

既存語彙と規則音声で使うnar/huir/wanrは個別に処理する。

- nar → ナ↷
- huir → フゥ↷
- wanr → ワ↷

↷は最後に舌先を上げる印。ルやアルを別の音節として足さない。huirのiやwanrのnをそのまま残さず、鼻前・鼻奥のバッジも引き継がない。音節数は一つのまま。未校正の任意の「base+r」へ一般化しない。

独立したerは儿化とは別項目。普段はウ↷を口せまの手がかりとし、èrにはTUFSの説明に沿ったア↷を用意する。この資料上の母音差は許容するが、一般の声調をカナ長短へ変換はしない。

軽声は「軽く」のバッジで示す。一定の低音や無声ではなく、高さは前の声調の影響を受ける。単語内の母音弱化のすべてをカナで精密に再現するとはしない。

## API

`src/pinyin-reading-guide.js`

- `PINYIN_READING_GUIDES`：全410音節のmap。
- `PINYIN_COMPONENT_GUIDES`：韻母・単独音のモデルの別表。
- `PINYIN_READING_GUIDE_META`：短い凡例、一次資料URL、検証範囲。
- `getPinyinReadingGuide(input, options={})`：単音節の補助。`nǚ`、`nv3`、`nu:3`や`{base:'nü',tone:3}`、`{spelling:'nü',tone:3}`等を受け取る。optionsのtone/erhua/courseBaseも使用可能。
- `getPinyinWordReadingGuide(inputArray|string)`：連携語のdictionarySegments/surfaceSegments配列を主入力にする。

単音節APIの無標記はtone:nullで、音モデルを示す。単語の文字列APIは、辞書・教材由来の標準拼音表記として読み、無標記音節は軽声5とする。ユーザーの不完全な回答を採点するAPIではない。採点には既存のpinyin-core/pinyin-wordsを用いる。

単語文字列は空白・アポストロフィ・音節末の声調数字を境界として扱う。連結表記では一意な音節分割だけを受け入れ、a/e/oで始まる途中音節には隔音符号を要求する。曖昧な文字列は推測せず、区切った文字列かsegments配列を使う。儿化を独立したer音節へ勝手に変換しない。

返り値はbase/kana/display/ipa/badges/sourceIds/reviewを含む。バッジはid/label/kind/descriptionを持つ。wordの返り値にはsyllablesと集約したbadgesを両方含む。無効な単音節はnull、無効な単語はvalid:falseを返す。

## 検証

全410音節が変換できること、重要対比のkana＋badge signatureが区別されること、marked/numbered/ü/v/u:表記が一致すること、軽声・儿化・単語境界を検査する。既存の単語リンク全件のdictionarySegments/surfaceSegments/recordedSegmentsへの適用も確認する。音源の実聴評価とは別の検査である。

## 一次資料

- 東京外国語大学（有気・無気）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-04-01.php
- 東京外国語大学（そり舌）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-06-01.php
- 東京外国語大学（n/ng）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-07-01.php
- 東京外国語大学（e/eng）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-08-01.php
- 東京外国語大学（ü/iong）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-10-01.php
- 東京外国語大学（3種のi）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-11-01.php
- 東京外国語大学（ian/üan）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-12-01.php
- 東京外国語大学（儿化）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-13-01.php
- 東京外国語大学（独立er）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/02-08-01.php
- 東京外国語大学（あいまい母音の儿化）：https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/02-09-01.php
- University of Washington（韻母）：https://courses.washington.edu/chin342/ipa/finals.html
- University of Washington（音節表）：https://courses.washington.edu/chin342/ipa/syllables.html
