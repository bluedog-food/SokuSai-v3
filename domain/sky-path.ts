/** 夜空のURL（仕様書 3.1）。キャッシュの消し漏れを防ぐため、必ずここで組み立てる */
export const skyPath = (skyId: string) => `/sky/${skyId}`;

/**
 * 末尾が .data のhandleは、React Routerのデータ用URLと衝突して別人の夜空になるため、
 * handleのURLを使わない。
 */
export const handlePath = (handle: string | null) =>
  handle && !handle.endsWith('.data') ? `/@${encodeURIComponent(handle)}` : null;

/** 人に見せるURL。handleのURLを使えなければ固定URLにする */
export const publicSkyPath = (sky: { id: string; handle: string | null }) => handlePath(sky.handle) ?? skyPath(sky.id);

export const cardPath = (skyId: string) => `${skyPath(skyId)}/card.png`;

const withData = (path: string) => [path, `${path}.data`];

export const handleCachePaths = (handle: string | null) => {
  const path = handlePath(handle);
  return path ? withData(path) : [];
};

/** 非公開や閉鎖のときに消す、すべてのURL（仕様書 6.8） */
export const allCachePaths = (sky: { id: string; handle: string | null }) => [
  ...handleCachePaths(sky.handle),
  ...withData(skyPath(sky.id)),
  `/api/skies/${sky.id}`,
  cardPath(sky.id),
];
