// CSP で eval を許可しないための部品。Application より先に読み込む
import 'pixi.js/unsafe-eval';
import {
  Application,
  Container,
  Particle,
  ParticleContainer,
  Rectangle,
  Sprite,
  Texture,
  UPDATE_PRIORITY,
} from 'pixi.js';
import { diffStars, type MyStars, type SkyData, withoutMine } from '../../../domain/sky.ts';
import { bandCenterY, MILKY_WAY_ALPHA, place, seededRandom } from '../../../domain/sky-layout.ts';
import { type StarTraits, starTraits } from '../../../domain/star-key.ts';
import { paintMilkyWay } from './milky-way.ts';

export type FrameStats = { fps: number; cpuMs: number };
export type SkyView = { sky: SkyData; mine: MyStars };

type Kind = 'normal' | 'special';
type Star = {
  kind: Kind;
  mine: boolean;
  traits: StarTraits;
  x: number;
  y: number;
  particle: Particle;
  halo?: Particle;
  bornAt?: number;
};
type Leaving = { star: Star; startedAt: number; alpha: number };

const MAX_FPS = 30;
const CELL = 64;
const FADE_IN_MS = 3_000;
const DISSOLVE_MS = 7_000;
const BACKGROUND_STARS = 240;
const OWN_STAR_MIN_SIZE = 10;
const WHITE = 0xffffff;
const PALE_BLUE = 0xa9dcff;
const WARM = 0xffc48a;
const DIM_BLUE = 0x8fa3cf;

type Textures = { dot: Texture; sparkle: Texture; halo: Texture };

function paintAtlas(): Textures {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * 3;
  canvas.height = CELL;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas を使えません');
  const radial = (cell: number, radius: number, stops: [number, number][]) => {
    const cx = CELL * (cell + 0.5);
    const gradient = context.createRadialGradient(cx, CELL / 2, 0, cx, CELL / 2, radius);
    for (const [at, alpha] of stops) gradient.addColorStop(at, `rgba(255,255,255,${alpha})`);
    context.fillStyle = gradient;
    context.fillRect(CELL * cell, 0, CELL, CELL);
  };
  radial(0, 31, [[0, 1], [0.2, 0.95], [0.34, 0.3], [0.6, 0.08], [1, 0]]);
  radial(1, 13, [[0, 1], [0.3, 0.8], [1, 0]]);
  // 十字の光条
  for (const vertical of [false, true]) {
    context.save();
    context.translate(CELL * 1.5, CELL / 2);
    if (vertical) context.rotate(Math.PI / 2);
    const gradient = context.createLinearGradient(-30, 0, 30, 0);
    for (const [at, alpha] of [[0, 0], [0.5, 1], [1, 0]] as const) {
      gradient.addColorStop(at, `rgba(255,255,255,${alpha})`);
    }
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(-30, 0);
    context.quadraticCurveTo(0, -1, 0, -4);
    context.quadraticCurveTo(0, -1, 30, 0);
    context.quadraticCurveTo(0, 1, 0, 4);
    context.quadraticCurveTo(0, 1, -30, 0);
    context.fill();
    context.restore();
  }
  radial(2, 31, [[0, 0.55], [0.4, 0.22], [1, 0]]);
  const source = Texture.from(canvas).source;
  const cell = (i: number) => new Texture({ source, frame: new Rectangle(CELL * i, 0, CELL, CELL) });
  return { dot: cell(0), sparkle: cell(1), halo: cell(2) };
}

const diameter = (star: Pick<Star, 'kind' | 'traits'>) =>
  star.kind === 'special' ? 16 + star.traits.size * 14 : 4.5 + star.traits.size * 10;

/** またたき。暗くなりきらず、呼吸のようにゆっくり明滅する。still なら一定の明るさ */
function brightness({ traits, kind }: Star, seconds: number, still: boolean): number {
  const wave = still ? 0.65 : (1 + Math.sin((seconds / traits.period) * Math.PI * 2 + traits.phase)) / 2;
  const peak = kind === 'special' ? 1 : 0.6 + traits.size * 0.4;
  return peak * (0.45 + 0.55 * wave);
}

