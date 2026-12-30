// Writes GitHub's numbers for each finished week into the demand log of docs/MARKET.md (#195). GitHub keeps clone and
// view numbers for 14 days only, so run this every week (schedule-github-numbers.ps1). Needs `gh`, signed in as someone
// who may push: the traffic numbers are not shown to others.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DAY_MS = 24 * 3600_000;
const HEADING = '## Weekly demand log (#86)';
const HEADER = '| Week of | Stars | Clones | Cloners | Visitors | Outside issues or discussions |';

const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const mondayOf = (ms) => ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS;

/**
 * One row per finished week that GitHub still has. `clones` and `views` are its weekly buckets: the first starts where
 * the 14 days start, so a week that begins before them is counted in part and says so.
 */
export const weeklyRows = ({ clones, views, stars, outside, now }) =>
  clones.flatMap((bucket) => {
    const from = Date.parse(bucket.timestamp);
    const monday = mondayOf(from);
    const end = monday + 7 * DAY_MS;
    if (end > now) return [];
    const within = (times) => times.filter((t) => Date.parse(t) >= monday && Date.parse(t) < end).length;
    return [
      {
        week: day(monday),
        days: Math.round((end - from) / DAY_MS),
        stars: stars.filter((t) => Date.parse(t) < end).length,
        clones: bucket.count,
        cloners: bucket.uniques,
        visitors: views.find((v) => mondayOf(Date.parse(v.timestamp)) === monday)?.uniques ?? 0,
        outside: within(outside),
      },
    ];
  });

const line = (r) =>
  `| ${r.week}${r.days < 7 ? ` (${r.days} of 7 days)` : ''} | ${r.stars} | ${r.clones} | ${r.cloners} | ${r.visitors} | ${r.outside} |`;
const weekOf = (text) => /^\| (\d{4}-\d{2}-\d{2})(?: \((\d) of 7 days\))? \|/.exec(text);

/** Puts the rows in the log, oldest first. A week that is already there is not replaced by one that covers less of it. */
export const addRows = (markdown, rows) => {
  const start = markdown.indexOf(HEADING);
  if (start < 0) throw new Error(`docs/MARKET.md has no "${HEADING}"`);
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.slice(start).split(eol);
  const top = lines.findIndex((l) => l.startsWith('| Week of'));
  if (top < 0) throw new Error('The demand log has no table');
  let end = top + 2;
  while (lines[end]?.startsWith('|')) end++;
  const table = new Map(lines.slice(top + 2, end).map((l) => [weekOf(l)?.[1] ?? l, { text: l, days: Number(weekOf(l)?.[2] ?? 7) }]));
  for (const row of rows) {
    if ((table.get(row.week)?.days ?? 0) <= row.days) table.set(row.week, { text: line(row), days: row.days });
  }
  const sorted = [...table].sort(([a], [b]) => a.localeCompare(b)).map(([, r]) => r.text);
  lines.splice(top, end - top, HEADER, '|---------|-------|--------|---------|----------|-------------------------------|', ...sorted);
  return markdown.slice(0, start) + lines.join(eol);
};

const root = join(fileURLToPath(import.meta.url), '..', '..');
/** `gh api` fills in {owner} and {repo} from the remote of the folder it runs in. */
const gh = (...args) => JSON.parse(execFileSync('gh', ['api', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
const every = (path, ...args) => gh('--paginate', '--slurp', path, ...args).flat();

const fromGitHub = () => {
  const repo = gh('repos/{owner}/{repo}');
  const issues = every('repos/{owner}/{repo}/issues?state=all&per_page=100');
  const outside = issues
    .filter((i) => !i.pull_request && i.author_association !== 'OWNER' && i.user?.type !== 'Bot')
    .map((i) => i.created_at);
  if (repo.has_discussions) {
    const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {
      discussions(first: 100, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { createdAt authorAssociation } } } }`;
    const { data } = gh('graphql', '-F', 'owner={owner}', '-F', 'name={repo}', '-f', `query=${query}`);
    outside.push(...data.repository.discussions.nodes.filter((d) => d.authorAssociation !== 'OWNER').map((d) => d.createdAt));
  }
  return {
    clones: gh('repos/{owner}/{repo}/traffic/clones?per=week').clones,
    views: gh('repos/{owner}/{repo}/traffic/views?per=week').views,
    stars: every('repos/{owner}/{repo}/stargazers?per_page=100', '-H', 'Accept: application/vnd.github.star+json').map((s) => s.starred_at),
    outside,
    now: Date.now(),
  };
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = join(root, 'docs', 'MARKET.md');
  const rows = weeklyRows(fromGitHub());
  writeFileSync(file, addRows(readFileSync(file, 'utf8'), rows));
  console.log(`${new Date().toISOString()} wrote ${rows.map((r) => r.week).join(', ') || 'no finished week'} to docs/MARKET.md`);
}
