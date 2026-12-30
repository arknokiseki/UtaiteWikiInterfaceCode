import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { recursive: true }) as string[] : [])
  .filter((f) => /\.(ts|js)$/.test(f) && !/\.test\.ts$/.test(f)).map((f) => join(dir, f));

it.each(files('src/gadgets/backstage'))('%s never writes HTML', (file) => {
  expect(readFileSync(file, 'utf8')).not.toMatch(/innerHTML|outerHTML|v-html|insertAdjacentHTML|document\.write|\.html\(/);
});

it.each(files('src/gadgets/backstage').filter((f) => !/api\.ts$/.test(f)))('%s leaves writing to api.ts', (file) => {
  expect(readFileSync(file, 'utf8')).not.toMatch(/postWith|\.post\(|new mw\.Api/);
});

// MediaWiki's parser for gadget code does not know these
const built = files('dist/gadgets/backstage');
(built.length ? it.each(built) : it.skip.each(['not built']))('%s has no object spread or rest', (file) => {
  expect(readFileSync(file, 'utf8')).not.toMatch(/\{\s*\.\.\.|,\s*\.\.\.\w+\s*\}/);
});

// MediaWiki swaps these for U+FFFD on save, so live would run other code than was tested
it.each(built.concat(files('src/gadgets/backstage')))('%s holds no character that a save would change', (file) => {
  const odd = Array.from(readFileSync(file, 'utf8')).filter((c) => {
    const n = c.codePointAt(0)!;
    return (n >= 0xD800 && n <= 0xF8FF) || (n >= 0xFFF0 && n <= 0xFFFF) || (n < 32 && n !== 9 && n !== 10 && n !== 13);
  });
  expect(odd).toEqual([]);
});