const layer = (dynamic: { position: boolean; color: boolean }) =>
  new ParticleContainer({
    dynamicProperties: { vertex: false, rotation: false, uvs: false, ...dynamic },
    blendMode: 'add',
  });

export async function createSkyRenderer(host: HTMLElement, skyId: string, onStats?: (s: FrameStats) => void) {
  const app = new Application();
  await app.init({
    preference: 'webgl',
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
    backgroundAlpha: 0,
    antialias: false,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
    autoStart: false,
    sharedTicker: false,
  });
  app.ticker.maxFPS = MAX_FPS;
  app.canvas.style.touchAction = 'auto';
  host.append(app.canvas);

  const textures = paintAtlas();
  const milkyWay = new Sprite({ texture: Texture.from(paintMilkyWay()), blendMode: 'add', alpha: 0 });
  const background = layer({ position: false, color: false });
  const halos = layer({ position: false, color: true });
  const starLayer = layer({ position: false, color: true });
  const leavingLayer = layer({ position: true, color: true });
  const stage = new Container();
  stage.addChild(milkyWay, background, halos, starLayer, leavingLayer);
  app.stage.addChild(stage);

  const particle = (texture: Texture, size: number, tint: number, alpha: number) =>
    new Particle({
      texture,
      anchorX: 0.5,
      anchorY: 0.5,
      scaleX: size / CELL,
      scaleY: size / CELL,
      tint,
      alpha,
    });

  const random = seededRandom(skyId);
  const backgroundStars = Array.from({ length: BACKGROUND_STARS }, () => {
    const dim = particle(textures.dot, 4 + random() * 2.5, DIM_BLUE, 0.35 + random() * 0.3);
    background.addParticle(dim);
    return { x: random(), y: random(), particle: dim };
  });

  const stars = new Map<string, Star>();
  let leaving: Leaving[] = [];
  let density = { from: 0, to: 0, startedAt: 0 };
  let first = true;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const milkyWayAlpha = (now: number) => {
    const t = Math.min(1, (now - density.startedAt) / DISSOLVE_MS);
    return (density.from + (density.to - density.from) * t) * MILKY_WAY_ALPHA;
  };

  function layout() {
    const { width, height } = app.screen;
    milkyWay.setSize(width, height);
    const put = (target: Particle, at: { x: number; y: number }) => {
      target.x = at.x * width;
      target.y = at.y * height;
    };
    for (const dim of backgroundStars) put(dim.particle, dim);
    for (const star of stars.values()) {
      put(star.particle, star);
      if (star.halo) put(star.halo, star);
    }
    for (const container of [background, halos, starLayer]) container.update();
  }

  function draw(now: number) {
    for (const star of stars.values()) {
      let alpha = brightness(star, now / 1000, motion.matches);
      if (star.bornAt !== undefined) {
        const t = (now - star.bornAt) / FADE_IN_MS;
        if (t >= 1) star.bornAt = undefined;
        else alpha *= Math.max(0, t);
      }
      star.particle.alpha = alpha;
      if (star.halo) star.halo.alpha = alpha;
    }
    const { width, height } = app.screen;
    leaving = leaving.filter(({ star, startedAt, alpha }) => {
      const t = (now - startedAt) / DISSOLVE_MS;
      if (t >= 1) {
        leavingLayer.removeParticle(star.particle);
        return false;
      }
      const eased = t * t * (3 - 2 * t);
      star.particle.x = star.x * width;
      star.particle.y = (star.y + (bandCenterY(star.x) - star.y) * eased) * height;
      star.particle.alpha = alpha * (1 - eased);
      return true;
    });
    milkyWay.alpha = milkyWayAlpha(now);
  }

  function setView({ sky, mine }: SkyView) {
    const now = performance.now();
    const animate = !first && !motion.matches;
    // 自分の星かどうかと種類も見分けに含め、変わったら作り直す
    const next = new Map<string, { key: string; kind: Kind; mine: boolean }>();
    const add = (kind: Kind, own: boolean, keys: string[]) => {
      for (const key of keys) next.set(`${kind}:${own}:${key}`, { key, kind, mine: own });
    };
    for (const kind of ['normal', 'special'] as const) {
      add(kind, false, withoutMine(sky[kind], mine[kind]));
      add(kind, true, withoutMine(mine[kind], []));
    }
    const { added, removed } = diffStars(stars.keys(), next.keys());
    // 自分の星だと分かっただけの星は、消えたり現れたりさせず、その場で描き替える
    const keysOf = (ids: string[]) => new Set(ids.map((id) => id.slice(id.lastIndexOf(':') + 1)));
    const [addedKeys, removedKeys] = [keysOf(added), keysOf(removed)];
    for (const id of removed) {
      const star = stars.get(id);
      if (!star) continue;
      stars.delete(id);
      starLayer.removeParticle(star.particle);
      if (star.halo) halos.removeParticle(star.halo);
      if (animate && !addedKeys.has(id.slice(id.lastIndexOf(':') + 1))) {
        leavingLayer.addParticle(star.particle);
        leaving.push({ star, startedAt: now, alpha: star.particle.alpha });
      }
    }
    for (const id of added) {
      const info = next.get(id);
      if (!info) continue;
      const { kind, mine: own } = info;
      const traits = starTraits(info.key);
      const size = Math.max(diameter({ kind, traits }), own ? OWN_STAR_MIN_SIZE : 0);
      const star: Star = {
        kind,
        mine: own,
        traits,
        ...place(traits),
        particle: particle(
          kind === 'special' ? textures.sparkle : textures.dot,
          size,
          kind === 'special' ? PALE_BLUE : WHITE,
          0,
        ),
        bornAt: animate && !removedKeys.has(info.key) ? now : undefined,
      };
      if (own) {
        star.halo = particle(textures.halo, 30, WARM, 0);
        halos.addParticle(star.halo);
      }
      starLayer.addParticle(star.particle);
      stars.set(id, star);
    }
    density = animate
      ? { from: milkyWayAlpha(now) / MILKY_WAY_ALPHA, to: sky.density, startedAt: now }
      : { from: sky.density, to: sky.density, startedAt: now };
    first = false;
    layout();
    refresh();
  }

  /** 動きを抑える設定では止めた絵を1枚だけ描き、タブが隠れている間は描かない */
  function refresh() {
    if (document.hidden || motion.matches) {
      app.ticker.stop();
      if (!document.hidden) {
        for (const { star } of leaving) leavingLayer.removeParticle(star.particle);
        leaving = [];
        draw(performance.now() + DISSOLVE_MS);
        app.render();
      }
      return;
    }
    app.ticker.start();
  }

  let frameStart = 0;
  let frames = 0;
  let cpu = 0;
  let windowStart = 0;
  let warmingUp = true;
  app.ticker.add(() => {
    frameStart = performance.now();
    draw(frameStart);
  }, undefined, UPDATE_PRIORITY.HIGH);
  // 描画（LOW）のあとに実行し、1フレームの処理時間を測る
  app.ticker.add(() => {
    const now = performance.now();
    if (now - windowStart > 2_000) {
      // 開始直後と、タブが隠れていた区間は数えない
      windowStart = now;
      frames = 0;
      cpu = 0;
      return;
    }
    frames++;
    cpu += now - frameStart;
    if (now - windowStart >= 1_000) {
      // 最初の1秒は、シェーダーの準備などを含むので知らせない
      if (!warmingUp) onStats?.({ fps: (frames * 1000) / (now - windowStart), cpuMs: cpu / frames });
      warmingUp = false;
      windowStart = now;
      frames = 0;
      cpu = 0;
    }
  }, undefined, UPDATE_PRIORITY.UTILITY);

  const observer = new ResizeObserver(() => {
    if (host.clientWidth === 0 || host.clientHeight === 0) return;
    app.renderer.resize(host.clientWidth, host.clientHeight);
    layout();
    refresh();
  });
  observer.observe(host);
  document.addEventListener('visibilitychange', refresh);
  motion.addEventListener('change', refresh);

  return {
    setView,
    destroy() {
      observer.disconnect();
      document.removeEventListener('visibilitychange', refresh);
      motion.removeEventListener('change', refresh);
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
    },
  };
}

export type SkyRenderer = Awaited<ReturnType<typeof createSkyRenderer>>;
