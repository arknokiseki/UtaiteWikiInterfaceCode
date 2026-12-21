import { inAppUrl } from './links.js';

const url = (href: string) => inAppUrl(href, '/w', 'https://utaite.wiki');

test.each([
  ['/wiki/Ado', '/w/index.php?title=Ado'],
  ['/wiki/Ado?action=edit&section=2', '/w/index.php?title=Ado&action=edit&section=2'],
  ['/wiki/Ado#Songs', '/w/index.php?title=Ado#Songs'],
  ['/wiki/Ado?a=1#Songs', '/w/index.php?title=Ado&a=1#Songs'],
  ['https://utaite.wiki/wiki/%E3%81%86%E3%81%9F', '/w/index.php?title=%E3%81%86%E3%81%9F'],
  ['/wiki/A%26B', '/w/index.php?title=A%26B'],
])('%s opens as %s', (href, target) => { expect(url(href)).toBe(target); });

test.each(['#top', '/w/index.php?title=A', 'https://example.org/wiki/A', 'mailto:a@b.c', ''])('%s is left alone', (href) => {
  expect(url(href)).toBeNull();
});
