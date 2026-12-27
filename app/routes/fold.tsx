import { useEffect, useRef, useState } from 'react';
import { useRevalidator } from 'react-router';
import type { ErrorCode } from '../../server/errors.ts';
import { requireUser } from '../../server/auth.ts';
import { db } from '../../server/db/client.ts';
import { getPaper } from '../../server/services/planes.ts';
import { getOshi } from '../../server/services/registrations.ts';
import { ButtonLink } from '../components/button.tsx';
import { Notice } from '../components/notice.tsx';
import { Page } from '../components/page.tsx';
import { SkyStatus } from '../components/sky-status.tsx';
import { Flight } from '../features/flight/flight.tsx';
import { forgetRequestId, obtainRequestId } from '../features/flight/request-id.ts';
import { sendPlane } from '../features/flight/send.ts';
import { Fold } from '../features/fold/fold.tsx';
import { orNotFound, uuidParam } from '../http.server.ts';
import { MESSAGES } from '../messages.ts';
import type { Route } from './+types/fold';

export const meta: Route.MetaFunction = () => [{ title: '紙飛行機を折る | SokuSai' }];

export async function loader({ request, url, params }: Route.LoaderArgs) {
  const user = await requireUser({ request, url });
  const id = uuidParam(params.registrationId);
  const [oshi, paper] = await orNotFound(Promise.all([getOshi(db(), user.id, id), getPaper(db(), user.id, id)]));
  return { ...oshi, ...paper };
}

type Outcome = { special: boolean } | { error: ErrorCode | 'unknown' };

export default function FoldPage({ loaderData }: Route.ComponentProps) {
  const { id, nickname, status, date } = loaderData;
  // 折っている間に午前3時を過ぎても、開いたときの用紙のまま折り続ける
  const [paper] = useState(loaderData.paper);
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const requestId = useRef<string>(undefined);
  const { revalidate } = useRevalidator();
  const error = outcome && 'error' in outcome ? outcome.error : undefined;

  useEffect(() => {
    if (paper === 'used' || paper === 'unavailable') forgetRequestId(sessionStorage, id);
    else requestId.current ??= obtainRequestId(sessionStorage, id, date, () => crypto.randomUUID());
  }, [paper, id, date]);

  async function fly() {
    if (sending || !requestId.current) return;
    setSending(true);
    const result = await sendPlane(id, requestId.current);
    // 開いたあとに非公開や切り離しになった。いまの状態を取り直して、合う案内を出す
    if (result.status === 'failed' && result.code === 'SKY_UNAVAILABLE') await revalidate();
    setSending(false);
    if (result.status === 'flown' || (result.status === 'failed' && result.code === 'ALREADY_FLOWN')) {
      forgetRequestId(sessionStorage, id);
    }
    setOutcome(
      result.status === 'flown'
        ? { special: result.isSpecial }
        : { error: result.status === 'failed' ? result.code : 'unknown' },
    );
  }

  if (outcome && 'special' in outcome) {
    return <Flight skyId={loaderData.skyId} paperChanged={outcome.special !== (paper === 'special')} special={outcome.special} />;
  }

  const used = paper === 'used' || error === 'ALREADY_FLOWN';
  const special = paper === 'special';
  return (
    <Page signedIn>
      <h1 className="break-words text-std-28B-150 md:text-std-32B-150">{nickname}へ</h1>
      {used ? (
        <div className="mt-6">
          <Notice kind="info" title={MESSAGES.ALREADY_FLOWN.title}>
            <p>{MESSAGES.ALREADY_FLOWN.detail}飛ばした紙飛行機は、推しの夜空で星になっています。</p>
          </Notice>
        </div>
      ) : paper === 'unavailable' ? (
        <SkyStatus status={status} />
      ) : error === 'SKY_UNAVAILABLE' && status !== 'open' ? (
        <div className="mt-6">
          <Notice kind="error" title="飛ばせませんでした">
            <SkyStatus status={status} />
          </Notice>
        </div>
      ) : (
        <>
          <p className="mt-2 text-std-16N-170">
            {special ? '今日は記念日です。淡い水色の、特別な用紙が届いています。' : '今日の用紙が届いています。'}
          </p>
          {error && (
            <div className="mt-6">
              <Notice kind="error" title={error === 'unknown' ? '飛ばせたか確認できませんでした' : MESSAGES[error].title}>
                <p>
                  {error === 'unknown'
                    ? '通信の状態を確かめて、もう一度「飛ばす」を押してください。2機飛ぶことはありません。'
                    : MESSAGES[error].detail}
                </p>
                {error === 'UNAUTHENTICATED' && (
                  <div className="mt-2">
                    <ButtonLink to={`/login?next=/oshi/${id}/fold`} variant="outline">
                      ログインする
                    </ButtonLink>
                  </div>
                )}
              </Notice>
            </div>
          )}
          <div className="mt-6">
            <Fold date={date} nickname={nickname} onFly={fly} sending={sending} special={special} />
          </div>
        </>
      )}
      <div className="mt-6">
        <ButtonLink to="/home" variant="text">
          一覧に戻る
        </ButtonLink>
      </div>
    </Page>
  );
}
