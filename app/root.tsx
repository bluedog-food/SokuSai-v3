import type { ReactNode } from 'react';
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router';
import type { Route } from './+types/root';
import './app.css';
import { ErrorPage } from './components/error-page.tsx';

// ここに loader を置かないこと。CDN でキャッシュする夜空にログイン情報や
// Set-Cookie が混ざるのを防ぐ（仕様書 8）。

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return isRouteErrorResponse(error) && error.status === 404 ? (
    <ErrorPage title="ページが見つかりません">
      <p>URLが間違っているか、ページがなくなった可能性があります。</p>
    </ErrorPage>
  ) : (
    <ErrorPage title="ページを表示できませんでした">
      <p>時間をおいて、もう一度お試しください。</p>
    </ErrorPage>
  );
}
