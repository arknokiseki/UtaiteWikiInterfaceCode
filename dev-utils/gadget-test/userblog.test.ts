/* eslint-disable @typescript-eslint/no-require-imports */
import { $ } from './mini-jquery.js';

const g = globalThis as any;
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const flush = () => new Promise((r) => setTimeout(r, 20));

const fired: string[] = [];
let avatarConfig: string | null = null;

function load(wgPageName: string, ...posts: Record<string, unknown>[]) {
  document.body.innerHTML = '<h1 class="citizen-page-heading"></h1><div id="mw-content-text"></div>';
  g.Skeleton = { line: () => '', text: () => '', block: () => '', show: () => ({ done() { /* nothing to remove */ } }) };
  const config: Record<string, unknown> = {
    wgPageName, wgTitle: wgPageName.split(':')[1].replace(/_/g, ' '), wgNamespaceNumber: 3000, wgAction: 'view', wgUserName: null,
  };
  g.jQuery = $;
  g.mediaWiki = g.mw = {
    config: { get: (k: string) => config[k] },
    loader: { using: () => Promise.resolve() },
    html: { escape },
    util: { getUrl: (t: string) => '/wiki/' + t.replace(/ /g, '_') },
    Title: { newFromText: () => null },
    hook: (name: string) => ({ fire() { fired.push(name); } }),
    Api: function () {
      return {
        // Like the wiki: at most 20 extracts in one answer.
        get: (p: any) => Promise.resolve(p.list === 'allpages'
          ? { query: { allpages: posts.map((x) => ({ title: x.title })) } }
          : p.titles === 'Template:LatestUserBlogs/config.json'
            ? (avatarConfig === null ? {} : { query: { pages: [{ revisions: [{ slots: { main: { content: avatarConfig } } }] }] } })
            : { query: { pages: Object.fromEntries(posts.filter((x) => p.titles.replace(/_/g, ' ').split('|').includes(x.title))
              .map((x, i) => [i + 1, i < 20 ? x : { ...x, extract: undefined }])) } }),
      };
    },
  };
  jest.isolateModules(() => { require('../../src/gadgets/blog/userblog/userblog.ts'); });
  return flush();
}

const revisions = [{ timestamp: '2026-12-01T00:00:00Z' }];

describe('userblog listing', () => {
  // TextExtracts' explaintext turns an escaped &lt;img&gt; in the post into a literal tag.
  it('shows tags in a post excerpt as text', async () => {
    const extract = 'Hi <img src=x onerror="alert(1)"> & bye';
    await load('User_blog:Eve', { title: 'User blog:Eve/Hello', revisions, extract });
    const card = document.querySelector('.blog-card-excerpt')!;
    expect(card.querySelector('img')).toBeNull();
    expect(card.textContent).toBe(extract);
  });

  it('keeps quotes and ampersands in a title intact, inside its link', async () => {
    await load('User_blog:Eve', { title: 'User blog:Eve/A "quoted" & B', revisions });
    const link = document.querySelector('.blog-card-title a')!;
    expect(link.textContent).toBe('A "quoted" & B');
    expect(link.getAttribute('href')).toBe('/wiki/User_blog:Eve/A_"quoted"_&_B');
    expect(document.querySelector('.read-more-button')!.getAttribute('href')).toBe('/wiki/User_blog:Eve/A_"quoted"_&_B');
  });
});

describe('userblog post header', () => {
  it('keeps the author link intact for a name with a quote', async () => {
    await load('User_blog:A"b/Post', { title: 'User blog:A"b/Post', revisions });
    const links = [...document.querySelectorAll('.custom-blog-details a')];
    expect(links.map((a) => [a.getAttribute('href'), a.textContent])).toEqual([
      ['/wiki/User:A"b', 'A"b'],
      ['/wiki/User_blog:A"b', 'User blog:A"b'],
    ]);
  });
});

describe('userblog with many posts', () => {
  it('shows an excerpt for every post, newest first', async () => {
    const posts = Array.from({ length: 34 }, (_, i) => ({
      title: `User blog:Eve/P${i}`, extract: `text ${i}`,
      revisions: [{ timestamp: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T00:00:${String(i).padStart(2, '0')}Z` }],
    }));
    await load('User_blog:Eve', ...posts);
    const cards = [...document.querySelectorAll('.blog-card')];
    expect(cards).toHaveLength(34);
    expect(cards.every((c) => /^text \d+$/.test(c.querySelector('.blog-card-excerpt')?.textContent || ''))).toBe(true);
    expect(cards[0].querySelector('.blog-card-title')!.textContent).toBe('P27');
  });
});

describe('userblog avatar', () => {
  it('is handed over without announcing the header as the page content', async () => {
    fired.length = 0;
    await load('User_blog:Eve', { title: 'User blog:Eve/A', revisions });
    expect(fired).toEqual(['getuserprofile.content']);
  });

  it('is still handed over when the fallback list is broken JSON', async () => {
    fired.length = 0;
    avatarConfig = '{oops';
    await load('User_blog:Eve', { title: 'User blog:Eve/A', revisions });
    avatarConfig = null;
    expect(fired).toEqual(['getuserprofile.content']);
  });
});
