import {
  SIZE_KEY, MIN_SCALE, MAX_SCALE, parseScale, readScale, writeScale, applyScale, sizeControl,
} from './size.js';

const memory = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => { data[k] = String(v); },
    removeItem: (k: string) => { delete data[k]; },
  };
};

describe('parseScale', () => {
  test('accepts numbers in range, rounded to the slider step', () => {
    expect(parseScale('1.2')).toBe(1.2);
    expect(parseScale('1.23')).toBe(1.25);
    expect(parseScale(0.9)).toBe(0.9);
  });
  test('clamps to the range', () => {
    expect(parseScale('9')).toBe(MAX_SCALE);
    expect(parseScale('0.1')).toBe(MIN_SCALE);
  });
  test('anything that is not a plain number is the default', () => {
    for (const bad of [null, undefined, '', 'abc', 'NaN', 'Infinity', '1;background:url(x)', '1)', '{}', '1e400']) {
      expect(parseScale(bad)).toBe(1);
    }
  });
});

describe('saving', () => {
  test('reads a saved size, and the default when there is none or it is junk', () => {
    expect(readScale(memory({ [SIZE_KEY]: '1.1' }))).toBe(1.1);
    expect(readScale(memory())).toBe(1);
    expect(readScale(memory({ [SIZE_KEY]: '</style><script>' }))).toBe(1);
    expect(readScale(null)).toBe(1);
  });
  test('saves a size; the default removes the entry', () => {
    const s = memory();
    writeScale(s, 1.15);
    expect(s.data[SIZE_KEY]).toBe('1.15');
    writeScale(s, 1);
    expect(SIZE_KEY in s.data).toBe(false);
  });
  test('blocked storage is not an error', () => {
    const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('x'); } };
    expect(readScale(throwing)).toBe(1);
    expect(() => writeScale(throwing, 1.2)).not.toThrow();
  });
});

describe('applyScale', () => {
  test('sets the variable as a clean number, and clears it at the default', () => {
    const root = document.createElement('div');
    applyScale(root, 1.2);
    expect(root.style.getPropertyValue('--ccl-scale')).toBe('1.2');
    applyScale(root, 1);
    expect(root.style.getPropertyValue('--ccl-scale')).toBe('');
  });
  test('an out-of-range or bad value never reaches the style', () => {
    const root = document.createElement('div');
    applyScale(root, Number('1;color:red'));
    expect(root.style.getPropertyValue('--ccl-scale')).toBe('');
    applyScale(root, 99);
    expect(root.style.getPropertyValue('--ccl-scale')).toBe(String(MAX_SCALE));
  });
});

describe('sizeControl', () => {
  test('a labelled slider over the range, showing the size as a percentage', () => {
    const control = sizeControl(document, 1.1, () => {});
    const input = control.querySelector('input')!;
    expect(input.type).toBe('range');
    expect(input.getAttribute('aria-label')).toBe('Lyrics text size');
    expect([input.min, input.max, input.value]).toEqual([String(MIN_SCALE), String(MAX_SCALE), '1.1']);
    expect(input.getAttribute('aria-valuetext')).toBe('110%');
    expect(control.querySelector('.ccl-size__value')!.textContent).toBe('110%');
  });
  test('moving it reports the new size and updates the label', () => {
    const seen: number[] = [];
    const control = sizeControl(document, 1, n => seen.push(n));
    const input = control.querySelector('input')!;
    input.value = '1.3';
    input.dispatchEvent(new Event('input'));
    expect(seen).toEqual([1.3]);
    expect(control.querySelector('.ccl-size__value')!.textContent).toBe('130%');
  });
  test('reset appears only off the default, and goes back to it', () => {
    const seen: number[] = [];
    const control = sizeControl(document, 1.2, n => seen.push(n));
    const reset = control.querySelector<HTMLButtonElement>('.ccl-size__reset')!;
    expect(reset.hidden).toBe(false);
    reset.click();
    expect(seen).toEqual([1]);
    expect(reset.hidden).toBe(true);
    expect(control.querySelector('input')!.value).toBe('1');
  });
  test('set() moves every control without reporting back', () => {
    const seen: number[] = [];
    const control = sizeControl(document, 1, n => seen.push(n));
    control.set(1.4);
    expect(control.querySelector('input')!.value).toBe('1.4');
    expect(seen).toEqual([]);
  });
});
