import { wrapLines, LINE_CLASS } from './lines.js';

function cell(html: string): HTMLElement {
  const td = document.createElement('td');
  td.innerHTML = html;
  return td;
}
const texts = (lines: HTMLElement[]) => lines.map(l => l.textContent);

describe('wrapLines', () => {
  test('one line', () => {
    const td = cell('one line\n');
    expect(texts(wrapLines(td))).toEqual(['one line']);
    expect(td.innerHTML).toBe(`<span class="${LINE_CLASS}" data-line="0">one line</span>\n`);
  });

  test("two lines: the second inside MediaWiki's <p>", () => {
    const td = cell('first\n<p>second\n</p>\n');
    const lines = wrapLines(td);
    expect(texts(lines)).toEqual(['first', 'second']);
    expect(lines[1].parentElement!.tagName).toBe('P');
  });

  test('a <p> holding two lines', () => {
    expect(texts(wrapLines(cell('a\n<p>b\nc\n</p>\n')))).toEqual(['a', 'b', 'c']);
  });

  test('ruby and links stay whole inside their line', () => {
    const td = cell('<ruby>漢<rt>かん</rt></ruby>字 <a href="#x">link</a>\n<p><ruby>字<rt>じ</rt></ruby>二\n</p>');
    const lines = wrapLines(td);
    expect(texts(lines)).toEqual(['漢かん字 link', '字じ二']);
    expect(lines[0].querySelector('ruby')).not.toBeNull();
    expect(lines[0].querySelector('a')).not.toBeNull();
  });

  test('<br> ends a line and stays', () => {
    const td = cell('a<br>b');
    expect(texts(wrapLines(td))).toEqual(['a', 'b']);
    expect(td.querySelector('br')).not.toBeNull();
  });

  test('the text reads the same afterwards', () => {
    const td = cell('a\n<p>b\nc\n</p>\n');
    const before = td.textContent;
    wrapLines(td);
    expect(td.textContent).toBe(before);
  });

  test('blank text between lines is not a line', () => {
    expect(texts(wrapLines(cell('\n  \na\n')))).toEqual(['a']);
  });

  test('lines are numbered in order', () => {
    expect(wrapLines(cell('a\nb\nc')).map(l => l.dataset.line)).toEqual(['0', '1', '2']);
  });

  test('running again returns the same spans and wraps nothing new', () => {
    const td = cell('a\nb');
    const first = wrapLines(td);
    expect(wrapLines(td)).toEqual(first);
    expect(td.querySelectorAll(`.${LINE_CLASS}`).length).toBe(2);
  });

  test('an empty cell has no lines', () => {
    const td = cell('');
    expect(wrapLines(td)).toEqual([]);
    expect(td.dataset.cclLines).toBe('0');
  });
});
