import type { MetaDescriptor } from 'react-router';
import { cardPath, skyPath } from '../domain/sky-path.ts';

const TITLE = '夜空 | SokuSai';
const DESCRIPTION = '想いを乗せた紙飛行機が、夜空の星になっています。見ても、見なくても大丈夫な場所です。';

/** SNSで共有したときの表示（E-1）。handleの変更に影響されない固定URLだけを使い、機数は載せない */
export function skyMeta(sky: { skyId: string; origin: string } | undefined): MetaDescriptor[] {
  if (!sky) return [{ title: TITLE }];
  return [
    { title: TITLE },
    { name: 'description', content: DESCRIPTION },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: 'SokuSai' },
    { property: 'og:title', content: '推しの夜空' },
    { property: 'og:description', content: DESCRIPTION },
    { property: 'og:url', content: sky.origin + skyPath(sky.skyId) },
    { property: 'og:image', content: sky.origin + cardPath(sky.skyId) },
    { property: 'og:image:width', content: '1200' },
    { property: 'og:image:height', content: '630' },
    { property: 'og:image:alt', content: '星が灯る夜空' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ];
}
