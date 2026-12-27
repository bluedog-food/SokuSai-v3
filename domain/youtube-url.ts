export type ChannelTarget =
  | { by: 'handle'; value: string }
  | { by: 'id'; value: string }
  | { by: 'username'; value: string };

const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);
const MAX_LENGTH = 2_048;
const HANDLE = /^[\p{L}\p{M}\p{N}_.·-]{1,100}$/u;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const USERNAME = /^[A-Za-z0-9._-]{1,100}$/;

/** 先頭の @ を除き、NFC・小文字に揃える。handleとして扱えなければ null */
export function normalizeHandle(raw: string): string | null {
  const handle = raw.normalize('NFC').toLowerCase();
  if (!handle.startsWith('@')) return null;
  const name = handle.slice(1);
  return HANDLE.test(name) ? name : null;
}

function fromHandle(raw: string): ChannelTarget | null {
  const value = normalizeHandle(raw);
  return value ? { by: 'handle', value } : null;
}

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/** YouTube URLの正規化（B-1、仕様書 6.1）。対応しない形式は null。ここから外部へは接続しない。 */
export function parseChannelUrl(input: string): ChannelTarget | null {
  const text = input.trim();
  if (text === '' || text.length > MAX_LENGTH) return null;
  if (text.startsWith('@')) return fromHandle(decode(text) ?? '');

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!HOSTS.has(url.hostname) || url.port || url.username || url.password) return null;

  const [first, second] = url.pathname.split('/').filter(Boolean).map(decode);
  if (first?.startsWith('@')) return fromHandle(first);
  if (first === 'channel' && second && CHANNEL_ID.test(second)) return { by: 'id', value: second };
  if (first === 'user' && second && USERNAME.test(second)) return { by: 'username', value: second };
  return null;
}
