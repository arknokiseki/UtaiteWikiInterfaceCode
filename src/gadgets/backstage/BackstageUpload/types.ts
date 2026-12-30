/** One file as the form holds it: text only, so it can be copied and saved. Its content is in the Store. */
export interface Card {
  key: string;
  /** Without the ending */
  name: string;
  /** Lower case, from the file's content where that is known */
  ext: string;
  source: string;
  license: string;
  description: string;
  /** Name and size of the picked file: finds the card again when the browser lost the content */
  from: string;
  fromSize: number;
  size: number;
  /** What was done to the file, in words */
  note: string;
  sha1: string;
  problem: string;
  preparing: boolean;
}

export interface Content { blob: Blob; picture: string }

/** The files themselves, by the key of their card. Gone when the tab closes. */
export type Store = Record<string, Content>;

export interface Prepared { blob: Blob; ext: string; sha1: string; picture: string; note: string }

export type Prepare = (file: File) => Promise<Prepared>;
