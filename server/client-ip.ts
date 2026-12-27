import { createHmac } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { env } from './env.ts';

/** server/index.ts が、信頼するプロキシを踏まえて毎回上書きする。外から送られた値は届かない */
export const CLIENT_IP_HEADER = 'x-sokusai-client-ip';

/** IPv6は、1人が自由に使える /64 をまとめて1つと数える */
export function networkOf(ip: string): string {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4 || !isIPv6(ip)) return v4 ?? ip;
  const [head = '', tail] = ip.split('%')[0]?.split('::') ?? [];
  const left = head.split(':').filter(Boolean);
  const right = tail?.split(':').filter(Boolean) ?? [];
  const groups = [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => Number.parseInt(g, 16).toString(16)).join(':')}::/64`;
}

/** 回数制限に使うキー。IPアドレスそのものはDBに残さない */
export function clientKey(request: Request): string {
  const ip = request.headers.get(CLIENT_IP_HEADER) ?? 'unknown';
  return createHmac('sha256', env().BETTER_AUTH_SECRET).update(networkOf(ip)).digest('base64url');
}
