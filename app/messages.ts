import type { ErrorCode } from '../server/errors.ts';

type Message = { title: string; detail: string };

export const MESSAGES: Record<ErrorCode, Message> = {
  INVALID_URL: {
    title: 'このURLは使えません',
    detail: 'チャンネルのページを開き、https://www.youtube.com/@ で始まるURLを入力してください。',
  },
  INVALID_NICKNAME: { title: 'ニックネームを確認してください', detail: 'ニックネームは1〜30文字で入力してください。' },
  UNAUTHENTICATED: { title: 'ログインが必要です', detail: 'もう一度ログインしてください。' },
  NOT_FOUND: { title: '見つかりません', detail: '登録がすでに解除されている可能性があります。' },
  CHANNEL_NOT_FOUND: {
    title: 'チャンネルが見つかりません',
    detail: 'URLに間違いがないか、チャンネルが公開されているかを確認してください。',
  },
  ALREADY_REGISTERED: { title: 'この推しは登録済みです', detail: '推しの一覧から確認できます。' },
  SKY_UNAVAILABLE: { title: 'この夜空は見られません', detail: 'このチャンネルには、登録や紙飛行機を受け付けられません。' },
  REGISTRATION_LIMIT: {
    title: '登録できる推しは10件までです',
    detail: '別の推しを登録するには、一覧から登録を1件解除してください。',
  },
  ALREADY_FLOWN: { title: '今日の紙飛行機は、もう飛ばしました', detail: '新しい用紙は、午前3時に届きます。' },
  REQUEST_ID_CONFLICT: { title: '飛ばせませんでした', detail: '画面を読み込み直して、もう一度お試しください。' },
  INVALID_REQUEST: { title: '操作を受け付けられませんでした', detail: '画面を読み込み直して、もう一度お試しください。' },
  INVALID_ANNIVERSARY: { title: '日付を確認してください', detail: '月と日の両方を、実在する日付になるように選んでください。' },
  ANNIVERSARY_DUPLICATE: { title: 'この日付は登録済みです', detail: '別の日付を選んでください。' },
  ANNIVERSARY_LIMIT: { title: '登録できる記念日は3件までです', detail: '別の日付にするには、登録済みの記念日を変更してください。' },
  ANNIVERSARY_LOCKED: { title: '記念日はまだ変更できません', detail: '変更と削除は、合わせて30日に1回までです。' },
  RATE_LIMITED: { title: '操作の回数が上限に達しました', detail: '時間をおいて、もう一度お試しください。' },
  YOUTUBE_UNAVAILABLE: {
    title: 'YouTubeでチャンネルを確認できませんでした',
    detail: 'まだ登録されていません。時間をおいて、もう一度お試しください。',
  },
  CODE_NOT_FOUND: {
    title: '概要欄に確認コードが見つかりません',
    detail: 'コードを概要欄に保存したかを確かめてください。保存した直後は、反映まで数分かかることがあります。',
  },
  REQUEST_EXPIRED: { title: 'この申請は期限が切れました', detail: 'お手数ですが、もう一度はじめから申請してください。' },
  SKY_NOT_HIDDEN: { title: '非公開の夜空がありません', detail: 'このチャンネルの夜空は、非公開になっていません。' },
  HIDDEN_BY_OPERATOR: {
    title: 'この画面からは再公開できません',
    detail: '運営者が非公開にした夜空です。問い合わせ先までご連絡ください。',
  },
  INVALID_REASON: { title: '理由を確認してください', detail: '理由は1〜500文字で入力してください。' },
  SKY_STATE_CONFLICT: { title: '操作できませんでした', detail: '状態が変わっています。いまの状態を確かめてください。' },
};
