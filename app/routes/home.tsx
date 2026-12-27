import { ButtonLink } from '../components/button.tsx';
import { Page } from '../components/page.tsx';
import { labEnabled } from '../lab.server.ts';
import type { Route } from './+types/home';

export const meta: Route.MetaFunction = () => [
  { title: 'SokuSai' },
  { name: 'description', content: '推しの健康を願って紙飛行機を飛ばすと、推しの夜空に星がひとつ灯ります。' },
];

export function loader() {
  return { lab: labEnabled() };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <Page login>
      <h1 className="text-std-28B-150 md:text-std-45B-140">
        <span className="inline-block">紙飛行機が、</span>
        <span className="inline-block">推しの夜空の</span>
        <span className="inline-block">星になる。</span>
      </h1>
      <p className="mt-6 text-std-16N-170">
        推しの健康を願って紙飛行機を折り、飛ばすと、推しの夜空に星がひとつ灯ります。お休みのあいだも、活動を終えたあとも。メッセージも通知もありません。見ても、見なくても大丈夫な場所です。
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <ButtonLink size="lg" to="/home" variant="solid-fill">
          推しを登録する
        </ButtonLink>
        <ButtonLink size="lg" to="/search" variant="outline">
          夜空をさがす
        </ButtonLink>
        {loaderData.lab && (
          <ButtonLink size="lg" to="/lab/sky" variant="outline">
            夜空の試作を見る
          </ButtonLink>
        )}
      </div>
    </Page>
  );
}
