import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./create-booking-form.gs', import.meta.url), 'utf8');

function setup({ failAt, publish = true } = {}) {
  const forms = [];
  const logs = [];
  const ids = new Map();
  const properties = {
    getProperty: key => ids.get(key),
    setProperty(key, id) {
      if (failAt === 'save') throw Error('保存に失敗しました。');
      ids.set(key, id);
    },
    deleteProperty: key => ids.delete(key)
  };
  const FormApp = {
    openById: id => forms.find(form => form.getId() === id),
    createTextValidation: () => ({
      requireTextIsEmail: () => ({ build: () => 'email' }),
      requireTextMatchesPattern: pattern => ({ build: () => new RegExp(pattern) })
    }),
    create(title, published) {
      const id = String(forms.length + 1);
      const items = [];
      const form = {
        title, published, items,
        getId: () => id,
        getPublishedUrl: () => 'public/' + id,
        getEditUrl: () => 'edit/' + id,
        setTitle(value) { this.title = value; },
        setDescription(value) { this.description = value; },
        setConfirmationMessage(value) { this.confirmation = value; },
        setLimitOneResponsePerUser(value) { this.limit = value; },
        setCollectEmail(value) { this.collect = value; }
      };
      if (publish) form.setPublished = value => { form.published = value; };
      for (const type of ['Text', 'MultipleChoice', 'List', 'Checkbox', 'Date', 'ParagraphText']) {
        form['add' + type + 'Item'] = () => {
          if (items.length === failAt) throw Error('質問の作成に失敗しました。');
          const item = { type };
          items.push(item);
          return {
            setTitle(value) { item.title = value; return this; },
            setRequired(value) { item.required = value; return this; },
            setChoiceValues(values) { item.choices = [...values]; return this; },
            setHelpText(value) { item.help = value; return this; },
            setValidation(value) { item.validation = value; return this; }
          };
        };
      }
      forms.push(form);
      return form;
    }
  };
  const context = { FormApp, Logger: { log: line => logs.push(line) },
    PropertiesService: { getScriptProperties: () => properties } };
  vm.runInNewContext(source, context);
  return { forms, logs, ids, create: context.createBookingForm, forget: context.forgetBookingForm };
}

test('15問の順序、種類、必須設定、選択肢と入力規則を確認します', () => {
  const { forms, create } = setup();
  create();
  const [form] = forms;
  assert.equal(form.title, '真誠庵　テーブル茶道体験　ご予約フォーム');
  assert.equal(form.published, true);
  assert.equal(form.limit, false);
  assert.equal(form.collect, false);
  assert.equal(form.confirmation, 'お申し込みありがとうございます。まだ予約は確定していません。サロンからの返信をお待ちください。');
  const times = ['午前', '午後', 'どちらでもよいです'];
  const items = form.items;
  assert.equal(items.length, 15);
  assert.deepEqual(items.map(i => [i.title, i.type, i.required, i.choices]), [
    ['お名前', 'Text', true, undefined],
    ['メールアドレス', 'Text', true, undefined],
    ['電話番号', 'Text', true, undefined],
    ['ご予約される方の年齢', 'MultipleChoice', true, ['18歳以上です', '18歳未満です。保護者の同意を得ています']],
    ['参加人数', 'List', true, ['1名', '2名', '3名', '4名', '5名', '6名', '7名']],
    ['お子さまの参加', 'Checkbox', true, ['未就学のお子さまがいます', '小学生がいます', '中学生・高校生がいます', '大人だけです']],
    ['第1希望の日', 'Date', true, undefined],
    ['第1希望の時間帯', 'MultipleChoice', true, times],
    ['第2希望の日', 'Date', false, undefined],
    ['第2希望の時間帯', 'MultipleChoice', false, times],
    ['食物アレルギーなど、お菓子やお茶をご用意するうえで知っておいてほしいこと', 'ParagraphText', false, undefined],
    ['お支払い方法', 'MultipleChoice', true, ['当日現金', '当日PayPay', 'まだ決めていません']],
    ['ご質問・ご要望', 'ParagraphText', false, undefined],
    ['キャンセルについて', 'Checkbox', true, ['キャンセルは前日の18時までに連絡することを確認しました']],
    ['個人情報の取り扱い', 'Checkbox', true, ['プライバシーポリシーを確認し、同意します']]
  ]);
  assert.equal(items[1].validation, 'email');
  assert.match('12-34', items[2].validation);
  assert.match('1234', items[2].validation);
  for (const bad of ['---', '12a', '1 2']) assert.doesNotMatch(bad, items[2].validation);
  const url = 'https://chiaki940.github.io/tea-website/privacy/';
  assert.ok(form.description.includes(url) && items[14].help.includes(url));
});

test('再実行時は同じURLを表示し、IDを忘れた後だけ新しく作ります', () => {
  const { forms, logs, create, forget, ids } = setup({ publish: false });
  create();
  create();
  assert.equal(forms.length, 1);
  assert.equal(logs.length, 4);
  assert.deepEqual(logs.slice(2), logs.slice(0, 2));
  assert.match(logs[0], /公開用URL.*public\/1/);
  assert.match(logs[1], /編集用URL.*edit\/1.*渡さない/);
  forget();
  assert.equal(ids.size, 0);
  create();
  assert.equal(forms.length, 2);
});

for (const failAt of [6, 'save']) {
  test('失敗時は作成途中の題名を残し、IDを保存しません（' + failAt + '）', () => {
    const { forms, ids, create, logs } = setup({ failAt });
    assert.throws(create, /失敗しました/);
    assert.match(forms[0].title, /^（作成途中）/);
    assert.equal(ids.size, 0);
    assert.equal(logs.length, 0);
  });
}
