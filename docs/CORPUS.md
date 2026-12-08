# 中国語コーパスの取り込み

## 原本と解析

ユーザーが投入した『新ゼロからスタート中国語単語BASIC 1000』のMP3 94本（131.7分）を使用。原本は`音声投入/音声/`に保存し、Git・配信ビルド・iOS配布物に含めない。生の文字起こしは`音声解析/`に保存し、同様に公開しない。

文字起こしはこのMacのMLX Whisperで実行する。外部へ録音をアップロードしない。モデルは`mlx-community/whisper-turbo`をローカル使用。

```sh
.venv/bin/python scripts/transcribe_corpus.py --language auto
.venv/bin/python scripts/transcribe_corpus.py --language zh --end 81
.venv/bin/python scripts/transcribe_windows.py 033:0:31 --window 10
.venv/bin/python scripts/import_vocabulary.py
```

全94本をauto言語認識で解析し、語彙を含む001〜081を中国語指定でも解析。002・013・022の語順解説、082〜094の発音解説は、例文や練習音節を新しい見出し語として誤登録しない。

通常の見出しは「中国語→日本語訳→中国語例文」、名詞の一覧は「中国語→日本語訳」。長い無音や単語の羅列でASRが同語を反復する場合があり、短い重複窓・言語指定・日中双方の文字起こし・意味照合で校正する。

## 正本と出力

- `data/curated-pilot.json`：冒頭28語の校正データ。
- `data/curation-*.txt`：動詞・形容詞・機能語の校正リスト。
- `data/review-nouns-*.json`：名詞部分の独立校正。
- `data/reviewed-vocabulary.json`：出典・品詞・語義別の校正原本（1012エントリー）。
- `data/vocabulary.json`：同じ漢字表記を1語にまとめた1000語。異なる読み・語義はsenses配列に保持（1007 senses、1002発音単位）。
- `data/review-queue.json`：未確定の候補と理由。ゲームの正解には使わない。
- `src/data/vocabulary.js`：ゲーム用の`VOCABULARY`。更新は一時ファイルからのrenameで原子的に行う。
- `data/corpus-report.json`：校正済みエントリー数、固有漢字表記数、確認待ち数。
- `data/pronunciation-qa.json`：多音字のOS/Web音声実聴チェックリスト。検証前は両方のReviewedフラグをfalseとする。

data/配下の原本・監査・中間データはローカル保管とし、公開リポジトリには含めない。公開する正本はsrc/data/vocabulary.jsで、音声再生成スクリプトは監査JSONがないcheckoutでもこのruntimeデータを読み込める。

意味・品詞・読みという事実的データを整理し、購入教材の例文や音声そのものはruntimeへ転載しない。同じ漢字が異なる品詞・意味・音で登場する場合はsensesへまとめる。元の別IDと出典はsourceIds/sourcesに残す。これにより1000表記×2方向の基本2000問を生成する。ひらがな正解は明示した全senseの訳を許容できる。

## 最終校正の状況

全94トラックのauto解析、語彙部分81トラックの中国語指定解析、疑問箇所の短窓再解析を実施。310語と296語の名詞レビューを別エージェントが行い、その後の短窓照合で鸽子/杨树等を回収した。

現在は通常の中国語として意味と読みが整合する1000表記を出題に採用。音声だけでは原書の漢字の字面を確実に復元できないため、预订（予約）、松、肩などは正しい標準形を採用し、source.originalSpellingVerified=falseとnormalizationNoteに未照合の範囲を残す。原書の綴りと完全一致することを保証するデータではない。単語数へ合わせるための創作語追加はしていない。

白酒/白ワインの対応は通常の普通話の意味と不整合があるため、1候補をreview-queueに残し出題から除外。1000語到達と、全ての候補が解決済みであることは区別する。

## 音声と読み

ゲームの読み上げは事前生成した中国語のみの機械音声へ置換。1000表記の1002発音単位を、Kokoro-82M-v1.1-zhの標準中国語voice zf_001と明示的なピンイン音素入力で生成した。OSが単字の多音字を誤選択する問題を避けるため、还huán/hái、干gàn/gānなどはそれぞれ別ファイルを使用する。

単字の多音字には引き続き`speechRisk`と`expectedPinyin`を付ける。特に還/还（返すhuán／まだhái）、干（するgàn／乾いているgān）、教jiāo、得děi、长cháng、重zhòng等は実聴確認の対象。

### 事前合成音声

