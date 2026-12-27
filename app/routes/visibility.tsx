import { data, Form, useNavigation } from 'react-router';
import { skyPath } from '../../domain/sky-path.ts';
import { requireSameOrigin } from '../../server/auth.ts';
import { clientKey } from '../../server/client-ip.ts';
import { db } from '../../server/db/client.ts';
import { consume } from '../../server/rate-limit.ts';
import { getRequest, verifyRequest } from '../../server/services/visibility.ts';
import { Button, ButtonLink } from '../components/button.tsx';
import { CopyText } from '../components/copy-text.tsx';
import { HiddenNotes } from '../components/hidden-notes.tsx';
import { Notice } from '../components/notice.tsx';
import { Page } from '../components/page.tsx';
import { failure, uuidParam } from '../http.server.ts';
import { MESSAGES } from '../messages.ts';
import type { Route } from './+types/visibility';

export const meta: Route.MetaFunction = () => [
  { title: '確認コード | SokuSai' },
  { name: 'robots', content: 'noindex' },
];

export async function loader({ params }: Route.LoaderArgs) {
  const request = await getRequest(db(), uuidParam(params.requestId));
  if (!request) throw data(null, { status: 404 });
  const { kind, code, skyId, state } = request;
  const expiresAt = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(request.expiresAt);
  return { kind, code, skyId, state, expiresAt };
}

export async function action({ request, params }: Route.ActionArgs) {
  requireSameOrigin(request);
  const id = uuidParam(params.requestId);
  // 存在しないIDで、回数制限の記録を増やさせない
  if (!(await getRequest(db(), id))) throw data(null, { status: 404 });
  try {
    await consume('verifyMinute', id);
    await consume('verifyTotal', id);
    await consume('verifyDay', clientKey(request));
    await verifyRequest(db(), id);
    return null;
  } catch (error) {
    return failure(error);
  }
}

export default function Visibility({ loaderData, actionData }: Route.ComponentProps) {
  const sending = useNavigation().state !== 'idle';
  const { kind, code, skyId, state, expiresAt } = loaderData;
  const hiding = kind === 'hide';
  if (state === 'verified') {
    return (
      <Page>
        <h1 className="text-std-28B-150 md:text-std-32B-150">
          {hiding ? '夜空を非公開にしました' : '夜空をもう一度公開しました'}
        </h1>
        <p className="mt-6 text-std-16N-170">概要欄の確認コードは、消していただいて大丈夫です。</p>
        {hiding ? (
          <>
            <HiddenNotes />
            <div className="mt-6">
              <ButtonLink to="/visibility/new?kind=reopen" variant="text">
                もう一度公開したくなったら
              </ButtonLink>
            </div>
          </>
        ) : (
          skyId && (
            <div className="mt-6">
              <ButtonLink to={skyPath(skyId)} variant="outline">
                夜空を見る
              </ButtonLink>
            </div>
          )
        )}
      </Page>
    );
  }
  if (state === 'expired') {
    return (
      <Page>
        <h1 className="text-std-28B-150 md:text-std-32B-150">{MESSAGES.REQUEST_EXPIRED.title}</h1>
        <p className="mt-6 text-std-16N-170">{MESSAGES.REQUEST_EXPIRED.detail}</p>
        <div className="mt-6">
          <ButtonLink to={`/visibility/new?kind=${kind}`} variant="outline">
            もう一度申請する
          </ButtonLink>
        </div>
      </Page>
    );
  }
  const message = actionData && MESSAGES[actionData.error];
  return (
    <Page>
      <h1 className="text-std-28B-150 md:text-std-32B-150">
        {hiding ? '非公開の申請' : '再公開の申請'}
      </h1>
      {message && (
        <div className="mt-6">
          <Notice kind="error" title={message.title}>
            <p>
              {actionData.error === 'RATE_LIMITED'
                ? '確認は1分に1回、1日20回までです。時間をおいて、もう一度お試しください。'
                : actionData.error === 'YOUTUBE_UNAVAILABLE'
                  ? '時間をおいて、もう一度お試しください。'
                  : message.detail}
            </p>
          </Notice>
        </div>
      )}
      <ol className="mt-6 flex list-decimal flex-col gap-6 pl-6 text-std-16N-170">
        <li>
          <CopyText label="確認コード" text={code} />
        </li>
        <li>YouTubeのチャンネルの概要欄に、このコードを貼り付けて保存します。どの位置でもかまいません。</li>
        <li>この画面に戻り、下のボタンを押します。</li>
      </ol>
      <p className="mt-6 text-std-16N-170">
        このコードは{expiresAt}まで使えます。あとで続ける場合は、この画面のURLを控えておいてください。
      </p>
      {hiding && (
        <div className="mt-6">
          <Notice kind="info" title="確認する前にお読みください">
            <HiddenNotes />
          </Notice>
        </div>
      )}
      <Form className="mt-6" method="post">
        <Button size="lg" type="submit" variant="solid-fill">
          {sending ? '確認しています' : '確認する'}
        </Button>
      </Form>
    </Page>
  );
}
