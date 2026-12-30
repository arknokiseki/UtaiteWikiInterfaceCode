import { writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadLuaModule } from './lua-harness.ts';

const FIXTURE = `
local p = {}
function p._clean(v)
  v = mw.text.trim(v or '')
  if v == 'N/A' or v == '-' then return '' end
  return v
end
function p._root()
  return mw.title.getCurrentTitle().rootText
end
return p
`;

let modPath: string;

beforeAll(() => {
  const dir = join(tmpdir(), 'lua-harness-test');
  mkdirSync(dir, { recursive: true });
  modPath = join(dir, 'fixture.lua');
  writeFileSync(modPath, FIXTURE, 'utf8');
});

describe('lua harness', () => {
  it('loads a Scribunto-shaped module and calls a pure helper', () => {
    const m = loadLuaModule(modPath);
    expect(m.eval(`M._clean('  ryo ')`)).toBe('ryo');
  });

  it('applies the mw.text.trim stub', () => {
    const m = loadLuaModule(modPath);
    expect(m.eval(`M._clean('   ')`)).toBe('');
  });

  it('normalises N/A and - to empty', () => {
    const m = loadLuaModule(modPath);
    expect(m.eval(`M._clean('N/A')`)).toBe('');
    expect(m.eval(`M._clean('-')`)).toBe('');
  });

  it('resolves ROOTPAGENAME through the stub', () => {
    const m = loadLuaModule(modPath);
    m.setRoot('Mafumafu');
    expect(m.eval(`M._root()`)).toBe('Mafumafu');
  });

  it('surfaces Lua syntax errors as JS exceptions', () => {
    const dir = join(tmpdir(), 'lua-harness-test');
    const bad = join(dir, 'bad.lua');
    writeFileSync(bad, 'local p = {} function p.x( end return p', 'utf8');
    expect(() => loadLuaModule(bad)).toThrow(/Lua load error/);
  });
});

describe('lua harness, modules and JSON', () => {
  it('gives values back as JSON', () => {
    const m = loadLuaModule(modPath);
    expect(m.json('{ a = { 1, "x\\"\\n花" }, b = true }')).toEqual({ a: [1, 'x"\n花'], b: true });
    expect(m.json('nil')).toBeNull();
  });
  it('loads other modules for require and mw.loadData', () => {
    const m = loadLuaModule(modPath, 'M', { modules: { 'Module:Other': modPath } });
    expect(m.eval("require('Module:Other')._clean('N/A') .. '|' .. mw.loadData('Module:Other')._clean(' b ')")).toBe('|b');
  });
  it('removes strip markers and collects warnings', () => {
    const m = loadLuaModule(modPath);
    expect(m.eval(`mw.text.killMarkers(${JSON.stringify('a\x7f\'"`UNIQ--ref-00000002-QINU`"\'\x7fb')})`)).toBe('ab');
    expect(m.json("(function() mw.addWarning('w') return _WARNINGS end)()")).toEqual(['w']);
  });
});
