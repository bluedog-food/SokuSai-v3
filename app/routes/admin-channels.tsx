import { Form, redirect } from 'react-router';
import { skyPath } from '../../domain/sky-path.ts';
import { requireOperator, requireSameOrigin } from '../../server/auth.ts';
import { db } from '../../server/db/client.ts';
import { AppError } from '../../server/errors.ts';
import {
  findSkyId,
  getClosurePause,
  getSkyForOperator,
  OPERATOR_ACTIONS,
  type OperatorAction,
  operate,
  resumeClosures,
} from '../../server/services/operators.ts';
import { Button } from '../components/button.tsx';
import { Notice } from '../components/notice.tsx';
import { Page } from '../components/page.tsx';
import { TextField } from '../components/text-field.tsx';
import { ExternalLink, TextLink } from '../components/text-link.tsx';
import { failure, formText, isUuid } from '../http.server.ts';
import { MESSAGES } from '../messages.ts';
import type { Route } from './+types/admin-channels';

export const meta: Route.MetaFunction = () => [{ title: '夜空の管理 | SokuSai' }];

const adminPath = (skyId: string) => `/admin/channels?sky=${skyId}`;

export async function loader({ request, url }: Route.LoaderArgs) {
  await requireOperator({ request, url });
  const id = url.searchParams.get('sky') ?? '';
  const [sky, pause] = await Promise.all([isUuid(id) ? getSkyForOperator(db(), id) : null, getClosurePause(db())]);
  return { sky, pause };
}

const isAction = (value: string): value is OperatorAction => OPERATOR_ACTIONS.some((action) => action === value);

export async function action({ request, url }: Route.ActionArgs) {
  requireSameOrigin(request);
  const operator = await requireOperator({ request, url });
  const field = await formText(request);
  const intent = field('intent');
  try {
    if (intent === 'find') {
      // 入力したURLはhandleを含むため、アドレス欄や履歴に残るクエリには入れない
      const id = await findSkyId(db(), field('target'));
      return id ? redirect(adminPath(id)) : { missing: true };
    }
    if (intent === 'resume') {
      await resumeClosures(db(), operator.id, field('reason'));
      return redirect('/admin/channels');
    }
    const skyId = field('skyId');
    if (!isAction(intent) || !isUuid(skyId)) throw new AppError('INVALID_REQUEST');
    await operate(db(), operator.id, { skyId, action: intent, reason: field('reason') });
    return redirect(adminPath(skyId));
  } catch (error) {
    return failure(error);
  }
}

const STATUS = { open: '公開中', hidden: '非公開', closed: '閉鎖', detached: '切り離し済み' } as const;
const HIDDEN_BY = { owner: '本人の申請', operator: '運営者' } as const;
const ACTION: Record<OperatorAction, string> = { hide: '非公開にする', reopen: '再公開する', close: '停止して閉じる' };

const format = (date: Date) =>
  new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'medium', timeStyle: 'short' }).format(date);

