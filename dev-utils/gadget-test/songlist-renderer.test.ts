/* eslint-disable @typescript-eslint/no-require-imports */
import { ARTIST_CASES } from '../songlist-artist-cases.ts';

const g = globalThis as any;

beforeAll(() => {
  g.mediaWiki = {
    util: { getUrl: (t: string) => '/wiki/' + String(t).replace(/ /g, '_') },
    config: { get: () => 'Rinu' },
  };
  g.jQuery = function () { return undefined; };
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistRenderer.ts');
});

const R = () => g.SonglistRenderer;

describe('SonglistRenderer owner matching (mirrors the Lua tests)', () => {
  it.each([
    ['[[Rinu]]', 'Rinu', true],
    ['rinu', 'Rinu', true],
    ['[[Light_Akarui|Akarui Light]]', 'Light Akarui', true],
    ['[[Light Akarui|Akarui Light]]', 'Akarui Light', true],
    ['[[Light Akarui{{!}}Akarui Light]]', 'Akarui Light', true],
    ['Jel', 'Rinu', false],
    ['[[Rinu-chan]]', 'Rinu', false],
    ['', '', false],
  ])('isOwnerArtist(%j, %j) is %s', (artist, owner, expected) => {
    expect(R().isOwnerArtist(artist, owner)).toBe(expected);
  });

  it('takes the owner from the first path segment', () => {
    expect(R().ownerOf('Rinu/Songs/songs.json')).toBe('Rinu');
  });
});

describe('SonglistRenderer cells', () => {
  it('renders only the links a song has', () => {
    const html = R().renderLinks({ youtube_id: 'N2oCvXq3rOc' });
    expect(html).toContain('youtu.be/N2oCvXq3rOc');
    expect(html).not.toContain('dead-icon-link');
    expect(html).not.toContain('uw-nicovideo');
  });

  it('shows closed TmBox as its logo with its name and id, and no link', () => {
    const html = R().renderLinks({ other_services: [{ service_name: 'TmBox', video_link: 'http://tmbox.net/pl/12"34' }] });
    expect(html).toMatch(/^.*<abbr class="no-external" title="TmBox: 12&quot;34"><svg .*#c9a100.*<\/svg><\/abbr>/);
    expect(html).not.toContain('href');
  });

  it('puts the links right after the title, before the translation', () => {
    const html = R().renderTitle({ title: 'Kilmer', title_translation: 'K', youtube_id: 'N2oCvXq3rOc' });
    expect(html.indexOf('youtu.be')).toBeLessThan(html.indexOf('(K)'));
  });

  it('drops the owner from featured chips', () => {
    const html = R().renderDetails({ featured_artists: ['Rinu', '[[Root]]'] }, 'Rinu');
    expect((html.match(/orikyoku-badge__featuring/g) || []).length).toBe(1);
    expect(html).toContain('>Root</a>');
  });

  it('is empty when there is nothing to say', () => {
    expect(R().renderDetails({}, 'Rinu')).toBe('');
  });

  it('shows the status text, like the Lua list', () => {
    expect(R().renderDetails({ status: 'unlisted' }, 'Rinu')).toBe('<b>(Unlisted)</b>');
  });

  it('shows no date for an unknown date but sorts it last', () => {
    expect(R().renderDate({ upload_date: 'N/A' }, 'display')).toBe('');
    expect(R().renderDate({ upload_date: 'N/A' }, 'sort')).toBe('9999-12-31');
    expect(R().renderDate({ upload_date: '2020-05-05' }, 'display')).toBe('2020-05-05');
  });
});

describe('SonglistRenderer options', () => {
  const $table = (inViews: boolean) => ({
    attr: () => 'Rinu/Songs/songs.json',
    closest: () => ({ length: inViews ? 1 : 0 }),
  });

  it('gives four columns inside the views block', () => {
    expect(R().getOptions($table(true)).columns).toHaveLength(4);
  });

  it('keeps the six legacy columns for old markup', () => {
    expect(R().getOptions($table(false)).columns).toHaveLength(6);
  });

  it('offers an All page size', () => {
    expect(R().getOptions($table(true)).lengthMenu).toEqual([[25, 50, 100, -1], [25, 50, 100, 'All']]);
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};

describe('SonglistRenderer status', () => {
  it('names a known status and ignores an object property name', () => {
    expect(R().renderDetails({ status: 'unlisted' }, '')).toBe('<b>(Unlisted)</b>');
    expect(R().renderDetails({ status: 'toString' }, '')).toBe('');
  });
});

describe('SonglistRenderer bold and italic', () => {
  it.each([
    ["'''x [[A|b''' c]]", '<b>x <a href="/wiki/A" target="_blank" rel="noopener noreferrer">b c</a></b>'],
    ["[[A|''b]] c'' d", '<a href="/wiki/A" target="_blank" rel="noopener noreferrer">b</a> c d'],
    ["'''a''' ''b''", '<b>a</b> <i>b</i>'],
  ])('closes every tag it opens in %s', (text, html) => {
    expect(R().parseWikiMarkup(text)).toBe(html);
  });
});

describe('SonglistRenderer YouTube offset', () => {
  it.each([['314s', '?t=314'], [90, '?t=90'], ['0s', ''], [null, ''], ['1m', '']])('links to %j', (offset, query) => {
    expect(R().renderLinks({ youtube_id: 'N2oCvXq3rOc', youtube_timestamp: offset })).toContain(`href="https://youtu.be/N2oCvXq3rOc${query}"`);
  });
});

describe('SonglistSchema artists', () => {
  // The same rule as sanitiseArtist() in Module:SonglistFromJson: a pipe survives only inside a link.
  it('drops {{!}} outside links and keeps it inside, like the Lua module', () => {
    expect(g.SonglistSchema.sanitizeValue('featured_artists', ['A{{!}}B', '[[A{{!}}B]]'], {}).value).toEqual(['AB', '[[A|B]]']);
  });
  it.each(ARTIST_CASES)('%s, like the Lua module', (_name, value, clean) => {
    expect(g.SonglistSchema.sanitizeValue('featured_artists', [value], {}).value).toEqual([clean]);
  });
  it.each(ARTIST_CASES)('%s, and cleaning it again changes nothing', (_name, _value, clean) => {
    expect(g.SonglistSchema.sanitiseArtist(clean)).toBe(clean);
  });
});
