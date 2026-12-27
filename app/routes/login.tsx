import { Form, redirect } from 'react-router';
import { safeReturnPath } from '../../domain/return-path.ts';
import { auth, requireSameOrigin } from '../../server/auth.ts';
import { clientKey } from '../../server/client-ip.ts';
import { consume } from '../../server/rate-limit.ts';
import { Button } from '../components/button.tsx';
import { Notice } from '../components/notice.tsx';
import { Page } from '../components/page.tsx';
import { failure, formText } from '../http.server.ts';
import type { Route } from './+types/login';

export const meta: Route.MetaFunction = () => [{ title: 'ログイン | SokuSai' }];

export function loader({ url }: Route.LoaderArgs) {
  const params = url.searchParams;
  return { next: safeReturnPath(params.get('next')), failed: params.has('error') };
}

export async function action({ request }: Route.ActionArgs) {
  requireSameOrigin(request);
  const field = await formText(request);
  try {
    await consume('loginStart', clientKey(request));
  } catch (error) {
    return failure(error);
  }
  const { headers, response } = await auth().api.signInSocial({
    body: { provider: 'google', callbackURL: safeReturnPath(field('next')), disableRedirect: true },
    headers: request.headers,
    returnHeaders: true,
  });
  if (!response.url) throw new Error('ログイン先のURLを取得できませんでした');
  headers.set('Cache-Control', 'private, no-store');
  return redirect(response.url, { headers });
}

export default function Login({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <Page>
      <h1 className="text-std-28B-150 md:text-std-32B-150">ログイン</h1>
      {(loaderData.failed || actionData) && (
        <div className="mt-6">
          <Notice kind="error" title="ログインできませんでした">
            <p>{actionData ? '時間をおいて、もう一度お試しください。' : 'もう一度お試しください。'}</p>
          </Notice>
        </div>
      )}
      <p className="mt-6 text-std-16N-170">
        推しごとに1日1機の紙飛行機を届けるため、Googleアカウントでログインします。Googleから受け取る情報のうち、保存するのはメールアドレスとアカウントの識別番号だけです。
      </p>
      <Form className="mt-6" method="post">
        <input name="next" type="hidden" value={loaderData.next} />
        <Button size="lg" type="submit" variant="solid-fill">
          Googleでログイン
        </Button>
      </Form>
    </Page>
  );
}
