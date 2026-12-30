import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script, without types
import { releaseNotes } from '../scripts/release-notes.mjs';

const SAMPLE = `# Changelog

## [Unreleased]

## [1.1.0] - 2026-02-01

### Added
- Second.

## [1.0.0] - 2026-01-01

- First.
`;

describe('release notes', () => {
  it('takes one version, up to the next heading', () => {
    expect(releaseNotes(SAMPLE, '1.1.0')).toBe('### Added\n- Second.\n');
    expect(releaseNotes(SAMPLE, 'v1.0.0')).toBe('- First.\n');
    expect(releaseNotes(SAMPLE.replace(/\n/g, '\r\n'), '1.1.0')).toBe('### Added\n- Second.\n');
  });

  it('refuses a version that is missing or has nothing to say', () => {
    expect(() => releaseNotes(SAMPLE, '2.0.0')).toThrow('no section');
    expect(() => releaseNotes(SAMPLE, 'unreleased')).toThrow('empty');
  });

  it('finds notes for the version in package.json', () => {
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    expect(releaseNotes(readFileSync('CHANGELOG.md', 'utf8'), version)).not.toBe('');
  });

  it('has each heading once under Unreleased, so it can be published as it is', () => {
    const unreleased = readFileSync('CHANGELOG.md', 'utf8').split(/^## \[/m)[1];
    const headings = unreleased.match(/^### .*$/gm) ?? [];
    expect(headings).toEqual([...new Set(headings)]);
  });
});
