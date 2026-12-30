// Prints the CHANGELOG.md section of one version, to publish with a release (docs/RELEASING.md).
// Usage: node scripts/release-notes.mjs [version|unreleased] [output file]
// Without a version it takes the one in package.json. Give an output file on Windows: PowerShell's `>` and pipes
// change characters outside ASCII.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The text under a version's heading, without the heading. Throws if the version has no notes. */
export const releaseNotes = (changelog, version) => {
  const wanted = version.replace(/^v/, '').toLowerCase();
  const lines = changelog.split(/\r?\n/);
  const from = lines.findIndex((l) => l.match(/^## \[([^\]]+)\]/)?.[1].toLowerCase() === wanted);
  if (from < 0) throw new Error(`CHANGELOG.md has no section for ${version}`);
  const next = lines.findIndex((l, i) => i > from && l.startsWith('## '));
  const notes = lines
    .slice(from + 1, next < 0 ? undefined : next)
    .join('\n')
    .trim();
  if (!notes) throw new Error(`The CHANGELOG.md section for ${version} is empty`);
  return `${notes}\n`;
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = new URL('../', import.meta.url);
  const read = (file) => readFileSync(new URL(file, root), 'utf8');
  const [version = JSON.parse(read('package.json')).version, out] = process.argv.slice(2);
  try {
    const notes = releaseNotes(read('CHANGELOG.md'), version);
    if (out) writeFileSync(out, notes);
    else process.stdout.write(notes);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