export default function AdminChannels({ loaderData: { sky, pause }, actionData }: Route.ComponentProps) {
  const error = actionData && 'error' in actionData ? actionData.error : undefined;
  const missing = actionData && 'missing' in actionData;
  return (
    <Page signedIn>
      <h1 className="text-std-28B-150 md:text-std-32B-150">夜空の管理</h1>
      {error && (
        <div className="mt-6">
          <Notice kind="error" title={MESSAGES[error].title}>
            <p>
              {error === 'YOUTUBE_UNAVAILABLE'
                ? '夜空の固定URLかUUIDなら、YouTubeを使わずに探せます。'
                : MESSAGES[error].detail}
            </p>
          </Notice>
        </div>
      )}
      {missing && (
        <div className="mt-6" role="status">
          <Notice kind="info" title="夜空がありません" />
        </div>
      )}
      {pause && (
        <section className="mt-6 rounded-16 border-2 border-error-1 p-6">
          <h2 className="text-std-24B-150">閉鎖を停止しています</h2>
          <p className="mt-2 text-std-16N-170">
            {format(pause.pausedAt)}に、「見つからない」による閉鎖が1日の上限に達しました。候補は{pause.total}
            件です。YouTube側の異常でないかを確かめてください。停止中も、29日の期限による処理は続きます。
          </p>
          <ul className="mt-6 list-disc pl-6 text-std-16N-170">
            {pause.candidates.map((candidate) => (
              <li key={candidate.id}>
                <TextLink to={adminPath(candidate.id)}>{candidate.id.slice(0, 8)}</TextLink>（最終更新{' '}
                {format(candidate.refreshedAt)}）
              </li>
            ))}
          </ul>
          <Form className="mt-6 flex flex-col gap-6" method="post" noValidate>
            <TextField
              autoComplete="off"
              label="再開する理由"
              name="reason"
              support="候補をもう一度確認し、それでも見つからない夜空だけを閉じます。閉じた夜空は元に戻せません。"
            />
            <Button name="intent" type="submit" value="resume" variant="outline">
              閉鎖を再開する
            </Button>
          </Form>
        </section>
      )}
      <Form className="mt-6 flex flex-col gap-6" method="post" noValidate>
        <TextField
          autoComplete="off"
          error={error === 'INVALID_URL' ? MESSAGES[error].detail : undefined}
          label="チャンネルか夜空のURL"
          name="target"
          support="YouTubeチャンネルのURL、夜空の固定URL、UUIDのどれかを入力してください。"
        />
        <Button name="intent" type="submit" value="find" variant="solid-fill">
          探す
        </Button>
      </Form>
      {sky && (
        <section className="mt-16">
          <h2 className="text-std-24B-150">この夜空の状態</h2>
          <dl className="mt-6 grid gap-x-6 gap-y-2 text-std-16N-170 md:grid-cols-[auto_1fr]">
            <dt className="font-bold">状態</dt>
            <dd>
              {STATUS[sky.status]}
              {sky.hiddenBy && `（${HIDDEN_BY[sky.hiddenBy]}）`}
            </dd>
            <dt className="font-bold">夜空</dt>
            <dd className="break-all">
              <TextLink to={skyPath(sky.id)}>{sky.id}</TextLink>
            </dd>
            {sky.youtubeChannelId && (
              <>
                <dt className="font-bold">チャンネル</dt>
                <dd>
                  <ExternalLink
                    href={`https://www.youtube.com/channel/${sky.youtubeChannelId}`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    YouTubeで確認する（新しいタブ）
                  </ExternalLink>
                </dd>
              </>
            )}
            <dt className="font-bold">最終更新</dt>
            <dd>{format(sky.refreshedAt)}</dd>
            <dt className="font-bold">見つからない日数</dt>
            <dd>{sky.missingCount}日</dd>
          </dl>
          {sky.actions.length > 0 && (
            <Form className="mt-6 flex flex-col gap-6" key={sky.history.length} method="post" noValidate>
              <input name="skyId" type="hidden" value={sky.id} />
              <TextField
                autoComplete="off"
                error={error === 'INVALID_REASON' ? MESSAGES[error].detail : undefined}
                label="操作の理由"
                name="reason"
                support="記録に残ります。チャンネル名、handle、個人名は書かないでください。"
              />
              {sky.actions.includes('close') && (
                <p className="text-std-16B-170">閉じた夜空は、元に戻せません。</p>
              )}
              <div className="flex flex-wrap gap-2">
                {sky.actions.map((name) => (
                  <Button key={name} name="intent" type="submit" value={name} variant="outline">
                    {name === 'hide' && sky.hiddenBy ? '運営者の非公開に切り替える' : ACTION[name]}
                  </Button>
                ))}
              </div>
            </Form>
          )}
          <h3 className="mt-6 text-std-20B-150">操作の記録</h3>
          {sky.history.length === 0 ? (
            <p className="mt-2 text-std-16N-170">まだありません。</p>
          ) : (
            <ul className="mt-2 flex list-disc flex-col gap-2 pl-6 text-std-16N-170">
              {sky.history.map((item) => (
                <li className="break-words" key={item.id}>
                  {format(item.createdAt)}　{ACTION[item.action]}：{item.reason}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </Page>
  );
}
