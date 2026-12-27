import type { ReactNode } from 'react';
import { Page } from '../components/page.tsx';
import { ExternalLink, TextLink } from '../components/text-link.tsx';
import type { Route } from './+types/terms';

export const meta: Route.MetaFunction = () => [{ title: '利用規約 | SokuSai' }];

export default function Terms() {
  return (
    <Page>
      <h1 className="text-std-28B-150 md:text-std-32B-150">利用規約</h1>
      <p className="mt-6 text-std-16N-170">SokuSai（以下「本サービス」）を利用する方は、この規約に同意したものとみなします。</p>
      <Section title="YouTubeの利用規約">
        <p>
          本サービスは、チャンネルの確認にYouTube API Servicesを利用しています。本サービスを利用する方は、
          <ExternalLink href="https://www.youtube.com/t/terms" rel="noreferrer">
            YouTube利用規約
          </ExternalLink>
          にも同意したものとみなします。
        </p>
      </Section>
      <Section title="サービスの内容">
        <ul className="flex list-disc flex-col gap-2 pl-6">
          <li>本サービスは、ファンが紙飛行機を飛ばし、推しの夜空に星を灯すためのものです。YouTubeや、チャンネルの運営者が提供するものではありません。</li>
          <li>飛ばした紙飛行機を取り消すことや、星だけを削除することはできません。</li>
          <li>
            夜空は、チャンネルが削除されたとき、ご本人の申請があったとき、YouTubeの情報を長く確認できないときなどに、見られなくなるか、新しく飛ばせなくなることがあります。
          </li>
        </ul>
      </Section>
      <Section title="してはいけないこと">
        <ul className="flex list-disc flex-col gap-2 pl-6">
          <li>複数のアカウントや自動化した手段で、紙飛行機を飛ばすこと</li>
          <li>ご本人になりすまして、非公開や再公開を申請すること</li>
          <li>本サービスに過度な負荷をかけること、不正に侵入しようとすること</li>
          <li>配信者やほかの利用者に迷惑をかける目的で利用すること</li>
        </ul>
      </Section>
      <Section title="変更と停止">
        <p>本サービスの内容やこの規約は、変更することがあります。保守や障害のため、予告なく停止することがあります。</p>
      </Section>
      <Section title="個人情報">
        <p>
          個人情報の扱いは、<TextLink to="/privacy">プライバシーポリシー</TextLink>で説明しています。
        </p>
      </Section>
    </Page>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-16">
      <h2 className="text-std-24B-150">{title}</h2>
      <div className="mt-6 text-std-16N-170">{children}</div>
    </section>
  );
}
