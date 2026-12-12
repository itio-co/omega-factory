#!/usr/bin/env node
// Print the CHANGELOG.md section for a version, for use as GitHub release notes.
// Usage: node scripts/changelog-section.mjs <version|vVersion> [CHANGELOG.md]
import { readFileSync } from 'node:fs';

const [, , rawVersion, file = 'CHANGELOG.md'] = process.argv;
if (!rawVersion) {
  console.error('usage: changelog-section.mjs <version> [CHANGELOG.md]');
  process.exit(2);
}
const version = rawVersion.replace(/^v/, '');
const lines = readFileSync(file, 'utf8').split(/\r?\n/);
const heading = new RegExp(`^## \\[?${version.replace(/\./g, '\\.')}\\]?(?:\\s|$)`);
const start = lines.findIndex((line) => heading.test(line));
if (start === -1) {
  console.error(`No "## [${version}]" section in ${file}`);
  process.exit(1);
}
let end = lines.findIndex((line, i) => i > start && /^## /.test(line));
if (end === -1) end = lines.length;
const body = lines
  .slice(start + 1, end)
  .filter((line) => !/^\[[^\]]+\]:\s/.test(line)) // drop link reference definitions
  .join('\n')
  .trim();
if (!body) {
  console.error(`The "## [${version}]" section in ${file} is empty`);
  process.exit(1);
}
console.log(body);
