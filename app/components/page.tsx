import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { Footer } from './footer.tsx';

const focus =
  'focus-visible:rounded-4 focus-visible:bg-yellow-300 focus-visible:text-black focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-[calc(2/16*1rem)] focus-visible:ring-[calc(2/16*1rem)] focus-visible:ring-yellow-300';

const MENU = [
  { to: '/home', label: '推しの一覧' },
  { to: '/settings', label: 'アカウント' },
];

/** 夜空以外の画面に共通の枠。余白は 8 / 24 / 64px の3段階だけを使う。 */
export function Page({ children, signedIn, login }: { children: ReactNode; signedIn?: boolean; login?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        className={`sr-only text-std-16N-170 focus:not-sr-only focus:p-2 ${focus}`}
        href="#main"
      >
        本文へ移動
      </a>
      <header className="flex flex-wrap items-center justify-between gap-x-6 border-b border-solid-gray-420 px-4 py-2 md:px-8">
        <Link className={`inline-flex min-h-11 items-center text-std-20B-150 ${focus}`} to="/">
          SokuSai
        </Link>
        {signedIn && (
          <nav aria-label="メインメニュー" className="flex gap-6">
            {MENU.map(({ to, label }) => (
              <NavLink
                className={`inline-flex min-h-11 items-center text-std-16N-170 hover:underline aria-[current]:font-bold aria-[current]:underline ${focus}`}
                key={to}
                to={to}
              >
                {label}
              </NavLink>
            ))}
          </nav>
        )}
        {/* ログイン済みなら一覧が開き、そうでなければログイン画面へ移る */}
        {login && (
          <Link className={`inline-flex min-h-11 items-center text-std-16N-170 hover:underline ${focus}`} to="/home">
            ログイン
          </Link>
        )}
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-16 md:px-8" id="main" tabIndex={-1}>
        {children}
      </main>
      <Footer />
    </div>
  );
}
