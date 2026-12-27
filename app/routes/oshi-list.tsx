import { skyPath } from '../../domain/sky-path.ts';
import { requireUser } from '../../server/auth.ts';
import { db } from '../../server/db/client.ts';
import { listOshi, REGISTRATION_LIMIT } from '../../server/services/registrations.ts';
import { ButtonLink } from '../components/button.tsx';
import { Page } from '../components/page.tsx';
import { SkyStatus } from '../components/sky-status.tsx';
import { TextLink } from '../components/text-link.tsx';
import type { Route } from './+types/oshi-list';

export const meta: Route.MetaFunction = () => [{ title: '推しの一覧 | SokuSai' }];

const PAPER = {
  normal: '今日の用紙が届いています。',
  special: '今日は記念日です。特別な用紙が届いています。',
  used: '今日はもう飛ばしました。新しい用紙は、午前3時に届きます。',
} as const;

export async function loader({ request, url }: Route.LoaderArgs) {
  const user = await requireUser({ request, url });
  const oshi = await listOshi(db(), user.id);
  return { oshi, full: oshi.length >= REGISTRATION_LIMIT };
}

export default function OshiList({ loaderData: { oshi, full } }: Route.ComponentProps) {
  return (
    <Page signedIn>
      <h1 className="text-std-28B-150 md:text-std-32B-150">推しの一覧</h1>
      {oshi.length === 0 ? (
        <p className="mt-6 text-std-16N-170">
          まだ推しが登録されていません。YouTubeチャンネルのURLを用意して、最初の推しを登録しましょう。
        </p>
      ) : (
        <ul className="mt-6 flex flex-col gap-6">
          {oshi.map((item) => (
            <li className="rounded-16 border border-solid-gray-420 p-6" key={item.id}>
              <h2 className="break-words text-std-20B-150">{item.nickname}</h2>
              <SkyStatus status={item.status} />
              {item.paper !== 'unavailable' && <p className="mt-2 text-std-16N-170">{PAPER[item.paper]}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {(item.paper === 'normal' || item.paper === 'special') && (
                  <ButtonLink aria-label={`${item.nickname}への紙飛行機を折る`} to={`/oshi/${item.id}/fold`} variant="outline">
                    紙飛行機を折る
                  </ButtonLink>
                )}
                {(item.status === 'open' || item.status === 'detached') && (
                  <ButtonLink aria-label={`${item.nickname}の夜空を見る`} to={skyPath(item.skyId)} variant="outline">
                    夜空を見る
                  </ButtonLink>
                )}
                <ButtonLink aria-label={`${item.nickname}の設定`} to={`/oshi/${item.id}`} variant="text">
                  設定
                </ButtonLink>
                {/* 解除の前に説明を読めるよう、設定画面の解除欄へ移る。読み上げの位置も移すため、ページごと開く */}
                <TextLink aria-label={`${item.nickname}の登録を解除`} reloadDocument to={`/oshi/${item.id}#unregister`}>
                  登録を解除
                </TextLink>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        {full ? (
          <p className="text-std-16N-170">
            登録できる推しは10件までです。別の推しを登録するには、上の一覧から登録を1件解除してください。
          </p>
        ) : (
          <ButtonLink size="lg" to="/oshi/new" variant="solid-fill">
            推しを登録する
          </ButtonLink>
        )}
      </div>
    </Page>
  );
}
