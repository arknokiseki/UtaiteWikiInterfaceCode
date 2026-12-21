/* eslint-disable @typescript-eslint/no-require-imports */
import { $ } from './mini-jquery.js';

const g = globalThis as any;
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const flush = () => new Promise((r) => setTimeout(r, 20));

function load(wgPageName: string, post: Record<string, unknown>) {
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
    hook: () => ({ fire() { /* avatars are not under test */ } }),
    Api: function () {
      return {
        get: (p: any) => Promise.resolve(
          p.list === 'allpages' ? { query: { allpages: [{ title: post.title }] } }
            : p.titles === post.title ? { query: { pages: { 1: post } } } : {}),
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
