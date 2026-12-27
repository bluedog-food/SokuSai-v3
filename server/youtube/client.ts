import { youtube, type youtube_v3 } from '@googleapis/youtube';
import { z } from 'zod';
import { type ChannelTarget, normalizeHandle } from '../../domain/youtube-url.ts';
import type { Db } from '../db/client.ts';
import { env } from '../env.ts';
import { describeError, logger } from '../log.ts';
import { type Bucket, reserveUnit } from './quota.ts';

export type FoundChannel = { status: 'found'; youtubeId: string; handle: string | null };
/** 「なし」と言い切れるのは、APIが正常に応答して結果が0件のときだけ */
export type LookupResult = FoundChannel | { status: 'not_found' } | { status: 'unavailable' };

const TIMEOUT_MS = 5_000;
/** channels.list に一度に指定できるIDの数 */
export const MAX_IDS = 50;

const responseSchema = z.object({
  kind: z.literal('youtube#channelListResponse'),
  pageInfo: z.object({ totalResults: z.number() }),
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        snippet: z.object({ customUrl: z.string().optional(), description: z.string().optional() }),
      }),
    )
    .default([]),
});

let api: youtube_v3.Youtube | undefined;
function client() {
  const { YOUTUBE_API_KEY, YOUTUBE_API_ROOT } = env();
  api ??= youtube({ version: 'v3', auth: YOUTUBE_API_KEY, rootUrl: YOUTUBE_API_ROOT });
  return api;
}

type ChannelList = z.infer<typeof responseSchema>;
type Item = ChannelList['items'][number];

/** channels.list を1回呼ぶ。正常な応答だけを返し、それ以外は null。呼ぶ前に必ず reserveUnit で枠を確保する */
async function listChannels(selector: youtube_v3.Params$Resource$Channels$List): Promise<ChannelList | null> {
  let body: unknown;
  try {
    // maxResults の既定値は5のため、必ず指定する。
    // 自動の再試行は、確保した枠より多くユニットを使うため行わない
    const response = await client().channels.list(
      { part: ['snippet'], maxResults: MAX_IDS, ...selector },
      { timeout: TIMEOUT_MS, retry: false },
    );
    body = response.data;
  } catch (error) {
    logger.warn(describeError(error), 'YouTube APIを利用できません');
    return null;
  }
  const parsed = responseSchema.safeParse(body);
  if (parsed.success) return parsed.data;
  logger.warn('YouTube APIの応答が想定外の形式です');
  return null;
}

async function reserve(db: Db, bucket: Bucket): Promise<boolean> {
  const reserved = await reserveUnit(db, bucket);
  if (!reserved) logger.warn({ bucket }, 'YouTube APIの1日の枠を使い切りました');
  return reserved;
}

// customUrl には旧カスタムURLが入ることがあり、@ で始まる値だけがhandle
const toFound = ({ id, snippet }: Item): FoundChannel => ({
  status: 'found',
  youtubeId: id,
  handle: normalizeHandle(snippet.customUrl ?? ''),
});

/** 1件だけ照会する。item は、見つかったときの応答そのもの */
async function lookupOne(target: ChannelTarget): Promise<{ result: LookupResult; item?: Item }> {
  const list = await listChannels(
    target.by === 'id'
      ? { id: [target.value] }
      : target.by === 'handle'
        ? { forHandle: target.value }
        : { forUsername: target.value },
  );
  if (!list) return { result: { status: 'unavailable' } };
  const [item] = list.items;
  if (!item) return { result: { status: list.pageInfo.totalResults === 0 ? 'not_found' : 'unavailable' } };
  if (list.items.length > 1 || (target.by === 'id' && item.id !== target.value)) {
    logger.warn('YouTube APIが、照会と異なるチャンネルを返しました');
    return { result: { status: 'unavailable' } };
  }
  return { result: toFound(item), item };
}

export async function lookupChannel(db: Db, bucket: Bucket, target: ChannelTarget): Promise<LookupResult> {
  if (!(await reserve(db, bucket))) return { status: 'unavailable' };
  return (await lookupOne(target)).result;
}

/** 概要欄にコードがあるかを確かめる（E-4）。概要欄の中身は、この関数の外へ出さない */
export async function lookupWithCode(
  db: Db,
  youtubeId: string,
  code: string,
): Promise<{ result: LookupResult; matched: boolean }> {
  if (!(await reserve(db, 'visibility'))) return { result: { status: 'unavailable' }, matched: false };
  const { result, item } = await lookupOne({ by: 'id', value: youtubeId });
  return { result, matched: item?.snippet.description?.includes(code) ?? false };
}

/**
 * 定期更新用に、最大50件をまとめて照会する（仕様書 7）。まとめた照会で見つからないIDは、
 * 1件ずつ照会し直してから「なし」とする。枠が切れて確認できなかったIDは、結果に含めない。
 */
export async function lookupChannels(db: Db, youtubeIds: string[]): Promise<Map<string, LookupResult>> {
  if (youtubeIds.length > MAX_IDS) throw new Error('一度に照会できる件数を超えています');
  const results = new Map<string, LookupResult>();
  if (youtubeIds.length === 0 || !(await reserve(db, 'worker'))) return results;
  const list = await listChannels({ id: youtubeIds });
  const asked = new Set(youtubeIds);
  if (!list || list.items.some((item) => !asked.has(item.id))) {
    if (list) logger.warn('YouTube APIが、照会と異なるチャンネルを返しました');
    for (const id of youtubeIds) results.set(id, { status: 'unavailable' });
    return results;
  }
  for (const item of list.items) results.set(item.id, toFound(item));
  for (const id of youtubeIds) {
    if (results.has(id)) continue;
    if (!(await reserve(db, 'worker'))) break;
    results.set(id, (await lookupOne({ by: 'id', value: id })).result);
  }
  return results;
}
