import { expect, test } from 'vitest';
import { forgetRequestId, obtainRequestId } from '../../app/features/flight/request-id.ts';
import { type Face, foldFrame, foldPoint, STEPS } from '../../app/features/fold/geometry.ts';
import { planeFaces, READY, TOP_VIEW } from '../../app/features/fold/plane.ts';
import { flightAt, STAR } from '../../app/features/flight/route.ts';
import { parseMonthDay } from '../../domain/anniversary.ts';

test('折った角と翼の辺が、中心線に重なる', () => {
  const near = (actual: readonly number[], expected: number[]) =>
    actual.forEach((v, i) => { expect(v).toBeCloseTo(expected[i] ?? Number.NaN, 6); });
  near(foldPoint([-100, 0], [0, 0], [-100, 100], 1), [0, 100]);
  near(foldPoint([-100, 100], [0, 0], [-100, 100 / Math.tan(Math.PI / 8)], 1), [0, Math.SQRT2 * 100]);
});

const area = ({ points }: Face) =>
  Math.abs(points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length] ?? [0, 0];
    return sum + x * ny - nx * y;
  }, 0)) / 2;
const visible = (step: number, t: number) =>
  foldFrame(step, t).filter((f) => area(f) > 1).map((f) => `${f.tone}:${area(f).toFixed(0)}`).sort();

test('工程の切れ目で、形が飛ばない', () => {
  for (let step = 0; step < STEPS.length - 2; step++) {
    const total = (s: number, t: number) => foldFrame(s, t).reduce((sum, f) => sum + area(f), 0);
    // 次の工程は、折った角を2枚に分けて描くことがあるため、面積の合計で比べる
    expect(total(step + 1, 0)).toBeCloseTo(total(step, 1), 3);
  }
  // 広げる工程では、翼の下に隠れて見えない「折った角」を描かない
  const hidden = `outer:${((100 * 100 * Math.tan(Math.PI / 8)) / 2).toFixed(0)}`;
  expect(visible(5, 0)).toEqual(visible(4, 1).filter((f) => f !== hidden));
});

test('形は左右対称で、紙の範囲に収まる', () => {
  for (const step of [2, 4, 5]) {
    const xs = foldFrame(step, 1).flatMap((f) => f.points.map(([x]) => x));
    expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs), 6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(130);
  }
});

test('折り目は、縦半分に折るまで見せない', () => {
  expect(foldFrame(0, 0)).toHaveLength(1);
  expect(foldFrame(0, 1)).toHaveLength(2);
});

test('広げ終えた形と、向きを変え始める機体が重なる', () => {
  const shapes = (faces: Face[]) =>
    faces.map((f) => `${f.tone}:${f.points.map((p) => p.map((v) => (Math.round(v * 100) / 100 + 0).toString()).join()).join(' ')}`).sort();
  expect(shapes(planeFaces(TOP_VIEW))).toEqual(shapes(foldFrame(5, 1)));
});

test('飛行は待つ姿勢から始まり、星がともる場所で消える', () => {
  const [start, end] = [flightAt(0), flightAt(1)];
  expect([start.scale, start.opacity, start.pose]).toEqual([1, 1, READY]);
  expect(end.x).toBeCloseTo(STAR.x, 6);
  expect(end.y).toBeCloseTo(STAR.y, 6);
  expect(end.opacity).toBe(0);
});

function memoryStore() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

test('requestId は、同じ日の同じ推しでだけ使い回す', () => {
  const store = memoryStore();
  let n = 0;
  const get = (id: string, date: string) => obtainRequestId(store, id, date, () => `r${++n}`);
  expect(get('a', '2026-12-26')).toBe('r1');
  expect(get('a', '2026-12-26')).toBe('r1');
  expect(get('b', '2026-12-26')).toBe('r2');
  expect(get('a', '2026-12-27')).toBe('r3');
  forgetRequestId(store, 'a');
  expect(get('a', '2026-12-27')).toBe('r4');
  store.setItem('sokusai:flight:a', '{壊れた値');
  expect(get('a', '2026-12-27')).toBe('r5');
});

test('保存できない環境でも requestId を作れる', () => {
  const deny = () => { throw new Error('denied'); };
  expect(obtainRequestId({ getItem: deny, setItem: deny, removeItem: deny }, 'a', 'd', () => 'x')).toBe('x');
});

test('実在する月日だけを受け付ける', () => {
  expect(parseMonthDay('2', '29')).toEqual({ month: 2, day: 29 });
  for (const [m, d] of [['2', '30'], ['4', '31'], ['0', '1'], ['13', '1'], ['', ''], ['1', '0'], ['1.5', '1']] as const) {
    expect(parseMonthDay(m, d)).toBeNull();
  }
});
