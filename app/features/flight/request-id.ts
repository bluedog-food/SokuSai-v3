/**
 * 飛ばす操作の識別子（仕様書 3.2 の1）。通信が切れて画面を開き直しても同じ値で再送し、
 * 2機目にならないようにする。日付が変わっていたら、新しい用紙として作り直す。
 */
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const keyOf = (registrationId: string) => `sokusai:flight:${registrationId}`;

export function obtainRequestId(store: Store, registrationId: string, date: string, create: () => string): string {
  try {
    const saved: unknown = JSON.parse(store.getItem(keyOf(registrationId)) ?? 'null');
    if (saved && typeof saved === 'object' && 'date' in saved && 'requestId' in saved) {
      if (saved.date === date && typeof saved.requestId === 'string') return saved.requestId;
    }
  } catch {
    // 壊れた値や、保存を許可しない設定では、作り直した値をこの画面の中だけで使う
  }
  const requestId = create();
  try {
    store.setItem(keyOf(registrationId), JSON.stringify({ date, requestId }));
  } catch {}
  return requestId;
}

export function forgetRequestId(store: Store, registrationId: string) {
  try {
    store.removeItem(keyOf(registrationId));
  } catch {}
}
