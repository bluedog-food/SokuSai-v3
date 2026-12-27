// デジタル庁デザインシステムのコードスニペット（MIT License, Copyright (c) デジタル庁）を
// もとに加工。ライセンス全文は THIRD_PARTY_NOTICES.md を参照。
import type { ComponentProps } from 'react';
import { Link } from 'react-router';

type Variant = 'solid-fill' | 'outline' | 'text';
type Size = 'lg' | 'md';

const base =
  'flex w-fit max-w-full items-center justify-center underline-offset-[calc(3/16*1rem)] ' +
  'focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-[calc(2/16*1rem)] ' +
  'focus-visible:ring-[calc(2/16*1rem)] focus-visible:ring-yellow-300';

const variants: Record<Variant, string> = {
  'solid-fill':
    'border-4 border-double border-transparent bg-key-900 text-white hover:bg-key-1000 hover:underline active:bg-key-1200 active:underline',
  outline:
    'border border-current bg-white text-key-900 hover:bg-key-200 hover:text-key-1000 hover:underline active:bg-key-300 active:text-key-1200 active:underline aria-[current]:bg-key-100 aria-[current]:font-bold',
  text: 'text-key-900 underline hover:bg-key-50 hover:text-key-1000 hover:decoration-[calc(3/16*1rem)] active:bg-key-100 active:text-key-1200 focus-visible:bg-yellow-300',
};

const sizes: Record<Size, string> = {
  lg: 'min-h-14 min-w-[calc(136/16*1rem)] rounded-8 px-4 py-3 text-oln-16B-100',
  md: 'min-h-12 min-w-24 rounded-8 px-4 py-2 text-oln-16B-100',
};

type Look = { variant: Variant; size?: Size };

const look = ({ variant, size = 'md' }: Look) => `${base} ${variants[variant]} ${sizes[size]}`;

export function Button({ variant, size, type = 'button', ...rest }: Look & Omit<ComponentProps<'button'>, 'className'>) {
  return <button className={look({ variant, size })} type={type} {...rest} />;
}

export function ButtonLink({ variant, size, ...rest }: Look & Omit<ComponentProps<typeof Link>, 'className'>) {
  return <Link className={look({ variant, size })} {...rest} />;
}
