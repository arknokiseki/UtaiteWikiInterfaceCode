/**
 * Runs Scribunto-shaped Lua modules under Node so Jest can drive them.
 *
 * Scribunto modules cannot be required directly, so this loads the module
 * source into a fengari Lua state alongside a stub of the small part of the
 * `mw` API the album module uses. Only pure helpers are exercised here;
 * anything needing a real parser frame is covered by the render-parity
 * harness instead.
 */
import { readFileSync } from 'fs';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = require('fengari');

/** Stub of the `mw` globals the module is allowed to touch. */
const MW_STUB = `
_WARNINGS = {}
_MODULES = {}
mw = {
  text = {
    trim = function(s) return (tostring(s or ''):gsub('^%s*(.-)%s*$', '%1')) end,
    killMarkers = function(s) return (s:gsub('\\127\\'"\`UNIQ%-%-.-%-QINU\`"\\'\\127', '')) end,
    split = function(s, pattern)
      local out, from = {}, 1
      while true do
        local a, b = s:find(pattern, from)
        if not a then break end
        out[#out + 1] = s:sub(from, a - 1)
        from = b + 1
      end
      out[#out + 1] = s:sub(from)
      return out
    end,
    decode = function(s) return (s:gsub('&#(%d+);', function(n) return string.char(tonumber(n)) end):gsub('&amp;', '&')) end,
    gsplit = function(s, pattern)
      local parts, i = mw.text.split(s, pattern), 0
      return function() i = i + 1; return parts[i] end
    end,
    unstripNoWiki = function(s) return s end,
    -- Like Scribunto, but for the few cases that need the start of a line
    nowiki = function(s)
      return (s:gsub([==[["&'<=>%[%]{|}]]==], function(c) return '&#' .. c:byte() .. ';' end):gsub('://', '&#58;//'))
    end,
    encode = function(s)
      return (s:gsub('[<>&"]', { ['<'] = '&lt;', ['>'] = '&gt;', ['&'] = '&amp;', ['"'] = '&quot;' }))
    end,
  },
  addWarning = function(s) _WARNINGS[#_WARNINGS + 1] = s end,
  -- Byte-based stand-ins: enough for the ASCII used in tests. On the wiki these
  -- are the real UTF-8 aware mw.ustring functions.
  ustring = {
    find = string.find,
    sub = string.sub,
    lower = string.lower,
    upper = string.upper,
  },
  title = {
    -- Every page exists, unless _PAGES says otherwise: { [name] = title table or false }
    new = function(name, ns)
      local full = ns and not name:find(':') and ns .. ':' .. name or name
      local function fullUrl(_, query) return 'https://utaite.wiki/w/index.php?title=' .. full .. '&' .. query end
      local known = _PAGES and _PAGES[name]
      if known == false then return { exists = false, isRedirect = false, prefixedText = name } end
      return known or { exists = true, isRedirect = false, prefixedText = name, fullUrl = fullUrl }
    end,
    getCurrentTitle = function()
      return {
        rootText = _TEST_ROOT or 'Test Singer',
        namespace = _TEST_NS or 0,
      }
    end,
  },
}
-- Modules handed to loadLuaModule, for code that needs require at run time
local realRequire = require
function require(name)
  if _MODULES[name] == nil then return realRequire(name) end
  return _MODULES[name]
end
mw.loadData = require
-- A Lua value as JSON. Tables with keys 1..n are arrays, and so is an empty one.
function _JSON(v)
  if type(v) == 'table' then
    local n, out = 0, {}
    for _ in pairs(v) do n = n + 1 end
    if n == #v then
      for i = 1, n do out[i] = _JSON(v[i]) end
      return '[' .. table.concat(out, ',') .. ']'
    end
    for k, x in pairs(v) do out[#out + 1] = _JSON(tostring(k)) .. ':' .. _JSON(x) end
    return '{' .. table.concat(out, ',') .. '}'
  elseif type(v) == 'string' then
    return '"' .. v:gsub('[%c"\\\\]', function(c) return string.format('\\\\u%04x', c:byte()) end) .. '"'
  elseif v == nil then return 'null' end
  return tostring(v)
end
`;

export interface LuaModule {
  /** Evaluates a Lua expression against the loaded module, returning a string. */
  eval(expr: string): string;
  /** Evaluates a Lua expression and returns its value, through JSON. */
  json(expr: string): unknown;
  /** Sets the value ROOTPAGENAME resolves to. */
  setRoot(name: string): void;
  /** Sets the namespace getCurrentTitle() reports. Mainspace is 0. */
  setNamespace(ns: number): void;
}

export interface LuaOptions {
  /** Wiki title → file, for the modules the code loads with require or mw.loadData. */
  modules?: Record<string, string>;
}

/** JS value → Lua literal: strings, numbers, booleans, arrays and plain objects. */
export function toLua(v: unknown): string {
  if (v === null || v === undefined) return 'nil';
  if (Array.isArray(v)) return `{${v.map(toLua).join(',')}}`;
  if (typeof v === 'object') {
    return `{${Object.entries(v as Record<string, unknown>).map(([k, x]) => `[${JSON.stringify(k)}]=${toLua(x)}`).join(',')}}`;
  }
  return typeof v === 'string' ? JSON.stringify(v) : String(v);
}

export function loadLuaModule(path: string, globalName = 'M', options: LuaOptions = {}): LuaModule {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);

  const exec = (src: string, chunk: string, expectValue: boolean) => {
    if (lauxlib.luaL_loadbuffer(L, to_luastring(src), null, to_luastring(chunk)) !== lua.LUA_OK) {
      throw new Error(`Lua load error in ${chunk}: ${to_jsstring(lua.lua_tostring(L, -1))}`);
    }
    if (lua.lua_pcall(L, 0, expectValue ? 1 : 0, 0) !== lua.LUA_OK) {
      throw new Error(`Lua runtime error in ${chunk}: ${to_jsstring(lua.lua_tostring(L, -1))}`);
    }
  };

  exec(MW_STUB, 'mw-stub', false);
  for (const [title, file] of Object.entries(options.modules ?? {})) {
    exec(readFileSync(file, 'utf8'), file, true);
    lua.lua_setglobal(L, to_luastring('_LOADING'));
    exec(`_MODULES[${JSON.stringify(title)}] = _LOADING`, 'modules', false);
  }
  exec(readFileSync(path, 'utf8'), path, true);
  lua.lua_setglobal(L, to_luastring(globalName));

  const evaluate = (expr: string): string => {
    exec(`return tostring(${expr})`, 'expr', true);
    const out = to_jsstring(lua.lua_tostring(L, -1));
    lua.lua_pop(L, 1);
    return out;
  };

  return {
    eval: evaluate,
    json: (expr: string): unknown => JSON.parse(evaluate(`_JSON(${expr})`)),
    setRoot(name: string): void {
      exec(`_TEST_ROOT = ${JSON.stringify(name)}`, 'set-root', false);
    },
    setNamespace(ns: number): void {
      exec(`_TEST_NS = ${Number(ns)}`, 'set-ns', false);
    },
  };
}
