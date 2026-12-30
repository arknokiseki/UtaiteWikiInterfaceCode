/** What the import has to know about each season. For a new season, add an entry at the top. */

export interface RankingInfo {
  id: string; label: string;
  /** Rows the source had when this was written; the import stops at another number */
  expected: number;
  /** past: rankings-2022-2024.csv. csv: the earlier tool. site: the official site. */
  from: 'past' | 'csv' | 'site';
  /** The guest producer chooses the winner, who can have any place (winners.csv) */
  producer: boolean;
}
export interface SeasonInfo {
  slug: string; page: string; name: string; label: string;
  /** First and last day for uploading covers, and the page that says so */
  start?: string; end?: string; source?: string;
  url?: string;
  rankings: RankingInfo[];
}

type Short = [id: string, label: string, expected?: number, from?: RankingInfo['from']];
const NAMES = { old: 'Utattemita Collection', now: 'Utaodo Collection' };
const MAIN = ['top100', 'rookie', 'group'];
const COLLAB = 'Uta × Odo Collab';

/** Top 100, Rookie and Group are in every season. */
function season(slug: string, others: Short[], rest: Partial<SeasonInfo> = {}, group = 50, from: RankingInfo['from'] = 'csv'): SeasonInfo {
  const [year, half] = slug.split('-');
  const Half = half[0].toUpperCase() + half.slice(1);
  const all: Short[] = [['top100', 'Top 100', 100], ['rookie', 'Rookie', 100], ['group', 'Group', group], ...others];
  return {
    slug, page: `Utaodo Collection/${year}/${Half}`, label: `${Half} ${year}`, name: NAMES.now,
    rankings: all.map(([id, label, expected = 50, own = from]) => ({ id, label, expected, from: own,
      producer: ![...MAIN, 'utaodocollabo'].includes(id) })),
    ...rest,
  };
}
const old = { name: NAMES.old };
const site = (slug: string): Partial<SeasonInfo> => ({
  url: `https://utaodo-collection.jp/${slug}/`, source: `https://utaodo-collection.jp/${slug}/ranking/uta-top100/guidelines/`,
});
const past = (slug: string, start: string, end: string): Partial<SeasonInfo> => {
  const url = `https://utattemita-collection.jp/${slug}/`;
  return { ...old, url, source: url, start, end };
};

export const SEASONS: SeasonInfo[] = [
  season('2026-autumn', [['maikip', 'Maiki-P'], ['utsup', 'Utsu-P'], ['utaodocollabo', COLLAB, 38]],
    { ...site('2026-autumn'), start: '2026-09-25', end: '2026-09-28' }, 50, 'site'),
  season('2026-spring', [['kairiki_bear', 'Kairiki Bear'], ['irucaice', 'irucaice'], ['utaodocollabo', COLLAB, 28]],
    { ...site('2026-spring'), start: '2026-03-06', end: '2026-03-09' }),
  season('2025-autumn', [['buzzg', 'buzzG'], ['chinozo', 'Chinozo'], ['utaodocollabo', COLLAB]],
    { ...site('2025-autumn'), start: '2025-09-26', end: '2025-09-29' }),
  season('2025-spring', [['jin', 'Jin'], ['yukino_ito', 'Yukino Ito']],
    { ...old, url: 'https://utattemita-collection.jp/', source: 'https://utattemita-collection.jp/ranking/top100/', start: '2025-03-20', end: '2025-03-23' }),
  season('2024-autumn', [['producer', 'halyosy']], past('2024-autumn', '2024-11-22', '2024-11-25'), 50, 'past'),
  season('2024-spring', [['ine', 'Ine'], ['kemu', 'kemu'], ['minaminominami', 'Minami no Minami']], past('2024-spring', '2024-03-22', '2024-03-25'), 50, 'past'),
  season('2023-autumn', [['namiguru', 'namigroove'], ['natusirotakaaki', 'Natsushiro Takaaki']],
    past('2023-autumn', '2023-09-01', '2023-09-04'), 50, 'past'),
  season('2023-spring', [['marasy', 'marasy'], ['nem', 'Nem']],
    past('2023-spring', '2023-04-21', '2023-04-24'), 50, 'past'),
  season('2022-autumn', [['164', '164'], ['doriko', 'doriko']],
    past('2022-autumn', '2022-10-11', '2022-10-14'), 50, 'past'),
  season('2022-spring', [['hiiragimagnetite', 'Hiiragi Magnetite', 30], ['mikitoP', 'MikitoP', 30]],
    past('2022-spring', '2022-04-26', '2022-04-28'), 30, 'past'),
];
