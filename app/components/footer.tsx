import { TextLink } from './text-link.tsx';

/** 規約とプライバシーへのリンクは、全画面に置く（仕様書 8.1） */
export function Footer() {
  return (
    <footer className="border-t border-solid-gray-420 bg-white px-4 py-2 md:px-8">
      <nav aria-label="サービスの情報" className="flex flex-wrap gap-x-6 text-std-16N-170">
        <TextLink to="/about-for-creators">配信者ご本人・事務所の方へ</TextLink>
        <TextLink to="/terms">利用規約</TextLink>
        <TextLink to="/privacy">プライバシーポリシー</TextLink>
      </nav>
    </footer>
  );
}
