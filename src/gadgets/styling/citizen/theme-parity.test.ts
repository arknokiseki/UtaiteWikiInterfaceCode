/**
 * Every rule written for Citizen's explicit Light/Dark theme must have an
 * identical twin for the Automatic theme (`skin-theme-clientpref-os`) under the
 * matching `prefers-color-scheme` query, and no rule may react to the OS scheme
 * without being scoped to Automatic. See
 * docs/superpowers/specs/2026-10-15-citizen-width-and-auto-theme-design.md.
 *
 * Compiles the LESS sources with the project's own lessc, so it runs without a
 * prior build.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';

const LESSC = path.resolve('node_modules/less/bin/lessc');
const ROOTS = [path.resolve('src/gadgets'), path.resolve('src/mediawiki')];

// Gadgets commented out in Gadgets-definition; they never load, so they are
// exempt until revived.
const SKIP = new Set([
  'src/gadgets/styling/movablesitenotice/movablenotice.less',
  'src/gadgets/core/bottom toolbar/bottom toolbar.less',
]);

interface Rule { ctx: string[]; selectors: string[]; decls: string[] }

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

function parse(css: string): Rule[] {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  const stack: { header: string; decls: string[] }[] = [];
  let buf = '';
  let quote = '';
  let paren = 0;
  for (const ch of css) {
    if (quote) { buf += ch; if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
    if (ch === '(') paren++;
    if (ch === ')') paren--;
    if (paren > 0) { buf += ch; continue; }
    if (ch === '{') {
      stack.push({ header: squash(buf), decls: [] });
      buf = '';
    } else if (ch === ';') {
      if (stack.length && squash(buf)) stack[stack.length - 1].decls.push(squash(buf));
      buf = '';
    } else if (ch === '}') {
      const top = stack.pop();
      if (top && squash(buf)) top.decls.push(squash(buf));
      buf = '';
      if (top && !top.header.startsWith('@') && top.decls.length) {
        rules.push({
          ctx: stack.map(s => s.header),
          selectors: top.header.split(',').map(squash),
          decls: [...top.decls].sort(),
        });
      }
    } else {
      buf += ch;
    }
  }
  return rules;
}

const SCHEME = /\(prefers-color-scheme:\s*(dark|light)\)/;

function scheme(ctx: string[]): string | null {
  for (const h of ctx) {
    const m = SCHEME.exec(h);
    if (m) return m[1];
  }
  return null;
}

// The context with the prefers-color-scheme clause removed, so a night rule
// inside `@media (max-width: 767px)` matches its twin inside
// `@media (max-width: 767px) and (prefers-color-scheme: dark)`.
function ctxKey(ctx: string[]): string {
  return ctx
    .map(h => h
      .replace(/\s*and\s*\(prefers-color-scheme:\s*(dark|light)\)/, '')
      .replace(/\(prefers-color-scheme:\s*(dark|light)\)\s*and\s*/, '')
      .replace(/^@media\s*\(prefers-color-scheme:\s*(dark|light)\)$/, ''))
    .filter(Boolean)
    .join(' | ');
}

function lessFiles(dir: string): string[] {
  return fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(f => f.endsWith('.less'))
    .map(f => path.join(dir, f));
}

const files = ROOTS.flatMap(lessFiles)
  .map(f => path.relative(process.cwd(), f).split(path.sep).join('/'))
  .filter(f => !SKIP.has(f))
  .filter(f => /clientpref-(day|night|os)|prefers-color-scheme/.test(fs.readFileSync(f, 'utf8')));

describe('Automatic theme parity', () => {
  test.each(files)('%s', file => {
    const css = execFileSync(process.execPath, [LESSC, file], { encoding: 'utf8' });
    const rules = parse(css);
    const twins = new Set<string>();
    const problems: string[] = [];

    for (const r of rules) {
      const s = scheme(r.ctx);
      if (!s) continue;
      for (const sel of r.selectors) {
        if (sel.includes('.skin-theme-clientpref-os')) {
          twins.add(`${s}|${ctxKey(r.ctx)}|${sel}|${r.decls.join(';')}`);
        } else {
          problems.push(`OS-scheme rule not scoped to Automatic: ${sel}`);
        }
      }
    }

    for (const r of rules) {
      if (scheme(r.ctx)) continue;
      for (const sel of r.selectors) {
        for (const [cls, s] of [['night', 'dark'], ['day', 'light']] as const) {
          if (!sel.includes(`.skin-theme-clientpref-${cls}`)) continue;
          const want = sel.replace(`.skin-theme-clientpref-${cls}`, '.skin-theme-clientpref-os');
          if (!twins.has(`${s}|${ctxKey(r.ctx)}|${want}|${r.decls.join(';')}`)) {
            problems.push(`no Automatic (${s}) twin for: ${sel}`);
          }
        }
      }
    }

    expect(problems).toEqual([]);
  });
});
