import { wrapLines, partContainers, LINE_CLASS } from './lines.js';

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

describe('partContainers', () => {
  function page(html: string): HTMLElement {
    const root = document.createElement('div');
    root.innerHTML = html;
    return root;
  }
  const names = (els: HTMLElement[]) => els.map(el => el.dataset.n);

  test("a row's cells and each div part, in page order", () => {
    const root = page(`
      <div class="sxfn lan" data-n="d1">one</div>
      <table><tbody>
        <tr class="sxfn kosame"><td data-n="c1">a</td><td data-n="c2">b</td></tr>
        <tr><td data-n="plain">not a part</td></tr>
      </tbody></table>
      <div class="sxfn suchi" data-n="d2">two</div>`);
    expect(names(partContainers(root, ['sxfn']))).toEqual(['d1', 'c1', 'c2', 'd2']);
  });

  test('a part inside another part, and the member data, are left alone', () => {
    const root = page(`
      <div class="sxfn lan" data-n="outer">a <span class="sxfn kosame" data-n="inner">b</span></div>
      <div class="ccl-data" data-part="sxfn"><span class="sxfn lan" data-n="chip">LAN</span></div>
      <div class="ccl-legend" data-part="sxfn"><span class="sxfn" data-n="legend">x</span></div>`);
    expect(names(partContainers(root, ['sxfn']))).toEqual(['outer']);
  });

  test('only the given part classes count', () => {
    const root = page('<div class="sxfn" data-n="a">a</div><div class="other" data-n="b">b</div>');
    expect(names(partContainers(root, ['sxfn']))).toEqual(['a']);
    expect(names(partContainers(root, ['sxfn', 'other']))).toEqual(['a', 'b']);
    expect(partContainers(root, [])).toEqual([]);
  });
});

describe('formatting that runs over several lines', () => {
  test('is split, so each line is a line of its own', () => {
    const td = cell('<i class="x" id="i">one\ntwo <b>and\nthree</b></i>\nfour');
    const before = td.textContent;
    const lines = wrapLines(td);
    expect(texts(lines)).toEqual(['one', 'two and', 'three', 'four']);
    expect(td.textContent).toBe(before);
    expect(lines.slice(0, 3).every(l => l.querySelector('i.x'))).toBe(true);
    expect(lines[2].querySelector('b')!.textContent).toBe('three');
    expect(td.querySelectorAll('#i')).toHaveLength(1);
  });

  test('also with <br> inside', () => {
    const td = cell('<span>a<br>b</span> c');
    expect(texts(wrapLines(td))).toEqual(['a', 'b c']);
    expect(td.querySelectorAll('br')).toHaveLength(1);
  });

  test('a line break at its edge makes no empty line', () => {
    expect(texts(wrapLines(cell('<i>a\n</i>b')))).toEqual(['a', 'b']);
  });
});
