import { columnsMenu } from './columns-menu.js';

function setup() {
  const visible = [true, true, false];
  const calls: string[] = [];
  const column = (i: number) => ({
    visible: (show?: boolean) => { if (show !== undefined) { visible[i] = show; calls.push(`${i}:${show}`); } return visible[i]; },
    header: () => Object.assign(document.createElement('th'), { textContent: ['No.', 'Title', ''][i] }),
  });
  const columns = Object.assign(() => ({ every: (fn: any) => visible.forEach((_v, i) => fn.call(column(i), i)) }),
    { adjust: () => ({ draw: () => calls.push('draw') }) });
  const menu = columnsMenu({ columns, column, responsive: { recalc: () => { calls.push('recalc'); } } } as any, 'm1');
  document.body.replaceChildren(menu);
  const boxes = [...menu.querySelectorAll('input')];
  return { visible, calls, menu, boxes, button: menu.querySelector('button')!, panel: document.getElementById('m1')! };
}

test('lists the columns, and hides one', () => {
  const { visible, calls, boxes, panel } = setup();
  expect([...panel.querySelectorAll('label')].map((l) => l.textContent)).toEqual(['No.', 'Title', 'Column 3']);
  expect(boxes.map((b) => b.checked)).toEqual([true, true, false]);
  boxes[1].click();
  expect(visible).toEqual([true, false, false]);
  expect(calls).toEqual(['1:false', 'draw', 'recalc']);
});

test('Reset brings back the first state, boxes too', () => {
  const { visible, boxes, menu } = setup();
  boxes[0].click();
  boxes[2].click();
  menu.querySelector<HTMLElement>('.dt-colvis-reset')!.click();
  expect(visible).toEqual([true, true, false]);
  expect(boxes.map((b) => b.checked)).toEqual([true, true, false]);
});

test('closes with Esc, back on the button, and with a click elsewhere', () => {
  const { button, panel, boxes } = setup();
  button.click();
  expect(panel.hidden).toBe(false);
  expect(button.getAttribute('aria-expanded')).toBe('true');
  boxes[0].click();
  expect(panel.hidden).toBe(false);
  boxes[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(panel.hidden).toBe(true);
  expect(document.activeElement).toBe(button);
  button.click();
  document.body.click();
  expect(panel.hidden).toBe(true);
});
