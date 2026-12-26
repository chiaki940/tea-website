const BOOKING_ID = 'bookingFormId';
const TITLE = '真誠庵　テーブル茶道体験　ご予約フォーム';
const PRIVACY = 'https://chiaki940.github.io/tea-website/privacy/';

function createBookingForm() {
  const properties = PropertiesService.getScriptProperties();
  const id = properties.getProperty(BOOKING_ID);
  if (id) {
    logBookingUrls_(FormApp.openById(id));
    return;
  }

  const draft = '（作成途中）' + TITLE;
  const form = FormApp.create(draft, false);
  form.setLimitOneResponsePerUser(false);
  form.setCollectEmail(false);
  form.setDescription([
    '所要時間は90分、料金は2000円〜（税込）、定員は7名までです。',
    '会場は三島市泉町1-43です。駐車場は7台分あります。',
    '送信しただけでは予約は確定しません。サロンからの返信で確定します。',
    '個人情報の取り扱いについては、こちらをご確認ください。',
    PRIVACY
  ].join('\n'));
  form.setConfirmationMessage('お申し込みありがとうございます。まだ予約は確定していません。サロンからの返信をお待ちください。');

  form.addTextItem().setTitle('お名前').setRequired(true);
  form.addTextItem().setTitle('メールアドレス').setRequired(true)
    .setHelpText('サロンからの返信に使います。')
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  form.addTextItem().setTitle('電話番号').setRequired(true)
    .setHelpText('当日の連絡に使います。半角数字とハイフンでご入力ください。')
    .setValidation(FormApp.createTextValidation()
      .requireTextMatchesPattern('^[0-9]+(-[0-9]+)*$').build());
  form.addMultipleChoiceItem().setTitle('ご予約される方の年齢').setRequired(true)
    .setChoiceValues(['18歳以上です', '18歳未満です。保護者の同意を得ています']);
  form.addListItem().setTitle('参加人数').setRequired(true)
    .setHelpText('ご予約される方を含めた人数をお選びください。')
    .setChoiceValues(['1名', '2名', '3名', '4名', '5名', '6名', '7名']);
  form.addCheckboxItem().setTitle('お子さまの参加').setRequired(true)
    .setChoiceValues(['未就学のお子さまがいます', '小学生がいます', '中学生・高校生がいます', '大人だけです']);

  for (const rank of [1, 2]) {
    const label = '第' + rank + '希望の';
    form.addDateItem().setTitle(label + '日').setRequired(rank === 1);
    form.addMultipleChoiceItem().setTitle(label + '時間帯').setRequired(rank === 1)
      .setChoiceValues(['午前', '午後', 'どちらでもよいです']);
  }

  form.addParagraphTextItem()
    .setTitle('食物アレルギーなど、お菓子やお茶をご用意するうえで知っておいてほしいこと')
    .setRequired(false).setHelpText('なければ空欄でOKです。');
  form.addMultipleChoiceItem().setTitle('お支払い方法').setRequired(true)
    .setChoiceValues(['当日現金', '当日PayPay', 'まだ決めていません']);
  form.addParagraphTextItem().setTitle('ご質問・ご要望').setRequired(false)
    .setHelpText('空欄でOKです。');
  form.addCheckboxItem().setTitle('キャンセルについて').setRequired(true)
    .setChoiceValues(['キャンセルは前日の18時までに連絡することを確認しました']);
  form.addCheckboxItem().setTitle('個人情報の取り扱い').setRequired(true)
    .setHelpText('こちらをご確認ください。\n' + PRIVACY)
    .setChoiceValues(['プライバシーポリシーを確認し、同意します']);

  if (typeof form.setPublished === 'function') form.setPublished(true);
  const newId = form.getId();
  form.setTitle(TITLE);
  try {
    properties.setProperty(BOOKING_ID, newId);
  } catch (error) {
    form.setTitle(draft);
    throw error;
  }
  logBookingUrls_(form);
}

function logBookingUrls_(form) {
  Logger.log('公開用URL　' + form.getPublishedUrl());
  Logger.log('編集用URL　' + form.getEditUrl() + '（編集用URLは人に渡さないでください。）');
}

function forgetBookingForm() {
  PropertiesService.getScriptProperties().deleteProperty(BOOKING_ID);
}
