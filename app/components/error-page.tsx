import type { ReactNode } from 'react';
import { Page } from './page.tsx';

export function ErrorPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Page>
      <title>{`${title} | SokuSai`}</title>
      <h1 className="text-std-28B-150 md:text-std-32B-150">{title}</h1>
      <div className="mt-6 text-std-16N-170">{children}</div>
    </Page>
  );
}
