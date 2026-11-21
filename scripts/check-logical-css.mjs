#!/usr/bin/env node
/**
 * RTL guard: fails when className strings use physical direction utilities
 * (ml-/mr-/pl-/pr-/left-/right-/text-left/rounded-l-/border-r-…). Use logical ones instead:
 * ms-/me-/ps-/pe-/start-/end-/text-start/rounded-s-/border-e-.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOTS = ['apps/web/src', 'packages/ui/src'];
const PHYSICAL =
  /(?<![\w-])(?:[a-z]+:)*-?(?:m[lr]|p[lr]|scroll-[mp][lr]|left|right|border-[lr]|rounded-[lr]|rounded-[tb][lr]|text-(?:left|right)|float-(?:left|right)|clear-(?:left|right))(?:-|\b)/g;
const CLASS_STRINGS = /className=(?:"([^"]*)"|\{`([^`]*)`\}|'([^']*)')/g;

const files = [];
const walk = (dir) => {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx|jsx)$/.test(name)) files.push(p);
  }
};
ROOTS.forEach(walk);

let violations = 0;
for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    for (const m of line.matchAll(CLASS_STRINGS)) {
      const classes = m[1] ?? m[2] ?? m[3] ?? '';
      const bad = classes.match(PHYSICAL);
      if (bad) {
        violations++;
        console.error(`${relative(process.cwd(), file)}:${i + 1}  physical utility: ${bad.join(', ')}`);
      }
    }
  });
}

if (violations) {
  console.error(`\n✖ ${violations} RTL violation(s). Use ms-/me-/ps-/pe-/start-/end-/text-start instead.`);
  process.exit(1);
}
console.log(`✔ RTL check passed (${files.length} files).`);
