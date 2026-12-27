import { Form, redirect } from 'react-router';
import { shareTexts } from '../../domain/share-text.ts';
import { cardPath, skyPath } from '../../domain/sky-path.ts';
import { parseMonthDay } from '../../domain/anniversary.ts';
import { requireSameOrigin, requireUser } from '../../server/auth.ts';
import { db } from '../../server/db/client.ts';
import { env } from '../../server/env.ts';
import { AppError } from '../../server/errors.ts';
import {
  addAnniversary,
  changeAnniversary,
  listAnniversaries,
  removeAnniversary,
} from '../../server/services/anniversaries.ts';
import { getOshi, renameOshi, unregisterOshi } from '../../server/services/registrations.ts';
import { AnniversarySection } from '../components/anniversary-section.tsx';
import { Button, ButtonLink } from '../components/button.tsx';
import { CopyText } from '../components/copy-text.tsx';
import { Notice } from '../components/notice.tsx';
import { Page } from '../components/page.tsx';
import { SkyStatus } from '../components/sky-status.tsx';
import { TextField } from '../components/text-field.tsx';
import { ExternalLink } from '../components/text-link.tsx';
import { failure, formText, orNotFound, uuidParam } from '../http.server.ts';
import { MESSAGES } from '../messages.ts';
import type { Route } from './+types/oshi-settings';

export const meta: Route.MetaFunction = () => [{ title: '推しの設定 | SokuSai' }];

export async function loader({ request, url, params }: Route.LoaderArgs) {
  const user = await requireUser({ request, url });
  const id = uuidParam(params.registrationId);
  const [oshi, anniversaries] = await orNotFound(
    Promise.all([getOshi(db(), user.id, id), listAnniversaries(db(), user.id, id)]),
  );
  return { ...oshi, anniversaries, skyUrl: env().APP_URL + skyPath(oshi.skyId) };
}

/** 枠の番号として正しくなければ、どの枠にも一致しない値にする */
const slotOf = (value: string) => (/^[1-3]$/.test(value) ? Number(value) : 0);

export async function action({ request, url, params }: Route.ActionArgs) {
  requireSameOrigin(request);
  const user = await requireUser({ request, url });
  const id = uuidParam(params.registrationId);
  const field = await formText(request);
  try {
    if (field('intent') === 'unregister') {
      await unregisterOshi(db(), user.id, id);
      return redirect('/home');
    }
    if (field('intent') === 'remove-anniversary') {
      await removeAnniversary(db(), user.id, id, slotOf(field('slot')));
      return { done: '記念日を削除しました' };
    }
    if (field('intent') === 'add-anniversary' || field('intent') === 'change-anniversary') {
      const date = parseMonthDay(field('month'), field('day'));
      if (!date) throw new AppError('INVALID_ANNIVERSARY');
      if (field('intent') === 'add-anniversary') await addAnniversary(db(), user.id, id, date);
      else await changeAnniversary(db(), user.id, id, slotOf(field('slot')), date);
      return { done: '記念日を登録しました。明日から有効になります' };
    }
    await renameOshi(db(), user.id, id, field('nickname'));
    return { done: 'ニックネームを変更しました' };
  } catch (error) {
    return failure(error);
  }
}

export default function OshiSettings({ loaderData: oshi, actionData }: Route.ComponentProps) {
  const error = actionData && 'error' in actionData ? actionData.error : undefined;
  const done = actionData && 'done' in actionData ? actionData.done : undefined;
  return (
    <Page signedIn>
      <h1 className="break-words text-std-28B-150 md:text-std-32B-150">{oshi.nickname}の設定</h1>
      <SkyStatus status={oshi.status} />
      {done && (
        <div className="mt-6" role="status">
          <Notice kind="info" title={done} />
        </div>
      )}
      {error && error !== 'INVALID_NICKNAME' && (
        <div className="mt-6">
          <Notice kind="error" title={MESSAGES[error].title}>
            <p>{MESSAGES[error].detail}</p>
          </Notice>
        </div>
      )}
      <Form className="mt-6 flex flex-col gap-6" method="post" noValidate>
        <TextField
          autoComplete="off"
          defaultValue={oshi.nickname}
          error={error === 'INVALID_NICKNAME' ? MESSAGES[error].detail : undefined}
          key={oshi.id}
          label="推しのニックネーム"
          name="nickname"
          support="1〜30文字。あなただけに表示され、ほかの人には見えません。"
        />
        <Button name="intent" size="lg" type="submit" value="rename" variant="solid-fill">
          変更する
        </Button>
      </Form>
      <AnniversarySection {...oshi.anniversaries} />
      {(oshi.status === 'open' || oshi.status === 'detached') && (
        <section className="mt-16">
          <h2 className="text-std-24B-150">夜空を共有する</h2>
          <p className="mt-6 text-std-16N-170">
            URLをSNSに貼ると、夜空の画像が付いたカードで表示されます。推しのニックネームは載りません。
          </p>
          <p className="mt-2 text-std-16N-170">
            <ExternalLink href={cardPath(oshi.skyId)} rel="noreferrer" target="_blank">
              カードの画像を見る（新しいタブ）
            </ExternalLink>
          </p>
          <div className="mt-6 flex flex-col gap-6">
            <CopyText label="夜空のURL" text={oshi.skyUrl} />
            {shareTexts(oshi.skyUrl).map((item) => (
              <CopyText key={item.label} {...item} />
            ))}
          </div>
        </section>
      )}
      <section className="mt-16" id="unregister">
        <h2 className="text-std-24B-150">登録の解除</h2>
        <p className="mt-6 text-std-16N-170">
          解除しても、これまでに飛ばした星は夜空に残ります。もう一度登録すれば、また飛ばせます。記念日と、次に変更できる日は、そのまま引き継がれます。
        </p>
        <Form className="mt-6" method="post">
          <Button name="intent" type="submit" value="unregister" variant="outline">
            登録を解除する
          </Button>
        </Form>
      </section>
      <div className="mt-16">
        <ButtonLink to="/home" variant="text">
          一覧に戻る
        </ButtonLink>
      </div>
    </Page>
  );
}
