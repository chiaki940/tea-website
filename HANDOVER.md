# テーブル茶道サイトの引き継ぎ

2026年12月26日時点の作業内容です。リポジトリは `chiaki940/tea-website` です。GitHub Pages の Settings → Pages で Deploy from a branch、main、/ (root) を選ぶ構成です。ビルドやパッケージのインストールは不要です。ルートの `.nojekyll` は残します。

- [公開ページ](https://chiaki940.github.io/tea-website/) と [編集ページ](https://chiaki940.github.io/tea-website/edit/) は別の入口です。公開ページに編集リンクは置きません。編集ページは別担当で、公開環境との連携は未確認です。
- `index.html` が本文、画像の参照先、配置、色、検索・SNS 用の情報を保持します。`style.css` は classic、photo、simple の3配置を扱います。既存の Noto Serif JP は Google Fonts から読み込みます。`script.js` はスマートフォン用メニューと Esc キーの処理を担当します。
- `design/site-map.json` は編集箇所の名簿です。契約は [AGENTS.md](AGENTS.md)、見本の作り方は [design/README.md](design/README.md) にあります。`design/canva/` は比較用 PNG の置き場所です。
- `tools/check.mjs` と `tools/check.test.mjs` は Node 標準機能だけで動きます。公開サイトの動作に Node は不要です。

## 公開前の作業

1. サロン名、時間、料金、定員、年齢、講師名・経歴・紹介文、会場と最寄り駅、キャンセル規定、事業者情報と支払い・返金の表記を確定します。
2. **講師写真の URL は 404 です。** トップ、体験紹介、風景2枚、講師の計5枚は Unsplash の仮写真です。掲載許可のある写真に替えて alt も合わせます。SNS 用の `ogp.jpg`（1200×630px）は未配置です。リポジトリ直下に置きます。
3. Google マップで会場を選び、「共有」→「地図を埋め込む」から取得した iframe 1つで地図の案内文を置き換えます。
4. 予約ボタンは仮のメール宛先です。本文にあるカレンダー機能は未実装です。実際の予約ページにリンクするか、メール予約に合わせて説明を直します。
5. `node --test tools/` でテストし、`node tools/check.mjs` で構造と未記入を点検します。構造エラーは終了コード1、公開前の注意だけなら0です。`node tools/check.mjs --strict` は注意が残っていても1になります。外部 URL の応答や写真の内容は自動点検の対象外です。
6. 375px と1440px で3配置を確認し、メニューの開閉、地図、予約先、共有画像を実機でも確認します。main への反映後は GitHub Pages の更新を待ち、公開 URL でも再確認します。
