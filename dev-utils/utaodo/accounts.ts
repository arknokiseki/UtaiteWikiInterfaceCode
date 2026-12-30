/** Whose account uploaded a video. Every answer is kept in a file, so that a stopped run continues. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const SOURCE = 'https://ext.nicovideo.jp/api/getthumbinfo/';

/** Videos of channels and deleted videos have no account. */
export function parseThumbInfo(xml: string): { user: string } | { gone: true } {
  const user = xml.match(/<user_id>(\d+)<\/user_id>/)?.[1];
  if (user) return { user };
  if (/<code>(?:DELETED|NOT_FOUND|COMMUNITY)<\/code>/.test(xml) || /<ch_id>\d+<\/ch_id>/.test(xml) || /<thumb>[\s\S]*<\/thumb>/.test(xml)) return { gone: true };
  throw new Error(`Unexpected answer: ${xml.slice(0, 200)}`);
}

/**
 * @param get a request that rejects unless it is answered; then nothing is saved for that video
 * @param wait milliseconds between two requests
 */
export async function lookUp(
  videos: string[], cacheFile: string, get: (url: string) => Promise<string>, wait: number,
  progress: (done: number, all: number) => void = () => {},
): Promise<Record<string, string | null>> {
  const known: Record<string, string | null> = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
  const missing = [...new Set(videos)].filter((video) => !(video in known));
  for (const [i, video] of missing.entries()) {
    if (i) await new Promise((resolve) => { setTimeout(resolve, wait); });
    const answer = parseThumbInfo(await get(SOURCE + video));
    known[video] = 'user' in answer ? answer.user : null;
    writeFileSync(cacheFile, JSON.stringify(known));
    progress(i + 1, missing.length);
  }
  return Object.fromEntries(videos.map((video) => [video, known[video]]));
}
