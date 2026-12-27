import type { ComponentProps } from 'react';
import { Link } from 'react-router';

const look =
  'inline-flex min-h-11 items-center text-key-900 underline underline-offset-[calc(3/16*1rem)] hover:text-key-1000 hover:decoration-[calc(3/16*1rem)] ' +
  'focus-visible:rounded-4 focus-visible:bg-yellow-300 focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-[calc(2/16*1rem)] focus-visible:ring-[calc(2/16*1rem)] focus-visible:ring-yellow-300';

export function TextLink(props: Omit<ComponentProps<typeof Link>, 'className'>) {
  return <Link className={look} {...props} />;
}

/** 外部のサイトやメールへのリンク */
export function ExternalLink(props: Omit<ComponentProps<'a'>, 'className'>) {
  return <a className={`${look} break-all`} {...props} />;
}
