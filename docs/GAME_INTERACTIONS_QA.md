# ゲーム操作とブラウザ既定操作の分離

2026-12-08。通常の単語モード、ピンイン、連動単語、学習、クイズ、一覧、設定に共通適用。

## 対象

- ダブルクリック／ダブルタップのブラウザ既定処理、ピンチ拡大、修飾キー付きホイール拡大、ページ拡大ショートカットを抑止。
- 長押し・右クリックのコンテキストメニュー、文字のポインター選択、画像・文字のドラッグ、ファイルのドロップ、マウス中ボタンの自動スクロールを抑止。
- viewport の倍率を固定し、全要素に `touch-action: pan-x pan-y`、選択・callout・画像ドラッグの抑止を指定。縦横の一覧スクロールは維持する。
- 文書へのイベント委譲で、後から生成されるピンイン・単語カードにも適用。通常の click/pointerdown と単一指の touch はキャンセルしない。音声のユーザー操作解除や連打を妨げない。
- 入力欄のポインター選択は抑止するが、キャレット、通常入力、キーボードによる全選択・修正・貼り付け、IME は維持する。ネイティブ入力欄は `selectstart` が出ない選択もあるため、ポインター由来の範囲だけ `select` で折り畳む。
- iOS の Capacitor コンテナでも pinch recognizer、リンクプレビュー、履歴スワイプを無効化する。音声、教材データ、学習記録の保存仕様は変更しない。

## 制御範囲

Web ページのイベント・CSS と、同梱 iOS コンテナで制御できる操作が対象。ブラウザのメニューからの明示的なズーム・再読み込み、OS のアクセシビリティ拡大・ホーム移動・画面端のシステム操作をページから全面禁止することはできない。iOS Safari は viewport 指定だけでは拡大を禁止できないため、CSS・touch/gesture イベントも併用する。実機の全 iOS バージョンでの動作保証や実機検証済みという意味ではない。

## 検証

- `npm test`：全 190 件成功。CI と同じ Node 22 でも全 190 件成功。イベントの capture 指定は解除まで明示オブジェクトを使用し、Node 22 と 26 の互換性を確認。`npm run ios:sync` 成功。iOS Simulator 向け `xcodebuild` は `CODE_SIGNING_ALLOWED=NO` で成功。
- `tests/game-interactions.test.mjs`：9 件。通常の連続タップ、スクロール、入力・IME のイベントは維持し、複数指操作は最後の指までキャンセル。解除後の入力復帰、キーボード編集とポインター選択の区別、解除処理も確認。
- Chrome 実画面：タイトル文字のダブルクリック・長押し・右クリック後に文字選択なし。Cmd+= 後も表示幅 1512 / viewport scale 1 を維持。
- 単語帳：妈妈を検索し、Cmd+A → Backspace → ni で入力の置換と検索結果を確認。一覧 scrollTop が 0 → 689 に変化することを確認。
- 単語帳・ピンイン検索欄：ダブルクリック後も selectionStart === selectionEnd を確認。キーボードによる選択・編集は可能。
- ピンイン：g のダブルクリックが `gg` となり、連打が欠落しない。文字削除、文字・声調選択、回答決定、結果表示、一時停止・終了を確認。学習カードへの遷移も確認。
- Chrome の警告・エラーログなし。iOS ネイティブ変更は署名なしの Simulator ビルドで確認。実機のマルチタッチ・OS ジェスチャーは未検証。

## 参照

- [MDN touch-action](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action)：スクロールと拡大を分ける指定と祖先の値の交差。
- [MDN -webkit-touch-callout](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/-webkit-touch-callout)：iOS の長押し callout。
- [WebKit New Interaction Behaviors in iOS 10](https://webkit.org/blog/7367/new-interaction-behaviors-in-ios-10/)：Safari の viewport 制限の扱い。
- [Apple ignoresViewportScaleLimits](https://developer.apple.com/documentation/webkit/wkwebviewconfiguration/ignoresviewportscalelimits)：WKWebView の倍率制限。
