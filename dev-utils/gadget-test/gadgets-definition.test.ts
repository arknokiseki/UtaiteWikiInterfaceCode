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
    expect(byName.get('docsbrowser').resourceLoader.dependencies).toEqual(['mediawiki.api', 'mediawiki.util', 'ext.gadget.ModalBuilder']);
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

describe('what every page has to load', () => {
  const rl = (name: string) => byName.get(name)?.resourceLoader ?? {};

  it.each(['SonglistCRUD', 'sandbox', 'docsbrowser', 'ModalBuilder', 'BirthdayCalendar', 'BackstageCore'])('%s waits until something asks for it', (name) => {
    expect(byName.has(name)).toBe(true);
    expect(rl(name).default).toBeFalsy();
  });

  it('no longer offers the old mass tools', () => {
    expect([...byName.keys()].filter((name) => /^mass/.test(name))).toEqual([]);
  });

  it('OnDemand asks only for gadgets that exist', () => {
    const source = readFileSync('src/gadgets/core/OnDemand/OnDemand.ts', 'utf8');
    const asked = [...source.matchAll(/load\('(\w+)'\)|using\('ext\.gadget\.(\w+)'\)/g)].map((m) => m[1] || m[2]);
    expect(asked.sort()).toEqual(['AccountFinder', 'BackstageCore', 'BirthdayCalendar', 'GroupGallery', 'Navbox', 'SonglistCRUD', 'UtaodoNames', 'docsbrowser', 'sandbox']);
    expect(asked.filter((n) => !byName.has(n))).toEqual([]);
  });

  // MediaWiki delivers a gadget as plain styles only when it has no script and no dependencies.
  it.each(['HideTags', 'hidesnonedit'])('%s is styles only', (name) => {
    expect(byName.get(name).code.every((f: string) => f.endsWith('.less'))).toBe(true);
    expect(rl(name).type).toBe('styles');
  });

  it('Backstage tools reach only people who can delete, and Upload files those who can upload', () => {
    const tools = Object.keys(definition.gadgets.backstage).filter((name) => !['BackstageCore', 'BackstageStates'].includes(name));
    expect(tools.length).toBeGreaterThan(0);
    tools.forEach((name) => expect(rl(name)).toMatchObject({ default: true, hidden: true, rights: name === 'BackstageUpload' ? 'upload' : 'delete' }));
  });

  it('gadgets declare the modules they call', () => {
    expect(rl('QuickPurge').dependencies).toEqual(['mediawiki.api', 'mediawiki.util', 'mediawiki.Title']);
    expect(rl('userlinks').dependencies).toEqual(['mediawiki.util', 'mediawiki.api']);
    expect(rl('lightboxmodoki').dependencies).toEqual(['mediawiki.util']);
    expect(rl('sandbox').dependencies).toEqual(['mediawiki.api']);
  });
});
