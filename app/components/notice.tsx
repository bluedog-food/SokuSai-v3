import type { ReactNode } from 'react';

/** 色だけに頼らず、見出しの文でも種類が分かるようにする */
export function Notice({ kind, title, children }: { kind: 'error' | 'info'; title: string; children?: ReactNode }) {
  return (
    <div
      className={`rounded-8 border-2 bg-white p-6 text-std-16N-170 ${kind === 'error' ? 'border-error-1' : 'border-key-900'}`}
      role={kind === 'error' ? 'alert' : undefined}
    >
      <p className="font-bold">{title}</p>
      {children}
    </div>
  );
}
