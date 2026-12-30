/** Reads the rankings from the CSV files of the earlier tool, old live pages and the official site. */

export interface Row {
  rank: number; video: string; uploader: string; title: string;
  /** Nico Nico account of the uploader */
  user?: string;
  uploader_romaji?: string; title_romaji?: string;
  /** Page name, for somebody whose account isn't in an infobox */
  article?: string;
}
/** A winner whom the producer chose; not everybody of them is in the ranking */
export type Winner = Omit<Row, 'rank'>;
export interface Award extends Winner { award: string; tier: string }
type Fields = Record<string, string | number | undefined>;

/** As MediaWiki saves it, so that a second import shows no differences. */
export function clean(text: string | number | undefined): string {
  // eslint-disable-next-line no-control-regex
  return String(text ?? '').replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f\u200b\ufeff\ufffe\uffff]/g, '').normalize('NFC').replace(/ {2,}/g, ' ').trim();
}

const unlink = (name: string): string => name.replace(/^\[\[(.*)\]\]$/, '$1');

/**
 * The official site says "投稿者名取得をスキップしました" (skipped getting the name) for a few videos.
 * Their names now, from the video's own page. Without an entry here the name counts as missing.
 */
const SKIPPED = '投稿者名取得をスキップしました';
const NAMES: Record<string, string> = { sm42111488: 'ちょまいよ', sm42112643: 'KqI', sm44751681: '丙 / hinoe' };

/** Only the fields that have a value. */
function some<T extends object>(fields: T): Partial<T> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== '')) as Partial<T>;
}

export function parseCsv(text: string): Record<string, string>[] {
  const lines: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const input = text.replace(/^\ufeff/, '');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (input[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') {
      lines.at(-1)!.push(cell);
      cell = '';
      if (c === '\n') lines.push([]);
    } else if (c !== '\r') cell += c;
  }
  if (cell || lines.at(-1)!.length) lines.at(-1)!.push(cell); else lines.pop();
  const [head, ...rows] = lines;
  return rows.map((row) => Object.fromEntries(head.map((name, i) => [name, row[i] ?? ''])));
}

export function winnersFromCsv(records: Fields[], rows: Row[]): Winner[] {
  return records.map((record) => {
    const { rank: _, ...ranked } = rows.find((row) => row.video === record.video_id) ?? { rank: 0, video: clean(record.video_id), ...people(record) };
    return ranked;
  });
}

/** Files until 2024 have no uploader_raw; there uploader_rom holds the Japanese name. */
function people(record: Fields): Pick<Row, 'uploader' | 'title'> & Partial<Row> {
  const written = clean(record.uploader_raw);
  const raw = written === SKIPPED ? NAMES[clean(record.video_id)] ?? '' : written;
  const rom = unlink(clean(record.uploader_rom));
  return {
    uploader: raw || rom, title: clean(record.title_raw),
    ...some({ uploader_romaji: raw ? rom : '', title_romaji: clean(record.title_rom) }),
  };
}

export function rowsFromCsv(records: Fields[]): Row[] {
  return records.map((record) => ({
    rank: Number(record.rank), video: clean(record.video_id), ...people(record),
    // Only the official site of Autumn 2024 tells it
    ...some({ user: clean(record.account) }),
  }));
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) =>
  (dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTITIES[name] ?? all));

/** Autumn 2026. The site changes nearly every season, so look at this first for a new one. */
export function rowsFromSite(html: string): Row[] {
  const grid = html.split('final-ranking-grid is-pc')[1]?.split('final-ranking-grid')[0];
  if (!grid) throw new Error('No "final-ranking-grid is-pc" on the page: the site has a new layout');
  const text = (part: string, name: string): string => clean(decode(part.match(new RegExp(`class="${name}"[^>]*>([\\s\\S]*?)</span>`))?.[1] ?? ''));
  return [...grid.matchAll(/ranked-card is-rank-(\d+)([\s\S]*?)(?=ranked-card is-rank-|$)/g)].map(([, rank, part]) => ({
    rank: Number(rank), video: part.match(/\/watch\/([a-z]{2}\d+)/)?.[1] ?? '',
    uploader: text(part, 'ranking-card-username'), title: text(part, 'ranking-card-text'),
  }));
}

const TIERS = [/大賞|特別賞/, /./, /優秀賞/, /入選/];

/** The main prize of each award first. */
export function awardsFromCsv(records: Fields[]): Award[] {
  const order = [...new Set(records.map((r) => clean(r.award)))];
  const tier = (award: Award): number => [0, 2, 3, 1].find((i) => TIERS[i].test(award.tier)) ?? 1;
  return records
    .map((r): Award => ({ award: clean(r.award), tier: clean(r.tier), video: clean(r.video_id), ...people(r) }))
    .sort((a, b) => order.indexOf(a.award) - order.indexOf(b.award) || tier(a) - tier(b));
}
