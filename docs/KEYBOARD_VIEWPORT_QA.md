# ひらがな入力時の画面消失対策

2026-12-08。ユーザー提供の iPhone スクリーンショットでは、キーボードの上に広い空白が生じ、ゲームの下端だけが画面上部に残っていた。

## 修正

- 従来は `visualViewport.resize` のみ監視し、入力欄を見せるためにブラウザが後から行う viewport の移動を取り逃していた。
- `src/game-viewport.js` で `resize`、`scroll`、`scrollend`、ウィンドウのスクロール、入力フォーカスの変化をまとめて次フレームに反映する。
- ゲーム盤は文書座標の `visualViewport.pageTop/pageLeft` に追従する絶対配置に変更。変形を含む固定配置と viewport の移動を混在させない。VisualViewport がない場合は window の座標を使う。
- キーボードが閉じ切る前に入力欄がフォーカスを失っても、縮んだ高さを通常画面の基準として保存しない。
- ひらがな入力中は HUD、問題文、回答欄を縦のレイアウトにし、入力欄と決定ボタンを同じ行に配置。決定ボタンは表示範囲内に収め、キーボード表示中に下側のホームインジケーター余白を二重に取らない。
- 通常画面、検索欄、ピンインにも共通の viewport 追従を適用。前回の選択・拡大抑止、学習データ、音声素材、採点は維持する。

## 検証

- `tests/game-viewport.test.mjs` の 6 件：320〜430px 幅、300〜500px の可視高さ、最大 620px のページ移動、resize を伴わない scroll、閉じる途中の blur、再オープン、複数イベントの集約、検索入力、VisualViewport のない環境。
- Node 26 の全 196 件成功。Node 22 でも全 196 件成功。
- Chrome の実画面で可視領域 393×400 / 393×300 / 320×300 と上側 safe-area 59px の状態を確認。393×400 では入力欄・決定の下端が 388px、320×300 では約 290px に収まった。
- 実際に文書を 420px スクロールさせても、ゲーム盤の表示上端 0px / 下端 400px、入力欄・決定の下端 388px を維持。
- 縮小→復帰→再縮小、ひらがなの入力・決定・正解表示、通常画面への復帰、ピンイン検索を確認。Chrome の警告・エラーなし。
- iOS Simulator 向け署名なしビルド成功。iPhone 実機の日本語キーボードによる開閉・変換候補バーはこの環境では未検証。Chrome での高さ変更・文書移動の再現と、viewport イベントの自動テストを実施した。

## 再現用の操作

localhost の `/?qa&keyboard-qa=1&qa-safe-area=1` にのみ QA ボタンを表示。QA ひらがなで実際のひらがな画面を長い回答時間にし、入力にフォーカスしたまま viewport の高さを下げる。QA ページ移動は文書を 420px スクロールさせる。通常 URL や公開ホストに QA 操作は出ない。画面サイズの override は検証後に解除する。

## 参照

- [MDN VisualViewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport)：ソフトウェアキーボードによる可視領域の縮小と移動イベント。
- [MDN pageTop](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport/pageTop)：文書の原点から見た可視領域の位置。
- [MDN offsetTop](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport/offsetTop)：layout viewport を原点とする位置。pageTop と混同しない。
