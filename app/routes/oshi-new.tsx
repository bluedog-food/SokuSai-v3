import { Form, redirect, useNavigation } from 'react-router';
import { requireSameOrigin, requireUser } from '../../server/auth.ts';
import { db } from '../../server/db/client.ts';
import { consume } from '../../server/rate-limit.ts';
import { registerOshi } from '../../server/services/registrations.ts';
import { Button, ButtonLink } from '../components/button.tsx';
import { Notice } from '../components/notice.tsx';
import { Page } from '../components/page.tsx';
import { TextField } from '../components/text-field.tsx';
import { failure, formText } from '../http.server.ts';
import { MESSAGES } from '../messages.ts';
import type { Route } from './+types/oshi-new';

export const meta: Route.MetaFunction = () => [{ title: '推しの登録 | SokuSai' }];

export async function loader({ request, url }: Route.LoaderArgs) {
  await requireUser({ request, url });
  return { url: url.searchParams.get('url') ?? '' };
}

export async function action({ request, url }: Route.ActionArgs) {
  requireSameOrigin(request);
  const user = await requireUser({ request, url });
  const field = await formText(request);
  try {
    await consume('register', user.id);
    await consume('registerDay', user.id);
    await registerOshi(db(), user.id, { nickname: field('nickname'), url: field('url') });
  } catch (error) {
    return failure(error);
  }
  return redirect('/home');
}

export default function OshiNew({ loaderData, actionData }: Route.ComponentProps) {
  const sending = useNavigation().state !== 'idle';
  const error = actionData?.error;
  const onUrl = error === 'INVALID_URL' || error === 'CHANNEL_NOT_FOUND';
  const message = error && MESSAGES[error];
  return (
    <Page signedIn>
      <h1 className="text-std-28B-150 md:text-std-32B-150">推しの登録</h1>
      {message && !onUrl && error !== 'INVALID_NICKNAME' && (
        <div className="mt-6">
          <Notice kind="error" title={message.title}>
            <p>{message.detail}</p>
            {actionData.registrationId && (
              <div className="mt-2">
                <ButtonLink to={`/oshi/${actionData.registrationId}`} variant="outline">
                  登録済みの推しを見る
                </ButtonLink>
              </div>
            )}
          </Notice>
        </div>
      )}
      <Form className="mt-6 flex flex-col gap-6" method="post" noValidate>
        <TextField
          autoComplete="off"
          error={error === 'INVALID_NICKNAME' ? message?.detail : undefined}
          label="推しのニックネーム"
          name="nickname"
          support="1〜30文字。あなただけに表示され、ほかの人には見えません。"
        />
        <TextField
          autoComplete="off"
          error={onUrl && message ? `${message.title}。${message.detail}` : undefined}
          defaultValue={loaderData.url}
          inputMode="url"
          label="YouTubeチャンネルのURL"
          name="url"
          support="例：https://www.youtube.com/@channel"
        />
        <p className="text-std-16N-170">
          チャンネルが削除されると、夜空も閉じて見られなくなります。閉じた夜空は元に戻せません。
        </p>
        <div className="flex flex-col gap-2 md:flex-row-reverse md:justify-between">
          <Button size="lg" type="submit" variant="solid-fill">
            {sending ? '確認しています' : '登録する'}
          </Button>
          <ButtonLink size="lg" to="/home" variant="text">
            一覧に戻る
          </ButtonLink>
        </div>
      </Form>
    </Page>
  );
}
