import {
  headerLabels, filledColumns, applyVisibility, initialVisibility, updateHidden, readHidden, writeHidden, STORAGE_KEY,
} from './columns.js';

function table(html: string): HTMLTableElement {
  const root = document.createElement('div');
  root.innerHTML = `<table class="ccl-lyrics"><tbody>${html}</tbody></table>`;
  return root.querySelector('table')!;
}

const lyrics = () => table(
  '<tr><th>Japanese</th><th>Romaji</th><th>English</th></tr>' +
  '<tr class="sxfn lan"><td>ja</td><td>rom</td><td>en</td></tr>' +
  '<tr class="sxfn"><td colspan="3">♪</td></tr>' +
  '<tr><td colspan="2">ja+rom</td><td>en</td></tr>',
);

const shown = (t: HTMLTableElement) =>
  Array.from(t.rows).map(r => Array.from(r.cells).filter(c => !c.hidden).map(c => `${c.textContent}/${c.colSpan}`));

describe('headerLabels', () => {
  test('reads the first row', () => {
    expect(headerLabels(lyrics())).toEqual(['Japanese', 'Romaji', 'English']);
  });
  test('an empty table has none', () => {
    expect(headerLabels(table(''))).toEqual([]);
  });
});

describe('applyVisibility', () => {
  test('hides a column in every row and shrinks spans across it', () => {
    const t = lyrics();
    applyVisibility(t, [true, false, true]);
    expect(shown(t)).toEqual([
      ['Japanese/1', 'English/1'],
      ['ja/1', 'en/1'],
      ['♪/2'],
      ['ja+rom/1', 'en/1'],
    ]);
  });

  test('a spanning cell goes only when all its columns do', () => {
    const t = lyrics();
    applyVisibility(t, [false, false, true]);
    expect(shown(t)[3]).toEqual(['en/1']);
    expect(shown(t)[2]).toEqual(['♪/1']);
  });

  test('can run again: spans come back from the original', () => {
    const t = lyrics();
    applyVisibility(t, [true, false, false]);
    applyVisibility(t, [true, true, true]);
    expect(shown(t)[2]).toEqual(['♪/3']);
    expect(shown(t)[3]).toEqual(['ja+rom/2', 'en/1']);
  });
});

describe('initialVisibility', () => {
  const labels = ['Japanese', 'Romaji', 'English', 'Chinese'];
  test('as many as fit when nothing is saved', () => {
    expect(initialVisibility(labels, null, 1400)).toEqual([true, true, true, false]);
    expect(initialVisibility(labels, null, 800)).toEqual([true, true, false, false]);
    // a phone stacks the languages under each other, so every one fits
    expect(initialVisibility(labels, null, 390)).toEqual([true, true, true, true]);
  });
  test('the saved choice, by name and ignoring case', () => {
    expect(initialVisibility(labels, ['romaji', 'CHINESE'], 390)).toEqual([true, false, true, false]);
  });
  test('never hides everything', () => {
    expect(initialVisibility(['Japanese'], ['japanese'], 1400)).toEqual([true]);
  });
});

describe('saving', () => {
  test('updateHidden changes only this table\'s names', () => {
    expect(updateHidden(['korean', 'romaji'], ['Japanese', 'Romaji', 'English'], [true, true, false]).sort())
      .toEqual(['english', 'korean']);
  });

  test('round trip through storage, and bad data reads as nothing saved', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
    writeHidden(storage, ['romaji']);
    expect(readHidden(storage)).toEqual(['romaji']);
    store.set(STORAGE_KEY, '{oops');
    expect(readHidden(storage)).toBeNull();
    expect(readHidden(null)).toBeNull();
  });
});

describe('empty columns', () => {
  const partly = () => table(
    '<tr><th>Japanese</th><th>Romaji</th><th>English</th></tr>' +
    '<tr class="sxfn lan"><td>ja</td><td> </td><td></td></tr>' +
    '<tr class="sxfn"><td colspan="3">♪</td></tr>' +
    '<tr><td>ja</td><td></td><td>en</td></tr>',
  );
  test('a column is filled when one of its own cells has text; shared cells do not count', () => {
    expect(filledColumns(partly())).toEqual([true, false, true]);
    expect(filledColumns(lyrics())).toEqual([true, true, true]);
  });
  test('on a phone every filled column shows, stacked', () => {
    expect(initialVisibility(['Japanese', 'Romaji', 'English'], null, 390, [true, false, true])).toEqual([true, false, true]);
  });
  test('empty columns start hidden, whatever the width or the saved choice', () => {
    const filled = [true, false, false];
    expect(initialVisibility(['Japanese', 'Romaji', 'English'], null, 1400, filled)).toEqual([true, false, false]);
    expect(initialVisibility(['Japanese', 'Romaji', 'English'], [], 1400, filled)).toEqual([true, false, false]);
  });
  test('the fit counts filled columns only', () => {
    // a tablet fits two: Japanese and English, skipping the empty Romaji
    expect(initialVisibility(['Japanese', 'Romaji', 'English'], null, 800, [true, false, true])).toEqual([true, false, true]);
  });
  test('with every column empty, the first still shows', () => {
    expect(initialVisibility(['A', 'B'], null, 1400, [false, false])).toEqual([true, false]);
  });
  test('an empty column hidden here is not saved as hidden, so it still shows on songs that have it', () => {
    const out = updateHidden([], ['Japanese', 'Romaji', 'English'], [true, false, false], [true, false, true]);
    expect(out).toEqual(['english']);
  });
  test('showing an empty column is still saved', () => {
    const out = updateHidden(['romaji'], ['Japanese', 'Romaji'], [true, true], [true, false]);
    expect(out).toEqual([]);
  });
});
