/** Tells our own site "one more Wrapped", once a browser and with nothing in the request. A copy somebody runs themselves sends nothing. */
export async function countOnce(host: string, store: Pick<Storage, 'getItem' | 'setItem'>, send: (url: string, init: RequestInit) => Promise<{ ok: boolean }>) {
  try {
    if (host !== 'wrapped.theopentv.com' || store.getItem('counted')) return;
    if ((await send('/api/count', { method: 'POST' })).ok) store.setItem('counted', '1');
  } catch { /* the cards don't wait for it */ }
}
