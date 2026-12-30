/** The "Columns" button: a checkbox per column, and Reset. */

interface Column { visible(show?: boolean): boolean; header(): HTMLElement }
export interface ColumnsApi {
  columns: { (): { every(fn: (this: Column, index: number) => void): void }; adjust(): { draw(keepPage: false): unknown } };
  column(index: number): Column;
  responsive?: { recalc(): void };
}

export function columnsMenu(dt: ColumnsApi, id: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'dt-colvis-wrapper';
  wrapper.innerHTML = '<button type="button" class="dt-colvis-btn" aria-expanded="false">Columns</button>'
    + '<div class="dt-colvis-panel" hidden></div>';
  const button = wrapper.firstElementChild as HTMLButtonElement;
  const panel = wrapper.lastElementChild as HTMLElement;
  panel.id = id;
  button.setAttribute('aria-controls', id);

  const items: Array<{ index: number; box: HTMLInputElement; initial: boolean }> = [];
  dt.columns().every(function (index) {
    const label = document.createElement('label');
    label.className = 'dt-colvis-item';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = this.visible();
    label.append(box, this.header().textContent?.trim() || `Column ${index + 1}`);
    panel.append(label);
    items.push({ index, box, initial: box.checked });
  });
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'dt-colvis-reset';
  reset.textContent = 'Reset';
  panel.append(reset);

  const apply = (): void => {
    items.forEach(({ index, box }) => {
      if (dt.column(index).visible() !== box.checked) dt.column(index).visible(box.checked);
    });
    dt.columns.adjust().draw(false);
    dt.responsive?.recalc();
  };
  panel.addEventListener('change', apply);
  reset.addEventListener('click', () => {
    items.forEach((item) => { item.box.checked = item.initial; });
    apply();
  });

  const onOutside = (e: Event): void => { if (!wrapper.contains(e.target as Node)) toggle(false); };
  const toggle = (open: boolean): void => {
    panel.hidden = !open;
    button.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
    // Only while open, so a table that is taken away leaves nothing behind.
    document[open ? 'addEventListener' : 'removeEventListener']('click', onOutside);
  };
  button.addEventListener('click', () => toggle(panel.hidden));
  wrapper.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    e.stopPropagation();
    toggle(false);
    button.focus();
  });
  return wrapper;
}
