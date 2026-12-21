/** What the desktop and the mobile table helpers do the same way. */

/** Sort value of a track number: "2", "1b" and "1-b" by number, then letter; anything else last. */
export function trackNumber(data: string): number {
  const match = /^(\d+)[\s-]*([a-z])?/i.exec(String(data).replace(/<.*?>/g, '').trim());
  if (!match) return Infinity;
  return parseInt(match[1], 10) * 1000 + (match[2] ? match[2].toLowerCase().charCodeAt(0) - 96 : 0);
}

/** Runs `load` once for all callers. A failed load is forgotten, so the next call tries again. */
export function once(load: () => PromiseLike<unknown>): () => Promise<void> {
  let request: Promise<void> | null = null;
  return () => {
    if (!request) {
      request = new Promise<void>((resolve, reject) => { load().then(() => resolve(), reject); });
      request.catch(() => { request = null; });
    }
    return request;
  };
}
