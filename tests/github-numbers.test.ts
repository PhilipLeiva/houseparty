// The weekly GitHub numbers in the demand log (scripts/github-numbers.mjs).
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script, without types
import { addRows, weeklyRows } from '../scripts/github-numbers.mjs';

const bucket = (day: string, count: number, uniques: number) => ({ timestamp: `${day}T00:00:00Z`, count, uniques });
const facts = {
  // Fourteen days that start on a Wednesday.
  clones: [bucket('2026-12-16', 130, 37), bucket('2026-12-21', 810, 179), bucket('2026-12-28', 10, 6)],
  views: [bucket('2026-12-21', 4, 2)],
  stars: ['2026-12-20T23:00:00Z', '2026-12-27T10:00:00Z'],
  outside: ['2026-12-22T10:00:00Z', '2026-12-29T10:00:00Z'],
  now: Date.parse('2026-12-30T08:00:00Z'),
};
const log = (rows: string[] = []) =>
  [
    '# Market',
    '',
    '## Weekly demand log (#86)',
    'A note.',
    '',
    '| Week of | Stars | Clones | Outside issues or discussions |',
    '|---|---|---|---|',
    ...rows,
    '',
    '## After',
    '',
  ].join('\n');

describe('the weekly numbers', () => {
  it('has a row for each finished week, and says when only part of one is left', () => {
    expect(weeklyRows(facts)).toEqual([
      { week: '2026-12-14', days: 5, stars: 1, clones: 130, cloners: 37, visitors: 0, outside: 0 },
      { week: '2026-12-21', days: 7, stars: 2, clones: 810, cloners: 179, visitors: 2, outside: 1 },
    ]);
  });

  it('adds them to the log, keeps what follows, and can run again', () => {
    const once = addRows(log(), weeklyRows(facts));
    expect(once).toContain('| 2026-12-14 (5 of 7 days) | 1 | 130 | 37 | 0 | 0 |\n| 2026-12-21 | 2 | 810 | 179 | 2 | 1 |\n\n## After');
    expect(once).toContain('A note.');
    expect(addRows(once, weeklyRows(facts))).toBe(once);
  });

  it('does not replace a whole week with part of it, and keeps the line endings', () => {
    const full = '| 2026-12-14 | 1 | 200 | 50 | 0 | 0 |';
    const out = addRows(log([full]).replace(/\n/g, '\r\n'), weeklyRows(facts));
    expect(out).toContain(`${full}\r\n| 2026-12-21 |`);
    expect(out.replace(/\r\n/g, '')).not.toContain('\n');
  });
});
