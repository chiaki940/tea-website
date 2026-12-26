# tea-website 作業ガイド

このファイルがエージェント向けの正本です。コンテンツの正はリポジトリ直下の `index.html` です。GitHub Pages の main 直下からビルドなしで配信します。`.nojekyll` は残します。外部ライブラリ、CDN、npm パッケージを追加しません。サイトと編集画面の文章はですます調にします。カードの上辺や左辺だけに太い色帯を付けません。

## 構成と編集の契約

- `style.css` が表示とレスポンシブ対応、`script.js` がモバイルメニューを担当します。`edit/` は別管理の編集ページです。`edit/package.json` は Node に ES modules だと伝えるためだけのファイルです。依存は追加しません。公開ページから編集ページへリンクしません。
- `design/site-map.json` はセクション、編集箇所（スロット）、色、書体、文字サイズ、配置の名簿です。編集ページと点検ツールもこれを読みます。文字や写真の差し替えだけなら変更しません。デザインの変更で編集箇所や配置を増減するときは、`index.html` と必ず同時に変更します。
- common 以外は各セクションに `data-section="セクションID"` を付けます。通常のスロットには `data-edit="スロットID"` を付けます。既存のアンカー用 id と整形は維持します。
- text の中身は文字と `<br>` だけです。同じ ID の全箇所を同期します。salon.name はヘッダーとフッターのロゴ、© の後の span にあります。title と og:title は「{salon.name}｜テーブル茶道の体験」、og:site_name はサロン名だけにします。
- meta.description は meta[name="description"] と meta[property="og:description"] の content を同期します。ogp.image は meta[property="og:image"] の content に公開先の絶対 URL を入れ、直下に ogp.jpg（1200×630px）を置きます。通常の image は img の src と alt を更新します。
- reserve.link は a の href です。メールなら mailto: を付けます。同じ a の中の span に reserve.button を付けます。access.map は div.map に付け、未設定時は案内文、設定後は地図の iframe 1つだけを入れます。
- body の data-layout は classic（左右）、photo（写真中心）、simple（中央）のいずれかです。style.css の link の後に `<style id="theme">:root{--paper:#f4f0e4;--ink:#302e27;--green:#394832;--sage:#dfe4cf;--rust:#8e5746;--font-heading:"Noto Serif JP",serif;--font-body:"Noto Serif JP",serif;--size-heading:1;--size-body:1}</style>` を置きます。色は6桁の16進数で更新し、CSS の既定値も残します。
- 公開リポジトリには秘密情報、トークン、会員情報、予約者の連絡先を置きません。PNG、写真、テストデータにも含めません。

## Canva に合わせる手順

1. 名簿の canvaPage に対応する `design/canva/<canvaPage>.png` を見ます。Canva 接続ツールがあれば併用できます。共有リンクだけでは読めないことが多いため、読めないときは推測せず PNG の書き出しを依頼します。
2. セクションごとに次の表を埋めます。各欄に現在の値と Canva の値を書きます。

   | セクション | 文字・書体 | 色 | 余白 | 写真・切り抜き | 並び順・配置 |
   |---|---|---|---|---|---|
   | 01_hero | | | | | |

3. 色と書体と文字サイズは theme、文字はスロットに反映します。配置は既存3種で再現できるか判断します。足りない場合は設計変更として style.css に新しい data-layout の規則を追加し、名簿の layouts にも登録します。
4. スロットを増減する設計変更では index.html と名簿を同時に更新します。新しいスロットも編集ページから直せる種類（text、image、link、map）にします。新しい配置を足したときは、編集ページの「配置を選ぶ」に出ることも確かめます。
5. 幅1440px と375px で画面を撮って PNG と見比べ、差がなくなるまで直します。スマートフォン版の見本がない場合は並び順、折り返し、可読性、横にはみ出さないことを確認し、判断した部分を報告します。
6. `node tools/check.mjs` と `node --test tools/ edit/` を実行します。公開直前は `node tools/check.mjs --strict` も実行します。
7. 変更した画面を依頼者に見せ、了承を得てから main に反映します。main への反映はそのまま公開になります。
8. 残った差、未確認の画面、代替した素材や書体、点検結果を正直に報告します。

**一致の基準**は文言が完全一致し、色が同じ値で、並び順と配置が同じであり、余白に目視で分かる差がないことです。書体は Canva の指定名と太さを確認します。Google Fonts にない場合は Web 配信の許諾があるフォントファイルを利用できるか確認します。入手できない場合は近い書体を提案し、代替による字幅や改行の差を報告します。無断転載や外部 CDN の追加はしません。

## 編集ページからの公開と鍵の管理

持ち主の chiaki940 の方は [初回設定](README.md#初めて鍵を作るとき) を済ませ、⑦で変更項目と必須の残り件数を確認して「公開する」を押します。未記入でも確認なしで main が更新されます。他の編集者やボタンが使えない方は最新版に下書きを読み直して ZIP を保存し、展開した中身をアップロードします。

`edit/github.js` は GitHub API から main の最新コミットとその時点の HTML を取得します。変更した項目だけを当て直します。同じ欄では今回の入力が優先されます。画像と HTML をまとめて強制上書きなしで反映し、競合時は一度だけやり直します。参照の更新前に失敗しても公開内容は変わりません。通信が途切れた場合は main の履歴を確認します。内容が同じ場合も、5秒おきに最長3分間反映を確認します。一致後は公開中に加えた変更だけを下書きに残します。時間切れのときは公開ページと履歴を確認してから再読み込みします。

鍵は tea-website だけに Contents の Read and write を許可した短期の Fine-grained personal access token を使います。鍵をエージェントに渡したり、文章や画像に入れたりしません。送信先は api.github.com の Authorization ヘッダーだけです。保存を選んだときだけ IndexedDB の keys に保存し、下書きの slots と分けます。共用端末では保存しません。401 の場合は保存した鍵を消して再入力を促します。ブラウザのパスワード管理は別です。不要な鍵は GitHub でも削除します。

## 書体の設定

`style#theme` と CSS の既定値に `--font-heading`（h1〜h3 とロゴ）と `--font-body`（本文とフォーム部品）を置きます。値は `"Noto Serif JP",serif` の形式です。名簿の fontSlots ごとに fonts の family と fallback を使います。`link#fonts` は見出し、本文の順で重複を除き、名簿の weights と display=swap を指定します。URL は `edit/lib.js` の fontURL で生成します。Canva の書体名と太さを確認し、③で選びます。未登録の場合は [書体の追加手順](design/README.md#書体を合わせる手順) に従います。

## 文字サイズの設定

`style#theme` と CSS の既定値に `--size-heading`（h1〜h3 とロゴ）と `--size-body`（その他の文字）を置きます。どちらも標準は 1 です。メニュー記号は固定します。名簿の sizeSlots の value を単位なしで使います。旧形式で変数がないときは標準を補い、最新版に未登録の値があるときは書き込みを止めます。

Canva と同じ幅で、見本の px を標準時の計算済み font-size（px）で割り、③で近い段階を選びます。段階で合わないときは差を報告し、[文字サイズを合わせる手順](design/README.md#文字サイズを合わせる手順)に沿って設計変更を相談します。
