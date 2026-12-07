# 演出調査 / 2026-12-06

ローカル参照資料（.gitignoreでGitHub・Pagesの配布対象外）:

- `sankyo-fireforce-reach-flow.pdf`: [SANKYO公式 演出フローPDF](https://www.sankyo-fever.jp/products/assets/pdf/pxj/pxj_mp_e_2.pdf)
- `sankyo-effects-reference.html`: [SANKYO公式スペシャルサイト 演出紹介](https://fever-fireforce.com/news/4467/)

参照した設計原理: 予告→キャラのカットイン→大きい図柄→結果告知、色の昇格、画面のシェイクと発光、SEと期待感の同期。機種固有のキャラ・ロゴ・音源・素材は製品に使用していない。

ユーザーの途中指定により、絵柄はパチンコのリアル・アニメ調からポップなカートゥーンへ。製品のキャラはimagegenで作成したオリジナル、効果素材と文字スプライトは`scripts/sprites.mjs`で作成。

技術資料:
- [MDN Vibration API](https://developer.mozilla.org/en-US/docs/Web/API/Vibration_API) — 対応端末でのみ振動。Safari/iOSは非対応。
- [GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) — push時に検証・ビルドしPagesへ。

取得した参考ファイルは研究用としてローカル保存し、公開する`dist`には含めない。
