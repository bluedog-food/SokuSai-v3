import { publicSkyPath } from '../../domain/sky-path.ts';
import { parseChannelUrl } from '../../domain/youtube-url.ts';
import type { Db } from '../db/client.ts';
import { withRetry } from '../db/retry.ts';
import { AppError } from '../errors.ts';
import { lookupChannel } from '../youtube/client.ts';
import { applyCheckResult } from './check-result.ts';

export type SearchResult = { result: 'found'; path: string } | { result: 'empty' } | { result: 'unavailable' };

/** 夜空の検索（D-4、仕様書 4.5） */
export async function searchSky(db: Db, url: string): Promise<SearchResult> {
  const target = parseChannelUrl(url);
  if (!target) throw new AppError('INVALID_URL');
  const result = await lookupChannel(db, 'search', target);
  const youtubeId = result.status === 'found' ? result.youtubeId : target.by === 'id' ? target.value : null;
  const sky = youtubeId ? await withRetry(db, (tx) => applyCheckResult(tx, youtubeId, result)) : undefined;
  if (result.status === 'not_found') throw new AppError('CHANNEL_NOT_FOUND');
  if (result.status === 'unavailable') throw new AppError('YOUTUBE_UNAVAILABLE');
  if (sky?.status === 'hidden') return { result: 'unavailable' };
  if (!sky || sky.planeCount === 0) return { result: 'empty' };
  return { result: 'found', path: publicSkyPath(sky) };
}
