/** Everything that is done to a file in the browser before the wiki sees it. */
import { nameOf, sizeOf } from './names.js';
import type { Prepared } from './types.js';

const QUALITY = 0.9;
const PICTURE = 240;
/** Reading a longer file at once could fill the memory; the wiki finds duplicates of it itself */
const HASH_UP_TO = 200 * 1024 * 1024;

/** The type by a file's first bytes. Browsers happily save a WebP under the name "x.png". */
export function typeOf(bytes: Uint8Array): string {
  const text = Array.from(bytes.slice(0, 12)).map((b) => String.fromCharCode(b)).join('');
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'jpg';
  if (text.slice(0, 4) === '\x89PNG') return 'png';
  if (text.slice(0, 4) === 'GIF8') return 'gif';
  if (text.slice(0, 4) === 'RIFF' && text.slice(8, 12) === 'WEBP') return 'webp';
  return '';
}

type Size = { width: number; height: number };

function draw(from: ImageBitmap | HTMLImageElement, size: Size, most: number): HTMLCanvasElement {
  const scale = Math.min(1, most / Math.max(size.width, size.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(size.width * scale));
  canvas.height = Math.max(1, Math.round(size.height * scale));
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('This browser can’t convert pictures');
  pen.drawImage(from, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> => new Promise((resolve) => { canvas.toBlob(resolve, 'image/webp', QUALITY); });

/**
 * A drawing of an SVG, never the SVG itself: opened in a tab of its own, its address would
 * belong to the wiki, and so would the scripts inside. Inside an <img> they never run.
 */
async function svgPicture(file: File): Promise<string> {
  const address = URL.createObjectURL(new Blob([file], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = address; });
    const small = await toBlob(draw(image, { width: image.naturalWidth || PICTURE, height: image.naturalHeight || PICTURE }, PICTURE));
    return small ? URL.createObjectURL(small) : '';
  } catch (_e) {
    // The wiki decides whether the file is good; only the picture is missing
    return '';
  } finally {
    URL.revokeObjectURL(address);
  }
}

async function sha1Of(blob: Blob): Promise<string> {
  if (blob.size > HASH_UP_TO || !window.crypto || !crypto.subtle) return '';
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', await blob.arrayBuffer()));
  return Array.from(hash).map((b) => ('0' + b.toString(16)).slice(-2)).join('');
}

export async function prepare(file: File): Promise<Prepared> {
  if (!file.size) throw new Error('This file is empty');
  let blob: Blob = file;
  let type: string;
  try {
    type = typeOf(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  } catch (_e) {
    throw new Error('This file can’t be read. Was it moved or changed?');
  }
  let ext = type || nameOf(file.name).ext;
  let note = sizeOf(file.size);
  let picture = '';

  if (type) {
    let bitmap: ImageBitmap | null = null;
    try {
      // Turned upright here, because the converted file no longer says which way is up
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (_e) {
      if (type === 'jpg') throw new Error('This picture can’t be read. The file may be damaged');
    }
    if (bitmap) {
      try {
        if (type === 'jpg') {
          const made = await toBlob(draw(bitmap, bitmap, Infinity));
          if (!made || !made.size) throw new Error('This picture is too big to convert');
          blob = made;
          // Browsers that can't write WebP make a PNG without saying so
          ext = made.type === 'image/webp' ? 'webp' : 'png';
          note = `JPG, ${sizeOf(file.size)} → ${ext === 'webp' ? 'WebP' : 'PNG'}, ${sizeOf(made.size)}`;
        }
        const small = await toBlob(draw(bitmap, bitmap, PICTURE));
        if (small) picture = URL.createObjectURL(small);
      } finally {
        bitmap.close();
      }
    }
  } else if (ext === 'svg') {
    picture = await svgPicture(file);
  }
  return { blob, ext, sha1: await sha1Of(blob), picture, note };
}

const HIDDEN = /^(\.|Thumbs\.db$|desktop\.ini$)/i;

/** The files in a drop, folders and their subfolders included. */
export async function dropped(data: DataTransfer): Promise<File[]> {
  // Both must be read before the first wait: the browser empties the drop after that
  const entries = Array.from(data.items || []).filter((item) => item.kind === 'file')
    .map((item) => (item.webkitGetAsEntry ? item.webkitGetAsEntry() : null));
  const plain = Array.from(data.files);
  if (!entries.length || entries.some((entry) => !entry)) return visible(plain);

  const found: File[] = [];
  const walk = async (entry: any): Promise<void> => {
    if (entry.isFile) { found.push(await new Promise<File>((resolve, reject) => { entry.file(resolve, reject); })); return; }
    const reader = entry.createReader();
    // A folder comes in parts of about a hundred; an empty part is the end
    for (;;) {
      const part = await new Promise<any[]>((resolve, reject) => { reader.readEntries(resolve, reject); });
      if (!part.length) return;
      for (const inner of part) await walk(inner);
    }
  };
  for (const entry of entries) await walk(entry);
  return visible(found);
}

/** Without the files that systems hide in folders */
export const visible = (files: File[]): File[] => files.filter((file) => !HIDDEN.test(file.name));
