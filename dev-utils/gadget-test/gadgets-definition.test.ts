import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const definition = parse(readFileSync('src/gadgets/gadgets-definition.yaml', 'utf8'));
const gadgets: [string, any][] = Object.values<any>(definition.gadgets).flatMap((s) => Object.entries<any>(s));
const byName = new Map(gadgets);

describe('gadgets-definition.yaml', () => {
  // Only resourceLoader keys reach MediaWiki:Gadgets-definition; elsewhere they are dropped.
  it('keeps rights under resourceLoader', () => {
    expect(gadgets.filter(([, d]) => 'rights' in d).map(([n]) => n)).toEqual([]);
  });

  it('declares what docsbrowser needs', () => {
    expect(byName.get('docsbrowser').resourceLoader.dependencies).toEqual(['mediawiki.api', 'ext.gadget.ModalBuilder']);
  });

  // A dependency MediaWiki does not know stops the whole gadget from loading.
  it('depends only on gadgets that are switched on', () => {
    const missing = gadgets.flatMap(([name, d]) => [d.resourceLoader?.dependencies ?? []].flat()
      .flatMap((s: string) => s.split(/\s*,\s*/))
      .filter((dep: string) => dep.startsWith('ext.gadget.'))
      .filter((dep: string) => { const t = byName.get(dep.slice(11)); return !t || t.commentedOut || t.disabled; })
      .map((dep: string) => `${name} -> ${dep}`));
    expect(missing).toEqual([]);
  });
});
