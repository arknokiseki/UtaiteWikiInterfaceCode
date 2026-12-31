/** @jest-environment jsdom */
import { wait } from './waiting.js';

const picture = (width = 220, height = 200, complete = false): HTMLImageElement => {
  document.body.innerHTML = '<a><img></a>';
  const img = document.querySelector('img')!;
  Object.defineProperty(img, 'offsetWidth', { value: width });
  Object.defineProperty(img, 'offsetHeight', { value: height });
  Object.defineProperty(img, 'complete', { value: complete, writable: true });
  return img;
};
const box = (): HTMLElement | null => document.querySelector('.uw-image-loading');

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('shows a Font Awesome spinner of the picture’s size after a moment', () => {
  wait(picture());
  expect(box()).toBeNull();
  jest.advanceTimersByTime(250);
  expect(box()!.style.width).toBe('220px');
  expect(box()!.style.height).toBe('200px');
  expect(box()!.getAttribute('aria-hidden')).toBe('true');
  expect(box()!.querySelector('i.fa-solid.fa-circle-notch.fa-spin')).not.toBeNull();
});

it.each(['load', 'error'])('goes away on %s', (event) => {
  const img = picture();
  wait(img);
  jest.advanceTimersByTime(250);
  expect(img.parentElement!.className).toBe('uw-image-loading-parent');
  img.dispatchEvent(new Event(event));
  expect(box()).toBeNull();
  expect(img.parentElement!.className).toBe('');
});

it('never flashes for a quick picture', () => {
  const img = picture();
  wait(img);
  jest.advanceTimersByTime(100);
  img.dispatchEvent(new Event('load'));
  jest.advanceTimersByTime(500);
  expect(box()).toBeNull();
});

it('leaves icons and finished pictures alone', () => {
  wait(picture(32, 32));
  jest.advanceTimersByTime(250);
  expect(box()).toBeNull();
  wait(picture(220, 200, true));
  jest.advanceTimersByTime(250);
  expect(box()).toBeNull();
});

it('shows one spinner per picture', () => {
  const img = picture();
  wait(img);
  wait(img);
  jest.advanceTimersByTime(250);
  expect(document.querySelectorAll('.uw-image-loading')).toHaveLength(1);
});

it('keeps the space of an infobox picture only while it loads', () => {
  const img = picture();
  const link = img.parentElement!;
  link.className = 'image-thumbnail';
  document.body.innerHTML = '<aside class="portable-infobox"></aside>';
  document.querySelector('aside')!.append(link);
  wait(img);
  expect(link.classList.contains('uw-image-loading-room')).toBe(true);
  img.dispatchEvent(new Event('load'));
  expect(link.className).toBe('image-thumbnail');
});
