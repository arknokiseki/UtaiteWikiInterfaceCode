import { FIGURE } from './fixtures.js';

const g = globalThis as any;
const hooks: Record<string, Array<(x: any) => void>> = {};

test('follows the new video when the content is replaced', () => {
  g.mediaWiki = { hook: (name: string) => ({ add: (f: any) => { (hooks[name] = hooks[name] || []).push(f); } }) };
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('./ColorCodedLyrics.ts');
  const show = () => {
    document.body.innerHTML = `<div class="mw-parser-output">${FIGURE}
      <table><tbody><tr class="sxfn" data-t="0:01"><td>line</td></tr></tbody></table></div>`;
    hooks['wikipage.content'].forEach(f => f([document.body]));
    // what the player needs, set only on the figure the lyrics follow
    return document.querySelector<HTMLElement>('figure')!.dataset.mwIframeconfig;
  };
  expect(show()).toContain('enablejsapi=1');
  expect(show()).toContain('enablejsapi=1');
});
