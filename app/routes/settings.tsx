import { Form, redirect } from 'react-router';
import { auth, deleteAccount, isFreshLogin, requireSameOrigin, requireUser } from '../../server/auth.ts';
import { db } from '../../server/db/client.ts';
import { Button, ButtonLink } from '../components/button.tsx';
import { Notice } from '../components/notice.tsx';
import { Page } from '../components/page.tsx';
import { formText } from '../http.server.ts';
import type { Route } from './+types/settings';

export const meta: Route.MetaFunction = () => [{ title: 'アカウント | SokuSai' }];

export async function loader({ request, url }: Route.LoaderArgs) {
  const user = await requireUser({ request, url });
  return { fresh: isFreshLogin(user.loggedInAt) };
}

export async function action({ request, url }: Route.ActionArgs) {
  requireSameOrigin(request);
  const user = await requireUser({ request, url });
  const field = await formText(request);
  const deleting = field('intent') === 'delete';
  if (deleting && field('understood') !== 'yes') return { unconfirmed: true };
  // 画面を開いたまま時間がたった場合は、loaderの再実行で再ログインの案内に変わる
  if (deleting && !isFreshLogin(user.loggedInAt)) return { unconfirmed: false };
  const { headers } = await auth().api.signOut({ headers: request.headers, returnHeaders: true });
  if (deleting) await deleteAccount(db(), user.id);
  headers.set('Cache-Control', 'private, no-store');
  return redirect('/', { headers });
}

export default function Settings({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <Page signedIn>
      <h1 className="text-std-28B-150 md:text-std-32B-150">アカウント</h1>
      <Form className="mt-6" method="post">
        <Button name="intent" type="submit" value="logout" variant="outline">
          ログアウト
        </Button>
      </Form>
      <section className="mt-16">
        <h2 className="text-std-24B-150">退会</h2>
        <ul className="mt-6 flex list-disc flex-col gap-2 pl-6 text-std-16N-170">
          <li>メールアドレス、推しの登録、記念日を削除します。元には戻せません。</li>
          <li>飛ばした星は、誰のものか分からない形で夜空に残ります。</li>
          <li>退会後は、あなたの星を見分けることも、星だけを削除することもできません。</li>
        </ul>
        {loaderData.fresh ? (
          <Form className="mt-6 flex flex-col gap-6" method="post">
            {actionData?.unconfirmed && (
              <Notice kind="error" title="退会していません">
                <p>内容を確認し、チェックを入れてから、もう一度押してください。</p>
              </Notice>
            )}
            <label className="flex min-h-11 items-center gap-2 text-std-16N-170">
              <input
                className="size-6 accent-key-900 focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-[calc(2/16*1rem)] focus-visible:ring-[calc(2/16*1rem)] focus-visible:ring-yellow-300"
                name="understood"
                type="checkbox"
                value="yes"
              />
              上の内容を確認しました
            </label>
            <Button name="intent" type="submit" value="delete" variant="outline">
              退会する
            </Button>
          </Form>
        ) : (
          <div className="mt-6">
            <p className="text-std-16N-170">ご本人であることを確かめるため、退会の前にもう一度ログインしてください。</p>
            <div className="mt-6">
              <ButtonLink to="/login?next=/settings" variant="outline">
                ログインし直す
              </ButtonLink>
            </div>
          </div>
        )}
      </section>
    </Page>
  );
}
