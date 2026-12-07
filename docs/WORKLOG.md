# 中国語版 作業メモ

2026-12-07 / ユーザーが全機能実装とサブエージェント並行作業を許可。Xcode/App Store移行しやすい構成を要望。出題時・選択時に中国語だけを読み上げ、教材原音の代わりに機械音声可。

## 現在の構成

- 作業root: /Users/shabutarou/Desktop/ドパTOEIC/中国語ver（独立Git、元TOEICは変更なし）。
- UIは既存カートゥーンを継承＋中華ロゴ/提灯/金龍/パンダ。4モード(中日/日中/20字組立/ひらがな)、語彙帳検索、中国語音声、録音聴き比べ、mode別成績をrootで統合済み。
- pure learning.js / engine.js / records.js と platform.js / speech.js / recorder.js に分離。
- Native: Capacitor9.1 + Haptics9 + community TTS8.0.2（peer>=8、cap9警告はあるがビルド検証中）。Xcode27.2が利用可能。
- ios/App/App.xcodeproj生成済み。Info.plistにマイク目的、iPhone縦固定、カスタムアイコン設定。
- パッケージはVite8.4.1(dev4174)、esbuild(静的バンドル)、Capacitor。tar依存は8.1.4へoverrideしnpm audit0。
- 原音/文字起こし/モデル環境はignoredかつbuild除外。公開runtimeは自作整形の漢字/読み/日本語訳のみ、元例文/元音声なし。
- 発音APIはprovider-neutral adapterあり、未契約のため採点は実装UIに出さず「録音・聴き比べ」。実録音での採点接続は別途資格情報が必要。

## エージェント

- chinese_corpus: 全94auto＋81zh文字起こし完了。001〜031を401語前後校正しsrc/data/vocabulary.jsへ。全体の最終統合/品質管理担当。
- chinese_learning_core: learning/engine/records/32テスト完了。現在032〜056名詞をdata/review-nouns-a.jsonへ校正中。
- chinese_theme: audio/sprites/中華素材完了。現在057〜081名詞をdata/review-nouns-b.jsonへ校正中。
- 全員同じroot。root担当はapp/index/style/platform/native/build/tests。

## 実行中・検証

- Vite port4174 session37522。静的snapshot QA port4181を別セッションで起動（HMRで校正中のデータ変更がゲームをreloadするのを避ける）。
- xcodebuild generic iOS Simulator Debug signing無効をsession75529で実行。ログartifacts/ios-build.log。
- Chrome CUAのみ許可（IAB禁止）。chineseTab id1547231107、chineseBrowser Chrome。viewport393x852設定中（終了時reset）。現在4174ホーム。中国語4択の正解・SILVER/RUSH/パンダ演出を実操作済み。
- npm test 32PASS。今後追加の音声/録音/DOMフロー検証、全モードUI/safe-area/キーボード、最終corpus件数確認が必要。
- rootのsrc/app.jsはMODES/choiceWords/schemaに対応、但し長いpaired phrasesの組立・かなDOMとspeech待ちも検証継続。
- 残: nativebuild結果確認→Chromeで各モード/記録/語彙/録音UI→speech/recorder tests→コーパス1000語校正統合→build/sync最終再検証→レビュー/コミット。

定期実行/heartbeat/自動再開は使わない。作業はこのチャットで継続。ブラウザ操作はChrome。

## 最終統合

1000canonical / 1007senses / 1002音源へ統合完了。Kokoro v1.1-zh zf_001で声調指定の機械音声を生成。得děi/个gèの誤軽声化、無声子音のトリムを修正済み。購入原音は合成に未使用。最終音源9.94MB、全デコード0エラー。多音字はhanzi|pinyinで別音源。

root: WebAudioでプリレンダー優先再生、語義別のピンインを出題/押下/復習/語彙帳/練習へ渡す。announcing中は時計/回答/再再生を止める。録音競合2件修正、旧player/お手本の録音混入を防止。かな正解は同じ読みの複数訳だけ許容。52テストPASS、独立レビュー90/100 AA。

Xcode clean build成功、iPhone18 Proシミュレーターで起動と画面確認。ネイティブのステータスバー非表示、safe-areaはCSS env()をライブ参照。Core/Storage/Platform/TTS/Recorderの境界を分離。

中国語専用Pages dopa-zhへの公開を準備。原資料と中間data/はGit/build対象外。発音採点API、実機マイク/全件実聴、App Store署名・申請は未実施。

中国語版のPages公開成功を確認。語彙manifestの追跡対象を修正し、配布用Git archiveから1000語/1002音源を読めることも確認。最終53テスト（得/个の声調回帰を追加）。

## 画面テキスト整理

ユーザー指定により、TIME STOP、カットインの説明、常駐ガイド、飾りの肩書き、モード補足、出題番号、結果日時/状態/応援文、録音の説明、音声方式表示、ヘルプ画面を削除。画面には出題データ、操作名、必要な数値を残し、ルール/運用情報はdocsで管理する。ARIAなどのアクセシビリティと機能上必要なHTML設定は保持。AGENTS.mdへ再追加禁止を記載。

## 回答時間

中国語版のみ、全4回答モードを通常7秒/RUSH5秒へ変更。元TOEIC版の設定は変更しない。説明文字は画面へ追加せずカウントダウン値に反映。タイムアウト境界、停止中の時計、100秒終了の既存テストを新設定へ更新。
