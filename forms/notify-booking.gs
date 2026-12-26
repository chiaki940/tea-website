const NOTICE_TO = 'ここに通知を受け取るメールアドレスを入れます';

function isBookingAddress_(value) {
  if (typeof value !== 'string' || value.length > 254) return false;
  const parts = value.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  return local.length <= 64 &&
    /^[A-Za-z0-9_+%-]+(?:\.[A-Za-z0-9_+%-]+)*$/.test(local) &&
    /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(domain);
}

function checkBookingRecipient_() {
  if (!isBookingAddress_(NOTICE_TO)) {
    throw new Error('NOTICE_TO に正しいメールアドレスを1つだけ入力してください。');
  }
}

function mailBookingNotice_(message) {
  try {
    MailApp.sendEmail(message);
  } catch (error) {
    // 送信先を含むことがあるエラーはそのまま記録しません。
    throw new Error('メールを送信できませんでした。宛先や送信上限をご確認ください。');
  }
}

function setupBookingNotice() {
  checkBookingRecipient_();
  const id = PropertiesService.getScriptProperties().getProperty('bookingFormId');
  if (!id) throw new Error('フォームを作ったときと同じプロジェクトで実行してください。');
  const form = FormApp.openById(id);
  mailBookingNotice_({
    to: NOTICE_TO,
    subject: '【真誠庵】予約通知の受信確認です',
    body: '予約通知の宛先を確認するためのメールです。実際のご予約ではありません。'
  });
  stopBookingNotice();
  ScriptApp.newTrigger('sendBookingNotice').forForm(form).onFormSubmit().create();
}

function stopBookingNotice() {
  for (const trigger of ScriptApp.getProjectTriggers()) {
    if (trigger.getHandlerFunction() === 'sendBookingNotice') ScriptApp.deleteTrigger(trigger);
  }
}

function bookingAnswer_(value) {
  if (Array.isArray(value)) return value.join('、') || '（未記入）';
  if (value instanceof Date) {
    return value.getFullYear() + '年' + (value.getMonth() + 1) + '月' + value.getDate() + '日';
  }
  return value == null || !String(value).trim() ? '（未記入）' : String(value);
}

function sendBookingNotice(e) {
  if (!e || !e.response || !e.source) {
    throw new Error('フォーム送信時に自動で実行されます。設定には setupBookingNotice を実行してください。');
  }
  checkBookingRecipient_();
  const answers = [];
  let replyTo;
  for (const item of e.source.getItems()) {
    const title = item.getTitle();
    const response = e.response.getResponseForItem(item);
    const value = response && response.getResponse();
    if (title === 'メールアドレス' && isBookingAddress_(value)) replyTo = value;
    answers.push(title + '\n' + bookingAnswer_(value));
  }
  const message = {
    to: NOTICE_TO,
    subject: '【真誠庵】体験のご予約が届きました',
    body: [
      'まだご予約は確定していません。日程についてお客様への返信が必要です。',
      replyTo ? 'このメールに返信するとお客様に届きます。' :
        '返信先を設定できませんでした。このメールに返信せず、お電話などでお客様にご連絡ください。',
      '',
      answers.join('\n\n')
    ].join('\n')
  };
  if (replyTo) message.replyTo = replyTo;
  mailBookingNotice_(message);
}
