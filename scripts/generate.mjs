// Draws the profile cards (3D commit graph, rhythm, fields) as SVGs from the GitHub API.
// Run: GITHUB_TOKEN=... node scripts/generate.mjs   (Node 20+, no dependencies)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isoSVG, rhythmSVG, fieldsSVG, PALETTES } from './cards.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER = process.env.GH_USER || 'wagnerp4';
const TOKEN = process.env.GITHUB_TOKEN;
const TZ = process.env.PROFILE_TZ || 'Europe/Berlin';
if (!TOKEN) throw new Error('Set GITHUB_TOKEN');

const headers = { Authorization: `Bearer ${TOKEN}`, 'User-Agent': 'profile-cards', Accept: 'application/vnd.github+json' };

async function gql(query, variables) {
  const r = await fetch('https://api.github.com/graphql', { method: 'POST', headers, body: JSON.stringify({ query, variables }) });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data;
}

const { user } = await gql(`query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      startedAt
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionCount contributionLevel } }
      }
      commitContributionsByRepository(maxRepositories: 100) {
        contributions { totalCount }
        repository {
          nameWithOwner
          repositoryTopics(first: 20) { nodes { topic { name } } }
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
        }
      }
    }
  }
}`, { login: USER });

const cc = user.contributionsCollection;
const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const weeks = cc.contributionCalendar.weeks.map(w => {
  const col = Array(7).fill(null);
  w.contributionDays.forEach(d => { col[d.weekday] = { n: d.contributionCount, level: LEVEL[d.contributionLevel], date: d.date }; });
  return col;
});
const days = weeks.flat().filter(Boolean);
let longest = 0, run = 0;
days.forEach(d => { run = d.n ? run + 1 : 0; longest = Math.max(longest, run); });
// Today may still be empty, so the current streak may end yesterday.
let current = 0, i = days.length - 1;
if (i >= 0 && !days[i].n) i--;
for (; i >= 0 && days[i].n; i--) current++;
const calendar = {
  weeks, total: cc.contributionCalendar.totalContributions, longest, current,
  busiest: Math.max(...days.map(d => d.n)), from: days[0].date, to: days[days.length - 1].date,
};

// Languages and fields, weighted by how many commits went into each repo this year.
const fieldsCfg = JSON.parse(fs.readFileSync(path.join(root, 'fields.json'), 'utf8'));
const langs = {}, fields = {};
for (const { contributions, repository: r } of cc.commitContributionsByRepository) {
  const n = contributions.totalCount;
  const sizes = r.languages.edges, sum = sizes.reduce((a, e) => a + e.size, 0);
  sizes.forEach(e => { langs[e.node.name] = (langs[e.node.name] || 0) + (sum ? n * e.size / sum : 0); });
  const topics = r.repositoryTopics.nodes.map(t => t.topic.name);
  const field = fieldsCfg.repos?.[r.nameWithOwner]
    || Object.entries(fieldsCfg.fields).find(([, ts]) => ts.some(t => topics.includes(t)))?.[0];
  if (field) fields[field] = (fields[field] || 0) + n;
}
const share = (o, k) => {
  const tot = Object.values(o).reduce((a, b) => a + b, 0) || 1;
  const rows = Object.entries(o).sort((a, b) => b[1] - a[1]).map(([name, v]) => [name, Math.round(v / tot * 100)]);
  if (rows.length <= k) return rows.filter(r => r[1] > 0);
  const other = 100 - rows.slice(0, k - 1).reduce((a, r) => a + r[1], 0);
  return [...rows.slice(0, k - 1), ['Other', other]].filter(r => r[1] > 0);
};

// Commit hours from the commits themselves, in your time zone.
const hourFmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ });
const hours = Array(24).fill(0);
for (const { repository: r } of cc.commitContributionsByRepository) {
  for (let page = 1; page <= 5; page++) {
    const url = `https://api.github.com/repos/${r.nameWithOwner}/commits?author=${USER}&since=${cc.startedAt}&per_page=100&page=${page}`;
    const res = await fetch(url, { headers });
    if (!res.ok) break;
    const list = await res.json();
    list.forEach(c => { hours[+hourFmt.format(new Date(c.commit.author.date))]++; });
    if (list.length < 100) break;
  }
}

const out = path.join(root, 'assets');
fs.mkdirSync(out, { recursive: true });
for (const [mode, p] of Object.entries(PALETTES)) {
  fs.writeFileSync(path.join(out, `commits-${mode}.svg`), isoSVG(calendar, p));
  fs.writeFileSync(path.join(out, `rhythm-${mode}.svg`), rhythmSVG(hours, p, TZ));
  fs.writeFileSync(path.join(out, `fields-${mode}.svg`), fieldsSVG(share(fields, 5), share(langs, 5), p));
}
console.log(`cards written: ${calendar.total} contributions, ${hours.reduce((a, b) => a + b, 0)} commits timed, ${Object.keys(fields).length} fields`);
