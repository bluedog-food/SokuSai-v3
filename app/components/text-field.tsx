// デジタル庁デザインシステムのコードスニペット（MIT License, Copyright (c) デジタル庁）を
// もとに加工。ライセンス全文は THIRD_PARTY_NOTICES.md を参照。
import { type ComponentProps, useEffect, useId, useRef } from 'react';

type Props = Omit<ComponentProps<'input'>, 'className' | 'id' | 'placeholder' | 'required' | 'ref'> & {
  label: string;
  support: string;
  error?: string;
};

/** 上から、ラベル、サポートテキスト、入力欄、エラーの順に置く必須の入力欄 */
export function TextField({ label, support, error, ...rest }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (error) input.current?.focus();
  }, [error]);
  return (
    <div className="flex flex-col gap-2">
      <label className="text-std-16B-170" htmlFor={id}>
        {label}
        <span className="ml-2 text-std-16N-170 text-error-2">※必須</span>
      </label>
      <p className="text-std-16N-170 text-solid-gray-700" id={`${id}-support`}>
        {support}
      </p>
      <input
        aria-describedby={`${id}-support${error ? ` ${id}-error` : ''}`}
        aria-invalid={error ? true : undefined}
        aria-required
        className="h-14 w-full rounded-8 border border-solid-gray-600 bg-white px-4 py-3 text-oln-16N-100 text-solid-gray-800 hover:border-black focus:outline-4 focus:outline-black focus:outline-offset-[calc(2/16*1rem)] focus:ring-[calc(2/16*1rem)] focus:ring-yellow-300 aria-[invalid=true]:border-error-1"
        id={id}
        ref={input}
        {...rest}
      />
      {error && (
        <p className="text-std-16N-170 text-error-1" id={`${id}-error`}>
          ＊{error}
        </p>
      )}
    </div>
  );
}
