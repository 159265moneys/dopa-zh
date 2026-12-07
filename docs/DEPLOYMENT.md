# 中国語版の配信

- Webアプリ: https://159265moneys.github.io/dopa-zh/
- 専用リポジトリ: https://github.com/159265moneys/dopa-zh
- 元のTOEIC版とは別のリポジトリ・Pages・保存キー。
- mainへのpushで単体テスト・ビルド後にPagesへ配信。
- Nativeは`npm run ios:sync`で生成物を同期し、`ios/App/App.xcodeproj`をXcodeで開く。

公開対象はdist/。教材原音、資料、文字起こし、監査用中間JSON、モデル本体、ローカル仮想環境は含めない。Chinese TTS出力は標準の公開ライセンスモデルから生成した音源だけを同梱。

Webの音源は再生時にキャッシュ、iOSアプリは全音源を同梱。発音採点サーバーは未設定。
