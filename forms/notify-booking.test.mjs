import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const create = read('./create-booking-form.gs');
const notice = read('./notify-booking.gs');
const to = 'notice+test@example.invalid';
const guest = 'guest@example.invalid';
const trigger = name => ({ getHandlerFunction: () => name });

function fake(address = to, id = 'form') {
  const logs = [];
  const sent = [];
  const other = trigger('other');
  const triggers = new Set([other, trigger('sendBookingNotice'), trigger('sendBookingNotice')]);
  const form = {};
  const context = vm.createContext({
    Date,
    Logger: { log: (...args) => logs.push(args) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => key === 'bookingFormId' ? id : null
    }) },
    FormApp: { openById(key) { assert.equal(key, 'form'); return form; } },
    MailApp: { sendEmail: mail => sent.push(mail) },
    ScriptApp: {
      getProjectTriggers: () => [...triggers],
      deleteTrigger: item => triggers.delete(item),
      newTrigger: name => ({
        forForm(target) {
          assert.equal(target, form);
          return { onFormSubmit: () => ({ create: () => triggers.add(trigger(name)) }) };
        }
      })
    }
  });
  vm.runInContext(create, context);
  vm.runInContext(notice.replace(/const NOTICE_TO = .*?;/, () =>
    'const NOTICE_TO = ' + JSON.stringify(address) + ';'), context);
  return { context, logs, sent, triggers, other };
}

test('宛先が不正な場合やフォームIDがない場合は送信も設定も行いません', () => {
  for (const address of ['', '未設定', 'a@b', 'a..b@example.invalid', to + ',' + guest,
    to + '\n', to + '\r\nBcc: ' + guest, to + ';' + guest, to + ' ' + guest, to]) {
    const { context, sent, triggers, logs } = fake(address, address === to ? null : 'form');
    const before = [...triggers];
    assert.throws(context.setupBookingNotice, address === to ? /フォームを作ったときと同じプロジェクト/ : /NOTICE_TO/);
    assert.deepEqual([...triggers], before);
    assert.deepEqual(sent, []);
    assert.deepEqual(logs, []);
  }
});

test('同じプロジェクトで再設定と停止をしても他のトリガーを残します', () => {
  const { context, sent, triggers, other, logs } = fake();
  assert.equal(typeof context.createBookingForm, 'function');
  for (let i = 1; i <= 2; i++) {
    context.setupBookingNotice();
    assert.equal(sent.length, i);
    assert.equal(sent.at(-1).to, to);
    assert.match(sent.at(-1).subject, /確認/);
    assert.ok(triggers.has(other));
    assert.deepEqual([...triggers].map(t => t.getHandlerFunction()), ['other', 'sendBookingNotice']);
  }
  context.stopBookingNotice();
  assert.deepEqual([...triggers], [other]);
  assert.deepEqual(logs, []);
});

test('確認メールの送信失敗時はトリガーを維持し、宛先をエラーにもログにも出しません', () => {
  const { context, triggers, logs } = fake();
  const before = [...triggers];
  context.MailApp.sendEmail = () => { throw Error(to); };
  assert.throws(context.setupBookingNotice, error => !error.message.includes(to) && /送信/.test(error.message));
  assert.deepEqual([...triggers], before);
  assert.deepEqual(logs, []);
});

function event(email) {
  const items = [
    ['お名前', 'テスト\n別の件名'], ['メールアドレス', email],
    ['第1希望の日', new Date(2027, 0, 2)], ['第2希望の時間帯'],
    ['お子さまの参加', ['未就学', '小学生']], ['ご質問・ご要望', '']
  ].map(([title, value]) => ({ getTitle: () => title, value }));
  return {
    source: { getItems: () => items, getEditUrl: () => 'private-edit' },
    response: { getResponseForItem: item => item.value === undefined ? null : { getResponse: () => item.value } }
  };
}

test('件名を固定し、質問順のテキストと正しい返信先だけを送ります', () => {
  const { context, sent, logs } = fake();
  context.sendBookingNotice(event(guest));
  assert.equal(sent.length, 1);
  const [mail] = sent;
  assert.equal(mail.to, to);
  assert.equal(mail.subject, '【真誠庵】体験のご予約が届きました');
  assert.equal(mail.replyTo, guest);
  assert.ok(!('htmlBody' in mail));
  assert.match(mail.body, /確定していません.*日程.*返信/);
  assert.match(mail.body, /返信するとお客様に届きます/);
  assert.doesNotMatch(mail.body, /private-edit/);
  assert.ok(mail.body.endsWith([
    'お名前\nテスト\n別の件名', 'メールアドレス\n' + guest, '第1希望の日\n2027年1月2日',
    '第2希望の時間帯\n（未記入）', 'お子さまの参加\n未就学、小学生', 'ご質問・ご要望\n（未記入）'
  ].join('\n\n')));
  assert.deepEqual(logs, []);
});

test('手動実行を案内し、不正な回答は返信先に使いません', () => {
  const { context, sent, logs } = fake();
  assert.throws(context.sendBookingNotice, /setupBookingNotice/);
  assert.equal(sent.length, 0);
  for (const email of ['', '不正', guest + ',' + to, guest + '\nBcc: ' + to]) {
    context.sendBookingNotice(event(email));
    const mail = sent.at(-1);
    assert.ok(!('replyTo' in mail));
    assert.match(mail.body, /返信先を設定できません/);
    assert.doesNotMatch(mail.body, /返信するとお客様に届きます/);
  }
  assert.deepEqual(logs, []);
});
