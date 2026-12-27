import { describe, expect, test } from 'vitest';
import { normalizeNickname } from '../../domain/nickname.ts';
import { safeReturnPath } from '../../domain/return-path.ts';
import { parseChannelUrl } from '../../domain/youtube-url.ts';
import { networkOf } from '../../server/client-ip.ts';
import { describeError, redactPath } from '../../server/log.ts';

const ID = 'UCabcdefghijklmnopqrst-_';

describe('YouTube URLの正規化', () => {
  test.each([
    ['https://www.youtube.com/@SokuSai', 'handle', 'sokusai'],
    ['http://m.youtube.com/@SokuSai/videos?si=abc#top', 'handle', 'sokusai'],
    ['  youtube.com/@a.b-c_d  ', 'handle', 'a.b-c_d'],
    ['@SokuSai', 'handle', 'sokusai'],
    ['https://www.youtube.com/@%E6%8E%A8%E3%81%97', 'handle', '推し'],
    ['https://www.youtube.com/@推し', 'handle', '推し'],
    ['@か\u3099く', 'handle', 'がく'],
    [`https://YOUTUBE.com/channel/${ID}/featured`, 'id', ID],
    ['https://www.youtube.com/user/OldName', 'username', 'OldName'],
  ])('%s', (input, by, value) => {
    expect(parseChannelUrl(input)).toEqual({ by, value });
  });

  test.each([
    '', '@', '推し', 'https://www.youtube.com/', 'https://www.youtube.com/c/name', 'https://www.youtube.com/watch?v=abc',
    'https://www.youtube.com/shorts/abc', 'https://youtu.be/abc', 'https://youtube.com.evil.test/@a',
    'https://evil.test/@a', 'https://www.youtube.com@evil.test/@a', 'https://user:pw@youtube.com/@a',
    'https://youtube.com:8080/@a', 'javascript:alert(1)', 'ftp://youtube.com/@a', 'https://youtube.com/@%E3%81',
    'https://youtube.com/@a%2Fb', 'https://youtube.com/@a b', 'https://youtube.com/channel/UCshort',
    `@${'a'.repeat(3000)}`,
  ])('対応しない: %s', (input) => {
    expect(parseChannelUrl(input)).toBeNull();
  });
});

test('ニックネームは、空白を除いて1〜30文字', () => {
  expect(normalizeNickname(' 推し ')).toBe('推し');
  expect(normalizeNickname('😀'.repeat(30))).toBe('😀'.repeat(30));
  for (const bad of ['', ' \u3000', 'あ'.repeat(31), 'a\nb']) expect(normalizeNickname(bad)).toBeNull();
});

test('ログイン後の戻り先は、サイト内だけを許す', () => {
  expect(safeReturnPath('/oshi/new')).toBe('/oshi/new');
  for (const bad of [null, '', 'home', '//evil.test', '/\\evil.test', 'https://evil.test', '/a\\b', '/\t/evil.test']) {
    expect(safeReturnPath(bad)).toBe('/home');
  }
});

test('ログにhandle、クエリ、例外の文面を残さない', () => {
  expect(redactPath('/@secret.data?x=1')).toBe('/@*');
  expect(redactPath('/%40secret')).toBe('/@*');
  expect(redactPath('/api/auth/callback/google?code=secret')).toBe('/api/auth/callback/google');
  const error = Object.assign(new Error('secret'), { code: '23505', detail: 'Key (handle)=(secret)' });
  expect(JSON.stringify(describeError(error))).not.toContain('secret');
});

test('IPv6は /64 でまとめ、IPv4はそのまま数える', () => {
  expect(networkOf('203.0.113.5')).toBe('203.0.113.5');
  expect(networkOf('::ffff:203.0.113.5')).toBe('203.0.113.5');
  expect(networkOf('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
  expect(networkOf('2001:0db8:1:2:ffff:1:2:3')).toBe('2001:db8:1:2::/64');
  expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
});
