# iOS / Xcode

この中国語版はWeb/PWAとCapacitorのiOSアプリが同じ出題・採点・表示コードを利用する。

## 構造

- `src/learning.js`：候補生成、文字組立、ひらがなの正規化と正誤判定（DOM非依存）。
- `src/engine.js`：ゲームの状態、時間、コンボ、確変と倍率（DOM非依存）。
- `src/records.js`：形式別の成績保存フォーマットと集計（StorageLikeを注入）。
- `src/platform.js`：Web/Native判定、Haptics、保存入口。
- `src/speech.js`：普通話だけの読み上げ。NativeはAVSpeechSynthesizerを利用するCapacitorプラグイン、Webは対応音声を選ぶ。
- `src/recorder.js`：録音開始/停止、マイク解放、端末内Blobの管理。
- `src/pronunciation-assessment.js`：将来の発音評価API接続境界。未設定なら採点を返さない。
- `ios/App/App.xcodeproj`：Xcodeプロジェクト。webDirは`dist`、遠隔のWebサイトを開く構成ではなくビルド済みファイルを同梱。

## 開発と同期

```sh
npm ci
npm test
npm run ios:sync
npm run ios:open
```

使用した環境はXcode27.2 / Capacitor9.1。`npm run ios:sync`がWebの更新をネイティブへコピーする。生成されたpublic/、DerivedData、個人のXcode設定はGit対象外。

署名なしシミュレーター向けビルド：

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath DerivedData CODE_SIGNING_ALLOWED=NO build
```

初回の上記ビルドは成功。端末の実マイク・声の聴感・App Store署名は別途実機で確認する。

## 配布前に確定するもの

Apple Developerチーム/Bundle ID/署名、配布用スクリーンショット、プライバシーポリシーURL、教材由来データの配布条件。購入音声そのものや教材の例文をアプリに同梱しない。

現時点で録音は端末内で再生するだけで、外部へ送信しない。成績も端末内。音声採点APIを接続する場合は、その通信と保存方針、費用、プライバシー表示を改めて決める。

参考：[Capacitor iOS](https://capacitorjs.com/docs/ios)、[Apple App Review](https://developer.apple.com/app-store/review/guidelines/)。
