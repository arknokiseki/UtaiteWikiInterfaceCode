import { openUptodateModal } from './uptodate-modal.js';
import { applyEdits, findUptodateCall } from './uptodate-params.js';
import type { UptodateEdits } from './uptodate-params.js';
import { detectStatus } from './status-detect.js';

function open(wikitext: string, status: string, onSave: (e: UptodateEdits) => Promise<void> = () => Promise.resolve()) {
  document.body.innerHTML = '';
  openUptodateModal({
    editTitle: 'X/Songs',
    call: findUptodateCall(wikitext)!,
    detection: detectStatus(`{{Utaite|status=${status}}}`),
    fallbackDate: 'December 21, 2026',
    preview: (edits) => applyEdits(wikitext, edits) || '',
    onSave
  });
}
const pin = () => document.querySelector<HTMLInputElement>('.ute-check input')!;
const preview = () => document.querySelector('.ute-preview')!.textContent;
const save = () => document.querySelector<HTMLButtonElement>('.ute-btn-primary')!.click();
const shown = () => document.querySelector('.ute-modal') !== null;

describe('the pin', () => {
  test('stays when the page already has it, whatever the status says', () => {
    open('{{Uptodate|March 1, 2026|force-uptodate=yes}}', '{{Active}}');
    expect(pin().checked).toBe(true);
    expect(preview()).toBe('{{Uptodate|March 1, 2026|force-uptodate=yes}}');
  });

  test('is suggested for an inactive singer without one', () => {
    open('{{Uptodate|March 1, 2026}}', '{{Inactive}}');
    expect(pin().checked).toBe(true);
  });

  test('is off for an active singer without one', () => {
    open('{{Uptodate|March 1, 2026}}', '{{Active}}');
    expect(pin().checked).toBe(false);
  });

  // The module pins only on "yes"; another value is somebody's deliberate no.
  test('is not suggested over an explicit no', () => {
    open('{{Uptodate|March 1, 2026|force-uptodate=no}}', '{{Inactive}}');
    expect(pin().checked).toBe(false);
  });
});

test('|1= fills in the date', () => {
  open('{{Uptodate|1=March 1, 2026}}', '{{Active}}');
  expect(document.querySelector<HTMLInputElement>('.ute-input')!.value).toBe('March 1, 2026');
});

test('stays open while saving, so the reload does not come as a surprise', async () => {
  let fail: (e: unknown) => void = () => undefined;
  open('{{Uptodate|March 1, 2026}}', '{{Active}}', () => new Promise((_ok, no) => { fail = no; }));
  save();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  document.querySelector<HTMLElement>('.ute-overlay')!.click();
  document.querySelector<HTMLElement>('.ute-close')!.click();
  expect(shown()).toBe(true);
  fail({ error: { code: 'protectedpage', info: 'This page is protected.' } });
  await Promise.resolve();
  await Promise.resolve();
  expect(document.querySelector('.ute-status')!.textContent).toBe('Save failed: This page is protected.');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(shown()).toBe(false);
});
