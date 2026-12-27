import { Form, redirect, useNavigation } from 'react-router';
import { requireSameOrigin } from '../../server/auth.ts';
import { clientKey } from '../../server/client-ip.ts';
import { db } from '../../server/db/client.ts';
import { AppError } from '../../server/errors.ts';
import { consume } from '../../server/rate-limit.ts';
import { createRequest } from '../../server/services/visibility.ts';
import { Button } from '../components/button.tsx';
import { Notice } from '../components/notice.tsx';
import { Page } from '../components/page.tsx';
import { TextField } from '../components/text-field.tsx';
import { TextLink } from '../components/text-link.tsx';
import { failure, formText } from '../http.server.ts';
import { MESSAGES } from '../messages.ts';
import type { Route } from './+types/visibility-new';

export const meta: Route.MetaFunction = () => [{ title: '非公開・再公開の申請 | SokuSai' }];

export function loader({ url }: Route.LoaderArgs) {
  return { kind: url.searchParams.get('kind') === 'reopen' ? ('reopen' as const) : ('hide' as const) };
}

export async function action({ request }: Route.ActionArgs) {
  requireSameOrigin(request);
  const field = await formText(request);
  const kind = field('kind');
  try {
    if (kind !== 'hide' && kind !== 'reopen') throw new AppError('INVALID_REQUEST');
    await consume('requestCreate', clientKey(request));
    return redirect(`/visibility/${await createRequest(db(), { kind, url: field('url') })}`);
  } catch (error) {
    return failure(error);
  }
}

const KINDS = [
  { value: 'hide', label: '夜空を非公開にする' },
  { value: 'reopen', label: '非公開の夜空を、もう一度公開する' },
];

export default function VisibilityNew({ loaderData, actionData }: Route.ComponentProps) {
  const sending = useNavigation().state !== 'idle';
  const error = actionData?.error;
  const onUrl = error === 'INVALID_URL' || error === 'CHANNEL_NOT_FOUND';
  const message = error && MESSAGES[error];
  return (
    <Page>
      <h1 className="text-std-28B-150 md:text-std-32B-150">非公開・再公開の申請</h1>
      <p className="mt-6 text-std-16N-170">
        チャンネルのご本人であることを、概要欄に載せる確認コードで確かめます。ログインはいりません。まだ夜空がないチャンネルも、先に非公開にできます。
      </p>
      <p className="mt-2 text-std-16N-170">
        <TextLink to="/about-for-creators">非公開にすると何が残るかを確認する</TextLink>
      </p>
      {message && !onUrl && (
        <div className="mt-6">
          <Notice kind="error" title={message.title}>
            <p>{error === 'YOUTUBE_UNAVAILABLE' ? '時間をおいて、もう一度お試しください。' : message.detail}</p>
          </Notice>
        </div>
      )}
      <Form className="mt-6 flex flex-col gap-6" method="post" noValidate>
        <fieldset>
          <legend className="text-std-16B-170">申請の内容</legend>
          {KINDS.map(({ value, label }) => (
            <label className="flex min-h-11 items-center gap-2 text-std-16N-170" key={value}>
              <input
                className="size-6 shrink-0 accent-key-900 focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-[calc(2/16*1rem)] focus-visible:ring-[calc(2/16*1rem)] focus-visible:ring-yellow-300"
                defaultChecked={value === loaderData.kind}
                name="kind"
                type="radio"
                value={value}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <TextField
          autoComplete="off"
          error={onUrl && message ? `${message.title}。${message.detail}` : undefined}
          inputMode="url"
          label="YouTubeチャンネルのURL"
          name="url"
          support="例：https://www.youtube.com/@channel"
        />
        <Button size="lg" type="submit" variant="solid-fill">
          {sending ? '確認しています' : '確認コードを受け取る'}
        </Button>
      </Form>
    </Page>
  );
}
