# 中国語版のオリジナル音・追加素材

2026-12-07。既存3キャラと紫/ネオンのカートゥーン表現を残し、金龍とパンダを追加。

## 素材

- `assets/chinese/dragon-sheet.png`: JINLONG / 金龍。1254×1254 RGBA、4列×4行。
- `assets/chinese/panda-sheet.png`: BAOBAO / パンダ。1254×1254 RGBA、4列×4行。
- 各シートの行は待機・射撃・喜び・ミス、各4コマ。元画像の透明度0〜255を確認済み。
- `logo.png`: ドパ中文。既存と同じ太い輪郭/金色グラデーションの文字PNG。
- `lantern.png`, `jade-cloud.png`, `gold-ingot.png`, `fortune-coin.png`: 提灯、翡翠色の雲、金の元宝、コイン。
- `dragon-rush.png`, `panda-shot.png`: レア演出向け文字素材。

ロゴ・装飾は `node scripts/chinese-sprites.mjs` で再生成。既存のコード由来SVG/PNGの書式を継承。

## キャラ生成

built-in image_genを使用。参照は既存 `assets/characters/cast.png` の絵柄のみ。既存の第三者キャラクターや購入教材の絵を用いていない。

共通プロンプト: "Use case: stylized-concept. Asset type: mobile arcade cartoon animation sprite atlas. The reference image is STYLE REFERENCE ONLY, do not repeat those three characters. Match thick dark purple outlines, large heads, short bodies, bold flat colors and clean tiny highlights. OUTPUT A SQUARE sprite sheet of EXACTLY FOUR COLUMNS and FOUR ROWS, sixteen complete distinct frames, one single mascot in every cell, same scale and identity. Transparent background with clean transparent gaps; no glow, fog, shadows, background colors, grid lines, labels or text. Each cell equal size; mascot centered; feet at 92% baseline; 8% margins. Row 1 idle neutral, breathing, blink, settle. Row 2 toy blaster aim, recoil, follow-through, settle. Row 3 happy squat, hop, landing, grin. Row 4 surprised, disappointed slump, sad, recovering. Meaningful arm and facial pose changes. Colorful toy weapons, no violence or targets. Consistent costume in all cells."

金龍の指定: "A small chubby bipedal golden Chinese dragon, huge round expressive head, orange-red mane, jade green curved horns, golden whiskers, stubby tail with teal tip, red festive jacket with yellow frog fasteners, purple sneakers, jade-and-red toy space blaster angled down-right. Happy and mischievous, no wings."

パンダの指定: "A round black-and-cream panda, huge expressive head, black ears/eye patches, red festive vest with yellow frog fasteners, teal scarf, purple sneakers, red-and-gold toy space blaster angled down-left. Playful expressions, rounded and charming."

## API

`src/sprites.js` exports `CAST_META` (idで引くobject), `CAST_IDS`, `chooseCharacter({round,special,random,last})`。
`CAST_META[id]`にname、label、sheet、rarity、muzzle{x,y}（キャラ正方形内の比率）。
通常は既存3体中心、パンダ8%/金龍2%。銀/金/虹ショットと確変上位で追加キャラの重みを上げ、直前キャラの連続を避ける。
`SpriteAnimator.mount(element,id)`の契約は既存と同じ。画像と4×4シート指定を同tickで更新し、未ロード時に旧キャラのアトラスが誤表示されない。

## 音

`src/audio.js`は購入音声・既存楽曲を使わずWeb Audioで合成。
Cの五音音階に、三角波の弦アタック、笛風正弦波、木魚風クリック、非整数倍音を混ぜた銅鑼、8bitスクエアリードを重ねる。
通常からR5までテンポ/音層を上昇させ、金/虹で追加音を解放。ミスで演奏ノードと熱量を即リセット。

既存ArcadeAudio APIは維持。`duck(true)`は12%に、`duck(false)`は元音量に、`duck(0)`は録音用の完全消音。ミュート状態と独立し、読み上げは別音源のまま前面に聞こえる。`tempo` getterと`theme='chinese-retro'`も提供。

## 検証

Node上のWeb Audioスタブでunlock、duck、mute、全ラウンド演奏、correct/fanfare/miss、stopのノード解放を確認。16コンボのテンポは通常125.1、R1 134.0、R2 143.6、R3 154.4、R4 166.0、R5 175.6 BPM（計算結果を優先）。
画像のアルファと4×4配置を確認。SpriteAnimator全5IDのmount/射撃→喜び、通常1万抽選の比率、虹で前キャラを繰り返さないことを確認。
実機スピーカーによる聴感の最終確認は未実施。
