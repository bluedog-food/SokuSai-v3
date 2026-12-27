import sharp, { type OverlayOptions } from 'sharp';
import type { SkyData } from '../domain/sky.ts';
import { MILKY_WAY_ALPHA, MILKY_WAY_SIZE, milkyWayPixels, place, seededRandom } from '../domain/sky-layout.ts';
import { starTraits } from '../domain/star-key.ts';

// 共有カード（E-1、仕様書 6.7）。画像は保存せず、CDNにだけ載せる。

const WIDTH = 1200;
const HEIGHT = 630;
const MAX_STARS = 300;
const MAX_SPECIAL = 60;
const BACKGROUND_STARS = 160;
const CONCURRENCY = 2;
const WAIT_MS = 3_000;

const n = (value: number) => value.toFixed(1);

function starsSvg(skyId: string, sky: SkyData): string {
  const random = seededRandom(skyId);
  const background = Array.from({ length: BACKGROUND_STARS }, () => {
    const [size, opacity, x, y] = [random(), random(), random(), random()];
    return `<circle cx="${n(x * WIDTH)}" cy="${n(y * HEIGHT)}" r="${n(0.8 + size * 0.7)}" fill="#8fa3cf" fill-opacity="${(0.3 + opacity * 0.3).toFixed(2)}"/>`;
  });
  const special = sky.special.slice(0, MAX_SPECIAL);
  const at = (key: string) => {
    const traits = starTraits(key);
    const { x, y } = place(traits);
    return { size: traits.size, x: n(x * WIDTH), y: n(y * HEIGHT) };
  };
  const normal = sky.normal.slice(0, MAX_STARS - special.length).map((key) => {
    const { x, y, size } = at(key);
    const radius = 5 + size * 11;
    return `<circle cx="${x}" cy="${y}" r="${n(radius)}" fill="url(#star)" fill-opacity="${(0.65 + size * 0.35).toFixed(2)}"/>`;
  });
  const sparkles = special.map((key) => {
    const { x, y, size } = at(key);
    return `<use href="#sparkle" transform="translate(${x} ${y}) scale(${(0.55 + size * 0.5).toFixed(2)})"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
<defs>
<radialGradient id="star"><stop offset="0" stop-color="#fff"/><stop offset=".22" stop-color="#fff" stop-opacity=".9"/><stop offset=".4" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<path id="sparkle" fill="#a9dcff" d="M-30 0Q-3-3 0-30Q3-3 30 0Q3 3 0 30Q-3 3-30 0Z"/>
</defs>
${[...background, ...normal, ...sparkles].join('')}
<g fill="#fff" stroke="#0d1938" stroke-width="12" stroke-linejoin="round" paint-order="stroke" font-family="Noto Sans CJK JP, Noto Sans JP, sans-serif" font-weight="700">
<text x="64" y="540" font-size="52">推しの夜空</text><text x="64" y="584" font-size="26">SokuSai</text>
</g></svg>`;
}

const BACKDROP = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#050914"/><stop offset=".55" stop-color="#0a1430"/><stop offset="1" stop-color="#16264d"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
);

let milkyWay: Uint8ClampedArray | undefined;

async function milkyWayLayer(density: number) {
  milkyWay ??= milkyWayPixels();
  const pixels = Uint8ClampedArray.from(milkyWay);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = (pixels[i] ?? 0) * density * MILKY_WAY_ALPHA;
  return sharp(pixels, { raw: { width: MILKY_WAY_SIZE, height: MILKY_WAY_SIZE, channels: 4 } })
    .resize(WIDTH, HEIGHT, { fit: 'fill' })
    .png()
    .toBuffer();
}

export async function renderCard(skyId: string, sky: SkyData): Promise<Buffer> {
  const layers: OverlayOptions[] = [];
  if (sky.density > 0) layers.push({ input: await milkyWayLayer(sky.density), blend: 'screen' });
  layers.push({ input: Buffer.from(starsSvg(skyId, sky)) });
  return sharp(BACKDROP).composite(layers).png().toBuffer();
}

/** 同時に動かす数を絞る。空きを待ちきれなければ null を返す */
export function createLimiter(concurrency: number, waitMs: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  const acquire = () =>
    new Promise<boolean>((resolve) => {
      if (active < concurrency) {
        active++;
        return resolve(true);
      }
      // 空いた枠は、数を減らさずに次の人へそのまま渡す
      const enter = () => {
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        waiting.splice(waiting.indexOf(enter), 1);
        resolve(false);
      }, waitMs);
      waiting.push(enter);
    });
  return async <T>(run: () => Promise<T>): Promise<T | null> => {
    if (!(await acquire())) return null;
    try {
      return await run();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

const limited = createLimiter(CONCURRENCY, WAIT_MS);
const inFlight = new Map<string, Promise<Buffer | null>>();

/** 同じ夜空への同時の要求は、1回の生成にまとめる。混み合っていれば null */
export function getCard(skyId: string, sky: SkyData): Promise<Buffer | null> {
  let card = inFlight.get(skyId);
  if (!card) {
    card = limited(() => renderCard(skyId, sky)).finally(() => inFlight.delete(skyId));
    inFlight.set(skyId, card);
  }
  return card;
}
