import type { ReactNode } from 'react';
import { env } from '../../server/env.ts';
import { Page } from '../components/page.tsx';
import { ExternalLink, TextLink } from '../components/text-link.tsx';
import type { Route } from './+types/privacy';

export const meta: Route.MetaFunction = () => [{ title: 'プライバシーポリシー | SokuSai' }];

export function loader() {
  return { contact: env().CONTACT_EMAIL ?? null };
}

export default function Privacy({ loaderData: { contact } }: Route.ComponentProps) {
  return (
    <Page>
      <h1 className="text-std-28B-150 md:text-std-32B-150">プライバシーポリシー</h1>
      <Section title="保存する情報">
        <ul className="flex list-disc flex-col gap-2 pl-6">
          <li>Googleアカウントのメールアドレスと識別番号。名前、画像、Googleのアクセストークンは保存しません。</li>
          <li>登録した推しのニックネームと記念日、記念日を変更した日</li>
          <li>飛ばした紙飛行機の宛先と日付</li>
          <li>YouTubeチャンネルのIDとhandle（@で始まる名前）</li>
          <li>非公開・再公開の申請の内容と、運営者が行った操作の記録</li>
        </ul>
        <p className="mt-6">
          回数を制限するため、IPアドレスから計算した、元に戻せない値を一時的に保存します。IPアドレスそのものは保存しません。
        </p>
      </Section>
      <Section title="使いみち">
        <p>ログイン、紙飛行機の記録、夜空の表示、不正な利用の防止にだけ使います。広告や分析のための外部サービスは使っていません。</p>
      </Section>
      <Section title="ほかの人に見えるもの">
        <p>夜空には星だけを表示します。だれが飛ばしたか、ニックネーム、紙飛行機の数は、ほかの人には表示しません。</p>
      </Section>
      <Section title="Cookie">
        <p>ログインの状態を保つためにだけ使います。</p>
      </Section>
      <Section title="YouTube API Services">
        <p>
          本サービスは、チャンネルの確認にYouTube API Servicesを利用しています。Googleによる情報の扱いは、
          <ExternalLink href="https://policies.google.com/privacy" rel="noreferrer">
            Googleプライバシーポリシー
          </ExternalLink>
          をご覧ください。
        </p>
        <p className="mt-6">
          保存するのはチャンネルのIDとhandleだけです。定期的に更新し、30日以内に更新できなければ削除します。概要欄は、非公開や再公開の申請で確認コードを探すときにだけ読み、保存しません。
        </p>
      </Section>
      <Section title="削除">
        <ul className="flex list-disc flex-col gap-2 pl-6">
          <li>
            <TextLink to="/settings">アカウントの画面</TextLink>
            から退会すると、メールアドレス、推しの登録、記念日を削除します。飛ばした星は、だれのものか分からない形で残ります。
          </li>
          <li>
            Googleアカウントとの連携は、
            <ExternalLink href="https://myaccount.google.com/connections" rel="noreferrer">
              Googleアカウントの設定
            </ExternalLink>
            からも解除できます。
          </li>
          <li>
            配信者ご本人は、<TextLink to="/about-for-creators">夜空の非公開を申請</TextLink>できます。
          </li>
        </ul>
      </Section>
      <Section title="問い合わせ先">
        {contact ? (
          <ExternalLink href={`mailto:${contact}`}>{contact}</ExternalLink>
        ) : (
          <p className="font-bold">問い合わせ先は準備中です。</p>
        )}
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
