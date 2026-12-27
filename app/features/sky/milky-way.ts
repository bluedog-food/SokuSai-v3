import { MILKY_WAY_SIZE, milkyWayPixels } from '../../../domain/sky-layout.ts';

/** 天の川の画像を一度だけ作る。濃さは表示側の不透明度で変える。 */
export function paintMilkyWay(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = MILKY_WAY_SIZE;
  canvas.height = MILKY_WAY_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas を使えません');
  context.putImageData(new ImageData(milkyWayPixels(), MILKY_WAY_SIZE, MILKY_WAY_SIZE), 0, 0);
  return canvas;
}
