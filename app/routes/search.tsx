import { Form, redirect, useNavigation } from 'react-router';
import { requireSameOrigin } from '../../server/auth.ts';
import { clientKey } from '../../server/client-ip.ts';
import { db } from '../../server/db/client.ts';
import { consume } from '../../server/rate-limit.ts';
import { searchSky } from '../../server/services/search.ts';
import { Button, ButtonLink } from '../components/button.tsx';
import { Notice } from '../components/notice.tsx';
import { Page } from '../components/page.tsx';
import { TextField } from '../components/text-field.tsx';
import { failure, formText } from '../http.server.ts';
import { MESSAGES } from '../messages.ts';
import type { Route } from './+types/search';

export const meta: Route.MetaFunction = () => [{ title: '夜空をさがす | SokuSai' }];

export async function action({ request }: Route.ActionArgs) {
  requireSameOrigin(request);
  const url = (await formText(request))('url');
  try {
    const key = clientKey(request);
    await consume('searchMinute', key);
    await consume('searchDay', key);
    const found = await searchSky(db(), url);
    if (found.result === 'found') return redirect(found.path);
    return { result: found.result, url };
  } catch (error) {
    return failure(error);
  }
}

export default function Search({ actionData }: Route.ComponentProps) {
  const sending = useNavigation().state !== 'idle';
  const error = actionData && 'error' in actionData ? actionData.error : undefined;
  const outcome = actionData && 'result' in actionData ? actionData : undefined;
  const onUrl = error === 'INVALID_URL' || error === 'CHANNEL_NOT_FOUND';
  const message = error && MESSAGES[error];
  return (
    <Page>
      <h1 className="text-std-28B-150 md:text-std-32B-150">夜空をさがす</h1>
      <p className="mt-6 text-std-16N-170">YouTubeチャンネルのURLから、紙飛行機が届いている夜空を探します。</p>
      {message && !onUrl && (
        <div className="mt-6">
          <Notice kind="error" title={error === 'YOUTUBE_UNAVAILABLE' ? 'いまは検索できません' : message.title}>
            <p>時間をおいて、もう一度お試しください。</p>
          </Notice>
        </div>
      )}
      {outcome && (
        <div className="mt-6" role="status">
          {outcome.result === 'empty' ? (
            <Notice kind="info" title="まだ紙飛行機は届いていません">
              <p>この推しの夜空に、最初の星を灯せます。</p>
              <div className="mt-6">
                <ButtonLink to={`/oshi/new?url=${encodeURIComponent(outcome.url)}`} variant="outline">
                  一番乗りで紙飛行機を飛ばしに行く
                </ButtonLink>
              </div>
            </Notice>
          ) : (
            <Notice kind="info" title="この夜空は見られません" />
          )}
        </div>
      )}
      <Form className="mt-6 flex flex-col gap-6" method="post" noValidate>
        <TextField
          autoComplete="off"
          error={onUrl && message ? `${message.title}。${message.detail}` : undefined}
          inputMode="url"
          label="YouTubeチャンネルのURL"
          name="url"
          support="例：https://www.youtube.com/@channel"
        />
        <Button size="lg" type="submit" variant="solid-fill">
          {sending ? '探しています' : '探す'}
        </Button>
      </Form>
    </Page>
  );
}
