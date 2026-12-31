/** Puts the rows of a season together, checks them, and writes the list of seasons. */
import type { Award, Prize, Row, Winner } from './read.ts';
import type { SeasonInfo } from './seasons.ts';

export interface Ranking {
  id: string; label: string; rows: Row[];
  /** Only where the producer chooses them. Otherwise the winner is the one with rank 1. */
  winners?: Winner[];
  prize?: Prize;
}
export interface SeasonData {
  season: string; name: string; label: string; start?: string; end?: string; url?: string;
  rankings: Ranking[]; awards: Award[];
}

/** What is wrong with a ranking, as sentences. */
export function problems({ rows }: Ranking, expected: number): string[] {
  const out: string[] = [];
  const twice = <T>(values: T[]): T[] => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];
  const ranks = rows.map((row) => row.rank);
  out.push(...twice(ranks).map((rank) => `rank ${rank} is there twice`));
  for (let rank = 1; rank <= rows.length; rank++) if (!ranks.includes(rank)) out.push(`rank ${rank} is missing`);
  out.push(...twice(rows.map((row) => row.video)).map((video) => `${video} is there twice`));
  for (const row of rows) {
    if (!/^[sn][mo]\d+$/.test(row.video)) out.push(`rank ${row.rank} has no video`);
    if (!row.uploader) out.push(`rank ${row.rank} has no name`);
    if (!row.title) out.push(`rank ${row.rank} has no title`);
  }
  if (!out.length && rows.length !== expected) out.push(`${rows.length} row${rows.length === 1 ? '' : 's'} instead of ${expected}`);
  return out;
}

const plain = (text: string): string => text.normalize('NFKC').replace(/[^\p{L}\p{N}_*]/gu, '').toLowerCase();

/**
 * The blog that announces some awards names the singer and the song, but no video. Finds it among the
 * ranked videos of the season: singer and song have to match, and only one video may do.
 */
export function findVideos(awards: Award[], rankings: Ranking[]): Award[] {
  const rows = rankings.flatMap((ranking) => ranking.rows);
  return awards.map((award) => {
    if (award.video) return award;
    const [singer, song] = [plain(award.uploader), plain(award.title.replace(/\[.*/, ''))];
    if (!singer || !song) return award;
    const videos = new Set(rows.filter((row) => plain(row.uploader).includes(singer) && plain(row.title).includes(song)).map((row) => row.video));
    return videos.size === 1 ? { ...award, video: [...videos][0] } : award;
  });
}

/** The same for the winners and awards; an award may have no video. */
export function problemsOfOthers(rows: (Winner | Award)[]): string[] {
  return rows.flatMap((row) => {
    const what = 'award' in row ? `award "${row.award}"` : 'winner';
    const bad = [!row.uploader && 'name', !row.title && 'title', !/^[sn][mo]\d+$/.test(row.video) && !('award' in row && row.video === '') && 'video'].filter(Boolean);
    return bad.map((field) => `${what} ${row.video || row.uploader} has no ${field}`);
  });
}

/** Once a video is deleted, only the wiki still knows its account. */
export function keepAccounts(fresh: SeasonData, live: SeasonData | null): SeasonData {
  const known = new Map(live ? [...live.rankings.flatMap((r) => [...r.rows, ...(r.winners ?? [])]), ...live.awards].filter((x) => x.video && x.user).map((x) => [x.video, x.user!]) : []);
  const keep = <T extends Winner>(row: T): T => (!row.user && known.has(row.video) ? { ...row, user: known.get(row.video) } : row);
  return {
    ...fresh,
    rankings: fresh.rankings.map((r) => ({ ...r, rows: r.rows.map(keep), ...(r.winners && { winners: r.winners.map(keep) }) })),
    awards: fresh.awards.map(keep),
  };
}

/** What the wiki has and the new data doesn't, as text. */
export function removed(fresh: SeasonData, live: SeasonData): string[] {
  // In a ranking the video counts: a corrected name or title is a change, not a removal
  const keys = (data: SeasonData): [key: string, shown: string][] => [
    ...data.rankings.flatMap((r) => [...r.rows.map((row) => [`${r.label}: ${row.video}`, row.uploader]), ...(r.winners ?? []).map((w) => [`${r.label}, winner: ${w.video}`, w.uploader])] as [string, string][]),
    ...(data.awards ?? []).map((a): [string, string] => [`${a.award}, ${a.tier}: ${a.uploader} – ${a.title}`, '']),
  ];
  const now = new Set(keys(fresh).map(([key]) => key));
  return keys(live).filter(([key]) => !now.has(key)).map(([key, shown]) => `${key} ${shown}`.trim());
}

const lua = (text: string): string => `'${text.replace(/[\\']/g, '\\$&')}'`;

/** Module:Utaodo Collection/seasons, newest first. */
export function seasonsLua(seasons: SeasonInfo[]): string {
  const items = seasons.map(({ slug, page, name, label, start, end, url }) =>
    `\t{ ${Object.entries({ slug, page, name, label, start, finish: end, url }).filter(([, v]) => v).map(([k, v]) => `${k} = ${lua(v!)}`).join(', ')} },`);
  return `-- The seasons of Utaodo Collection, newest first. Written by dev-utils/utaodo/import-cli.ts.\nreturn {\n${items.join('\n')}\n}\n`;
}