- `assets/speech/`：現在参照する全1002音源は、語尾の終端整形を施したPCM24 WAV。合計64,116,870 bytes、24kHz/mono。旧MP3/WAV URLは更新中の既存クライアント用に保持。
- `src/data/speech-manifest.js`：`漢字|pinyin`キーでsrc/duration/phonemes/model/voiceを返す。全1007 sensesからの参照欠損ゼロ。
- `assets/speech/provenance.json`：モデル・voiceのSHA256、バージョン、出力形式、検証範囲。
- `assets/speech/LICENSE-KOKORO.txt` と `NOTICE.txt`：Apache-2.0のライセンスと出典。
- `scripts/synthesize_chinese.py`：購入音声を一切読まず、語彙と明示ピンインのみから合成する。

公式モデルカードはモデルをApache-2.0とし、中国語speakerデータはLongMaoDataからpermissively grantedされたと記載している。既存教材の声を抽出・加工・クローンする方式ではない。

Kokoro0.9.4はPython3.10〜3.12が必要なため、既存のWhisper環境と分けて`音声解析/tts-env`にPython3.12環境を用意した。モデル初回取得後、CPUで全件生成は約205秒。

```sh
python3.12 -m venv 音声解析/tts-env
音声解析/tts-env/bin/python -m pip install kokoro==0.9.4 'misaki[zh]==0.9.4' soundfile==0.14.0
HF_HUB_DISABLE_XET=1 音声解析/tts-env/bin/python scripts/synthesize_chinese.py --device cpu
```

生成時は辞書が決めた音素・声調を保持し、三声連続・一・不の通常の変調だけを適用する。一般的な軽声化ルールが得děiと个gèを5声に変える問題を発見し、v2で修正した。単語先頭の弱い無声子音や末尾の声調を切らないため、モデルの波形全体を保存する。

全1002ファイルのデコード、全manifest参照、既知の多音字の音素/声調指定を確認。サンプルASRは補助として使ったが、短い単語の同音/近音混同があるため、それだけで全語の発音を人間検証済みとはしない。実機での全件実聴と母語話者による確認は未実施。旧生成ファイル1002個は除去し、配布対象は最終ファイルだけに整理した。

日本語の読みは辞書で補助しつつ、誤変換（ご飯→ごめし、入った→いっった、小さい→ちーさい、瓶→かめ、辛い→つらい等）を目視修正する。ひらがな判定は`kanaAnswers`に列挙した答えだけを用いる。

### 実聴QAで確認する項目

1. Webの各中国語voiceとiOSのAVSpeechで、QA JSONの各単語を単独再生する。
2. 表示された意味に対して`expectedPinyin`の声母・韻母・声調になるか確認する（例：還す意味の还はhuán、まだの还はhái）。
3. zh-HK/yueの広東語voiceを普通話の代替にしない。音声がない場合に日本語・英語で漢字を読ませない。
4. 誤読した単語は検証済み合成音源、発音指定に対応したTTS、または読みを一意にする学習設計へ差し替えてから、採点の模範音声として使用する。
5. 上記は公開前の実聴項目であり、データのピンイン表記が正しいことだけで機械音声まで検証済みとしない。

連詞の対に含まれる「…」は表示用。漢字組み立てでは`assemblyText`または漢字のみの抽出を使う。

## 校正の限界

ASR結果だけを検証済みに昇格させない。中国語の見出し・日本語訳・例文の意味を照合し、同音異字や教材の表記が確定できないものは確認待ちに残す。教材名に1000とあることだけを根拠に、架空の語で1000件へ調整しない。最終件数は`corpus-report.json`を参照する。

### 2026-12-08 語末成分の個別処理

全1002音源を検査し、分離した後続音を検出した156件に個別の静かな谷で15msフェードと40ms無音を適用した。発音の前半はPCM24精度で保持。残り846件はファイルのSHA256が変更前と一致する。詳細はAUDIO_CLEANUP_2026-12-08.md。

修正済みcatalogueがある場合、synthesize_chinese.pyの通常実行は原音への上書きを拒否する。実験は別出力へ保存する。意図した全再生成は--force-rawを指定できるが、その後に全件再解析・境界レビュー・cleanupと検証が必要。

現在の語尾処理はword-release-v3。全1002件の各発声終端を保護して25msフェードを適用し、先行の156件限定処理を全件の終端整形へ拡張した。詳細はFRICATION_FIX_2026-12-08.md。
