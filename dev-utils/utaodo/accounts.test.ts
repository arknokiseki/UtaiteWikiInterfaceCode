import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lookUp, parseThumbInfo } from './accounts.ts';

const xml = (id: string) => `<thumb><user_id>${id}</user_id></thumb>`;
let file: string;
const saved = () => JSON.parse(readFileSync(file, 'utf8'));
beforeEach(() => { file = join(mkdtempSync(join(tmpdir(), 'utaodo-')), 'accounts.json'); });

it('continues where it stopped, and asks once per video', async () => {
  writeFileSync(file, '{"sm1":"5"}');
  const asked: string[] = [];
  const out = await lookUp(['sm1', 'sm2', 'sm2'], file, async (url) => { asked.push(url); return xml('6'); }, 0);
  expect(asked).toEqual(['https://ext.nicovideo.jp/api/getthumbinfo/sm2']);
  expect(out).toEqual({ sm1: '5', sm2: '6' });
  expect(saved()).toEqual({ sm1: '5', sm2: '6' });
});
it('a failed request is not saved as "no account"', async () => {
  await expect(lookUp(['sm1', 'sm2'], file, async (url) => { if (url.endsWith('sm2')) throw new Error('503'); return xml('5'); }, 0)).rejects.toThrow('503');
  expect(saved()).toEqual({ sm1: '5' });
});
it('a deleted video has no account', () => expect(parseThumbInfo('<error><code>DELETED</code></error>')).toEqual({ gone: true }));
it('a page that is no answer stops it', () => expect(() => parseThumbInfo('<html>Too many requests</html>')).toThrow('Unexpected answer'));
