import { shareTexts } from '../../domain/share-text.ts';
import { env } from '../../server/env.ts';
import { ButtonLink } from '../components/button.tsx';
import { CopyText } from '../components/copy-text.tsx';
import { HiddenNotes } from '../components/hidden-notes.tsx';
import { Page } from '../components/page.tsx';
import { ExternalLink } from '../components/text-link.tsx';
import type { Route } from './+types/about-for-creators';

export const meta: Route.MetaFunction = () => [{ title: '配信者ご本人・事務所の方へ | SokuSai' }];

export function loader() {
  return { contact: env().CONTACT_EMAIL ?? null };
}

export default function AboutForCreators({ loaderData: { contact } }: Route.ComponentProps) {
  return (
    <Page>
      <h1 className="text-std-28B-150 md:text-std-32B-150">配信者ご本人・事務所の方へ</h1>
      <p className="mt-6 text-std-16N-170">
        SokuSaiは、ファンが健康を願って紙飛行機を飛ばすと、推しの夜空に星がひとつ灯るサービスです。お休みのあいだも、活動を終えたあとも、想ってくれている人がいることを、好きなときに眺められます。
      </p>
      <ul className="mt-6 flex list-disc flex-col gap-2 pl-6 text-std-16N-170">
        <li>ご本人の登録、ログイン、返信はいりません。通知やメールも届きません。</li>
        <li>ファンからのメッセージ、ニックネーム、紙飛行機の数は表示しません。</li>
        <li>SokuSaiは個人のファン活動のためのサービスで、チャンネルの公式のものではありません。</li>
      </ul>
      <section className="mt-16">
        <h2 className="text-std-24B-150">夜空を非公開にする</h2>
        <p className="mt-6 text-std-16N-170">
          ご本人が望めば、理由を問わず夜空を非公開にできます。チャンネルの概要欄に確認コードを載せて、ご本人であることを確かめます。まだ夜空がなくても申請できます。
        </p>
        <HiddenNotes />
        <div className="mt-6">
          <ButtonLink size="lg" to="/visibility/new" variant="solid-fill">
            非公開・再公開を申請する
          </ButtonLink>
        </div>
      </section>
      <section className="mt-16">
        <h2 className="text-std-24B-150">問い合わせ先</h2>
        <p className="mt-6 text-std-16N-170">
          概要欄を編集できない場合や、申請で解決しない場合は、個別に確認して対応します。夜空かチャンネルのURLを添えてご連絡ください。
        </p>
        {contact ? (
          <p className="mt-2 text-std-16N-170">
            <ExternalLink href={`mailto:${contact}`}>{contact}</ExternalLink>
          </p>
        ) : (
          <p className="mt-2 text-std-16B-170">問い合わせ先は準備中です。</p>
        )}
      </section>
      <section className="mt-16">
        <h2 className="text-std-24B-150">案内文の例</h2>
        <p className="mt-6 text-std-16N-170">
          休止や卒業のお知らせに、よろしければお使いください。{'{固定URL}'}は、夜空のURLに置き換えてください。
        </p>
        <div className="mt-6 flex flex-col gap-6">
          {shareTexts('{固定URL}').map((item) => (
            <CopyText key={item.label} {...item} />
          ))}
        </div>
      </section>
    </Page>
  );
}
