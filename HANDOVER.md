# テーブル茶道サイトの引き継ぎ

2026年12月26日時点の作業内容です。リポジトリは `chiaki940/tea-website` です。GitHub Pages の Settings → Pages で Deploy from a branch、main、/ (root) を選ぶ構成です。ビルドやパッケージのインストールは不要です。ルートの `.nojekyll` は残します。

- [公開ページ](https://chiaki940.github.io/tea-website/) と [編集ページ](https://chiaki940.github.io/tea-website/edit/) は別の入口です。公開ページに編集リンクは置きません。編集ページは別担当で、公開環境との連携は未確認です。
- `index.html` が本文、画像の参照先、配置、色、書体、検索・SNS 用の情報を保持します。`style.css` は classic、photo、simple の3配置を扱います。既定の書体は見出し・本文ともに Noto Serif JP です。`script.js` はスマートフォン用メニューと Esc キーの処理を担当します。
- `design/site-map.json` は編集箇所の名簿です。契約は [AGENTS.md](AGENTS.md)、見本の作り方は [design/README.md](design/README.md) にあります。`design/canva/` は比較用 PNG の置き場所です。
- `tools/check.mjs` と `tools/check.test.mjs` は Node 標準機能だけで動きます。公開サイトの動作に Node は不要です。

## 公開前の作業

1. サロン名、時間、料金、定員、年齢、講師名・経歴・紹介文、会場と最寄り駅、キャンセル規定、事業者情報と支払い・返金の表記を確定します。
2. **講師写真の URL は 404 です。** トップ、体験紹介、風景2枚、講師の計5枚は Unsplash の仮写真です。掲載許可のある写真に替えて alt も合わせます。SNS 用の `ogp.jpg`（1200×630px）は未配置です。リポジトリ直下に置きます。
3. Google マップで会場を選び、「共有」→「地図を埋め込む」から取得した iframe 1つで地図の案内文を置き換えます。
4. 予約ボタンは仮のメール宛先です。本文にあるカレンダー機能は未実装です。実際の予約ページにリンクするか、メール予約に合わせて説明を直します。
5. `node --test tools/ edit/` でテストし、`node tools/check.mjs` で構造と未記入を点検します。構造エラーは終了コード1、公開前の注意だけなら0です。`node tools/check.mjs --strict` は注意が残っていても1になります。外部 URL の応答や写真の内容は自動点検の対象外です。
6. 375px と1440px で3配置を確認し、メニューの開閉、地図、予約先、共有画像を実機でも確認します。main への反映後は GitHub Pages の更新を待ち、公開 URL でも再確認します。

## 編集ページからの公開と鍵の管理

持ち主の chiaki940 の方は [初回設定](README.md#初めて鍵を作るとき) を済ませ、⑦で変更項目と必須の残り件数を確認して「公開する」を押します。未記入でも確認なしで main が更新されます。他の編集者やボタンが使えない方は最新版に下書きを読み直して ZIP を保存し、展開した中身をアップロードします。

`edit/github.js` は GitHub API から main の最新コミットとその時点の HTML を取得します。変更した項目だけを当て直します。同じ欄では今回の入力が優先されます。画像と HTML をまとめて強制上書きなしで反映し、競合時は一度だけやり直します。参照の更新前に失敗しても公開内容は変わりません。通信が途切れた場合は main の履歴を確認します。内容が同じ場合も、5秒おきに最長3分間反映を確認します。一致後は公開中に加えた変更だけを下書きに残します。時間切れのときは公開ページと履歴を確認してから再読み込みします。

鍵は tea-website だけに Contents の Read and write を許可した短期の Fine-grained personal access token を使います。鍵をエージェントに渡したり、文章や画像に入れたりしません。送信先は api.github.com の Authorization ヘッダーだけです。保存を選んだときだけ IndexedDB の keys に保存し、下書きの slots と分けます。共用端末では保存しません。401 の場合は保存した鍵を消して再入力を促します。ブラウザのパスワード管理は別です。不要な鍵は GitHub でも削除します。

## 書体の設定

`style#theme` と CSS の既定値に `--font-heading`（h1〜h3 とロゴ）と `--font-body`（本文とフォーム部品）を置きます。値は `"Noto Serif JP",serif` の形式です。名簿の fontSlots ごとに fonts の family と fallback を使います。`link#fonts` は見出し、本文の順で重複を除き、名簿の weights と display=swap を指定します。URL は `edit/lib.js` の fontURL で生成します。Canva の書体名と太さを確認し、③で選びます。未登録の場合は [書体の追加手順](design/README.md#書体を合わせる手順) に従います。
