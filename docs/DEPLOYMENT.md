# 中国語版の配信

- Webアプリ: https://159265moneys.github.io/dopa-zh/
- 専用リポジトリ: https://github.com/159265moneys/dopa-zh
- 元のTOEIC版とは別のリポジトリ・Pages・保存キー。
- mainへのpushで単体テスト・ビルド後にPagesへ配信。
- Nativeは`npm run ios:sync`で生成物を同期し、`ios/App/App.xcodeproj`をXcodeで開く。

公開対象はdist/。購入教材原音、資料、文字起こし、監査用中間JSON、モデル本体、ローカル仮想環境は含めない。従来の単語ゲームの合成音声に加え、ピンインモードでは明示したCCライセンスの母語録音を同梱する。各録音の出典・原本ハッシュ・変換履歴はassets/pinyin-speech/audio-provenance.json、表示用クレジットはピンイン画面の素材ボタンを参照。

Webの音源は再生時にキャッシュ、iOSアプリは全音源を同梱。発音採点サーバーは未設定。
